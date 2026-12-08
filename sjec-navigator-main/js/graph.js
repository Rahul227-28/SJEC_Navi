/*
 * Navigation graph + route finding for the building data.
 * No 3D code in here, so the same logic can be reused later
 * (live tracking, a Unity version, a server, tests).
 */
window.NavGraph = (function () {
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const BOUNDARY_TOLERANCE = 0.025;
  const cross = (a, b) => a[0] * b[1] - a[1] * b[0];

  function pointOnSegment(point, a, b, tolerance = BOUNDARY_TOLERANCE) {
    const dx = b[0] - a[0], dy = b[1] - a[1], length2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / length2));
    return Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dy) <= tolerance;
  }

  function pointInPolygon(point, polygon) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[i], b = polygon[j];
      if ((a[1] > point[1]) !== (b[1] > point[1])
        && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
  }

  function pointWithinBoundary(point, boundary) {
    return pointInPolygon(point, boundary) || boundary.some((a, i) => pointOnSegment(point, a, boundary[(i + 1) % boundary.length]));
  }

  function segmentCuts(a, b, polygon) {
    const r = [b[0] - a[0], b[1] - a[1]], length2 = r[0] * r[0] + r[1] * r[1] || 1;
    const cuts = [0, 1];
    for (let i = 0; i < polygon.length; i++) {
      const c = polygon[i], d = polygon[(i + 1) % polygon.length];
      const s = [d[0] - c[0], d[1] - c[1]], q = [c[0] - a[0], c[1] - a[1]], denominator = cross(r, s);
      if (Math.abs(denominator) < 1e-10) {
        if (Math.abs(cross(q, r)) > BOUNDARY_TOLERANCE * Math.sqrt(length2)) continue;
        for (const point of [c, d]) {
          const t = ((point[0] - a[0]) * r[0] + (point[1] - a[1]) * r[1]) / length2;
          if (t >= -1e-9 && t <= 1 + 1e-9) cuts.push(Math.max(0, Math.min(1, t)));
        }
        continue;
      }
      const t = cross(q, s) / denominator, u = cross(q, r) / denominator;
      if (t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) cuts.push(Math.max(0, Math.min(1, t)));
    }
    cuts.sort((x, y) => x - y);
    return cuts.filter((t, i) => i === 0 || t - cuts[i - 1] > 1e-8);
  }

  function segmentWithinBoundary(a, b, boundary) {
    const start = [a.x, a.y], end = [b.x, b.y];
    if (!pointWithinBoundary(start, boundary) || !pointWithinBoundary(end, boundary)) return false;
    const cuts = segmentCuts(start, end, boundary);
    for (let i = 1; i < cuts.length; i++) {
      const t = (cuts[i - 1] + cuts[i]) / 2;
      if (!pointWithinBoundary([start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t], boundary)) return false;
    }
    return true;
  }

  function segmentCrossesPolygonInterior(a, b, polygon) {
    const start = [a.x, a.y], end = [b.x, b.y];
    const cuts = segmentCuts(start, end, polygon);
    for (let i = 1; i < cuts.length; i++) {
      const t = (cuts[i - 1] + cuts[i]) / 2;
      const point = [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t];
      if (pointInPolygon(point, polygon) && !polygon.some((p, j) => pointOnSegment(point, p, polygon[(j + 1) % polygon.length], 1e-6))) return true;
    }
    return false;
  }

  function push(queue, item) {
    let i = queue.length;
    queue.push(item);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (queue[parent].distance <= item.distance) break;
      queue[i] = queue[parent];
      i = parent;
    }
    queue[i] = item;
  }

  function pop(queue) {
    if (!queue.length) return null;
    const first = queue[0], last = queue.pop();
    if (queue.length) {
      let i = 0;
      while (true) {
        const left = i * 2 + 1, right = left + 1;
        if (left >= queue.length) break;
        const child = right < queue.length && queue[right].distance < queue[left].distance ? right : left;
        if (queue[child].distance >= last.distance) break;
        queue[i] = queue[child];
        i = child;
      }
      queue[i] = last;
    }
    return first;
  }

  function projectOnSeg(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L2 = dx * dx + dy * dy || 1e-9;
    let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2;
    t = Math.max(0, Math.min(1, t));
    return { x: a[0] + t * dx, y: a[1] + t * dy, t };
  }

  function build(B) {
    const campusBoundary = B.campusBoundary || null;
    if (B.outdoorScene && (!Array.isArray(campusBoundary) || campusBoundary.length < 3
      || campusBoundary.some((p) => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite)))) {
      throw new TypeError('Campus navigation requires a valid campusBoundary polygon');
    }
    const nodes = new Map();   // id -> {id, floor, fi, x, y, kind, ref}
    const adj = new Map();     // id -> [{to, w, kind}]
    const places = [];         // searchable destinations / start points
    const blocksById = new Map((B.blocks || []).map((block) => [block.id, block]));
    const campusObstacles = B.campusObstacles || [];
    let rejectedEdges = 0;
    const crossesObstacle = (start, end, zone) =>
      (B.blocks || []).some((block) => block.id !== zone && segmentCrossesPolygonInterior(start, end, block.outline))
      || campusObstacles.some((polygon) => segmentCrossesPolygonInterior(start, end, polygon));
    const validateEdge = (start, end, edge) => {
      if (!campusBoundary) return true;
      const zoneBlock = blocksById.get(edge.zone);
      if (edge.kind === 'entrance') {
        return segmentWithinBoundary(start, end, campusBoundary) && !crossesObstacle(start, end, edge.zone);
      }
      return segmentWithinBoundary(start, end, campusBoundary)
        && (edge.kind !== 'walk' || ((!zoneBlock || segmentWithinBoundary(start, end, zoneBlock.outline))
          && !crossesObstacle(start, end, edge.zone)));
    };

    const addNode = (n) => { nodes.set(n.id, n); adj.set(n.id, []); return n; };
    const link = (a, b, distance, kind, zone = null) => {
      if (!adj.has(a) || !adj.has(b)) throw new Error(`Cannot connect missing graph node: ${a} -> ${b}`);
      if (!Number.isFinite(distance) || distance < 0) throw new RangeError(`Invalid route distance for ${a} -> ${b}: ${distance}`);
      if (!validateEdge(nodes.get(a), nodes.get(b), { kind, zone })) {
        rejectedEdges++;
        return;
      }
      adj.get(a).push({ to: b, distance, kind, zone });
      adj.get(b).push({ to: a, distance, kind, zone });
    };

    // corridors: B.corridors for a single building, or F.corridors per floor (campus: blocks + walkways).
    // A corridor is [[x,y],[x,y]] or {a:[x,y], b:[x,y], zone} - zone = block id or 'walkway'.
    const segsOf = (F) => (F.corridors || B.corridors).map((s) => (Array.isArray(s) ? { a: s[0], b: s[1] } : s));
    const servesFloor = (c, code) => !c.floors || c.floors.indexOf(code) >= 0;
    B.floors.forEach((F, fi) => {
      // things on this floor that must connect to a corridor
      const attach = [];
      const SEGS = segsOf(F);
      F.rooms.forEach((rm) => {
        const [rx, ry, rw, rh] = rm.rect;
        const centre = addNode({ id: `${rm.id}`, floor: F.code, fi, x: rx + rw / 2, y: ry + rh / 2, kind: 'room', ref: rm });
        const door = addNode({ id: `${rm.id}#door`, floor: F.code, fi, x: rm.door[0], y: rm.door[1], kind: 'door', ref: rm });
        link(centre.id, door.id, dist(centre, door), 'inside', rm.block);
        attach.push(door);
        places.push({ id: rm.id, floor: F.code, fi, name: rm.name, no: rm.no || '', type: rm.type, verify: !!rm.verify, landmark: !!rm.landmark, dept: rm.dept || null, names: rm.names || null, block: rm.block || null, alt: rm.alt || '' });
      });
      B.connectors.filter((c) => servesFloor(c, F.code)).forEach((c) => {
        const n = addNode({ id: `${c.id}@${F.code}`, floor: F.code, fi, x: c.door[0], y: c.door[1], kind: c.kind, ref: c });
        attach.push(n);
        places.push({ id: n.id, floor: F.code, fi, name: c.name, no: '', type: c.kind, landmark: true, verify: !!c.verify, block: c.block || null });
      });

      // split each corridor at the projections of everything attached to it
      const cuts = SEGS.map((seg) => [{ x: seg.a[0], y: seg.a[1], t: 0 }, { x: seg.b[0], y: seg.b[1], t: 1 }]);
      const attachTo = []; // [nodeId, corridorIndex, point]
      attach.forEach((n) => {
        if (n.ref && n.ref.entranceVerified === false) return;
        const block = blocksById.get(n.ref && n.ref.block);
        const eligibleSegments = SEGS.filter((seg) => {
          if (!B.blocks) return true;
          if (block) return block.indoor ? seg.zone === block.id : seg.zone === 'walkway' || seg.zone === 'outer';
          return seg.zone === 'walkway' || seg.zone === 'outer';
        });
        let best = null;
        eligibleSegments.forEach((seg) => {
          const ci = SEGS.indexOf(seg);
          const p = projectOnSeg([n.x, n.y], seg.a, seg.b);
          const d = Math.hypot(p.x - n.x, p.y - n.y);
          if (!best || d < best.d) best = { d, ci, p };
        });
        const maxSnapDistance = B.outdoorScene && F.code === 'G' ? 3 : Infinity;
        if (!best || best.d > maxSnapDistance) return;
        cuts[best.ci].push(best.p);
        attachTo.push([n.id, best.ci, best.p]);
      });
      // corridor junctions: endpoints of one corridor lying on another
      // (segments bucketed on a 20 m grid so big campus networks stay fast)
      const CELL = 20, grid = new Map(), ck = (x, y) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
      SEGS.forEach((sg, j) => {
        const x0 = Math.floor(Math.min(sg.a[0], sg.b[0]) / CELL), x1 = Math.floor(Math.max(sg.a[0], sg.b[0]) / CELL), y0 = Math.floor(Math.min(sg.a[1], sg.b[1]) / CELL), y1 = Math.floor(Math.max(sg.a[1], sg.b[1]) / CELL);
        for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++) { const k = `${gx},${gy}`; (grid.get(k) || grid.set(k, []).get(k)).push(j); }
      });
      SEGS.forEach((s1, i) => {
        [s1.a, s1.b].forEach((pt) => {
          (grid.get(ck(pt[0], pt[1])) || []).forEach((j) => {
            if (i === j) return;
            const s2 = SEGS[j], p = projectOnSeg(pt, s2.a, s2.b);
            if (Math.hypot(p.x - pt[0], p.y - pt[1]) < 0.05) cuts[j].push(p);
          });
        });
      });

      // create corridor nodes (merged by position) and chain them
      const key = (p) => `${F.code}:${p.x.toFixed(2)},${p.y.toFixed(2)}`;
      const cnode = (p, zone) => nodes.get(key(p)) || addNode({ id: key(p), floor: F.code, fi, x: +p.x.toFixed(2), y: +p.y.toFixed(2), kind: 'corridor', zone: zone === 'outer' ? 'walkway' : (zone || null) });
      const segmentZone = (segment) => segment.kind === 'entrance' ? (segment.entranceBlock || segment.zone) : segment.zone;
      cuts.forEach((list, ci) => {
        list.sort((a, b) => a.t - b.t);
        for (let i = 1; i < list.length; i++) {
          const zone = segmentZone(SEGS[ci]);
          const a = cnode(list[i - 1], zone), b = cnode(list[i], zone);
          if (a.id !== b.id) link(a.id, b.id, dist(a, b), SEGS[ci].kind || 'walk', zone);
        }
      });
      attachTo.forEach(([id, ci, p]) => {
        const zone = segmentZone(SEGS[ci]);
        const c = cnode(p, zone), n = nodes.get(id);
        const kind = n.kind === 'door' && SEGS[ci].kind === 'entrance' ? 'entrance' : 'walk';
        if (c.id !== id) link(id, c.id, dist(n, c), kind, zone);
      });
    });

    // Vertical changes use distance weights; lift waiting time is handled only in the time estimate.
    B.connectors.forEach((c) => {
      const shaft = (F) => {
        if (c.kind !== 'lift') return `${c.id}@${F.code}`;
        const id = `${c.id}~${F.code}`;
        if (!nodes.has(id)) {
          const fi = B.floors.indexOf(F);
          addNode({ id, floor: F.code, fi, x: c.door[0], y: c.door[1], kind: 'lift', ref: c, car: true });
          link(`${c.id}@${F.code}`, id, 0, 'lift', c.block);
        }
        return id;
      };
      const served = B.floors.filter((F) => servesFloor(c, F.code));
      for (let i = 1; i < served.length; i++) {
        link(shaft(served[i - 1]), shaft(served[i]), c.distancePerFloor ?? c.costPerFloor, c.kind, c.block);
      }
    });

    if (campusBoundary) {
      for (const [id, node] of nodes) {
        const point = [node.x, node.y];
        const containingBlock = node.kind === 'corridor' && (B.blocks || []).find((block) => pointInPolygon(point, block.outline));
        if (!pointWithinBoundary(point, campusBoundary) || (containingBlock && node.zone !== containingBlock.id)) {
          nodes.delete(id);
          adj.delete(id);
        }
      }
      for (const [id, edges] of adj) {
        const start = nodes.get(id);
        adj.set(id, edges.filter((edge) => {
          const end = nodes.get(edge.to);
          return !!end && validateEdge(start, end, edge);
        }));
      }
    }

    return { nodes, adj, places, rejectedEdges, campusBoundary, blockIds: new Set((B.blocks || []).map((block) => block.id)), validateEdge };
  }

  // Dijkstra with options: {avoidStairs, avoidLifts}
  function route(g, from, to, opts = {}) {
    if (!g.nodes.has(from) || !g.nodes.has(to)) return null;
    const origin = g.nodes.get(from);
    const start = origin.kind === 'room' && g.nodes.has(`${from}#door`) ? `${from}#door` : from;
    const destination = g.nodes.get(to);
    const target = destination.kind === 'room' && g.nodes.has(`${to}#door`) ? `${to}#door` : to;
    const reverseRoute = start.localeCompare(target) > 0;
    const routeStart = reverseRoute ? target : start, routeTarget = reverseRoute ? start : target;
    const D = new Map([[routeStart, 0]]), prev = new Map(), prevEdge = new Map();
    const endpointBlocks = new Set([routeStart, routeTarget].map((id) => {
      const n = g.nodes.get(id);
      const block = (n.zone && n.zone !== 'walkway' ? n.zone : null) || (n.ref && n.ref.block);
      return block && g.blockIds && g.blockIds.has(block) ? block : null;
    }).filter(Boolean));
    const pq = [];
    push(pq, { distance: 0, id: routeStart });
    while (pq.length) {
      const current = pop(pq), { distance: d, id: u } = current;
      if (d > D.get(u)) continue;
      if (u === routeTarget) break;
      for (const e of g.adj.get(u)) {
        if (opts.avoidStairs && e.kind === 'stairs') continue;
        if (opts.avoidLifts && e.kind === 'lift') continue;
        if (e.zone && g.blockIds && g.blockIds.has(e.zone) && !endpointBlocks.has(e.zone)) continue;
        const nd = d + e.distance;
        if (nd < (D.get(e.to) ?? Infinity)) {
          D.set(e.to, nd);
          prev.set(e.to, u);
          prevEdge.set(e.to, { from: u, to: e.to, distance: e.distance, kind: e.kind, zone: e.zone });
          push(pq, { distance: nd, id: e.to });
        }
      }
    }
    if (!D.has(routeTarget)) return null;
    const pathIds = [routeTarget], edges = [];
    for (let c = routeTarget; c !== routeStart;) {
      const edge = prevEdge.get(c);
      if (!edge || edge.to !== c) throw new Error(`Broken predecessor chain while reconstructing route to ${routeTarget}`);
      edges.unshift(edge);
      c = prev.get(c);
      if (!c) throw new Error(`Missing predecessor while reconstructing route to ${routeTarget}`);
      pathIds.unshift(c);
    }
    const distance = D.get(routeTarget);
    let path = pathIds.map((id) => g.nodes.get(id));
    let resultEdges = edges;
    if (reverseRoute) {
      path = path.reverse();
      resultEdges = edges.reverse().map((edge) => ({ ...edge, from: edge.to, to: edge.from }));
    }
    if (g.validateEdge && resultEdges.some((edge, i) => !g.validateEdge(path[i], path[i + 1], edge))) return null;
    return { path, edges: resultEdges, distance, cost: distance };
  }

  function projectPath(path, position, opts = {}) {
    let best = null, distance = 0;
    const expected = Number.isFinite(opts.distance) ? opts.distance : null;
    const maxOffset = Number.isFinite(opts.maxOffset) ? opts.maxOffset : 5;
    for (let i = 0; i + 1 < path.length; i++) {
      const a = path[i], b = path[i + 1];
      if (a.floor !== b.floor) continue;
      const length = dist(a, b);
      if (length < 0.01) continue;
      const start = distance;
      distance += length;
      if (Number.isInteger(opts.segmentIndex) && opts.segmentIndex !== i) {
        continue;
      }
      if (a.floor !== position.floor) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((position.x - a.x) * dx + (position.y - a.y) * dy) / (length * length)));
      const x = a.x + dx * t, y = a.y + dy * t, offset = Math.hypot(position.x - x, position.y - y);
      const progress = start + length * t;
      const score = offset + (expected === null ? 0 : Math.min(100, Math.abs(progress - expected)) * 0.01);
      if (!best || score < best.score) best = { index: i, t, x, y, offset, progress, score };
    }
    return best && best.offset <= maxOffset ? best : null;
  }

  function remainingPath(path, cursor) {
    if (!cursor || !Number.isInteger(cursor.index) || cursor.index < 0 || cursor.index + 1 >= path.length) return path;
    const t = Math.max(0, Math.min(1, cursor.t));
    if (t <= 1e-6) return path.slice(cursor.index);
    if (t >= 1 - 1e-6) return path.slice(cursor.index + 1);
    const a = path[cursor.index], b = path[cursor.index + 1];
    return [{ ...a, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, ...path.slice(cursor.index + 1)];
  }

  function previousPath(path, cursor) {
    if (!cursor || !Number.isInteger(cursor.index) || cursor.index < 0 || cursor.index + 1 >= path.length) return path;
    const t = Math.max(0, Math.min(1, cursor.t));
    if (t <= 1e-6) return path.slice(0, cursor.index + 1).reverse();
    const a = path[cursor.index], b = path[cursor.index + 1];
    const current = { ...a, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    return [current, ...path.slice(0, cursor.index + 1).reverse()];
  }

  // Turn a path into human directions.
  function directions(g, res, B) {
    const P = res.path, steps = [];
    if (P.length < 2) return steps;
    const fidx = (c) => B.floors.findIndex((f) => f.code === c);
    const floorName = (c, bid) => { const bk = bid && (B.blocks || []).find((x) => x.id === bid); const n = bk && bk.floorNames && bk.floorNames[c]; return n ? 'the ' + n.toLowerCase() : (B.floorSpoken && B.floorSpoken[c]) || (c === 'G' ? 'the ground floor' : `floor ${c}`); };
    const dirOf = (a, b) => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; };
    const len = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
    const compass = (h) => Math.abs(h.x) > Math.abs(h.y) ? (h.x > 0 ? 'east' : 'west') : (h.y > 0 ? 'north' : 'south');
    const hint = B.hints || { west: 'towards the lobby', east: 'towards the far east end', north: 'towards the staff rooms', south: 'towards the main corridor' };
    const turn = (h1, h2) => {
      const ang = Math.atan2(h1.x * h2.y - h1.y * h2.x, h1.x * h2.x + h1.y * h2.y) * 180 / Math.PI;
      if (Math.abs(ang) < 25) return 'straight';
      if (Math.abs(ang) > 155) return 'back';
      return ang > 0 ? 'left' : 'right'; // y points north, so +angle = counter-clockwise = left
    };
    const m = (x) => `${Math.max(1, Math.round(x))} m`;

    const first = P[0], last = P[P.length - 1];
    const startRoom = first.kind === 'door' && !first.ref.landmark;
    const endRoom = last.kind === 'room';
    const s = first.kind === 'room' ? 1 : 0;
    const e = endRoom ? P.length - 2 : P.length - 1;
    // rooms called by their number read as "Room 3702"; labs keep their name with the number after it
    const rn = (r) => !r ? '' : /^\d[0-9UM]\d{2}$/.test(r.name) ? `Room ${r.name}` : r.no && /^\d[0-9UM]\d{2}$/.test(r.no) ? `${r.name} (${r.no})` : r.name;
    const startName = first.ref ? rn(first.ref) : 'your position';
    const blockName = (id) => { const b = (B.blocks || []).find((x) => x.id === id); return b ? b.short : ''; };
    const theB = (id) => { const n = blockName(id); return /^(AB-|St |Canteen|Workshops|Bethania|Substation)/.test(n) ? n : `the ${n}`; };
    const inBlock = first.ref && first.ref.block ? ` in ${theB(first.ref.block)}` : '';
    const startBk = first.ref && first.ref.block && (B.blocks || []).find((x) => x.id === first.ref.block);
    const outdoorStart = B.outdoorScene && first.ref && ((!first.ref.block && /gate|outdoor/.test(first.ref.type || '')) || (first.ref.landmark && startBk && !startBk.indoor));
    steps.push({ icon: 'start', text: outdoorStart ? `Start at ${startName}.` : `Start at ${startName}${inBlock}, ${floorName(first.floor, first.ref && first.ref.block)}.`, floor: first.floor, at: P[0] });

    // split into same-floor legs with vertical moves in between
    const legs = [[P[s]]], moves = [];
    for (let k = s + 1; k <= e; k++) {
      if (P[k].floor !== P[k - 1].floor) {
        const conn = P[k - 1].ref; let j = k;
        while (j + 1 <= e && P[j + 1].floor !== P[j].floor) j++;
        moves.push({ conn, from: P[k - 1].floor, to: P[j].floor });
        legs.push([P[j]]); k = j; continue;
      }
      legs[legs.length - 1].push(P[k]);
    }

    legs.forEach((raw, li) => {
      const isFirst = li === 0, isLast = li === legs.length - 1;
      // drop duplicate and collinear points
      const pts = [];
      raw.forEach((p) => { if (!pts.length || len(pts[pts.length - 1], p) > 0.05) pts.push(p); });
      for (let i = pts.length - 2; i >= 1; i--) {
        if (turn(dirOf(pts[i - 1], pts[i]), dirOf(pts[i], pts[i + 1])) === 'straight') pts.splice(i, 1);
      }
      // fold tiny jogs (< 1.2 m) into the next segment
      for (let i = 1; i < pts.length - 1;) {
        if (len(pts[i - 1], pts[i]) < 1.2 && !(i === 1 && isFirst && startRoom)) pts.splice(i, 1); else i++;
      }
      for (let i = pts.length - 2; i >= 1; i--) {
        if (turn(dirOf(pts[i - 1], pts[i]), dirOf(pts[i], pts[i + 1])) === 'straight') pts.splice(i, 1);
      }
      const floor = raw[0].floor;
      const stopAt = isLast && endRoom ? pts.length - 2 : pts.length - 1; // last segment = into the room
      let i = 0, heading = null;

      if (pts.length < 2) { /* nothing to walk on this floor */ }
      else if (isFirst && startRoom) {
        heading = dirOf(pts[0], pts[1]); // stepping out through the door
        i = 1;
        if (stopAt <= 0) { /* door to door */ }
        else if (i < stopAt) {
          const t = turn(heading, dirOf(pts[1], pts[2]));
          const w = len(pts[1], pts[2]);
          const into = t === 'left' || t === 'right' ? `turn ${t}` : 'go straight on';
          steps.push({ icon: t === 'straight' ? 'walk' : t, text: `Leave ${rn(first.ref)}, ${into} into the corridor and walk about ${m(w)}.`, floor, at: pts[0] });
          heading = dirOf(pts[1], pts[2]); i = 2;
        } else {
          steps.push({ icon: 'walk', text: `Leave ${rn(first.ref)} into the corridor.`, floor, at: pts[0] });
        }
      } else if (stopAt >= 1) {
        heading = dirOf(pts[0], pts[1]);
        const c = compass(heading);
        const lead = isFirst ? 'Head' : `Come out of the ${moves[li - 1].conn.kind === 'lift' ? 'lift' : 'stairs'} and head`;
        if (isFirst && !isLast && stopAt === 1) {
          const cn = moves[li].conn;
          steps.push({ icon: 'walk', text: `Walk to ${cn.kind === 'lift' ? cn.name : 'the ' + cn.name} (about ${m(len(pts[0], pts[1]))}).`, floor, at: pts[0] });
        } else {
          steps.push({ icon: 'walk', text: `${lead} ${c} (${hint[c]}) for about ${m(len(pts[0], pts[1]))}.`, floor, at: pts[0] });
        }
        i = 1;
      }

      for (; heading && i < stopAt; i++) {
        const h = dirOf(pts[i], pts[i + 1]), t = turn(heading, h);
        const w = len(pts[i], pts[i + 1]);
        const lead = t === 'back' ? 'Turn around' : t === 'straight' ? 'Carry on' : `Turn ${t}`;
        steps.push({ icon: t === 'straight' ? 'walk' : t, text: `${lead} and walk about ${m(w)}.`, floor, at: pts[i] });
        heading = h;
      }

      if (isLast && endRoom && !heading && pts.length >= 2) {
        const h = dirOf(pts[pts.length - 2], pts[pts.length - 1]), c = compass(h);
        const lead = isFirst ? 'Head' : `Come out of the ${moves[li - 1].conn.kind === 'lift' ? 'lift' : 'stairs'} and head`;
        steps.push({ icon: 'walk', text: `${lead} ${c} (${hint[c]}) for about ${m(len(pts[pts.length - 2], pts[pts.length - 1]))}.`, floor, at: pts[pts.length - 2] });
      }
      if (isLast && endRoom) {
        let side = 'ahead';
        if (heading && pts.length >= 2) {
          const t = turn(heading, dirOf(pts[pts.length - 2], pts[pts.length - 1]));
          side = t === 'left' ? 'on your left' : t === 'right' ? 'on your right' : t === 'back' ? 'behind you' : 'ahead';
        }
        steps.push({ icon: 'end', text: `${rn(last.ref)} is ${side}.`, floor, at: pts[pts.length - 1] });
      } else if (isLast) {
        steps.push({ icon: 'end', text: `You have arrived at ${last.ref ? rn(last.ref) : 'your destination'}.`, floor, at: pts[pts.length - 1] });
      } else {
        const mv = moves[li];
        const up = fidx(mv.to) > fidx(mv.from) ? 'up' : 'down';
        const what = mv.conn.kind === 'lift' ? mv.conn.name : `the ${mv.conn.name}`;
        steps.push({ icon: mv.conn.kind, text: `Take ${what} ${up} to ${floorName(mv.to, mv.conn.block)}.`, floor: mv.to, at: pts[pts.length - 1], vertical: true, toFloor: mv.to });
      }
    });
    // campus: say when the route leaves a block onto the covered walkway, and which block it enters
    if (B.blocks) {
      const trans = []; let prevZone = null;
      P.forEach((n, k) => {
        const z = n.kind === 'corridor' ? n.zone : null;
        if (!z) return;
        if (prevZone && z !== prevZone && (z === 'walkway' || prevZone === 'walkway')) trans.push({ k, from: prevZone, to: z });
        prevZone = z;
      });
      // attach each change to the walking step it happens in: "... walk about 51 m (out of the Admin Block, along the covered walkway)."
      const extra = new Map();
      trans.forEach((t) => {
        let si = 0;
        steps.forEach((st, i) => { if (!st.vertical && st.icon !== 'end' && P.indexOf(st.at) >= 0 && P.indexOf(st.at) <= t.k - 1) si = i; });
        const list = extra.get(si) || [];
        list.push(t.to === 'walkway' ? `out of ${theB(t.from)}, ${B.walkwayPhrase || 'along the covered walkway'}` : `into ${theB(t.to)}`);
        extra.set(si, list);
      });
      extra.forEach((list, si) => {
        const st = steps[si];
        if (si === 0) steps.splice(1, 0, { icon: 'walk', text: `Go ${list.join(', ')}.`, floor: st.floor, at: st.at });
        else st.text = st.text.replace(/\.$/, ` (${list.join(', ')}).`);
      });
      const end = steps[steps.length - 1];
      if (end && last.ref && last.ref.block && end.icon === 'end') end.text = end.text.replace(/\.$/, ` (${blockName(last.ref.block)}, ${floorName(last.floor, last.ref.block)}).`);
    }
    return steps;
  }

  function totalWalk(res) {
    return res.edges.reduce((metres, edge) => metres + edge.distance, 0);
  }

  return { build, route, projectPath, remainingPath, previousPath, directions, totalWalk };
})();
