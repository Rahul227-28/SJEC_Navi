/*
 * Voice search in 5 languages for the SJEC campus navigator (English, ಕನ್ನಡ, हिन्दी, മലയാളം, తెలుగు).
 * Same engine as HospiNavi's: say a place ("where is the library?", "ಕ್ಯಾಂಟೀನ್ ಎಲ್ಲಿದೆ") or a room number
 * ("room 3702") and the route appears, with a spoken answer. While walking, directions can be read out.
 *
 * Works with NO server: the browser's speech recognition (Chrome / Edge / Android / iPhone Safari)
 * turns speech into text, and the matcher below finds the department in any of the 5 languages.
 *
 * Optional: point it at the SraVaani voice server (voice-server/ folder) for better Indic
 * recognition:   index.html?api=https://your-server     (remembered on this device)
 *
 * Campus words live in data/sjec_voice.js (names + keywords per language, and which places they mean).
 */
(function () {
  'use strict';
  const NAV = window.BlockNav, B = NAV && NAV.data;
  const box = document.getElementById('voice');
  const SV = window.SJEC_VOICE || {};
  if (B && !B.departments && SV.departments) B.departments = SV.departments;
  if (B && !B.messages && SV.messages) B.messages = SV.messages;
  if (!B || !B.departments || !box) return;

  // which places on the map belong to each entry (by id, type or name)
  NAV.places.forEach((p) => {
    Object.entries(B.departments).forEach(([id, d]) => {
      const m = d.match; if (!m) return;
      const hit = (m.ids && m.ids.indexOf(p.id) >= 0) || (m.type && p.type === m.type && (m.type !== 'lift' && m.type !== 'stairs' || p.id.includes('@')))
        || (m.name && m.name.test(p.name || ''));
      if (hit) { p.dept = (p.dept || []).slice(); if (p.dept.indexOf(id) < 0) p.dept.push(id); }
    });
  });

  // ------------------------------------------------------------------ config
  const LANGS = [
    { code: 'en', label: 'EN', speech: 'en-IN' },
    { code: 'kn', label: 'ಕನ್ನಡ', speech: 'kn-IN' },
    { code: 'hi', label: 'हिन्दी', speech: 'hi-IN' },
    { code: 'ml', label: 'മലയാളം', speech: 'ml-IN' },
    { code: 'te', label: 'తెలుగు', speech: 'te-IN' },
  ];
  let API = '';
  try {
    const q = new URLSearchParams(location.search).get('api');
    if (q !== null) localStorage.setItem('hospinaviVoiceApi', q);
    API = (q !== null ? q : localStorage.getItem('hospinaviVoiceApi')) || window.HOSPINAVI_VOICE_API || '';
  } catch (e) { API = window.HOSPINAVI_VOICE_API || ''; }
  API = API.replace(/\/+$/, '');

  const UI = {
    en: { ask: 'Ask by voice', listening: 'Listening… speak now', thinking: 'Finding it…', said: 'You said', nosupport: 'Voice is not supported in this browser. Type in "Where to?" instead (any language works).', denied: 'Microphone blocked. Allow it in the browser, or type in "Where to?".', hint: 'e.g. "Where is the library?" or "Room 3702"', type: 'Or type in any language…', mean: 'Did you mean', reply: '{name} is {floor}. Follow the green line on the map.' },
    kn: { ask: 'ಧ್ವನಿಯಲ್ಲಿ ಕೇಳಿ', listening: 'ಕೇಳುತ್ತಿದೆ… ಮಾತನಾಡಿ', thinking: 'ಹುಡುಕುತ್ತಿದೆ…', said: 'ನೀವು ಹೇಳಿದ್ದು', nosupport: 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ಲಭ್ಯವಿಲ್ಲ. ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.', denied: 'ಮೈಕ್ ಅನುಮತಿ ಇಲ್ಲ. ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಅನುಮತಿಸಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.', hint: 'ಉದಾ: "ಲೈಬ್ರರಿ ಎಲ್ಲಿದೆ?" ಅಥವಾ "ರೂಮ್ 3702"', type: 'ಅಥವಾ ಇಲ್ಲಿ ಟೈಪ್ ಮಾಡಿ…', mean: 'ನೀವು ಇದನ್ನು ಹೇಳಿದಿರಾ', reply: '{name} {floor}ಯಲ್ಲಿದೆ. ನಕ್ಷೆಯಲ್ಲಿನ ಹಸಿರು ಗೆರೆಯನ್ನು ಅನುಸರಿಸಿ.' },
    hi: { ask: 'बोलकर पूछें', listening: 'सुन रहा है… बोलिए', thinking: 'ढूंढ रहा है…', said: 'आपने कहा', nosupport: 'इस ब्राउज़र में आवाज़ उपलब्ध नहीं है। नीचे लिखें।', denied: 'माइक की अनुमति नहीं है। ब्राउज़र में अनुमति दें या लिखें।', hint: 'जैसे: "लाइब्रेरी कहाँ है?" या "रूम 3702"', type: 'या यहाँ लिखें…', mean: 'क्या आपका मतलब था', reply: '{name} {floor} पर है। नक्शे पर हरी लाइन का पालन करें।' },
    ml: { ask: 'ശബ്ദത്തിൽ ചോദിക്കുക', listening: 'കേൾക്കുന്നു… സംസാരിക്കുക', thinking: 'കണ്ടെത്തുന്നു…', said: 'നിങ്ങൾ പറഞ്ഞത്', nosupport: 'ഈ ബ്രൗസറിൽ ശബ്ദം ലഭ്യമല്ല. താഴെ ടൈപ്പ് ചെയ്യുക.', denied: 'മൈക്ക് അനുമതിയില്ല. ബ്രൗസറിൽ അനുവദിക്കുക അല്ലെങ്കിൽ ടൈപ്പ് ചെയ്യുക.', hint: 'ഉദാ: "ലൈബ്രറി എവിടെയാണ്?" അല്ലെങ്കിൽ "റൂം 3702"', type: 'അല്ലെങ്കിൽ ഇവിടെ ടൈപ്പ് ചെയ്യുക…', mean: 'ഇതാണോ ഉദ്ദേശിച്ചത്', reply: '{name} {floor}യിലാണ്. മാപ്പിലെ പച്ച വര പിന്തുടരുക.' },
    te: { ask: 'వాయిస్‌తో అడగండి', listening: 'వింటున్నాను… మాట్లాడండి', thinking: 'వెతుకుతున్నాను…', said: 'మీరు చెప్పింది', nosupport: 'ఈ బ్రౌజర్‌లో వాయిస్ శోధన అందుబాటులో లేదు. బదులుగా టైప్ చేయండి.', denied: 'మైక్రోఫోన్ అనుమతి లేదు. బ్రౌజర్‌లో అనుమతించండి లేదా టైప్ చేయండి.', hint: 'ఉదా: "గ్రంథాలయం ఎక్కడ?" లేదా "గది 3702"', type: 'లేదా ఇక్కడ ఏ భాషలోనైనా టైప్ చేయండి…', mean: 'మీరు ఉద్దేశించింది', reply: '{name} {floor}లో ఉంది. మ్యాప్‌లోని ఆకుపచ్చ మార్గాన్ని అనుసరించండి.', voiceUnavailable: 'ఈ పరికరంలో తెలుగు వాయిస్ అందుబాటులో లేదు. సమాధానాన్ని తెరపై చదవండి.' },
  };

  const ROUTE_STATUS = {
    en: { chooseStart: 'Choose a starting point to get directions to {name}.', noRoute: 'No mapped pedestrian route is available to {name}. Choose another starting point or report the missing path.', alreadyAt: 'You are already at {name}.' },
    kn: { chooseStart: '{name}ಗೆ ದಾರಿ ಪಡೆಯಲು ಆರಂಭದ ಸ್ಥಳವನ್ನು ಆಯ್ಕೆಮಾಡಿ.', noRoute: '{name}ಗೆ ನಕ್ಷೆಯಲ್ಲಿ ಪಾದಚಾರಿ ಮಾರ್ಗ ಲಭ್ಯವಿಲ್ಲ. ಬೇರೆ ಆರಂಭದ ಸ್ಥಳವನ್ನು ಆಯ್ಕೆಮಾಡಿ.', alreadyAt: 'ನೀವು ಈಗಾಗಲೇ {name}ನಲ್ಲಿ ಇದ್ದೀರಿ.' },
    hi: { chooseStart: '{name} तक दिशा पाने के लिए शुरुआती स्थान चुनें।', noRoute: '{name} तक कोई पैदल मार्ग नक्शे में उपलब्ध नहीं है। कोई अन्य शुरुआती स्थान चुनें।', alreadyAt: 'आप पहले से {name} पर हैं।' },
    ml: { chooseStart: '{name}-ലേക്ക് വഴികാട്ടാൻ ആരംഭസ്ഥലം തിരഞ്ഞെടുക്കുക.', noRoute: '{name}-ലേക്ക് മാപ്പിൽ നടപ്പാത ലഭ്യമല്ല. മറ്റൊരു ആരംഭസ്ഥലം തിരഞ്ഞെടുക്കുക.', alreadyAt: 'നിങ്ങൾ ഇതിനകം {name}-ലാണ്.' },
    te: { chooseStart: '{name}కు దారి చూపడానికి ప్రారంభ స్థానాన్ని ఎంచుకోండి.', noRoute: '{name}కు మ్యాప్‌లో నడక మార్గం లేదు. వేరే ప్రారంభ స్థానాన్ని ఎంచుకోండి.', alreadyAt: 'మీరు ఇప్పటికే {name} వద్ద ఉన్నారు.' },
  };
  const ROUTE_COLOR = {
    en: ['green line', 'blue route'],
    kn: ['ಹಸಿರು ಗೆರೆಯನ್ನು', 'ನೀಲಿ ಮಾರ್ಗವನ್ನು'],
    hi: ['हरी लाइन', 'नीली रेखा'],
    ml: ['പച്ച വര', 'നീല വര'],
    te: ['ఆకుపచ్చ మార్గాన్ని', 'నీలి మార్గాన్ని'],
  };
  const routeColorText = (text) => {
    const [oldColor, newColor] = ROUTE_COLOR[lang];
    return String(text).replaceAll(oldColor, newColor);
  };

  // campus replies name the block too
  const BLOCK_REPLY = {
    en: '{name} is in the {block}, {floor}. Follow the blue route on the map.',
    hi: '{name} {block} में, {floor} पर है। नक्शे पर हरी लाइन का पालन करें।',
    kn: '{name} {block}ದ {floor}ಯಲ್ಲಿದೆ. ನಕ್ಷೆಯಲ್ಲಿನ ಹಸಿರು ಗೆರೆಯನ್ನು ಅನುಸರಿಸಿ.',
    ml: '{name}: {block}, {floor}യിൽ. മാപ്പിലെ പച്ച വര പിന്തുടരുക.',
    te: '{name}, {block}లో {floor}లో ఉంది. మ్యాప్‌లోని ఆకుపచ్చ మార్గాన్ని అనుసరించండి.',
  };

  // outdoor places and buildings without floors
  const OUT_REPLY = {
    en: '{name}: follow the blue route on the map.',
    hi: '{name}: नक्शे पर हरी लाइन का पालन करें।',
    kn: '{name}: ನಕ್ಷೆಯಲ್ಲಿನ ಹಸಿರು ಗೆರೆಯನ್ನು ಅನುಸರಿಸಿ.',
    ml: '{name}: മാപ്പിലെ പച്ച വര പിന്തുടരുക.',
    te: '{name}: మ్యాప్‌లోని ఆకుపచ్చ మార్గాన్ని అనుసరించండి.',
  };
  const NUMBERED = { 'Ground Floor': 0, 'First Floor': 1, 'Second Floor': 2, 'Third Floor': 3, 'Fourth Floor': 4, 'Fifth Floor': 5 };
  function floorPhrase(room, lang) {
    const fl = (B.messages && B.messages.floor && (B.messages.floor[lang] || B.messages.floor.en)) || {};
    const blk = room.block && B.blocks ? B.blocks.find((b) => b.id === room.block) : null;
    const label = blk && blk.floorNames && blk.floorNames[room.floor];
    let lv;
    if (label) { if (!(label in NUMBERED)) return lang === 'en' ? 'on the ' + label.toLowerCase() : label; lv = NUMBERED[label]; }
    else lv = room.floor === 'G' ? 0 : parseInt(room.floor, 10);
    return fl[String(lv)] || (fl.n || 'floor {n}').replace('{n}', lv);
  }
  const isNo = (s) => /^\d[0-9UM]\d{2}$/.test(s || '');
  const roomName = (p) => isNo(p.name) ? `Room ${p.name}` : p.no && isNo(p.no) ? `${p.name} (${p.no})` : p.name.replace(/ entrance$/, '');

  // spoken numbers -> digits ("three seven zero two", "thirty seven oh two" -> 3702)
  const UNITS = { zero: 0, oh: 0, o: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
  const TENS = { ten: 10, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  function digitsOf(text) {
    const t = String(text).toLowerCase().replace(/[-,.]/g, ' ').split(/\s+/).filter(Boolean), out = [];
    for (let i = 0; i < t.length; i++) {
      if (t[i] in TENS) { const u = UNITS[t[i + 1]]; if (u && u > 0) { out.push(String(TENS[t[i]] + u)); i++; } else out.push(String(TENS[t[i]])); }
      else if (t[i] in UNITS && (t[i] !== 'o' || out.length && /\d$/.test(out[out.length - 1]))) out.push(String(UNITS[t[i]]));
      else out.push(' ' + t[i] + ' ');
    }
    return out.join('').replace(/(\d)\s+(?=\d)/g, '$1');
  }
  // a room number ("3702", "1U02") or a room's own name ("physics lab", "seminar hall west")
  function findRoom(text) {
    const t = digitsOf(text).toUpperCase();
    const m = t.match(/\b(\d[0-9UM]\d{2})\b/) || t.replace(/\s+/g, '').match(/(\d[0-9UM]\d{2})/);
    if (m) { const p = NAV.places.find((x) => x.name === m[1] || x.no === m[1]); if (p) return p; }
    const STOP = new Set(['where', 'is', 'the', 'a', 'an', 'to', 'of', 'in', 'room', 'take', 'me', 'go', 'how', 'do', 'i', 'get', 'please', 'find', 'show', 'way', 'block']);
    const toks = norm(text).split(' ').filter((w) => w.length > 1 && !STOP.has(w));
    if (!toks.length) return null;
    let best = null;
    NAV.places.forEach((p) => {
      if (p.id.includes('~')) return;
      const hay = norm(`${p.name} ${p.alt || ''} ${p.no || ''}`);
      const hit = toks.filter((w) => hay.split(' ').some((h) => h === w || (w.length >= 4 && h.startsWith(w)))).length;
      if (!hit) return;
      const sc = hit / toks.length - hay.length * 0.0005;
      if (!best || sc > best.sc) best = { sc, p, hit };
    });
    if (best && best.hit / toks.length >= 0.6) { best.p._hits = best.hit; return best.p; }
    return null;
  }

  // ------------------------------------------------------------------ matcher (same rules as voice-server/matcher.py)
  const MIN_SCORE = 82, SHORT = 4;
  const SPLIT = /[\s,.;:!?"'()\[\]{}।॥/\\|_-]+/;
  const norm = (s) => String(s || '').normalize('NFC').replace(/[​‌‍﻿]/g, '').toLowerCase().split(SPLIT).filter(Boolean).join(' ');
  function lcs(a, b) {
    if (!a.length || !b.length) return 0;
    let prev = new Array(b.length + 1).fill(0);
    for (let i = 1; i <= a.length; i++) {
      const cur = [0];
      for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
      prev = cur;
    }
    return prev[b.length];
  }
  const ratio = (a, b) => (a.length + b.length ? 200 * lcs(a, b) / (a.length + b.length) : 0);

  const INDEX = [];
  Object.entries(B.departments).forEach(([id, d]) => {
    const seen = new Set();
    Object.entries(d.keywords).forEach(([lang, words]) => {
      words.concat([d.names[lang] || '']).forEach((w) => {
        const k = norm(w);
        if (k && !seen.has(k + '|' + lang)) { seen.add(k + '|' + lang); INDEX.push({ kw: k, toks: k.split(' '), id, lang }); }
      });
    });
  });

  function score(kw, kt, toks) {
    const n = kt.length; let best = 0;
    for (let i = 0; i + n <= toks.length; i++) {
      const g = toks.slice(i, i + n), gram = g.join(' ');
      if (gram === kw) return 100;
      const head = g.slice(0, -1).join(' ') === kt.slice(0, -1).join(' ');
      if (head && kt[n - 1].length >= 3 && g[n - 1].startsWith(kt[n - 1])) { best = Math.max(best, 95); continue; }
      if (kw.length < SHORT) continue;
      if (n > 1 && kt.some((t, j) => ratio(t, g[j]) < 70)) continue;
      best = Math.max(best, ratio(kw, gram), ratio(kw, gram.slice(0, kw.length)) * 0.97, ratio(kw.replace(/ /g, ''), gram.replace(/ /g, '')));
    }
    if (n > 1 && kw.length >= 6) { const j = kw.replace(/ /g, ''); toks.forEach((t) => { if (t === j || t.startsWith(j)) best = Math.max(best, 95); }); }
    return best;
  }

  function match(text, lang) {
    const toks = norm(text).split(' ').filter(Boolean);
    if (!toks.length) return { best: null, alternatives: [] };
    const per = new Map();
    INDEX.forEach(({ kw, toks: kt, id, lang: kl }) => {
      let s = score(kw, kt, toks);
      if (s < MIN_SCORE - 10) return;
      if (kl === lang) s += 3;
      const cur = per.get(id);
      if (!cur || s > cur.score || (s === cur.score && kw.length > cur.kw.length)) per.set(id, { id, score: s, kw });
    });
    const ranked = [...per.values()].sort((a, b) => b.score - a.score || b.kw.length - a.kw.length);
    const best = ranked[0] && ranked[0].score >= MIN_SCORE ? ranked[0] : null;
    const alternatives = best && best.score >= 100 ? [] : ranked.filter((m) => m.score >= MIN_SCORE - 6 && (!best || m.id !== best.id)).slice(0, 3).map((m) => m.id);
    return { best, alternatives };
  }

  // ------------------------------------------------------------------ department -> room on the map
  const levelOf = (code) => (code === 'B' ? -1 : code === 'G' ? 0 : parseInt(code, 10));
  function roomsFor(dept) {
    if (dept === 'lift') return NAV.places.filter((p) => p.type === 'lift' && p.id.includes('@'));
    return NAV.places.filter((p) => p.dept && p.dept.indexOf(dept) >= 0);
  }
  function nearestRoom(dept) {
    const cands = roomsFor(dept);
    if (!cands.length) return null;
    const st = NAV.getState();
    const from = st.from || NAV.byId.get((B.defaults || {}).from);
    if (!from || cands.length === 1) return cands[0];
    let best = null;
    cands.forEach((p) => {
      const r = window.NavGraph.route(NAV.graph, from.id, p.id, {});
      if (r && (!best || r.cost < best.cost)) best = { cost: r.cost, p };
    });
    return best ? best.p : cands[0];
  }
  function deptName(dept, lang) { const d = B.departments[dept]; return (d && (d.names[lang] || d.names.en)) || dept; }
  function replyText(dept, room, lang) {
    if (!dept) return (B.messages && B.messages.not_understood && (B.messages.not_understood[lang] || B.messages.not_understood.en)) || 'Sorry, I did not understand.';
    const fl = (B.messages && B.messages.floor && (B.messages.floor[lang] || B.messages.floor.en)) || {};
    const floor = floorPhrase(room, lang);
    const name = (room.names && room.names[lang]) || (dept === '*' ? roomName(room) : deptName(dept, lang));
    const blk = room.block && B.blocks ? B.blocks.find((b) => b.id === room.block) : null;
    if (blk && blk.indoor) return BLOCK_REPLY[lang].replace('{name}', name).replace('{block}', (blk.names && blk.names[lang]) || blk.name).replace('{floor}', floor);
    if (blk || !room.block) return OUT_REPLY[lang].replace('{name}', name);
    return UI[lang].reply.replace('{name}', name).replace('{floor}', floor);
  }

  // ------------------------------------------------------------------ speech out
  const player = new Audio();
  function speak(text, lang, audioPath) {
    try { player.pause(); window.speechSynthesis && speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    if (audioPath && API) { player.src = API + audioPath; player.play().catch(() => {}); return true; }
    if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined' || !text) return false;
    const language = LANGS.find((l) => l.code === lang);
    if (!language) return false;
    const code = language.speech;
    const u = new SpeechSynthesisUtterance(String(text).replace(/\b(\d)([0-9UM])(\d)(\d)\b/g, '$1 $2 $3 $4')); u.lang = code;
    const voices = speechSynthesis.getVoices();
    const v = voices.find((x) => (x.lang || '').replace('_', '-').toLowerCase().startsWith(code.slice(0, 2)));
    if (lang === 'te' && !v) return false;
    if (v) u.voice = v;
    speechSynthesis.speak(u);
    return true;
  }

  // ------------------------------------------------------------------ UI
  let lang = 'en';
  try {
    lang = localStorage.getItem('sjecLang') || 'en';
    if (lang === 'tcy') { lang = 'te'; localStorage.setItem('sjecLang', lang); }
  } catch (e) { /* ignore */ }
  if (!UI[lang]) lang = 'en';
  const $ = (sel) => box.querySelector(sel);
  function render() {
    const t = UI[lang];
    box.innerHTML =
      '<div class="v-langs">' + LANGS.map((l) => `<button type="button" data-l="${l.code}" class="${l.code === lang ? 'on' : ''}">${l.label}</button>`).join('') + '</div>' +
      `<div class="v-row"><button type="button" class="v-mic" aria-label="${t.ask}"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg><span>${t.ask}</span></button>` +
      `<span class="v-hint">${t.hint}</span></div>` +
      `<form class="v-type"><input type="text" placeholder="${t.type}" aria-label="${t.type}"><button type="submit" class="btn small" aria-label="Go">→</button></form>` +
      '<div class="v-out" aria-live="polite"></div>';
    box.querySelectorAll('.v-langs button').forEach((b) => b.onclick = () => { lang = b.dataset.l; try { localStorage.setItem('sjecLang', lang); } catch (e) { /* ignore */ } render(); });
    $('.v-mic').onclick = listen;
    $('.v-type').onsubmit = (e) => { e.preventDefault(); const v = $('.v-type input').value; if (v.trim()) handleText(v, null); };
  }
  function out(html, cls) { const o = $('.v-out'); o.className = 'v-out ' + (cls || ''); o.innerHTML = html; }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function go(dept, heard, alternatives, serverReply, direct) {
    const t = UI[lang];
    const room = direct || (dept ? nearestRoom(dept) : null);
    if (direct) dept = '*';
    if (room) NAV.setDestination(room.id);
    const route = room && NAV.getRoute();
    const status = !room ? null
      : !route.from ? ROUTE_STATUS[lang].chooseStart
        : route.from.id === route.to.id ? ROUTE_STATUS[lang].alreadyAt
          : !route.res ? ROUTE_STATUS[lang].noRoute
            : null;
    const text = status
      ? status.replace('{name}', roomName(room))
      : routeColorText(serverReply && dept ? serverReply.text : replyText(room ? dept : null, room, lang));
    let html = heard ? `<div class="v-heard">${t.said}: “${esc(heard)}”</div>` : '';
    html += `<div class="v-reply">${esc(text)}</div>`;
    if (alternatives && alternatives.length) {
      html += `<div class="v-alts">${t.mean}: ` + alternatives.map((a) => `<button type="button" data-d="${a}">${esc(deptName(a, lang))}</button>`).join('') + '</div>';
    }
    const spoken = speak(text, lang, !status && serverReply && serverReply.audio);
    if (lang === 'te' && !spoken) html += `<div class="v-hint">${esc(UI.te.voiceUnavailable)}</div>`;
    out(html, room && !status ? 'ok' : 'warn');
    box.querySelectorAll('.v-alts button').forEach((b) => b.onclick = () => go(b.dataset.d, '', [], null));
    if (room) NAV.closeDrawer && NAV.closeDrawer();
  }

  async function askServer(form) {
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
      const r = await fetch(API + '/ask', { method: 'POST', body: form, signal: ctrl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(timer); }
  }

  async function handleText(text, fromServer) {
    if (fromServer) {
      const d = fromServer.destination;
      return go(d ? d.id : null, fromServer.heard, (fromServer.alternatives || []).map((a) => a.id), d ? { text: fromServer.reply_text, audio: fromServer.reply_audio } : null);
    }
    if (API) {
      try {
        const f = new FormData(); f.append('lang', lang); f.append('text', text);
        return handleText(text, await askServer(f));
      } catch (e) { /* server down: match in the browser */ }
    }
    // a room number or a room's own name wins over the general words ("physics lab" -> that lab, not any lab)
    const num = digitsOf(text).toUpperCase().match(/(\d[0-9UM]\d{2})/);
    const m = match(text, lang);
    let direct = findRoom(text);
    if (direct && !num && m.best && m.best.score >= 100 && !((direct._hits || 0) > m.best.kw.split(' ').length)) direct = null;   // "library" -> nearest library; "physics lab" -> that lab
    if (direct) return go(null, text, [], null, direct);
    go(m.best ? m.best.id : null, text, m.alternatives, null);
  }

  // speech in: server (SraVaani) if configured, else the browser's recogniser
  let busy = false;
  async function listen() {
    if (busy) return;
    const t = UI[lang];
    if (API && navigator.mediaDevices && window.MediaRecorder) return recordForServer();
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { out(esc(t.nosupport), 'warn'); return; }
    const rec = new SR();
    rec.lang = LANGS.find((l) => l.code === lang).speech;
    rec.interimResults = false; rec.maxAlternatives = 3;
    busy = true; $('.v-mic').classList.add('rec'); out(esc(t.listening));
    let got = false;
    rec.onresult = (e) => {
      got = true;
      const alts = [...e.results[0]].map((a) => a.transcript);
      // pick the first alternative that matches a department
      const hit = alts.find((a) => match(a, lang).best || findRoom(a)) || alts[0];
      out(esc(t.thinking)); handleText(hit, null);
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') out(esc(t.denied), 'warn');
      else if (!got) out(esc(lang === 'te' && e.error === 'language-not-supported' ? 'ఈ బ్రౌజర్‌లో తెలుగు వాయిస్ గుర్తింపు అందుబాటులో లేదు. టైప్ చేయండి.' : t.nosupport), 'warn');
    };
    rec.onend = () => { busy = false; const m = $('.v-mic'); if (m) m.classList.remove('rec'); if (!got && $('.v-out').textContent === t.listening) out(''); };
    try { rec.start(); } catch (e) { busy = false; out(esc(t.nosupport), 'warn'); }
  }

  async function recordForServer() {
    const t = UI[lang];
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }); }
    catch (e) { out(esc(t.denied), 'warn'); return; }
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m));
    const rec = type ? new MediaRecorder(stream, { mimeType: type }) : new MediaRecorder(stream);
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = async () => {
      stream.getTracks().forEach((tr) => tr.stop());
      busy = false; $('.v-mic').classList.remove('rec'); out(esc(t.thinking));
      const mime = rec.mimeType || 'audio/webm';
      const f = new FormData(); f.append('lang', lang);
      f.append('audio', new Blob(chunks, { type: mime }), 'q.' + (mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm'));
      try { handleText('', await askServer(f)); }
      catch (e) { out(esc(t.nosupport), 'warn'); }
    };
    busy = true; $('.v-mic').classList.add('rec'); out(esc(t.listening) + ' <button type="button" class="btn small v-stop">■</button>');
    $('.v-stop').onclick = () => rec.state === 'recording' && rec.stop();
    rec.start();
    setTimeout(() => rec.state === 'recording' && rec.stop(), 6000);
  }

  // ------------------------------------------------------------------ read the directions out while walking
  let talk = false;
  try { talk = localStorage.getItem('sjecTalk') === '1'; } catch (e) { /* ignore */ }
  const wk = document.getElementById('wkText'), walkTop = document.querySelector('#walk .walk-btns');
  if (wk && walkTop) {
    const tb = document.createElement('button'); tb.type = 'button'; tb.className = 'btn'; tb.id = 'wkTalk';
    const paint = () => { tb.textContent = talk ? '🔊' : '🔈'; tb.title = talk ? 'Voice directions on' : 'Voice directions off'; tb.setAttribute('aria-pressed', talk ? 'true' : 'false'); };
    paint(); walkTop.prepend(tb);
    let last = '';
    tb.onclick = () => { talk = !talk; try { localStorage.setItem('sjecTalk', talk ? '1' : '0'); } catch (e) { /* ignore */ } paint(); last = ''; if (talk) say(); else { try { speechSynthesis.cancel(); } catch (e) { /* ignore */ } } };
    const say = () => { const s = (wk.textContent || '').trim(); if (!talk || !s || s === last) return; last = s; speak(s, 'en'); };
    new MutationObserver(say).observe(wk, { childList: true, characterData: true, subtree: true });
  }

  render();
  window.HospiVoice = { match, nearestRoom, replyText, setLang: (l) => { lang = l; render(); }, ask: (text) => handleText(text, null), api: () => API };
})();
