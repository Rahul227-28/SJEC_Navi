/*
 * Builds docs/data/sjec_campus.js: the whole SJEC campus as one navigable map.
 *  - Academic Block III: all floors from data/block3.js (same coordinates)
 *  - every other building: an entrance on the ground floor (floors can be added later)
 *  - outdoor paths: every road and footpath from data/sjec_outdoor.js (OpenStreetMap)
 *  - outdoor places: main gate, sports ground, Josarena and courts
 * Run: npm run build:campus-data   (after tools/build_sjec_outdoor.py)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isPublicRoadType, selectPedestrianRoads } from './pedestrian.js';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
global.window = global;
const DOCS = path.join(__dirname, '..');
eval(fs.readFileSync(path.join(DOCS, 'data', 'block3.js'), 'utf8'));
eval(fs.readFileSync(path.join(DOCS, 'data', 'sjec_outdoor.js'), 'utf8'));
const B3 = window.BLOCK3, OD = window.SJEC_OUTDOOR;
const r2 = (v) => Math.round(v * 100) / 100;
const P = (p) => [r2(p[0]), r2(p[1])];
// ---------- geometry helpers ----------
const proj = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1;
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L; t = Math.max(0, Math.min(1, t));
  return { x: a[0] + dx * t, y: a[1] + dy * t, t };
};
const centroid = (poly) => poly.reduce((s, p) => [s[0] + p[0] / poly.length, s[1] + p[1] / poly.length], [0, 0]);
const inside = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c; } return c; };
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const pointOnSegment = (pt, a, b, tolerance = 0.025) => { const q = proj(pt, a, b); return Math.hypot(q.x - pt[0], q.y - pt[1]) <= tolerance; };
const onBoundary = (pt, poly) => poly.some((a, i) => pointOnSegment(pt, a, poly[(i + 1) % poly.length]));
const coveredByBoundary = (pt) => inside(pt, OD.boundary) || onBoundary(pt, OD.boundary);
const insideObstacle = (pt, poly) => !onBoundary(pt, poly) && inside(pt, poly);
function nearestBoundaryPoint(pt) {
  let best = null;
  OD.boundary.forEach((a, i) => {
    const q = proj(pt, a, OD.boundary[(i + 1) % OD.boundary.length]);
    const d = Math.hypot(q.x - pt[0], q.y - pt[1]);
    if (!best || d < best.d) best = { d, p: [q.x, q.y] };
  });
  return best;
}
function segmentCuts(a, b, poly, cuts) {
  const r = [b[0] - a[0], b[1] - a[1]], length2 = r[0] * r[0] + r[1] * r[1] || 1;
  for (let i = 0; i < poly.length; i++) {
    const c = poly[i], d = poly[(i + 1) % poly.length];
    const s = [d[0] - c[0], d[1] - c[1]], q = [c[0] - a[0], c[1] - a[1]], denominator = cross(r, s);
    if (Math.abs(denominator) < 1e-10) {
      if (Math.abs(cross(q, r)) > 0.025 * Math.sqrt(length2)) continue;
      for (const point of [c, d]) {
        const t = ((point[0] - a[0]) * r[0] + (point[1] - a[1]) * r[1]) / length2;
        if (t >= -1e-9 && t <= 1 + 1e-9) cuts.push(Math.max(0, Math.min(1, t)));
      }
      continue;
    }
    const t = cross(q, s) / denominator, u = cross(q, r) / denominator;
    if (t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) cuts.push(Math.max(0, Math.min(1, t)));
  }
}
function clipWalkSegment(segment, obstacles) {
  const { a, b } = segment, dx = b[0] - a[0], dy = b[1] - a[1], cuts = [0, 1];
  const activeObstacles = obstacles.filter((obstacle) => obstacle.blockId !== segment.entranceBlock);
  segmentCuts(a, b, OD.boundary, cuts);
  activeObstacles.forEach(({ poly }) => segmentCuts(a, b, poly, cuts));
  cuts.sort((x, y) => x - y);
  const unique = cuts.filter((t, i) => i === 0 || t - cuts[i - 1] > 1e-8), pieces = [];
  for (let i = 1; i < unique.length; i++) {
    const t0 = unique[i - 1], t1 = unique[i], t = (t0 + t1) / 2;
    if (t1 - t0 < 1e-9) continue;
    const mid = [a[0] + dx * t, a[1] + dy * t];
    if (!coveredByBoundary(mid) || activeObstacles.some(({ poly }) => insideObstacle(mid, poly))) continue;
    const clippedA = P([a[0] + dx * t0, a[1] + dy * t0]);
    const clippedB = P([a[0] + dx * t1, a[1] + dy * t1]);
    if (Math.hypot(clippedB[0] - clippedA[0], clippedB[1] - clippedA[1]) <= 0.01) continue;
    pieces.push({
      ...segment,
      a: clippedA,
      b: clippedB,
    });
  }
  return pieces;
}

// ---------- outdoor walkways from the roads ----------
const walk = [];
selectPedestrianRoads(OD.roads || OD.navigationRoads).forEach((r) => {
  for (let i = 1; i < r.pts.length; i++) walk.push({ a: P(r.pts[i - 1]), b: P(r.pts[i]), zone: 'walkway', w: r.w });
});
const roadSegs = walk.slice();
const entranceReferenceSegs = (OD.roads || []).filter((r) => !isPublicRoadType(r.kind))
  .flatMap((r) => r.pts.slice(1).map((point, i) => ({ a: P(r.pts[i]), b: P(point), zone: 'entrance-reference' })));
function nearestOnRoads(pt, segments = roadSegs) {
  let best = null;
  segments.forEach((s) => { const q = proj(pt, s.a, s.b); const d = Math.hypot(q.x - pt[0], q.y - pt[1]); if (!best || d < best.d) best = { d, p: [q.x, q.y], s }; });
  return best;
}
// a path from a point to the nearest road; the road segment is split exactly there so the graph joins up
<<<<<<< Updated upstream
function linkToRoad(pt, maxDistance = 2) {
  const n = nearestOnRoads(pt);
  if (n.d < 0.05) return P(pt);
  if (n.d > maxDistance) return P(pt);
  walk.push({ a: P(pt), b: P(n.p), zone: 'walkway' });
=======
function linkToRoad(pt, entranceBlock) {
  const n = nearestOnRoads(pt);
  if (n.d < 0.05) return P(pt);
  if (!Number.isFinite(n.s.w) || n.d > Math.min(2, n.s.w / 2)) return P(pt);
  walk.push({ a: P(pt), b: P(n.p), zone: 'walkway', kind: 'entrance', entranceBlock });
>>>>>>> Stashed changes
  return P(n.p);
}

// ---------- blocks ----------
const blocks = [];
const SHORT = { 'bldg-ab1': 'AB-I', 'bldg-ab2': 'AB-II', 'bldg-ab3': 'AB-III', 'bldg-ab4': 'AB-IV', 'bldg-admin': 'Admin Block', 'bldg-chapel': 'St Pio Chapel', 'bldg-gents-hostel': 'Boys Hostel', 'bldg-girls-hostel': 'Girls Hostel', 'bldg-canteen-main': 'Canteen', 'bldg-stationery': 'Stationery', 'bldg-hotel': 'Hotel', 'bldg-canara': 'Canara Bank & ATM', 'bldg-pnb': 'Punjab National Bank', 'bldg-mech-complex': 'Mechanical Dept', 'bldg-mech-workshop': 'Workshops', 'bldg-civil-south': 'Civil Labs', 'bldg-bethania': 'Bethania House', 'bldg-guesthouse': 'Guest House', 'bldg-parking-pavilion': 'Parking Pavilion', 'bldg-scholars-a': 'Staff Residence A', 'bldg-scholars-b': 'Staff Residence B', 'bldg-student-parking': 'Student Parking', 'bldg-substation': 'Substation', 'bldg-lassi-corner': 'Lassi Corner' };
const idOf = (bid) => bid.replace('bldg-', '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const floorsG = { G: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
const corrBy = { G: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };

// Academic Block III: rooms, corridors and lifts/stairs exactly as in block3.js
const xs = B3.outline.map((p) => p[0]), ys = B3.outline.map((p) => p[1]);
blocks.push({ id: 'AB3', name: 'Academic Block III', short: 'AB-III', badge: 'III', osm: 'bldg-ab3', indoor: true, floors: B3.floors.map((f) => f.code), rect: [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)], outline: B3.outline });
B3.floors.forEach((F) => {
  F.rooms.forEach((rm) => floorsG[F.code].push(Object.assign({}, rm, { block: 'AB3' })));
  (F.corridors || B3.corridors).forEach((c) => { const s = Array.isArray(c) ? { a: c[0], b: c[1] } : c; corrBy[F.code].push({ a: s.a, b: s.b, zone: 'AB3' }); });
});
// the main entrance on the west side: inside piece (part of the block) + path out to the road
corrBy.G.push({ a: [0, 14.8], b: [5.5, 14.8], zone: 'AB3' });
walk.push({ a: [0, 14.8], b: [-4, 14.8], zone: 'walkway', kind: 'entrance', entranceBlock: 'AB3' });
linkToRoad([-4, 14.8], 'AB3');

// Academic Blocks I and II and the Administrative Block: floors digitised from the architect's plans (tools/plans, tools/sjec_plans.json)
const PLANS = JSON.parse(fs.readFileSync(path.join(__dirname, 'sjec_plans.json'), 'utf8'));
const BADGE = { AB1: 'I', AB2: 'II', ADMIN: 'A' };
const extraConn = [];
Object.values(PLANS).forEach((pb) => {
  const xsb = pb.outline.map((p) => p[0]), ysb = pb.outline.map((p) => p[1]);
  const floorNames = {}, floorShort = {}, floorOutlines = {};
  pb.floors.forEach((F) => { if (F.outline) floorOutlines[F.code] = F.outline.map(P); floorNames[F.code] = F.label; floorShort[F.code] = { 'Lower Ground Floor': 'LG', 'Upper Ground Floor': 'UG', 'Mezzanine': 'M', 'Ground Floor': 'G', 'First Floor': '1', 'Second Floor': '2', 'Third Floor': '3', 'Fourth Floor': '4', 'Fifth Floor': '5' }[F.label] || F.code; });
  blocks.push({ id: pb.id, name: pb.name, short: pb.short, badge: BADGE[pb.id], osm: pb.osm, indoor: true, floors: pb.floors.map((F) => F.code), floorNames, floorShort, floorOutlines,
    rect: [Math.min(...xsb), Math.min(...ysb), Math.max(...xsb) - Math.min(...xsb), Math.max(...ysb) - Math.min(...ysb)], outline: pb.outline.map(P) });
  pb.floors.forEach((F) => {
    const used = new Set();
    F.rooms.forEach((rm, i) => {
      let name = rm.name.replace(/\bClass Room\b/g, 'Classroom');
      if (used.has(name)) { const base = name.replace(/ \d+$/, ''); let k = 2; while (used.has(`${base} ${k}`)) k++; name = `${base} ${k}`; }
      used.add(name);
      floorsG[F.code].push({ id: `${pb.id}-${F.code}-${String(i + 1).padStart(2, '0')}`, name, type: rm.type, block: pb.id, rect: rm.rect, door: P(rm.door), verify: true });
    });
    // corridors that cross in the middle become a proper junction: split both at the crossing
    let segs = F.corridors.map(([a, b]) => [a, b]);
    for (let changed = true, guard = 0; changed && guard < 50; guard++) {
      changed = false;
      outer: for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
        const [p, p2] = segs[i], [q, q2] = segs[j];
        const r = [p2[0] - p[0], p2[1] - p[1]], sv = [q2[0] - q[0], q2[1] - q[1]], den = r[0] * sv[1] - r[1] * sv[0];
        if (Math.abs(den) < 1e-9) continue;
        const t = ((q[0] - p[0]) * sv[1] - (q[1] - p[1]) * sv[0]) / den, u = ((q[0] - p[0]) * r[1] - (q[1] - p[1]) * r[0]) / den;
        const eps = 0.02; if (t < -eps || t > 1 + eps || u < -eps || u > 1 + eps) continue;
        const X = P([p[0] + r[0] * t, p[1] + r[1] * t]);
        const inner = (t > eps && t < 1 - eps) || (u > eps && u < 1 - eps); if (!inner) continue;
        const rep = [];
        if (t > eps && t < 1 - eps) rep.push([i, [[p, X], [X, p2]]]); else rep.push([i, [[t <= eps ? X : p, t <= eps ? p2 : X]]]);
        if (u > eps && u < 1 - eps) rep.push([j, [[q, X], [X, q2]]]); else rep.push([j, [[u <= eps ? X : q, u <= eps ? q2 : X]]]);
        rep.sort((x, y) => y[0] - x[0]).forEach(([k, parts]) => segs.splice(k, 1, ...parts));
        changed = true; break outer;
      }
    }
    segs.forEach(([a, b]) => { if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.05) corrBy[F.code].push({ a: P(a), b: P(b), zone: pb.id }); });
  });
  pb.connectors.forEach((c) => extraConn.push({ id: c.id, name: c.name, kind: c.kind, rect: c.rect, door: P(c.door), floors: c.floors, block: pb.id, costPerFloor: c.kind === 'lift' ? 20 : 14 }));
  // entrances: inside end belongs to the block, then a path out to the road
  // (the Admin Block's main entrance is on the upper ground floor: its steps (ADM-ENT) start right at the entrance)
  pb.entrances.forEach((e, k) => {
    const g = pb.floors[0];
    let best = null;
    g.corridors.forEach(([a, b]) => { const q = proj(e, a, b); const d = Math.hypot(q.x - e[0], q.y - e[1]); if (!best || d < best.d) best = { d, p: [q.x, q.y] }; });
    if (best && best.d > 0.05 && !(pb.id === 'ADMIN' && k === 0)) corrBy.G.push({ a: P(best.p), b: P(e), zone: pb.id, kind: 'entrance' });
    floorsG.G.push({ id: k ? `${pb.id}-ENT${k + 1}` : `${pb.id}-ENT`, name: `${pb.short} entrance${k ? ' ' + (k + 1) : ''}`, type: 'lobby', block: pb.id, rect: [r2(e[0] - 1.5), r2(e[1] - 1.5), 3, 3], door: P(e), landmark: true, entranceSource: 'architect-plan' });
    linkToRoad(e, pb.id);
  });
});

const gateB = OD.buildings.find((b) => b.id === 'bldg-main-gate'), gateDoor = gateB && gateB.gate ? gateB.gate.at : [0, 0];
const gateGeo = (() => {
  const fit = OD.fit;
  if (!gateB || !fit || !fit.origin) return null;
  let osmCentroid = fit.osmCentroid, blockCentroid = fit.block3Centroid;
  if (!osmCentroid || !blockCentroid) {
    const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'sjec', 'sjec_real_buildings.json'), 'utf8'));
    const ab3 = raw.features.find((f) => f.properties.id === 'bldg-ab3');
    if (!ab3) throw new Error('Cannot derive GPS anchor: the OSM Academic Block III footprint is missing.');
    const polygonCentroid = (poly) => {
      let area2 = 0, x = 0, y = 0;
      for (let i = 0; i < poly.length; i++) {
        const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length], cross = ax * by - bx * ay;
        area2 += cross; x += (ax + bx) * cross; y += (ay + by) * cross;
      }
      if (Math.abs(area2) < 1e-9) throw new Error('Cannot derive GPS anchor from a degenerate campus footprint.');
      return [x / (3 * area2), y / (3 * area2)];
    };
    const [lon0, lat0] = fit.origin, kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110540;
    const osmPoly = ab3.geometry.coordinates[0].map(([lon, lat]) => [(lon - lon0) * kx, (lat - lat0) * ky]);
    osmCentroid = polygonCentroid(osmPoly);
    blockCentroid = polygonCentroid(B3.outline);
  }
  const [lon0, lat0] = fit.origin, [osmX, osmY] = osmCentroid, [blockX, blockY] = blockCentroid;
  const angle = fit.rotateDeg * Math.PI / 180, dx = gateDoor[0] - blockX, dy = gateDoor[1] - blockY;
  const east = osmX + dx * Math.cos(angle) + dy * Math.sin(angle);
  const north = osmY - dx * Math.sin(angle) + dy * Math.cos(angle);
  const anchor = {
    lat: lat0 + north / 110540,
    lng: lon0 + east / (111320 * Math.cos(lat0 * Math.PI / 180)),
    x: gateDoor[0],
    y: gateDoor[1],
    rotation: fit.rotateDeg,
  };
  return Object.values(anchor).every(Number.isFinite) ? anchor : null;
})();
// every other building: entrance on the side facing the nearest path
OD.buildings.forEach((b) => {
  if (b.id === 'bldg-ab3' || b.id === 'bldg-main-gate' || Object.values(PLANS).some((pb) => pb.osm === b.id)) return;
  const id = idOf(b.id), poly = b.poly;
  // the point of the outline closest to a road (or, for a few buildings, closest to the path people really use)
  const TOWARD = { 'bldg-stationery': [-225, 35], 'bldg-pnb': [-226, 49], 'bldg-hotel': gateDoor, 'bldg-canara': gateDoor };   // hotel and bank: cross the highway straight to the gate
  let best = null;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], c = poly[(i + 1) % poly.length];
    for (let t = 0.1; t <= 0.9; t += 0.1) {
      const p = [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t];
      const n = TOWARD[b.id] ? { d: Math.hypot(p[0] - TOWARD[b.id][0], p[1] - TOWARD[b.id][1]) } : nearestOnRoads(p, entranceReferenceSegs);
      if (!best || n.d < best.d) best = { d: n.d, p, edge: [a, c] };
    }
  }
  if (b.id === 'bldg-lassi-corner' && OD.lassi) {
    best = { d: 0, p: OD.lassi.entry, edge: [poly[2], poly[3]] };
  } else if (b.id === 'bldg-castle-cafe' && OD.castle) {
    const edge = Number.isInteger(OD.castle.entryEdge) ? OD.castle.entryEdge : 0;
    best = { d: 0, p: OD.castle.entry, edge: [poly[edge], poly[(edge + 1) % poly.length]] };
  }
  const [a, c] = best.edge; const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
  let nx = (c[1] - a[1]) / L, ny = -(c[0] - a[0]) / L;               // edge normal; flip to point inwards
  const mid = [best.p[0] + nx * 2, best.p[1] + ny * 2];
  if (!inside(mid, poly)) { nx = -nx; ny = -ny; }
  const door = P(best.p), ctr = [door[0] + nx * 2, door[1] + ny * 2];
  const xsb = poly.map((p) => p[0]), ysb = poly.map((p) => p[1]);
  blocks.push({ id, name: b.name, short: SHORT[b.id] || b.short, osm: b.id, indoor: false, floors: ['G'], rect: [Math.min(...xsb), Math.min(...ysb), Math.max(...xsb) - Math.min(...xsb), Math.max(...ysb) - Math.min(...ysb)], outline: poly.map(P) });
<<<<<<< Updated upstream
  floorsG.G.push({ id: `${id}-ENT`, name: `${SHORT[b.id] || b.name} entrance`, type: 'lobby', block: id, rect: [r2(ctr[0] - 1.5), r2(ctr[1] - 1.5), 3, 3], door, landmark: true });
  if (b.id === 'bldg-lassi-corner' && OD.lassi) {
    walk.push({ a: P(OD.lassi.entry), b: P(OD.lassi.accessPoint), zone: 'walkway' });
  } else if (b.id === 'bldg-castle-cafe' && OD.castle) {
    walk.push({ a: P(OD.castle.entry), b: P(OD.castle.accessPoint), zone: 'walkway' });
  } else if (!TOWARD[b.id]) linkToRoad(door);
=======
  floorsG.G.push({ id: `${id}-ENT`, name: `${SHORT[b.id] || b.name} entrance`, type: 'lobby', block: id, rect: [r2(ctr[0] - 1.5), r2(ctr[1] - 1.5), 3, 3], door, landmark: true, entranceSource: 'estimated-building-side', entranceVerified: false });
>>>>>>> Stashed changes
});

// outdoor places anyone can start from or walk to
const gate = OD.buildings.find((b) => b.id === 'bldg-main-gate');
const outdoor = [];
if (gate) {
  const mappedGate = gate.gate ? gate.gate.at : centroid(gate.poly);
  const boundaryEntry = coveredByBoundary(mappedGate) ? { d: 0, p: mappedGate } : nearestBoundaryPoint(mappedGate);
  const mappedRoad = boundaryEntry && nearestOnRoads(boundaryEntry.p);
  const at = boundaryEntry && mappedRoad && mappedRoad.d <= 1 ? P(boundaryEntry.p) : P(mappedGate);
  outdoor.push({ id: 'G-MAINGATE', name: 'Main Gate', type: 'gate', at });
}
const gr = (t) => OD.grounds.find((g) => g.type === t || g.id === t);
const pitch = gr('football_pitch'); if (pitch) outdoor.push({ id: 'G-GROUND', name: 'Sports Ground', type: 'outdoor', at: centroid(pitch.poly) });
const bb = gr('basketball_court'); if (bb) outdoor.push({ id: 'G-BASKETBALL', name: 'Basketball Court', type: 'outdoor', at: centroid(bb.poly) });
(OD.courts || []).forEach((court) => outdoor.push({ id: court.id, name: court.name, type: 'outdoor', at: court.entry }));
const sq = gr('plaza-student-square'); if (sq) outdoor.push({ id: 'G-SQUARE', name: 'Student Square', type: 'outdoor', at: centroid(sq.poly) });
if (OD.amphi) {
  const [dx, dy] = OD.amphi.entryOffset || [0, -OD.amphi.r * 0.2];
  outdoor.push({ id: 'G-JOSARENA', name: 'AmphiTheatre', type: 'outdoor', at: [OD.amphi.x + dx, OD.amphi.y + dy] });
}
if (OD.cafe) outdoor.push({ id: 'G-CAFE-LOUNGE', name: 'Cafe Seating Area', type: 'outdoor', at: OD.cafe.labelAt || OD.cafe.entry, doorAt: OD.cafe.entry, accessPoint: OD.cafe.accessPoint });
const lawn = gr('lawn-admin-roundabout'); if (lawn) outdoor.push({ id: 'G-STATUE', name: 'St Joseph Statue (roundabout)', type: 'outdoor', at: centroid(lawn.poly) });
outdoor.forEach((o) => {
  // Snap a place to a mapped path only when its coordinate is already within 2 m.
  const n = nearestOnRoads(o.accessPoint || o.at);
  const doorAt = o.doorAt || o.at;
  const door = o.accessPoint || o.id === 'G-JOSARENA' || n.d > 2 ? P(doorAt) : P(n.p);
  if (o.id === 'G-JOSARENA') {
    if (n.d > 0.05) walk.push({ a: P(n.p), b: door, zone: 'walkway' });
  }
  if (o.accessPoint) {
    if (n.d > 2) throw new Error(`${o.name} access point is too far from a mapped walkway (${n.d.toFixed(2)} m).`);
    const access = P(o.accessPoint);
    if (n.d > 0.05) walk.push({ a: P(n.p), b: access, zone: 'walkway' });
    walk.push({ a: access, b: door, zone: 'walkway' });
  }
  const place = { id: o.id, name: o.name, type: o.type, rect: [r2(o.at[0] - 2), r2(o.at[1] - 2), 4, 4], door, landmark: true };
  floorsG.G.push(place);
});
if (OD.amphi && OD.amphi.accessPath) {
  const chapel = floorsG.G.find((place) => place.id === 'CHAPEL-ENT');
  const entrance = floorsG.G.find((place) => place.id === 'G-JOSARENA');
  if (!chapel || !entrance) throw new Error('Cannot build the chapel-side amphitheatre access path.');
  const points = [chapel.door, ...OD.amphi.accessPath, entrance.door];
  for (let i = 1; i < points.length; i++) {
    walk.push({ a: P(points[i - 1]), b: P(points[i]), zone: 'walkway' });
  }
}

// ---------- connectors (lifts and stairs of AB-III) ----------
const connectors = B3.connectors.map((c) => Object.assign({}, c, { block: 'AB3', name: c.name.replace(/^Main /, 'AB-III Main ') })).concat(extraConn);

// ---------- inspect network connectivity without inventing links ----------
const keyOf = (p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
function components(segs) {
  const parent = new Map(); const f = (k) => { while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
  const add = (k) => { if (!parent.has(k)) parent.set(k, k); };
  // nodes = segment ends plus T-junction projections
  segs.forEach((s) => { add(keyOf(s.a)); add(keyOf(s.b)); parent.set(f(keyOf(s.a)), f(keyOf(s.b))); });
  segs.forEach((s1) => [s1.a, s1.b].forEach((pt) => segs.forEach((s2) => { if (s1 === s2) return; const q = proj(pt, s2.a, s2.b); if (Math.hypot(q.x - pt[0], q.y - pt[1]) < 0.05) parent.set(f(keyOf(pt)), f(keyOf(s2.a))); })));
  const groups = new Map(); segs.forEach((s) => { const r = f(keyOf(s.a)); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(s); });
  return [...groups.values()].sort((x, y) => y.length - x.length);
}
// ---------- node actual crossings and T-junctions ----------
function nodeNetwork(segs) {
  const X = (s1, s2) => {
    const r = [s1.b[0] - s1.a[0], s1.b[1] - s1.a[1]], q = [s2.b[0] - s2.a[0], s2.b[1] - s2.a[1]], den = r[0] * q[1] - r[1] * q[0];
    if (Math.abs(den) < 1e-9) return null;
    const t = ((s2.a[0] - s1.a[0]) * q[1] - (s2.a[1] - s1.a[1]) * q[0]) / den, u = ((s2.a[0] - s1.a[0]) * r[1] - (s2.a[1] - s1.a[1]) * r[0]) / den;
    if (t <= 1e-6 || t >= 1 - 1e-6 || u <= 1e-6 || u >= 1 - 1e-6) return null;
    return P([s1.a[0] + r[0] * t, s1.a[1] + r[1] * t]);
  };
  // Split every pair of crossing segments at the crossing point.
  let splits = 0;
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const p = X(segs[i], segs[j]); if (!p) continue;
      const a = segs[i], b = segs[j];
      segs.splice(j, 1, { ...b, a: b.a, b: p }, { ...b, a: p, b: b.b });
      segs.splice(i, 1, { ...a, a: a.a, b: p }, { ...a, a: p, b: a.b });
      splits++; j = i;   // re-check the shortened segment against the rest
    }
  }
  // A segment end lying on another segment's middle is a true T-junction.
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < segs.length; i++) {
    const s2 = segs[i];
    for (const s1 of segs) {
      if (s1 === s2) continue;
      for (const pt of [s1.a, s1.b]) {
        const q = proj(pt, s2.a, s2.b), d = Math.hypot(q.x - pt[0], q.y - pt[1]);
        if (d < 0.06 && Math.hypot(pt[0] - s2.a[0], pt[1] - s2.a[1]) > 0.1 && Math.hypot(pt[0] - s2.b[0], pt[1] - s2.b[1]) > 0.1) {
          segs.splice(i, 1, { ...s2, a: s2.a, b: P(pt) }, { ...s2, a: P(pt), b: s2.b }); splits++; i--; break;
        }
      }
      if (segs[i] !== s2) break;
    }
  }
  return { splits };
}
// footpaths people use that are not on the map (checked with people on campus)
const EXTRA_PATHS = [
  // canteen (by the old gate) -> past the workshops -> the road up to the roundabout
  [[-201.9, 27.03], [-188, 30], [-160, 38], [-133, 42]],
  // bank -> past the stationery shop -> round the canteen's west corner -> canteen door
  [[-226, 49], [-221, 43], [-225, 35], [-201.9, 27.03]],
];
EXTRA_PATHS.forEach((pl) => { for (let i = 1; i < pl.length; i++) walk.push({ a: P(pl[i - 1]), b: P(pl[i]), zone: 'walkway' }); });
(OD.courtAccess || []).forEach((access) => {
  for (let i = 1; i < access.pts.length; i++) {
    walk.push({ a: P(access.pts[i - 1]), b: P(access.pts[i]), zone: 'walkway' });
  }
});
const campusObstacleGrounds = (OD.grounds || []).filter((g) => [
  'football_pitch', 'sports_court_apron', 'basketball_court', 'court_marking_zone',
  'court_key_box', 'court_center_circle', 'court_circle', 'volleyball_court',
  'manicured_lawn', 'architectural_monument',
].includes(g.type));
const outdoorBuildingObstacles = (OD.buildings || [])
  .filter((building) => !blocks.some((block) => block.osm === building.id))
  .map((building) => building.poly);
const clippingObstacles = [
  ...(OD.buildings || []).map((building) => ({
    poly: building.poly,
    blockId: blocks.find((block) => block.osm === building.id)?.id || null,
  })),
  ...blocks.map((block) => ({ poly: block.outline, blockId: block.id })),
  ...campusObstacleGrounds.map((g) => ({ poly: g.poly, blockId: null })),
];
const campusObstacles = [...(OD.buildings || []).map((building) => building.poly), ...blocks.map((block) => block.outline), ...campusObstacleGrounds.map((g) => g.poly)];
const originalPathLength = walk.reduce((sum, segment) => sum + Math.hypot(segment.b[0] - segment.a[0], segment.b[1] - segment.a[1]), 0);
const clippedWalk = walk.flatMap((segment) => clipWalkSegment(segment, clippingObstacles));
const clippedPathLength = clippedWalk.reduce((sum, segment) => sum + Math.hypot(segment.b[0] - segment.a[0], segment.b[1] - segment.a[1]), 0);
walk.splice(0, walk.length, ...clippedWalk);
console.log(`outdoor routes clipped to campus boundary and clear areas: ${walk.length} segments, ${r2(originalPathLength - clippedPathLength)} m removed`);
const noded = nodeNetwork(walk);
const networkComponents = components(walk);
corrBy.G.push(...walk);

const floorLabel = { G: 'Ground', 1: 'First', 2: 'Second', 3: 'Third', 4: 'Fourth', 5: 'Fifth', 6: 'Sixth', 7: 'Seventh' };
const floors = Object.keys(floorsG).sort((a, b) => (a === 'G' ? -1 : b === 'G' ? 1 : a - b)).map((code) => ({ code, label: floorLabel[code], rooms: floorsG[code], corridors: corrBy[code] }));

const all = blocks.flatMap((b) => b.outline);
const cx = (Math.min(...all.map((p) => p[0])) + Math.max(...all.map((p) => p[0]))) / 2;
const cy = (Math.min(...all.map((p) => p[1])) + Math.max(...all.map((p) => p[1]))) / 2;

// ---- room numbers: block digit + floor + room on that floor, e.g. AB-III floor 7, 2nd classroom = 3702 ----
// Classrooms and tutorial rooms are numbered first and are called by their number; labs follow on in the same
// series and keep their name too ("3006 · Physics Lab 01").
// Floor part follows the floor names: Ground / Lower Ground = 0, First = 1 ... ; Upper Ground = U, Mezzanine = M.
const BLOCK_NO = { AB1: '1', AB2: '2', AB3: '3', AB4: '4' };
Object.keys(floorsG).forEach((code) => {
  const byBlock = {};
  floorsG[code].forEach((rm) => { if (BLOCK_NO[rm.block] && (rm.type === 'classroom' || rm.type === 'lab')) (byBlock[rm.block] = byBlock[rm.block] || []).push(rm); });
  Object.entries(byBlock).forEach(([bid, list]) => {
    const bk = blocks.find((b) => b.id === bid);
    const lab = (bk && bk.floorNames && bk.floorNames[code]) || (code === 'G' ? 'Ground Floor' : null);
    const fl = lab ? ({ 'Ground Floor': '0', 'Lower Ground Floor': '0', 'Upper Ground Floor': 'U', 'Mezzanine': 'M', 'First Floor': '1', 'Second Floor': '2', 'Third Floor': '3', 'Fourth Floor': '4', 'Fifth Floor': '5' }[lab] || code) : code;
    const num = (r) => { const m = r.name.match(/(\d+)\s*$/); return m ? parseInt(m[1], 10) : 999; };
    const order = (a, b) => num(a) - num(b) || a.rect[0] - b.rect[0] || b.rect[1] - a.rect[1];
    const rooms = list.filter((r) => r.type === 'classroom').sort(order), labs = list.filter((r) => r.type === 'lab').sort(order);
    rooms.concat(labs).forEach((rm, i) => {
      const no = `${BLOCK_NO[bid]}${fl}${String(i + 1).padStart(2, '0')}`;
      if (rm.type === 'classroom') { rm.alt = rm.name; rm.name = no; rm.no = ''; }
      else { rm.no = no; rm.alt = no; }
    });
  });
});

const BUILDING = {
  name: 'SJEC Campus', campus: 'St Joseph Engineering College', FLOOR_HEIGHT: B3.FLOOR_HEIGHT || 3.6,
  center: [28.75, 20], interior: false, outdoorScene: true,
  walkwayPhrase: 'along the campus path',
  types: { utility: { name: 'Service room', color: 0xc9c2b5 } },
  floorSpoken: { G: 'the ground floor' },
  hints: { west: 'towards the west side', east: 'towards the east side', north: 'towards the north side', south: 'towards the south side' },
  defaults: { from: 'G-MAINGATE', to: null }, geo: gateGeo,
  brand: { eyebrow: 'St Joseph Engineering College', title: 'SJEC Campus Navigator', caption: 'SJEC Campus', qrBase: '' },
  view: { dist: 80, distNarrow: 105, allDist: 150 },
  blocks, floors, connectors, outline: B3.outline, corridors: [],
  campusBoundary: OD.boundary.map(P),
  campusObstacles: [...outdoorBuildingObstacles, ...campusObstacleGrounds.map((g) => g.poly)].map((poly) => poly.map(P)),
};
fs.writeFileSync(path.join(DOCS, 'data', 'sjec_campus.js'), '/* SJEC campus navigation map, generated by tools/build_sjec_campus.js. Do not edit by hand:\n   change data/block3.js (Block III floors) or tools/build_sjec_outdoor.py (outside), then re-run. */\nwindow.BUILDING = ' + JSON.stringify(BUILDING) + ';\n');
console.log(`path network: ${noded.splits} crossings split, ${networkComponents.length} disconnected components retained`);
console.log(`blocks ${blocks.length} (indoor: ${blocks.filter((b) => b.indoor).map((b) => b.short).join(', ')}), places on G ${floorsG.G.length}, path segments ${walk.length}`);
