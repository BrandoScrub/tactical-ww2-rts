/* Boot, menus and the main loop. The simulation runs at a fixed 20 steps a second; drawing runs every frame.
   Start-up loads everything before the main menu appears: all unit art (decoded to bitmaps), the battlefield
   (map, ground texture, sectors) and every sprite page uploaded to the GPU, so a match starts at once and nothing
   loads in the middle of a fight. The main menu draws that battlefield behind it with a slow camera drift. */
const MAIN = (() => {
  const ART = (window.ART_BASE || '../art/');
  let G = null, BG = null, lib = {}, layout = null, assets = null, inMenu = true, last = 0, acc = 0, hudT = 0, mmT = 0, tacT = 0, fogT = -1, fogSlot = 0, speed = 1, side = 'us';
  let screen = 'boot', back = 'main', ready = false, mode = 'skirmish', mapDef = null;   // mapDef: the map to play (null: MAPS.default)
  const $ = s => document.querySelector(s);
  /* Each match rolls its own dice (the AI's choices, every shot); the map keeps one seed, so the ground painted at
     start-up serves every match on it. ?seed=N in the address replays a match's dice (the browser tests use it). */
  const MAP_SEED = 7, urlSeed = Math.floor(+new URLSearchParams(location.search).get('seed')) || 0;
  const matchSeed = () => urlSeed > 0 ? urlSeed : 1 + Math.floor(Math.random() * 1e8);
  const CINE = { selected: new Set(), hover: null, noFog: true, cinematic: true };

  /* ---------------- settings (kept in this browser) ---------------- */
  const QUALITY = { high: { shadows: true, corpses: true, light: true }, balanced: { shadows: true, corpses: false, light: true }, low: { shadows: false, corpses: false, light: false } };
  const set = { ctl: 'auto', quality: 'high', light: true, fps: false, speed: 1, ai: 'hard', sound: true, volBattle: 80, volAlerts: 70, volAmbience: 50 };
  try { Object.assign(set, JSON.parse(localStorage.getItem('tw2-settings') || '{}')); const c = localStorage.getItem('tw2-ctl'); if (c && !localStorage.getItem('tw2-settings')) set.ctl = c; } catch (e) {}
  const save = () => { try { localStorage.setItem('tw2-settings', JSON.stringify(set)); } catch (e) {} };
  function applySettings() {
    Object.assign(RENDER.opt, QUALITY[set.quality] || QUALITY.high);
    RENDER.opt.light = RENDER.opt.light && !!set.light && !lightSlow;
    lightNote();
    if (ready) resize();
    speed = +set.speed || 1;
    $('#fps').classList.toggle('hide', !set.fps);
    SND.set({ on: !!set.sound, battle: set.volBattle / 100, alerts: set.volAlerts / 100, ambience: set.volAmbience / 100 });
    $('#sound').checked = !!set.sound; $('#p-sound').textContent = 'Sound: ' + (set.sound ? 'on' : 'off');
    applyLayout();
  }

  /* sun, soft shadows, haze and colour (light.js): its own switch, off on the Low setting, and off by itself on a slow machine */
  let lightSlow = false;
  function lightNote() {
    $('#light').checked = !!set.light;
    $('#light-note').textContent = ready && !RENDER.isGL() ? 'needs WebGL, which this browser is not using' : set.quality === 'low' ? 'off on Low graphics' : lightSlow ? 'switched off: the game was running slowly' : 'warm sun, soft shadows, haze and colour';
  }
  function toggleSound() { set.sound = !set.sound; save(); applySettings(); return set.sound; }

  /* ---------------- screens ---------------- */
  function show(name) {
    screen = name;
    for (const id of ['boot', 'mainmenu', 'skirmish', 'howto', 'settings', 'deploy', 'pausemenu', 'end', 'editor', 'notes']) $('#' + id).classList.toggle('hide', id !== (name === 'main' ? 'mainmenu' : name));
    inMenu = name !== 'game';
    document.body.classList.toggle('menus', !G || name === 'main' || name === 'skirmish' || name === 'howto' || name === 'notes' || (name === 'settings' && back !== 'pausemenu'));
  }
  function menu(open) { if (!G) return; show(open ? 'pausemenu' : 'game'); }

  /* ---------------- boot: load everything up front ---------------- */
  function bar(f, text) { $('#bootbar i').style.width = (Math.max(0, Math.min(1, f)) * 100).toFixed(1) + '%'; if (text) $('#bootstatus').textContent = text; }
  const frame = () => new Promise(r => requestAnimationFrame(() => r()));
  async function boot() {
    try {
      bar(.02, 'Loading unit list…');
      [assets, layout] = await Promise.all([fetch(ART + 'assets.json').then(r => r.json()), fetch(ART + 'crew_layout.json').then(r => r.json())]);
      const keys = Object.keys(assets); let done = 0;
      bar(.04, `Loading unit art 0 / ${keys.length}`);
      await new Promise(res => {
        for (const k of keys) ArtKit.load(ART, { [k]: assets[k] }, lib, () => { done++; bar(.04 + .66 * done / keys.length, `Loading unit art ${done} / ${keys.length}`); if (done === keys.length) res(); });
      });
      bar(.70, 'Loading buildings…');      // map buildings (tools/build_scenery.py); without them the drawn stand-ins show
      const scenery = await fetch(ART + 'scenery.json').then(r => r.ok ? r.json() : {}, () => ({}));
      await new Promise(res => { if (!Object.keys(scenery).length) res(); else ArtKit.load(ART, scenery, lib, () => res()); });
      // base buildings (tools/build_bases.py), as base_<key>; their flags take the players' colours
      const bases = await fetch(ART + 'bases.json').then(r => r.ok ? r.json() : {}, () => ({}));
      const bkeys = {}; for (const k in bases) bkeys['base_' + k] = bases[k];
      await new Promise(res => { if (!Object.keys(bkeys).length) res(); else ArtKit.load(ART, bkeys, lib, () => res()); });
      const bl = {}; for (const k in bkeys) if (lib[k]) bl[k] = lib[k];
      ArtKit.teams(bl, [[74, 163, 255], [255, 90, 74]]);
      bar(.71, 'Loading ground textures…'); await Promise.all([RENDER.loadGround(ART + 'ground/'), RENDER.loadMats(ART + 'materials/'), RENDER.loadProps(ART)]);
      bar(.72, 'Building the battlefield…'); await frame();
      BG = SIM.create({ seed: MAP_SEED, playerSide: 'us', crewLayout: layout });
      RENDER.init($('#view'), lib, BG); resize();
      bar(.78, 'Preparing textures…'); await frame();
      const list = RENDER.warmList(lib); let i = 0;
      while (i < list.length) { i = RENDER.warmStep(list, i, 48 * 1048576); bar(.78 + .21 * i / list.length, `Preparing textures ${i} / ${list.length}`); await frame(); }
      bar(1, 'Ready');
      ready = true; lightNote();
      SND.prepare();
      $('#rendinfo').textContent = RENDER.isGL() ? 'Renderer: WebGL 2 (GPU batched)' : 'Renderer: 2D canvas (WebGL 2 unavailable; lower settings help)';
      document.querySelectorAll('[data-needs-ready]').forEach(b => { b.disabled = false; });
      show('main');
      RENDER.cam.k = .62; RENDER.cam.x = 70; RENDER.cam.y = 150;
    } catch (err) { bar(0, 'Could not load the game: ' + err.message); console.error(err); }
  }

  /* ---------------- a match ---------------- */
  /* mode: 'skirmish' (1v1 against the AI), 'sandbox' (the same with 10,000 of everything, for testing)
     or 'spectate' (AI against AI, no orders; fog off to start, the bar under the score turns it on for either side).
     map: a map definition (from the editor) or a name in MAPS; left out, the last one played (Play again). */
  function start(s, m, map) {
    if (!ready) return;
    side = s || side; mode = m || mode; if (map !== undefined) mapDef = map;
    const mapName = mapDef ? (typeof mapDef === 'string' ? MAPS[mapDef].name : mapDef.name || 'Custom map') : MAPS[MAPS.default].name;
    const spec = mode === 'spectate';
    show('deploy'); $('#deploy p').textContent = (spec ? 'AI against AI' : (side === 'us' ? 'US Forces' : 'Wehrmacht') + (mode === 'sandbox' ? ' · Sandbox' : '') + ' · ' + aiLevel().name + ' AI') + ' · ' + mapName + ', Italy 1944';
    speed = +set.speed || 1;
    setTimeout(() => {   // one frame for the overlay to show
      G = SIM.create({ seed: matchSeed(), mapSeed: MAP_SEED, playerSide: side, crewLayout: layout, mode, map: mapDef || undefined, difficulty: spec ? 'hard' : set.ai });
      document.body.classList.toggle('spectate', spec);
      window.G = G; acc = 0; fogT = -1;
      const canvas = $('#view');
      RENDER.init(canvas, lib, G);
      HUD.init(G, canvas);
      HUD.ui.selected = spec ? new Set() : new Set(G.ents.filter(e => e.owner === 0 && e.type === 'squad').map(e => e.id));
      HUD.ui.paused = false; HUD.ui.noFog = spec; HUD.ui.fogSide = 0; HUD.ui.mode = null;
      resize();
      applyLayout.zoomed = false; applyLayout();
      show('game');
      if (spec) { RENDER.cam.x = G.map.w / 2; RENDER.cam.y = G.map.h / 2; HUD.flash('Watching the AI. Speed and fog are under the score; − folds that bar. Space pauses.'); }
      else if (mode === 'sandbox') HUD.flash('Sandbox: 10,000 manpower, munitions and fuel to test with.');
      else HUD.flash(side === 'us' ? 'US Forces: take the victory points. Order base buildings from the HQ; they build themselves.' : 'Wehrmacht: take the victory points. Order base buildings from the HQ; they build themselves.');
    }, 30);
  }
  const aiLevel = () => DATA.AI_LEVELS[set.ai] || DATA.AI_LEVELS.hard;
  function toMain() {
    G = null; window.G = null; HUD.ui.paused = false; HUD.ui.noFog = false; HUD.ui.fogSide = 0; speed = +set.speed || 1;
    document.body.classList.remove('spectate');
    RENDER.init($('#view'), lib, BG);
    RENDER.cam.k = .62; RENDER.cam.x = 70; RENDER.cam.y = 150;
    show('main');
  }

  /* touch mode: chosen in settings, or automatic for coarse pointers and small screens */
  let rotOk = false;
  const isTouch = () => set.ctl === 'touch' || (set.ctl === 'auto' && ((matchMedia && matchMedia('(pointer: coarse)').matches) || Math.min(innerWidth, innerHeight) < 500));
  function applyLayout() {
    const m = isTouch(), b = document.body;
    b.classList.toggle('mobile', m);
    b.classList.toggle('portrait', m && innerHeight > innerWidth && !rotOk);
    // the phone HUD is laid out for an 844 x 390 screen and scaled to fit the one it is on, not shrunk from the PC's
    const s = m ? Math.min(1.35, innerWidth / 844, innerHeight / 390) : 1;
    document.documentElement.style.setProperty('--s', Math.max(.6, s).toFixed(3));
    if (m && RENDER.cam && G && !applyLayout.zoomed) { RENDER.cam.k = .8; applyLayout.zoomed = true; }
  }
  /* The battlefield is drawn at the screen's own pixels (a phone has 2 to 3 per CSS pixel), up to the graphics setting's
     limit and SHARP.px pixels in all; the game itself keeps working in CSS pixels. If frames come slowly for a few seconds
     it steps down (sharpness to 1.5, then the lighting off, then sharpness to 1) and stays there until the page is
     reloaded or the setting changed. standIn: the limits. */
  const SHARP = { high: 2, balanced: 1.5, low: 1, px: 4.2e6, slowFps: 28, after: 4 };
  let sharpCap = 9, slowT = 0;
  const sharpness = () => Math.max(1, Math.min(devicePixelRatio || 1, SHARP[set.quality] || 2, sharpCap, Math.sqrt(SHARP.px / (innerWidth * innerHeight))));
  function resize() {
    const c = $('#view'), r = sharpness(), w = Math.round(innerWidth * r), h = Math.round(innerHeight * r);
    if (c.width !== w) c.width = w; if (c.height !== h) c.height = h;
    RENDER.resize(innerWidth, innerHeight, r); applyLayout();
  }
  function watchSpeed(dt) {   // dt: seconds since the last frame
    if (document.hidden) return;
    slowT = dt > 1 / SHARP.slowFps ? slowT + dt : Math.max(0, slowT - dt * 2);
    const r = RENDER.dpr || 1;
    if (slowT <= SHARP.after) return;
    if (r > 1.5) { slowT = 0; sharpCap = 1.5; resize(); }
    else if (RENDER.opt.light && RENDER.isGL()) { slowT = 0; lightSlow = true; applySettings(); }
    else if (r > 1) { slowT = 0; sharpCap = 1; resize(); }
  }
  addEventListener('resize', resize);

  /* ---------------- main loop ---------------- */
  let fpsN = 0, fpsT = 0, slow = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    fpsN++; fpsT += dt; if (fpsT >= .5) { if (set.fps) $('#fps').textContent = Math.round(fpsN / fpsT) + ' fps · ' + (RENDER.isGL() ? 'WebGL' : '2D'); fpsN = 0; fpsT = 0; }
    SND.frame(G, dt, inMenu || HUD.ui.paused || (G && G.over), G && !G.spectate ? HUD.ui.selected : null);
    if (!G) {
      // menu backdrop: the battlefield, drifting; drawn at half rate to spare phones
      if (!BG || !ready || screen === 'editor' || (slow ^= 1)) return;
      RENDER.cam.x += dt * 2 * 1.6; RENDER.cam.y -= dt * 2 * 1.6;
      if (RENDER.cam.x > 150) { RENDER.cam.x = 70; RENDER.cam.y = 150; }
      RENDER.frame(BG, CINE, 1);
      return;
    }
    watchSpeed(dt);
    if (!inMenu && !HUD.ui.paused && !G.over) {
      acc += dt * speed;
      let n = 0;
      while (acc >= SIM.DT && n++ < 8) { snap(G); AI.step(G, 1); if (G.spectate) AI.step(G, 0); else AI.assist(G, 0); SIM.step(G, SIM.DT); SND.scan(G, speed); acc -= SIM.DT; }
      if (n > 8) acc = 0;
    }
    HUD.tick(dt);
    if ((HUD.ui.fogSide || 0) !== fogSlot) { fogSlot = HUD.ui.fogSide || 0; fogT = -1; }
    if (G.t !== fogT && ((G.t * 4) | 0) !== ((fogT * 4) | 0)) { RENDER.updateFogCanvas(G, fogSlot); fogT = G.t; }
    const a = inMenu || HUD.ui.paused || G.over ? 1 : Math.min(1, acc / SIM.DT);
    lerpIn(G, a); try { RENDER.frame(G, HUD.ui, a); } finally { lerpOut(G); }
    HUD.drawSelectBox();
    hudT -= dt; if (hudT <= 0) { HUD.update(); hudT = .1; }
    mmT -= dt; if (mmT <= 0) { HUD.drawMinimap(); mmT = .2; }
    if (HUD.ui.tac) { tacT -= dt; if (tacT <= 0) { HUD.drawTac(); tacT = .1; } }
    if (G.over && !G.overShown) { G.overShown = true; showEnd(); }
  }
  /* Smooth drawing between simulation steps: remember where things were before each step, draw them partway
     from there to where they are now, then put the true values back so nothing outside drawing sees the blend. */
  const EK = ['x', 'y', 'heading', 'turret'], MK = ['x', 'y', 'heading'];
  function keep(o, keys) { const p = o.pv || (o.pv = [0, 0, 0, 0]); for (let i = 0; i < keys.length; i++) p[i] = o[keys[i]]; o.pvOk = true; }
  function snap(G) {
    for (const e of G.ents) {
      if (e.dead || e.type === 'building') continue;
      keep(e, EK);
      if (e.models) for (const m of e.models) keep(m, MK);
      if (e.crew) keep(e.crew, MK);
    }
  }
  const saved = [];   // objects whose drawn values were blended, restored after drawing
  function blend(o, keys, a) {
    const p = o.pv; if (!o.pvOk) return;
    if (Math.abs(o.x - p[0]) + Math.abs(o.y - p[1]) > 4) return;   // a jump (spawn, teleport): draw where it is
    const r = o.rv || (o.rv = [0, 0, 0, 0]);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i], v = o[k]; r[i] = v;
      if (v == null || p[i] == null) continue;
      o[k] = i < 2 ? p[i] + (v - p[i]) * a : p[i] + U.angNorm(v - p[i]) * a;
    }
    saved.push(o, keys);
  }
  function lerpIn(G, a) {
    saved.length = 0;
    if (a >= 1) return;
    // positions and facings only: the clock stays put, so nothing is ever drawn at a time before it happened
    for (const e of G.ents) {
      if (e.dead || e.type === 'building') continue;
      blend(e, EK, a);
      if (e.models) for (const m of e.models) if (m.alive) blend(m, MK, a);
      if (e.crew) blend(e.crew, MK, a);
    }
  }
  function lerpOut(G) {
    for (let i = 0; i < saved.length; i += 2) { const o = saved[i], keys = saved[i + 1], r = o.rv; for (let j = 0; j < keys.length; j++) o[keys[j]] = r[j]; }
    saved.length = 0;
  }
  function showEnd() {
    const won = G.over.winner === 0, e = $('#end'), W = G.players[G.over.winner];
    e.querySelector('h2').textContent = G.spectate ? (W ? W.F.name + ' win' : 'Draw') : won ? 'Victory' : 'Defeat';
    e.querySelector('p').textContent = G.over.reason + ' at ' + U.fmtTime(G.t) + (G.spectate ? '.' : ', against the ' + G.players[1].level.name + ' AI.');
    show('end'); if (!G.spectate) SND.end(won);
  }

  document.addEventListener('DOMContentLoaded', () => {
    const on = (id, f) => $(id).addEventListener('click', f);
    const skirmish = m => { mode = m; $('#sk-mode').textContent = m === 'sandbox' ? 'Sandbox: you start with 10,000 manpower, munitions and fuel. The AI plays normally.' : ''; $('#sk-mode').style.display = m === 'sandbox' ? '' : 'none'; $('#skirmish h2').textContent = m === 'sandbox' ? 'Sandbox' : 'Skirmish'; mapList(); show('skirmish'); };
    const mapList = () => {
      const sel = $('#mapsel'), keep = sel.value;
      sel.innerHTML = Object.keys(MAPS).filter(k => k !== 'default').map(k => `<option value="${k}">${MAPS[k].name}</option>`).join('')
        + (EDITOR.hasSaved() ? `<option value="editor">${(EDITOR.current().name || 'My map').replace(/</g, '')} (map editor)</option>` : '');
      if ([...sel.options].some(o => o.value === keep)) sel.value = keep;
    };
    on('#mm-skirmish', () => skirmish('skirmish'));
    on('#mm-sandbox', () => skirmish('sandbox'));
    on('#mm-watch', () => start('us', 'spectate', null));
    on('#mm-howto', () => { if (!$('#legend').innerHTML) $('#legend').innerHTML = HUD.legend(); show('howto'); });
    // patch notes (game/src/patchnotes.js, generated from docs/patch-notes.md)
    const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    if (typeof PATCH_NOTES !== 'undefined' && PATCH_NOTES.length) {
      $('#mm-ver').textContent = 'version ' + PATCH_NOTES[0].v + ': ' + PATCH_NOTES[0].title.toLowerCase();
      $('#notes-list').innerHTML = PATCH_NOTES.map(v => `<div class="pn"><h3>${esc(v.v)} &middot; ${esc(v.title)}<small>${esc(v.date)}</small></h3>${v.about ? `<p>${esc(v.about).replace(/`/g, '')}</p>` : ''}<ul>${v.items.map(i => `<li><b>${esc(i.tag)}</b>${esc(i.text)}</li>`).join('')}</ul></div>`).join('');
    }
    on('#mm-notes', () => show('notes'));
    on('#mm-settings', () => { back = 'main'; show('settings'); });
    on('#mm-editor', () => { show('editor'); EDITOR.open(); });
    const pickedMap = () => { const v = $('#mapsel').value; return v === 'editor' ? EDITOR.current() : v; };
    on('#start', () => start('us', mode, pickedMap()));
    on('#start2', () => start('de', mode, pickedMap()));
    document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => show(b.dataset.back === 'auto' ? back : b.dataset.back)));
    on('#resume', () => menu(false));
    on('#p-settings', () => { back = 'pausemenu'; show('settings'); });
    on('#quit', () => toMain());
    on('#again', () => toMain());
    on('#rematch', () => start(side, mode));
    // settings
    const bindSel = (id, key, cast) => { const el = $(id); el.value = String(set[key]); el.addEventListener('change', () => { set[key] = cast ? cast(el.value) : el.value; if (key === 'quality') { sharpCap = 9; lightSlow = false; } save(); applySettings(); }); };
    bindSel('#ctl', 'ctl'); bindSel('#quality', 'quality'); bindSel('#speed', 'speed', Number);
    // AI difficulty (skirmish and sandbox), kept for the next match
    if (!DATA.AI_LEVELS[set.ai]) set.ai = 'hard';
    $('#ailevel').innerHTML = Object.entries(DATA.AI_LEVELS).map(([k, l]) => `<option value="${k}">${l.name}</option>`).join('');
    const aiNote = () => { $('#ailevel-note').textContent = aiLevel().note; };
    bindSel('#ailevel', 'ai'); $('#ailevel').addEventListener('change', aiNote); aiNote();
    $('#light').addEventListener('change', ev => { set.light = ev.target.checked; lightSlow = false; save(); applySettings(); });
    $('#showfps').checked = !!set.fps; $('#showfps').addEventListener('change', ev => { set.fps = ev.target.checked; save(); applySettings(); });
    $('#sound').addEventListener('change', ev => { set.sound = ev.target.checked; save(); applySettings(); });
    for (const [id, key] of [['#volbattle', 'volBattle'], ['#volalerts', 'volAlerts'], ['#volambience', 'volAmbience']]) {
      const el = $(id); el.value = set[key];
      el.addEventListener('input', () => { set[key] = +el.value; applySettings(); });
      el.addEventListener('change', () => { save(); if (key === 'volAlerts') SND.ui('alGood'); });
    }
    on('#p-sound', () => toggleSound());
    on('#rotok', () => { rotOk = true; applyLayout(); });
    applySettings();
    show('boot');
    last = performance.now(); requestAnimationFrame(loop);
    boot();
  });
  return { toggleSound, menu, inMenu: () => inMenu, start, toMain, screen: () => screen, speed: () => speed, setSpeed: x => { speed = x; } };
})();
