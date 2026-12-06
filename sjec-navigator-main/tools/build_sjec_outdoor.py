"""Build docs/data/sjec_outdoor.js: the SJEC campus around Academic Block III.

Input: OpenStreetMap-derived GeoJSON from the 'campus' repo (tools/sjec/*.json).
Output coordinates are in metres in Block 3's own frame (the frame of data/block3.js),
so the outdoor campus lines up with the indoor floors. Needs: pip install shapely
Run: python3 tools/build_sjec_outdoor.py
"""
import json, math, os, random
from shapely.geometry import Polygon, LineString, Point, box
from shapely.ops import unary_union
from shapely import affinity

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'sjec')
OUT = os.path.join(HERE, '..', 'data', 'sjec_outdoor.js')
load = lambda f: json.load(open(os.path.join(SRC, f), encoding='utf-8'))['features']

buildings = load('sjec_real_buildings.json'); roofs = load('sjec_real_roof_parts.json')
grounds = load('sjec_real_grounds.json'); roads = load('sjec_real_highways.json')
marks = load('sjec_real_court_markings.json'); boundary = load('sjec_real_boundary.json')[0]

# ---- lon/lat -> metres (local equirectangular) ----
ring0 = boundary['geometry']['coordinates'][0]
lon0 = sum(p[0] for p in ring0) / len(ring0); lat0 = sum(p[1] for p in ring0) / len(ring0)
KX = 111320 * math.cos(math.radians(lat0)); KY = 110540
def m(p): return ((p[0] - lon0) * KX, (p[1] - lat0) * KY)
def ring(geom):
    c = geom['coordinates'][0] if geom['type'] == 'Polygon' else geom['coordinates'][0][0]
    return [m(p) for p in c]

# ---- align AB-III footprint with Block 3's plan outline ----
B3 = Polygon([(0, 10.07), (2.14, 10.07), (2.14, 0), (53.84, 0), (57.5, 0), (57.5, 13.12), (53.57, 13.12), (53.57, 23.41), (43.28, 23.41), (43.28, 33.7), (45, 33.7), (45, 37.7), (20.09, 37.7), (20.09, 40.21), (15.38, 40.21), (15.38, 31), (20.09, 31), (20.09, 23.41), (9.8, 23.41), (3, 23.41), (3, 19.5), (0, 19.5)])
ab3 = next(f for f in buildings if f['properties']['id'] == 'bldg-ab3')
A = Polygon(ring(ab3['geometry']))
def long_axis(poly):
    r = poly.minimum_rotated_rectangle; c = list(r.exterior.coords)
    e = [(c[i + 1][0] - c[i][0], c[i + 1][1] - c[i][1]) for i in range(2)]
    e = max(e, key=lambda v: math.hypot(*v)); return math.degrees(math.atan2(e[1], e[0]))
base = long_axis(B3) - long_axis(A)
best = None
for k in range(4):
    ang = base + 90 * k
    R = affinity.rotate(A, ang, origin=A.centroid)
    R = affinity.translate(R, B3.centroid.x - R.centroid.x, B3.centroid.y - R.centroid.y)
    iou = R.intersection(B3).area / R.union(B3).area
    if best is None or iou > best[0]: best = (iou, ang)
IOU, ANG = best
osm_cx, osm_cy = A.centroid.x, A.centroid.y
cs, sn = math.cos(math.radians(ANG)), math.sin(math.radians(ANG))
def T(p):  # metres (OSM frame) -> Block 3 frame
    x, y = p[0] - osm_cx, p[1] - osm_cy
    return (round(x * cs - y * sn + B3.centroid.x, 2), round(x * sn + y * cs + B3.centroid.y, 2))
def Tr(geom): return [T(p) for p in ring(geom)]
def Tl(geom): return [T(m(p)) for p in geom['coordinates']]
print(f'AB-III fit: rotate {ANG:.1f} deg, overlap IoU {IOU:.2f}, footprint area OSM {A.area:.0f} m2 vs plan {B3.area:.0f} m2')

out = {'host': 'bldg-ab3', 'buildings': [], 'roofs': [], 'grounds': [], 'roads': [], 'marks': [], 'boundary': [], 'trees': [], 'palms': [], 'courts': [], 'courtApron': [], 'courtAccess': []}
blocked = []
for f in buildings:
    p = f['properties']; poly = Tr(f['geometry'])
    if poly[0] == poly[-1]: poly = poly[:-1]
    out['buildings'].append({'id': p['id'], 'name': p['name'], 'short': p['short_code'], 'cat': p['category'], 'levels': p['levels'], 'h': p['height'],
                             'roof': p['roof_shape'], 'wall': p['wall_color'], 'roofColor': p['roof_color'], 'poly': poly})
    blocked.append(Polygon(poly).buffer(3))
# ---- corrections from people who know the campus ----
# The OSM "gatehouse" outline is really the canteen by the old entrance; the main gate stands where the
# campus access road meets the Mangaluru-Moodabidri highway (north-west corner).
for b in out['buildings']:
    if b['id'] == 'bldg-main-gate':
        b.update({'id': 'bldg-canteen-main', 'name': 'Canteen', 'short': 'CANTEEN', 'cat': 'amenity', 'levels': 1, 'h': 5.5, 'roof': 'gabled', 'wall': '#c9b98f', 'roofColor': '#852b1b'})
    elif b['id'] == 'bldg-canteen':
        b.update({'short': 'FOODCOURT'})
GATE_AT, GATE_DIR = (-191.25, 145.90), (-0.86, 0.51)   # mapped junction; direction of the campus access road
ux, uy = GATE_DIR; nx, ny = -uy, ux
kiosk = [(GATE_AT[0] + ux * a + nx * c, GATE_AT[1] + uy * a + ny * c) for a, c in ((-2, -10.5), (2, -10.5), (2, -6.5), (-2, -6.5))]
out['buildings'].append({'id': 'bldg-main-gate', 'name': 'Main Entrance Gate', 'short': 'GATE-1', 'cat': 'administrative', 'levels': 1, 'h': 4.0,
                         'roof': 'flat', 'wall': '#a8ae7c', 'roofColor': '#852b1b', 'poly': [[round(x, 2), round(y, 2)] for x, y in kiosk],
                         'gate': {'at': list(GATE_AT), 'dir': [ux, uy]}})
blocked.append(Point(*GATE_AT).buffer(14))
# stationery / xerox shop just west of the canteen, by the lane
ST_AT = (-228.0, 41.0); st_hx, st_hy = 8.0 / 2, 5.5 / 2
ang = math.atan2(51 - 38, -215 - -222)            # lined up with the canteen's long side
ca, sa = math.cos(ang), math.sin(ang)
out['buildings'].append({'id': 'bldg-stationery', 'name': 'Stationery & Xerox Shop', 'short': 'STATIONERY', 'cat': 'amenity', 'levels': 1, 'h': 4.0,
                         'roof': 'gabled', 'wall': '#c9b98f', 'roofColor': '#852b1b',
                         'poly': [[round(ST_AT[0] + x * ca - y * sa, 2), round(ST_AT[1] + x * sa + y * ca, 2)] for x, y in ((-st_hx, -st_hy), (st_hx, -st_hy), (st_hx, st_hy), (-st_hx, st_hy))]})
blocked.append(Point(*ST_AT).buffer(13))
# Punjab National Bank (St Joseph Engg College branch): next along from the stationery shop (canteen, stationery, bank)
PNB_AT = (-237.0, 52.0); _pw, _pd = 9.0 / 2, 5.5 / 2
out['buildings'].append({'id': 'bldg-pnb', 'name': 'Punjab National Bank', 'short': 'PNB', 'cat': 'amenity', 'levels': 1, 'h': 4.5,
                         'roof': 'gabled', 'wall': '#d8cfb6', 'roofColor': '#852b1b',
                         'poly': [[round(PNB_AT[0] + x * ca - y * sa, 2), round(PNB_AT[1] + x * sa + y * ca, 2)] for x, y in ((-_pw, -_pd), (_pw, -_pd), (_pw, _pd), (-_pw, _pd))]})
blocked.append(Point(*PNB_AT).buffer(10))
# Canara Bank, Vamanjoor branch: across the highway from the main gate ("Sneha Bazar, opp. St Joseph Engg College")
_h0, _h1 = (-150.0, 247.0), (-225.0, 112.0)                     # highway segment past the gate
_ux, _uy = (_h1[0] - _h0[0]), (_h1[1] - _h0[1]); _L = math.hypot(_ux, _uy); _ux, _uy = _ux / _L, _uy / _L
_t = (GATE_AT[0] - _h0[0]) * _ux + (GATE_AT[1] - _h0[1]) * _uy
_hp = (_h0[0] + _ux * _t, _h0[1] + _uy * _t)                     # highway point in front of the gate
_nx, _ny = -_uy, _ux                                              # normal to the highway ...
if (_nx * (GATE_AT[0] - _hp[0]) + _ny * (GATE_AT[1] - _hp[1])) > 0: _nx, _ny = -_nx, -_ny   # ... pointing away from the campus
BANK_AT = (_hp[0] + _nx * 19, _hp[1] + _ny * 19)
_bw, _bd = 16.0 / 2, 10.0 / 2
out['buildings'].append({'id': 'bldg-hotel', 'name': 'Hotel', 'short': 'HOTEL', 'cat': 'amenity', 'levels': 2, 'h': 8.0,
                         'roof': 'flat', 'wall': '#d8cfb6', 'roofColor': '#852b1b',
                         'poly': [[round(BANK_AT[0] + _ux * a + _nx * b, 2), round(BANK_AT[1] + _uy * a + _ny * b, 2)] for a, b in ((-_bw, -_bd), (_bw, -_bd), (_bw, _bd), (-_bw, _bd))]})
blocked.append(Point(*BANK_AT).buffer(16))
# Canara Bank (with ATM), next to the hotel, a little further up the highway
CAN_AT = (BANK_AT[0] - _ux * 21, BANK_AT[1] - _uy * 21)          # _u points down the highway (south-west); go the other way
_cw, _cd = 13.0 / 2, 9.0 / 2
out['buildings'].append({'id': 'bldg-canara', 'name': 'Canara Bank & ATM', 'short': 'BANK', 'cat': 'amenity', 'levels': 2, 'h': 7.5,
                         'roof': 'flat', 'wall': '#e3dccb', 'roofColor': '#852b1b',
                         'poly': [[round(CAN_AT[0] + _ux * a + _nx * b, 2), round(CAN_AT[1] + _uy * a + _ny * b, 2)] for a, b in ((-_cw, -_cd), (_cw, -_cd), (_cw, _cd), (-_cw, _cd))]})
blocked.append(Point(*CAN_AT).buffer(14))
print('canara bank at', [round(v, 1) for v in CAN_AT])
print('bank at', [round(v, 1) for v in BANK_AT])
for f in roofs:
    p = f['properties']; poly = Tr(f['geometry'])
    if poly[0] == poly[-1]: poly = poly[:-1]
    out['roofs'].append({'b': p['building_id'], 'base': p['base_height'], 'h': p['height'], 'color': p['roof_color'], 'name': p['name'], 'poly': poly})
# Josarena is drawn from parameters because the OSM outline is misplaced. The exact map-centre
# reflection overlaps existing facilities, so keep the original X on the verified clear south side.
AMPHI = {'x': 46.0, 'y': -53.75, 'r': 25.0, 'stageDir': 225.0, 'entryOffset': [-4.23, 28.69]}
blocked.append(Point(AMPHI['x'], AMPHI['y']).buffer(AMPHI['r'] + 5))
out['amphi'] = AMPHI
for f in grounds:
    p = f['properties']; poly = Tr(f['geometry'])
    if p['id'].startswith('josarena'): continue
    if poly[0] == poly[-1]: poly = poly[:-1]
    out['grounds'].append({'id': p['id'], 'type': p['type'], 'color': p['color'], 'poly': poly})
    if p['type'] not in ('manicured_lawn',): blocked.append(Polygon(poly).buffer(1.5))
# Student Square is the paved court between the Admin Block, the chapel and AB-II (the big paving by the
# basketball court keeps its shape but is just the courts' surround)
for g in out['grounds']:
    if g['id'] == 'plaza-student-square': g['id'] = 'plaza-courts'
SQ = [(-47.0, 57.0), (-31.0, 57.0), (-27.0, 79.0), (-46.0, 80.0)]
out['grounds'].append({'id': 'plaza-student-square', 'type': 'plaza_pavement', 'color': '#ded8ce', 'poly': [list(p) for p in SQ]})
blocked.append(Polygon(SQ).buffer(1.0))
# Side-by-side courts in the open area north-east of Civil Labs.
COURT_APRON = [[23.5, -48.1], [66.65, -48.1], [66.65, -31.9], [23.5, -31.9]]
COURTS = [
    {'id': 'G-VOLLEYBALL', 'name': 'Volleyball Court', 'center': [34.5, -40.0], 'length': 18.0, 'width': 9.0,
     'attackOffset': 3.0, 'netHeight': 2.43, 'surface': 0x247f93, 'entry': [34.5, -33.5]},
    {'id': 'G-THROWBALL', 'name': 'Throwball Court', 'center': [55.5, -40.0], 'length': 18.3, 'width': 12.2,
     'attackOffset': 3.0, 'netHeight': 2.2, 'surface': 0xb56043, 'entry': [55.5, -31.9]},
]
COURT_ACCESS = [
    {'pts': [[42.79, -19.46], [44.0, -29.7]], 'w': 2.0},
    {'pts': [[23.5, -29.7], [66.65, -29.7]], 'w': 2.0},
    {'pts': [[34.5, -29.7], [34.5, -33.5]], 'w': 1.6},
    {'pts': [[55.5, -29.7], [55.5, -31.9]], 'w': 1.6},
]
out['courtApron'] = COURT_APRON
out['courts'] = COURTS
out['courtAccess'] = COURT_ACCESS
blocked.append(Polygon(COURT_APRON).buffer(5.0))
for access in COURT_ACCESS:
    blocked.append(LineString(access['pts']).buffer(access['w'] / 2 + 1.5))
WIDTH = {'primary': 8, 'secondary': 7, 'tertiary': 7, 'residential': 6.5, 'unclassified': 6, 'service': 4.5, 'footway': 2.4, 'pedestrian': 4, 'path': 2, 'steps': 2.4, 'track': 3}
CLIP = None
_tr = next((g for g in grounds if g['properties']['type'] == 'running_track'), None)
TRACK = Polygon(Tr(_tr['geometry'])) if _tr else None
for f in roads:
    p = f['properties']; pts = Tl(f['geometry'])
    if CLIP is None: CLIP = Polygon(Tr(boundary['geometry'])).buffer(70)
    seg = LineString(pts).intersection(CLIP)
    if seg.is_empty: continue
    parts = list(seg.geoms) if hasattr(seg, 'geoms') else [seg]
    parts = [q for q in parts if q.geom_type == 'LineString' and q.length > 3]
    if not parts: continue
    line = max(parts, key=lambda q: q.length)
    if TRACK is not None and line.intersection(TRACK).length > 0.3 * line.length: continue   # OSM line drawn across the sports field
    pts = [(round(a, 2), round(b, 2)) for a, b in line.coords]
    w = WIDTH.get(p['highway'], 4)
    if p.get('is_primary') and not p.get('is_pedestrian'): w = max(w, 7)
    out['roads'].append({'name': p['name'], 'kind': p['highway'], 'ped': bool(p.get('is_pedestrian')), 'w': w, 'pts': pts})
    blocked.append(LineString(pts).buffer(w / 2 + 2))
for f in marks:
    p = f['properties']; out['marks'].append({'color': p['color'], 'w': p['width'], 'pts': Tl(f['geometry'])})
bnd = Polygon(Tr(boundary['geometry'])); out['boundary'] = [list(c) for c in bnd.exterior.coords][:-1]

# ---- trees: dense tropical canopy like the aerial photos, inside and around the campus ----
rng = random.Random(42)
area = bnd.buffer(260)   # the forest carries on past the campus wall and fades into the haze
free = area.difference(unary_union(blocked))
minx, miny, maxx, maxy = area.bounds
S = 6.5
y = miny
while y < maxy:
    x = minx + (rng.random() * S)
    while x < maxx:
        px, py = x + rng.uniform(-2.2, 2.2), y + rng.uniform(-2.2, 2.2)
        pt = Point(px, py)
        if free.contains(pt):
            inside = bnd.contains(pt)
            far = 0 if inside else bnd.exterior.distance(pt)
            keep = rng.random() < (0.62 if inside else 0.9 if far < 70 else max(0.18, 0.75 - far / 400))
            if keep:
                s = round(rng.uniform(0.75, 1.35) * (1.15 if not inside else 1.0), 2)
                if inside and rng.random() < 0.16: out['palms'].append([round(px, 1), round(py, 1), s])
                else: out['trees'].append([round(px, 1), round(py, 1), s, rng.randint(0, 3)] + ([1] if far > 90 else []))   # 5th value 1 = distant: simpler crown
        x += S
    y += S * 0.88
allpts = [p for b in out['buildings'] for p in b['poly']] + out['boundary']
xs = [p[0] for p in allpts]; ys = [p[1] for p in allpts]
out['bounds'] = [round(min(xs), 1), round(min(ys), 1), round(max(xs), 1), round(max(ys), 1)]
out['fit'] = {
    'rotateDeg': round(ANG, 2),
    'iou': round(IOU, 3),
    'origin': [lon0, lat0],
    'osmCentroid': [osm_cx, osm_cy],
    'block3Centroid': [B3.centroid.x, B3.centroid.y],
}
with open(OUT, 'w', encoding='utf-8') as fh:
    fh.write('/* SJEC campus outdoors, generated by tools/build_sjec_outdoor.py from OpenStreetMap data (ODbL).\n   Metres, in the same frame as data/block3.js. Do not edit by hand. */\n')
    fh.write('window.SJEC_OUTDOOR = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
print('buildings', len(out['buildings']), 'roofs', len(out['roofs']), 'grounds', len(out['grounds']), 'roads', len(out['roads']), 'trees', len(out['trees']), 'palms', len(out['palms']), 'bounds', out['bounds'], 'size KB', os.path.getsize(OUT) // 1024)
