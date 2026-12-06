import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const context = { window: {} };
vm.createContext(context);
vm.runInContext(readFileSync(new URL('../js/graph.js', import.meta.url), 'utf8'), context);
vm.runInContext(readFileSync(new URL('../data/sjec_outdoor.js', import.meta.url), 'utf8'), context);
vm.runInContext(readFileSync(new URL('../data/sjec_campus.js', import.meta.url), 'utf8'), context);

const outdoor = context.window.SJEC_OUTDOOR;
const building = context.window.BUILDING;
const floor = building.floors.find((item) => item.code === 'G');
const destinations = floor.rooms.filter((room) => room.id === 'G-JOSARENA');
const parking = floor.rooms.find((room) => room.id === 'G-STUDENT-PARKING');

function pointSegmentDistance(point, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dy);
}

function polygonDistance(point, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if ((yi > point[1]) !== (yj > point[1]) && point[0] < (xj - xi) * (point[1] - yi) / (yj - yi) + xi) inside = !inside;
  }
  const edgeDistance = Math.min(...polygon.map((a, i) => pointSegmentDistance(point, a, polygon[(i + 1) % polygon.length])));
  return inside ? -edgeDistance : edgeDistance;
}

test('Josarena remains a navigable destination at the same-X opposite-side site', () => {
  const amphitheatre = outdoor.amphi;
  const [offsetX, offsetY] = amphitheatre.entryOffset;

  assert.equal(amphitheatre.x, 46);
  assert.equal(amphitheatre.y, -53.75);
  assert.equal(amphitheatre.r, 25);
  assert.equal(amphitheatre.stageDir, 225);
  assert.equal(destinations.length, 1);
  assert.equal(outdoor.grounds.filter((item) => item.id.startsWith('josarena')).length, 0);
  assert.ok(Math.abs(destinations[0].door[0] - (amphitheatre.x + offsetX)) < 0.001);
  assert.ok(Math.abs(destinations[0].door[1] - (amphitheatre.y + offsetY)) < 0.001);

  const source = readFileSync(new URL('../tools/build_sjec_outdoor.py', import.meta.url), 'utf8');
  assert.match(source, /AMPHI = \{'x': 46\.0, 'y': -53\.75, 'r': 25\.0, 'stageDir': 225\.0/);

  const renderer = readFileSync(new URL('../js/outdoor.js', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(renderer, /Josarena open-air amphitheatre|labels\.push\(\{ id: 'josarena'/);
  assert.equal((app.match(/r\.id !== 'G-JOSARENA'/g) || []).length, 2);
  assert.match(app, /if \(s\.id === 'G-JOSARENA'\) return;/);
});

test('Josarena footprint avoids mapped facilities and nearby vegetation', () => {
  const center = [outdoor.amphi.x, outdoor.amphi.y];
  const footprintRadius = outdoor.amphi.r + 4;
  const roadClearance = Math.min(...outdoor.roads.map((road) =>
    Math.min(...road.pts.slice(1).map((point, i) => pointSegmentDistance(center, road.pts[i], point))) - (road.w || 0) / 2));
  const buildingClearance = Math.min(...outdoor.buildings.map((item) => polygonDistance(center, item.poly)));
  const groundClearance = Math.min(...outdoor.grounds.map((item) => polygonDistance(center, item.poly)));
  const [x0, y0, x1, y1] = parking.parkingArea.bounds;
  const parkingClearance = Math.hypot(Math.max(x0 - center[0], 0, center[0] - x1), Math.max(y0 - center[1], 0, center[1] - y1));

  assert.ok(roadClearance > footprintRadius, 'the amphitheatre should not overlap a mapped road');
  assert.ok(buildingClearance > footprintRadius, 'the amphitheatre should not overlap a building');
  assert.ok(groundClearance > footprintRadius, 'the amphitheatre should not overlap another campus facility');
  assert.ok(parkingClearance > footprintRadius, 'the amphitheatre should not overlap Student Parking');
  assert.ok(outdoor.trees.every((tree) => Math.hypot(tree[0] - center[0], tree[1] - center[1]) >= outdoor.amphi.r + 5));
  assert.ok(outdoor.palms.every((palm) => Math.hypot(palm[0] - center[0], palm[1] - center[1]) >= outdoor.amphi.r + 5));
});

test('Dijkstra routes to the relocated amphitheatre entrance from campus origins', () => {
  const graph = context.window.NavGraph.build(building);

  for (const start of ['G-MAINGATE', 'BETHANIA-ENT', 'AB4-ENT']) {
    const route = context.window.NavGraph.route(graph, start, destinations[0].id);
    assert.ok(route, `${start} should reach Josarena`);
    assert.equal(route.path.at(-1).id, 'G-JOSARENA#door');
    assert.equal(route.path.at(-1).x, destinations[0].door[0]);
    assert.equal(route.path.at(-1).y, destinations[0].door[1]);
    assert.equal(route.edges.at(-1).zone, 'walkway');
  }

  assert.ok(floor.corridors.some((path) =>
    path.zone === 'walkway' &&
    ((path.a[0] === 41.13 && path.a[1] === -19.66 && path.b[0] === 41.77 && path.b[1] === -25.06) ||
      (path.b[0] === 41.13 && path.b[1] === -19.66 && path.a[0] === 41.77 && path.a[1] === -25.06))),
  'the entrance connector should join the mapped walkway');
});