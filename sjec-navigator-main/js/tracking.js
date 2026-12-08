/*
 * Live tracking by counting footsteps (pedestrian dead reckoning, snapped to the route).
 *
 * How it works
 *  1. The phone's accelerometer gives ~60 readings a second.
 *  2. Every step makes a bump in the total acceleration. We detect each bump = 1 step.
 *  3. Each step moves the red "you" arrow ~0.7 m forward ALONG THE ROUTE, so it
 *     always stays in the corridors and the directions tick off as you walk.
 *  4. At a lift or staircase the arrow waits; steps on the stairs don't count.
 *     Tap "I'm on floor X" (or scan that floor's QR code) to carry on.
 *  5. If the arrow drifts, tap any direction in the list to snap it there.
 *
 * Needs: HTTPS (GitHub Pages is fine). iPhones ask for permission when you tap Start.
 */
(function () {
  const NAV = window.BlockNav;
  if (!NAV) return;
  const $ = (id) => document.getElementById(id);

  // ---------- settings ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };
  let stride = store.get('nav.stride', 0.7);            // metres per step
  const SENS = { low: 1.3, normal: 0.75, high: 0.45 };    // bump size (m/s²) that counts as a step
  let sens = store.get('nav.sens', 'normal');

  // ---------- route geometry ----------
  let route = null;   // { segs, stops, stepDist, stepStage, total }
  function buildRoute(res, steps) {
    if (!res) return null;
    const P = res.path;
    const cum = [0], segs = [], stops = [];
    let d = 0, stage = 0;
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i];
      if (a.floor !== b.floor) {
        const transitionDistance = res.edges && res.edges[i - 1] && res.edges[i - 1].distance;
        if (!Number.isFinite(transitionDistance) || transitionDistance < 0) {
          throw new TypeError(`Missing vertical route distance for ${a.id} -> ${b.id}`);
        }
        // collapse a run of floor changes (a lift ride) into one stop
        if (!stops.length || stops[stops.length - 1].endIdx !== i - 1) {
          stops.push({ d, dEnd: d, startIdx: i - 1, endIdx: i, kind: a.kind, name: a.ref ? a.ref.name : '', stage });
          stage++;
        }
        const stop = stops[stops.length - 1];
        stop.endIdx = i;
        stop.toFloor = b.floor;
        stop.toFi = b.fi;
        d += transitionDistance;
        stop.dEnd = d;
      } else {
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len > 0.01) segs.push({ a, b, d0: d, len, stage });
        d += len;
      }
      cum[i] = d;
    }
    // where each direction applies, and which floor-stage it belongs to
    const stepDist = [], stepStage = [];
    let st = 0;
    steps.forEach((s, i) => {
      const idx = Math.max(0, P.indexOf(s.at));
      stepDist[i] = s.at ? cum[idx] : 0;
      stepStage[i] = st;
      if (s.vertical) st++;
    });
    return { P, segs, stops, stepDist, stepStage, total: d, startFi: P[0].fi };
  }

  // the block a route point belongs to (null = outdoors on the campus paths)
  const blockOfN = (n) => (n.zone && n.zone !== 'walkway' ? n.zone : (n.kind !== 'corridor' && n.ref && n.ref.block) || null);
  function positionAt(d, stage) {
    const segs = route.segs.filter((s) => s.stage === stage);
    if (!segs.length) {
      // standing at a lift/stairs with no walking on this floor
      const stop = route.stops[stage - 1] || route.stops[stage];
      const n = stop ? route.P[stage === 0 ? stop.startIdx : stop.endIdx] : route.P[0];
      return { fi: n.fi, x: n.x, y: n.y, floor: n.floor, zone: blockOfN(n) };
    }
    let s = segs[0];
    for (const sg of segs) { if (d >= sg.d0 - 1e-6) s = sg; }
    const t = Math.max(0, Math.min(1, (d - s.d0) / s.len));
    return { fi: s.a.fi, floor: s.a.floor, x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t, zone: t < 0.5 ? blockOfN(s.a) || blockOfN(s.b) : blockOfN(s.b) || blockOfN(s.a) };
  }

  // ---------- tracking state ----------
  const T = { on: false, d: 0, stage: 0, steps: 0, holding: null, arrived: false, gotSensor: false, gps: false, wake: null };

  function reset() {
    const r = NAV.getRoute();
    route = buildRoute(r.res, r.steps);
    T.d = 0; T.stage = 0; T.steps = 0; T.holding = null; T.arrived = false; T.gps = false;
    $('walkBtn').hidden = false;
    $('walkBtn').disabled = !r.to;
    $('walkBtn').textContent = T.on ? 'END NAVIGATION' : 'START NAVIGATION';
    if (T.on && !route) stop();
    if (!T.on) NAV.showYou(null);
    if (T.on) update(true);
  }

  // ---------- which way is the person walking? ----------
  // Footsteps alone can't tell forward from backward, so we use the phone's heading.
  // We don't need true north: on the first forward steps we learn how the phone's heading
  // lines up with the map, then compare. Turned round (heading ~180° off) = walking back.
  // The heading comes from the gyroscope where possible (not thrown off by steel indoors).
  // The ▲ Forward / ▼ Back button overrides it and re-teaches the compass in one tap.
  const C = { heading: null, src: null, offset: null, samples: [], dir: 1, backVotes: 0, fwdVotes: 0, manualUntil: 0 };
  const wrap = (a) => ((a % 360) + 540) % 360 - 180;            // -180..180
  const circMean = (arr) => { let x = 0, y = 0; arr.forEach((a) => { x += Math.cos(a * Math.PI / 180); y += Math.sin(a * Math.PI / 180); }); return Math.atan2(y, x) * 180 / Math.PI; };
  // heading of the phone's top edge / back, valid whether the phone is held flat or upright
  function headingFrom(alpha, beta, gamma) {
    const d = Math.PI / 180, a = alpha * d, b = (beta || 0) * d, g = (gamma || 0) * d;
    const cA = Math.cos(a), sA = Math.sin(a), cB = Math.cos(b), sB = Math.sin(b), cG = Math.cos(g), sG = Math.sin(g);
    if (Math.abs(beta) > 45) {
      // upright: use the direction the back of the phone faces
      const vx = -cA * sG - sA * sB * cG, vy = -sA * sG + cA * sB * cG;
      return (Math.atan2(vx, vy) / d + 360) % 360;
    }
    return (360 - alpha + 360) % 360;
  }
  function takeHeading(h, src) {
    if (h === null || isNaN(h)) return;
    if (C.src && C.src !== src) {
      if (C.src === 'rel' && src !== 'rel') return;             // keep the gyro source once we have it
      if (src === 'rel') { /* switch to gyro */ } else return;
      C.heading = null; C.offset = null; C.samples = [];
    }
    C.src = src;
    C.heading = C.heading === null ? h : (C.heading + wrap(h - C.heading) * 0.3 + 360) % 360;
  }
  function onOrient(e) {
    if (typeof e.webkitCompassHeading === 'number' && !isNaN(e.webkitCompassHeading)) return takeHeading(e.webkitCompassHeading, 'ios');
    if (typeof e.alpha !== 'number' || e.alpha === null) return;
    // the relative (gyro) stream is steadier indoors; the absolute one is a fallback
    takeHeading(headingFrom(e.alpha, e.beta, e.gamma), e.absolute || e.type === 'deviceorientationabsolute' ? 'abs' : 'rel');
  }
  const bearingOf = (sg) => Math.atan2(sg.b.x - sg.a.x, sg.b.y - sg.a.y) * 180 / Math.PI;
  function segsAround() {
    const segs = route.segs.filter((sg) => sg.stage === T.stage);
    if (!segs.length) return null;
    let k = 0;
    segs.forEach((x, i) => { if (T.d >= x.d0 - 1e-6) k = i; });
    return { prev: segs[k - 1], cur: segs[k], next: segs[k + 1] };
  }
  function setDir(d) {
    C.dir = d;
    ['wkDir', 'wcDir'].forEach((id) => { const el = $(id); if (!el) return; el.textContent = d === 1 ? '▲ Forward' : '▼ Back'; el.classList.toggle('back', d === -1); });
  }
  function stepDirection() {
    if (performance.now() < C.manualUntil) return C.dir;          // you just chose it yourself
    const S = segsAround();
    if (C.heading === null || !S || S.cur.len < 0.5) return C.dir;
    const seg = bearingOf(S.cur) + (C.dir === -1 ? 180 : 0);      // the way you face if walking C.dir
    if (C.offset === null) {                                      // learning: assume you start facing forward
      C.samples.push(wrap(C.heading - seg));
      if (C.samples.length >= 3) C.offset = circMean(C.samples);
      return C.dir;
    }
    const rel = wrap(C.heading - C.offset - seg);                 // 0 = still facing the same way
    const nearCorner = (S.next && S.cur.d0 + S.cur.len - T.d < 4) || (S.prev && T.d - S.cur.d0 < 4);
    if (Math.abs(rel) > 135) {
      C.fwdVotes = 0;
      if (++C.backVotes < 2) return 0;                          // looks turned round: wait one step to be sure
      C.backVotes = 0; setDir(-C.dir); try { navigator.vibrate && navigator.vibrate(60); } catch (e) { /* ignore */ }
    } else {
      C.backVotes = 0;
      if (Math.abs(rel) < 50 && !nearCorner) C.offset += wrap(rel) * 0.15;   // follow slow compass drift
    }
    return C.dir;
  }
  function toggleDir() {
    setDir(-C.dir);
    C.backVotes = 0;
    C.manualUntil = performance.now() + 1500;
    // re-teach: from now on, the way the phone points = the chosen direction
    const S = route && segsAround();
    if (C.heading !== null && S) C.offset = wrap(C.heading - bearingOf(S.cur) - (C.dir === -1 ? 180 : 0));
    if (T.arrived && C.dir === -1) T.arrived = false;
    render();
  }

  function stageStart() { return T.stage === 0 ? 0 : route.stops[T.stage - 1].dEnd; }

  function addSteps(n) {
    if (!T.on || !route) return;
    if (T.holding || T.arrived) { render(); return; }
    T.steps += n;
    try { const c = $('wkCount'); c.classList.remove('tick'); void c.offsetWidth; c.classList.add('tick'); } catch (e) { /* ignore */ }
    const dir = stepDirection();
    if (dir === -1) {
      T.arrived = false; T.holding = null;
      T.d = Math.max(stageStart(), T.d - n * stride);
      update(false, true); return;
    }
    if (dir === 0 || T.arrived || T.holding) { render(); return; }
    T.d = T.d + n * stride;
    update(false);
  }

  function update(force, back) {
    const stop = route.stops[T.stage];
    if (!back && stop && T.d >= stop.d) { T.d = stop.d; T.holding = stop; }
    if (!back && !stop && T.d >= route.total - 0.8) {
      T.d = route.total;
      if (!T.arrived) { T.arrived = true; try { navigator.vibrate && navigator.vibrate([120, 80, 120]); } catch (e) { /* ignore */ } }
    }
    const pos = positionAt(T.d, T.stage);
    const around = segsAround();
    NAV.showYou(pos, {
      active: T.on,
      walking: T.on && !T.arrived && !T.holding,
      distance: T.d,
      stage: T.stage,
      direction: C.dir,
      segmentIndex: around ? route.P.indexOf(around.cur.a) : null,
    });
    NAV.focusFloor(pos.floor, force);
    render();
  }

  function passStop() {
    if (!T.holding) return;
    T.d = T.holding.dEnd;
    T.stage++; T.holding = null;
    try { navigator.vibrate && navigator.vibrate(60); } catch (e) { /* ignore */ }
    update(true);
  }

  // ---------- UI ----------
  function currentStepIndex() {
    let cur = 0;
    route.stepDist.forEach((sd, i) => { if (route.stepStage[i] <= T.stage && sd <= T.d + 0.3) cur = i; });
    return cur;
  }

  function render() {
    if (!T.on || !route) return;
    const steps = NAV.getRoute().steps;
    const cur = currentStepIndex();
    NAV.highlightStep(cur);
    let head = '', main = '';
    if (T.arrived) {
      head = 'Arrived'; main = steps[steps.length - 1].text;
    } else if (T.holding) {
      head = T.holding.kind === 'lift' ? 'In the lift' : 'On the stairs';
      main = `${steps[cur].text} Tap the button when you get there.`;
    } else {
      let next = cur + 1;
      while (next < steps.length && route.stepStage[next] > T.stage) next = steps.length; // beyond a lift/stairs
      if (next < steps.length) {
        const left = Math.max(0, route.stepDist[next] - T.d);
        head = left < 2 ? 'Now' : `In ${Math.round(left)} m`;
        main = steps[next].text;
      } else {
        head = `In ${Math.max(1, Math.round(route.total - T.d))} m`; main = steps[cur].text;
      }
    }
    $('wkHead').textContent = head;
    $('wkText').textContent = main;
    const remaining = Math.max(0, Math.round(route.total - T.d));
    $('wkCount').textContent = `${remaining} m remaining · ${T.steps} steps`;
    if (T.gotSensor && !T.gps) $('wkSensor').textContent = `Counting your steps · motion sensor on${det.hz ? ` (${det.hz}/s)` : ''}`;
    const fb = $('wkFloor');
    fb.hidden = !T.holding;
    if (T.holding) fb.textContent = `I'm on ${(NAV.data.floorSpoken && NAV.data.floorSpoken[T.holding.toFloor]) || (T.holding.toFloor === 'G' ? 'the ground floor' : 'floor ' + T.holding.toFloor)}`;
    $('wkStride').textContent = `${stride.toFixed(2)} m`;
    // phone: small card on the map, so the directions panel can stay closed
    $('wcHead').textContent = head;
    $('wcText').textContent = main.replace(' Tap the button when you get there.', '');
    const destination = NAV.getRoute().to;
    const building = destination && destination.block && NAV.data.blocks
      ? NAV.data.blocks.find((block) => block.id === destination.block)
      : null;
    const destinationFloor = destination && NAV.floorLabel
      ? NAV.floorLabel(destination.floor, destination.block)
      : '';
    $('wcDestination').textContent = destination
      ? `To ${destination.name}${building ? ` · ${building.short || building.name}` : ''}${destinationFloor ? ` · ${destinationFloor}` : ''}`
      : '';
    $('wcRemaining').textContent = `${remaining} m left`;
    $('wcFloor').hidden = !T.holding;
    if (T.holding) $('wcFloor').textContent = fb.textContent;
    $('walk').classList.toggle('done', T.arrived);
    $('walkBtn').textContent = T.arrived ? 'ARRIVED' : 'END NAVIGATION';
    $('walkBtn').disabled = T.arrived;
  }

  // ---------- step detection ----------
  // Each step makes the phone bounce: the acceleration rises above its average at the
  // heel strike and dips below it in between. We count a step at every rise above the
  // threshold and re-arm only after the signal has dipped back below the average, so a
  // steady walk gives one count per step (the old version waited for the signal to go
  // almost flat, which never happens while you keep walking, so it stopped after 1 step).
  const det = { base: null, lp: 0, armed: true, last: 0, lastT: 0, n: 0, t0: 0, hz: 0, peak: 0, src: '' };
  function onMotion(e) {
    const a = e.accelerationIncludingGravity, lin = e.acceleration;
    let mag, src;
    if (a && a.x !== null && a.x !== undefined) { mag = Math.hypot(a.x, a.y || 0, a.z || 0); src = 'g'; }
    else if (lin && lin.x !== null && lin.x !== undefined) {
      // no gravity reading: follow the axis that moves the most (roughly the up-down one)
      const v = [lin.x || 0, lin.y || 0, lin.z || 0];
      det.var = det.var || [0, 0, 0];
      for (let i = 0; i < 3; i++) det.var[i] += (v[i] * v[i] - det.var[i]) * 0.02;
      const k = det.var.indexOf(Math.max(...det.var));
      mag = 9.81 + v[k]; src = 'l' + k;
    }
    else return;
    if (!isFinite(mag) || (mag === 0 && src === 'g')) return;
    const now = performance.now();
    const dt = Math.min(0.25, Math.max(0.004, det.lastT ? (now - det.lastT) / 1000 : 0.016)); det.lastT = now;
    if (det.base === null || det.src !== src) { det.base = mag; det.lp = 0; det.src = src; }
    det.base += (mag - det.base) * (1 - Math.exp(-dt / 1.0));   // slow average (gravity / posture)
    const bounce = mag - det.base;                               // signed: + at heel strike, - in between
    det.lp += (bounce - det.lp) * (1 - Math.exp(-dt / 0.05));   // remove jitter
    // sensor rate, shown so you can see the sensor is alive
    det.n++; if (!det.t0) det.t0 = now;
    if (now - det.t0 > 1000) { det.hz = Math.round(det.n * 1000 / (now - det.t0)); det.n = 0; det.t0 = now; render(); }
    if (!T.gotSensor) { T.gotSensor = true; $('wkSim').hidden = true; render(); }
    if (Math.abs(det.lp) > 15) return;                           // a shake or a drop, not a step
    const thr = SENS[sens];
    if (det.armed) {
      if (det.lp > thr && now - det.last > 260) { det.armed = false; det.last = now; det.peak = det.lp; addSteps(1); }
    } else if (det.lp < thr * 0.15 || now - det.last > 1500) {
      det.armed = true;                                          // dipped back down: ready for the next step
    }
  }

  // ---------- GPS assist (outdoors / ground floor): a good fix moves the arrow along the route ----------
  let gpsWatch = null;
  let gpsUnavailable = false;
  function onGps(pos) {
    if (!T.on || !route || !NAV.geoToLocal) return;
    const acc = pos.coords.accuracy;
    const L = NAV.geoToLocal(pos.coords.latitude, pos.coords.longitude);
    if (!L) return;
    if (acc > 30) { if (!T.gotSensor) $('wkSensor').textContent = `GPS weak (±${Math.round(acc)} m) — counting steps`; return; }
    // project onto the walking segments of the current stage that are on the ground floor
    let best = null;
    route.segs.filter((sg) => sg.stage === T.stage && sg.a.floor === 'G').forEach((sg) => {
      const dx = sg.b.x - sg.a.x, dy = sg.b.y - sg.a.y, t = Math.max(0, Math.min(1, ((L.x - sg.a.x) * dx + (L.y - sg.a.y) * dy) / (sg.len * sg.len)));
      const px = sg.a.x + dx * t, py = sg.a.y + dy * t, off = Math.hypot(L.x - px, L.y - py);
      if (!best || off < best.off) best = { off, d: sg.d0 + t * sg.len };
    });
    if (!best) return;
    if (best.off > acc + 12) {
      const maxSnap = Math.min(20, Math.max(8, acc + 4));
      const rerouted = NAV.setPosition({ floor: 'G', x: L.x, y: L.y, maxDistance: maxSnap });
      if (rerouted) {
        T.gps = true;
        $('wkSensor').textContent = `Off route; recalculating from the nearest mapped path (±${Math.round(acc)} m)`;
      }
      return;
    }
    T.gps = true;
    T.d = Math.max(stageStart(), best.d); T.holding = null;
    $('wkSensor').textContent = `GPS ±${Math.round(acc)} m${T.gotSensor ? ' + steps' : ''}`;
    update(false);
  }

  async function start() {
    if (T.on) return;
    const selected = NAV.getRoute();
    if (!selected.to) return;
    if (!selected.from) {
      NAV.showNavigationError('Choose a starting point before starting navigation.');
      return;
    }
    if (selected.from.id === selected.to.id) {
      NAV.showNavigationError(`You are already at ${selected.to.name}. Choose a different destination.`);
      return;
    }
    if (!selected.res || !route) {
      NAV.showNavigationError(`No connected mapped walking route is available from ${selected.from.name} to ${selected.to.name}. Choose another starting point or enable stairs or lifts.`);
      return;
    }
    $('walkBtn').disabled = true;
    let motionDenied = false;
    gpsUnavailable = false;
    // iPhone: permission must be asked inside the tap
    try {
      if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
        const r = await DeviceMotionEvent.requestPermission();
        motionDenied = r !== 'granted';
      }
    } catch (e) { /* older browsers */ }
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') await DeviceOrientationEvent.requestPermission();
    } catch (e) { /* older browsers */ }
    window.addEventListener('devicemotion', onMotion);
    window.addEventListener('deviceorientationabsolute', onOrient);
    window.addEventListener('deviceorientation', onOrient);
    C.offset = null; C.samples = []; C.heading = null; C.src = null; C.backVotes = 0; C.manualUntil = 0; setDir(1);
    try { T.wake = await navigator.wakeLock.request('screen'); } catch (e) { T.wake = null; }
    T.on = true;
    document.getElementById('panel').classList.add('walking');
    $('walk').hidden = false; $('walkBtn').hidden = false; $('walkBtn').disabled = false; $('walkBtn').textContent = 'END NAVIGATION'; $('walkChip').hidden = false;
    if (NAV.closeDrawer) NAV.closeDrawer();
    $('wkSensor').textContent = motionDenied
      ? 'Motion access denied; GPS can still update your position. Allow motion access to use step tracking.'
      : 'Waiting for motion sensor…';
    T.gotSensor = false; det.base = null; det.armed = true; det.n = 0; det.t0 = 0; det.hz = 0;
    $('wkSim').hidden = true;
    setTimeout(() => {
      if (T.on && !T.gotSensor) {
        if (!T.gps && !gpsUnavailable) $('wkSensor').textContent = 'No motion sensor found. Use "+1 step" to test.';
        $('wkSim').hidden = false;
      }
    }, 2500);
    NAV.setFollow(true);
    reset();
    update(true);
    if (navigator.geolocation && NAV.geoToLocal && NAV.data.geo) {
      try {
        gpsWatch = navigator.geolocation.watchPosition(onGps, (error) => {
          gpsUnavailable = true;
          $('wkSensor').textContent = error.code === 1
            ? 'Location permission denied; using step tracking from the selected start. Scan a door QR code to set your floor.'
            : 'GPS unavailable; using step tracking from the selected start. Scan a door QR code to set your floor.';
        }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 });
      } catch (error) {
        gpsWatch = null;
        gpsUnavailable = true;
        $('wkSensor').textContent = `GPS could not start${error.message ? `: ${error.message}` : ''}; using step tracking from the selected start.`;
      }
    } else {
      gpsUnavailable = true;
      $('wkSensor').textContent = 'GPS unavailable; using step tracking from the selected start. Scan a door QR code to set your floor.';
    }
  }

  function stop() {
    const idlePosition = route ? positionAt(T.d, T.stage) : null;
    T.on = false;
    if (gpsWatch !== null) { try { navigator.geolocation.clearWatch(gpsWatch); } catch (e) { /* ignore */ } gpsWatch = null; }
    window.removeEventListener('devicemotion', onMotion);
    window.removeEventListener('deviceorientationabsolute', onOrient);
    window.removeEventListener('deviceorientation', onOrient);
    try { T.wake && T.wake.release(); } catch (e) { /* ignore */ }
    document.getElementById('panel').classList.remove('walking');
    $('walk').hidden = true; $('walkBtn').hidden = false; $('walkBtn').disabled = !NAV.getRoute().to; $('walkBtn').textContent = 'START NAVIGATION'; $('walkChip').hidden = true;
    NAV.setFollow(false);
    NAV.showYou(idlePosition, idlePosition ? {
      active: false,
      walking: false,
      distance: T.d,
      stage: T.stage,
      direction: C.dir,
    } : null);
  }

  function endNavigation() {
    if (T.on) stop();
    $('homeBtn').click();
  }
  $('walkBtn').onclick = () => { if (T.on) endNavigation(); else start(); };
  $('wkStop').textContent = 'END NAVIGATION';
  $('wkStop').onclick = endNavigation;
  $('wkFloor').onclick = passStop;
  $('wcFloor').onclick = passStop;
  $('wcStop').onclick = endNavigation;
  $('wkSim').onclick = () => addSteps(1);
  $('wkDir').onclick = toggleDir;
  $('wcDir').onclick = toggleDir;
  $('wkMinus').onclick = () => { stride = Math.max(0.4, +(stride - 0.05).toFixed(2)); store.set('nav.stride', stride); render(); };
  $('wkPlus').onclick = () => { stride = Math.min(1.1, +(stride + 0.05).toFixed(2)); store.set('nav.stride', stride); render(); };
  const sensSel = $('wkSens');
  sensSel.value = sens;
  sensSel.onchange = () => { sens = sensSel.value; store.set('nav.sens', sens); };

  // tap a direction while walking = "I'm here now" (fixes drift)
  $('steps').addEventListener('click', (e) => {
    if (!T.on || !route) return;
    const li = e.target.closest('li'); if (!li) return;
    const i = [...li.parentNode.children].indexOf(li);
    T.stage = route.stepStage[i]; T.d = route.stepDist[i]; T.holding = null; T.arrived = false;
    setTimeout(() => update(true), 0);
  });

  // laptop testing: Space or ↑ = one step
  window.addEventListener('keydown', (e) => {
    if (!T.on || /input|select|textarea/i.test(document.activeElement.tagName)) return;
    if (e.key === ' ' || e.key === 'ArrowUp') { e.preventDefault(); addSteps(1); }
  });

  NAV.onRoute(reset);
  reset();
  window.BlockNav.tracking = { start, stop, addSteps, toggleDir, state: T, det, C, _seg: () => route && segsAround(), _bearing: bearingOf, route: () => route, positionAt: (d, s) => route && positionAt(d, s) };
})();
