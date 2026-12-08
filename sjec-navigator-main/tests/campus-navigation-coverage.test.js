import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const context = { window: {} };
vm.createContext(context);
vm.runInContext(readFileSync(new URL('../data/sjec_campus.js', import.meta.url), 'utf8'), context);
vm.runInContext(readFileSync(new URL('../js/graph.js', import.meta.url), 'utf8'), context);

const B = context.window.BUILDING;
const NavGraph = context.window.NavGraph;
const graph = NavGraph.build(B);
const rooms = B.floors.flatMap((floor) => floor.rooms.map((room) => ({ ...room, floor: floor.code })));

test('Main Gate reaches the mapped AB-II entrance using validated campus paths', () => {
  const route = NavGraph.route(graph, 'G-MAINGATE', 'AB2-ENT');

  assert.ok(route);
  assert.equal(route.path.at(-1).id, 'AB2-ENT#door');
  assert.ok(Math.abs(route.distance - route.edges.reduce((sum, edge) => sum + edge.distance, 0)) < 1e-8);
  for (let i = 0; i < route.edges.length; i++) {
    assert.ok(graph.validateEdge(route.path[i], route.path[i + 1], route.edges[i]));
  }
});

function withinCampus(point) {
  const polygon = graph.campusBoundary;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a[1] > point[1]) !== (b[1] > point[1])
      && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    const dx = b[0] - a[0], dy = b[1] - a[1], length2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / length2));
    if (Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dy) <= 0.025) return true;
  }
  return inside;
}

function components() {
  const ids = new Map();
  let component = 0;
  for (const id of graph.nodes.keys()) {
    if (ids.has(id)) continue;
    const queue = [id];
    ids.set(id, component);
    while (queue.length) {
      const current = queue.pop();
      for (const edge of graph.adj.get(current)) {
        if (ids.has(edge.to)) continue;
        ids.set(edge.to, component);
        queue.push(edge.to);
      }
    }
    component++;
  }
  return { ids, count: component };
}

test('all mapped rooms have door nodes and connected routes terminate at configured doors', () => {
  const { ids: component, count: componentCount } = components();
  const missingDoors = [];
  const outsideCampusDestinations = [];
  const missingGraphDoorNodes = [];
  const unreachableDestinations = [];
  const invalidRoutes = [];
  const doorsWithoutCorridorConnections = [];
  let ordinaryRooms = 0;
  let ordinaryRoomsWithRoutes = 0;
  let landmarksWithRoutes = 0;
  let ordinaryRoomsReachableFromDefaultStart = 0;
  const crossFloorRoutes = [];
  const crossBuildingRoutes = [];

  for (const room of rooms) {
    const door = graph.nodes.get(`${room.id}#door`);
    if (!Array.isArray(room.door) || room.door.length !== 2 || !room.door.every(Number.isFinite)) {
      missingDoors.push(room.id);
      continue;
    }
    if (!withinCampus(room.door)) {
      outsideCampusDestinations.push(room.id);
      continue;
    }
    if (!door) {
      missingGraphDoorNodes.push(room.id);
      continue;
    }
    const hasCorridorConnection = graph.adj.get(door.id).some((edge) => graph.nodes.get(edge.to)?.kind === 'corridor');
    if (!hasCorridorConnection) doorsWithoutCorridorConnections.push(room.id);
    if (!room.landmark) ordinaryRooms++;

    const candidates = graph.places
      .filter((place) => place.id !== room.id && component.get(place.id) === component.get(room.id))
      .sort((a, b) => Number(b.block === room.block) - Number(a.block === room.block));
    let route = null;
    for (const start of candidates) {
      route = NavGraph.route(graph, start.id, room.id);
      if (route) break;
    }
    if (!route) {
      unreachableDestinations.push(room.id);
    } else {
      if (room.landmark) landmarksWithRoutes++;
      else ordinaryRoomsWithRoutes++;
      const endpoint = route.path.at(-1);
      if (endpoint.id !== `${room.id}#door` || endpoint.x !== room.door[0] || endpoint.y !== room.door[1] || !Number.isFinite(route.distance)) {
        invalidRoutes.push(room.id);
      }
    }
    if (!room.landmark && NavGraph.route(graph, B.defaults.from, room.id)) ordinaryRoomsReachableFromDefaultStart++;
  }

  for (const block of B.blocks.filter((item) => item.indoor)) {
    const floorEntries = block.floors
      .map((code) => rooms.filter((room) => room.block === block.id && room.floor === code))
      .filter((entries) => entries.length);
    for (let i = 0; i < floorEntries.length; i++) {
      for (let j = i + 1; j < floorEntries.length; j++) {
        let found = null;
        outer: for (const from of floorEntries[i]) {
          for (const to of floorEntries[j]) {
            const route = NavGraph.route(graph, from.id, to.id);
            if (!route) continue;
            found = { from, to, route };
            break outer;
          }
        }
        assert.ok(found, `No mapped route between floors in ${block.id}: ${floorEntries[i][0].floor} to ${floorEntries[j][0].floor}`);
        crossFloorRoutes.push([block.id, found.from.floor, found.to.floor]);
        const endpoint = found.route.path.at(-1);
        if (endpoint.id !== `${found.to.id}#door` || endpoint.x !== found.to.door[0] || endpoint.y !== found.to.door[1]) {
          invalidRoutes.push(`${found.from.id} -> ${found.to.id}`);
        }
      }
    }
  }

  const blockEntrances = B.blocks
    .map((block) => rooms.find((room) => room.block === block.id && room.landmark))
    .filter(Boolean);
  let crossBuildingPairsChecked = 0;
  for (let i = 0; i < blockEntrances.length; i++) {
    for (let j = i + 1; j < blockEntrances.length; j++) {
      crossBuildingPairsChecked++;
      const from = blockEntrances[i], to = blockEntrances[j];
      const route = NavGraph.route(graph, from.id, to.id);
      if (!route) continue;
      crossBuildingRoutes.push([from.block, to.block]);
      const endpoint = route.path.at(-1);
      if (endpoint.id !== `${to.id}#door` || endpoint.x !== to.door[0] || endpoint.y !== to.door[1]) {
        invalidRoutes.push(`${from.id} -> ${to.id}`);
      }
    }
  }

  const report = {
    mappedRoomEntries: rooms.length,
    graphNodes: graph.nodes.size,
    graphEdges: [...graph.adj.values()].reduce((sum, edges) => sum + edges.length, 0) / 2,
    rejectedGraphEdges: graph.rejectedEdges,
    validDestinationNodes: rooms.filter((room) => graph.nodes.has(room.id) && graph.nodes.has(`${room.id}#door`)).length,
    invalidDestinationNodes: rooms.filter((room) => !graph.nodes.has(room.id) || !graph.nodes.has(`${room.id}#door`)).map((room) => room.id),
    ordinaryRooms,
    landmarks: rooms.length - ordinaryRooms,
    ordinaryRoomsRoutableFromAnotherMappedPlace: ordinaryRoomsWithRoutes,
    landmarksRoutableFromAnotherMappedPlace: landmarksWithRoutes,
    ordinaryRoomsReachableFromDefaultStart,
    crossFloorPairsTested: crossFloorRoutes.length,
    crossBuildingPairsChecked,
    connectedCrossBuildingPairs: crossBuildingRoutes.length,
    connectedGraphComponents: componentCount,
    roomsMissingEntranceCoordinates: missingDoors,
    unverifiedEntranceCoordinates: rooms
      .filter((room) => room.entranceVerified === false)
      .map((room) => ({ id: room.id, source: room.entranceSource, door: room.door })),
    destinationsOutsideCampusBoundary: outsideCampusDestinations,
    inBoundaryDestinationsMissingGraphDoorNodes: missingGraphDoorNodes,
    doorNodesWithoutCorridorConnections: doorsWithoutCorridorConnections,
    destinationsWithoutConnectedRoutes: unreachableDestinations,
    invalidDoorTerminatingRoutes: invalidRoutes,
  };
  console.log(`Campus navigation coverage: ${JSON.stringify(report)}`);

  assert.deepEqual(missingDoors, []);
  assert.deepEqual(missingGraphDoorNodes, []);
  assert.deepEqual(invalidRoutes, []);
  assert.ok(crossFloorRoutes.length > 0);
});

test('all connected campus-place pairs route bidirectionally over the same validated path', () => {
  const { ids: component } = components();
  const places = graph.places.filter((place) => graph.nodes.has(place.id));
  let testedPairs = 0;

  for (let i = 0; i < places.length; i++) {
    for (let j = i + 1; j < places.length; j++) {
      const from = places[i], to = places[j];
      if (component.get(from.id) !== component.get(to.id)) continue;
      const forward = NavGraph.route(graph, from.id, to.id);
      const reverse = NavGraph.route(graph, to.id, from.id);
      assert.ok(forward && reverse, `connected places should route both ways: ${from.id} <-> ${to.id}`);
      assert.ok(Math.abs(forward.distance - reverse.distance) < 1e-8, `distances differ: ${from.id} <-> ${to.id}`);
      assert.ok(Math.abs(forward.distance - forward.edges.reduce((sum, edge) => sum + edge.distance, 0)) < 1e-8);
      assert.ok(Math.abs(reverse.distance - reverse.edges.reduce((sum, edge) => sum + edge.distance, 0)) < 1e-8);
      assert.deepEqual(
        Array.from(reverse.path, (node) => node.id),
        Array.from(forward.path, (node) => node.id).reverse(),
        `reverse route geometry differs: ${from.id} <-> ${to.id}`,
      );
      assert.deepEqual(
        Array.from(reverse.edges, (edge) => [edge.from, edge.to, edge.distance, edge.kind, edge.zone]),
        Array.from(forward.edges, (edge) => [edge.to, edge.from, edge.distance, edge.kind, edge.zone]).reverse(),
        `reverse route edges differ: ${from.id} <-> ${to.id}`,
      );
      for (const route of [forward, reverse]) {
        for (let k = 0; k < route.edges.length; k++) {
          assert.ok(graph.validateEdge(route.path[k], route.path[k + 1], route.edges[k]), `invalid route edge: ${from.id} <-> ${to.id}`);
        }
      }
      testedPairs++;
    }
  }

  console.log(`Bidirectional campus route pairs verified: ${testedPairs}`);
  assert.ok(testedPairs > 0);
});
