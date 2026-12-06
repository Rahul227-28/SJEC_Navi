"""Room extraction from vector floor plans: labels (pdftotext -bbox) + flood fill on the rendered page."""
import re, sys, json, subprocess, os
import numpy as np, cv2
DPI = 150; K = DPI / 72.0

def words(pdf, page):
    out = subprocess.run(['pdftotext', '-f', str(page), '-l', str(page), '-bbox', pdf, '-'], capture_output=True, text=True).stdout
    ws = re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</word>', out)
    return [(float(a), float(b), float(c), float(d), t.replace('&apos;', "'").replace('&amp;', '&')) for a, b, c, d, t in ws]

def lines_of(ws):
    ws = sorted(ws, key=lambda w: (round(w[1] / 2.5), w[0])); L = []
    for w in ws:
        if L and abs(L[-1][-1][1] - w[1]) < 2.2 and 0 <= w[0] - L[-1][-1][2] < 9: L[-1].append(w)
        else: L.append([w])
    return [(min(x[0] for x in l), min(x[1] for x in l), max(x[2] for x in l), max(x[3] for x in l), ' '.join(x[4] for x in l)) for l in L]

def render(pdf, page):
    png = os.path.join(__import__('tempfile').gettempdir(), f'plan_{os.path.basename(pdf)}_{page}.png')
    if not os.path.exists(png):
        subprocess.run(['pdftoppm', '-r', str(DPI), '-f', str(page), '-l', str(page), '-png', '-singlefile', pdf, png[:-4]], check=True)
    return cv2.imread(png, cv2.IMREAD_GRAYSCALE)

def rooms_on(pdf, page, crop, close_px=None, labels=None):
    """crop = (x0,y0,x1,y1) in pt. Returns list of rooms with pixel bbox + label."""
    img = render(pdf, page)
    x0, y0, x1, y1 = [int(v * K) for v in crop]
    g = img[y0:y1, x0:x1]
    dark = (g < 170).astype(np.uint8)
    # remove text: label words are known; blank their boxes
    ws = [w for w in words(pdf, page) if crop[0] <= w[0] <= crop[2] and crop[1] <= w[1] <= crop[3]]
    for w in ws:
        a, b, c, d = int(w[0] * K) - x0 - 1, int(w[1] * K) - y0 - 1, int(w[2] * K) - x0 + 1, int(w[3] * K) - y0 + 1
        dark[max(0, b):d, max(0, a):c] = 0
    cp = close_px or int(DPI * 0.06)
    walls = cv2.dilate(dark, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (cp, cp)))
    free = (1 - walls).astype(np.uint8)
    n, lab, stats, cent = cv2.connectedComponentsWithStats(free, connectivity=4)
    res = []
    for l in lines_of(ws):
        txt = l[4]
        cx, cy = int((l[0] + l[2]) / 2 * K) - x0, int((l[1] + l[3]) / 2 * K) - y0
        if not (0 <= cx < free.shape[1] and 0 <= cy < free.shape[0]): continue
        # nearest free pixel's component
        r = 6; comp = 0
        while r < 40 and comp == 0:
            win = lab[max(0, cy - r):cy + r, max(0, cx - r):cx + r]
            vals = win[win > 0]
            if vals.size: comp = np.bincount(vals).argmax()
            r += 4
        if comp == 0: continue
        x, y, w, h, area = stats[comp]
        touches = x <= 1 or y <= 1 or x + w >= free.shape[1] - 1 or y + h >= free.shape[0] - 1
        res.append({'text': txt, 'comp': int(comp), 'px': [int(x), int(y), int(w), int(h)], 'area': int(area), 'open': bool(touches), 'lab': [cx, cy]})
    return res, lab, g

if __name__ == '__main__':
    pdf, page = sys.argv[1], int(sys.argv[2]); crop = [float(v) for v in sys.argv[3].split(',')]
    res, lab, g = rooms_on(pdf, page, crop)
    for r in res: print(r)
