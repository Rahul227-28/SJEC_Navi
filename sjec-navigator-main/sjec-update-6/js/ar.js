/* AR walking view: the phone's camera with the route drawn over it.
   Arrows lie on the floor along the next ~35 m of the route, a big arrow floats ahead at the next turn,
   and the current instruction sits on top. Position comes from the step tracker (and GPS outdoors);
   direction comes from the phone's compass / gyroscope. Indoors the compass can be off by a bit:
   drag left or right on the screen to line the arrows up with the corridor. */
(function () {
  const T3 = window.THREE, $ = (id) => document.getElementById(id);
  const NAV = window.BlockNav; if (!NAV || !T3) return;
  const TR = () => NAV.tracking;
  const S = { on: false, stream: null, alpha: null, beta: 0, gamma: 0, abs: false, yawFix: 0, dragX: null, renderer: null, raf: 0 };

  // ---- overlay DOM ----
  const ov = document.createElement('div'); ov.id = 'ar'; ov.hidden = true;
  ov.innerHTML = `
    <video id="arVideo" playsinline muted autoplay></video>
    <canvas id="arCanvas"></canvas>
    <div class="ar-top"><b id="arHead"></b><span id="arText"></span></div>
    <div class="ar-turn" id="arTurn" hidden></div>
    <div class="ar-note" id="arNote"></div>
    <div class="ar-bot">
      <button class="btn" id="arExit">Exit AR</button>
      <span id="arMeta"></span>
      <button class="btn" id="arStep">+1 step</button>
    </div>`;
  document.body.appendChild(ov);
  const css = document.createElement('style');
  css.textContent = `
  #ar { position: fixed; inset: 0; z-index: 50; background: #1d2430; overflow: hidden; touch-action: none; color: #fff; font-family: inherit; }
  #ar[hidden] { display: none; }
  #arVideo, #arCanvas { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .ar-top { position: absolute; left: 12px; right: 12px; top: max(12px, env(safe-area-inset-top)); background: rgba(14,22,32,.78); border-radius: 14px; padding: 12px 14px; display: grid; gap: 2px; backdrop-filter: blur(6px); }
  .ar-top b { font-size: 26px; line-height: 1.1; }
  .ar-top span { font-size: 16px; opacity: .92; }
  .ar-turn { position: absolute; top: 50%; transform: translateY(-50%); font-size: 54px; text-shadow: 0 2px 10px rgba(0,0,0,.6); background: rgba(14,22,32,.55); border-radius: 50%; width: 84px; height: 84px; display: grid; place-items: center; }
  .ar-turn.l { left: 10px; } .ar-turn.r { right: 10px; } .ar-turn.b { left: 50%; transform: translate(-50%, -50%); font-size: 20px; width: auto; height: auto; border-radius: 12px; padding: 10px 14px; }
  .ar-turn[hidden] { display: none; }
  .ar-note { position: absolute; left: 12px; right: 12px; bottom: calc(76px + env(safe-area-inset-bottom)); text-align: center; font-size: 13px; text-shadow: 0 1px 4px rgba(0,0,0,.8); }
  .ar-bot { position: absolute; left: 12px; right: 12px; bottom: max(12px, env(safe-area-inset-bottom)); display: flex; gap: 8px; align-items: center; justify-content: space-between; }
  .ar-bot .btn { background: rgba(255,255,255,.92); color: #13202e; border: 0; }
  .ar-bot span { font-size: 13px; text-shadow: 0 1px 4px rgba(0,0,0,.8); }`;
  document.head.appendChild(css);

  // ---- 3D scene: you stand at the origin, eyes 1.5 m up; x = east, z = south (map north = -z) ----
  const scene = new T3.Scene(), cam = new T3.PerspectiveCamera(62, 1, 0.1, 200);
  cam.position.set(0, 1.5, 0);
  scene.add(new T3.HemisphereLight(0xffffff, 0x445566, 1.0));
  const dl = new T3.DirectionalLight(0xffffff, 0.6); dl.position.set(2, 5, 3); scene.add(dl);
  const chevGeo = (() => {   // flat chevron lying on the floor, pointing -z
    const s = new T3.Shape(); s.moveTo(0, 0.45); s.lineTo(0.42, -0.05); s.lineTo(0.42, -0.3); s.lineTo(0, 0.15); s.lineTo(-0.42, -0.3); s.lineTo(-0.42, -0.05); s.closePath();
    return new T3.ShapeGeometry(s).rotateX(-Math.PI / 2);
  })();
  const chevMat = new T3.MeshBasicMaterial({ color: 0x19c37d, transparent: true, opacity: 0.85, side: T3.DoubleSide, depthWrite: false });
  const chevs = new T3.InstancedMesh(chevGeo, chevMat, 40); chevs.count = 0; scene.add(chevs);
  const arrow = new T3.Group();   // big 3D arrow floating ahead
  {
    const m = new T3.MeshStandardMaterial({ color: 0x1fd38a, emissive: 0x0d7a4f, roughness: 0.35 });
    const sh = new T3.Shape();   // arrow outline, tip towards +y
    sh.moveTo(0, 0.75); sh.lineTo(0.5, 0.15); sh.lineTo(0.2, 0.15); sh.lineTo(0.2, -0.6); sh.lineTo(-0.2, -0.6); sh.lineTo(-0.2, 0.15); sh.lineTo(-0.5, 0.15); sh.closePath();
    const g = new T3.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
    g.translate(0, 0, -0.06); g.rotateX(-Math.PI / 2);   // lie flat, tip towards -z (ahead)
    const mesh = new T3.Mesh(g, m); mesh.rotation.x = 0.35;   // tilted up so it reads from eye height
    arrow.add(mesh);
  }
  scene.add(arrow);
  const pin = new T3.Group();     // destination marker
  { const m = new T3.MeshStandardMaterial({ color: 0xe0533d, emissive: 0x6b1e12 });
    const ball = new T3.Mesh(new T3.SphereGeometry(0.45, 20, 14), m); ball.position.y = 2.6;
    const cone = new T3.Mesh(new T3.ConeGeometry(0.3, 1.2, 16), m); cone.rotation.x = Math.PI; cone.position.y = 1.9;
    pin.add(ball, cone); }
  scene.add(pin);

  // ---- phone orientation -> camera ----
  const zee = new T3.Vector3(0, 0, 1), q0 = new T3.Quaternion(), q1 = new T3.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)), eul = new T3.Euler(), qYaw = new T3.Quaternion();
  function onOrient(e) {
    if (e.alpha === null || e.alpha === undefined) return;
    let a = e.alpha;
    if (typeof e.webkitCompassHeading === 'number' && !isNaN(e.webkitCompassHeading)) { a = 360 - e.webkitCompassHeading; S.abs = true; }   // iPhone: true heading
    else if (e.absolute || e.type === 'deviceorientationabsolute') S.abs = true;
    else if (S.abs) return;   // keep the absolute source once we have one
    S.alpha = a; S.beta = e.beta || 0; S.gamma = e.gamma || 0;
  }
  function screenAngle() { try { return (screen.orientation && screen.orientation.angle) || window.orientation || 0; } catch (e) { return 0; } }
  function applyOrientation() {
    if (S.alpha === null) { cam.quaternion.setFromEuler(new T3.Euler(-0.15, 0, 0)); return; }   // no sensors: look ahead, a little down
    const d = Math.PI / 180;
    eul.set(S.beta * d, S.alpha * d, -S.gamma * d, 'YXZ');
    cam.quaternion.setFromEuler(eul); cam.quaternion.multiply(q1); cam.quaternion.multiply(q0.setFromAxisAngle(zee, -screenAngle() * d));
    qYaw.setFromAxisAngle(new T3.Vector3(0, 1, 0), S.yawFix * d); cam.quaternion.premultiply(qYaw);
  }
  // which way the camera looks, as a map bearing (degrees clockwise from north)
  function camBearing() { const v = new T3.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); return (Math.atan2(v.x, -v.z) * 180 / Math.PI + 360) % 360; }

  // ---- route ahead of you ----
  function aheadPoints() {
    const tr = TR(); if (!tr || !tr.route) return null;
    const R = tr.route(); if (!R) return null;
    const st = tr.state, here = tr.positionAt(st.d, st.stage); if (!here) return null;
    const segs = R.segs.filter((s) => s.stage === st.stage);
    const end = segs.length ? segs[segs.length - 1].d0 + segs[segs.length - 1].len : st.d;
    const pts = [];
    for (let d = st.d + 1.6; d <= Math.min(end, st.d + 38); d += 1.6) pts.push(tr.positionAt(d, st.stage));
    const last = R.segs.length ? R.segs[R.segs.length - 1] : null;
    const finalStage = st.stage === R.stops.length;
    return { here, pts, end, dest: finalStage && last ? last.b : null, atStop: !!st.holding };
  }
  const W = (p, here) => new T3.Vector3(p.x - here.x, 0, -(p.y - here.y));
  const dm = new T3.Object3D();

  function frame(t) {
    if (!S.on) return;
    S.raf = requestAnimationFrame(frame);
    const w = ov.clientWidth, h = ov.clientHeight;
    if (S.renderer.domElement.width !== Math.round(w * S.renderer.getPixelRatio())) { S.renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
    applyOrientation();
    const A = aheadPoints();
    chevs.count = 0; arrow.visible = false; pin.visible = false;
    if (A) {
      A.pts.forEach((p, i) => {
        if (i >= 40) return;
        const nx = A.pts[i + 1] || p, pv = A.pts[i - 1] || A.here;
        const v = W(p, A.here), dir = Math.atan2(nx.x - pv.x, nx.y - pv.y);   // bearing of the path here (radians)
        dm.position.set(v.x, 0.02, v.z); dm.rotation.set(0, -dir, 0);
        const sc = 1 + Math.min(1, i / 14) * 0.4; dm.scale.set(sc, 1, sc);
        dm.updateMatrix(); chevs.setMatrixAt(chevs.count++, dm.matrix);
      });
      chevs.instanceMatrix.needsUpdate = true;
      chevMat.opacity = 0.55 + 0.3 * Math.sin(t / 260);
      // floating arrow ~3 m ahead, pointing along the path a few metres on
      const a0 = A.pts[1] || A.pts[0], a1 = A.pts[4] || A.pts[A.pts.length - 1];
      if (a0 && a1) {
        const v = W(a0, A.here); arrow.position.set(v.x, 1.15 + 0.06 * Math.sin(t / 300), v.z);
        arrow.rotation.set(0, -Math.atan2(a1.x - a0.x, a1.y - a0.y), 0); arrow.visible = true;
      }
      if (A.dest && Math.hypot(A.dest.x - A.here.x, A.dest.y - A.here.y) < 60) { const v = W(A.dest, A.here); pin.position.set(v.x, 0, v.z); pin.visible = true; pin.rotation.y = t / 700; }
      // off to the side / behind you: say which way to turn
      const tgt = A.pts[2] || A.pts[A.pts.length - 1];
      const tn = $('arTurn');
      if (tgt && !A.atStop) {
        const want = (Math.atan2(tgt.x - A.here.x, tgt.y - A.here.y) * 180 / Math.PI + 360) % 360;
        const diff = ((want - camBearing() + 540) % 360) - 180;
        if (Math.abs(diff) > 150) { tn.hidden = false; tn.className = 'ar-turn b'; tn.textContent = '↻ Turn around'; }
        else if (Math.abs(diff) > 40) { tn.hidden = false; tn.className = 'ar-turn ' + (diff > 0 ? 'r' : 'l'); tn.textContent = diff > 0 ? '➜' : '⬅'; }
        else tn.hidden = true;
      } else tn.hidden = true;
    }
    // mirror the walking card
    const head = $('wkHead'), text = $('wkText'), count = $('wkCount');
    $('arHead').textContent = head ? head.textContent : '';
    $('arText').textContent = text ? text.textContent : '';
    $('arMeta').textContent = count ? count.textContent : '';
    S.renderer.render(scene, cam);
  }

  async function open() {
    const tr = TR(); if (!tr || !tr.state.on) { alert('Start walking first, then open AR.'); return; }
    ov.hidden = false; S.on = true;
    $('arNote').textContent = 'Hold the phone up in front of you. Arrows not along the corridor? Drag left or right to line them up.';
    if (!S.renderer) { S.renderer = new T3.WebGLRenderer({ canvas: $('arCanvas'), alpha: true, antialias: true }); S.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); S.renderer.setClearColor(0x000000, 0); }
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') await DeviceOrientationEvent.requestPermission();
    } catch (e) { /* ignore */ }
    window.addEventListener('deviceorientationabsolute', onOrient);
    window.addEventListener('deviceorientation', onOrient);
    try {
      S.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      const v = $('arVideo'); v.srcObject = S.stream; await v.play().catch(() => {});
    } catch (e) {
      $('arNote').textContent = window.isSecureContext ? 'Camera not available on this device (or permission denied). Arrows are still shown.' : 'AR needs the https site to use the camera.';
    }
    setTimeout(() => { if (S.on && S.alpha === null) $('arNote').textContent = 'No compass on this device: AR works best on a phone. Drag left/right to turn the view.'; }, 2500);
    S.raf = requestAnimationFrame(frame);
  }
  function close() {
    S.on = false; ov.hidden = true; cancelAnimationFrame(S.raf);
    window.removeEventListener('deviceorientationabsolute', onOrient);
    window.removeEventListener('deviceorientation', onOrient);
    if (S.stream) { S.stream.getTracks().forEach((t) => t.stop()); S.stream = null; }
  }
  // drag to correct the compass
  ov.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; S.dragX = e.clientX; });
  ov.addEventListener('pointermove', (e) => { if (S.dragX === null) return; S.yawFix += (e.clientX - S.dragX) * 0.15; S.dragX = e.clientX; });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((n) => ov.addEventListener(n, () => { S.dragX = null; }));
  $('arExit').onclick = close;
  $('arStep').onclick = () => { const tr = TR(); if (tr) tr.addSteps(1); };
  NAV.ar = { open, close };
  const btn = $('wkAR'); if (btn) btn.onclick = open;
})();
