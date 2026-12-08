import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const context = { window: {} };
vm.createContext(context);
for (const file of ['../data/sjec_outdoor.js', '../data/sjec_campus.js', '../js/graph.js']) {
  vm.runInContext(readFileSync(new URL(file, import.meta.url), 'utf8'), context);
}

const B = context.window.BUILDING;
const NavGraph = context.window.NavGraph;
const graph = NavGraph.build(B);
const tolerance = 0.025;

function pointSegmentDistance(point, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dy);
}

function insidePolygon(point, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a[1] > point[1]) !== (b[1] > point[1])
      && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

function withinCampus(point) {
  return insidePolygon(point, B.campusBoundary)
    || B.campusBoundary.some((a, i) => pointSegmentDistance(point, a, B.campusBoundary[(i + 1) % B.campusBoundary.length]) <= tolerance);
}

function segmentWithinCampus(a, b) {
  const length = Math.hypot(b.x - a.x, b.y - a.y), samples = Math.max(1, Math.ceil(length / 0.25));
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    if (!withinCampus([a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t])) return false;
  }
  return true;
}

function segmentCrossesInterior(a, b, polygon) {
  const length = Math.hypot(b.x - a.x, b.y - a.y), samples = Math.max(1, Math.ceil(length / 0.25));
  for (let i = 1; i < samples; i++) {
    const t = i / samples, point = [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t];
    if (insidePolygon(point, polygon)
      && !polygon.some((p, j) => pointSegmentDistance(point, p, polygon[(j + 1) % polygon.length]) <= 1e-5)) return true;
  }
  return false;
}

test('campus graph nodes and walking edges stay inside the boundary and avoid obstacles', () => {
  assert.ok(Array.isArray(graph.campusBoundary) && graph.campusBoundary.length >= 3);
  for (const node of graph.nodes.values()) {
    assert.ok(withinCampus([node.x, node.y]), `node outside campus boundary: ${node.id}`);
    if (node.kind !== 'corridor') continue;
    const building = B.blocks.find((block) => insidePolygon([node.x, node.y], block.outline));
    assert.ok(!building || node.zone === building.id, `walkable node inside ${building?.id}: ${node.id}`);
  }

  const checked = new Set();
  for (const [from, edges] of graph.adj) {
    for (const edge of edges) {
      const key = [from, edge.to].sort().join('|');
      if (checked.has(key)) continue;
      checked.add(key);
      const a = graph.nodes.get(from), b = graph.nodes.get(edge.to);
      assert.ok(segmentWithinCampus(a, b), `edge leaves campus boundary: ${from} -> ${edge.to}`);
      if (edge.kind !== 'walk') continue;
      for (const block of B.blocks) {
        if (block.id !== edge.zone) {
          assert.ok(!segmentCrossesInterior(a, b, block.outline), `edge crosses ${block.id}: ${from} -> ${edge.to}`);
        }
      }
      for (const obstacle of B.campusObstacles || []) {
        assert.ok(!segmentCrossesInterior(a, b, obstacle), `edge crosses a campus obstacle: ${from} -> ${edge.to}`);
      }
    }
  }

  const pairs = [
    ['G-MAINGATE', 'GENTSHOSTEL-ENT'],
    ['G-MAINGATE', 'GIRLSHOSTEL-ENT'],
    ['G-MAINGATE', 'AB1-ENT'],
    ['G-MAINGATE', 'AB2-ENT'],
    ['G-MAINGATE', 'G-LOBBY'],
    ['G-MAINGATE', 'ADMIN-ENT'],
    ['G-MAINGATE', 'MECHWORKSHOP-ENT'],
    ['G-MAINGATE', 'AB2-G-01'],
    ['G-MAINGATE', 'G-STUDENT-PARKING'],
    ['G-MAINGATE', 'CANTEENMAIN-ENT'],
    ['G-MAINGATE', 'G-GROUND'],
    ['GENTSHOSTEL-ENT', 'AB1-ENT'],
    ['GENTSHOSTEL-ENT', 'AB2-ENT'],
    ['GENTSHOSTEL-ENT', 'G-LOBBY'],
    ['G-STUDENT-PARKING', 'MECHWORKSHOP-ENT'],
    ['G-STUDENT-PARKING', 'ADMIN-ENT'],
    ['G-JOSARENA', 'G-VOLLEYBALL'],
  ];
  const results = pairs.map(([from, to]) => {
    assert.ok(graph.places.some((place) => place.id === from), `missing origin place: ${from}`);
    assert.ok(graph.places.some((place) => place.id === to), `missing destination place: ${to}`);
    const route = NavGraph.route(graph, from, to);
    let connected = false;
    if (graph.nodes.has(from) && graph.nodes.has(to)) {
      const visited = new Set([from]), queue = [from];
      while (queue.length && !visited.has(to)) {
        for (const edge of graph.adj.get(queue.shift())) {
          if (visited.has(edge.to)) continue;
          visited.add(edge.to);
          queue.push(edge.to);
        }
      }
      connected = visited.has(to);
    }
    let campusOnly = null, mappedEdgesOnly = null;
    if (route) {
      assert.ok(Math.abs(route.distance - route.edges.reduce((sum, edge) => sum + edge.distance, 0)) < 1e-8);
      campusOnly = true;
      mappedEdgesOnly = true;
      for (let i = 1; i < route.path.length; i++) {
        assert.ok(segmentWithinCampus(route.path[i - 1], route.path[i]), `route leaves campus: ${from} -> ${to}`);
        assert.ok(graph.validateEdge(route.path[i - 1], route.path[i], route.edges[i - 1]), `invalid mapped edge: ${from} -> ${to}`);
      }
    }
    return {
      from,
      to,
      sourceNodeExists: graph.nodes.has(from),
      destinationNodeExists: graph.nodes.has(to),
      connected,
      routeFound: !!route,
      distance: route && +route.distance.toFixed(2),
      campusOnly,
      mappedEdgesOnly,
    };
  });
  console.log(`Campus boundary route audit: ${JSON.stringify(results)}`);
});
