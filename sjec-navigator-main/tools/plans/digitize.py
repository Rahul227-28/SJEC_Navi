"""Turn the architect's floor plans into navigation data (rooms, corridors, stairs/lifts) in campus metres.
Rooms are found automatically (labels + flood fill); corridors and stairs/lifts are traced by hand in CONFIG (page points)."""
import json, math, re, sys
import numpy as np, cv2
from shapely.geometry import Polygon, box, Point
from shapely import affinity
sys.path.insert(0, '.')
from extract import rooms_on, words, render, K

def parse_dims(t):
    t = t.replace('&quot;', '"').replace('\\', '')
    mm = re.findall(r'(\d{4,5})\s*[Xx]\s*(\d{4,5})', t)
    if mm: return sorted([int(mm[0][0]) / 1000, int(mm[0][1]) / 1000])
    ft = re.findall(r"(\d+)'\s*-?\s*(\d+)?\"?", t)
    if len(ft) >= 2: return sorted([(int(a) + int(b or 0) / 12) * 0.3048 for a, b in ft[:2]])
    m = re.findall(r'(\d+\.\d+)\s*[Xx]\s*(\d+\.\d+)', t)
    if m: return sorted([float(m[0][0]), float(m[0][1])])
    return None

JUNK = re.compile(r"^(R|O|D|C|I|B|L|Y|A|RA|R A|R O D|R R O C|X|x|UP|DN|W|THK\.|WALL,|L\.S|MASONARY|MASONRY|BRICK|\d.*|.*['\"].*|.*\d{3,}.*)$")
def clean_name(ws):
    ws = [re.sub(r"H\.O\.D'?S", 'HOD', w, flags=re.I) for w in ws]
    parts = []
    for w in ws:
        for tok in re.split(r'\s+', w):
            tok = tok.strip()
            if not tok or JUNK.match(tok) or tok.lower() in ('x', 'x', '&quot;'): continue
            parts.append(tok)
    s = ' '.join(parts)
    s = re.sub(r'ROOM-\s*', 'ROOM ', s).replace('ROOM -', 'ROOM ')
    s = re.sub(r'\s+', ' ', s).strip(' -')
    words_ = []
    for w in s.split(' '):
        if w.upper().startswith('H.O.D'): words_.append("HOD's"); continue
        if w.isupper() and len(w) > 3: words_.append(w.capitalize())
        elif w.isupper() and w in ('LAB', 'CAD', 'CED', 'HOD'): words_.append(w if w != 'LAB' else 'Lab')
        else: words_.append(w.capitalize() if w.isupper() else w)
    s = ' '.join(words_)
    s = re.sub(r'\bLab Lab\b', 'Lab', s)
    return s

def kind_of(name):
    n = name.lower()
    if any(k in n for k in ('store', 'storage', 'electrical', 'panel', 'strong', 'pantry')): return 'utility'
    if 'toilet' in n: return 'toilet'
    if 'lab' in n: return 'lab'
    if 'class' in n or 'tutorial' in n: return 'classroom'
    if 'seminar' in n or 'hall' in n or 'board' in n or 'library' in n: return 'library' if 'library' in n else 'hall'
    if 'office' in n or 'staff' in n or 'hod' in n or 'principal' in n or 'director' in n or 'secretary' in n or 'room' in n: return 'office'
    if 'store' in n or 'storage' in n or 'electrical' in n or 'panel' in n or 'strong' in n: return 'utility'
    return 'office'

def floor_rooms(pdf, page, crop, skip_words=(), corridor_words=('CORRIDOR', 'LOBBY', 'PASSAGE', 'COURTYARD', 'ENTRANCE', 'LIFT'), close_px=None):
    res, lab, g = rooms_on(pdf, page, crop, close_px=close_px)
    comps = {}
    for r in res:
        c = comps.setdefault(r['comp'], {'words': [], 'px': r['px'], 'area': r['area'], 'open': r['open']})
        c['words'].append(r['text'])
    out = []
    H, W = g.shape
    for cid, c in comps.items():
        txt = ' '.join(c['words'])
        if c['open'] or c['area'] > 0.25 * H * W: continue
        if any(k in txt.upper() for k in corridor_words) and not re.search(r'ROOM|LAB|OFFICE|HALL', txt.upper()): continue
        if any(k in txt.upper() for k in skip_words): continue
        name = clean_name(c['words'])
        if len(name) < 3: continue
        x, y, w, h = c['px']; cp = (close_px or int(150 * 0.06)) / 2
        rect = [crop[0] + (x - cp) / K, crop[1] + (y - cp) / K, (w + 2 * cp) / K, (h + 2 * cp) / K]   # page points
        out.append({'name': name, 'dims': parse_dims(txt), 'rect': rect, 'kind': kind_of(name)})
    return out

def scale_from(rooms):
    r = []
    for rm in rooms:
        if not rm['dims']: continue
        a, b = sorted([rm['rect'][2], rm['rect'][3]])
        if a < 5: continue
        r += [rm['dims'][0] / a, rm['dims'][1] / b]
    return float(np.median(r)) if r else None, len(r)

def outline_pts(pdf, page, crop):
    """building outline (page points) from the wall drawing"""
    img = render(pdf, page); x0, y0, x1, y1 = [int(v * K) for v in crop]
    g = img[y0:y1, x0:x1]; dark = (g < 170).astype(np.uint8)
    big = cv2.dilate(dark, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25)))
    cnts, _ = cv2.findContours(big, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    c = max(cnts, key=cv2.contourArea)
    c = cv2.approxPolyDP(c, 4, True)[:, 0, :]
    return [(crop[0] + x / K, crop[1] + y / K) for x, y in c]

def fit(plan_poly_m, osm_poly):
    """rotation + translation (no scale) that best overlaps the plan outline with the OSM footprint"""
    P = Polygon(plan_poly_m).buffer(0); O = Polygon(osm_poly).buffer(0)
    best = None
    for ang in range(0, 360, 2):
        R = affinity.rotate(P, ang, origin=(0, 0))
        R = affinity.translate(R, O.centroid.x - R.centroid.x, O.centroid.y - R.centroid.y)
        iou = R.intersection(O).area / R.union(O).area
        if best is None or iou > best[0]: best = (iou, ang)
    iou, ang = best
    for a in np.arange(ang - 2, ang + 2.01, 0.25):
        R = affinity.rotate(P, a, origin=(0, 0))
        dx0, dy0 = O.centroid.x - R.centroid.x, O.centroid.y - R.centroid.y
        for dx in np.arange(-4, 4.01, 1):
            for dy in np.arange(-4, 4.01, 1):
                Rt = affinity.translate(R, dx0 + dx, dy0 + dy)
                v = Rt.intersection(O).area / Rt.union(O).area
                if v > best[0]: best = (v, a, dx0 + dx, dy0 + dy)
    if len(best) == 2:
        R = affinity.rotate(P, best[1], origin=(0, 0)); best = (best[0], best[1], O.centroid.x - R.centroid.x, O.centroid.y - R.centroid.y)
    return best   # iou, angle, tx, ty
