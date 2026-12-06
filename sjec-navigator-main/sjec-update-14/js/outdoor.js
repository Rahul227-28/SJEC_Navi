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

  // ---- procedural surface textures (drawn once on canvases; 1 texture unit = 1 metre via repeat) ----
  let rnd = 12345; const rand = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
  function canvasTex(size, draw, metres) {
    const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); draw(g, size);
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; t.repeat.set(1 / metres, 1 / metres); return t;
  }
  function speckle(g, S, base, n, r0, r1, spread, alpha) {
    g.fillStyle = `rgb(${base},${base},${base})`; g.fillRect(0, 0, S, S);
    for (let i = 0; i < n; i++) {
      const v = Math.round(base + (rand() - 0.5) * spread), r = r0 + rand() * (r1 - r0), x = rand() * S, y = rand() * S;
      g.fillStyle = `rgba(${v},${v},${v},${alpha})`;
      for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) { g.beginPath(); g.arc(x + ox, y + oy, r, 0, 6.283); g.fill(); }
    }
  }
  let TEX = null;
  function textures() {
    if (TEX) return TEX;
    TEX = {
      grass: canvasTex(1024, (g, S) => {
        g.fillStyle = '#7a8450'; g.fillRect(0, 0, S, S);
        const blob = (n, r0, r1, cols, a) => { for (let i = 0; i < n; i++) { const x = rand() * S, y = rand() * S, r = r0 + rand() * (r1 - r0), c = cols[Math.floor(rand() * cols.length)];
          for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) { const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); gr.addColorStop(0, `rgba(${c},${a})`); gr.addColorStop(1, `rgba(${c},0)`); g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, 2 * r, 2 * r); } } };
        blob(40, 80, 260, ['92,110,58', '120,124,72', '140,128,82', '84,98,52'], 0.55);   // lush / dry swathes
        blob(26, 20, 70, ['150,108,78', '128,96,70'], 0.35);                                // bare red earth
        for (let i = 0; i < 26000; i++) { const v = rand(); g.fillStyle = v < 0.5 ? `rgba(60,78,38,${0.25 + rand() * 0.3})` : v < 0.8 ? `rgba(150,150,96,${0.2 + rand() * 0.25})` : `rgba(40,50,28,${0.3 + rand() * 0.3})`; g.fillRect(rand() * S, rand() * S, 1 + rand() * 1.5, 2 + rand() * 3); }
      }, 60),
      pitch: canvasTex(512, (g, S) => { speckle(g, S, 222, 700, 8, 36, 50, 0.2); g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(0, 0, S / 2, S); for (let i = 0; i < 40; i++) { const x = rand() * S, y = rand() * S, r = 20 + rand() * 60; g.fillStyle = 'rgba(150,130,90,0.10)'; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); } speckle0(g, S, 5000, 0.5, 1.8, 60, 0.5); }, 22),
      asphalt: canvasTex(256, (g, S) => { speckle(g, S, 215, 300, 4, 18, 30, 0.2); speckle0(g, S, 4000, 0.4, 1.3, 90, 0.6); }, 4),
      pavers: canvasTex(256, (g, S) => {
        speckle(g, S, 225, 200, 3, 10, 30, 0.2); const n = 8, w = S / n;
        for (let r = 0; r < n * 2; r++) for (let k = -1; k < n; k++) { const v = 200 + rand() * 45; g.fillStyle = `rgba(${v},${v},${v},0.55)`; g.fillRect(k * w + (r % 2) * w / 2 + 1.5, r * w / 2 + 1.5, w - 3, w / 2 - 3); }
      }, 2.4),
      concrete: canvasTex(256, (g, S) => { speckle(g, S, 230, 400, 3, 22, 34, 0.16); speckle0(g, S, 1500, 0.4, 1.2, 50, 0.4); }, 5),
      plaster: canvasTex(512, (g, S) => {
        speckle(g, S, 236, 700, 6, 40, 26, 0.14);
        for (let i = 0; i < 40; i++) { const x = rand() * S, w = 4 + rand() * 18, v = 190 + rand() * 30; const gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, `rgba(${v},${v},${v},0)`); gr.addColorStop(1, `rgba(${v},${v},${v},0.25)`); g.fillStyle = gr; g.fillRect(x, rand() * S * 0.5, w, S); }
      }, 7),
      laterite: canvasTex(256, (g, S) => {
        g.fillStyle = '#b9b9b9'; g.fillRect(0, 0, S, S); const rows = 6, cols = 3, h = S / rows, w = S / cols;
        for (let r = 0; r < rows; r++) for (let k = -1; k <= cols; k++) { const v = 205 + rand() * 50; g.fillStyle = `rgb(${v},${v - 6},${v - 10})`; g.fillRect(k * w + (r % 2) * w / 2 + 2, r * h + 2, w - 4, h - 4); }
        speckle0(g, S, 2500, 0.6, 2.4, 80, 0.5);
      }, 1.2),
      tiles: canvasTex(256, (g, S) => {
        g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, S, S); const rows = 8, cols = 10, h = S / rows, w = S / cols;
        for (let r = 0; r < rows; r++) for (let k = -1; k <= cols; k++) {
          const x = k * w + (r % 2) * w / 2, y = r * h, v = 200 + rand() * 55;
          const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, `rgb(${v - 45},${v - 45},${v - 45})`); gr.addColorStop(0.35, `rgb(${v},${v},${v})`); gr.addColorStop(1, `rgb(${v - 25},${v - 25},${v - 25})`);
          g.fillStyle = gr; g.beginPath(); g.moveTo(x + 1, y); g.lineTo(x + w - 1, y); g.lineTo(x + w - 2, y + h); g.quadraticCurveTo(x + w / 2, y + h + 3, x + 2, y + h); g.closePath(); g.fill();
        }
        speckle0(g, S, 1500, 0.5, 1.6, 60, 0.35);
      }, 2.2),
      metal: canvasTex(128, (g, S) => { for (let x = 0; x < S; x++) { const v = 200 + 40 * Math.sin(x / S * Math.PI * 16); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 0, 1, S); } speckle0(g, S, 300, 0.4, 1.2, 40, 0.3); }, 2.5),
      track: canvasTex(256, (g, S) => { speckle(g, S, 215, 500, 3, 22, 50, 0.25); speckle0(g, S, 8000, 0.4, 1.1, 80, 0.6); }, 5),
      soil: canvasTex(512, (g, S) => { speckle(g, S, 210, 900, 4, 30, 60, 0.25); speckle0(g, S, 9000, 0.5, 2.0, 90, 0.6); }, 8),
    };
    return TEX;
  }
  function speckle0(g, S, n, r0, r1, spread, alpha) {
    for (let i = 0; i < n; i++) { const v = Math.round(128 + (rand() - 0.5) * 2 * spread); g.fillStyle = `rgba(${v},${v},${v},${alpha * rand()})`; g.fillRect(rand() * S, rand() * S, r0 + rand() * (r1 - r0), r0 + rand() * (r1 - r0)); }
  }
  const ROUGH = { soil: 1, asphalt: 0.92, concrete: 0.9, plaster: 0.95, tiles: 0.8, metal: 0.55, grass: 1, pitch: 1, laterite: 0.95, pavers: 0.9, track: 0.95 };
  const matCache = new Map();
  function mat(color, tex, extra) {
    const c = color instanceof T.Color ? color : new T.Color(color);
    const key = c.getHexString() + '|' + (tex || '') + '|' + (extra ? JSON.stringify(Object.keys(extra)) + (extra.side || '') : '');
    if (matCache.has(key) && !(extra && extra.transparent)) return matCache.get(key);
    const m = new T.MeshStandardMaterial(Object.assign({ color: c, roughness: tex ? ROUGH[tex] : 0.9, metalness: tex === 'metal' ? 0.25 : 0, map: tex ? textures()[tex] : null }, extra || {}));
    matCache.set(key, m); return m;
  }
  // planar (top-down) texture coordinates in metres for hand-built geometry
  function planarUV(g) {
    const p = g.attributes.position, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = -p.getZ(i); }
    g.setAttribute('uv', new T.BufferAttribute(uv, 2)); return g;
  }

  function build(D, opt) {
    const CX = opt.CX, CY = opt.CY;
    const V = (x, y, z) => new T.Vector3(x - CX, z, -(y - CY));
    const group = new T.Group(); group.name = 'sjec-outdoor';
    const labels = [];
    const L = (c) => new T.MeshLambertMaterial(Object.assign({ color: c }, typeof c === 'object' ? {} : {}));
    const shapeOf = (poly) => new T.Shape(poly.map(([x, y]) => new T.Vector2(x - CX, y - CY)));
    // a flat polygon lying on the ground at height z
    function flatPoly(poly, color, z, extra = {}, tex = 'concrete') {
      const g = new T.ShapeGeometry(shapeOf(poly));
      const m = new T.Mesh(g, mat(color, tex, Object.keys(extra).length ? extra : null));
      m.rotation.x = -Math.PI / 2; m.position.y = z; m.userData.ground = true; group.add(m); return m;
    }
    // a prism: polygon extruded from z0 to z1
    function prism(poly, z0, z1, color, tex = 'concrete') {
      const g = new T.ExtrudeGeometry(shapeOf(poly), { depth: z1 - z0, bevelEnabled: false });
      const m = new T.Mesh(g, mat(color, tex));
      m.rotation.x = -Math.PI / 2; m.position.y = z0; group.add(m); return m;
    }
    // hipped roof: polygon at z0, shrunk towards its centre at z1 (reads as clay-tile hip roofs from above)
    function hipRoof(poly, z0, z1, color, shrink = 0.5, overhang = 0.7, tex = 'tiles') {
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
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); planarUV(g);
      const m = new T.Mesh(g, mat(color, tex, { side: T.DoubleSide })); group.add(m); return m;
    }
    // a ribbon along a polyline (roads, paths, court lines)
    function ribbon(pts, w, color, z, tex = null) {
      const pos = [], idx = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        let dx = b[0] - a[0], dy = b[1] - a[1]; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
        const l = V(p[0] - dy * w / 2, p[1] + dx * w / 2, z), r = V(p[0] + dy * w / 2, p[1] - dx * w / 2, z);
        pos.push(l.x, l.y, l.z, r.x, r.y, r.z);
        if (i > 0) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); planarUV(g);
      const m = new T.Mesh(g, mat(color, tex, { side: T.DoubleSide })); m.userData.ground = true; group.add(m);
      // round joints so bends don't show gaps
      if (w >= 2) {
        const disc = new T.CircleGeometry(w / 2, 14); disc.rotateX(-Math.PI / 2); planarUV(disc);
        const im = new T.InstancedMesh(disc, m.material, pts.length); const dm = new T.Object3D();
        pts.forEach((p, i) => { dm.position.copy(V(p[0], p[1], z)); dm.updateMatrix(); im.setMatrixAt(i, dm.matrix); });
        im.userData.ground = true; group.add(im);
      }
      return m;
    }

    // ---- terrain ----
    const [bx0, by0, bx1, by1] = D.bounds;
    const ccx = (bx0 + bx1) / 2, ccy = (by0 + by1) / 2, R = Math.max(bx1 - bx0, by1 - by0) * 0.85;
    const land = new T.Mesh(planarUV(new T.CircleGeometry(R + 1600, 64).rotateX(-Math.PI / 2)), mat(0x9a9886, 'grass'));
    land.position.set(ccx - CX, -0.6, -(ccy - CY)); land.userData.ground = true; group.add(land);
    flatPoly(D.boundary, 0xd9d6c4, -0.35, {}, 'grass');          // campus grounds: patchy lawn and laterite earth

    // ---- roads and paths ----
    D.roads.forEach((r) => {
      if (r.ped) ribbon(r.pts, r.w, r.kind === 'steps' ? 0x9d968a : 0xa39a8b, 0.02, 'pavers');
      else { ribbon(r.pts, r.w + 1.6, 0x8e6a52, -0.02, 'soil'); ribbon(r.pts, r.w, 0x55585a, 0.04, 'asphalt'); }   // laterite verge + asphalt
    });

    // ---- sports grounds, plazas, courts ----
    const order = { running_track: 0, football_pitch: 1, plaza_pavement: 0, manicured_lawn: 2, sports_court_apron: 1, basketball_court: 2, volleyball_court: 2, court_marking_zone: 3, court_key_box: 3, court_center_circle: 4, court_circle: 4 };
    D.grounds.forEach((g) => {
      const z = 0.12 + (order[g.type] ?? 1) * 0.22;
      if (g.type === 'amphitheatre_steps') { const k = parseInt(g.id.split('-').pop(), 10) || 1; prism(g.poly, 0, 0.35 * (9 - k), g.color === '#22c55e' ? 0xbac79c : 0xbdb6a8, g.color === '#22c55e' ? 'grass' : 'concrete'); return; }
      if (g.type === 'amphitheatre_stage') { prism(g.poly, 0, 1.0, 0xa9a59a); return; }
      if (g.type === 'architectural_monument') {
        prism(g.poly, 0, 1.4, 0xece8df);
        const [sx, sy] = centroid(g.poly);
        const statue = new T.Mesh(new T.CylinderGeometry(0.35, 0.55, 2.4, 10), new T.MeshLambertMaterial({ color: 0xf4f1ea }));
        statue.position.copy(V(sx, sy, 2.6)); group.add(statue);
        return;
      }
      const col = { football_pitch: 0x5f7a40, manicured_lawn: 0xc2cfa6, running_track: 0x8a5446, plaza_pavement: 0xa59c88 }[g.type] || new T.Color(g.color).lerp(new T.Color(0x8a8a80), 0.6).offsetHSL(0, -0.15, 0);
      const tx = { football_pitch: 'pitch', manicured_lawn: 'grass', running_track: 'track', plaza_pavement: 'pavers' }[g.type] || 'concrete';
      flatPoly(g.poly, col, z, {}, tx);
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
        prism(sector(ri, ro, a0, a1), 0, h, 0xbccaa0, 'grass');                                // grass terrace
        prism(sector(ri, ri + 0.8, a0, a1), 0, h + 0.06, 0xd9d2c3);                            // stone step edge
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

    D.marks.forEach((mk) => ribbon(mk.pts, Math.max(0.1, (mk.w || 0.3) * 0.3), new T.Color(mk.color).lerp(new T.Color(0xb8b4a8), 0.45), 1.15));

    // ---- buildings ----
    const roofParts = {}; D.roofs.forEach((r) => { (roofParts[r.b] = roofParts[r.b] || []).push(r); });
    const terracotta = (c, k = 0) => new T.Color(c).lerp(new T.Color(0x84503f), 0.8).offsetHSL((k - 0.5) * 0.02, -0.12 + k * 0.05, -0.06 + k * 0.05);   // weathered Mangalore clay tiles
    const sage = (c, k = 0) => new T.Color(c).lerp(new T.Color(0x9a8c68), 0.75).offsetHSL((k - 0.5) * 0.02, -0.04, -0.14 + k * 0.06);
    const winSpots = [], pickables = [];
    D.buildings.forEach((b) => {
      if (b.id === D.host && !opt.drawHost) return;   // Block 3 itself is drawn by app.js on the single-block page
      const blockId = (opt.blockOf || {})[b.id] || null;
      const H = b.h, lv = Math.max(1, b.levels), fh = Math.min(3.6, (H - 1.2) / lv);
      const bk = ((b.id.length * 7919 + b.id.charCodeAt(b.id.length - 1) * 31) % 100) / 100;   // stable per-building variation
      const wall = b.roof === 'gabled_metal' ? new T.Color(0x80877f) : sage(b.wall, bk);
      const plinthH = b.cat === 'utility' || b.levels <= 1 ? 0.5 : 1.2;
      const isFlat = /flat|terraced/.test(b.roof);
      const bodyTop = isFlat ? H : H - (roofParts[b.id] ? 0 : 0);
      prism(b.poly, 0, plinthH, 0x7a5040, 'laterite');            // dark laterite plinth
      const body = prism(b.poly, plinthH, bodyTop, wall, b.roof === 'gabled_metal' ? 'metal' : 'plaster'); body.userData.building = b.id; body.userData.block = blockId; pickables.push(body);
      for (let f = 1; f < lv; f++) {                              // floor bands / sunshade lines
        const band = prism(b.poly, plinthH + f * fh - 0.25, plinthH + f * fh + 0.1, wall.clone().offsetHSL(0, -0.05, 0.12), 'plaster');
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
        parts.forEach((r, i) => { const convex = r.poly.length <= 6; hipRoof(r.poly, r.base, r.h + (r.h - r.base) * (convex ? 0.6 : 0.2), terracotta(r.color, bk), convex ? 0.45 : 0.82, i === 0 ? 0.9 : 0.4); });
        // cover any part of the footprint not under a roof part with a low slab
        prism(b.poly, bodyTop - 0.05, bodyTop + 0.35, wall.clone().offsetHSL(0, 0, -0.06), 'concrete');
      } else if (!isFlat) {
        const metal = b.roof === 'gabled_metal' || b.roof === 'sloped';
        const convex = b.poly.length <= 6;
        hipRoof(b.poly, bodyTop, bodyTop + Math.min(4, 1.2 + Math.sqrt(Math.abs(area2(b.poly))) * 0.08) * (convex ? 1 : 0.4), metal ? new T.Color(0x66706a) : terracotta(b.roofColor, bk), metal ? 0.75 : convex ? 0.45 : 0.85, 0.8, metal ? 'metal' : 'tiles');
      } else {
        const par = prism(b.poly, H, H + 0.9, wall.clone().offsetHSL(0, 0, 0.08), 'plaster'); par.scale.set(1.01, 1.01, 1);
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
        // four tall pylons across the road, with a beam and name board over the entrance
        const G = b.gate || { at: centroid(b.poly), dir: [1, 0] }, [ux, uy] = G.dir, nx = -uy, ny = ux, gm = mat(0xa39f7c, 'plaster');
        [-9, -6.5, 6.5, 9].forEach((d) => { const pyl = new T.Mesh(new T.BoxGeometry(0.9, 9, 0.9), gm); pyl.position.copy(V(G.at[0] + nx * d, G.at[1] + ny * d, 4.5)); pyl.rotation.y = Math.atan2(uy, ux); group.add(pyl); });
        const beam = new T.Mesh(new T.BoxGeometry(0.8, 1.1, 19.5), gm); beam.position.copy(V(G.at[0], G.at[1], 8.6)); beam.rotation.y = Math.atan2(uy, ux); group.add(beam);
      }
      const top = isFlat ? H + 1 : H + 3;
      labels.push({ id: b.id, name: b.name, short: b.short, cat: b.cat, x: centroid(b.poly)[0], y: centroid(b.poly)[1], z: top + (b.id === 'bldg-chapel' ? 14 : 2) });
    });
    // instanced windows: dark glass with a light frame and a sunshade lip above, like the real blocks
    if (winSpots.length) {
      const glass = new T.InstancedMesh(new T.BoxGeometry(1.6, 1.4, 0.1), new T.MeshStandardMaterial({ color: 0x27323a, roughness: 0.08, metalness: 0.85 }), winSpots.length);
      const shade = new T.InstancedMesh(new T.BoxGeometry(2.0, 0.18, 0.7), mat(0xcfccb8, 'concrete'), winSpots.length);
      const dm = new T.Object3D();
      winSpots.forEach((s, i) => {
        const p = V(s.x, s.y, s.z); dm.position.copy(p); dm.lookAt(p.clone().add(new T.Vector3(s.nx, 0, -s.ny))); dm.updateMatrix(); glass.setMatrixAt(i, dm.matrix);
        dm.position.copy(V(s.x + s.nx * 0.3, s.y + s.ny * 0.3, s.z + 0.95)); dm.updateMatrix(); shade.setMatrixAt(i, dm.matrix);
      });
      group.add(glass, shade);
    }

    // ---- trees: broadleaf canopy (mango, teak, rain trees) and coconut palms ----
    // A crown is a few lumpy, smooth-shaded leaf clusters, darker underneath (self-shadow), so it reads as foliage, not a gem.
    const hash = (x, y, z) => { const v = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return v - Math.floor(v); };
    function crownGeometry(seed, simple) {
      const lobes = simple ? [[0, 0, 0, 1], [0.35, 0.25, -0.3, 0.62]] : seed % 3 === 0 ? [[0, 0, 0, 1], [0.6, -0.2, 0.2, 0.62], [-0.5, -0.1, -0.35, 0.66], [0.1, 0.35, -0.5, 0.55], [-0.2, -0.25, 0.6, 0.5]]
        : seed % 3 === 1 ? [[0, 0, 0, 0.9], [0.7, 0.05, 0.1, 0.7], [-0.7, 0, -0.1, 0.72], [0, 0.2, 0.7, 0.6]]
        : [[0, 0, 0, 1], [0.55, -0.12, 0.25, 0.72], [-0.45, -0.05, -0.4, 0.7]];
      const parts = lobes.map(([lx, ly, lz, lr], li) => {
        const g = new T.IcosahedronGeometry(lr, li <= 1 && !simple ? 1 : li === 0 ? 1 : 0); const p = g.attributes.position, n = g.attributes.normal;
        const col = new Float32Array(p.count * 3);
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
          const k = 1 + (hash(Math.round(x * 50) + seed, Math.round(y * 50) + li, Math.round(z * 50)) - 0.5) * 0.45;   // same jitter for shared corners
          const nx = x / lr, ny = y / lr, nz = z / lr;
          p.setXYZ(i, lx + x * k, (ly + y * k) * 0.8, lz + z * k);
          n.setXYZ(i, nx, ny, nz);
          const sh = 0.32 + 0.68 * Math.pow(ny * 0.5 + 0.5, 1.4);   // deep shade inside and under the crown                // darker under the crown
          const sp = 0.72 + hash(Math.round(x * 50), Math.round(z * 50) + li, seed + 3) * 0.42;   // leaf clumps catching light / in shadow
          col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = sh * sp;
        }
        g.setAttribute('color', new T.BufferAttribute(col, 3));
        return g;
      });
      return mergeGeos(parts);
    }
    const greens = [0x2f3d24, 0x3a4827, 0x46522c, 0x283521, 0x4e5530, 0x585a34, 0x354428, 0x4a4a2e, 0x3e4a33].map((c) => new T.Color(c));   // dull, dusty tropical greens with a few olive / tired crowns
    if (D.trees.length) {
      const variants = [crownGeometry(1), crownGeometry(6), crownGeometry(8), crownGeometry(2, true)];
      const leafMat = new T.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.9, flatShading: false });
      const barkMat = mat(0x4c3b2f, 'concrete');
      variants.forEach((crownGeo, vi) => {
        const list = vi === 3 ? D.trees.filter((t) => t[4]) : D.trees.filter((t, i) => !t[4] && i % 3 === vi); if (!list.length) return;
        const crowns = new T.InstancedMesh(crownGeo, leafMat, list.length);
        const trunks = new T.InstancedMesh(new T.CylinderGeometry(0.16, 0.3, 1, 7), barkMat, list.length);
        const dm = new T.Object3D(), c = new T.Color();
        list.forEach(([x, y, s, k], i) => {
          const j = hash(x, y, 3), sz = s * (0.7 + hash(y, x, 11) * 0.7), r = 3.3 * sz, h = 3.2 * sz * (0.8 + hash(x, 13, y) * 0.5);
          dm.position.copy(V(x, y, h + r * 0.55)); dm.rotation.set(0, j * 6.28, 0); dm.scale.set(r * (0.9 + j * 0.25), r * (0.85 + hash(y, x, 5) * 0.3), r * (0.9 + hash(x, 2, y) * 0.25)); dm.updateMatrix(); crowns.setMatrixAt(i, dm.matrix);
          c.copy(greens[(k + Math.floor(j * 9)) % 9]).offsetHSL((j - 0.5) * 0.04, (hash(y, 1, x) - 0.5) * 0.12, (hash(x, y, 9) - 0.5) * 0.08); crowns.setColorAt(i, c);
          dm.position.copy(V(x, y, h / 2 + 0.3)); dm.rotation.set(0, 0, 0); dm.scale.set(sz, h + 0.6, sz); dm.updateMatrix(); trunks.setMatrixAt(i, dm.matrix);
        });
        crowns.userData.tree = true; trunks.userData.tree = true; group.add(trunks, crowns);
      });
    }
    if (D.palms.length) {
      // a coconut palm crown: long arching fronds, each a curved strip of leaflets
      const fronds = [];
      for (let k = 0; k < 13; k++) {
        const pos = [], seg = 8, len = 4.4 + (k % 3) * 0.5, droop = 1.1 + (k % 2) * 0.5;
        const pt = (t) => [0, Math.sin(t * Math.PI * 0.55) * 1.3 - t * t * droop, t * len];
        for (let i = 0; i < seg; i++) {
          const t0 = i / seg, t1 = (i + 1) / seg, w0 = 0.9 * Math.sin(Math.PI * Math.min(1, t0 + 0.08)), w1 = 0.9 * Math.sin(Math.PI * Math.min(1, t1 + 0.08));
          const [x0, y0, z0] = pt(t0), [x1, y1, z1] = pt(t1);
          // two leaflet blades, slightly V-shaped
          pos.push(x0, y0, z0, x0 + w0, y0 - 0.25, z0 + 0.2, x1, y1, z1);
          pos.push(x0, y0, z0, x1, y1, z1, x0 - w0, y0 - 0.25, z0 + 0.2);
          pos.push(x1, y1, z1, x0 + w0, y0 - 0.25, z0 + 0.2, x1 + w1, y1 - 0.25, z1 + 0.2);
          pos.push(x1, y1, z1, x1 - w1, y1 - 0.25, z1 + 0.2, x0 - w0, y0 - 0.25, z0 + 0.2);
        }
        const f = new T.BufferGeometry(); f.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); f.computeVertexNormals();
        f.rotateY(k / 13 * Math.PI * 2 + (k % 2) * 0.2);
        const n = f.attributes.position.count, col = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { const v = 0.75 + 0.25 * hash(k, i % 6, 2); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = v; }
        f.setAttribute('color', new T.BufferAttribute(col, 3));
        fronds.push(f);
      }
      const crownGeo = mergeGeos(fronds);
      const crowns = new T.InstancedMesh(crownGeo, new T.MeshStandardMaterial({ color: 0x5e6a36, vertexColors: true, side: T.DoubleSide, roughness: 0.8 }), D.palms.length);
      const trunkGeo = new T.CylinderGeometry(0.17, 0.27, 1, 8, 6); trunkGeo.translate(0, 0.5, 0);
      { const p = trunkGeo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + Math.sin(y * 2.4) * 0.06 * y); } trunkGeo.computeVertexNormals(); }
      const trunks = new T.InstancedMesh(trunkGeo, mat(0x7d7262, 'laterite'), D.palms.length);
      const dm = new T.Object3D();
      D.palms.forEach(([x, y, s], i) => {
        const h = 9 * s * (0.85 + hash(x, y, 4) * 0.35);
        const lean = (hash(y, x, 6) - 0.5) * 0.12;
        dm.position.copy(V(x, y, 0)); dm.rotation.set(lean, hash(x, y, 1) * 6.28, 0); dm.scale.set(s, h, s); dm.updateMatrix(); trunks.setMatrixAt(i, dm.matrix);
        const top = new T.Vector3(0, h, 0).applyEuler(new T.Euler(lean, hash(x, y, 1) * 6.28, 0));
        dm.position.copy(V(x, y, 0).add(top)); dm.rotation.set(0, (x + y) % 6.28, 0); dm.scale.set(s, s, s); dm.updateMatrix(); crowns.setMatrixAt(i, dm.matrix);
      });
      crowns.userData.tree = true; trunks.userData.tree = true; group.add(trunks, crowns);
    }

    // ---- sky: a soft gradient dome, hazy near the horizon like a humid coastal afternoon ----
    const skyGeo = new T.SphereGeometry(1700, 32, 16);
    const sky = new T.Mesh(skyGeo, new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new T.Color(0x4f86c2) }, mid: { value: new T.Color(0xa9c4dc) }, bottom: { value: new T.Color(0xd6dee3) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(mid, top, pow(clamp(h*1.6,0.0,1.0), 0.8)) : bottom; c = mix(bottom, c, smoothstep(-0.02, 0.12, h)); gl_FragColor = vec4(c,1.0); }',
    }));
    sky.position.copy(V(ccx, ccy, 0)); sky.renderOrder = -10; sky.userData.sky = true; sky.frustumCulled = false; group.add(sky);

    // ---- light: warm low sun from the south-west, soft shadows rendered once ----
    const key = new T.DirectionalLight(0xfff0dc, 1.2);
    const mid = V(ccx, ccy, 0);
    key.position.copy(mid.clone().add(new T.Vector3(-160, 260, 180))); key.target.position.copy(mid);
    key.castShadow = true; key.shadow.mapSize.set(4096, 4096); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.6;
    const sc = key.shadow.camera, half = R * 0.75; sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.near = 20; sc.far = 900;
    group.add(key, key.target);
    group.userData.key = key;
    group.traverse((o) => { if ((o.isMesh || o.isInstancedMesh) && !o.userData.sky) { o.receiveShadow = true; o.castShadow = !o.userData.ground; } });

    // height of the ground surface at a point (lawns, courts and plazas are laid in thin raised layers)
    const inP = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
    const groundZ = (x, y) => { let z = 0.06; D.grounds.forEach((g2) => { if (/amphitheatre|monument/.test(g2.type)) return; if (inP(x, y, g2.poly)) z = Math.max(z, 0.12 + (order[g2.type] ?? 1) * 0.22); }); return z; };
    return { group, labels, pickables, center: [ccx, ccy], radius: R, sky, groundZ };
  }

  window.Outdoor = { build };
})();
