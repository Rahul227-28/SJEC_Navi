/*
 * SJEC campus, outdoors.
 * Builds the 3D campus around Academic Block III from data/sjec_outdoor.js
 * (OpenStreetMap footprints, already in Block 3's frame, metres).
 * Look: olive-sage stucco walls, laterite plinths, terracotta hipped roofs,
 * dense tropical canopy with coconut palms, like the drone photos of the campus.
 */
(function () {
  const T = window.THREE;

  // ---- small geometry helpers ----
  function mergeGeos(list) {
    // merge non-indexed BufferGeometries that each have position + normal (+ optional color)
    let n = 0; list.forEach((g) => { n += g.attributes.position.count; });
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    let o = 0, hasCol = false;
    list.forEach((g) => {
      const p = g.attributes.position.array, nm = g.attributes.normal.array, c = g.attributes.color;
      pos.set(p, o * 3); nor.set(nm, o * 3);
      if (c) { col.set(c.array, o * 3); hasCol = true; } else col.fill(1, o * 3, o * 3 + p.length);
      o += g.attributes.position.count;
    });
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(pos, 3));
    out.setAttribute('normal', new T.BufferAttribute(nor, 3));
    if (hasCol) out.setAttribute('color', new T.BufferAttribute(col, 3));
    return out;
  }
  const flat = (g) => (g.index ? g.toNonIndexed() : g);
  function tint(g, color) {
    const c = new T.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new T.BufferAttribute(a, 3)); return g;
  }
  const area2 = (poly) => { let a = 0; for (let i = 0; i < poly.length; i++) { const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length]; a += x1 * y2 - x2 * y1; } return a / 2; };
  const centroid = (poly) => { let x = 0, y = 0; poly.forEach((p) => { x += p[0]; y += p[1]; }); return [x / poly.length, y / poly.length]; };

  function build(D, opt) {
    const CX = opt.CX, CY = opt.CY;
    const V = (x, y, z) => new T.Vector3(x - CX, z, -(y - CY));
    const group = new T.Group(); group.name = 'sjec-outdoor';
    const labels = [];
    const L = (c) => new T.MeshLambertMaterial(Object.assign({ color: c }, typeof c === 'object' ? {} : {}));
    const shapeOf = (poly) => new T.Shape(poly.map(([x, y]) => new T.Vector2(x - CX, y - CY)));
    // a flat polygon lying on the ground at height z
    function flatPoly(poly, color, z, extra = {}) {
      const g = new T.ShapeGeometry(shapeOf(poly));
      const m = new T.Mesh(g, new T.MeshLambertMaterial(Object.assign({ color }, extra)));
      m.rotation.x = -Math.PI / 2; m.position.y = z; m.userData.ground = true; group.add(m); return m;
    }
    // a prism: polygon extruded from z0 to z1
    function prism(poly, z0, z1, color) {
      const g = new T.ExtrudeGeometry(shapeOf(poly), { depth: z1 - z0, bevelEnabled: false });
      const m = new T.Mesh(g, new T.MeshLambertMaterial({ color }));
      m.rotation.x = -Math.PI / 2; m.position.y = z0; group.add(m); return m;
    }
    // hipped roof: polygon at z0, shrunk towards its centre at z1 (reads as clay-tile hip roofs from above)
    function hipRoof(poly, z0, z1, color, shrink = 0.5, overhang = 0.7) {
      const ccw = area2(poly) > 0; const [cx, cy] = centroid(poly);
      // grow the base a little for eaves overhang
      const base = poly.map(([x, y]) => { const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) || 1; return [x + dx / d * overhang, y + dy / d * overhang]; });
      const top = base.map(([x, y]) => [cx + (x - cx) * shrink, cy + (y - cy) * shrink]);
      const pos = [];
      const P = (p, z) => { const v = V(p[0], p[1], z); pos.push(v.x, v.y, v.z); };
      for (let i = 0; i < base.length; i++) {
        const j = (i + 1) % base.length;
        const a = base[i], b = base[j], c = top[j], d = top[i];
        if (ccw) { P(a, z0); P(b, z0); P(c, z1); P(a, z0); P(c, z1); P(d, z1); }
        else { P(a, z0); P(c, z1); P(b, z0); P(a, z0); P(d, z1); P(c, z1); }
      }
      const tris = T.ShapeUtils.triangulateShape(top.map(([x, y]) => new T.Vector2(x, y)), []);
      tris.forEach(([i, j, k]) => { const q = [top[i], top[j], top[k]]; const cw = area2(q) < 0; (cw ? [q[0], q[2], q[1]] : q).forEach((p) => P(p, z1)); });
      // underside of eaves
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
      const m = new T.Mesh(g, new T.MeshLambertMaterial({ color, side: T.DoubleSide })); group.add(m); return m;
    }
    // a ribbon along a polyline (roads, paths, court lines)
    function ribbon(pts, w, color, z) {
      const pos = [], idx = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        let dx = b[0] - a[0], dy = b[1] - a[1]; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
        const l = V(p[0] - dy * w / 2, p[1] + dx * w / 2, z), r = V(p[0] + dy * w / 2, p[1] - dx * w / 2, z);
        pos.push(l.x, l.y, l.z, r.x, r.y, r.z);
        if (i > 0) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      const m = new T.Mesh(g, new T.MeshLambertMaterial({ color, side: T.DoubleSide })); m.userData.ground = true; group.add(m);
      // round joints so bends don't show gaps
      if (w >= 2) {
        const disc = new T.CircleGeometry(w / 2, 14); disc.rotateX(-Math.PI / 2);
        const im = new T.InstancedMesh(disc, m.material, pts.length); const dm = new T.Object3D();
        pts.forEach((p, i) => { dm.position.copy(V(p[0], p[1], z)); dm.updateMatrix(); im.setMatrixAt(i, dm.matrix); });
        im.userData.ground = true; group.add(im);
      }
      return m;
    }

    // ---- terrain ----
    const [bx0, by0, bx1, by1] = D.bounds;
    const ccx = (bx0 + bx1) / 2, ccy = (by0 + by1) / 2, R = Math.max(bx1 - bx0, by1 - by0) * 0.85;
    const land = new T.Mesh(new T.CircleGeometry(R + 260, 64), new T.MeshLambertMaterial({ color: 0x55703e }));
    land.rotation.x = -Math.PI / 2; land.position.set(ccx - CX, -0.6, -(ccy - CY)); land.userData.ground = true; group.add(land);
    flatPoly(D.boundary, 0x7f9b5a, -0.35);                       // campus grounds: sun-baked lawn

    // ---- roads and paths ----
    D.roads.forEach((r) => {
      if (r.ped) ribbon(r.pts, r.w, r.kind === 'steps' ? 0xb7ab97 : 0xcfc3ad, 0.02);
      else { ribbon(r.pts, r.w + 1.2, 0xb59a7c, -0.02); ribbon(r.pts, r.w, 0x6f7275, 0.04); }   // laterite verge + asphalt
    });

    // ---- sports grounds, plazas, courts ----
    const order = { running_track: 0, football_pitch: 1, plaza_pavement: 0, manicured_lawn: 2, sports_court_apron: 1, basketball_court: 2, volleyball_court: 2, court_marking_zone: 3, court_key_box: 3, court_center_circle: 4, court_circle: 4 };
    D.grounds.forEach((g) => {
      const z = 0.12 + (order[g.type] ?? 1) * 0.22;
      if (g.type === 'amphitheatre_steps') { const k = parseInt(g.id.split('-').pop(), 10) || 1; prism(g.poly, 0, 0.35 * (9 - k), g.color === '#22c55e' ? 0x6f9a4c : 0xc9c2b4); return; }
      if (g.type === 'amphitheatre_stage') { prism(g.poly, 0, 1.0, 0xa9a59a); return; }
      if (g.type === 'architectural_monument') {
        prism(g.poly, 0, 1.4, 0xece8df);
        const [sx, sy] = centroid(g.poly);
        const statue = new T.Mesh(new T.CylinderGeometry(0.35, 0.55, 2.4, 10), new T.MeshLambertMaterial({ color: 0xf4f1ea }));
        statue.position.copy(V(sx, sy, 2.6)); group.add(statue);
        return;
      }
      const col = { football_pitch: 0x5f9e3f, manicured_lawn: 0x5d9440, running_track: 0xa85440, plaza_pavement: 0xb7ae99 }[g.type] || g.color;
      flatPoly(g.poly, col, z);
    });
    // ---- Josarena open-air amphitheatre: grass terraces with stone step edges around a stage ----
    if (D.amphi) {
      const A = D.amphi, rad = Math.PI / 180;
      const sd = A.stageDir * rad;                       // direction from the centre to the stage (0 = east, ccw)
      const seatMid = sd + Math.PI, span = 82 * rad;      // seats wrap round the far side
      const sector = (r0, r1, a0, a1, n = 28) => {
        const pts = [];
        for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push([A.x + Math.cos(a) * r1, A.y + Math.sin(a) * r1]); }
        for (let i = n; i >= 0; i--) { const a = a0 + (a1 - a0) * i / n; pts.push([A.x + Math.cos(a) * r0, A.y + Math.sin(a) * r0]); }
        return pts;
      };
      const tiers = 9, r0 = 8.5, r1 = A.r - 1.5, step = 0.62, dr = (r1 - r0) / tiers;
      const a0 = seatMid - span, a1 = seatMid + span;
      prism(sector(1, A.r + 4, a0 - 0.15, a1 + 0.15, 40), 0, 0.15, 0xd4ccbb);            // paved surround
      for (let k = 0; k < tiers; k++) {
        const ri = r0 + k * dr, ro = r0 + (k + 1) * dr, h = 0.25 + (k + 1) * step;
        prism(sector(ri, ro, a0, a1), 0, h, 0x7fbf4d);                                         // grass terrace
        prism(sector(ri, ri + 0.8, a0, a1), 0, h + 0.06, 0xf0ebe0);                            // stone step edge
      }
      // stone aisles cutting through the terraces
      [-0.55, 0, 0.55].forEach((t) => {
        const a = seatMid + t * span;
        for (let k = 0; k < tiers; k++) {
          const ri = r0 + k * dr, h = 0.25 + (k + 1) * step;
          const w = 0.9 / (ri + dr / 2);
          prism(sector(ri, ri + dr, a - w, a + w, 3), 0, h + 0.07, 0xd6cdbb);
        }
      });
      const topH = 0.25 + tiers * step;
      prism(sector(r1, r1 + 0.6, a0, a1, 36), 0, topH + 1.1, 0xcfc6b2);                           // back wall
      [a0, a1].forEach((a) => { const w = 0.5 / r0; prism(sector(r0, r1 + 0.6, a - w, a + w, 2), 0, topH + 0.6, 0xcfc6b2); });  // side walls
      // stage: a half-round stone platform facing the seats
      const st = []; for (let i = 0; i <= 24; i++) { const a = sd - Math.PI / 2 + Math.PI * i / 24; st.push([A.x + Math.cos(a) * 6.5, A.y + Math.sin(a) * 6.5]); }
      prism(st.map(([x, y]) => [A.x + (x - A.x) * 1.15, A.y + (y - A.y) * 1.15]), 0, 1.0, 0xeee8dc);
      const back = sector(6.5, 7.3, sd - Math.PI / 2, sd + Math.PI / 2, 24); prism(back, 0, 2.6, 0xcbc2ad);
      labels.push({ id: 'josarena', name: 'Josarena Amphitheatre', short: 'Josarena', cat: 'grounds', x: A.x, y: A.y, z: 4 });
    }

    D.marks.forEach((mk) => ribbon(mk.pts, Math.max(0.12, (mk.w || 0.3) * 0.35), mk.color, 1.15));

    // ---- buildings ----
    const roofParts = {}; D.roofs.forEach((r) => { (roofParts[r.b] = roofParts[r.b] || []).push(r); });
    const terracotta = (c) => new T.Color(c).lerp(new T.Color(0x9a5248), 0.72);   // weathered Mangalore clay tiles
    const sage = (c) => new T.Color(c).lerp(new T.Color(0x99a06c), 0.6);
    const winSpots = [];
    D.buildings.forEach((b) => {
      if (b.id === D.host) return;   // Block 3 itself is drawn by app.js (it lines up with the indoor floors)
      const H = b.h, lv = Math.max(1, b.levels), fh = Math.min(3.6, (H - 1.2) / lv);
      const wall = b.roof === 'gabled_metal' ? new T.Color(0x8f968d) : sage(b.wall);
      const plinthH = b.cat === 'utility' || b.levels <= 1 ? 0.5 : 1.2;
      const isFlat = /flat|terraced/.test(b.roof);
      const bodyTop = isFlat ? H : H - (roofParts[b.id] ? 0 : 0);
      prism(b.poly, 0, plinthH, 0x7b4a34);                        // dark laterite plinth
      const body = prism(b.poly, plinthH, bodyTop, wall); body.userData.building = b.id;
      for (let f = 1; f < lv; f++) {                              // floor bands / sunshade lines
        const band = prism(b.poly, plinthH + f * fh - 0.25, plinthH + f * fh + 0.1, wall.clone().offsetHSL(0, -0.05, 0.12));
        band.scale.set(1.004, 1.004, 1);
      }
      // windows along long walls
      const ccw = area2(b.poly) > 0;
      for (let i = 0; i < b.poly.length; i++) {
        const [x1, y1] = b.poly[i], [x2, y2] = b.poly[(i + 1) % b.poly.length];
        const len = Math.hypot(x2 - x1, y2 - y1); if (len < 4 || b.levels <= 1) continue;
        const ux = (x2 - x1) / len, uy = (y2 - y1) / len, nx = ccw ? uy : -uy, ny = ccw ? -ux : ux;
        const n = Math.max(1, Math.floor((len - 1.5) / 3.6));
        for (let f = 0; f < lv; f++) for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n * len;
          winSpots.push({ x: x1 + ux * t + nx * 0.06, y: y1 + uy * t + ny * 0.06, z: plinthH + f * fh + fh * 0.5, nx, ny });
        }
      }
      // roof
      const parts = roofParts[b.id];
      if (parts && !isFlat) {
        parts.forEach((r, i) => { const convex = r.poly.length <= 6; hipRoof(r.poly, r.base, r.h + (r.h - r.base) * (convex ? 0.6 : 0.2), terracotta(r.color), convex ? 0.45 : 0.82, i === 0 ? 0.9 : 0.4); });
        // cover any part of the footprint not under a roof part with a low slab
        prism(b.poly, bodyTop - 0.05, bodyTop + 0.35, wall.clone().offsetHSL(0, 0, -0.06));
      } else if (!isFlat) {
        const metal = b.roof === 'gabled_metal' || b.roof === 'sloped';
        const convex = b.poly.length <= 6;
        hipRoof(b.poly, bodyTop, bodyTop + Math.min(4, 1.2 + Math.sqrt(Math.abs(area2(b.poly))) * 0.08) * (convex ? 1 : 0.4), metal ? new T.Color(0x5d7a6a) : terracotta(b.roofColor), metal ? 0.75 : convex ? 0.45 : 0.85, 0.8);
      } else {
        const par = prism(b.poly, H, H + 0.9, wall.clone().offsetHSL(0, 0, 0.08)); par.scale.set(1.01, 1.01, 1);
        if (parts) parts.forEach((r) => prism(r.poly, r.base, r.h, r.color === '#852b1b' ? terracotta(r.color) : new T.Color(r.color)));
      }
      if (b.id === 'bldg-chapel') {
        const [cx, cy] = centroid(b.poly);
        const tower = prism([[cx - 2, cy - 2], [cx + 2, cy - 2], [cx + 2, cy + 2], [cx - 2, cy + 2]], 0, H + 12, 0xf6f4ee);
        tower.userData.building = b.id;
        const cross = new T.Group(), cm = new T.MeshLambertMaterial({ color: 0xf6f4ee });
        cross.add(new T.Mesh(new T.BoxGeometry(0.5, 5, 0.5), cm), new T.Mesh(new T.BoxGeometry(3, 0.5, 0.5), cm).translateY(0.9));
        cross.position.copy(V(cx, cy, H + 14.5)); group.add(cross);
      }
      if (b.id === 'bldg-main-gate') {
        // the four tall sage pylons at the highway entrance
        const [gx, gy] = centroid(b.poly);
        [-9, -6.5, 6.5, 9].forEach((d) => { const pyl = new T.Mesh(new T.BoxGeometry(0.9, 9, 0.9), new T.MeshLambertMaterial({ color: 0xa8ae7c })); pyl.position.copy(V(gx + d, gy - 6, 4.5)); group.add(pyl); });
      }
      const top = isFlat ? H + 1 : H + 3;
      labels.push({ id: b.id, name: b.name, short: b.short, cat: b.cat, x: centroid(b.poly)[0], y: centroid(b.poly)[1], z: top + (b.id === 'bldg-chapel' ? 14 : 2) });
    });
    // instanced windows: dark glass with a light frame and a sunshade lip above, like the real blocks
    if (winSpots.length) {
      const glass = new T.InstancedMesh(new T.BoxGeometry(1.6, 1.4, 0.1), new T.MeshLambertMaterial({ color: 0x3b4747 }), winSpots.length);
      const shade = new T.InstancedMesh(new T.BoxGeometry(2.0, 0.18, 0.7), new T.MeshLambertMaterial({ color: 0xd9d6bd }), winSpots.length);
      const dm = new T.Object3D();
      winSpots.forEach((s, i) => {
        const p = V(s.x, s.y, s.z); dm.position.copy(p); dm.lookAt(p.clone().add(new T.Vector3(s.nx, 0, -s.ny))); dm.updateMatrix(); glass.setMatrixAt(i, dm.matrix);
        dm.position.copy(V(s.x + s.nx * 0.3, s.y + s.ny * 0.3, s.z + 0.95)); dm.updateMatrix(); shade.setMatrixAt(i, dm.matrix);
      });
      group.add(glass, shade);
    }

    // ---- trees: broadleaf canopy (mango, teak, rain trees) and coconut palms ----
    const greens = [0x3f6b2e, 0x4f7f34, 0x5c8a3a, 0x355f2a].map((c) => new T.Color(c));
    if (D.trees.length) {
      const crownGeo = new T.IcosahedronGeometry(1, 0); crownGeo.scale(1, 0.78, 1);
      const crowns = new T.InstancedMesh(crownGeo, new T.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), D.trees.length);
      const trunks = new T.InstancedMesh(new T.CylinderGeometry(0.22, 0.32, 1, 6), new T.MeshLambertMaterial({ color: 0x5b4636 }), D.trees.length);
      const dm = new T.Object3D(), c = new T.Color();
      D.trees.forEach(([x, y, s, k], i) => {
        const r = 3.3 * s, h = 3.2 * s;
        dm.position.copy(V(x, y, h + r * 0.6)); dm.rotation.set(0, (x * 7 + y) % 6.28, 0); dm.scale.set(r, r, r); dm.updateMatrix(); crowns.setMatrixAt(i, dm.matrix);
        c.copy(greens[k % 4]).offsetHSL(0, 0, ((x * 13 + y * 7) % 10) / 160 - 0.03); crowns.setColorAt(i, c);
        dm.position.copy(V(x, y, h / 2)); dm.rotation.set(0, 0, 0); dm.scale.set(s, h, s); dm.updateMatrix(); trunks.setMatrixAt(i, dm.matrix);
      });
      crowns.userData.tree = true; trunks.userData.tree = true; group.add(trunks, crowns);
    }
    if (D.palms.length) {
      // a palm crown: drooping fronds radiating from the top
      const fronds = [];
      for (let k = 0; k < 9; k++) {
        const f = flat(new T.ConeGeometry(0.55, 4.6, 4)); f.scale(1, 1, 0.25); f.translate(0, 2.3, 0); f.rotateX(1.05 + (k % 2) * 0.25); f.rotateY(k / 9 * Math.PI * 2);
        fronds.push(f);
      }
      const crownGeo = mergeGeos(fronds);
      const crowns = new T.InstancedMesh(crownGeo, new T.MeshLambertMaterial({ color: 0x5f8f3a, side: T.DoubleSide }), D.palms.length);
      const trunks = new T.InstancedMesh(new T.CylinderGeometry(0.18, 0.26, 1, 6), new T.MeshLambertMaterial({ color: 0x8a7a63 }), D.palms.length);
      const dm = new T.Object3D();
      D.palms.forEach(([x, y, s], i) => {
        const h = 9 * s;
        dm.position.copy(V(x, y, h)); dm.rotation.set(0, (x + y) % 6.28, 0); dm.scale.set(s, s, s); dm.updateMatrix(); crowns.setMatrixAt(i, dm.matrix);
        dm.position.copy(V(x, y, h / 2)); dm.rotation.set(((x * 3) % 1) * 0.08, 0, ((y * 5) % 1) * 0.08); dm.scale.set(s, h, s); dm.updateMatrix(); trunks.setMatrixAt(i, dm.matrix);
      });
      crowns.userData.tree = true; trunks.userData.tree = true; group.add(trunks, crowns);
    }

    // ---- light: warm low sun from the south-west, soft shadows rendered once ----
    const key = new T.DirectionalLight(0xfff1dc, 0.85);
    const mid = V(ccx, ccy, 0);
    key.position.copy(mid.clone().add(new T.Vector3(-160, 260, 180))); key.target.position.copy(mid);
    key.castShadow = true; key.shadow.mapSize.set(4096, 4096); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.6;
    const sc = key.shadow.camera, half = R * 0.75; sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.near = 20; sc.far = 900;
    group.add(key, key.target);
    group.userData.key = key;
    group.traverse((o) => { if (o.isMesh || o.isInstancedMesh) { o.receiveShadow = true; o.castShadow = !o.userData.ground; } });

    return { group, labels, center: [ccx, ccy], radius: R };
  }

  window.Outdoor = { build };
})();
