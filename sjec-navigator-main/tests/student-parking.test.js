import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const context = { window: {} };
vm.createContext(context);
vm.runInContext(readFileSync(new URL('../js/graph.js', import.meta.url), 'utf8'), context);
vm.runInContext(readFileSync(new URL('../data/sjec_outdoor.js', import.meta.url), 'utf8'), context);
vm.runInContext(readFileSync(new URL('../data/sjec_campus.js', import.meta.url), 'utf8'), context);

test('Student Parking is a selectable destination connected to campus paths', () => {
  const building = context.window.BUILDING;
  const parking = building.floors.find((floor) => floor.code === 'G').rooms.find((room) => room.id === 'G-STUDENT-PARKING');

  assert.ok(parking);
  assert.equal(parking.name, 'Student Parking');
  assert.equal(parking.type, 'outdoor');

  const graph = context.window.NavGraph.build(building);
  const route = context.window.NavGraph.route(graph, 'G-MAINGATE', parking.id);

  assert.ok(route, 'the campus path network should reach Student Parking');
  assert.equal(route.path.at(-1).id, `${parking.id}#door`);
  assert.equal(route.path.at(-1).x, parking.door[0]);
  assert.equal(route.path.at(-1).y, parking.door[1]);
});

test('Student Parking layout uses its mapped entrance without covering buildings or paths', () => {
  const building = context.window.BUILDING;
  const parking = building.floors.find((floor) => floor.code === 'G').rooms.find((room) => room.id === 'G-STUDENT-PARKING');
  const area = parking.parkingArea;
  assert.ok(area);
  const [x0, y0, x1, y1] = area.bounds;

  assert.equal(area.entrance[0], parking.door[0]);
  assert.equal(area.entrance[1], parking.door[1]);
  assert.equal(area.entrance[1], y0, 'the route endpoint should be on the lot entrance edge');
  assert.equal(area.entrance[0], (area.aisleX[0] + area.aisleX[1]) / 2, 'the entrance should align with the driveway');
  assert.notEqual(area.entrance[1], (y0 + y1) / 2, 'the route endpoint should not be at the lot centre');
  assert.equal(area.bays.rows.length, 2);
  assert.equal(area.bays.count, 8);

  const overlaps = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const extent = (poly) => [
    Math.min(...poly.map((p) => p[0])),
    Math.min(...poly.map((p) => p[1])),
    Math.max(...poly.map((p) => p[0])),
    Math.max(...poly.map((p) => p[1])),
  ];
  const outdoor = context.window.SJEC_OUTDOOR;
  outdoor.buildings.forEach((item) => assert.ok(!overlaps(area.bounds, extent(item.poly)), `${item.name} overlaps the parking footprint`));

  const crossesInterior = (a, b) => {
    const bounds = [x0 + 0.01, y0 + 0.01, x1 - 0.01, y1 - 0.01];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    let low = 0, high = 1;
    for (const [p, q] of [
      [-dx, a[0] - bounds[0]],
      [dx, bounds[2] - a[0]],
      [-dy, a[1] - bounds[1]],
      [dy, bounds[3] - a[1]],
    ]) {
      if (p === 0) {
        if (q < 0) return false;
      } else {
        const t = q / p;
        if (p < 0) low = Math.max(low, t);
        else high = Math.min(high, t);
        if (low > high) return false;
      }
    }
    return low < high;
  };
  outdoor.roads.forEach((road) => {
    for (let i = 1; i < road.pts.length; i++) {
      assert.ok(!crossesInterior(road.pts[i - 1], road.pts[i]), `${road.kind} road crosses the parking footprint`);
    }
  });
  building.floors.find((floor) => floor.code === 'G').corridors
    .filter((path) => path.zone === 'walkway')
    .forEach((path) => assert.ok(!crossesInterior(path.a, path.b), 'a mapped walkway crosses the parking footprint'));
});

test('Bethania House to Student Parking follows the marked parking access line', () => {
  const building = context.window.BUILDING;
  const graph = context.window.NavGraph.build(building);
  const route = context.window.NavGraph.route(graph, 'BETHANIA-ENT', 'G-STUDENT-PARKING');

  assert.ok(route, 'Bethania House should connect to Student Parking');
  const accessPointIndex = route.path.findIndex((node) => node.x === -13.09 && node.y === 159.01);
  assert.notEqual(accessPointIndex, -1, 'the route should include the marked parking access point');
  assert.equal(route.path[accessPointIndex + 1].x, -4.6);
  assert.equal(route.path[accessPointIndex + 1].y, 216.2);
  assert.equal(route.path.at(-1).id, 'G-STUDENT-PARKING#door');
  assert.ok(context.window.NavGraph.totalWalk(route) < 200, 'the route should avoid the previous campus-wide detour');
});

test('AB-IV to Student Parking follows the marked route through mapped walkway geometry', () => {
  const building = context.window.BUILDING;
  const graph = context.window.NavGraph.build(building);
  const route = context.window.NavGraph.route(graph, 'AB4-ENT', 'G-STUDENT-PARKING');

  assert.ok(route, 'AB-IV should connect to Student Parking');
  const markedPath = [
    [42.33, 109.37],
    [33.88, 112.24],
    [27.01, 114.57],
    [9.29, 134.32],
    [-7.94, 158.35],
    [-13.09, 159.01],
    [-4.6, 216.2],
  ];
  let nextMarkedPoint = 0;
  route.path.forEach((node) => {
    const [x, y] = markedPath[nextMarkedPoint] || [];
    if (node.x === x && node.y === y) nextMarkedPoint++;
  });

  assert.equal(nextMarkedPoint, markedPath.length, 'the route should follow the mapped red-line corridor to parking');
  assert.ok(route.edges.slice(1).every((edge) => edge.zone === 'walkway'), 'the route should stay outside unrelated buildings');
  assert.ok(context.window.NavGraph.totalWalk(route) < 250, 'the route should use the mapped corridor distance');
});
