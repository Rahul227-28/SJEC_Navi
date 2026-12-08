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
SUBSTATION_FEATURE = next(f for f in buildings if f['properties']['id'] == 'bldg-substation')
DEPOT_FEATURE = next(f for f in buildings if f['properties']['id'] == 'bldg-depot')
SUBSTATION_SITE = Polygon(Tr(SUBSTATION_FEATURE['geometry'])).centroid
DEPOT_SOURCE_CENTRE = Polygon(Tr(DEPOT_FEATURE['geometry'])).centroid
DEPOT_SCALE = 0.78

def relocate_depot(poly):
    # Keep the depot model within the former Substation footprint.
    scaled = affinity.scale(Polygon(poly), xfact=DEPOT_SCALE, yfact=DEPOT_SCALE,
                            origin=DEPOT_SOURCE_CENTRE)
    moved = affinity.translate(scaled, xoff=SUBSTATION_SITE.x - DEPOT_SOURCE_CENTRE.x,
                               yoff=SUBSTATION_SITE.y - DEPOT_SOURCE_CENTRE.y)
    return [[round(x, 2), round(y, 2)] for x, y in list(moved.exterior.coords)[:-1]]

def split_depot(poly):
    a, b, c, d = poly
    midpoint_ab = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    midpoint_cd = [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2]
    parking = [[*a], midpoint_ab, midpoint_cd, [*d]]
    substation = [midpoint_ab, [*b], [*c], midpoint_cd]
    return parking, substation

def exterior_label(poly, site, offset=6.0):
    centre = Polygon(poly).centroid
    dx, dy = centre.x - site.x, centre.y - site.y
    distance = math.hypot(dx, dy) or 1
    return [round(centre.x + dx / distance * offset, 2),
            round(centre.y + dy / distance * offset, 2)]

print(f'AB-III fit: rotate {ANG:.1f} deg, overlap IoU {IOU:.2f}, footprint area OSM {A.area:.0f} m2 vs plan {B3.area:.0f} m2')

<<<<<<< Updated upstream
out = {'host': 'bldg-ab3', 'buildings': [], 'roofs': [], 'grounds': [], 'roads': [], 'marks': [], 'boundary': [], 'trees': [], 'palms': [], 'courts': [], 'courtApron': [], 'courtAccess': [], 'compoundWalls': []}
=======
out = {'host': 'bldg-ab3', 'buildings': [], 'roofs': [], 'grounds': [], 'roads': [], 'navigationRoads': [], 'marks': [], 'boundary': [], 'trees': [], 'palms': [], 'courts': [], 'courtApron': [], 'courtAccess': []}
>>>>>>> Stashed changes
blocked = []
for f in buildings:
    p = f['properties']
    if p['id'] in ('bldg-canteen', 'bldg-substation'):
        continue
    poly = Tr(f['geometry'])
    if p['id'] == 'bldg-depot':
        relocated_poly = relocate_depot(poly)
        parking_poly, substation_poly = split_depot(relocated_poly)
        site = Polygon(relocated_poly).centroid
        out['buildings'].append({'id': 'bldg-student-parking', 'name': 'Student Parking',
                                 'short': 'Student Parking', 'cat': 'parking', 'levels': 1, 'h': 0.1,
                                 'roof': 'flat', 'wall': '#8d9292', 'roofColor': '#55585a',
                                 'poly': parking_poly, 'labelAt': exterior_label(parking_poly, site)})
        out['buildings'].append({'id': 'bldg-substation', 'name': 'Substation',
                                 'short': 'Substation', 'cat': 'utility', 'levels': 1, 'h': 6.4,
                                 'roof': 'gabled_metal', 'wall': '#9da3a3', 'roofColor': '#1e293b',
                                 'poly': substation_poly, 'labelAt': exterior_label(substation_poly, site)})
        blocked.extend([Polygon(parking_poly).buffer(16), Polygon(substation_poly).buffer(16)])
        continue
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
    p = f['properties']
    if p['building_id'] in ('bldg-canteen', 'bldg-substation'):
        continue
    poly = Tr(f['geometry'])
    if p['building_id'] == 'bldg-depot':
        _, substation_poly = split_depot(relocate_depot(Tr(f['geometry'])))
        poly = Tr(f['geometry'])
        if poly[0] == poly[-1]: poly = poly[:-1]
        roof = Polygon(relocate_depot(poly)).intersection(Polygon(substation_poly))
        if roof.is_empty or roof.geom_type != 'Polygon':
            raise RuntimeError('Unable to fit the Substation roof to its section')
        poly = [[round(x, 2), round(y, 2)] for x, y in list(roof.exterior.coords)[:-1]]
        building_id = 'bldg-substation'
    else:
        building_id = p['building_id']
    if poly[0] == poly[-1]: poly = poly[:-1]
    out['roofs'].append({'b': building_id, 'base': p['base_height'], 'h': p['height'], 'color': p['roof_color'], 'name': p['name'], 'poly': poly})
# Josarena is drawn from parameters because the OSM outline is misplaced. Place the seating beside
# the chapel wall, with the stage on the east side facing Bethania across the campus road.
AMPHI = {'x': 18.0, 'y': 139.0, 'r': 38.0, 'stageDir': 170.0, 'stageOffset': 6.0,
         'arcSpan': 90.0, 'stageRadius': 3.4, 'innerRadius': 4.8,
         'entryOffset': [-35.0, -12.0],
         'accessPath': [[-27.0, 114.5], [-23.0, 119.5], [-20.0, 123.5]],
         'boundaryOffset': 0.0,
         'boundaryThickness': 0.7, 'boundaryHeight': 1.35}
_amphi_direction = math.radians(AMPHI['stageDir'])
_amphi_stage = (AMPHI['x'] - math.cos(_amphi_direction) * AMPHI['stageOffset'],
                AMPHI['y'] - math.sin(_amphi_direction) * AMPHI['stageOffset'])
_amphi_boundary_start = _amphi_direction - math.radians(AMPHI['arcSpan']) / 2
AMPHI_BOUNDARY_JOIN = [round(_amphi_stage[0] + AMPHI['r'] * math.cos(_amphi_boundary_start), 2),
                       round(_amphi_stage[1] + AMPHI['r'] * math.sin(_amphi_boundary_start), 2)]
COMPOUND_WALLS = [
    {'id': 'cafe-compound-perimeter', 'width': 0.7, 'height': 1.35, 'color': '#85847e',
     'paths': [{'pts': [[69.52, 130.46], [66.97, 137.19], [64.33, 144.62], [61.42, 151.32],
                        [60.16, 158.05], [61.39, 164.54], [61.36, 168.56], [59.82, 170.56],
                        [54.13, 172.19], [50.03, 175.76], [44.65, 179.37], [37.91, 181.68],
                        [28.37, 182.24], [19.93, 182.53], [12.51, 179.93], [5.91, 175.25]],
                'offset': 4.5, 'side': 'left', 'gapAt': [56.08, 160.68], 'gapWidth': 4.0},
               {'pts': [[8.51, 171.58], AMPHI_BOUNDARY_JOIN]}]},
]
blocked.append(Point(AMPHI['x'], AMPHI['y']).buffer(AMPHI['r'] + AMPHI['stageOffset'] + 5))
out['amphi'] = AMPHI
SHOP_AT = (50.0, 159.0)
SHOP_WIDTH, SHOP_DEPTH = 5.0, 3.4
SHOP_ANGLE = math.radians(AMPHI['stageDir'] + 90)
shop_poly = [[round(SHOP_AT[0] + u * math.cos(SHOP_ANGLE) - v * math.sin(SHOP_ANGLE), 2),
              round(SHOP_AT[1] + u * math.sin(SHOP_ANGLE) + v * math.cos(SHOP_ANGLE), 2)]
             for u, v in ((-SHOP_WIDTH / 2, -SHOP_DEPTH / 2), (SHOP_WIDTH / 2, -SHOP_DEPTH / 2),
                          (SHOP_WIDTH / 2, SHOP_DEPTH / 2), (-SHOP_WIDTH / 2, SHOP_DEPTH / 2))]
shop_entry = [round((shop_poly[2][0] + shop_poly[3][0]) / 2, 2),
              round((shop_poly[2][1] + shop_poly[3][1]) / 2, 2)]
out['lassi'] = {'entry': shop_entry, 'accessPoint': [62.36, 163.5]}
out['buildings'].append({'id': 'bldg-lassi-corner', 'name': 'Lassi Corner', 'short': 'Lassi Corner',
                         'cat': 'amenity', 'levels': 1, 'h': 3.8, 'roof': 'gabled',
                         'wall': '#e5c992', 'roofColor': '#852b1b', 'poly': shop_poly})
blocked.append(Polygon(shop_poly).buffer(3))
CASTLE_AT = (52.37, 103.25)
CASTLE_WIDTH, CASTLE_DEPTH = 6.5, 3.4
CASTLE_ANGLE = math.radians(45)
castle_poly = [[round(CASTLE_AT[0] + x * math.cos(CASTLE_ANGLE) - y * math.sin(CASTLE_ANGLE), 2),
                round(CASTLE_AT[1] + x * math.sin(CASTLE_ANGLE) + y * math.cos(CASTLE_ANGLE), 2)]
               for x, y in ((-CASTLE_WIDTH / 2, -CASTLE_DEPTH / 2), (CASTLE_WIDTH / 2, -CASTLE_DEPTH / 2),
                            (CASTLE_WIDTH / 2, CASTLE_DEPTH / 2), (-CASTLE_WIDTH / 2, CASTLE_DEPTH / 2))]
castle_entry = [round((castle_poly[2][0] + castle_poly[3][0]) / 2, 2),
                round((castle_poly[2][1] + castle_poly[3][1]) / 2, 2)]
out['castle'] = {'entry': castle_entry, 'entryEdge': 2, 'accessPoint': [49.16, 108.51]}
out['buildings'].append({'id': 'bldg-castle-cafe', 'name': 'Castle Cafe', 'short': 'Castle Cafe',
                         'cat': 'amenity', 'levels': 1, 'h': 3.8, 'roof': 'gabled',
                         'wall': '#dfcba1', 'roofColor': '#852b1b', 'poly': castle_poly})
blocked.append(Polygon(castle_poly).buffer(3))
CAFE_TERRACE_CENTER = (62.92, 111.49)
CAFE_TERRACE_WIDTH, CAFE_TERRACE_DEPTH = 16.0, 6.0
CAFE_TERRACE_ANGLE = math.radians(30)
CAFE_TERRACE = [[round(CAFE_TERRACE_CENTER[0] + u * math.cos(CAFE_TERRACE_ANGLE) - v * math.sin(CAFE_TERRACE_ANGLE), 2),
                 round(CAFE_TERRACE_CENTER[1] + u * math.sin(CAFE_TERRACE_ANGLE) + v * math.cos(CAFE_TERRACE_ANGLE), 2)]
                for u, v in ((-CAFE_TERRACE_WIDTH / 2, -CAFE_TERRACE_DEPTH / 2),
                             (CAFE_TERRACE_WIDTH / 2, -CAFE_TERRACE_DEPTH / 2),
                             (CAFE_TERRACE_WIDTH / 2, CAFE_TERRACE_DEPTH / 2),
                             (-CAFE_TERRACE_WIDTH / 2, CAFE_TERRACE_DEPTH / 2))]
out['grounds'].append({'id': 'plaza-cafe-terrace', 'type': 'cafe_terrace', 'color': '#c6b99f', 'poly': CAFE_TERRACE})
CAFE_ENTRY = [round((CAFE_TERRACE[1][0] + CAFE_TERRACE[2][0]) / 2, 2),
              round((CAFE_TERRACE[1][1] + CAFE_TERRACE[2][1]) / 2, 2)]
CAFE_TABLES = [[round(CAFE_TERRACE_CENTER[0] + offset * math.cos(CAFE_TERRACE_ANGLE), 2),
                round(CAFE_TERRACE_CENTER[1] + offset * math.sin(CAFE_TERRACE_ANGLE), 2)]
               for offset in (-4.5, 0, 4.5)]
out['cafe'] = {'entry': CAFE_ENTRY, 'labelAt': list(CAFE_TERRACE_CENTER), 'accessPoint': [72.0, 126.0],
               'tables': CAFE_TABLES}
out['seatingModels'] = [[52.4, 139.0], [35.1, 140.6], [20.4, 123.1]]
blocked.append(Polygon(CAFE_TERRACE).buffer(2.2))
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
WALKABLE_HIGHWAYS = {'footway', 'pedestrian', 'path', 'steps', 'residential', 'service', 'unclassified', 'tertiary'}
CLIP = Polygon(Tr(boundary['geometry'])).buffer(70)
NAV_CLIP = Polygon(Tr(boundary['geometry']))
_tr = next((g for g in grounds if g['properties']['type'] == 'running_track'), None)
TRACK = Polygon(Tr(_tr['geometry'])) if _tr else None
AMPHI_ROAD_BYPASS = [[-15.0, 175.0], [-1.0, 181.5], [34.0, 185.0], [60.0, 170.0], [68.0, 148.0], [72.0, 126.0]]
CAFE_TO_AB4_ROAD = [[42.33, 109.37], [48.0, 110.0], [55.0, 101.0], [66.0, 88.0], [77.01, 74.43]]
AB4_ENTRANCE_WALKWAY = [[17.11, 65.13], [11.43, 66.31]]
MARKED_GREY_ROAD = [[72.0, 126.0], [73.96, 116.32], [75.97, 106.44]]
MARKED_BLACK_ROAD = [[71.51, 128.71], [93.0, 105.77]]
DEPOT_ACCESS_ROAD = [[34.0, 185.0], [34.0, 226.0], [34.0, 234.0], [-10.0, 241.0], [-10.0, 284.0]]
DEPOT_DOOR_ACCESS = [[-10.0, 268.31], [4.4, 268.31]]
BLUE_ROAD_PATCH = [[-15.0, 175.0], [-1.0, 181.5], [14.6, 184.0]]
RED_ROAD_MARKERS = [(113.81, 240.96), (85.7, 281.26)]
MARKED_TREE = Point(68.4, 116.6)
ORANGE_ROAD_REMOVAL_AREA = Polygon([
    [78.03, 102.93], [80.59, 96.0], [82.01, 85.33], [81.6, 78.22],
    [78.23, 74.18], [74.98, 76.63], [74.7, 83.22], [70.88, 88.42],
    [65.2, 91.88], [57.82, 95.21], [54.45, 99.19], [50.06, 102.37],
    [45.68, 103.56], [47.61, 107.46], [51.41, 110.05], [56.43, 111.75],
    [61.25, 110.84], [65.01, 109.2], [69.48, 106.34], [74.59, 106.82],
])
PURPLE_ROAD_REMOVAL_AREA = Polygon([
    [72.7, 96.66], [77.53, 94.05], [80.09, 89.51], [81.08, 83.79],
    [81.3, 78.68], [77.88, 74.07], [71.94, 72.06], [65.29, 71.59],
    [59.48, 72.01], [54.35, 75.67], [51.95, 80.42], [51.84, 85.51],
    [53.76, 90.38], [58.49, 94.26], [64.51, 96.75], [70.07, 97.06],
])
RED_ROAD_REMOVAL_AREA = Polygon([
    [81.52, 96.61], [77.67, 96.46], [73.0, 98.05], [68.64, 99.67],
    [65.19, 102.62], [64.15, 106.15], [68.56, 108.8], [67.95, 117.56],
    [69.48, 118.96], [73.82, 115.2], [76.75, 117.37], [81.14, 114.53],
    [85.3, 111.37], [87.9, 108.01], [87.63, 103.41], [85.96, 98.04],
])
PURPLE_AREA_TREES = [[77.5, 88.5, 1.1, 2], [73.5, 81.0, 1.15, 0],
                     [57.5, 92.0, 1.0, 1], [68.0, 88.0, 1.1, 3]]
AMPHI_FOREGROUND_TREES = [[21.0, 162.5, 1.15, 2], [15.0, 158.0, 1.0, 0],
                          [28.0, 165.5, 1.1, 1], [14.0, 165.5, 1.05, 3],
                          [27.0, 158.0, 1.0, 2], [22.0, 170.0, 1.12, 0]]
amphi_road_rerouted = False
green_road_removed = False
red_forest_road_removed = False

def append_road(road):
    line = LineString(road['pts'])
    blocked.append(line.buffer(road['w'] / 2 + 2))
    remaining = line.difference(ORANGE_ROAD_REMOVAL_AREA).difference(PURPLE_ROAD_REMOVAL_AREA).difference(RED_ROAD_REMOVAL_AREA)
    parts = list(remaining.geoms) if hasattr(remaining, 'geoms') else [remaining]
    for part in parts:
        if part.geom_type != 'LineString' or part.length < 0.5:
            continue
        pts = [[round(x, 2), round(y, 2)] for x, y in part.coords]
        out['roads'].append({**road, 'pts': pts})

for f in roads:
    p = f['properties']; pts = Tl(f['geometry'])
<<<<<<< Updated upstream
    if CLIP is None: CLIP = Polygon(Tr(boundary['geometry'])).buffer(70)
    seg = LineString(pts).intersection(CLIP)
    if seg.is_empty: continue
    parts = list(seg.geoms) if hasattr(seg, 'geoms') else [seg]
    parts = [q for q in parts if q.geom_type == 'LineString' and q.length > 3]
    if not parts: continue
    line = max(parts, key=lambda q: q.length)
    if TRACK is not None and line.intersection(TRACK).length > 0.3 * line.length: continue   # OSM line drawn across the sports field
    pts = [(round(a, 2), round(b, 2)) for a, b in line.coords]
    if (p.get('name') == 'Campus Access Road' and p['highway'] == 'tertiary' and
            all(any(math.dist(point, marker) < 5 for point in pts) for marker in RED_ROAD_MARKERS)):
        red_forest_road_removed = True
        continue
    if (not green_road_removed and p.get('name') == 'Campus Access Road' and p['highway'] == 'service' and
            any(math.hypot(x - 3.49, y - 86.46) < 2 for x, y in pts) and
            any(math.hypot(x - 39.26, y - 82.33) < 2 for x, y in pts)):
        green_road_removed = True
        continue
    if (not amphi_road_rerouted and p.get('name') == 'Campus Access Road' and p['highway'] == 'residential' and
            any(math.hypot(x - 27.01, y - 114.57) < 2 for x, y in pts)):
        start = min(range(len(pts)), key=lambda i: math.hypot(pts[i][0] + 13.09, pts[i][1] - 159.01))
        end = min(range(len(pts)), key=lambda i: math.hypot(pts[i][0] - 42.33, pts[i][1] - 109.37))
        if start >= end or math.hypot(pts[start][0] + 13.09, pts[start][1] - 159.01) > 5 or math.hypot(pts[end][0] - 42.33, pts[end][1] - 109.37) > 5:
            raise RuntimeError('Unable to safely reroute the road around the expanded amphitheatre')
        pts = pts[:start + 1] + AMPHI_ROAD_BYPASS + pts[end:]
        amphi_road_rerouted = True
    w = WIDTH.get(p['highway'], 4)
    if p.get('is_primary') and not p.get('is_pedestrian'): w = max(w, 7)
    append_road({'name': p['name'], 'kind': p['highway'], 'ped': bool(p.get('is_pedestrian')), 'w': w, 'pts': pts})
if not red_forest_road_removed:
    raise RuntimeError('Unable to find the red-marked forest road for removal')
if not amphi_road_rerouted:
    raise RuntimeError('Unable to find the road segment that must bypass the expanded amphitheatre')
if not green_road_removed:
    raise RuntimeError('Unable to find the road segment marked for removal near Academic Block IV')
append_road({'name': 'Campus Access Road', 'kind': 'service', 'ped': False, 'w': 4.5, 'pts': CAFE_TO_AB4_ROAD})
append_road({'name': 'AB-IV access footpath', 'kind': 'footway', 'ped': True, 'w': 2.4, 'pts': AB4_ENTRANCE_WALKWAY})
append_road({'name': 'Campus Access Road', 'kind': 'service', 'ped': False, 'w': 4.5, 'pts': MARKED_GREY_ROAD})
append_road({'name': 'Campus Access Road', 'kind': 'service', 'ped': False, 'w': 4.5, 'pts': MARKED_BLACK_ROAD})
append_road({'name': 'Campus Access Road', 'kind': 'service', 'ped': False, 'w': 4.5, 'pts': DEPOT_ACCESS_ROAD})
append_road({'name': 'Student Parking and Substation access road', 'kind': 'service', 'ped': False, 'w': 4.5, 'pts': DEPOT_DOOR_ACCESS})
append_road({'name': 'Campus Access Road', 'kind': 'service', 'ped': False, 'w': 9.0, 'pts': BLUE_ROAD_PATCH})

def trim_line_start(line, distance):
    if distance <= 0:
        return line
    if distance >= line.length:
        raise RuntimeError('Compound wall gate removes the full wall path')
    coords = list(line.coords)
    remaining = distance
    for i, (start, end) in enumerate(zip(coords, coords[1:])):
        segment_length = math.dist(start, end)
        if remaining <= segment_length:
            point = line.interpolate(distance)
            return LineString([point.coords[0], *coords[i + 1:]])
        remaining -= segment_length
    raise RuntimeError('Unable to place compound wall gate')

def line_substring(line, start, end):
    coords = [line.interpolate(start).coords[0]]
    travelled = 0
    line_coords = list(line.coords)
    for a, b in zip(line_coords, line_coords[1:]):
        travelled += math.dist(a, b)
        if start < travelled < end:
            coords.append(b)
    coords.append(line.interpolate(end).coords[0])
    return LineString(coords)

for wall in COMPOUND_WALLS:
    paths = []
    for path in wall['paths']:
        line = LineString(path['pts'])
        if 'offset' in path:
            line = line.parallel_offset(path['offset'], path['side'], join_style=2)
        if line.geom_type != 'LineString':
            raise RuntimeError(f"Unable to create compound wall path {wall['id']}")
        line = trim_line_start(line, path.get('startGap', 0))
        wall_segments = [line]
        if 'gapAt' in path:
            gap_center = line.project(Point(*path['gapAt']))
            half_gap = path['gapWidth'] / 2
            if gap_center <= half_gap or gap_center + half_gap >= line.length:
                raise RuntimeError(f"Unable to place compound wall access opening {wall['id']}")
            wall_segments = [
                line_substring(line, 0, gap_center - half_gap),
                line_substring(line, gap_center + half_gap, line.length),
            ]
        for segment in wall_segments:
            pts = [[round(x, 2), round(y, 2)] for x, y in segment.coords]
            if paths and paths[-1][-1] == pts[0]:
                paths[-1].extend(pts[1:])
            else:
                paths.append(pts)
            blocked.append(segment.buffer(wall['width'] / 2 + 1.5))
    out['compoundWalls'].append({**{key: wall[key] for key in ('id', 'width', 'height', 'color')}, 'paths': paths})

=======
    visual = LineString(pts).intersection(CLIP)
    if not visual.is_empty:
        parts = [visual] if visual.geom_type == 'LineString' else [q for q in visual.geoms if q.geom_type == 'LineString']
        parts = [q for q in parts if q.length > 3]
        if parts:
            line = max(parts, key=lambda q: q.length)
            if TRACK is None or line.intersection(TRACK).length <= 0.3 * line.length:
                visual_pts = [(round(a, 2), round(b, 2)) for a, b in line.coords]
                w = WIDTH.get(p['highway'], 4)
                if p.get('is_primary') and not p.get('is_pedestrian'): w = max(w, 7)
                out['roads'].append({'name': p['name'], 'kind': p['highway'], 'ped': bool(p.get('is_pedestrian')), 'w': w, 'pts': visual_pts})
                blocked.append(LineString(visual_pts).buffer(w / 2 + 2))
    if p.get('is_pedestrian') is not True and p['highway'] not in WALKABLE_HIGHWAYS: continue
    navigable = LineString(pts).intersection(NAV_CLIP)
    if navigable.is_empty: continue
    parts = [navigable] if navigable.geom_type == 'LineString' else [q for q in navigable.geoms if q.geom_type == 'LineString']
    for line in parts:
        if line.length <= 3: continue
        if TRACK is not None and line.intersection(TRACK).length > 0.3 * line.length: continue
        route_pts = [(round(a, 2), round(b, 2)) for a, b in line.coords]
        w = WIDTH.get(p['highway'], 4)
        if p.get('is_primary') and not p.get('is_pedestrian'): w = max(w, 7)
        out['navigationRoads'].append({'name': p['name'], 'kind': p['highway'], 'ped': bool(p.get('is_pedestrian')), 'w': w, 'pts': route_pts})
>>>>>>> Stashed changes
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
        if free.contains(pt) and MARKED_TREE.distance(pt) >= 1.0:
            inside = bnd.contains(pt)
            far = 0 if inside else bnd.exterior.distance(pt)
            keep = rng.random() < (0.62 if inside else 0.9 if far < 70 else max(0.18, 0.75 - far / 400))
            if keep:
                s = round(rng.uniform(0.75, 1.35) * (1.15 if not inside else 1.0), 2)
                if inside and rng.random() < 0.16: out['palms'].append([round(px, 1), round(py, 1), s])
                else: out['trees'].append([round(px, 1), round(py, 1), s, rng.randint(0, 3)] + ([1] if far > 90 else []))   # 5th value 1 = distant: simpler crown
        x += S
    y += S * 0.88
for tree in PURPLE_AREA_TREES:
    if all(math.hypot(tree[0] - existing[0], tree[1] - existing[1]) > 6
           for existing in out['trees'] + out['palms']):
        out['trees'].append(tree)
for tree in AMPHI_FOREGROUND_TREES:
    if all(math.hypot(tree[0] - existing[0], tree[1] - existing[1]) > 6
           for existing in out['trees'] + out['palms']):
        out['trees'].append(tree)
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
