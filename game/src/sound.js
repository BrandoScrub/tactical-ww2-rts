/* Plays the game's sounds (made by synth.js). It only listens: after every simulation step MAIN calls SND.scan(G),
   which reads what the step left behind (G.fx for shots and blasts, G.projectiles for shells on their way, the
   player's alert feed) and plays it. The simulation never waits on sound, draws no random numbers for it and runs
   the same without it (the Node tests have no sound at all).

   Where a sound sits: things on screen are loud and panned left to right; past the edge they fall away and lose their
   treble. Fog keeps its secrets: an enemy you can't see makes no small-arms sound, and its heavy guns and shell bursts
   are only a dull thump from no particular direction. Numbers are stand-ins (Relic hasn't published CoH3's mix). */
const SND = (() => {
  const S = SYNTH, cfg = { on: true, battle: .8, alerts: .7, ambience: .5 };
  const raw = {}, bufs = {}, last = {}, held = new Map(), stats = {};   // held: when a gun's current burst ends
  let ctx = null, bus = null, voices = [], engines = new Map(), beds = null, quiet = true, G0 = null, match = null, engT = 0, lifeT = 4, selKey = '', alertT = 0, impacts = [];
  const weaponName = new Map();   // weapon object -> sound name
  const MAX = () => document.body.classList.contains('mobile') ? 22 : 36, MAX_ENGINES = 5;

  /* gain and importance of each sound: a full voice list drops the least important one first */
  const MIX = { garand: .34, kar98: .36, carbine: .26, sniper: .55, thompson: .3, grease: .28, mp40: .3, stg44: .32, bar: .34, mg42: .4, mg34: .34, cal30: .38, cal50: .44, auto20: .5, quad20: .5,
    gun37: .6, gun75: .75, gun76: .78, gun88: .88, gun150: .95, mortar: .5, rocket: .65, nebel: .7, flame: .4, throwpin: .3, boomS: .6, boomM: .8, boomL: 1, vehicle: 1, collapse: .85, pen: .7, bounce: .5,
    ricochet: .16, dirt: .16, smoke: .4, incoming: .3 };
  const HEAVY = new Set(['gun37', 'gun75', 'gun76', 'gun88', 'gun150', 'nebel', 'boomM', 'boomL', 'vehicle', 'collapse']);   // heard through fog, dull
  /* seconds a gunner lets go between bursts, by weapon type (least, spread): crewed guns run one burst into the next */
  const REST = { hmg: [0, .15], autocannon: [0, .1], flamer: [0, 0], vehicle_mg: [.35, .7] };

  /* ---------------- making the sounds, a few milliseconds at a time while the menu is up ---------------- */
  function prepare() {
    const todo = Object.keys(S.LIST).filter(k => !raw[k] && !bufs[k]);
    const go = () => { const t = performance.now(); while (todo.length && performance.now() - t < 8) { const k = todo.shift(); if (!raw[k] && !bufs[k]) raw[k] = S.render(k); } if (todo.length) setTimeout(go, 16); };
    setTimeout(go, 0);
  }
  function buffers(name) {
    if (bufs[name]) return bufs[name];
    if (!raw[name]) return null;       // not made yet: this one is skipped
    bufs[name] = raw[name].map(a => { const b = ctx.createBuffer(1, a.length, S.SR); b.getChannelData(0).set(a); return b; });
    delete raw[name];
    return bufs[name];
  }

  /* ---------------- the browser's audio, which may only start on a tap, click or key ---------------- */
  function unlock() {
    if (!cfg.on) return;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      try { ctx = new AC(); } catch (e) { return; }
      const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
      const low = (f, to) => { const q = ctx.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = f; q.Q.value = .4; q.connect(to); return q; };
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.knee.value = 14; comp.ratio.value = 7; comp.attack.value = .003; comp.release.value = .22;
      const master = gain(.9, ctx.destination); comp.connect(master);
      const battle = gain(0, comp);
      bus = { master, battle, near: battle, mid: low(2600, battle), far: low(750, battle), alerts: gain(0, comp), ambience: gain(0, comp) };
      levels(0);
    }
    if (ctx.state !== 'running' && !document.hidden) ctx.resume().catch(() => {});
  }
  function ramp(p, v, t = .08) { p.setTargetAtTime(v, ctx.currentTime, Math.max(.001, t)); }
  /* the menu and the tactical pause hush the battle; orders and buttons still sound */
  function levels(t) {
    if (!ctx) return; const c = v => cfg.on ? v * v : 0;   // squared: a slider's middle sounds like half
    ramp(bus.battle.gain, quiet ? 0 : c(cfg.battle) * 1.1, t); ramp(bus.alerts.gain, c(cfg.alerts), t); ramp(bus.ambience.gain, c(cfg.ambience) * (quiet ? .45 : .8), t);
  }
  function set(o) { Object.assign(cfg, o); if (cfg.on && (ctx || (navigator.userActivation && navigator.userActivation.isActive))) unlock(); levels(); if (!cfg.on) dropEngines(); }

  /* ---------------- one sound ---------------- */
  function play(name, o = {}) {
    if (!ctx || !cfg.on || ctx.state !== 'running') return null;
    const vs = buffers(name); if (!vs) return null;
    const t = ctx.currentTime, l = last[name] || (last[name] = { t: -9, n: 0 });
    if (t - l.t < (o.gap == null ? .03 : o.gap)) return null;
    l.n = Math.max(0, l.n - (t - l.t) * 4) + 1;                              // many of one kind at once: each a little quieter
    let g = (o.gain == null ? 1 : o.gain) / (1 + Math.max(0, l.n - 2) * .14);
    voices = voices.filter(v => v.end > t);
    if (voices.length >= MAX()) { const w = voices.reduce((a, b) => b.pri < a.pri ? b : a); if (w.pri >= g * (o.pri || 1)) return null; try { w.src.stop(); } catch (e) {} voices.splice(voices.indexOf(w), 1); }
    l.t = t;
    const src = ctx.createBufferSource(), amp = ctx.createGain(), b = vs[o.v == null ? Math.random() * vs.length | 0 : o.v];
    src.buffer = b; src.playbackRate.value = (o.rate || 1) * (1 + (Math.random() - .5) * (o.wobble == null ? .08 : o.wobble)); amp.gain.value = g;
    src.connect(amp); let out = amp;
    if (o.pan && ctx.createStereoPanner) { out = ctx.createStereoPanner(); out.pan.value = o.pan; amp.connect(out); }
    out.connect(bus[o.bus || 'near']);
    const skip = Math.min(o.skip || 0, b.duration - .05); src.start(t, skip);
    src.onended = () => { src.disconnect(); amp.disconnect(); if (out !== amp) out.disconnect(); };
    const v = { src, pri: g * (o.pri || 1), end: t + b.duration - skip, len: b.duration }; voices.push(v);
    stats[name] = (stats[name] || 0) + 1;
    return v;
  }

  /* ---------------- where it is, seen from the camera ---------------- */
  function where(x, y) {
    const [sx, sy] = RENDER.toScreen(x, y), u = sx / RENDER.W * 2 - 1, v = sy / RENDER.H * 2 - 1, r = Math.max(Math.abs(u), Math.abs(v));
    const zoom = U.clamp(.55 + .45 * RENDER.cam.k, .6, 1.1);
    return { gain: zoom * (r < 1 ? 1 - .2 * r : .8 / Math.pow(r, 1.7)), pan: U.clamp(u * .7, -.85, .85), bus: r < 1.15 ? 'near' : r < 2.3 ? 'mid' : 'far' };
  }
  const mine = o => !FOG.view.all && o === FOG.view.slot;
  function at(name, x, y, k = 1, owner = -1, o = {}) {
    let p = where(x, y);
    if (!mine(owner) && !FOG.shownNow(G0, x, y)) { if (!HEAVY.has(name)) return null; p = { gain: p.gain * .4, pan: 0, bus: 'far' }; }
    const g = (MIX[name] || .5) * p.gain * k; if (g < .012) return null;
    return play(name, { ...o, ...p, gain: g });
  }

  /* ---------------- after every simulation step ---------------- */
  function soundOf(w) {
    if (!weaponName.size) for (const id in DATA.W) weaponName.set(DATA.W[id], S.forWeapon(DATA.W[id].base || id, DATA.W[id]));
    return weaponName.get(w) || 'garand';
  }
  function shot(f) {
    const name = soundOf(f.w), e = f.src != null ? G0.byId.get(f.src) : null, owner = e ? e.owner : -1, t = ctx.currentTime;
    const tail = S.LIST[name].tail, key = f.src + name;
    if (tail == null && name !== 'flame') { at(name, f.x, f.y, 1, owner); return; }
    // the simulation fires single rounds; one burst at the gun's real rate stands for the rounds that fall inside it
    if ((held.get(key) || 0) > t) return;
    const v = at(name, f.x, f.y, 1, owner); if (!v) return;
    const [least, spread] = REST[f.w.type] || [.1, .3];
    held.set(key, t + v.len - (tail || .35) + least + Math.random() * spread);
    if (held.size > 300) for (const [k, u] of held) if (u < t) held.delete(k);
  }
  const FALL = { mortar: 1, howitzer: 1.5 };
  function effect(f) {
    switch (f.kind) {
      case 'muzzle': if (f.w) shot(f); else if (f.snd) at(f.snd, f.x, f.y); else at('smoke', f.x, f.y); break;
      case 'boom': {
        if (f.snd) { at(f.snd, f.x, f.y, 1, -1, { pri: 2 }); break; }
        const big = f.src === 'satchel' || f.src === 'mine' || f.big >= 1.35 || (f.src === 'mortar' && impacts.some(i => Math.hypot(i.x - f.x, i.y - f.y) < 1));
        if (big) at('boomL', f.x, f.y, 1, -1, { pri: 2 }); else if (f.src === 'mortar' || (f.src === 'shell' && f.big >= 1.1)) at('boomM', f.x, f.y, 1, -1, { pri: 1.6 }); else at('boomS', f.x, f.y, f.src ? 1 : .7, -1, { pri: 1.3 });
        break;
      }
      case 'pen': at('pen', f.x, f.y, 1, -1, { pri: 1.5 }); break;
      case 'bounce': at('bounce', f.x, f.y, 1, -1, { pri: 1.5 }); break;
      case 'spark': at('ricochet', f.x, f.y, 1, -1, { gap: .15 }); break;
      case 'dirt': if (Math.random() < .2) at('ricochet', f.x, f.y, .8, -1, { gap: .25 }); else at('dirt', f.x, f.y, 1, -1, { gap: .06 }); break;
    }
  }
  function scan(G, speed = 1) {
    if (!ctx || !cfg.on) return;
    G0 = G;
    for (const f of G.fx) if (!f.heard) { f.heard = true; if (G.t - f.t < .4) effect(f); }
    for (const p of G.projectiles) {
      if (p.kind === 'grenade' && !p.heard) { p.heard = true; if (!p.snare) at('throwpin', p.ax, p.ay, 1, p.owner); }
      // a shell from above whistles for its last 1.3 seconds, so the player can hear it coming
      if (p.kind !== 'mortar' || p.heard) continue;
      const left = (p.t1 - G.t) / speed; if (left > 1.3) continue;
      p.heard = true; const big = p.w && p.w.type === 'howitzer';
      if (big) { impacts.push({ x: p.x, y: p.y }); if (impacts.length > 12) impacts.shift(); }
      at('incoming', p.x, p.y, FALL[p.w && p.w.type] || 1, -1, { skip: 1.3 - left, rate: big ? .8 : 1, wobble: .04 });
    }
    if (!G.spectate) { const A = G.players[0].alerts; for (let i = A.length - 1; i >= 0 && !A[i].heard; i--) { A[i].heard = true; alert(A[i]); } }
  }

  /* ---------------- alerts and the player's own actions ---------------- */
  const ALERT = { attack: ['alAttack', 9], lost: ['alLost', 3], pinned: ['alPinned', 4], captured: ['alCapture', 1], built: ['alGood', 1], upgrade: ['alGood', 1], ready: ['alReady', 1], vet: ['alVet', 2], error: ['alError', .3], retreat: ['whistle', 1], alert: ['alAttack', 4] };
  function alert(a) {
    let [name, gap] = ALERT[a.kind] || []; if (!name) return;
    if (a.kind === 'built' && /under construction/.test(a.text)) name = 'place';
    const t = ctx.currentTime; if (t < alertT && name !== 'whistle') return;   // one at a time
    if (play(name, { bus: 'alerts', gap, wobble: 0, pri: 9 })) alertT = t + .45;
  }
  const ui = (name, gain = 1, gap = .06) => play(name, { bus: 'alerts', gain, gap, wobble: .05, pri: 5 });
  const veh = ids => ids.some(id => { const e = G0 && G0.byId.get(id); return e && e.type === 'vehicle'; });
  function order(G, ids, o) {
    if (!ctx) return; G0 = G;
    if (o.type === 'attack' || o.type === 'attackMove' || o.type === 'ability') ui('ordAttack', .8);
    else if (o.type === 'build' || o.type === 'construct') ui('place', .8);
    else if (['move', 'reverse', 'garrison', 'board', 'pickup', 'recrew', 'repair', 'setup', 'defuse', 'unload'].includes(o.type)) { if (veh(ids)) ui('selVeh', .7, .4); else ui('ordMove', .9); }
  }
  function selection(G, sel) {
    const key = [...sel].join(); if (key === selKey) return;
    const first = selKey === null; selKey = key; if (!key || first) return;
    const e = G.byId.get([...sel][0]); if (!e || e.owner !== 0) return;
    ui(e.type === 'vehicle' ? 'selVeh' : e.type === 'building' ? 'selBld' : e.def.crewWeapon ? 'selTeam' : 'selInf', .8, .12);
  }

  /* ---------------- engines and the countryside ---------------- */
  const WHEELS = new Set(['us_jeep', 'us_m8', 'de_bike', 'de_221', 'de_222']);
  function loopVoice(name) {
    const b = buffers(name); if (!b) return null;
    const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = b[0]; src.loop = true; g.gain.value = 0; src.connect(g); src.start(0, Math.random() * b[0].duration);
    return { src, g };
  }
  function engineFor(e) {
    const c = e.def.cls, eng = loopVoice(c === 'ultralight' || e.defId === 'de_221' || e.defId === 'de_222' ? 'engLight' : /halftrack|251|us_m8/.test(e.defId) ? 'engTruck' : e.def.side === 'us' ? 'engTankUS' : 'engTankDE');
    if (!eng) return null;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(), low = ctx.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 4000;
    eng.g.connect(low); const trk = WHEELS.has(e.defId) ? null : loopVoice('tracks'); if (trk) trk.g.connect(low);
    low.connect(pan); pan.connect(bus.near);
    return { eng, trk, pan, low, size: { ultralight: .5, light: .7, medium: 1, heavy: 1.15 }[c] || .8 };
  }
  function endEngine(id, v) { engines.delete(id); ramp(v.eng.g.gain, 0, .1); if (v.trk) ramp(v.trk.g.gain, 0, .1); const t = ctx.currentTime + .6; v.eng.src.stop(t); if (v.trk) v.trk.src.stop(t); v.eng.src.onended = () => v.pan.disconnect(); }
  function dropEngines() { if (ctx) for (const [id, v] of [...engines]) endEngine(id, v); }
  function driveEngines(G) {
    const near = [];
    for (const e of G.ents) {
      if (e.type !== 'vehicle' || e.dead || e.owner < 0 || !FOG.shown(G, e)) continue;
      const p = where(e.x, e.y); if (p.gain > .12) near.push({ e, p, s: p.gain * (Math.abs(e.speed) > .4 ? 1.6 : 1) });
    }
    near.sort((a, b) => b.s - a.s); near.length = Math.min(near.length, MAX_ENGINES);
    const keep = new Set(near.map(n => n.e.id));
    for (const [id, v] of [...engines]) if (!keep.has(id)) endEngine(id, v);
    for (const { e, p } of near) {
      let v = engines.get(e.id); if (!v) { v = engineFor(e); if (!v) continue; engines.set(e.id, v); }
      const f = Math.min(1, Math.abs(e.speed) / (e.def.speed || 5)), share = 1 / Math.sqrt(near.length);
      ramp(v.eng.g.gain, (.05 + .15 * f) * v.size * p.gain * share, .25); ramp(v.eng.src.playbackRate, .72 + .5 * f, .35);
      if (v.trk) { ramp(v.trk.g.gain, f < .05 ? 0 : .24 * v.size * Math.min(1, f * 1.4) * p.gain * share, .15); ramp(v.trk.src.playbackRate, .5 + .6 * f, .3); }
      if (v.pan.pan) ramp(v.pan.pan, p.pan, .15);
      ramp(v.low.frequency, p.bus === 'near' ? 5000 : 1100, .3);
    }
  }
  function countryside(dt) {
    if (!beds) { const w = loopVoice('wind'), c = loopVoice('cicadas'); if (!w || !c) { if (w) w.src.stop(); if (c) c.src.stop(); return; } w.g.connect(bus.ambience); c.g.connect(bus.ambience); w.g.gain.value = .5; c.g.gain.value = .14; beds = [w, c]; }
    if ((lifeT -= dt) > 0) return;
    lifeT = 3 + Math.random() * 7;
    const pan = Math.random() * 1.6 - .8;
    if (Math.random() < .6) play('bird', { bus: 'ambience', gain: .25 + Math.random() * .25, pan }); else play('rumble', { bus: 'ambience', gain: .5 + Math.random() * .4, pan });
  }

  /* every drawn frame. G is null in the menus; `stopped` when the match is paused, over or behind a menu */
  function frame(G, dt, stopped, sel) {
    if (!ctx || !cfg.on || ctx.state !== 'running') return;
    if (G !== match) { dropEngines(); held.clear(); impacts = []; selKey = null; match = G0 = G; }
    const q = !G || !!stopped; if (q !== quiet) { quiet = q; levels(.12); }
    countryside(dt);
    if (!G) return;
    if (sel) selection(G, sel);
    if ((engT -= dt) > 0) return; engT = .1;
    if (quiet) dropEngines(); else driveEngines(G);
  }
  const end = won => play(won ? 'victory' : 'defeat', { bus: 'alerts', wobble: 0, pri: 10 });

  if (typeof document !== 'undefined') {
    for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(ev, unlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend().catch(() => {}); else if (cfg.on) ctx.resume().catch(() => {}); });
    document.addEventListener('click', ev => { const b = ev.target.closest && ev.target.closest('button'); if (b && !b.disabled && !b.classList.contains('empty')) ui('click', .9); }, true);
  }
  return { cfg, prepare, set, scan, frame, order, end, ui, stats, state: () => ({ ctx: ctx && ctx.state, ready: Object.keys(raw).length + Object.keys(bufs).length, voices: voices.length, engines: engines.size, quiet }), graph: () => ({ ctx, bus }) };
})();
