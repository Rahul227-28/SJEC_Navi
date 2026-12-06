/*
 * Navigation graph + route finding for the building data.
 * No 3D code in here, so the same logic can be reused later
 * (live tracking, a Unity version, a server, tests).
 */
window.NavGraph = (function () {
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function projectOnSeg(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L2 = dx * dx + dy * dy || 1e-9;
    let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2;
    t = Math.max(0, Math.min(1, t));
    return { x: a[0] + t * dx, y: a[1] + t * dy, t };
  }

  function build(B) {
    const nodes = new Map();   // id -> {id, floor, fi, x, y, kind, ref}
    const adj = new Map();     // id -> [{to, w, kind}]
    const places = [];         // searchable destinations / start points

    const addNode = (n) => { nodes.set(n.id, n); adj.set(n.id, []); return n; };
    const link = (a, b, w, kind) => {
      adj.get(a).push({ to: b, w, kind });
      adj.get(b).push({ to: a, w, kind });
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
        link(centre.id, door.id, dist(centre, door) * 0.5, 'inside');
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
        let best = null;
        SEGS.forEach((seg, ci) => {
          const p = projectOnSeg([n.x, n.y], seg.a, seg.b);
          const d = Math.hypot(p.x - n.x, p.y - n.y);
          if (!best || d < best.d) best = { d, ci, p };
        });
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
      const cnode = (p, zone) => nodes.get(key(p)) || addNode({ id: key(p), floor: F.code, fi, x: +p.x.toFixed(2), y: +p.y.toFixed(2), kind: 'corridor', zone: zone === 'open' || zone === 'outer' ? 'walkway' : (zone || null) });   // open-ground cuts count as campus paths
      cuts.forEach((list, ci) => {
        list.sort((a, b) => a.t - b.t);
        for (let i = 1; i < list.length; i++) {
          const a = cnode(list[i - 1], SEGS[ci].zone), b = cnode(list[i], SEGS[ci].zone);
          // straight cuts across open ground cost a little more than a made path, so paths win when they are about as short
          if (a.id !== b.id) link(a.id, b.id, dist(a, b) * (SEGS[ci].zone === 'open' ? 1.03 : SEGS[ci].zone === 'outer' ? 2.5 : 1), 'walk');
        }
      });
      attachTo.forEach(([id, ci, p]) => {
        const c = cnode(p, SEGS[ci].zone), n = nodes.get(id);
        if (c.id !== id) link(id, c.id, dist(n, c), 'walk');
      });
    });

    // vertical links. Lifts get a "car" node per floor so boarding costs
    // the waiting time once, however many floors you ride.
    B.connectors.forEach((c) => {
      const shaft = (F) => {
        if (c.kind !== 'lift') return `${c.id}@${F.code}`;
        const id = `${c.id}~${F.code}`;
        if (!nodes.has(id)) {
          const fi = B.floors.indexOf(F);
          addNode({ id, floor: F.code, fi, x: c.door[0], y: c.door[1], kind: 'lift', ref: c, car: true });
          link(`${c.id}@${F.code}`, id, (c.waitCost || 0) / 2, 'lift');
        }
        return id;
      };
      const served = B.floors.filter((F) => servesFloor(c, F.code));
      for (let i = 1; i < served.length; i++) {
        link(shaft(served[i - 1]), shaft(served[i]), c.costPerFloor, c.kind);
      }
    });

    // campus: walking through a building you are not going to (or leaving) costs extra, so routes stay outdoors
    return { nodes, adj, places, through: 1 };
  }

  // Dijkstra with options: {avoidStairs, avoidLifts}
  function route(g, from, to, opts = {}) {
    const D = new Map([[from, 0]]), prev = new Map(), done = new Set();
    const blockOfNode = (n) => n && (n.zone && n.zone !== 'walkway' ? n.zone : n.ref && n.ref.block) || null;
    const ends = new Set([blockOfNode(g.nodes.get(from)), blockOfNode(g.nodes.get(to))]);
    const pen = (id) => { if (!(g.through > 1)) return 1; const b = blockOfNode(g.nodes.get(id)); return b && !ends.has(b) ? g.through : 1; };
    const pq = [[0, from]];
    while (pq.length) {
      pq.sort((a, b) => a[0] - b[0]);
      const [d, u] = pq.shift();
      if (done.has(u)) continue;
      done.add(u);
      if (u === to) break;
      for (const e of g.adj.get(u)) {
        if (opts.avoidStairs && e.kind === 'stairs') continue;
        if (opts.avoidLifts && e.kind === 'lift') continue;
        const nd = d + e.w * pen(e.to);
        if (nd < (D.get(e.to) ?? Infinity)) { D.set(e.to, nd); prev.set(e.to, u); pq.push([nd, e.to]); }
      }
    }
    if (!D.has(to)) return null;
    const path = [];
    for (let c = to; c !== undefined; c = prev.get(c)) path.unshift(g.nodes.get(c));
    return { path: g.obstacles ? smooth(path, g) : path, cost: D.get(to) };
  }

  // Outdoors, straighten the walk: where the path zig-zags round corner points but a straight line between two
  // of its points is clear of every building (and stays on campus), walk straight. Only short wiggles are cut
  // (the straight line is at most 60 m and the path it replaces at most 1.6 times as long), never real detours.
  const cross = (p1, p2, q1, q2) => { const d = (a, b, c) => (c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x); const d1 = d(q1, q2, p1), d2 = d(q1, q2, p2), d3 = d(p1, p2, q1), d4 = d(p1, p2, q2); return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0)); };
  const inPoly = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
  function clearLine(a, b, g) {
    for (let k = 1; k < 10; k++) { const t = k / 10, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t; if (g.boundary && !inPoly(x, y, g.boundary)) return false; if (g.obstacles.some((o) => inPoly(x, y, o))) return false; }
    return !g.obstacles.some((o) => o.some((p, i) => { const q = o[(i + 1) % o.length]; return cross(a, b, { x: p[0], y: p[1] }, { x: q[0], y: q[1] }); }));
  }
  function smooth(path, g) {
    const isOut = (n) => n && n.floor === 'G' && n.kind === 'corridor' && n.zone === 'walkway';
    const cum = [0]; for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + (path[i].floor === path[i - 1].floor ? Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y) : 0));
    const out = [path[0]]; let i = 0;
    while (i < path.length - 1) {
      let next = i + 1;
      if (isOut(path[i])) {
        for (let k = i + 2; k < Math.min(path.length, i + 40) && isOut(path[k]); k++) {
          const d = Math.hypot(path[k].x - path[i].x, path[k].y - path[i].y);
          if (d > 60) break;
          if (cum[k] - cum[i] <= d * 1.6 + 0.5 && clearLine(path[i], path[k], g)) next = k;
        }
      }
      out.push(path[next]); i = next;
    }
    return out;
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
    const startRoom = first.kind === 'room' && !first.ref.landmark;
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
    let m = 0;
    for (let k = 1; k < res.path.length; k++) {
      const a = res.path[k - 1], b = res.path[k];
      if (a.floor === b.floor) m += Math.hypot(b.x - a.x, b.y - a.y);
    }
    return m;
  }

  return { build, route, directions, totalWalk };
})();
