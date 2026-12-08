import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const context = { window: {} };
vm.createContext(context);
vm.runInContext(readFileSync(new URL('../js/graph.js', import.meta.url), 'utf8'), context);
vm.runInContext(readFileSync(new URL('../data/sjec_outdoor.js', import.meta.url), 'utf8'), context);
vm.runInContext(readFileSync(new URL('../data/sjec_campus.js', import.meta.url), 'utf8'), context);

<<<<<<< Updated upstream
const building = context.window.BUILDING;
const outdoor = context.window.SJEC_OUTDOOR;
const ground = building.floors.find((floor) => floor.code === 'G');
=======
test('Main Gate routes to Student Parking from the campus-side boundary entrance', () => {
  const building = context.window.BUILDING;
  const parking = building.floors.find((floor) => floor.code === 'G').rooms.find((room) => room.id === 'G-STUDENT-PARKING');
>>>>>>> Stashed changes

function polygonCentroid(poly) {
  let twiceArea = 0, x = 0, y = 0;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
    const cross = ax * by - bx * ay;
    twiceArea += cross;
    x += (ax + bx) * cross;
    y += (ay + by) * cross;
  }
  return [x / (3 * twiceArea), y / (3 * twiceArea)];
}

function pointPolygonDistance(point, poly) {
  let contained = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [x, y] = poly[i], [xx, yy] = poly[j];
    if ((y > point[1]) !== (yy > point[1]) && point[0] < (xx - x) * (point[1] - y) / (yy - y) + x) contained = !contained;
  }
  if (contained) return 0;
  return Math.min(...poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(point[0] - a[0] - dx * t, point[1] - a[1] - dy * t);
  }));
}

test('the relocated depot footprint is split into Student Parking and Substation models', () => {
  const parking = outdoor.buildings.find((item) => item.id === 'bldg-student-parking');
  const substation = outdoor.buildings.find((item) => item.id === 'bldg-substation');
  assert.ok(parking);
  assert.ok(substation);
  assert.equal(parking.name, 'Student Parking');
  assert.equal(parking.cat, 'parking');
  assert.equal(substation.name, 'Substation');
  assert.ok(!outdoor.buildings.some((item) => item.id === 'bldg-depot'));

<<<<<<< Updated upstream
  assert.deepEqual(Array.from(parking.poly[1]), Array.from(substation.poly[0]));
  assert.deepEqual(Array.from(parking.poly[2]), Array.from(substation.poly[3]));
  const [parkingX, parkingY] = polygonCentroid(parking.poly);
  const [substationX, substationY] = polygonCentroid(substation.poly);
  assert.ok(Math.abs(parkingX - 18.23) < 12);
  assert.ok(Math.abs(parkingY - 260.57) < 12);
  assert.ok(Math.abs(substationX - 18.23) < 12);
  assert.ok(Math.abs(substationY - 260.57) < 12);
  assert.ok(outdoor.roofs.some((roof) => roof.b === substation.id && roof.color === '#1e293b'));
  assert.ok(!outdoor.roofs.some((roof) => roof.b === parking.id));
  assert.ok(Math.hypot(parking.labelAt[0] - substation.labelAt[0], parking.labelAt[1] - substation.labelAt[1]) > 25);
  [...outdoor.trees, ...outdoor.palms].forEach(([x, y]) => {
    assert.ok(pointPolygonDistance([x, y], parking.poly) >= 16);
    assert.ok(pointPolygonDistance([x, y], substation.poly) >= 16);
=======
  const graph = context.window.NavGraph.build(building);
  assert.ok(graph.nodes.has(parking.id));
  assert.ok(graph.adj.get(`${parking.id}#door`).some((edge) => graph.nodes.get(edge.to)?.kind === 'corridor'));
  const route = context.window.NavGraph.route(graph, 'G-MAINGATE', parking.id);

  assert.ok(route, 'the gate boundary entrance should connect to the mapped campus path');
  assert.equal(route.path.at(-1).id, `${parking.id}#door`);
  assert.equal(route.distance, route.edges.reduce((sum, edge) => sum + edge.distance, 0));
  for (let i = 0; i < route.edges.length; i++) {
    assert.ok(graph.validateEdge(route.path[i], route.path[i + 1], route.edges[i]));
  }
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
>>>>>>> Stashed changes
  });
});

<<<<<<< Updated upstream
test('Student Parking and Substation are named and navigable map destinations', () => {
  const destinations = [
    { block: 'STUDENTPARKING', room: 'STUDENTPARKING-ENT', label: 'Student Parking' },
    { block: 'SUBSTATION', room: 'SUBSTATION-ENT', label: 'Substation' },
  ];
  for (const destination of destinations) {
    assert.ok(building.blocks.some((block) => block.id === destination.block && block.name === destination.label));
    assert.ok(ground.rooms.some((room) => room.id === destination.room && room.name.startsWith(destination.label)));
    const route = context.window.NavGraph.route(
      context.window.NavGraph.build(building),
      'G-MAINGATE',
      destination.room,
    );
    assert.ok(route, `${destination.label} should be reachable from the main gate`);
    assert.equal(route.path.at(-1).id, `${destination.room}#door`);
  }
  assert.ok(!building.blocks.some((block) => block.id === 'DEPOT'));
  assert.ok(outdoor.roads.some((road) => road.name === 'Student Parking and Substation access road'));
});

test('the parking model includes car and scooter props with marked spaces', () => {
  const renderer = readFileSync(new URL('../js/outdoor.js', import.meta.url), 'utf8');
  assert.match(renderer, /function buildParkingModel\(building\)/);
  assert.match(renderer, /const car = new T\.Group\(\)/);
  assert.match(renderer, /scooterAt\(9, -2\.4, 0x1d8fc2\)/);
  assert.match(renderer, /scooterAt\(9, 2\.4, 0xe2a63b\)/);
  assert.match(renderer, /if \(b\.cat === 'parking'\)/);
  assert.match(renderer, /metalRoof \? new T\.Color\(r\.color\) : terracotta\(r\.color, bk\)/);
=======
test('Bethania House to Student Parking reports the missing internal campus connection', () => {
  const building = context.window.BUILDING;
  const graph = context.window.NavGraph.build(building);
  const route = context.window.NavGraph.route(graph, 'BETHANIA-ENT', 'G-STUDENT-PARKING');

  assert.equal(route, null, 'no verified continuous campus-only path is mapped between these entrances');
});

test('AB-IV to Student Parking does not fall back to an unverified route', () => {
  const building = context.window.BUILDING;
  const graph = context.window.NavGraph.build(building);
  const route = context.window.NavGraph.route(graph, 'AB4-ENT', 'G-STUDENT-PARKING');

  assert.equal(route, null, 'the mapped campus network has no validated continuous path between these locations');
>>>>>>> Stashed changes
});
