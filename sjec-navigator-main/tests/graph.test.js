import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const context = { window: {} };
vm.createContext(context);
vm.runInContext(readFileSync(new URL('../js/graph.js', import.meta.url), 'utf8'), context);
const NavGraph = context.window.NavGraph;

function makeGraph(edges, blockIds = []) {
  const ids = new Set(edges.flatMap(([a, b]) => [a, b]));
  const nodes = new Map([...ids].map((id) => [id, { id, floor: 'G', fi: 0, x: 0, y: 0 }]));
  const adj = new Map([...ids].map((id) => [id, []]));
  edges.forEach(([a, b, distance, kind = 'walk', zone = null]) => {
    adj.get(a).push({ to: b, distance, kind, zone });
    adj.get(b).push({ to: a, distance, kind, zone });
  });
  return { nodes, adj, blockIds: new Set(blockIds) };
}

test('Dijkstra selects the minimum edge distance and reports the same route total', () => {
  const graph = makeGraph([
    ['S', 'A', 4], ['A', 'T', 4], ['S', 'B', 1], ['B', 'T', 10], ['S', 'T', 9],
  ]);
  const result = NavGraph.route(graph, 'S', 'T');

  assert.deepEqual(Array.from(result.path, (node) => node.id), ['S', 'A', 'T']);
  assert.equal(result.distance, 8);
  assert.equal(result.cost, 8);
  assert.equal(NavGraph.totalWalk(result), result.distance);
  assert.deepEqual(Array.from(result.edges, (edge) => [edge.from, edge.to]), [['S', 'A'], ['A', 'T']]);
});

test('Dijkstra supports different starts and destinations on the same graph', () => {
  const graph = makeGraph([
    ['S', 'A', 4], ['A', 'T', 4], ['S', 'B', 1], ['B', 'T', 10], ['S', 'T', 9],
  ]);

  assert.equal(NavGraph.route(graph, 'B', 'T').distance, 9);
  assert.equal(NavGraph.route(graph, 'A', 'B').distance, 5);
});

test('avoid-stairs and avoid-lifts options select an accessible alternative', () => {
  const graph = makeGraph([
    ['S', 'stairs', 1, 'stairs'], ['stairs', 'T', 1, 'stairs'],
    ['S', 'lift', 0, 'lift'], ['lift', 'T', 1, 'lift'],
    ['S', 'walk', 3], ['walk', 'T', 3],
  ]);

  assert.equal(NavGraph.route(graph, 'S', 'T').distance, 1);
  assert.equal(NavGraph.route(graph, 'S', 'T', { avoidStairs: true }).distance, 1);
  assert.equal(NavGraph.route(graph, 'S', 'T', { avoidLifts: true }).distance, 2);
  assert.equal(NavGraph.route(graph, 'S', 'T', { avoidStairs: true, avoidLifts: true }).distance, 6);
});

test('unreachable destinations return null rather than a straight-line fallback', () => {
  const graph = makeGraph([['S', 'A', 2], ['B', 'T', 2]]);
  assert.equal(NavGraph.route(graph, 'S', 'T'), null);
});

test('routes avoid intermediate building corridors but allow endpoint buildings', () => {
  const graph = makeGraph([
    ['S', 'shortcut', 1, 'walk', 'OTHER'],
    ['shortcut', 'T', 1, 'walk', 'OTHER'],
    ['S', 'walkway', 3],
    ['walkway', 'T', 3],
  ], ['START', 'END', 'OTHER']);
  const route = NavGraph.route(graph, 'S', 'T');
  assert.deepEqual(Array.from(route.path, (node) => node.id), ['S', 'walkway', 'T']);
  assert.equal(route.distance, 6);

  graph.nodes.get('S').ref = { block: 'START' };
  graph.nodes.get('T').ref = { block: 'END' };
  graph.adj.get('S').push({ to: 'shortcut', distance: 1, kind: 'walk', zone: 'START' });
  graph.adj.get('shortcut').push({ to: 'S', distance: 1, kind: 'walk', zone: 'START' });
  graph.adj.get('shortcut').push({ to: 'T', distance: 1, kind: 'walk', zone: 'END' });
  graph.adj.get('T').push({ to: 'shortcut', distance: 1, kind: 'walk', zone: 'END' });
  assert.equal(NavGraph.route(graph, 'S', 'T').distance, 2);
});

test('route projection trims only the travelled segment and preserves upcoming bends', () => {
  const path = [
    { id: 'A', floor: 'G', x: 0, y: 0 },
    { id: 'B', floor: 'G', x: 10, y: 0 },
    { id: 'C', floor: 'G', x: 10, y: 10 },
    { id: 'D', floor: 'G', x: 20, y: 10 },
  ];
  const cursor = NavGraph.projectPath(path, { floor: 'G', x: 8, y: 2 }, { segmentIndex: 0, distance: 8, maxOffset: 3 });
  const remaining = NavGraph.remainingPath(path, cursor);

  assert.equal(cursor.index, 0);
  assert.equal(cursor.t, 0.8);
  assert.equal(cursor.offset, 2);
  assert.deepEqual(Array.from(remaining, (node) => [node.x, node.y]), [[8, 0], [10, 0], [10, 10], [20, 10]]);
  assert.deepEqual(Array.from(NavGraph.previousPath(path, cursor), (node) => [node.x, node.y]), [[8, 0], [0, 0]]);
  assert.deepEqual(Array.from(NavGraph.previousPath(path, { index: 1, t: 0.8 }), (node) => [node.x, node.y]), [[10, 8], [10, 0], [0, 0]]);
  assert.equal(path[0].x, 0);
  assert.equal(NavGraph.projectPath(path, { floor: '1', x: 8, y: 0 }), null);
  assert.equal(NavGraph.projectPath(path, { floor: 'G', x: 8, y: 8 }, { segmentIndex: 0, maxOffset: 3 }), null);
});

test('room access and vertical connector route costs use distance, not hidden penalties', () => {
  const building = {
    floors: [
      { code: 'G', rooms: [{ id: 'room', rect: [0, 0, 2, 2], door: [10, 0] }], corridors: [] },
      { code: '1', rooms: [], corridors: [] },
    ],
    connectors: [{ id: 'lift', kind: 'lift', door: [0, 0], waitCost: 24, distancePerFloor: 3, floors: ['G', '1'] }],
  };
  const graph = NavGraph.build(building);

  assert.ok(Math.abs(graph.adj.get('room')[0].distance - Math.hypot(9, -1)) < 1e-9);
  assert.equal(NavGraph.route(graph, 'lift@G', 'lift@1').distance, 3);
});

test('room destinations route to the configured door instead of the room centre', () => {
  const building = {
    floors: [{
      code: 'G',
      rooms: [{ id: 'target', name: 'Target Room', rect: [0, 0, 4, 4], door: [2, 0] }],
      corridors: [[[2, -1], [2, 0]]],
    }],
    connectors: [{ id: 'start', name: 'Start', kind: 'stairs', rect: [1, -2, 2, 1], door: [2, -1], floors: ['G'] }],
  };
  const graph = NavGraph.build(building);
  const route = NavGraph.route(graph, 'start@G', 'target');
  const destination = route.path[route.path.length - 1];
  const steps = NavGraph.directions(graph, route, building);

  assert.equal(destination.id, 'target#door');
  assert.equal(destination.kind, 'door');
  assert.deepEqual([destination.x, destination.y], [2, 0]);
  assert.equal(route.distance, 1);
  assert.equal(route.path.some((node) => node.id === 'target'), false);
  assert.match(steps[steps.length - 1].text, /arrived at Target Room/);
});

test('room-to-room routes start and end at doors and reverse over the same path', () => {
  const building = {
    floors: [{
      code: 'G',
      rooms: [
        { id: 'A', name: 'Room A', rect: [0, 0, 2, 2], door: [1, 2] },
        { id: 'B', name: 'Room B', rect: [8, 0, 2, 2], door: [9, 2] },
      ],
      corridors: [{ a: [1, 2], b: [9, 2], zone: 'walkway' }],
    }],
    connectors: [],
  };
  const graph = NavGraph.build(building);
  const forward = NavGraph.route(graph, 'A', 'B');
  const reverse = NavGraph.route(graph, 'B', 'A');

  assert.ok(forward && reverse);
  assert.equal(forward.path[0].id, 'A#door');
  assert.equal(forward.path.at(-1).id, 'B#door');
  assert.equal(reverse.path[0].id, 'B#door');
  assert.equal(reverse.path.at(-1).id, 'A#door');
  assert.equal(forward.distance, reverse.distance);
  assert.deepEqual(Array.from(reverse.path, (node) => node.id), Array.from(forward.path, (node) => node.id).reverse());
  assert.deepEqual(Array.from(reverse.edges, (edge) => [edge.from, edge.to]), Array.from(forward.edges, (edge) => [edge.to, edge.from]).reverse());
  assert.match(NavGraph.directions(graph, forward, building)[0].text, /Start at Room A/);
  assert.match(NavGraph.directions(graph, forward, building)[1].text, /Leave Room A/);
});

test('campus routing rejects a segment that exits a concave boundary between valid endpoints', () => {
  const building = {
    outdoorScene: true,
    campusBoundary: [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]],
    blocks: [],
    floors: [{
      code: 'G',
      rooms: [],
      corridors: [
        { a: [8, 2], b: [2, 8], zone: 'walkway' },
        { a: [8, 2], b: [2, 2], zone: 'walkway' },
        { a: [2, 2], b: [2, 8], zone: 'walkway' },
      ],
    }],
    connectors: [
      { id: 'start', kind: 'stairs', door: [8, 2], floors: ['G'] },
      { id: 'target', kind: 'stairs', door: [2, 8], floors: ['G'] },
      { id: 'outside', kind: 'stairs', door: [8, 8], floors: ['G'] },
    ],
  };
  const graph = NavGraph.build(building);

  assert.equal(NavGraph.route(graph, 'start@G', 'target@G').distance, 12);
  assert.equal(graph.nodes.has('outside@G'), false);
  assert.equal(NavGraph.route(graph, 'start@G', 'outside@G'), null);
  assert.ok(graph.rejectedEdges > 0);
});

test('campus routing rejects walkable links that cross a building footprint', () => {
  const building = {
    outdoorScene: true,
    campusBoundary: [[0, 0], [20, 0], [20, 20], [0, 20]],
    blocks: [{ id: 'BLDG', outline: [[8, 0], [12, 0], [12, 20], [8, 20]] }],
    floors: [{
      code: 'G',
      rooms: [],
      corridors: [{ a: [2, 10], b: [18, 10], zone: 'walkway' }],
    }],
    connectors: [
      { id: 'start', kind: 'stairs', door: [2, 10], floors: ['G'] },
      { id: 'target', kind: 'stairs', door: [18, 10], floors: ['G'] },
    ],
  };
  const graph = NavGraph.build(building);

  assert.equal(NavGraph.route(graph, 'start@G', 'target@G'), null);
  assert.ok(graph.rejectedEdges > 0);
});

test('mapped entrance connectors retain their building zone through graph construction', () => {
  const building = {
    outdoorScene: true,
    campusBoundary: [[0, 0], [10, 0], [10, 6], [0, 6]],
    blocks: [{ id: 'HOSTEL', indoor: false, outline: [[2, 1], [4, 1], [4, 3], [2, 3]] }],
    floors: [{
      code: 'G',
      rooms: [
        { id: 'HOSTEL-ENT', block: 'HOSTEL', type: 'lobby', landmark: true, rect: [3, 1.5, 1, 1], door: [3.8, 2] },
        { id: 'GATE', type: 'gate', landmark: true, rect: [8, 1.5, 1, 1], door: [8.5, 2] },
      ],
      corridors: [
        { a: [3.8, 2], b: [5, 2], zone: 'walkway', kind: 'entrance', entranceBlock: 'HOSTEL' },
        { a: [5, 2], b: [8.5, 2], zone: 'walkway' },
      ],
    }],
    connectors: [],
  };
  const graph = NavGraph.build(building);
  const route = NavGraph.route(graph, 'HOSTEL-ENT', 'GATE');

  assert.ok(route);
  assert.equal(route.path.at(-1).id, 'GATE#door');
  assert.ok(graph.nodes.has('G:3.80,2.00'));
  assert.ok(route.edges.some((edge) => edge.kind === 'entrance' && edge.zone === 'HOSTEL'));

  const obstructed = NavGraph.build({
    ...building,
    blocks: [...building.blocks, { id: 'OTHER', outline: [[5.5, 1], [6.5, 1], [6.5, 3], [5.5, 3]] }],
  });
  assert.equal(NavGraph.route(obstructed, 'HOSTEL-ENT', 'GATE'), null);
});

test('unverified building-side estimates do not auto-connect to nearby paths', () => {
  const graph = NavGraph.build({
    outdoorScene: true,
    campusBoundary: [[0, 0], [10, 0], [10, 6], [0, 6]],
    blocks: [{ id: 'BLDG', indoor: false, outline: [[2, 1], [4, 1], [4, 3], [2, 3]] }],
    floors: [{
      code: 'G',
      rooms: [
        { id: 'ESTIMATED-ENT', block: 'BLDG', entranceVerified: false, type: 'lobby', landmark: true, rect: [2, 1.5, 1, 1], door: [3.9, 2] },
        { id: 'GATE', type: 'gate', landmark: true, rect: [7, 1.5, 1, 1], door: [7.5, 2] },
      ],
      corridors: [{ a: [4.1, 2], b: [7.5, 2], zone: 'walkway' }],
    }],
    connectors: [],
  });

  assert.equal(NavGraph.route(graph, 'ESTIMATED-ENT', 'GATE'), null);
  assert.ok(graph.adj.get('ESTIMATED-ENT#door').every((edge) => graph.nodes.get(edge.to).kind !== 'corridor'));
});

test('campus routes are revalidated after pathfinding before being returned', () => {
  const graph = NavGraph.build({
    outdoorScene: true,
    campusBoundary: [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]],
    blocks: [],
    floors: [{ code: 'G', rooms: [], corridors: [] }],
    connectors: [
      { id: 'start', kind: 'stairs', door: [8, 2], floors: ['G'] },
      { id: 'target', kind: 'stairs', door: [2, 8], floors: ['G'] },
    ],
  });
  graph.adj.get('start@G').push({ to: 'target@G', distance: 1, kind: 'walk', zone: 'walkway' });

  assert.equal(NavGraph.route(graph, 'start@G', 'target@G'), null);
});
