import json, math, sys, numpy as np
sys.path.insert(0, '.')
from digitize import floor_rooms, scale_from, outline_pts, fit
from config import BUILDINGS, SET1
from shapely.geometry import Polygon, LineString, Point, MultiPolygon
from shapely.ops import unary_union
from shapely import affinity

import os
HERE = os.path.dirname(os.path.abspath(__file__))
_src = open(os.path.join(HERE, '..', '..', 'data', 'sjec_outdoor.js'), encoding='utf8').read()
OD = json.loads(_src[_src.index('{'):_src.rindex('}') + 1])
osm = {b['id']: b['poly'] for b in OD['buildings']}

def to_m(p, s): return (p[0] * s, -p[1] * s)

# ---- scale per sheet from dimension labels
cache = {}
def rooms(bid, F):
    B = BUILDINGS[bid]; k = (bid, F['page'])
    if k not in cache:
        cache[k] = floor_rooms(B['pdf'], F['page'], B['crop'])
    return cache[k]

scales = {}
for bid, B in BUILDINGS.items():
    vals = []
    for F in B['floors']:
        rs = rooms(bid, F); s, n = scale_from(rs)
        if s: vals += [s] * n
    scales[bid] = float(np.median(vals)) if vals else None
s1 = float(np.median([scales['AB1'], scales['ADMIN']]))   # same sheet -> same scale
scales['AB1'] = scales['ADMIN'] = s1
print('scales m/pt', scales)

# ---- georeference: one transform per sheet (AB-I + Admin share one)
def outline_poly(bid):
    B = BUILDINGS[bid]
    pts = outline_pts(B['pdf'], B['fit_page'], B['crop'])
    return Polygon([to_m(p, scales[bid]) for p in pts]).buffer(0)

def snap(a):
    q = round(a / 90) * 90
    return q if abs(a - q) <= 4 else a

T = {}
def apply(T_, p):
    ang, tx, ty, s = T_
    x, y = to_m(p, s); c, si = math.cos(math.radians(ang)), math.sin(math.radians(ang))
    return (round(x * c - y * si + tx, 2), round(x * si + y * c + ty, 2))

# AB-II alone
P2 = outline_poly('AB2'); iou, ang, tx, ty = fit(list(P2.exterior.coords), osm['bldg-ab2'])
a2 = snap(ang); R = affinity.rotate(P2, a2, origin=(0, 0)); O = Polygon(osm['bldg-ab2'])
best = None
for dx in np.arange(-6, 6.01, 0.5):
    for dy in np.arange(-6, 6.01, 0.5):
        Rt = affinity.translate(R, O.centroid.x - R.centroid.x + dx, O.centroid.y - R.centroid.y + dy)
        v = Rt.intersection(O).area / Rt.union(O).area
        if not best or v > best[0]: best = (v, O.centroid.x - R.centroid.x + dx, O.centroid.y - R.centroid.y + dy)
T['AB2'] = (a2, best[1], best[2], scales['AB2']); print('AB2 fit', round(iou, 3), ang, '-> snapped', a2, 'iou', round(best[0], 3))

# AB-I + Admin together (same sheet)
PA = outline_poly('AB1'); PD = outline_poly('ADMIN')
OA, ODm = Polygon(osm['bldg-ab1']), Polygon(osm['bldg-admin'])
U = unary_union([PA, PD]); OU = unary_union([OA, ODm])
best = None
for ang in range(0, 360, 1):
    R = affinity.rotate(U, ang, origin=(0, 0)); RA = affinity.rotate(PA, ang, origin=(0, 0))
    bx, by = OA.centroid.x - RA.centroid.x, OA.centroid.y - RA.centroid.y   # anchor on AB-I (the bigger, cleaner outline)
    for dx in np.arange(-8, 8.01, 1):
        for dy in np.arange(-8, 8.01, 1):
            Rt = affinity.translate(R, bx + dx, by + dy)
            v = Rt.intersection(OU).area / Rt.union(OU).area
            if not best or v > best[0]: best = (v, ang, bx + dx, by + dy)
print('AB1+Admin joint fit', [round(v, 2) for v in best])
ang = snap(best[1])
R = affinity.rotate(U, ang, origin=(0, 0)); bb = None
for dx in np.arange(-10, 10.01, 0.5):
    for dy in np.arange(-10, 10.01, 0.5):
        Rt = affinity.translate(R, dx + best[2], dy + best[3])
        v = Rt.intersection(OU).area / Rt.union(OU).area
        if not bb or v > bb[0]: bb = (v, best[2] + dx, best[3] + dy)
T['AB1'] = T['ADMIN'] = (ang, bb[1], bb[2], s1)
# individual IoUs
for bid, Pp, Oo in (('AB1', PA, OA), ('ADMIN', PD, ODm)):
    Rt = affinity.translate(affinity.rotate(Pp, ang, origin=(0, 0)), bb[1], bb[2])
    print(bid, 'iou', round(Rt.intersection(Oo).area / Rt.union(Oo).area, 3))
print('sheet-1 angle', ang)

from extract import words, lines_of, rooms_on
from digitize import clean_name, kind_of, parse_dims
import re
def templated(bid, B, F, found):
    # rooms the flood fill missed (open doors) take the outline of the same room on the template floor
    base = rooms(bid, [f for f in B['floors'] if f['code'] == B['template_floor']][0])
    ws = [w for w in words(B['pdf'], F['page']) if B['crop'][0] <= w[0] <= B['crop'][2] and B['crop'][1] <= w[1] <= B['crop'][3]]
    out = list(found)
    have = lambda x, y: any(r['rect'][0] <= x <= r['rect'][0] + r['rect'][2] and r['rect'][1] <= y <= r['rect'][1] + r['rect'][3] for r in out)
    for l in lines_of(ws):
        t = l[4]
        if not re.search(r'ROOM|LAB|OFFICE|LIBRARY|STORE', t.upper()) or 'CORRIDOR' in t.upper(): continue
        x, y = (l[0] + l[2]) / 2, (l[1] + l[3]) / 2
        if have(x, y): continue
        m = [r for r in base if r['rect'][0] <= x <= r['rect'][0] + r['rect'][2] and r['rect'][1] <= y <= r['rect'][1] + r['rect'][3]]
        nm = clean_name([t])
        if m:
            out.append({'name': nm, 'dims': None, 'rect': m[0]['rect'], 'kind': kind_of(nm)}); continue
        out.append(None); out.pop()
    return dims_fallback(bid, B, F, out, base=False)

def dims_fallback(bid, B, F, out, base=True):
    # a labelled room still missing: draw it from its written size, centred on the label
    ws = [w for w in words(B['pdf'], F['page']) if B['crop'][0] <= w[0] <= B['crop'][2] and B['crop'][1] <= w[1] <= B['crop'][3]]
    L = lines_of(ws); s = scales[bid]; out = list(out)
    have = lambda x, y: any(r['rect'][0] <= x <= r['rect'][0] + r['rect'][2] and r['rect'][1] <= y <= r['rect'][1] + r['rect'][3] for r in out)
    for i, l in enumerate(L):
        t = l[4]
        if not re.search(r'ROOM|LAB|OFFICE|LIBRARY|STORE', t.upper()) or 'CORRIDOR' in t.upper(): continue
        x, y = (l[0] + l[2]) / 2, (l[1] + l[3]) / 2
        if have(x, y): continue
        d = None
        for l2 in L:
            if l2 is l: continue
            if abs((l2[0] + l2[2]) / 2 - x) < 15 and 0 < (l2[1] + l2[3]) / 2 - y < 14: d = parse_dims(l2[4]) or d
        w, h = ((d[1] / s, d[0] / s) if d else (3 / s, 3 / s))
        if d and d[0] == d[1]: w = h = d[0] / s
        nm = clean_name([t])
        out.append({'name': nm, 'dims': d, 'rect': [x - w / 2, y - h * 0.45, w, h], 'kind': kind_of(nm)})
    return out

# ---- emit
out = {}
from manual import MANUAL
from shapely.geometry import box as _box
def floor_outline(rr, segs):
    parts = [_box(r['rect'][0], r['rect'][1], r['rect'][0] + r['rect'][2], r['rect'][1] + r['rect'][3]) for r in rr]
    parts += [LineString(sg).buffer(1.25, cap_style=2) for sg in segs if LineString(sg).length > 0.1]
    u = unary_union(parts).buffer(0.6, join_style=2).buffer(-0.35, join_style=2)
    if u.geom_type == 'MultiPolygon': u = max(u.geoms, key=lambda g: g.area)
    u = u.simplify(0.25)
    return [[round(x, 2), round(y, 2)] for x, y in list(u.exterior.coords)[:-1]]

for bid, B in BUILDINGS.items():
    Tb = T[bid]; fl = []
    M = MANUAL.get(bid)
    if M:
        B = dict(B); B['conn'] = M['conn']; B['entrances'] = M['entrances']
        B['floors'] = [dict(F, corr=M['floors'][F['code']][1], rooms=M['floors'][F['code']][0]) for F in B['floors'] if F['code'] in M['floors']]
    for F in B['floors']:
        corr = B['std_corr'] if F['corr'] == 'STD' else F['corr']
        segs = [[apply(Tb, a), apply(Tb, b)] for a, b in corr]
        rs = F.get('rooms') or rooms(bid, F)
        if B.get('template_floor') and F['code'] != B['template_floor'] and not F.get('rooms'):
            rs = templated(bid, B, F, rs)
        elif not F.get('rooms'):
            rs = dims_fallback(bid, B, F, rs)
        rr = []
        names = {}
        for r in rs:
            x, y, w, h = r['rect']
            cs = [apply(Tb, (x, y)), apply(Tb, (x + w, y)), apply(Tb, (x + w, y + h)), apply(Tb, (x, y + h))]
            xs, ys = [c[0] for c in cs], [c[1] for c in cs]
            rect = [round(min(xs), 2), round(min(ys), 2), round(max(xs) - min(xs), 2), round(max(ys) - min(ys), 2)]
            if rect[2] < 1.5 or rect[3] < 1.5: continue
            # door: perimeter point nearest a corridor
            poly = Polygon([(rect[0], rect[1]), (rect[0] + rect[2], rect[1]), (rect[0] + rect[2], rect[1] + rect[3]), (rect[0], rect[1] + rect[3])])
            lines = [LineString(sg) for sg in segs]
            bestd = None
            per = poly.exterior
            for t in np.linspace(0, per.length, 80, endpoint=False):
                p = per.interpolate(t)
                d = min(l.distance(p) for l in lines)
                if bestd is None or d < bestd[0]: bestd = (d, (round(p.x, 2), round(p.y, 2)))
            nm = r['name']; names[nm] = names.get(nm, 0) + 1
            rr.append({'name': nm, 'type': r['kind'], 'rect': rect, 'door': bestd[1], 'dims': r.get('dims'), 'gap': round(bestd[0], 1)})
        # number duplicates: "Class Room" x3 -> "Class Room 1..3" (when unnumbered)
        cnt = {}
        for r in rr:
            if names[r['name']] > 1 and not any(ch.isdigit() for ch in r['name']):
                cnt[r['name']] = cnt.get(r['name'], 0) + 1; r['name'] = f"{r['name']} {cnt[r['name']]}"
        cr = []
        for c in B['conn']:
            if F['code'] in c['floors'] and not c['id'].endswith('-ENT'):
                at = apply(Tb, c['at']); cr.append({'rect': [at[0] - 2.5, at[1] - 2.5, 5, 5]})
        fl.append({'code': F['code'], 'label': F['label'], 'rooms': rr, 'corridors': segs, 'outline': floor_outline(rr + cr, segs)})
    conns = []
    for c in B['conn']:
        at = apply(Tb, c['at']); door = apply(Tb, c['door'])
        conns.append({'id': c['id'], 'name': c['name'], 'kind': c['kind'], 'rect': [round(at[0] - 1.5, 2), round(at[1] - 1.5, 2), 3, 3], 'door': door, 'floors': c['floors']})
    ents = [apply(Tb, e) for e in B['entrances']]
    outline = [tuple(round(v, 2) for v in p) for p in osm[B['osm']]]
    out[bid] = {'id': bid, 'name': B['name'], 'short': B['short'], 'osm': B['osm'], 'floors': fl, 'connectors': conns, 'entrances': ents, 'outline': outline}
json.dump(out, open(os.path.join(HERE, '..', 'sjec_plans.json'), 'w'), separators=(',', ':'))
for bid, b in out.items():
    print(bid, [(f['code'], len(f['rooms'])) for f in b['floors']])
