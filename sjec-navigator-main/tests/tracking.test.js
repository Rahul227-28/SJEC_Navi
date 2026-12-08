import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

function createTracking(res, steps) {
  const elements = new Map();
  const element = () => ({
    hidden: false,
    disabled: false,
    value: '',
    textContent: '',
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {},
  });
  const document = {
    activeElement: { tagName: 'BODY' },
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
  };
  const nav = {
    data: { blocks: [], floorSpoken: {} },
    getRoute: () => ({ res, steps, to: { name: 'Destination', floor: '1' } }),
    onRoute() {},
    showYou() {},
    setFollow() {},
    highlightStep() {},
    focusFloor() {},
  };
  const context = {
    window: { BlockNav: nav, addEventListener() {}, removeEventListener() {} },
    document,
    navigator: {},
    localStorage: { getItem: () => null, setItem() {} },
    performance: { now: () => 1000 },
    setTimeout() {},
    Math,
  };
  vm.createContext(context);
  vm.runInContext(readFileSync(new URL('../js/tracking.js', import.meta.url), 'utf8'), context);
  return { tracking: nav.tracking, elements };
}

test('tracking distance includes vertical route costs and advances them after a floor transition', () => {
  const path = [
    { id: 'start', floor: 'G', fi: 0, x: 0, y: 0, kind: 'room' },
    { id: 'start-door', floor: 'G', fi: 0, x: 1, y: 0, kind: 'door' },
    { id: 'lift-ground', floor: 'G', fi: 0, x: 2, y: 0, kind: 'lift', ref: { name: 'Lift' } },
    { id: 'lift-first', floor: '1', fi: 1, x: 2, y: 0, kind: 'lift', ref: { name: 'Lift' } },
    { id: 'target-door', floor: '1', fi: 1, x: 4, y: 0, kind: 'door' },
  ];
  const res = {
    path,
    edges: [
      { distance: 1 }, { distance: 1 }, { distance: 20 }, { distance: 2 },
    ],
  };
  const steps = [
    { at: path[0], text: 'Start' },
    { at: path[2], text: 'Take the lift', vertical: true },
    { at: path[4], text: 'Arrive' },
  ];
  const { tracking, elements } = createTracking(res, steps);
  const route = tracking.route();

  assert.equal(route.total, 24);
  assert.equal(route.stops[0].d, 2);
  assert.equal(route.stops[0].dEnd, 22);
  assert.equal(route.segs.find((segment) => segment.stage === 1).d0, 22);

  tracking.state.on = true;
  tracking.state.d = route.stops[0].d;
  tracking.state.holding = route.stops[0];
  tracking.addSteps(3);
  assert.equal(tracking.state.steps, 0);

  elements.get('wkFloor').onclick();
  assert.equal(tracking.state.stage, 1);
  assert.equal(tracking.state.d, 22);
});