import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { selectPedestrianRoads } from '../tools/pedestrian.js';

const context = { window: {} };
vm.createContext(context);
vm.runInContext(readFileSync(new URL('../data/sjec_outdoor.js', import.meta.url), 'utf8'), context);

test('mapped pedestrian paths and walkable campus road classes enter the route graph', () => {
  const roads = context.window.SJEC_OUTDOOR.roads;
  const selected = selectPedestrianRoads(roads);

  assert.ok(roads.some((road) => road.ped === false));
  assert.ok(selected.length > 0);
  assert.ok(selected.some((road) => road.kind === 'residential' && road.ped === false));
  assert.ok(selected.some((road) => road.kind === 'tertiary' && road.ped === false));
  assert.ok(!selected.some((road) => ['trunk', 'trunk_link', 'motorway', 'motorway_link'].includes(road.kind)));
  assert.deepEqual(
    selectPedestrianRoads([{ kind: 'footway', ped: false }, { kind: 'trunk', ped: true }, { kind: 'residential' }])
      .map((road) => road.kind),
    ['footway', 'residential'],
  );
});