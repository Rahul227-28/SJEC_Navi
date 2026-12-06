import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const context = { window: {} };
vm.createContext(context);
for (const file of ['../js/graph.js', '../data/sjec_outdoor.js', '../data/sjec_campus.js']) {
  vm.runInContext(readFileSync(new URL(file, import.meta.url), 'utf8'), context);
}

const outdoor = context.window.SJEC_OUTDOOR;
const building = context.window.BUILDING;
const floor = building.floors.find((item) => item.code === 'G');
const courts = outdoor.courts;

function pointSegmentDistance(point, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dy);
}

function pointInPolygon(point, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if ((yi > point[1]) !== (yj > point[1]) && point[0] < (xj - xi) * (point[1] - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segmentIntersectsRect(a, b, rect) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  let low = 0, high = 1;
  for (const [p, q] of [
    [-dx, a[0] - rect[0]], [dx, rect[2] - a[0]],
    [-dy, a[1] - rect[1]], [dy, rect[3] - a[1]],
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
  return true;
}

function segmentsIntersect(a, b, c, d) {
  const orient = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const onSegment = (p, q, r) =>
    r[0] >= Math.min(p[0], q[0]) && r[0] <= Math.max(p[0], q[0]) &&
    r[1] >= Math.min(p[1], q[1]) && r[1] <= Math.max(p[1], q[1]);
  const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
  return (o1 !== o2 && o3 !== o4) ||
    (o1 === 0 && onSegment(a, b, c)) || (o2 === 0 && onSegment(a, b, d)) ||
    (o3 === 0 && onSegment(c, d, a)) || (o4 === 0 && onSegment(c, d, b));
}

function segmentIntersectsPolygon(a, b, polygon) {
  if (pointInPolygon(a, polygon) || pointInPolygon(b, polygon)) return true;
  return polygon.some((point, index) => segmentsIntersect(a, b, point, polygon[(index + 1) % polygon.length]));
}

function polygonIntersectsRect(polygon, rect) {
  const corners = [[rect[0], rect[1]], [rect[2], rect[1]], [rect[2], rect[3]], [rect[0], rect[3]]];
  if (corners.some((point) => pointInPolygon(point, polygon))) return true;
  if (polygon.some(([x, y]) => x >= rect[0] && x <= rect[2] && y >= rect[1] && y <= rect[3])) return true;
  return polygon.some((point, index) => {
    const next = polygon[(index + 1) % polygon.length];
    return segmentIntersectsRect(point, next, rect);
  });
}

function distanceToRect(point, rect) {
  return Math.hypot(Math.max(rect[0] - point[0], 0, point[0] - rect[2]), Math.max(rect[1] - point[1], 0, point[1] - rect[3]));
}

test('Volleyball and Throwball are selectable door destinations on mapped access paths', () => {
  assert.deepEqual(Array.from(courts, (court) => court.id), ['G-VOLLEYBALL', 'G-THROWBALL']);
  const graph = context.window.NavGraph.build(building);

  for (const court of courts) {
    const destination = floor.rooms.find((room) => room.id === court.id);
    assert.ok(destination, `${court.name} should appear in the campus destination registry`);
    assert.equal(destination.name, court.name);
    assert.equal(destination.type, 'outdoor');
    assert.deepEqual(Array.from(destination.door), Array.from(court.entry));

    for (const start of ['G-MAINGATE', 'BETHANIA-ENT', 'AB4-ENT']) {
      const route = context.window.NavGraph.route(graph, start, destination.id);
      assert.ok(route, `${start} should reach ${court.name}`);
      assert.equal(route.path.at(-1).id, `${destination.id}#door`);
      assert.deepEqual([route.path.at(-1).x, route.path.at(-1).y], Array.from(court.entry));
      assert.equal(route.edges.at(-1).zone, 'walkway');

      const path = route.path.map((node) => [node.x, node.y]);
      const requiredPoints = [[42.79, -19.46], [44, -29.7], [court.center[0], -29.7], court.entry];
      let next = 0;
      path.forEach((point) => {
        if (point[0] === requiredPoints[next]?.[0] && point[1] === requiredPoints[next]?.[1]) next++;
      });
      assert.equal(next, requiredPoints.length, `${start} should follow the mapped court approach`);
    }
  }
});

test('court dimensions, access, and clearances fit the existing campus map', () => {
  const volleyball = courts.find((court) => court.id === 'G-VOLLEYBALL');
  const throwball = courts.find((court) => court.id === 'G-THROWBALL');
  assert.equal(volleyball.length / volleyball.width, 2);
  assert.ok(throwball.width > volleyball.width);
  const apron = [outdoor.courtApron[0][0], outdoor.courtApron[0][1], outdoor.courtApron[2][0], outdoor.courtApron[2][1]];
  outdoor.buildings.forEach((item) => assert.ok(!polygonIntersectsRect(item.poly, apron), `court apron overlaps ${item.name}`));
  outdoor.grounds.forEach((item) => assert.ok(!polygonIntersectsRect(item.poly, apron), `court apron overlaps existing ${item.type}`));
  outdoor.roads.forEach((road) => {
    const pad = (road.w || 0) / 2;
    const expanded = [apron[0] - pad, apron[1] - pad, apron[2] + pad, apron[3] + pad];
    for (let i = 1; i < road.pts.length; i++) {
      assert.ok(!segmentIntersectsRect(road.pts[i - 1], road.pts[i], expanded), `court apron overlaps a ${road.kind} road`);
    }
  });
  outdoor.courtAccess.forEach((path) => {
    for (let i = 1; i < path.pts.length; i++) {
      outdoor.buildings.forEach((item) =>
        assert.ok(!segmentIntersectsPolygon(path.pts[i - 1], path.pts[i], item.poly), `court access crosses ${item.name}`));
    }
  });

  for (const court of courts) {
    const [x, y] = court.center;
    const rect = [x - court.length / 2, y - court.width / 2, x + court.length / 2, y + court.width / 2];
    assert.ok(court.entry[1] > rect[3], `${court.name} entrance should be outside its playing surface`);
    assert.ok(court.entry[0] >= outdoor.courtApron[0][0] && court.entry[0] <= outdoor.courtApron[1][0]);
    assert.ok(court.entry[1] >= outdoor.courtApron[0][1] && court.entry[1] <= outdoor.courtApron[2][1]);
    outdoor.buildings.forEach((item) => assert.ok(!polygonIntersectsRect(item.poly, rect), `${court.name} overlaps ${item.name}`));

    outdoor.roads.forEach((road) => {
      const pad = (road.w || 0) / 2;
      const expanded = [rect[0] - pad, rect[1] - pad, rect[2] + pad, rect[3] + pad];
      for (let i = 1; i < road.pts.length; i++) {
        assert.ok(!segmentIntersectsRect(road.pts[i - 1], road.pts[i], expanded), `${court.name} overlaps a ${road.kind} road`);
      }
    });
  }

  for (const feature of [...outdoor.trees, ...outdoor.palms]) {
    assert.ok(distanceToRect(feature, apron) >= 5, 'vegetation should be cleared from the court apron buffer');
    outdoor.courtAccess.forEach((path) => {
      for (let i = 1; i < path.pts.length; i++) {
        assert.ok(pointSegmentDistance(feature, path.pts[i - 1], path.pts[i]) >= path.w / 2 + 1.5, 'vegetation should be cleared from court access');
      }
    });
  }
});
