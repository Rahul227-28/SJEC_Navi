import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const context = { window: {} };
vm.createContext(context);
vm.runInContext(readFileSync(new URL('../js/graph.js', import.meta.url), 'utf8'), context);
vm.runInContext(readFileSync(new URL('../data/sjec_outdoor.js', import.meta.url), 'utf8'), context);
vm.runInContext(readFileSync(new URL('../data/sjec_campus.js', import.meta.url), 'utf8'), context);
vm.runInContext(readFileSync(new URL('../data/sjec_voice.js', import.meta.url), 'utf8'), context);

const outdoor = context.window.SJEC_OUTDOOR;
const building = context.window.BUILDING;
const voice = context.window.SJEC_VOICE;
const floor = building.floors.find((item) => item.code === 'G');
const destinations = floor.rooms.filter((room) => room.id === 'G-JOSARENA');
const lassiDestination = floor.rooms.find((room) => room.id === 'LASSICORNER-ENT');
const castleDestination = floor.rooms.find((room) => room.id === 'CASTLECAFE-ENT');
const cafeDestination = floor.rooms.find((room) => room.id === 'G-CAFE-LOUNGE');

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

function pointInPolygon(point, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if ((yi > point[1]) !== (yj > point[1]) && point[0] < (xj - xi) * (point[1] - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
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

function segmentDistance(a, b, c, d) {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.min(pointSegmentDistance(a, c, d), pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b), pointSegmentDistance(d, a, b));
}

function polygonDistanceBetween(a, b) {
  if (a.some((point) => pointInPolygon(point, b)) || b.some((point) => pointInPolygon(point, a))) return 0;
  return Math.min(...a.map((point, i) =>
    Math.min(...b.map((other, j) => segmentDistance(point, a[(i + 1) % a.length], other, b[(j + 1) % b.length])))));
}

function amphitheatreFootprint(amphi) {
  const angle = amphi.stageDir * Math.PI / 180;
  const stage = [amphi.x - Math.cos(angle) * amphi.stageOffset, amphi.y - Math.sin(angle) * amphi.stageOffset];
  const sweep = (amphi.arcSpan || 180) * Math.PI / 180;
  return [stage, ...Array.from({ length: 49 }, (_, i) => {
    const theta = angle - sweep / 2 + sweep * i / 48;
    return [stage[0] + amphi.r * Math.cos(theta), stage[1] + amphi.r * Math.sin(theta)];
  })];
}

test('Josarena is a navigable amphitheatre between the chapel and boys hostel', () => {
  const amphitheatre = outdoor.amphi;
  const [offsetX, offsetY] = amphitheatre.entryOffset;
  const chapel = outdoor.buildings.find((item) => item.id === 'bldg-chapel');
  const hostel = outdoor.buildings.find((item) => item.id === 'bldg-gents-hostel');
  const bethania = outdoor.buildings.find((item) => item.id === 'bldg-bethania');
  const center = (poly) => poly.reduce((sum, point) => [sum[0] + point[0] / poly.length, sum[1] + point[1] / poly.length], [0, 0]);
  const direction = amphitheatre.stageDir * Math.PI / 180;
  const stage = [amphitheatre.x - Math.cos(direction) * amphitheatre.stageOffset, amphitheatre.y - Math.sin(direction) * amphitheatre.stageOffset];
  const bethaniaCenter = center(bethania.poly);
  const facingAlignment = (Math.cos(direction) * (bethaniaCenter[0] - stage[0]) + Math.sin(direction) * (bethaniaCenter[1] - stage[1])) /
    Math.hypot(bethaniaCenter[0] - stage[0], bethaniaCenter[1] - stage[1]);

  assert.equal(amphitheatre.x, 18);
  assert.equal(amphitheatre.y, 139);
  assert.equal(amphitheatre.r, 38);
  assert.equal(amphitheatre.stageDir, 170);
  assert.equal(amphitheatre.arcSpan, 90);
  assert.equal(amphitheatre.stageOffset, 6);
  assert.equal(amphitheatre.stageRadius, 3.4);
  assert.equal(amphitheatre.innerRadius, 4.8);
  assert.equal(amphitheatre.boundaryOffset, 0);
  assert.equal(amphitheatre.boundaryThickness, 0.7);
  assert.equal(amphitheatre.boundaryHeight, 1.35);
  assert.equal(amphitheatre.entryOffset[0], -35);
  assert.equal(amphitheatre.entryOffset[1], -12);
  assert.ok(Math.hypot(
    amphitheatre.x + offsetX - stage[0],
    amphitheatre.y + offsetY - stage[1],
  ) > 40, 'the amphitheatre route should stop on the chapel-side green area, away from the circular stage');
  assert.deepEqual(JSON.parse(JSON.stringify(amphitheatre.accessPath)),
    [[-27, 114.5], [-23, 119.5], [-20, 123.5]]);
  assert.ok(center(chapel.poly)[0] < amphitheatre.x && amphitheatre.x < center(hostel.poly)[0]);
  assert.ok(stage[0] > amphitheatre.x && stage[0] < center(hostel.poly)[0]);
  assert.ok(facingAlignment > Math.cos(15 * Math.PI / 180), 'the stage should face toward Bethania');
  assert.equal(destinations.length, 1);
  assert.equal(destinations[0].name, 'AmphiTheatre');
  assert.ok(lassiDestination, 'Lassi Corner should have a navigable entrance');
  assert.equal(building.blocks.find((block) => block.id === 'LASSICORNER').short, 'Lassi Corner');
  assert.equal(outdoor.buildings.find((item) => item.id === 'bldg-lassi-corner').name, 'Lassi Corner');
  assert.ok(castleDestination, 'Castle Cafe should have a navigable entrance');
  assert.equal(building.blocks.find((block) => block.id === 'CASTLECAFE').short, 'Castle Cafe');
  assert.ok(cafeDestination, 'the cafe seating terrace should be a navigable destination');
  assert.equal(building.blocks.find((block) => block.id === 'CANTEEN'), undefined,
    'the removed Food Court should no longer have a map block');
  assert.equal(floor.rooms.find((room) => room.id === 'CANTEEN-ENT'), undefined,
    'the removed Food Court should no longer be a destination');
  assert.ok(!outdoor.buildings.some((item) => item.id === 'bldg-canteen'));
  assert.ok(!outdoor.roofs.some((item) => item.b === 'bldg-canteen'));
  assert.deepEqual(Array.from(voice.departments.lassiCorner.match.ids), ['LASSICORNER-ENT']);
  assert.equal(outdoor.cafe.tables.length, 3);
  assert.equal(outdoor.seatingModels.length, 3);
  assert.equal(outdoor.grounds.filter((item) => item.id.startsWith('josarena')).length, 0);
  assert.ok(Math.abs(destinations[0].door[0] - (amphitheatre.x + offsetX)) < 0.001);
  assert.ok(Math.abs(destinations[0].door[1] - (amphitheatre.y + offsetY)) < 0.001);

  const source = readFileSync(new URL('../tools/build_sjec_outdoor.py', import.meta.url), 'utf8');
  assert.match(source, /AMPHI = \{'x': 18\.0, 'y': 139\.0, 'r': 38\.0, 'stageDir': 170\.0, 'stageOffset': 6\.0/);
  assert.match(source, /CAFE_TO_AB4_ROAD = \[\[42\.33, 109\.37\], \[48\.0, 110\.0\]/);
  assert.match(source, /MARKED_GREY_ROAD = \[\[72\.0, 126\.0\], \[73\.96, 116\.32\], \[75\.97, 106\.44\]\]/);
  assert.match(source, /MARKED_BLACK_ROAD = \[\[71\.51, 128\.71\], \[93\.0, 105\.77\]\]/);
  assert.match(source, /SHOP_AT = \(50\.0, 159\.0\)/);
  assert.match(source, /ORANGE_ROAD_REMOVAL_AREA = Polygon\(/);
  assert.match(source, /PURPLE_ROAD_REMOVAL_AREA = Polygon\(/);
  assert.match(source, /RED_ROAD_REMOVAL_AREA = Polygon\(/);

  const renderer = readFileSync(new URL('../js/outdoor.js', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.match(renderer, /function buildAmphitheatre\(amphi\)/);
  assert.match(renderer, /arcBand\(boundaryInner, boundaryOuter, boundaryHeight, 0xa6a49c, 'concrete'\)/);
  assert.match(renderer, /function buildCafeTables\(cafe\)/);
  assert.match(renderer, /D\.cafe\.tables, \.\.\.\(D\.seatingModels \|\| \[\]\)/);
  assert.match(app, /html: amphitheatre\.name/);
  assert.match(app, /bk\.id === 'LASSICORNER' \? 'Cafe Inside Campus' : bk\.short/);
  assert.match(app, /const cafeShop = bk\.id === 'LASSICORNER' \|\| bk\.id === 'CASTLECAFE'/);
  assert.match(app, /const cafeArea = r\.id === 'G-CAFE-LOUNGE'/);
  assert.equal((app.match(/r\.id !== 'G-JOSARENA'/g) || []).length, 2);
});

test('Josarena footprint avoids mapped facilities and nearby vegetation', () => {
  const footprint = amphitheatreFootprint(outdoor.amphi);
  const chapel = outdoor.buildings.find((item) => item.id === 'bldg-chapel');
  const shop = outdoor.buildings.find((item) => item.id === 'bldg-lassi-corner');
  const castle = outdoor.buildings.find((item) => item.id === 'bldg-castle-cafe');
  const terrace = outdoor.grounds.find((item) => item.id === 'plaza-cafe-terrace');
  const orangeRoadArea = [
    [78.03, 102.93], [80.59, 96], [82.01, 85.33], [81.6, 78.22], [78.23, 74.18],
    [74.98, 76.63], [74.7, 83.22], [70.88, 88.42], [65.2, 91.88], [57.82, 95.21],
    [54.45, 99.19], [50.06, 102.37], [45.68, 103.56], [47.61, 107.46], [51.41, 110.05],
    [56.43, 111.75], [61.25, 110.84], [65.01, 109.2], [69.48, 106.34], [74.59, 106.82],
  ];
  const bypassRoad = outdoor.roads.find((road) => road.kind === 'residential' &&
    road.pts.some(([x, y]) => Math.abs(x - 60) < 0.01 && Math.abs(y - 170) < 0.01));
  const cafeToAb4Roads = outdoor.roads.filter((road) => road.kind === 'service' && road.name === 'Campus Access Road' &&
    (road.pts.some(([x, y]) => x === 42.33 && y === 109.37) || road.pts.some(([x, y]) => x === 77.01 && y === 74.43)));
  const greyMarkedRoad = outdoor.roads.find((road) => road.kind === 'service' &&
    road.pts[0][0] === 72 && road.pts[0][1] === 126 &&
    !(road.pts.at(-1)[0] === 75.97 && road.pts.at(-1)[1] === 106.44));
  const redRoadArea = [
    [81.52, 96.61], [77.67, 96.46], [73, 98.05], [68.64, 99.67],
    [65.19, 102.62], [64.15, 106.15], [68.56, 108.8], [67.95, 117.56],
    [69.48, 118.96], [73.82, 115.2], [76.75, 117.37], [81.14, 114.53],
    [85.3, 111.37], [87.9, 108.01], [87.63, 103.41], [85.96, 98.04],
  ];
  const greenMarkedRoad = outdoor.roads.find((road) => road.kind === 'service' &&
    road.pts.some(([x, y]) => Math.abs(x - 3.49) < 0.01 && Math.abs(y - 86.46) < 0.01) &&
    road.pts.some(([x, y]) => Math.abs(x - 39.26) < 0.01 && Math.abs(y - 82.33) < 0.01));
  const blackMarkedRoad = outdoor.roads.find((road) => road.kind === 'service' &&
    road.pts[0][0] === 71.51 && road.pts[0][1] === 128.71 &&
    road.pts.at(-1)[0] === 93 && road.pts.at(-1)[1] === 105.77);
  const purpleRoadArea = [
    [72.7, 96.66], [77.53, 94.05], [80.09, 89.51], [81.08, 83.79],
    [81.3, 78.68], [77.88, 74.07], [71.94, 72.06], [65.29, 71.59],
    [59.48, 72.01], [54.35, 75.67], [51.95, 80.42], [51.84, 85.51],
    [53.76, 90.38], [58.49, 94.26], [64.51, 96.75], [70.07, 97.06],
  ];
  assert.ok(shop, 'Lassi Corner should be a separate small building');
  assert.ok(castle, 'Castle Cafe should be a separate small building');
  assert.ok(terrace, 'the cafe seating area should have a paved footprint');
  assert.ok(bypassRoad, 'the access road should be moved around the expanded amphitheatre');
  assert.ok(cafeToAb4Roads.some((road) => road.pts[0][0] === 42.33), 'the cafe-side road should retain its outer connection');
  assert.ok(!cafeToAb4Roads.some((road) => road.pts.some(([x, y]) => x === 77.01 && y === 74.43)),
    'the cafe-side road remnant inside the purple area should be removed');
  assert.ok(blackMarkedRoad, 'the single road centered between the black marks should be added');
  [blackMarkedRoad.pts[0], blackMarkedRoad.pts.at(-1)].forEach((endpoint) => {
    assert.ok(outdoor.roads.some((road) => road !== blackMarkedRoad &&
      road.pts.slice(1).some((point, index) =>
        pointSegmentDistance(endpoint, road.pts[index], point) < 0.05)),
    'the black-marked road should connect to the existing road network at both ends');
  });
  assert.ok(greyMarkedRoad, 'the grey-marked access road should stop at the red-marked road removal area');
  assert.ok(outdoor.roads.some((road) => road !== greyMarkedRoad &&
    road.pts.slice(1).some((point, index) =>
      pointSegmentDistance(greyMarkedRoad.pts[0], road.pts[index], point) < 0.05)),
  'the remaining grey-marked road should stay connected at its open end');
  assert.ok(!pointInPolygon(greyMarkedRoad.pts.at(-1), redRoadArea),
    'the clipped grey-marked road should end outside the red-marked area');
  assert.equal(greenMarkedRoad, undefined, 'the road through the marked green area should be removed');
  assert.ok(!outdoor.trees.some((tree) => Math.hypot(tree[0] - 68.4, tree[1] - 116.6) < 1),
    'the red-marked tree should be removed');
  assert.ok(outdoor.trees.every((tree) =>
    pointSegmentDistance(tree, greyMarkedRoad.pts[0], greyMarkedRoad.pts.at(-1)) > greyMarkedRoad.w / 2 + 2),
  'trees should be cleared from the new road');
  outdoor.roads.forEach((road) => {
    for (let i = 1; i < road.pts.length; i++) {
      for (let sample = 1; sample < 20; sample++) {
        const t = sample / 20;
        const point = [
          road.pts[i - 1][0] + (road.pts[i][0] - road.pts[i - 1][0]) * t,
          road.pts[i - 1][1] + (road.pts[i][1] - road.pts[i - 1][1]) * t,
        ];
        assert.ok(!pointInPolygon(point, orangeRoadArea), 'roads should be removed from the orange-marked area');
        assert.ok(!pointInPolygon(point, purpleRoadArea), 'roads should be removed from the purple-marked area');
        assert.ok(!pointInPolygon(point, redRoadArea), 'roads should be removed from the red-marked area');
      }
    }
  });
  assert.ok(outdoor.trees.every((tree) =>
    pointSegmentDistance(tree, blackMarkedRoad.pts[0], blackMarkedRoad.pts.at(-1)) > blackMarkedRoad.w / 2 + 2),
  'trees should be cleared from the black-marked road');
  const stageAngle = outdoor.amphi.stageDir * Math.PI / 180;
  const stage = [outdoor.amphi.x - Math.cos(stageAngle) * outdoor.amphi.stageOffset,
    outdoor.amphi.y - Math.sin(stageAngle) * outdoor.amphi.stageOffset];
  const shopCenter = shop.poly.reduce((sum, point) => [sum[0] + point[0] / shop.poly.length, sum[1] + point[1] / shop.poly.length], [0, 0]);
  assert.ok(Math.hypot(shopCenter[0] - 50, shopCenter[1] - 159) < 0.1,
    'Lassi Corner should move into the red-marked position');
  assert.ok(polygonDistanceBetween(footprint, chapel.poly) > 0, 'the amphitheatre should sit clear of the chapel wall');
  outdoor.buildings.forEach((item) =>
    assert.ok(polygonDistanceBetween(footprint, item.poly) > 0, `the amphitheatre should not overlap ${item.name}`));
  outdoor.grounds.forEach((item) =>
    assert.ok(polygonDistanceBetween(footprint, item.poly) > 0, `the amphitheatre should not overlap ${item.type}`));
  outdoor.roads.forEach((road) => {
    for (let i = 1; i < road.pts.length; i++) {
      const midpoint = [(road.pts[i - 1][0] + road.pts[i][0]) / 2, (road.pts[i - 1][1] + road.pts[i][1]) / 2];
      assert.ok(!pointInPolygon(road.pts[i - 1], footprint) && !pointInPolygon(midpoint, footprint) &&
        !pointInPolygon(road.pts[i], footprint), `the amphitheatre should not contain a ${road.kind} road`);
      const clearance = Math.min(...footprint.map((point, j) =>
        segmentDistance(point, footprint[(j + 1) % footprint.length], road.pts[i - 1], road.pts[i])));
      assert.ok(clearance > (road.w || 0) / 2, `the amphitheatre should clear ${road.kind} roads`);
    }
  });
  const boundaryAngle = outdoor.amphi.stageDir * Math.PI / 180;
  const boundaryCenter = [
    outdoor.amphi.x - Math.cos(boundaryAngle) * outdoor.amphi.stageOffset,
    outdoor.amphi.y - Math.sin(boundaryAngle) * outdoor.amphi.stageOffset,
  ];
  const boundaryRadius = outdoor.amphi.r + outdoor.amphi.boundaryOffset;
  const boundaryPoints = Array.from({ length: 49 }, (_, i) => {
    const theta = boundaryAngle - outdoor.amphi.arcSpan * Math.PI / 360 +
      outdoor.amphi.arcSpan * Math.PI / 180 * i / 48;
    return [boundaryCenter[0] + boundaryRadius * Math.cos(theta),
      boundaryCenter[1] + boundaryRadius * Math.sin(theta)];
  });
  const pitch = (outdoor.amphi.r - outdoor.amphi.innerRadius) / 7;
  const lastSeatOuter = outdoor.amphi.innerRadius + 6 * pitch + pitch * 0.76;
  assert.ok(boundaryRadius - outdoor.amphi.boundaryThickness / 2 > lastSeatOuter,
    'the compound wall should sit outside the last seating row');
  outdoor.roads.forEach((road) => {
    for (let i = 1; i < boundaryPoints.length; i++) {
      for (let j = 1; j < road.pts.length; j++) {
        const clearance = segmentDistance(boundaryPoints[i - 1], boundaryPoints[i], road.pts[j - 1], road.pts[j]) -
          outdoor.amphi.boundaryThickness / 2;
        assert.ok(clearance > road.w / 2, `the compound wall should clear ${road.kind} roads`);
      }
    }
  });
  outdoor.buildings.forEach((item) => {
    const clearance = Math.min(...boundaryPoints.map((point) => polygonDistance(point, item.poly))) -
      outdoor.amphi.boundaryThickness / 2;
    assert.ok(clearance > 0, `the compound wall should clear ${item.name}`);
  });
  assert.ok(polygonDistanceBetween(shop.poly, footprint) > 0, 'Lassi Corner should sit behind the stage without overlapping the seats');
  assert.ok((shopCenter[0] - stage[0]) * Math.cos(stageAngle) + (shopCenter[1] - stage[1]) * Math.sin(stageAngle) < 0,
    'Lassi Corner should be behind the stage, opposite the Bethania-facing direction');
  const amphiForegroundTreePositions = [
    [21, 162.5], [15, 158], [28, 165.5], [14, 165.5], [27, 158], [22, 170],
  ];
  const isAmphiForegroundTree = (tree) => amphiForegroundTreePositions.some(([x, y]) =>
    Math.hypot(tree[0] - x, tree[1] - y) < 0.05);
  const amphiForegroundTrees = outdoor.trees.filter(isAmphiForegroundTree);
  assert.equal(amphiForegroundTrees.length, amphiForegroundTreePositions.length,
    'campus-style trees should fill the hand-marked foreground patch');
  assert.ok(outdoor.trees.every((tree) =>
    Math.hypot(tree[0] - outdoor.amphi.x, tree[1] - outdoor.amphi.y) >= outdoor.amphi.r + outdoor.amphi.stageOffset + 5 ||
    isAmphiForegroundTree(tree)), 'only the marked foreground trees may enter the amphitheatre buffer');
  amphiForegroundTrees.forEach((tree) => {
    const angle = ((Math.atan2(tree[1] - stage[1], tree[0] - stage[0]) * 180 / Math.PI) + 360) % 360;
    assert.ok(angle < outdoor.amphi.stageDir - outdoor.amphi.arcSpan / 2 ||
      angle > outdoor.amphi.stageDir + outdoor.amphi.arcSpan / 2,
    'foreground trees should remain in the open side, clear of the seating arc');
    outdoor.roads.forEach((road) => {
      for (let i = 1; i < road.pts.length; i++) {
        assert.ok(pointSegmentDistance(tree, road.pts[i - 1], road.pts[i]) > road.w / 2 + 3.5,
          'foreground trees should keep clear of roads');
      }
    });
    outdoor.buildings.forEach((building) =>
      assert.ok(polygonDistance(tree, building.poly) >= 4, `foreground trees should clear ${building.name}`));
  });
  assert.ok(outdoor.palms.every((palm) =>
    Math.hypot(palm[0] - outdoor.amphi.x, palm[1] - outdoor.amphi.y) >= outdoor.amphi.r + outdoor.amphi.stageOffset + 5));
  assert.ok(outdoor.trees.every((tree) => polygonDistance(tree, shop.poly) >= 3), 'trees should be cleared around the shop');
  assert.ok(outdoor.palms.every((palm) => polygonDistance(palm, shop.poly) >= 3), 'palms should be cleared around the shop');
  assert.ok(outdoor.trees.every((tree) => polygonDistance(tree, castle.poly) >= 3), 'trees should be cleared around Castle Cafe');
  assert.ok(outdoor.palms.every((palm) => polygonDistance(palm, castle.poly) >= 3), 'palms should be cleared around Castle Cafe');
  assert.ok(outdoor.trees.every((tree) => polygonDistance(tree, terrace.poly) >= 2.2), 'trees should be cleared around the seating terrace');
  assert.ok(outdoor.palms.every((palm) => polygonDistance(palm, terrace.poly) >= 2.2), 'palms should be cleared around the seating terrace');
  assert.ok(outdoor.cafe.tables.every((table) => pointInPolygon(table, terrace.poly)), 'all cafe tables should sit inside the terrace');
});

test('unlabelled table seating is placed at the three marked amphitheatre-side locations', () => {
  const expected = [[52.4, 139.0], [35.1, 140.6], [20.4, 123.1]];
  assert.deepEqual(Array.from(outdoor.seatingModels, (point) => Array.from(point)), expected);
  outdoor.seatingModels.forEach((seat) => {
    outdoor.roads.forEach((road) => {
      for (let i = 1; i < road.pts.length; i++) {
        assert.ok(pointSegmentDistance(seat, road.pts[i - 1], road.pts[i]) > road.w / 2 + 2.5,
          'the seating models should keep clear of roads');
      }
    });
    outdoor.buildings.forEach((item) =>
      assert.ok(polygonDistance(seat, item.poly) > 3, `the seating models should clear ${item.name}`));
  });
});

test('annotated amphitheatre and compound walls clear the shop and road network', () => {
  const walls = outdoor.compoundWalls;
  assert.deepEqual(Array.from(walls, (wall) => wall.id), ['cafe-compound-perimeter']);
  assert.ok(!walls.some((wall) => ['amphi-marked-curve', 'amphi-cross-compound-wall'].includes(wall.id)),
    'the two marked interior wall lines should be removed');
  const segmentPolygonDistance = (a, b, polygon) => {
    const midpoint = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (pointInPolygon(a, polygon) || pointInPolygon(b, polygon) || pointInPolygon(midpoint, polygon)) return 0;
    return Math.min(...polygon.map((point, i) =>
      segmentDistance(a, b, point, polygon[(i + 1) % polygon.length])));
  };

  walls.forEach((wall) => {
    assert.ok(wall.width > 0 && wall.height > 0);
    wall.paths.forEach((path) => {
      assert.ok(path.length >= 2);
      for (let i = 1; i < path.length; i++) {
        const [a, b] = [path[i - 1], path[i]];
        outdoor.roads.forEach((road) => {
          for (let j = 1; j < road.pts.length; j++) {
            const clearance = segmentDistance(a, b, road.pts[j - 1], road.pts[j]) -
              wall.width / 2 - road.w / 2;
            assert.ok(clearance > 0.1, `${wall.id} should leave a clear road opening`);
          }
        });
        outdoor.buildings.forEach((building) => {
          const clearance = segmentPolygonDistance(a, b, building.poly) - wall.width / 2;
          assert.ok(clearance > 0.05, `${wall.id} should clear ${building.name}`);
        });
      }
    });
  });

  const source = readFileSync(new URL('../tools/build_sjec_outdoor.py', import.meta.url), 'utf8');
  const renderer = readFileSync(new URL('../js/outdoor.js', import.meta.url), 'utf8');
  assert.match(source, /COMPOUND_WALLS = \[/);
  assert.match(source, /AMPHI_FOREGROUND_TREES = \[/);
  assert.match(renderer, /function buildCompoundWalls\(walls\)/);
  assert.match(renderer, /buildCompoundWalls\(D\.compoundWalls\)/);
  assert.match(renderer, /radialWall\(boundaryInner, boundaryOuter, start, boundaryBase, boundaryHeight, 0x85847e\)/);
  assert.match(renderer, /radialWall\(boundaryInner, boundaryOuter, end, boundaryBase, boundaryHeight, 0x85847e\)/);
});

test('cafe seating and Castle Cafe occupy the marked locations while purple roads become trees', () => {
  const terrace = outdoor.grounds.find((item) => item.id === 'plaza-cafe-terrace');
  const castle = outdoor.buildings.find((item) => item.id === 'bldg-castle-cafe');
  const center = (poly) => poly.reduce((sum, point) => [sum[0] + point[0] / poly.length, sum[1] + point[1] / poly.length], [0, 0]);
  const terraceCenter = center(terrace.poly), castleCenter = center(castle.poly);
  const purpleRoadArea = [
    [72.7, 96.66], [77.53, 94.05], [80.09, 89.51], [81.08, 83.79],
    [81.3, 78.68], [77.88, 74.07], [71.94, 72.06], [65.29, 71.59],
    [59.48, 72.01], [54.35, 75.67], [51.95, 80.42], [51.84, 85.51],
    [53.76, 90.38], [58.49, 94.26], [64.51, 96.75], [70.07, 97.06],
  ];

  assert.ok(Math.hypot(terraceCenter[0] - 66.42, terraceCenter[1] - 110.49) < 5,
    'the cafe seating terrace should be moved into the red-marked area');
  assert.ok(Math.hypot(castleCenter[0] - 52.12, castleCenter[1] - 105.75) < 5,
    'Castle Cafe should be moved into the yellow-marked area');
  assert.ok(Math.hypot(castleCenter[0] - 54, castleCenter[1] - 146) > 35,
    'Castle Cafe should no longer remain at its old location');
  assert.ok(polygonDistanceBetween(castle.poly, terrace.poly) > 1.5,
    'Castle Cafe should remain separate from the cafe seating terrace');
  assert.ok(outdoor.trees.filter((tree) => pointInPolygon(tree, purpleRoadArea)).length >= 8,
    'the purple-marked area should have additional trees');
  outdoor.roads.forEach((road) => {
    for (let i = 1; i < road.pts.length; i++) {
      for (let sample = 1; sample < 20; sample++) {
        const t = sample / 20;
        const point = [
          road.pts[i - 1][0] + (road.pts[i][0] - road.pts[i - 1][0]) * t,
          road.pts[i - 1][1] + (road.pts[i][1] - road.pts[i - 1][1]) * t,
        ];
        assert.ok(!pointInPolygon(point, purpleRoadArea), 'no road should remain inside the purple-marked area');
      }
    }
  });
  assert.ok(Math.abs(castleDestination.door[0] - outdoor.castle.entry[0]) < 0.01);
  assert.ok(Math.abs(castleDestination.door[1] - outdoor.castle.entry[1]) < 0.01);
  assert.ok(Math.abs(cafeDestination.door[0] - outdoor.cafe.entry[0]) < 0.01);
  assert.ok(Math.abs(cafeDestination.door[1] - outdoor.cafe.entry[1]) < 0.01);
});

test('Dijkstra routes to the relocated amphitheatre entrance along mapped campus paths', () => {
  const graph = context.window.NavGraph.build(building);

<<<<<<< Updated upstream
  for (const start of ['G-MAINGATE', 'BETHANIA-ENT', 'AB4-ENT', 'GUESTHOUSE-ENT', 'CHAPEL-ENT']) {
=======
  for (const start of ['G-VOLLEYBALL', 'G-THROWBALL']) {
>>>>>>> Stashed changes
    const route = context.window.NavGraph.route(graph, start, destinations[0].id);
    assert.ok(route, `${start} should reach Josarena`);
    assert.equal(route.path.at(-1).id, 'G-JOSARENA#door');
    assert.equal(route.path.at(-1).x, destinations[0].door[0]);
    assert.equal(route.path.at(-1).y, destinations[0].door[1]);
    assert.equal(route.edges.at(-1).zone, 'walkway');
    if (start === 'CHAPEL-ENT') {
      for (const [x, y] of outdoor.amphi.accessPath) {
        assert.ok(route.path.some((point) => Math.hypot(point.x - x, point.y - y) < 0.01),
          'the Chapel route should follow the marked chapel-side path');
      }
    } else if (start === 'GUESTHOUSE-ENT') {
      assert.ok(!route.path.some((point) => Math.hypot(point.x - 55, point.y - 140) < 2),
        'the route should no longer use the previous Guest House-side amphitheatre entrance');
    }
  }

  assert.ok(floor.corridors.some((path) =>
    path.zone === 'walkway' &&
    ((path.a[0] === destinations[0].door[0] && path.a[1] === destinations[0].door[1]) ||
      (path.b[0] === destinations[0].door[0] && path.b[1] === destinations[0].door[1]))),
  'the entrance connector should join the mapped walkway');

  const lassiRoute = context.window.NavGraph.route(graph, 'G-MAINGATE', lassiDestination.id);
  assert.ok(lassiRoute, 'the Lassi Corner entrance should be reachable from the main gate');
  assert.equal(lassiRoute.path.at(-1).id, `${lassiDestination.id}#door`);
  assert.ok(floor.corridors.some((path) =>
    path.zone === 'walkway' &&
    ((path.a[0] === lassiDestination.door[0] && path.a[1] === lassiDestination.door[1]) ||
      (path.b[0] === lassiDestination.door[0] && path.b[1] === lassiDestination.door[1]))),
  'the Lassi Corner entrance should connect to the mapped footpath');
  const lassiAccess = outdoor.lassi.accessPoint;
  assert.ok(outdoor.roads.some((road) => road.kind === 'residential' && road.pts.slice(1).some((point, index) =>
    pointSegmentDistance(lassiAccess, road.pts[index], point) < 0.1)),
  'the relocated café access point should meet the campus road');
  const compoundWall = outdoor.compoundWalls.find((wall) => wall.id === 'cafe-compound-perimeter');
  assert.equal(compoundWall.paths.length, 2, 'the compound wall should have an opening for the relocated café');
  const amphitheatre = outdoor.amphi;
  const boundaryDirection = amphitheatre.stageDir * Math.PI / 180;
  const amphitheatreStage = [
    amphitheatre.x - Math.cos(boundaryDirection) * amphitheatre.stageOffset,
    amphitheatre.y - Math.sin(boundaryDirection) * amphitheatre.stageOffset,
  ];
  const boundaryStart = boundaryDirection - amphitheatre.arcSpan * Math.PI / 360;
  const boundaryJoin = [
    amphitheatreStage[0] + (amphitheatre.r + amphitheatre.boundaryOffset) * Math.cos(boundaryStart),
    amphitheatreStage[1] + (amphitheatre.r + amphitheatre.boundaryOffset) * Math.sin(boundaryStart),
  ];
  const wallEndpoint = compoundWall.paths.at(-1).at(-1);
  assert.ok(Math.hypot(wallEndpoint[0] - boundaryJoin[0], wallEndpoint[1] - boundaryJoin[1]) < 0.02,
    'the compound wall should join the amphitheatre boundary without an extra protruding segment');
  assert.equal(compoundWall.color.toLowerCase(), '#85847e',
    'the joined compound wall should match the amphitheatre wall colour');
  compoundWall.paths.forEach((path) => {
    for (let i = 1; i < path.length; i++) {
      assert.ok(segmentDistance(lassiDestination.door, lassiAccess, path[i - 1], path[i]) > compoundWall.width / 2,
        'the café entrance path should pass through the compound-wall opening');
    }
  });

  for (const destination of [castleDestination, cafeDestination]) {
    const route = context.window.NavGraph.route(graph, 'G-MAINGATE', destination.id);
    assert.ok(route, `${destination.name} should be reachable from the main gate`);
    assert.equal(route.path.at(-1).id, `${destination.id}#door`);
    assert.equal(route.edges.at(-1).zone, 'walkway');
    assert.ok(floor.corridors.some((path) =>
      path.zone === 'walkway' &&
      ((path.a[0] === destination.door[0] && path.a[1] === destination.door[1]) ||
        (path.b[0] === destination.door[0] && path.b[1] === destination.door[1]))),
    `${destination.name} should connect to the walkway network`);
  }
});
