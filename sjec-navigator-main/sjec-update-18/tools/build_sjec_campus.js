/*
 * Builds docs/data/sjec_campus.js: the whole SJEC campus as one navigable map.
 *  - Academic Block III: all floors from data/block3.js (same coordinates)
 *  - every other building: an entrance on the ground floor (floors can be added later)
 *  - outdoor paths: every road and footpath from data/sjec_outdoor.js (OpenStreetMap)
 *  - outdoor places: main gate, sports ground, Josarena, basketball court, parking
 * Run: node tools/build_sjec_campus.js   (after tools/build_sjec_outdoor.py)
 */
const fs = require('fs'), path = require('path');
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

// ---------- outdoor walkways from the roads ----------
const walk = [];
OD.roads.forEach((r) => { for (let i = 1; i < r.pts.length; i++) walk.push({ a: P(r.pts[i - 1]), b: P(r.pts[i]), zone: 'walkway' }); });
const roadSegs = walk.slice();
function nearestOnRoads(pt, avoidPoly) {
  let best = null;
  roadSegs.forEach((s) => { const q = proj(pt, s.a, s.b); const d = Math.hypot(q.x - pt[0], q.y - pt[1]); if (!best || d < best.d) best = { d, p: [q.x, q.y], s }; });
  return best;
}
// a path from a point to the nearest road; the road segment is split exactly there so the graph joins up
function linkToRoad(pt) {
  const n = nearestOnRoads(pt);
  if (n.d < 0.05) return P(pt);
  walk.push({ a: P(pt), b: P(n.p), zone: 'walkway' });
  return P(n.p);
}

// ---------- blocks ----------
const blocks = [];
const SHORT = { 'bldg-ab1': 'AB-I', 'bldg-ab2': 'AB-II', 'bldg-ab3': 'AB-III', 'bldg-ab4': 'AB-IV', 'bldg-admin': 'Admin Block', 'bldg-chapel': 'St Pio Chapel', 'bldg-gents-hostel': 'Boys Hostel', 'bldg-girls-hostel': 'Girls Hostel', 'bldg-canteen': 'Food Court', 'bldg-canteen-main': 'Canteen', 'bldg-stationery': 'Stationery', 'bldg-hotel': 'Hotel', 'bldg-canara': 'Canara Bank & ATM', 'bldg-pnb': 'Punjab National Bank', 'bldg-mech-complex': 'Mechanical Dept', 'bldg-mech-workshop': 'Workshops', 'bldg-civil-south': 'Civil Labs', 'bldg-bethania': 'Bethania House', 'bldg-guesthouse': 'Guest House', 'bldg-parking-pavilion': 'Parking Pavilion', 'bldg-scholars-a': 'Staff Residence A', 'bldg-scholars-b': 'Staff Residence B', 'bldg-substation': 'Substation', 'bldg-depot': 'Maintenance Depot' };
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
walk.push({ a: [0, 14.8], b: [-4, 14.8], zone: 'walkway' });
linkToRoad([-4, 14.8]);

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
    if (best && best.d > 0.05 && !(pb.id === 'ADMIN' && k === 0)) corrBy.G.push({ a: P(best.p), b: P(e), zone: pb.id });
    floorsG.G.push({ id: k ? `${pb.id}-ENT${k + 1}` : `${pb.id}-ENT`, name: `${pb.short} entrance${k ? ' ' + (k + 1) : ''}`, type: 'lobby', block: pb.id, rect: [r2(e[0] - 1.5), r2(e[1] - 1.5), 3, 3], door: P(e), landmark: true });
    linkToRoad(e);
  });
});

const gateB = OD.buildings.find((b) => b.id === 'bldg-main-gate'), gateDoor = gateB && gateB.gate ? gateB.gate.at : [0, 0];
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
      const n = TOWARD[b.id] ? { d: Math.hypot(p[0] - TOWARD[b.id][0], p[1] - TOWARD[b.id][1]) } : nearestOnRoads(p);
      if (!best || n.d < best.d) best = { d: n.d, p, edge: [a, c] };
    }
  }
  const [a, c] = best.edge; const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
  let nx = (c[1] - a[1]) / L, ny = -(c[0] - a[0]) / L;               // edge normal; flip to point inwards
  const mid = [best.p[0] + nx * 2, best.p[1] + ny * 2];
  if (!inside(mid, poly)) { nx = -nx; ny = -ny; }
  const door = P(best.p), ctr = [door[0] + nx * 2, door[1] + ny * 2];
  const xsb = poly.map((p) => p[0]), ysb = poly.map((p) => p[1]);
  blocks.push({ id, name: b.name, short: SHORT[b.id] || b.short, osm: b.id, indoor: false, floors: ['G'], rect: [Math.min(...xsb), Math.min(...ysb), Math.max(...xsb) - Math.min(...xsb), Math.max(...ysb) - Math.min(...ysb)], outline: poly.map(P) });
  floorsG.G.push({ id: `${id}-ENT`, name: `${SHORT[b.id] || b.name} entrance`, type: 'lobby', block: id, rect: [r2(ctr[0] - 1.5), r2(ctr[1] - 1.5), 3, 3], door, landmark: true });
  if (TOWARD[b.id]) walk.push({ a: door, b: P(TOWARD[b.id]), zone: 'walkway' }); else linkToRoad(door);
});

// outdoor places anyone can start from or walk to
const gate = OD.buildings.find((b) => b.id === 'bldg-main-gate');
const outdoor = [];
if (gate) outdoor.push({ id: 'G-MAINGATE', name: 'Main Gate', type: 'gate', at: gate.gate ? gate.gate.at : centroid(gate.poly) });
const gr = (t) => OD.grounds.find((g) => g.type === t || g.id === t);
const pitch = gr('football_pitch'); if (pitch) outdoor.push({ id: 'G-GROUND', name: 'Sports Ground', type: 'outdoor', at: centroid(pitch.poly) });
const bb = gr('basketball_court'); if (bb) outdoor.push({ id: 'G-BASKETBALL', name: 'Basketball Court', type: 'outdoor', at: centroid(bb.poly) });
const vb = gr('volleyball_court'); if (vb) outdoor.push({ id: 'G-VOLLEYBALL', name: 'Volleyball Court', type: 'outdoor', at: centroid(vb.poly) });
const sq = gr('plaza-student-square'); if (sq) outdoor.push({ id: 'G-SQUARE', name: 'Student Square', type: 'outdoor', at: centroid(sq.poly) });
if (OD.amphi) outdoor.push({ id: 'G-JOSARENA', name: 'Josarena Amphitheatre', type: 'outdoor', at: [OD.amphi.x, OD.amphi.y - OD.amphi.r * 0.2] });
const lawn = gr('lawn-admin-roundabout'); if (lawn) outdoor.push({ id: 'G-STATUE', name: 'St Joseph Statue (roundabout)', type: 'outdoor', at: centroid(lawn.poly) });
outdoor.forEach((o) => {
  // the door is the nearest point on a path, so the place joins the network directly
  const n = nearestOnRoads(o.at);
  const door = n.d < 40 ? P(n.p) : P(o.at);
  if (n.d >= 40) linkToRoad(door);
  floorsG.G.push({ id: o.id, name: o.name, type: o.type, rect: [r2(o.at[0] - 2), r2(o.at[1] - 2), 4, 4], door, landmark: true });
  // the gate opens onto both the highway and the campus access road: join it to every road that passes within 25 m
  if (o.type === 'gate') {
    const seen = new Set();
    OD.roads.forEach((r) => {
      if (seen.has(r.name)) return;
      let best = null;
      for (let i = 1; i < r.pts.length; i++) { const q = proj(door, r.pts[i - 1], r.pts[i]); const d = Math.hypot(q.x - door[0], q.y - door[1]); if (!best || d < best.d) best = { d, p: [q.x, q.y] }; }
      if (best && best.d > 0.05 && best.d < 25) { walk.push({ a: P(door), b: P(best.p), zone: 'walkway' }); seen.add(r.name); }
    });
  }
});

// ---------- connectors (lifts and stairs of AB-III) ----------
const connectors = B3.connectors.map((c) => Object.assign({}, c, { block: 'AB3', name: c.name.replace(/^Main /, 'AB-III Main ') })).concat(extraConn);

// ---------- check the path network is one piece; join stray pieces to the nearest other piece ----------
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
// ---------- node the path network: paths that cross become junctions, near-miss ends are joined ----------
// (map data often draws two paths crossing, or stopping a metre short of each other, without a shared point;
//  without this the router can only use them end to end and walks people the long way round)
function nodeNetwork(segs, snap) {
  const X = (s1, s2) => {
    const r = [s1.b[0] - s1.a[0], s1.b[1] - s1.a[1]], q = [s2.b[0] - s2.a[0], s2.b[1] - s2.a[1]], den = r[0] * q[1] - r[1] * q[0];
    if (Math.abs(den) < 1e-9) return null;
    const t = ((s2.a[0] - s1.a[0]) * q[1] - (s2.a[1] - s1.a[1]) * q[0]) / den, u = ((s2.a[0] - s1.a[0]) * r[1] - (s2.a[1] - s1.a[1]) * r[0]) / den;
    if (t <= 1e-6 || t >= 1 - 1e-6 || u <= 1e-6 || u >= 1 - 1e-6) return null;
    return P([s1.a[0] + r[0] * t, s1.a[1] + r[1] * t]);
  };
  // 1. near-miss ends: a dead end within `snap` m of another path gets a short link to it
  const deg = new Map(); segs.forEach((sg) => [sg.a, sg.b].forEach((pt) => deg.set(keyOf(pt), (deg.get(keyOf(pt)) || 0) + 1)));
  const extra = [];
  segs.forEach((s1) => [s1.a, s1.b].forEach((pt) => {
    if (deg.get(keyOf(pt)) !== 1) return;
    let best = null;
    segs.forEach((s2) => { if (s2 === s1) return; const q = proj(pt, s2.a, s2.b); const d = Math.hypot(q.x - pt[0], q.y - pt[1]); if (d > 0.05 && d < snap && (!best || d < best.d)) best = { d, q: [q.x, q.y] }; });
    if (best) extra.push({ a: P(pt), b: P(best.q), zone: 'walkway' });
  }));
  segs.push(...extra);
  // 2. split every pair of crossing segments at the crossing point
  let splits = 0;
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const p = X(segs[i], segs[j]); if (!p) continue;
      const a = segs[i], b = segs[j];
      segs.splice(j, 1, { a: b.a, b: p, zone: b.zone }, { a: p, b: b.b, zone: b.zone });
      segs.splice(i, 1, { a: a.a, b: p, zone: a.zone }, { a: p, b: a.b, zone: a.zone });
      splits++; j = i;   // re-check the shortened segment against the rest
    }
  }
  // 3. a segment end lying on another segment's middle: split that segment there too (true T-junction)
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < segs.length; i++) {
    const s2 = segs[i];
    for (const s1 of segs) {
      if (s1 === s2) continue;
      for (const pt of [s1.a, s1.b]) {
        const q = proj(pt, s2.a, s2.b), d = Math.hypot(q.x - pt[0], q.y - pt[1]);
        if (d < 0.06 && Math.hypot(pt[0] - s2.a[0], pt[1] - s2.a[1]) > 0.1 && Math.hypot(pt[0] - s2.b[0], pt[1] - s2.b[1]) > 0.1) {
          segs.splice(i, 1, { a: s2.a, b: P(pt), zone: s2.zone }, { a: P(pt), b: s2.b, zone: s2.zone }); splits++; i--; break;
        }
      }
      if (segs[i] !== s2) break;
    }
  }
  return { links: extra.length, splits };
}
// footpaths people use that are not on the map (checked with people on campus)
const EXTRA_PATHS = [
  // canteen (by the old gate) -> past the workshops -> the road up to the roundabout
  [[-201.9, 27.03], [-188, 30], [-160, 38], [-133, 42]],
  // bank -> past the stationery shop -> round the canteen's west corner -> canteen door
  [[-226, 49], [-221, 43], [-225, 35], [-201.9, 27.03]],
];
EXTRA_PATHS.forEach((pl) => { for (let i = 1; i < pl.length; i++) walk.push({ a: P(pl[i - 1]), b: P(pl[i]), zone: 'walkway' }); });
const noded = nodeNetwork(walk, 6);
let joins = 0;
for (let guard = 0; guard < 60; guard++) {
  const comps = components(walk);
  if (comps.length <= 1) break;
  const main = comps[0], small = comps[comps.length - 1];
  let best = null;
  small.forEach((s) => [s.a, s.b].forEach((pt) => main.forEach((m) => { const q = proj(pt, m.a, m.b); const d = Math.hypot(q.x - pt[0], q.y - pt[1]); if (!best || d < best.d) best = { d, a: pt, b: [q.x, q.y] }; })));
  if (best.d > 120) { small.forEach((s) => walk.splice(walk.indexOf(s), 1)); continue; }   // far-off fragment: drop it
  walk.push({ a: P(best.a), b: P(best.b), zone: 'walkway' }); joins++;
}
// ---------- open-ground shortcuts ----------
// People cut across courtyards, plazas and lawns between buildings instead of following the mapped roads.
// Add a straight walking link between two points of the path network when it stays clear of every building,
// stays on campus, is at most 60 m long, and saves at least a third of the distance compared with the paths.
let shortcuts = 0;
{
  const obstacles = OD.buildings.map((b) => b.poly).concat(blocks.filter((b) => b.indoor).map((b) => b.outline));
  const segX = (p1, p2, q1, q2) => { const d = (a, b, c) => (c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0]); const d1 = d(q1, q2, p1), d2 = d(q1, q2, p2), d3 = d(p1, p2, q1), d4 = d(p1, p2, q2); return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0)); };
  const grow = (poly, m) => { const c = poly.reduce((a, p) => [a[0] + p[0] / poly.length, a[1] + p[1] / poly.length], [0, 0]); return poly.map((p) => { const dx = p[0] - c[0], dy = p[1] - c[1], L = Math.hypot(dx, dy) || 1; return [p[0] + dx / L * m, p[1] + dy / L * m]; }); };
  const obs = obstacles.map((o) => grow(o, 1.2));
  const clear = (a, b) => {
    for (let k = 1; k < 8; k++) { const t = k / 8, pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; if (!inside(pt, OD.boundary)) return false; if (obs.some((o) => inside(pt, o))) return false; }
    return !obs.some((o) => o.some((p, i) => segX(a, b, p, o[(i + 1) % o.length])));
  };
  // path graph (ends merged by position; crossings were split above)
  const adj = new Map(), pos = new Map();
  const addE = (a, b) => { const ka = keyOf(a), kb = keyOf(b), w = Math.hypot(a[0] - b[0], a[1] - b[1]); pos.set(ka, a); pos.set(kb, b); (adj.get(ka) || adj.set(ka, []).get(ka)).push([kb, w]); (adj.get(kb) || adj.set(kb, []).get(kb)).push([ka, w]); };
  walk.forEach((sg) => addE(sg.a, sg.b));
  const near = (src, R) => {   // network distances from src up to R metres
    const D = new Map([[src, 0]]), Q = [[0, src]];
    while (Q.length) { Q.sort((x, y) => x[0] - y[0]); const [d, u] = Q.shift(); if (d > D.get(u) || d > R) continue; (adj.get(u) || []).forEach(([v, w]) => { const nd = d + w; if (nd < (D.get(v) ?? Infinity)) { D.set(v, nd); Q.push([nd, v]); } }); }
    return D;
  };
  // corner points just outside each building (on its convex hull, 2.5 m out): routes bend round buildings here
  const hull = (pts) => { const P2 = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); const lo = [], up = []; P2.forEach((p) => { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }); P2.slice().reverse().forEach((p) => { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }); return lo.slice(0, -1).concat(up.slice(0, -1)); };
  obstacles.forEach((o) => grow(hull(o), 2.5).forEach((c) => { c = P(c); if (inside(c, OD.boundary) && !obs.some((q) => inside(c, q))) pos.set(keyOf(c), c); }));
  const keys = [...pos.keys()], added = new Set();
  keys.forEach((ka) => {
    const a = pos.get(ka), D = near(ka, 260);
    const cand = keys.filter((kb) => kb !== ka).map((kb) => [kb, Math.hypot(pos.get(kb)[0] - a[0], pos.get(kb)[1] - a[1])]).filter(([, d]) => d > 4 && d <= 60).sort((x, y) => x[1] - y[1]);
    let n = 0;
    for (const [kb, d] of cand) {
      if (n >= (adj.has(ka) ? 4 : 6)) break;
      const id = ka < kb ? ka + '|' + kb : kb + '|' + ka; if (added.has(id)) continue;
      if ((D.get(kb) ?? Infinity) < d * 1.5) continue;
      if (!clear(a, pos.get(kb))) continue;
      added.add(id); walk.push({ a: P(a), b: P(pos.get(kb)), zone: 'open' }); shortcuts++; n++;
    }
  });
}
// roads outside the campus wall (the highway and the lane along it) are a last resort: walking there costs extra,
// so routes stay inside the campus whenever there is a way through
{
  const distTo = (pt, poly) => { let d = Infinity; for (let i = 0; i < poly.length; i++) { const q = proj(pt, poly[i], poly[(i + 1) % poly.length]); d = Math.min(d, Math.hypot(q.x - pt[0], q.y - pt[1])); } return d; };
  let outer = 0;
  walk.forEach((sg) => {
    if (sg.zone !== 'walkway') return;
    const m = [(sg.a[0] + sg.b[0]) / 2, (sg.a[1] + sg.b[1]) / 2];
    if (!inside(m, OD.boundary) && distTo(m, OD.boundary) > 4) { sg.zone = 'outer'; outer++; }
  });
  console.log(`${outer} path pieces outside the campus wall`);
}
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
  defaults: { from: 'G-MAINGATE', to: null }, geo: null,
  brand: { eyebrow: 'St Joseph Engineering College', title: 'SJEC Campus Navigator', caption: 'SJEC Campus', qrBase: '' },
  view: { dist: 80, distNarrow: 105, allDist: 150 },
  blocks, floors, connectors, outline: B3.outline, corridors: [],
};
fs.writeFileSync(path.join(DOCS, 'data', 'sjec_campus.js'), '/* SJEC campus navigation map, generated by tools/build_sjec_campus.js. Do not edit by hand:\n   change data/block3.js (Block III floors) or tools/build_sjec_outdoor.py (outside), then re-run. */\nwindow.BUILDING = ' + JSON.stringify(BUILDING) + ';\n');
console.log(`path network: ${noded.splits} crossings split, ${noded.links} near-miss ends joined, ${shortcuts} open-ground shortcuts`);
console.log(`blocks ${blocks.length} (indoor: ${blocks.filter((b) => b.indoor).map((b) => b.short).join(', ')}), places on G ${floorsG.G.length}, path segments ${walk.length}, joins added ${joins}`);
