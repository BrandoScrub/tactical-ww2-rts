/* The match simulation: players, squads, vehicles, buildings, orders, movement, territory, economy, production,
   construction, reinforcement, retreat and the victory-point ticker. Combat lives in combat.js. Runs at a fixed
   20 steps a second and knows nothing about drawing. */
const SIM = (() => {
  const DT = 1 / 20;
  const D = DATA;

  function create(opts) {
    // opts.map: a map definition or a name in MAPS (default MAPS.default). opts.mapSeed: the map's small variations (tree
    // jitter, house paint) apart from the match's dice, so a new match can reuse the painted ground
    const map = MAP.create(opts.mapSeed || opts.seed || 7, opts.map);
    const G = {
      t: 0, seed: opts.seed || 7, mode: opts.mode || 'skirmish', spectate: opts.mode === 'spectate', map, ents: [], byId: new Map(), nextId: 1, projectiles: [], fx: [], events: [], over: null, mines: [],
      players: [], layout: opts.crewLayout || null, rng: U.rng((opts.seed || 7) * 31 + 5),
    };
    // opts.difficulty: a key of DATA.AI_LEVELS for every AI player, or [slot 0's, slot 1's] (tests); left out, 'hard'
    const levelOf = slot => D.AI_LEVELS[Array.isArray(opts.difficulty) ? opts.difficulty[slot] : opts.difficulty] || D.AI_LEVELS.hard;
    const sides = [opts.playerSide || 'us', opts.playerSide === 'de' ? 'us' : 'de'];
    sides.forEach((side, slot) => {
      const F = D.FACTIONS[side];
      const res = opts.mode === 'sandbox' && slot === 0 ? { ...D.ECON.sandboxStart } : { ...D.ECON.start };
      G.players.push({ slot, side, F, name: opts.mode === 'spectate' ? F.name : slot === 0 ? 'You' : 'Enemy', ai: slot === 1 || opts.mode === 'spectate', level: slot === 1 || opts.mode === 'spectate' || Array.isArray(opts.difficulty) ? levelOf(slot) : null, res, income: { mp: 0, mu: 0, fu: 0 },
        pop: 0, popCap: D.ECON.popCap, vp: D.ECON.vpStart, vpHeld: 0, autoReinforce: true, upkeep: 0, groups: {}, built: new Set(), vis: null, alerts: [] });
      const b = map.bases[slot];
      const hq = placeBuilding(G, F.hq, slot, b.hq.x, b.hq.y, 1);
      hq.rally = { x: b.hq.x + (slot ? -14 : 14), y: b.hq.y + (slot ? 14 : -14) };
      const s = spawnSquad(G, F.builder, slot, hq.rally.x, hq.rally.y);
      if (slot === 0) G.players[0].groups[1] = [s.id];
    });
    for (const p of G.players) p.vis = new Uint8Array((map.w / 4) * (map.h / 4));
    updateTerritory(G); FOG.update(G);
    return G;
  }

  /* ---------------- entities ---------------- */
  function addEnt(G, e) { e.id = G.nextId++; G.ents.push(e); G.byId.set(e.id, e); return e; }
  const enemyOf = (G, a, b) => a !== b && a >= 0 && b >= 0;

  function formationOffsets(n, R) {
    const out = [], cols = n <= 3 ? n : n <= 6 ? 3 : 4;
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / cols), col = i % cols, w = Math.min(cols, n - row * cols);
      out.push({ f: -row * 2.4 + (R ? R.range(-.5, .5) : 0), s: (col - (w - 1) / 2) * 2.2 + (R ? R.range(-.5, .5) : 0) });
    }
    return out;
  }

  function spawnSquad(G, defId, owner, x, y) {
    const def = D.SQUADS[defId];
    const sq = { type: 'squad', defId, def, owner, x, y, heading: owner ? Math.PI * .75 : -Math.PI * .25, models: [], path: null, order: { type: 'idle' },
      xp: 0, vet: 0, supp: 0, suppState: 0, lastHit: -99, lastFire: -99, cooldowns: {}, upgrades: new Set(), upgrading: null,
      target: null, buildQueue: [], trail: [], spawnT: G.t, retreating: false, reinforceT: 0, slots: null, camo: false, stillT: 0, maxModels: def.models.length };
    const offs = formationOffsets(def.models.length, G.rng);
    const nav = MAP.navGrids(G.map).inf;
    def.models.forEach((spr, i) => { const p = MAP.nearestOpen(nav, G.map, x + offs[i].s * .7, y + offs[i].f * .7); sq.models.push(makeModel(G, sq, i, p.x, p.y)); });
    sq.offsets = offs;
    if (def.crewWeapon) sq.crew = { state: def.emplaced ? 'deployed' : 'packed', t: 0, heading: sq.heading, x, y };
    addEnt(G, sq); popRecount(G);
    return sq;
  }
  function makeModel(G, sq, i, x, y) {
    const def = sq.def;
    let sprite = def.models[i], weapon = def.weapons[i];
    for (const up of sq.upgrades || []) { const u = (def.upgrades || []).find(q => q.id === up); if (u && u.swap && u.swap.index === i) { sprite = u.swap.sprite; weapon = u.swap.weapon; } }
    return { i, x, y, hp: def.hp + vetHp(sq), maxHp: def.hp + vetHp(sq), alive: true, sprite, weapon: def.crewWeapon && i === 0 ? null : weapon,
      cd: G.rng.range(0, 1.5), aimT: 0, heading: sq.heading, aim: sq.heading, since: 99, deadT: 0, vx: 0, vy: 0, cover: 'none', jx: G.rng.range(-.4, .4), jy: G.rng.range(-.4, .4) };
  }
  function vetHp(e) { const vb = vetBonus(e); return vb.hp || 0; }

  function spawnVehicle(G, defId, owner, x, y, heading) {
    const def = D.VEHICLES[defId];
    const v = { type: 'vehicle', defId, def, owner, x, y, heading: heading == null ? (owner ? Math.PI * .75 : -Math.PI * .25) : heading, turret: 0, speed: 0, hp: def.hp, maxHp: def.hp,
      path: null, order: { type: 'idle' }, xp: 0, vet: 0, weapons: def.weapons.map(w => ({ id: w, cd: G.rng.range(0, 2), since: 99, target: null })),
      lastHit: -99, lastFire: -99, dist: 0, fireT: 99, target: null, spawnT: G.t, wreck: false, reverse: false, stuckT: 0 };
    v.turret = v.heading;
    addEnt(G, v); popRecount(G);
    return v;
  }

  function placeBuilding(G, defId, owner, x, y, built) {
    const def = D.BUILDINGS[defId];
    const b = { type: 'building', defId, def, owner, x, y, w: def.size[0], d: def.size[1], hp: def.hp * Math.max(.1, built), maxHp: def.hp, built, queue: [],
      rally: { x: x + (owner ? -10 : 10), y: y + (owner ? 10 : -10) }, lastHit: -99 };
    addEnt(G, b); stampBuilding(G, b, true);
    if (built >= 1) G.players[owner].built.add(defId);
    return b;
  }
  function stampBuilding(G, b, on) {
    const m = G.map;
    for (let y = Math.floor(b.y - b.d / 2); y < Math.ceil(b.y + b.d / 2); y++) for (let x = Math.floor(b.x - b.w / 2); x < Math.ceil(b.x + b.w / 2); x++) {
      if (x < 0 || y < 0 || x >= m.w || y >= m.h) continue;
      const k = y * m.w + x;
      if (on) m.block[k] |= MAP.BI | MAP.BV | MAP.BL; else m.block[k] = m.static.block[k];
    }
    m.navDirty = true; m.version++;
  }
  function canPlace(G, owner, defId, x, y) {
    const def = D.BUILDINGS[defId], m = G.map;
    for (let yy = Math.floor(y - def.size[1] / 2); yy < Math.ceil(y + def.size[1] / 2); yy++) for (let xx = Math.floor(x - def.size[0] / 2); xx < Math.ceil(x + def.size[0] / 2); xx++) {
      if (xx < 2 || yy < 2 || xx >= m.w - 2 || yy >= m.h - 2) return 'Off the map';
      if (m.block[yy * m.w + xx] & (MAP.BI | MAP.BV)) return 'Something is in the way';
    }
    for (const c of MAP.coversIn(m, x, y, Math.hypot(def.size[0], def.size[1]) / 2)) for (let t = 0; t <= 1; t += .1) { const px = c.ax + (c.bx - c.ax) * t, py = c.ay + (c.by - c.ay) * t; if (Math.abs(px - x) < def.size[0] / 2 + .3 && Math.abs(py - y) < def.size[1] / 2 + .3) return 'Something is in the way'; }
    const S = MAP.sectorAt(m, x, y);
    if (S.owner !== owner || !S.supplied) return 'Build inside your own connected territory';
    for (const p of m.points) if (U.dist2(x, y, p.x, p.y) < (p.radius + 5) ** 2) return 'Too close to a capture point';
    return null;
  }

  /* would a building here wall vehicles off from any of this owner's buildings (the new one included)? used by the AI */
  function sealsBase(G, owner, defId, x, y) {
    const def = D.BUILDINGS[defId], m = G.map, saved = m.block.slice(), savedNav = m.nav, savedDirty = m.navDirty;
    const b = { x, y, w: def.size[0], d: def.size[1] };
    for (let yy = Math.floor(y - b.d / 2); yy < Math.ceil(y + b.d / 2); yy++) for (let xx = Math.floor(x - b.w / 2); xx < Math.ceil(x + b.w / 2); xx++) m.block[yy * m.w + xx] |= MAP.BI | MAP.BV;
    m.navDirty = true;
    const grid = MAP.navGrids(m).veh, reach = MAP.mainRegion(m, true);
    const blds = G.ents.filter(e => e.type === 'building' && !e.dead && e.owner === owner).map(e => ({ x: e.x, y: e.y, w: e.w, d: e.d })).concat([b]);
    let sealed = false;
    for (const B of blds) {
      let out = false;
      for (let a = 0; a < 24 && !out; a++) for (let r = 2; r <= 6 && !out; r += 2) {
        const ang = a / 24 * U.TAU, px = B.x + Math.cos(ang) * (B.w * .5 + r), py = B.y + Math.sin(ang) * (B.d * .5 + r);
        if (MAP.walkable(grid, m, px, py) && reach[(py | 0) * m.w + (px | 0)]) out = true;
      }
      if (!out) { sealed = true; break; }
    }
    m.block.set(saved); m.nav = savedNav; m.navDirty = savedDirty;
    return sealed;
  }

  function popRecount(G) {
    for (const p of G.players) { p.pop = 0; p.upkeep = 0; }
    for (const e of G.ents) {
      if (e.dead || e.type === 'building') continue;
      if (e.owner < 0) continue;
      const P = G.players[e.owner]; P.pop += e.def.pop; P.upkeep += e.def.upkeep * (e.type === 'squad' ? e.models.filter(m => m.alive).length / e.maxModels : 1);
      for (const c of e.cargo || []) { P.pop += c.def.pop; P.upkeep += c.def.upkeep * c.models.filter(m => m.alive).length / c.maxModels; }   // squads riding in a transport
    }
    for (const e of G.ents) if (e.type === 'building') for (const q of e.queue) G.players[e.owner].pop += (D.SQUADS[q.unit] || D.VEHICLES[q.unit]).pop;
  }

  /* ---------------- veterancy ---------------- */
  function vetBonus(e) {
    const out = { acc: 1, rof: 1, rAcc: 1, hp: 0, speed: 1 };
    const tbl = e.def.vetBonus || (e.type === 'vehicle' ? [{ acc: 1.15 }, { acc: 1.25, rof: 1.1 }, { hp: 80, rof: 1.25 }] : [{ rAcc: .9 }, { acc: 1.2 }, { hp: 10, rof: 1.2 }]);
    for (let i = 0; i < (e.vet || 0); i++) { const b = tbl[i] || {}; out.acc *= b.acc || 1; out.rof *= b.rof || 1; out.rAcc *= b.rAcc || 1; out.hp += b.hp || 0; }
    return out;
  }
  function addXp(G, e, xp) {
    if (!e || e.dead || e.type === 'building') return;
    e.xp += xp;
    const th = e.def.vet || [1000, 3000, 6000];
    while (e.vet < 3 && e.xp >= th[e.vet]) {
      e.vet++;
      const vb = vetBonus(e);
      if (e.type === 'vehicle') { const add = (vb.hp || 0) - (e.vetHpGiven || 0); e.maxHp += add; e.hp += add; e.vetHpGiven = vb.hp || 0; }
      else for (const m of e.models) { const nm = e.def.hp + (vb.hp || 0); if (m.alive) m.hp += nm - m.maxHp; m.maxHp = nm; }
      event(G, e.owner, 'vet', e.def.name + ' reached veterancy ' + e.vet, e.x, e.y);
    }
  }

  /* ---------------- events (alert feed) ---------------- */
  function event(G, owner, kind, text, x, y) {
    const P = G.players[owner]; if (!P) return;
    const last = P.alerts[P.alerts.length - 1];
    if (last && last.kind === kind && last.text === text && G.t - last.t < 6) { last.t = G.t; last.x = x; last.y = y; return; }
    P.alerts.push({ kind, text, t: G.t, x, y });
    if (P.alerts.length > 30) P.alerts.shift();
  }

  /* ---------------- orders ---------------- */
  function issue(G, ids, o, queue) {
    const all = ids.map(id => G.byId.get(id)).filter(e => e && !e.dead);
    // Hold fire (CoH3): a standing switch, not an order. It leaves what the unit is doing alone (a retreating or pinned
    // squad can be switched too) and stays until switched off. The unit fires only at a target it is told to attack.
    if (o.type === 'holdFire') { for (const e of all) if (e.type !== 'building') e.holdFire = !!o.on; return; }
    // a retreat cannot be called off (as in CoH3): retreating squads ignore every order until they reach base
    const ents = all.filter(e => !e.retreating || o.type === 'retreat');
    if (!ents.length && all.length) { const r = all[0]; event(G, r.owner, 'error', 'Retreating: orders resume once the squad reaches base', r.x, r.y); return; }
    if (o.type === 'move' || o.type === 'attackMove' || o.type === 'reverse') {
      const units = ents.filter(e => e.type !== 'building'), n = units.length;
      for (const b of ents) if (b.type === 'building') buildingOrder(G, b, o);
      if (!n) return;
      // spread a group round the click so squads don't stack
      const offs = formationOffsets(n, null);
      const cx = units.reduce((a, e) => a + e.x, 0) / n, cy = units.reduce((a, e) => a + e.y, 0) / n;
      const explicit = o.face != null, ang = explicit ? o.face : Math.atan2(o.y - cy, o.x - cx), ca = Math.cos(ang), sa = Math.sin(ang);
      // give each unit the slot that matches where it stands in the group now, so paths do not cross
      // (greedy on the shape: a unit on the left of the group takes a slot on the left of the formation)
      const rel = units.map(e => { const dx = e.x - cx, dy = e.y - cy, sp = e.type === 'vehicle' ? 3.2 : 4.2; return { f: (dx * ca + dy * sa) / sp, s: (-dx * sa + dy * ca) / sp }; });
      const pairs = [];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) pairs.push([(rel[i].f - offs[j].f) ** 2 + (rel[i].s - offs[j].s) ** 2, i, j]);
      pairs.sort((a, b) => a[0] - b[0]);
      const slotOf = new Array(n).fill(-1), taken = new Array(n).fill(false); let left = n;
      for (const [, i, j] of pairs) { if (slotOf[i] >= 0 || taken[j]) continue; slotOf[i] = j; taken[j] = true; if (!--left) break; }
      const nav = MAP.navGrids(G.map);
      units.forEach((e, i) => {
        const of = offs[slotOf[i]], sp = e.type === 'vehicle' ? 3.2 : 4.2;
        let tx = o.x, ty = o.y;
        if (n > 1) {
          // a slot behind a wall or inside a house is pulled back toward the click, not routed round the obstacle
          const grid = e.type === 'vehicle' ? nav.veh : nav.inf, c = MAP.nearestOpen(grid, G.map, o.x, o.y);
          const p = MAP.clearRun(grid, G.map, c.x, c.y, o.x + (ca * of.f - sa * of.s) * sp, o.y + (sa * of.f + ca * of.s) * sp);
          tx = p.x; ty = p.y;
        }
        // sent to a capture point: every slot stays inside its circle, so each squad helps take it
        const P = o.point != null ? G.map.points[o.point] : null;
        if (P) { const d = Math.hypot(tx - P.x, ty - P.y), lim = Math.max(1, P.radius - 1.6); if (d > lim) { tx = P.x + (tx - P.x) * lim / d; ty = P.y + (ty - P.y) * lim / d; } const grid = e.type === 'vehicle' ? nav.veh : nav.inf; if (!MAP.walkable(grid, G.map, tx, ty)) { const q = MAP.nearestOpen(grid, G.map, tx, ty); tx = q.x; ty = q.y; } }
        orderEnt(G, e, { ...o, x: tx, y: ty, face: explicit ? ang : Math.atan2(ty - e.y, tx - e.x), faceSet: explicit }, queue);
      });
      return;
    }
    if (o.type === 'build') {
      // one squad places it and pays; any other selected builders join the same job
      const builders = ents.filter(e => e.type === 'squad' && e.def.builder);
      if (!builders.length) return;
      orderEnt(G, builders[0], o, queue);
      const jobs = builders[0].buildQueue || [];
      if (!queue) for (const b of builders.slice(1)) if (jobs.length) { b.buildQueue = jobs.map(j => ({ ...j })); b.order = { type: 'build' }; b.path = null; b.slots = null; b.retreating = false; }
      return;
    }
    for (const e of ents) orderEnt(G, e, o, queue);
  }
  /* what an emplacement (a gun in its pit) still takes: fire orders, its barrage, a new facing, stop */
  const EMPLACED_ORDERS = new Set(['attack', 'ability', 'setup', 'stop']);
  function orderEnt(G, e, o, queue) {
    if (e.type === 'building') return buildingOrder(G, e, o);
    if (e.type === 'squad' && e.def.emplaced && !EMPLACED_ORDERS.has(o.type)) { if (o.type !== 'move' && o.type !== 'attackMove') event(G, e.owner, 'error', 'An emplacement cannot move', e.x, e.y); return; }
    if (e.type === 'squad' && e.def.emplaced && o.type === 'setup' && e.def.bunkerGun) return;   // fixed in its slit
    // a howitzer told to attack something shells it (it only fires by barrage)
    if (e.type === 'squad' && e.def.emplaced && o.type === 'attack' && (e.def.abilities || []).length) { const t = o.house != null ? G.map.houses[o.house] : G.byId.get(o.target); if (t) o = { type: 'ability', id: e.def.abilities[0], x: t.x, y: t.y }; }
    if (e.retreating) return;   // already on its way back; see issue()
    // Shift (or the Queue button on touch): a builder places a queued building or defence at once and pays for it, as in
    // CoH3, and works through the jobs in order; any other order waits its turn behind what the unit is doing now
    if (queue && o.type === 'build' && e.type === 'squad' && e.def.builder) {
      const jobs = placeBuild(G, e, o); if (!jobs) return;
      if (e.order.type === 'build' && !(e.queue && e.queue.length)) e.buildQueue.push(...jobs);
      else if (busy(e)) pushQueue(G, e, { type: 'jobs', jobs });
      else beginJobs(e, jobs);
      return;
    }
    if (queue && QUEUEABLE.has(o.type) && busy(e)) { pushQueue(G, e, o); return; }
    if (!o.fromQueue) e.queue = [];
    if (e.type === 'squad' && e.models.some(m => m.alive) && isPinned(e) && o.type !== 'retreat') return;   // pinned squads only retreat
    // a garrisoned squad steps out for anything that takes it elsewhere; it fires from the windows for attack orders
    if (e.type === 'squad' && e.garrison != null && ['move', 'attackMove', 'retreat', 'build', 'repair', 'jobs', 'defuse'].includes(o.type)) leaveHouse(G, e, o.x, o.y);
    if (e.type === 'squad' && e.garrison != null && o.type === 'ability' && D.ABILITIES[o.id] && D.ABILITIES[o.id].target === 'vehicle') leaveHouse(G, e, o.x, o.y);
    if (e.type === 'squad' && e.garrison != null && o.type === 'ability' && D.ABILITIES[o.id] && D.ABILITIES[o.id].shots && !e.def.emplaced) leaveHouse(G, e, o.x, o.y);
    switch (o.type) {
      case 'garrison': if (canGarrison(e)) orderGarrison(G, e, G.map.houses[o.house]); break;
      case 'pickup': orderPickup(G, e, dropById(G, o.drop)); break;
      case 'recrew': { const v = G.byId.get(o.target); if (v && v.type === 'vehicle' && v.owner < 0 && canPickUp(e)) { if (e.garrison != null) leaveHouse(G, e, v.x, v.y); e.order = { type: 'recrew', target: v.id }; e.forceTarget = null; e.slots = null; setPath(G, e, v.x, v.y); } break; }
      case 'unload': if (e.type === 'squad' && e.garrison != null) { leaveHouse(G, e, o.x, o.y); e.order = { type: 'idle' }; } else if (e.type === 'vehicle') orderUnload(G, e, o); break;
      case 'board': { const v = G.byId.get(o.target); if (canBoard(e, v, true)) orderBoard(G, e, v); else if (e.type === 'squad' && v) event(G, e.owner, 'error', boardBlock(e, v), v.x, v.y); break; }
      case 'stop': e.order = { type: 'idle' }; e.path = null; e.target = null; e.retreating = false; e.forceTarget = null; e.forceHouse = null; e.autoRev = false; e.faceTo = null; break;
      case 'move': case 'attackMove': case 'reverse':
        if (e.type === 'vehicle') e.unloadAt = null;
        if (e.type === 'vehicle' && e.crit && e.crit.engine === 2) { event(G, e.owner, 'error', e.def.name + ' is immobilised: repair it first', e.x, e.y); return; }
        // a team weapon told to go where it already stands just turns to face the new way
        if (e.crew && e.crew.state !== 'packed' && Math.hypot(o.x - e.crew.x, o.y - e.crew.y) < 3) { if (o.face != null && Math.abs(U.angNorm(o.face - e.crew.heading)) > .3) setup(G, e, o.face); return; }
        e.retreating = false; e.forceTarget = null; e.forceHouse = null;
        if (o.type === 'attackMove') e.holdFire = false;   // own choice: an attack-move is an order to fight, so it lifts hold fire
        e.order = { type: o.type, x: o.x, y: o.y, face: o.face, faceSet: o.faceSet };
        // a squad standing still starts from where its men are, not from an anchor that lagged behind them
        if (e.type === 'squad' && !e.moving && !(e.crew && e.crew.state !== 'packed')) {
          const al = e.models.filter(m => m.alive);
          if (al.length) { const mx = al.reduce((a, m) => a + m.x, 0) / al.length, my = al.reduce((a, m) => a + m.y, 0) / al.length; if (MAP.walkable(MAP.navGrids(G.map).inf, G.map, mx, my)) { e.x = mx; e.y = my; } }
        }
        setPath(G, e, o.x, o.y);
        if (e.type === 'vehicle') {
          e.faceTo = null;
          // CoH: a short move to a spot behind the vehicle backs up instead of turning round
          const d = Math.hypot(o.x - e.x, o.y - e.y), off = Math.abs(U.angNorm(Math.atan2(o.y - e.y, o.x - e.x) - e.heading));
          e.autoRev = o.type === 'move' && d < 16 && off > 2.2 && e.path && e.path.length === 1;
        }
        if (e.crew && e.crew.state !== 'packed') teardown(G, e);
        if (e.type === 'squad') e.slots = null;
        if (e.buildQueue && e.buildQueue.length && !o.keepBuild) e.buildQueue = [];
        break;
      case 'attack': {
        if (o.house != null) { const h = G.map.houses[o.house]; if (!h || h.dead || h.owner === e.owner) return; e.retreating = false; e.forceTarget = null; e.forceHouse = h.id; e.order = { type: 'attack', house: h.id }; e.path = null; e.slots = null; if (e.type === 'squad') e.buildQueue = []; break; }
        const t = G.byId.get(o.target); if (!t) return;
        e.retreating = false; e.forceTarget = t.id; e.order = { type: e.garrison != null ? 'idle' : 'attack', target: t.id }; e.path = null; e.slots = null;
        if (e.type === 'squad') e.buildQueue = [];
        break;
      }
      case 'retreat': if (e.type === 'squad' && e.def.emplaced) break; if (e.type === 'squad') retreat(G, e); else { const hq = hqOf(G, e.owner); if (hq) orderEnt(G, e, { type: 'move', x: hq.rally.x, y: hq.rally.y }); } break;
      case 'build': if (e.type === 'squad' && e.def.builder) startBuild(G, e, o); break;
      case 'jobs': if (e.type === 'squad' && e.def.builder) beginJobs(e, o.jobs.slice()); break;
      case 'repair': if (e.type === 'squad' && e.def.builder) { e.order = { type: 'repair', target: o.target, house: o.house }; e.path = null; e.buildQueue = []; } break;
      case 'ability': useAbility(G, e, o); break;
      case 'upgrade': if (e.type === 'vehicle') convertVehicle(G, e, o.id); else upgradeSquad(G, e, o.id); break;
      case 'setup': if (e.crew) { e.order = { type: 'idle' }; e.path = null; if (e.def.emplaced) { e.crew.heading = o.heading; e.pitHead = null; } else setup(G, e, o.heading); } break;
      case 'convert': if (e.type === 'squad' && e.def.builder) orderConvert(G, e, o); break;
      case 'defuse': orderDefuse(G, e, o); break;
    }
  }
  /* ---------------- queued orders ---------------- */
  const QUEUEABLE = new Set(['move', 'attackMove', 'reverse', 'attack', 'garrison', 'unload', 'board', 'pickup', 'recrew', 'repair', 'ability', 'jobs', 'convert', 'defuse']);
  /* doing something: walking, fighting a target, building, or with orders already waiting */
  function busy(e) { return e.order.type !== 'idle' || !!(e.path && e.path.length) || !!(e.buildQueue && e.buildQueue.length) || !!(e.queue && e.queue.length); }
  /* a queued order keeps a map position (drawn as a waypoint) even when it names a target, a house or a job */
  function pushQueue(G, e, o) {
    const q = { ...o, fromQueue: true };
    if (q.x == null) {
      const at = o.type === 'board' ? G.byId.get(o.target) : o.type === 'garrison' || o.type === 'convert' || ((o.type === 'repair' || o.type === 'attack') && o.house != null) ? G.map.houses[o.house] : o.type === 'pickup' ? dropById(G, o.drop) : o.type === 'defuse' ? (G.mines || [])[o.mine] : o.type === 'jobs' ? jobPos(G, o.jobs[0]) : o.target != null ? G.byId.get(o.target) : null;
      if (at) { q.x = at.x; q.y = at.y; }
    }
    e.queue = e.queue || [];
    if (e.queue.length < 16) e.queue.push(q);
  }
  function jobPos(G, j) {
    if (!j) return null;
    const t = j.kind === 'building' ? G.byId.get(j.id) : j.kind === 'pit' ? G.map.houses[j.id] : j.kind === 'mine' ? (G.mines || [])[j.id] : G.map.covers[j.id];
    return !t ? null : j.kind === 'cover' ? { x: (t.ax + t.bx) / 2, y: (t.ay + t.by) / 2 } : { x: t.x, y: t.y };
  }
  /* the next waiting order: run it, the rest stay queued behind it */
  function nextQueued(G, e) {
    const rest = e.queue; e.queue = [];
    const n = rest.shift();
    orderEnt(G, e, n, false);
    e.queue = (e.queue || []).concat(rest);
  }
  function readyForNext(e) {
    if (e.retreating || e.order.type !== 'idle' || (e.path && e.path.length) || (e.buildQueue && e.buildQueue.length)) return false;
    if (e.type === 'squad' && isPinned(e)) return false;
    return true;
  }
  function setPath(G, e, x, y) {
    const veh = e.type === 'vehicle';
    // an AI side's infantry walk round the danger it can see (AI.threatLayer, rebuilt each second; not the player's: CoH3
    // squads go where they are sent)
    const T = !veh && e.type === 'squad' && G.threat && G.threat[e.owner];
    e.path = MAP.findPath(G.map, e.x, e.y, x, y, veh, T && G.t - T.t < 3 ? T : null); e.pathVer = G.map.version; e.trail = [];
  }
  function hqOf(G, owner) { return G.ents.find(b => b.type === 'building' && b.owner === owner && b.def.retreat && !b.dead); }

  function retreat(G, sq) {
    const hq = hqOf(G, sq.owner); if (!hq) return;
    if (sq.garrison != null) leaveHouse(G, sq, hq.x, hq.y);
    sq.retreating = true; sq.forceTarget = null; sq.buildQueue = [];
    sq.order = { type: 'retreat', x: hq.x + (sq.owner ? -9 : 9), y: hq.y + (sq.owner ? 9 : -9) };
    if (sq.crew) { sq.crew.state = 'packed'; }
    setPath(G, sq, sq.order.x, sq.order.y); sq.slots = null;
    event(G, sq.owner, 'retreat', sq.def.name + ' retreating', sq.x, sq.y);
  }

  /* ---------------- team weapon set-up ---------------- */
  /* the crew weapon: an upgrade with a `gun` replaces it (the M1919 team's .50 cal) */
  function weaponOf(sq) {
    if (!sq.def.crewWeapon) return null;
    const up = sq.upgrades && sq.upgrades.size && sq.def.upgrades ? sq.def.upgrades.find(u => u.gun && sq.upgrades.has(u.id)) : null;
    return D.W[up ? up.gun : sq.def.weapons[0]];
  }
  function setup(G, sq, heading) {
    const w = weaponOf(sq); if (!w) return;
    sq.crew.state = 'setting'; sq.crew.t = w.setup || 2.5; sq.crew.heading = heading == null ? sq.heading : heading;
    sq.crew.x = sq.x; sq.crew.y = sq.y; sq.slots = null;
  }
  function teardown(G, sq) {
    const w = weaponOf(sq); if (!w || sq.crew.state === 'tearing' || sq.crew.state === 'packed') return;   // a new order must not restart the pack-up
    sq.crew.state = 'tearing'; sq.crew.t = w.teardown || 1.8;
  }
  const crewReady = sq => !sq.crew || sq.crew.state === 'deployed';

  /* ---------------- buildings: production, rally ---------------- */
  function canAfford(P, cost) { return (P.res.mp >= (cost.mp || 0)) && (P.res.mu >= (cost.mu || 0)) && (P.res.fu >= (cost.fu || 0)); }
  function pay(P, cost, sign = 1) { P.res.mp -= sign * (cost.mp || 0); P.res.mu -= sign * (cost.mu || 0); P.res.fu -= sign * (cost.fu || 0); }
  function unitDef(id) { return D.SQUADS[id] || D.VEHICLES[id]; }
  function prodBlock(G, b, unit) {
    const P = G.players[b.owner], u = unitDef(unit);
    if (b.built < 1) return 'Under construction';
    if (!canAfford(P, u.cost)) return 'Not enough resources';
    if (P.pop + u.pop > P.popCap) return 'Population cap reached';
    if (b.queue.length >= 5) return 'Queue full';
    return null;
  }
  function buildingOrder(G, b, o) {
    const P = G.players[b.owner];
    if (o.type === 'produce') {
      if (prodBlock(G, b, o.unit)) return;
      const u = unitDef(o.unit); pay(P, u.cost); b.queue.push({ unit: o.unit, t: 0, total: u.time }); popRecount(G);
    } else if (o.type === 'cancel') {
      const q = b.queue[o.index]; if (!q) return; pay(P, unitDef(q.unit).cost, -1); b.queue.splice(o.index, 1); popRecount(G);
    } else if (o.type === 'rally' || o.type === 'move') { b.rally = { x: o.x, y: o.y }; }
    else if (o.type === 'construct' && b.def.retreat) constructFromHq(G, b, o);
    else if (o.type === 'upgrade') upgradeBuilding(G, b, o.id);
  }
  /* a building's own upgrade (the Wehrmacht HQ's Medical Station): paid at once, researched while it keeps producing */
  function buildingUpgradeBlock(G, b, id) {
    const U2 = D.HEAL.hqUpgrades[id], P = G.players[b.owner];
    if (!U2 || !(b.def.upgrades || []).includes(id)) return 'Not here';
    if (b.upgrades && b.upgrades.has(id)) return 'Done';
    if (b.upgrading) return 'Researching';
    if (b.built < 1) return 'Under construction';
    if (!canAfford(P, U2.cost)) return 'Not enough resources';
    return null;
  }
  function upgradeBuilding(G, b, id) {
    if (buildingUpgradeBlock(G, b, id)) return;
    const U2 = D.HEAL.hqUpgrades[id]; pay(G.players[b.owner], U2.cost);
    b.upgrading = { id, t: 0, total: U2.time };
  }
  /* Base buildings are ordered from the HQ (CoH3): placed, paid for, and they raise themselves over their build time.
     Engineers and Pioneers do not build them (they build field defences and repair). */
  function constructFromHq(G, hq, o) {
    const P = G.players[hq.owner], def = D.BUILDINGS[o.what];
    if (!def || def.side !== P.side || !(P.F.buildings.includes(o.what) || (P.F.support || []).includes(o.what))) return;
    const why = canPlace(G, hq.owner, o.what, o.x, o.y) || buildReqMissing(G, hq.owner, o.what) || (!canAfford(P, def.cost) ? 'Not enough resources' : null);
    if (why) { event(G, hq.owner, 'error', why, o.x, o.y); return; }
    pay(P, def.cost);
    const b = placeBuilding(G, o.what, hq.owner, o.x, o.y, 0); b.hp = def.hp * .1;
    // anyone standing on the plot steps off it
    const nav = MAP.navGrids(G.map).inf;
    for (const e of G.ents) if (e.type === 'squad' && !e.dead && e.garrison == null) for (const m of e.models) if (m.alive && Math.abs(m.x - b.x) < b.w / 2 + .3 && Math.abs(m.y - b.y) < b.d / 2 + .3) { const q = MAP.nearestOpen(nav, G.map, m.x, m.y); m.x = q.x; m.y = q.y; m.spath = null; }
    event(G, hq.owner, 'built', def.name + ' under construction', o.x, o.y);
  }
  function stepBuildings(G, dt) {
    for (const b of G.ents) {
      if (b.type !== 'building' || b.dead) continue;
      if (b.built < 1) {
        // raising itself: full in its build time
        b.built = Math.min(1, b.built + dt / b.def.time); b.hp = Math.min(b.maxHp, b.hp + b.maxHp * .9 * dt / b.def.time);
        if (b.built >= 1) { G.players[b.owner].built.add(b.defId); event(G, b.owner, 'built', b.def.name + ' complete', b.x, b.y); }
        continue;
      }
      if (b.upgrading) {
        b.upgrading.t += dt;
        if (b.upgrading.t >= b.upgrading.total) { (b.upgrades = b.upgrades || new Set()).add(b.upgrading.id); event(G, b.owner, 'upgrade', D.HEAL.hqUpgrades[b.upgrading.id].name + ' ready', b.x, b.y); b.upgrading = null; }
      }
      const q = b.queue[0]; if (!q) continue;
      q.t += dt;
      if (q.t >= q.total) {
        b.queue.shift();
        const ang = Math.atan2(b.rally.y - b.y, b.rally.x - b.x);
        const sx = b.x + Math.cos(ang) * (b.w * .5 + 2), sy = b.y + Math.sin(ang) * (b.d * .5 + 2);
        const isV = !D.SQUADS[q.unit], nav = MAP.navGrids(G.map);
        const p = MAP.nearestOpen(isV ? nav.veh : nav.inf, G.map, sx, sy, MAP.mainRegion(G.map, isV));   // ground a vehicle can use, joined to the battlefield
        const e = isV ? spawnVehicle(G, q.unit, b.owner, p.x, p.y, ang) : spawnSquad(G, q.unit, b.owner, p.x, p.y);
        orderEnt(G, e, { type: 'move', x: b.rally.x + G.rng.range(-3, 3), y: b.rally.y + G.rng.range(-3, 3) });
        event(G, b.owner, 'ready', e.def.name + ' ready', e.x, e.y);
        popRecount(G);
      }
    }
  }

  /* ---------------- construction ---------------- */
  /* o: {type:'build', what: building id | defence id, x, y, x2, y2} */
  function startBuild(G, sq, o) {
    const jobs = placeBuild(G, sq, o);
    if (jobs) beginJobs(sq, jobs);
  }
  function beginJobs(sq, jobs) { sq.buildQueue = jobs; sq.order = { type: 'build' }; sq.path = null; sq.slots = null; sq.retreating = false; }
  /* lay out (and pay for) a building, fighting position or defence line; returns the squad's jobs, or null with the reason as an alert */
  function placeBuild(G, sq, o) {
    const P = G.players[sq.owner];
    if (D.BUILDINGS[o.what]) { event(G, sq.owner, 'error', 'Base buildings are ordered from the HQ', o.x, o.y); return null; }
    else if (D.MINES[o.what]) {
      const def = D.MINES[o.what];
      if (!(sq.def.mines || []).includes(o.what)) { event(G, sq.owner, 'error', 'This squad cannot lay that mine', o.x, o.y); return null; }
      const old = (G.mines || []).find(m => m.alive && m.built < 1 && m.owner === sq.owner && m.defId === o.what && Math.hypot(m.x - o.x, m.y - o.y) < 1.5);
      if (old) return [{ kind: 'mine', id: old.id }];
      const why = canMine(G, sq.owner, o.what, o.x, o.y); if (why) { event(G, sq.owner, 'error', why, o.x, o.y); return null; }
      if (!canAfford(P, def.cost)) { event(G, sq.owner, 'error', 'Not enough munitions', o.x, o.y); return null; }
      pay(P, def.cost);
      const mn = { id: G.mines.length, defId: o.what, x: o.x, y: o.y, owner: sq.owner, built: 0, alive: true, seen: [false, false], by: sq.id, w: 1, d: 1 };
      mn.seen[sq.owner] = true;
      G.mines.push(mn);
      return [{ kind: 'mine', id: mn.id }];
    }
    else if (D.DEFENCES[o.what] && D.DEFENCES[o.what].point) {
      const def = D.DEFENCES[o.what];
      // an unfinished one of ours here (its diggers retreated or died): pick the work up again, nothing more to pay.
      // Without this a half-dug position could never be finished: it stayed a faded ring that blocked the ground.
      const old = unfinishedPit(G, sq.owner, o.x, o.y, o.what);
      if (old) return [{ kind: 'pit', id: old.id }];
      const why = canPit(G, sq.owner, o.what, o.x, o.y); if (why) { event(G, sq.owner, 'error', why, o.x, o.y); return null; }
      if (!canAfford(P, def.cost)) { event(G, sq.owner, 'error', 'Not enough resources', o.x, o.y); return null; }
      pay(P, def.cost);
      // a cache goes on the point's flag
      const pt = def.cache ? cachePoint(G, o.x, o.y) : null; if (pt) { o = { ...o, x: pt.x, y: pt.y }; }
      const foe = hqOf(G, 1 - sq.owner), face = o.face != null ? o.face : foe ? Math.atan2(foe.y - o.y, foe.x - o.x) : sq.heading;
      const h = G.map.addPit(o.x, o.y, { ...def, id: o.what }, sq.owner, face);
      if (pt) { h.point = pt.id; pt.cache = h.id; }
      // anyone standing where it is dug steps out of the way
      const nav = MAP.navGrids(G.map).inf;
      for (const e of G.ents) if (e.type === 'squad' && !e.dead && e.garrison == null) for (const m of e.models) if (m.alive && Math.hypot(m.x - h.x, m.y - h.y) < h.w / 2 + .2) { const q = MAP.nearestOpen(nav, G.map, m.x, m.y); m.x = q.x; m.y = q.y; m.spath = null; }
      return [{ kind: 'pit', id: h.id }];
    } else if (D.DEFENCES[o.what]) {
      const def = D.DEFENCES[o.what];
      const x2 = o.x2 == null ? o.x + Math.cos(sq.heading + Math.PI / 2) * def.len : o.x2, y2 = o.y2 == null ? o.y + Math.sin(sq.heading + Math.PI / 2) * def.len : o.y2;
      const secs = lineSections(G, o.what, o.x, o.y, x2, y2), jobs = [];
      for (const s of secs) {
        if (s.err) continue;                                 // a section that would go through a house or on top of other cover is left out
        const c = G.map.addCover(o.what, s.ax, s.ay, s.bx, s.by, { cover: def.cover, blocksV: def.blocksVehicles, blocksI: false, hp: def.hp, owner: sq.owner, built: 0 });
        c.blocksIWhenBuilt = def.blocksInfantry; c.buildTime = def.time;
        jobs.push({ kind: 'cover', id: c.id });
      }
      if (!jobs.length) { event(G, sq.owner, 'error', secs[0] ? secs[0].err : 'Something is in the way', o.x, o.y); return null; }
      return jobs;
    }
    return null;
  }
  /* A defence line laid from (x, y) to (x2, y2), cut into sections of the defence's length; each section carries err when
     it can't go there: off the map, through a house, a fighting position or a base building, or on top of standing cover
     (a wall, hedge, sandbags, wire, tank traps, a wreck). Its two ends may touch other cover, so a line can be extended
     or a gap in one re-laid. Without this, lines stacked on walls, points' sandbags and each other. */
  function lineSections(G, what, x, y, x2, y2) {
    const def = D.DEFENCES[what], L = Math.hypot(x2 - x, y2 - y), n = Math.max(1, Math.round(L / def.len)), out = [];
    for (let i = 0; i < n; i++) {
      const ax = x + (x2 - x) * i / n, ay = y + (y2 - y) * i / n, bx = x + (x2 - x) * (i + 1) / n, by = y + (y2 - y) * (i + 1) / n;
      out.push({ ax, ay, bx, by, err: sectionBlocked(G, ax, ay, bx, by) });
    }
    return out;
  }
  const COVER_GAP = .5;                                    // metres a new section keeps from standing cover, ends excepted
  function sectionBlocked(G, ax, ay, bx, by) {
    const m = G.map, L = Math.hypot(bx - ax, by - ay), k = Math.max(2, Math.ceil(L * 2));
    for (let i = 0; i <= k; i++) {
      const x = ax + (bx - ax) * i / k, y = ay + (by - ay) * i / k;
      if (x < 2 || y < 2 || x > m.w - 2 || y > m.h - 2) return 'Off the map';
      if (MAP.houseAt(m, x, y, .3)) return 'Something is in the way';
      for (const b of G.ents) if (b.type === 'building' && !b.dead && Math.abs(b.x - x) < b.w / 2 + .3 && Math.abs(b.y - y) < b.d / 2 + .3) return 'Something is in the way';
      if (i > 0 && i < k && MAP.coversIn(m, x, y, COVER_GAP).length) return 'There is cover here already';
    }
    return null;
  }
  /* is there standing cover (a wall, hedge, sandbags, wire, ...) within r of (x, y)? */
  const coverOn = (G, x, y, r) => MAP.coversIn(G.map, x, y, r).length > 0;
  /* where a fighting position can go: the faction's own kind, on open ground, clear of houses and other positions */
  function unfinishedPit(G, owner, x, y, id) {
    return G.map.houses.find(h => h.pit && !h.dead && h.built < 1 && h.owner === owner && (!id || h.defId === id) && Math.hypot(h.x - x, h.y - y) < h.w) || null;
  }
  /* the capture point a cache at (x, y) would go on: the one whose circle it is in */
  function cachePoint(G, x, y) { return G.map.points.find(p => U.dist2(p.x, p.y, x, y) < p.radius * p.radius) || null; }
  const liveCache = (G, p) => { const h = p.cache != null ? G.map.houses[p.cache] : null; return h && !h.dead ? h : null; };
  function canPit(G, owner, id, x, y) {
    const def = D.DEFENCES[id]; if (!def || !def.point) return 'Unknown';
    if (def.side !== G.players[owner].side) return 'Not this army';
    if (def.req && !G.players[owner].built.has(def.req)) return 'Requires ' + D.BUILDINGS[def.req].name;
    if (def.cache) {
      const p = cachePoint(G, x, y);
      if (!p) return 'Place it on a capture point';
      if (p.owner !== owner) return 'Capture the point first';
      if (liveCache(G, p)) return 'This point already has a cache';
      if (p.type === 'victory') return 'Victory points give no resources';
      x = p.x; y = p.y;
    }
    const m = G.map, r = def.size / 2 + .3, nav = MAP.navGrids(m).inf;
    if (x < r || y < r || x > m.w - r || y > m.h - r) return 'Off the map';
    for (const h of m.houses) if (!h.dead && Math.abs(h.x - x) < (h.w + def.size) / 2 + .6 && Math.abs(h.y - y) < (h.d + def.size) / 2 + .6) return 'Too close to a building';
    for (const b of G.ents) if (b.type === 'building' && !b.dead && Math.abs(b.x - x) < b.w / 2 + r + 1 && Math.abs(b.y - y) < b.d / 2 + r + 1) return 'Too close to a building';
    for (let a = 0; a < 8; a++) { const px = x + Math.cos(a * Math.PI / 4) * r * .8, py = y + Math.sin(a * Math.PI / 4) * r * .8; if (!MAP.walkable(nav, m, px, py)) return 'Ground not clear'; }
    if (!MAP.walkable(nav, m, x, y)) return 'Ground not clear';
    if (coverOn(G, x, y, def.size / 2 + .2)) return 'There is cover here already';   // walls, hedges and sandbags don't block men, so walkable missed them
    return null;
  }
  function buildReqMissing(G, owner, id) {
    const def = D.BUILDINGS[id], P = G.players[owner];
    for (const r of def.req || []) {
      if (Array.isArray(r)) { if (!r.some(x => P.built.has(x))) return 'Requires ' + r.map(x => D.BUILDINGS[x].name).join(' or '); }
      else if (!P.built.has(r)) return 'Requires ' + D.BUILDINGS[r].name;
    }
    const exists = !def.support && G.ents.some(b => b.type === 'building' && b.owner === owner && b.defId === id && !b.dead);
    if (exists) return 'Already built';
    return null;
  }
  function stepBuild(G, sq, dt) {
    while (sq.buildQueue.length) {
      const job = sq.buildQueue[0];
      const pit = job.kind === 'pit', mine = job.kind === 'mine', boxy = job.kind === 'building' || pit || mine;
      const tgt = job.kind === 'building' ? G.byId.get(job.id) : pit ? G.map.houses[job.id] : mine ? G.mines[job.id] : G.map.covers[job.id];
      if (!tgt || tgt.dead || tgt.alive === false || tgt.built >= 1) { sq.buildQueue.shift(); continue; }
      // stand next to it
      const px = boxy ? tgt.x : (tgt.ax + tgt.bx) / 2, py = boxy ? tgt.y : (tgt.ay + tgt.by) / 2;
      const reach = mine ? 3 : boxy ? Math.max(tgt.w, tgt.d) / 2 + 3 : 3.5;
      const d = Math.hypot(sq.x - px, sq.y - py);
      // walk in to `reach`, keep working out to reach + 3 m: with one threshold the squad's anchor, drifting toward its
      // men, crossed it back and forth and the engineers flickered between walking and building
      if (d > reach + (sq.building ? 3 : 0)) {
        sq.building = false;
        // a job it cannot reach for 20 s is dropped (the building or wall stays, another squad can finish it)
        // (time spent walking toward it doesn't count: a cache on a far point is a long walk, not an unreachable job)
        sq.reachT = sq.moving && sq.path && sq.path.length ? 0 : (sq.reachT || 0) + dt; if (sq.reachT > 20) { sq.reachT = 0; sq.buildQueue.shift(); event(G, sq.owner, 'error', 'Engineers cannot reach the construction site', px, py); continue; }
        if (!sq.path || !sq.path.length) { const side = boxy ? nearEdge(sq, tgt) : { x: px - Math.sin(Math.atan2(tgt.by - tgt.ay, tgt.bx - tgt.ax)) * 1.6, y: py + Math.cos(Math.atan2(tgt.by - tgt.ay, tgt.bx - tgt.ax)) * 1.6 }; setPath(G, sq, side.x, side.y); } return true; }
      sq.path = null; sq.building = true; sq.buildAt = { x: px, y: py }; sq.reachT = 0;
      setWork(sq, pit || mine ? { kind: 'ring', x: tgt.x, y: tgt.y, r: tgt.w / 2 } : job.kind === 'building' ? { kind: 'box', x: tgt.x, y: tgt.y, hw: tgt.w / 2, hd: tgt.d / 2 } : { kind: 'seg', ax: tgt.ax, ay: tgt.ay, bx: tgt.bx, by: tgt.by, x: px, y: py });
      const vb = sq.vet >= 2 ? 1.35 : 1, rate = dt * vb * Math.max(.4, sq.models.filter(m => m.alive).length / sq.maxModels);
      if (mine) {
        tgt.built = Math.min(1, tgt.built + rate / D.MINES[tgt.defId].time);
        if (tgt.built >= 1) event(G, sq.owner, 'built', D.MINES[tgt.defId].name + ' laid', tgt.x, tgt.y);
      } else if (pit) {
        const def = D.DEFENCES[tgt.defId];
        tgt.built = Math.min(1, tgt.built + rate / def.time); tgt.hp = Math.min(tgt.maxHp, tgt.hp + tgt.maxHp * .9 * rate / def.time);
        if (tgt.built >= 1) { event(G, sq.owner, 'built', def.name + ' complete', tgt.x, tgt.y); pitDone(G, tgt); }
      } else if (job.kind === 'building') {
        tgt.built = Math.min(1, tgt.built + rate / tgt.def.time); tgt.hp = Math.min(tgt.maxHp, tgt.hp + tgt.maxHp * .9 * rate / tgt.def.time);
        if (tgt.built >= 1) { G.players[tgt.owner].built.add(tgt.defId); event(G, tgt.owner, 'built', tgt.def.name + ' complete', tgt.x, tgt.y); }
      } else {
        tgt.built = Math.min(1, tgt.built + rate / tgt.buildTime);
        if (tgt.built >= 1 && tgt.blocksIWhenBuilt) { tgt.blocksI = true; MAP.stampCover(G.map, tgt, true); }
      }
      return true;
    }
    sq.building = false;
    return false;
  }
  /* a field work just finished: a gun pit gets its gun and crew */
  function pitDone(G, h) {
    const def = D.DEFENCES[h.defId];
    if (def.emplacement) manEmplacement(G, h, def.emplacement);
  }
  function manEmplacement(G, h, unit) {
    const sq = spawnSquad(G, unit, h.owner, h.x, h.y);
    sq.heading = h.face; sq.crew.heading = h.face; sq.crew.x = h.x; sq.crew.y = h.y;
    enterHouse(G, sq, h, true); h.gun = sq.id;
    popRecount(G);
    return sq;
  }
  /* ---------------- Concrete Bunker conversions (D.BUNKER): a Pioneer squad fits one on site ---------------- */
  function orderConvert(G, sq, o) {
    const h = G.map.houses[o.house], U2 = D.BUNKER[o.role], P = G.players[sq.owner];
    if (!h || h.dead || !h.bunker || h.owner !== sq.owner || !U2) { event(G, sq.owner, 'error', 'Pick one of your Concrete Bunkers', o.x || sq.x, o.y || sq.y); return; }
    if (h.built < 1) { event(G, sq.owner, 'error', 'Finish the bunker first', h.x, h.y); return; }
    if (h.role) { event(G, sq.owner, 'error', 'Already a ' + D.BUNKER[h.role].name, h.x, h.y); return; }
    if (!(h.converting && h.converting.role === o.role)) {
      if (h.converting) { event(G, sq.owner, 'error', 'Already being made a ' + D.BUNKER[h.converting.role].name, h.x, h.y); return; }
      if (!canAfford(P, U2.cost)) { event(G, sq.owner, 'error', 'Not enough munitions', h.x, h.y); return; }
      pay(P, U2.cost); h.converting = { role: o.role, t: 0 };
    }
    if (sq.garrison != null) leaveHouse(G, sq, h.x, h.y);
    sq.order = { type: 'convert', house: h.id }; sq.path = null; sq.slots = null; sq.buildQueue = [];
  }
  function stepConvert(G, sq, dt) {
    const h = G.map.houses[sq.order.house];
    if (!h || h.dead || !h.converting) { sq.order = { type: 'idle' }; sq.building = false; return; }
    const d = Math.hypot(sq.x - h.x, sq.y - h.y) - h.w / 2;
    if (d > (sq.building ? 7 : 4)) { if (!sq.path || !sq.path.length || sq.repathT < G.t) { const p = nearEdge(sq, h); setPath(G, sq, p.x, p.y); sq.repathT = G.t + 2; } sq.building = false; return; }
    sq.path = null; sq.building = true; sq.buildAt = { x: h.x, y: h.y };
    setWork(sq, { kind: 'ring', x: h.x, y: h.y, r: h.w / 2 });
    const U2 = D.BUNKER[h.converting.role];
    h.converting.t += dt * Math.max(.4, sq.models.filter(m => m.alive).length / sq.maxModels);
    if (h.converting.t < U2.time) return;
    const role = h.converting.role; h.converting = null; h.role = role; h.noGarrison = true;
    const occ = h.occ != null ? G.byId.get(h.occ) : null;
    if (occ && !occ.dead) leaveHouse(G, occ, h.x - Math.cos(h.face) * 5, h.y - Math.sin(h.face) * 5);
    if (U2.crew) { const g = manEmplacement(G, h, U2.crew); g.crew.heading = h.face; }
    event(G, sq.owner, 'upgrade', U2.name + ' ready', h.x, h.y);
    sq.order = { type: 'idle' }; sq.building = false;
  }
  /* Medical and Repair Bunkers at work, once a second */
  function stepBunkers(G, dt) {
    for (const h of G.map.houses) {
      if (!h.pit || h.dead || !h.role || h.role === 'mg' || h.owner < 0) continue;
      const B = D.BUNKER[h.role], R2 = (B.reach + h.w / 2) ** 2;
      if (h.role === 'repair') {
        for (const v of G.ents) if (v.type === 'vehicle' && !v.dead && v.owner === h.owner && v.hp < v.maxHp && v.speed < .6 && G.t - v.lastHit > 5 && U.dist2(v.x, v.y, h.x, h.y) < R2) { v.hp = Math.min(v.maxHp, v.hp + B.rate * dt); if (v.crit && v.hp >= v.maxHp * .9) v.crit = null; }
        for (const o of G.map.houses) if (o.pit && !o.dead && o.owner === h.owner && o.built >= 1 && o.hp < o.maxHp && G.t - (o.hitT || -99) > 5 && U.dist2(o.x, o.y, h.x, h.y) < R2) o.hp = Math.min(o.maxHp, o.hp + B.rate * dt);
      }
    }
  }

  /* ---------------- healing (CoH3: infantry heal only near a medical source, out of combat; see DATA.HEAL) ----------------
     Sources: every HQ, slowly (DATA.HEAL.hq); the US Medical Station, the Wehrmacht HQ faster once its Medical Station
     upgrade is done, a half-track with the
     Medical Conversion standing still, and the Medical Bunker. Overlapping sources don't add up: the best one heals. */
  function healSources(G) {
    const out = [];
    for (const b of G.ents) {
      if (b.dead || b.owner < 0) continue;
      if (b.type === 'building' && b.built >= 1) {
        if (b.def.heal) out.push({ owner: b.owner, x: b.x, y: b.y, R: b.def.heal.reach, rate: b.def.heal.rate });
        if (b.def.retreat) out.push({ owner: b.owner, x: b.x, y: b.y, R: D.HEAL.hq.reach + Math.max(b.w, b.d) / 2, rate: D.HEAL.hq.rate });
        for (const id of b.upgrades || []) { const U2 = D.HEAL.hqUpgrades[id]; if (U2 && U2.rate) out.push({ owner: b.owner, x: b.x, y: b.y, R: U2.reach, rate: U2.rate }); }
      } else if (b.type === 'vehicle' && b.conversion === 'medical' && b.speed < .6) {
        const C = D.HEAL.conversions.medical; out.push({ owner: b.owner, x: b.x, y: b.y, R: C.reach, rate: C.rate, v: b });
      }
    }
    for (const h of G.map.houses) if (h.pit && !h.dead && h.role === 'medical' && h.owner >= 0) out.push({ owner: h.owner, x: h.x, y: h.y, R: D.BUNKER.medical.reach + h.w / 2, rate: D.BUNKER.medical.rate });
    return out;
  }
  function healRateAt(srcs, owner, x, y) {
    let r = 0;
    for (const s of srcs) if (s.owner === owner && s.rate > r && U.dist2(s.x, s.y, x, y) < s.R * s.R) r = s.rate;
    return r;
  }
  function stepHealing(G, dt) {
    const srcs = healSources(G); if (!srcs.length) return;
    const heal = (sq, rate) => { for (const m of sq.models) if (m.alive && m.hp < m.maxHp) m.hp = Math.min(m.maxHp, m.hp + rate * dt); };
    for (const sq of G.ents) {
      if (sq.type !== 'squad' || sq.dead || sq.owner < 0 || G.t - sq.lastHit < D.HEAL.quiet) continue;
      const r = healRateAt(srcs, sq.owner, sq.x, sq.y); if (r) heal(sq, r);
    }
    // the men riding in a medical half-track are treated on board
    for (const s of srcs) if (s.v && G.t - s.v.lastHit >= D.HEAL.quiet) for (const sq of s.v.cargo || []) heal(sq, s.rate);
  }

  /* ---------------- transports (CoH3 half-tracks: two squads ride inside, see DATA.TRANSPORT) ----------------
     A squad that boards leaves the battlefield: it is taken out of G.ents (nothing can see, shoot or select it) and
     rides in v.cargo until it is unloaded or the vehicle dies. Its id is kept, so control groups find it again. */
  function boardBlock(sq, v) {
    if (!v || v.dead || v.type !== 'vehicle' || !v.def.transport) return 'That can\'t carry troops';
    if (sq.type !== 'squad' || sq.def.crewWeapon || sq.def.emplaced) return 'Team weapons can\'t ride in a half-track';
    if (v.owner !== sq.owner) return 'Not your vehicle';
    if ((v.cargo || []).length >= v.def.transport) return v.def.name + ' is full';
    return null;
  }
  function canBoard(sq, v) { return !!sq && sq.type === 'squad' && !sq.retreating && !boardBlock(sq, v); }
  function orderBoard(G, sq, v) {
    if (sq.garrison != null) leaveHouse(G, sq, v.x, v.y);
    if (sq.crew && sq.crew.state !== 'packed') teardown(G, sq);
    sq.order = { type: 'board', target: v.id }; sq.forceTarget = null; sq.slots = null; sq.buildQueue = [];
    setPath(G, sq, v.x, v.y); sq.boardAt = { x: v.x, y: v.y };
  }
  function stepBoard(G, sq) {
    const v = G.byId.get(sq.order.target);
    if (!v || v.dead || v.owner !== sq.owner) { sq.order = { type: 'idle' }; return; }
    if ((v.cargo || []).length >= v.def.transport) { event(G, sq.owner, 'error', v.def.name + ' is full', v.x, v.y); sq.order = { type: 'idle' }; sq.path = null; return; }
    const al = sq.models.filter(m => m.alive); if (!al.length) return;
    const R = D.TRANSPORT.load;
    if (Math.hypot(sq.x - v.x, sq.y - v.y) < R || al.some(m => Math.hypot(m.x - v.x, m.y - v.y) < R * .6)) { (G.boarding = G.boarding || []).push([sq, v]); return; }
    // the vehicle drove on: walk to where it is now
    if (!sq.path || !sq.path.length || Math.hypot(v.x - sq.boardAt.x, v.y - sq.boardAt.y) > 4) { setPath(G, sq, v.x, v.y); sq.boardAt = { x: v.x, y: v.y }; }
  }
  /* done after the main loop: a squad can't leave G.ents while the loop walks it */
  function finishBoarding(G) {
    if (!G.boarding || !G.boarding.length) return;
    const list = G.boarding; G.boarding = [];
    for (const [sq, v] of list) {
      if (sq.dead || v.dead || sq.carrier != null || (v.cargo || []).length >= v.def.transport || !G.ents.includes(sq)) continue;
      (v.cargo = v.cargo || []).push(sq); sq.carrier = v.id;
      sq.order = { type: 'idle' }; sq.path = null; sq.queue = []; sq.slots = null; sq.moving = false; sq.forceTarget = null; sq.target = null; sq.camo = false;
      for (const m of sq.models) { m.x = v.x; m.y = v.y; m.spath = null; m.goalX = null; m.vx = 0; m.vy = 0; }
      G.ents.splice(G.ents.indexOf(sq), 1); G.byId.delete(sq.id);
      event(G, sq.owner, 'garrison', sq.def.name + ' boarded the ' + v.def.name, v.x, v.y);
    }
  }
  function orderUnload(G, v, o) {
    if (!(v.cargo || []).length) return;
    v.unloadT = null;
    if (o.x != null && Math.hypot(o.x - v.x, o.y - v.y) > 6) { orderEnt(G, v, { type: 'move', x: o.x, y: o.y, fromQueue: true }); v.unloadAt = { x: o.x, y: o.y }; return; }
    v.order = { type: 'idle' }; v.path = null; v.unloadAt = null; v.unloadT = G.t + D.TRANSPORT.unload;
  }
  /* everyone out, behind the vehicle; `loss` of the men die (the vehicle was destroyed) */
  function unloadAll(G, v, loss) {
    const cargo = v.cargo || []; v.cargo = []; v.unloadT = null; v.unloadAt = null;
    const nav = MAP.navGrids(G.map).inf, back = v.heading + Math.PI, L = v.def.length / 2 + 1.6;
    cargo.forEach((sq, k) => {
      const side = (k - (cargo.length - 1) / 2) * 3.2;
      const bx = v.x + Math.cos(back) * L - Math.sin(back) * side, by = v.y + Math.sin(back) * L + Math.cos(back) * side;
      const c = MAP.nearestOpen(nav, G.map, bx, by);
      sq.carrier = null; sq.x = c.x; sq.y = c.y; sq.heading = v.heading; sq.order = { type: 'idle' }; sq.path = null; sq.slots = null;
      const al = sq.models.filter(m => m.alive);
      al.forEach((m, i) => { const p = MAP.nearestOpen(nav, G.map, c.x + ((i % 3) - 1) * 1.1, c.y + (Math.floor(i / 3) - .5) * 1.1); m.x = p.x; m.y = p.y; m.inside = false; m.heading = m.aim = v.heading; });
      if (!G.ents.includes(sq)) G.ents.push(sq);
      G.byId.set(sq.id, sq);
      if (loss) {
        const n = Math.floor(al.length * loss);
        for (const m of al.slice().sort(() => G.rng() - .5).slice(0, n)) COMBAT.damageModel(G, sq, m, m.hp + 1, null);
        sq.supp = Math.max(sq.supp || 0, .6);
      }
    });
    if (cargo.length && !loss) event(G, v.owner, 'garrison', 'Unloaded from the ' + v.def.name, v.x, v.y);
    popRecount(G);
  }
  function stepCargo(G, v, dt) {
    if (v.unloadT != null && G.t >= v.unloadT && Math.abs(v.speed) < 1) { unloadAll(G, v, 0); return; }
    for (const sq of v.cargo) {
      sq.x = v.x; sq.y = v.y; sq.lastHit = Math.max(sq.lastHit, v.lastHit);
      for (const m of sq.models) { m.x = v.x; m.y = v.y; }
      if (!sq.models.some(m => m.alive)) continue;
      stepSquadSupport(G, sq, dt);
      for (const m of sq.models) { m.x = v.x; m.y = v.y; }
    }
  }
  /* the half-track's Medical Conversion: paid at once, fitted over its time anywhere (stand-in: CoH3 also needs no base) */
  function conversionBlock(G, v, id) {
    const C = D.HEAL.conversions[id], P = G.players[v.owner];
    if (!C || !(v.def.conversions || []).includes(id)) return 'Not for this vehicle';
    if (v.conversion === id) return 'Fitted';
    if (v.converting) return 'Converting';
    if (!canAfford(P, C.cost[P.side] || C.cost)) return 'Not enough munitions';
    return null;
  }
  function convertVehicle(G, v, id) {
    if (conversionBlock(G, v, id)) return;
    const C = D.HEAL.conversions[id], P = G.players[v.owner];
    pay(P, C.cost[P.side] || C.cost); v.converting = { id, t: 0, total: C.time };
  }
  function stepConversion(G, v, dt) {
    v.converting.t += dt;
    if (v.converting.t >= v.converting.total) { v.conversion = v.converting.id; event(G, v.owner, 'upgrade', D.HEAL.conversions[v.conversion].name + ' fitted', v.x, v.y); v.converting = null; }
  }
  function nearEdge(sq, b) {
    const ang = Math.atan2(sq.y - b.y, sq.x - b.x);
    return { x: b.x + Math.cos(ang) * (b.w / 2 + 2), y: b.y + Math.sin(ang) * (b.d / 2 + 2) };
  }
  function stepRepair(G, sq, dt) {
    // a vehicle or building (target), or a field work of ours: a bunker, cache or gun pit (house)
    const t = sq.order.house != null ? G.map.houses[sq.order.house] : G.byId.get(sq.order.target);
    if (!t || t.dead || t.hp >= t.maxHp || t.owner !== sq.owner || (t.pit && t.built < 1)) { sq.order = { type: 'idle' }; sq.building = false; return; }
    // distance to the target's edge: a building is wide, a vehicle a few metres long
    const half = t.type === 'building' ? Math.max(t.w, t.d) / 2 : t.pit ? t.w / 2 : (t.def.length || 4) / 2, d = Math.hypot(sq.x - t.x, sq.y - t.y) - half;
    // walk in to 5 m, keep working out to 8 m: one threshold made the squad flip between walking and working at 6 m
    if (d > (sq.building ? 8 : 5)) { if (!sq.path || !sq.path.length || sq.repathT < G.t) { const p = t.type === 'building' ? nearEdge(sq, t) : t; setPath(G, sq, p.x, p.y); sq.repathT = G.t + 2; } sq.building = false; return; }
    sq.path = null; sq.building = true; sq.buildAt = { x: t.x, y: t.y };
    setWork(sq, t.type === 'building' ? { kind: 'box', x: t.x, y: t.y, hw: t.w / 2, hd: t.d / 2 } : { kind: 'ring', x: t.x, y: t.y, r: half });
    t.hp = Math.min(t.maxHp, t.hp + ((sq.def.repair || 8) + (sq.upgrades.has('sweeper') ? D.SWEEPER.sweeper.repair : 0)) * sq.models.filter(m => m.alive).length / sq.maxModels * dt * (sq.vet >= 2 ? 1.4 : 1));
    if (t.type === 'vehicle' && t.crit && t.hp >= t.maxHp * .9) { t.crit = null; event(G, t.owner, 'built', t.def.name + ' repaired: criticals fixed', t.x, t.y); }
  }

  /* ---------------- upgrades and abilities ---------------- */
  function upgradeSquad(G, sq, id) {
    const u = (sq.def.upgrades || []).find(x => x.id === id), P = G.players[sq.owner];
    if (!u || sq.upgrades.has(id) || sq.upgrading || !canAfford(P, u.cost)) return;
    if (!nearReinforcePoint(G, sq)) { event(G, sq.owner, 'error', 'Upgrade near a base building', sq.x, sq.y); return; }
    pay(P, u.cost); sq.upgrading = { id, t: 0, total: u.time };
  }
  function useAbility(G, e, o) {
    const ab = D.ABILITIES[o.id], P = G.players[e.owner];
    if (!ab || (e.cooldowns[o.id] || 0) > G.t) return;
    if (!canAfford(P, ab.cost)) { event(G, e.owner, 'error', 'Not enough munitions', e.x, e.y); return; }
    if (o.id === 'breach') {
      const h = MAP.houseAt(G.map, o.x, o.y, 1.5), occ = h && h.occ != null ? G.byId.get(h.occ) : null;
      if (!h || !occ || occ.dead || occ.owner === e.owner) { event(G, e.owner, 'error', 'Breach: target a building the enemy holds', o.x, o.y); return; }
      if (e.garrison != null) leaveHouse(G, e, h.x, h.y);
      e.order = { type: 'ability', id: 'breach', x: h.x, y: h.y, house: h.id }; e.path = null; e.slots = null; e.forceTarget = null;
      const d = doorOf(h, e.x, e.y); setPath(G, e, d.x, d.y); return;
    }
    if (ab.target === 'vehicle') {
      const v = snareTarget(G, e, o);
      if (!v) { event(G, e.owner, 'error', ab.name + ': target an enemy vehicle', o.x, o.y); return; }
      e.order = { type: 'ability', id: o.id, x: v.x, y: v.y, target: v.id }; e.path = null; e.slots = null; e.forceTarget = null;
      return;
    }
    e.order = { type: 'ability', id: o.id, x: o.x, y: o.y }; e.path = null; e.slots = null; e.forceTarget = null;
  }
  /* the enemy vehicle a snare is aimed at: the one named, else the nearest within 5 m of the click */
  function snareTarget(G, e, o) {
    const ok = v => v && !v.dead && v.type === 'vehicle' && v.owner >= 0 && v.owner !== e.owner;
    const named = o.target != null ? G.byId.get(o.target) : null; if (ok(named)) return named;
    let best = null, bd = 25;
    for (const v of G.ents) if (ok(v)) { const d = U.dist2(v.x, v.y, o.x, o.y); if (d < bd) { bd = d; best = v; } }
    return best;
  }
  function stepAbility(G, e, dt) {
    if (e.order.id === 'breach') return stepBreach(G, e);
    const o = e.order, ab = D.ABILITIES[o.id], d = Math.hypot(o.x - e.x, o.y - e.y);
    if (ab.minRange && d < ab.minRange) { e.order = { type: 'idle' }; return; }
    if (ab.shots) {
      if (!crewReady(e)) { if (e.crew.state === 'packed') setup(G, e, Math.atan2(o.y - e.y, o.x - e.x)); return; }
      if (d > ab.range) { if (e.def.emplaced) { e.order = { type: 'idle' }; event(G, e.owner, 'error', 'Out of range', o.x, o.y); return; } e.order = { type: 'move', x: o.x, y: o.y }; setPath(G, e, o.x, o.y); return; }
      if (!canAfford(G.players[e.owner], ab.cost)) { e.order = { type: 'idle' }; event(G, e.owner, 'error', 'Not enough munitions', e.x, e.y); return; }
      pay(G.players[e.owner], ab.cost);
      e.barrage = { x: o.x, y: o.y, left: ab.shots, t: 0, smoke: ab.smoke || null, gap: ab.gap || (ab.smoke ? 1.2 : 2.2) }; e.cooldowns[o.id] = G.t + ab.cooldown; e.order = { type: 'idle' };
      if (e.def.emplaced) { e.crew.heading = Math.atan2(o.y - e.crew.y, o.x - e.crew.x); e.pitHead = null; }
      return;
    }
    // a snare follows its vehicle: walk after it, re-planning the path as it drives off
    let v = null;
    if (ab.target === 'vehicle') {
      v = G.byId.get(o.target);
      if (!v || v.dead || v.owner < 0 || v.owner === e.owner) { e.order = { type: 'idle' }; e.path = null; return; }
      if (Math.hypot(v.x - o.x, v.y - o.y) > 3) { o.x = v.x; o.y = v.y; e.path = null; }
    }
    const reach = d - (v ? v.def.length / 2 : 0);
    if (reach > ab.range - (o.windT != null ? -2 : 1)) { o.windT = null;   // once winding up, a step of drift doesn't stop it
      if (!e.path || !e.path.length) setPath(G, e, o.x, o.y); return; }
    e.path = null;
    const thrower = e.models.find(m => m.alive); if (!thrower) return;
    if (!canAfford(G.players[e.owner], ab.cost)) { e.order = { type: 'idle' }; event(G, e.owner, 'error', 'Not enough munitions', e.x, e.y); return; }
    // wind-up (CoH3: the man readies the charge or the launcher first)
    if (ab.windup) { if (o.windT == null) { o.windT = G.t + ab.windup; thrower.aim = Math.atan2(o.y - thrower.y, o.x - thrower.x); return; } if (G.t < o.windT) return; }
    pay(G.players[e.owner], ab.cost); e.cooldowns[o.id] = G.t + ab.cooldown;
    if (v) COMBAT.fireSnare(G, e, thrower, v, ab); else COMBAT.throwGrenade(G, e, thrower, o.x, o.y, ab);
    e.order = { type: 'idle' };
  }


  /* ---------------- garrisons (CoH3: infantry occupy houses and fire out of every face; Breach clears them) ----------------
     One squad per house. The men stand at window spots just outside the walls, spread over the four faces, so the
     usual line-of-sight and targeting rules make each man fire out of his own side. Occupants count as in heavy
     (garrison) cover. Explosions grind the house down; at zero it collapses into rubble and throws them out hurt. */
  const GARRISON = { enterDist: 2.2, windowOut: .45, collapseDmg: 60, breachDmg: 40, breachSupp: .7 };
  function houseSlots(h, n) {
    if (h.pit) {                                          // in a pit: round the inside of the parapet, the front first
      const out = [], R = h.w / 2 - .85;
      for (let k = 0; k < n; k++) { const a = h.face + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI * 2 / Math.max(n, 5)) * (k ? 1 : 0); out.push({ x: h.x + Math.cos(a) * R, y: h.y + Math.sin(a) * R, a }); }
      return out;
    }
    const faces = [[1, 0], [0, 1], [-1, 0], [0, -1]], out = [];
    const per = faces.map(([fx, fy]) => { const len = fx ? h.d : h.w, cnt = Math.max(1, Math.floor(len / 2.2)); return { fx, fy, len, cnt, used: 0 }; });
    for (let k = 0; k < n; k++) {
      const F = per[k % 4]; const i = F.used++ % F.cnt, t = (i + .5) / F.cnt - .5;
      const ox = F.fx ? F.fx * (h.w / 2 + GARRISON.windowOut) : t * F.len, oy = F.fy ? F.fy * (h.d / 2 + GARRISON.windowOut) : t * F.len;
      out.push({ x: h.x + ox, y: h.y + oy, a: Math.atan2(F.fy, F.fx) });
    }
    return out;
  }
  const houseOf = (G, sq) => sq.garrison != null ? G.map.houses[sq.garrison] : null;
  function doorOf(h, x, y) {   // the point on the outside of the house nearest (x, y)
    const dx = U.clamp(x, h.x - h.w / 2, h.x + h.w / 2), dy = U.clamp(y, h.y - h.d / 2, h.y + h.d / 2);
    let px = dx, py = dy;
    if (Math.abs(x - h.x) / h.w > Math.abs(y - h.y) / h.d) px = h.x + Math.sign(x - h.x || 1) * (h.w / 2 + 1); else py = h.y + Math.sign(y - h.y || 1) * (h.d / 2 + 1);
    return { x: px, y: py };
  }
  function edgeDist(h, x, y) { const dx = Math.max(0, Math.abs(x - h.x) - h.w / 2), dy = Math.max(0, Math.abs(y - h.y) - h.d / 2); return Math.hypot(dx, dy); }
  function canGarrison(sq) { return sq.type === 'squad' && !sq.retreating; }
  function orderGarrison(G, sq, h) {
    if (!h || h.dead) return;
    if (h.occ != null && h.occ !== sq.id) { const o = G.byId.get(h.occ); if (o && !o.dead) { event(G, sq.owner, 'error', o.owner === sq.owner ? 'That building is already occupied' : 'Enemy inside: use Breach to clear it', h.x, h.y); return; } h.occ = null; }
    if (sq.garrison === h.id) return;
    if (h.pit && h.built < 1) { event(G, sq.owner, 'error', 'Not finished yet', h.x, h.y); return; }
    if (h.noGarrison || sq.def.emplaced) { event(G, sq.owner, 'error', h.cache ? 'A resource cache holds no troops' : 'Nobody can garrison that', h.x, h.y); return; }
    if (sq.garrison != null) leaveHouse(G, sq, h.x, h.y);
    if (sq.crew && sq.crew.state !== 'packed') teardown(G, sq);
    sq.order = { type: 'garrison', house: h.id }; sq.forceTarget = null; sq.slots = null; sq.buildQueue = [];
    const d = doorOf(h, sq.x, sq.y); setPath(G, sq, d.x, d.y);
  }
  function stepGarrisonOrder(G, sq) {
    const h = G.map.houses[sq.order.house];
    if (!h || h.dead || (h.occ != null && h.occ !== sq.id && G.byId.get(h.occ) && !G.byId.get(h.occ).dead)) { sq.order = { type: 'idle' }; return; }
    if (sq.crew && sq.crew.state !== 'packed') return;   // packing up first
    const al = sq.models.filter(m => m.alive); if (!al.length) return;
    if (edgeDist(h, sq.x, sq.y) <= GARRISON.enterDist || al.some(m => edgeDist(h, m.x, m.y) <= 1.2)) enterHouse(G, sq, h);
    else if (!sq.path || !sq.path.length) { const d = doorOf(h, sq.x, sq.y); setPath(G, sq, d.x, d.y); }
  }
  function enterHouse(G, sq, h, quiet) {
    sq.garrison = h.id; h.occ = sq.id; sq.path = null; sq.order = { type: 'idle' }; sq.slots = null;
    sq.x = h.x; sq.y = h.y; sq.moving = false;
    // a team weapon in a fighting position sets up in it, its arc over the firing notch (CoH3: HMGs man them)
    if (h.pit && sq.crew) { sq.crew.state = 'deployed'; sq.crew.x = h.x; sq.crew.y = h.y; sq.crew.heading = sq.def.emplaced ? h.face : threatDir(G, sq, h.x, h.y) ?? h.face; }
    placeInHouse(G, sq, h);
    if (!quiet) event(G, sq.owner, 'garrison', sq.def.name + ' garrisoned', h.x, h.y);
  }
  function placeInHouse(G, sq, h) {
    const al = sq.models.filter(m => m.alive), slots = houseSlots(h, al.length);
    if (h.pit && sq.crew && sq.crew.state !== 'packed') al.forEach((m, k) => { const c = crewSlot(G, sq, k); const R = Math.hypot(c.x - h.x, c.y - h.y), lim = h.w / 2 - .7; slots[k] = R > lim ? { x: h.x + (c.x - h.x) * lim / R, y: h.y + (c.y - h.y) * lim / R, a: sq.crew.heading } : { x: c.x, y: c.y, a: sq.crew.heading }; });
    al.forEach((m, k) => { m.x = slots[k].x; m.y = slots[k].y; m.heading = slots[k].a; m.aim = slots[k].a; m.vx = 0; m.inside = true; m.spath = null; m.goalX = null; });
    sq.houseN = al.length;
  }
  function leaveHouse(G, sq, tx, ty) {
    const h = houseOf(G, sq); if (!h) return;
    if (h.occ === sq.id) h.occ = null;
    sq.garrison = null;
    if (h.pit && sq.crew) sq.crew.state = 'packed';      // the gun comes out of the pit on the men's backs
    const nav = MAP.navGrids(G.map).inf, d = doorOf(h, tx == null ? h.x + 1 : tx, ty == null ? h.y : ty);
    const o = MAP.nearestOpen(nav, G.map, d.x, d.y); sq.x = o.x; sq.y = o.y;
    const al = sq.models.filter(m => m.alive);
    al.forEach((m, k) => { const p = MAP.nearestOpen(nav, G.map, o.x + ((k % 3) - 1) * 1.1, o.y + (Math.floor(k / 3) - .5) * 1.1); m.x = p.x; m.y = p.y; m.inside = false; });
    sq.slots = null;
  }
  function stepGarrisoned(G, sq, dt) {
    const h = houseOf(G, sq);
    if (!h || h.dead) { sq.garrison = null; for (const m of sq.models) m.inside = false; return; }
    const n = sq.models.filter(m => m.alive).length;
    const hd = h.pit && sq.crew ? sq.crew.heading : null;      // a gun in a pit turned to a new arc: its crew follow it round
    if (n !== sq.houseN || hd !== sq.pitHead) { sq.pitHead = hd; placeInHouse(G, sq, h); }
    for (const m of sq.models) if (m.alive) m.vx = 0;
    sq.moving = false; sq.stillT += dt; sq.path = null;
  }
  /* house damage: explosions and shells; collapse ejects and hurts the occupants */
  function damageHouse(G, h, dmg, src) {
    if (!h || h.dead) return;
    h.hp -= dmg; h.hitT = G.t;
    if (h.hp > 0) return;
    const occ = h.occ != null ? G.byId.get(h.occ) : null;
    MAP.collapseHouse(G.map, h);
    G.fx.push({ kind: 'boom', x: h.x, y: h.y, t: G.t, big: h.pit ? 1.2 : 2.2, life: 3.6, src: 'house', snd: 'collapse' });
    if (h.pit && h.cache) { const p = G.map.points[h.point]; if (p && p.cache === h.id) p.cache = null; event(G, h.owner, 'lost', 'Resource cache destroyed', h.x, h.y); return; }
    if (h.pit && occ && !occ.dead && occ.def.emplaced) {   // the gun goes with its pit
      for (const m of occ.models) if (m.alive) { m.alive = false; m.left = true; }
      event(G, occ.owner, 'lost', occ.def.name + ' destroyed', h.x, h.y); h.occ = null; return;
    }
    if (h.pit) {                                          // a position caves in: the men are thrown out, shaken, not crushed
      if (occ && !occ.dead) { occ.garrison = null; leaveHouse(G, Object.assign(occ, { garrison: h.id }), h.x + Math.cos(h.face + Math.PI) * 4, h.y + Math.sin(h.face + Math.PI) * 4); event(G, occ.owner, 'lost', D.DEFENCES[h.defId].name + ' destroyed', h.x, h.y); }
      h.occ = null; return;
    }
    if (occ && !occ.dead) {
      occ.garrison = null;
      leaveHouse(G, Object.assign(occ, { garrison: h.id }), occ.owner ? h.x - 5 : h.x + 5, occ.owner ? h.y + 5 : h.y - 5);
      h.occ = null;
      for (const m of occ.models) if (m.alive) COMBAT.damageModel(G, occ, m, GARRISON.collapseDmg, src);
      event(G, occ.owner, 'lost', 'Building collapsed on ' + occ.def.name + '!', h.x, h.y);
    }
  }
  /* Breach: grenades through the door; the garrison is thrown out hurt and suppressed, the breachers take the house */
  function stepBreach(G, e) {
    const o = e.order, ab = D.ABILITIES.breach, h = G.map.houses[o.house];
    const occ = h && h.occ != null ? G.byId.get(h.occ) : null;
    if (!h || h.dead || !occ || occ.dead || occ.owner === e.owner) { e.order = { type: 'idle' }; if (h && !h.dead && !occ) orderGarrison(G, e, h); return; }
    if (edgeDist(h, e.x, e.y) > GARRISON.enterDist + .5) { if (!e.path || !e.path.length) { const d = doorOf(h, e.x, e.y); setPath(G, e, d.x, d.y); } return; }
    if (!canAfford(G.players[e.owner], ab.cost)) { e.order = { type: 'idle' }; event(G, e.owner, 'error', 'Not enough munitions', e.x, e.y); return; }
    pay(G.players[e.owner], ab.cost); e.cooldowns.breach = G.t + ab.cooldown;
    G.fx.push({ kind: 'boom', x: h.x, y: h.y, t: G.t, big: .9, life: 1 });
    leaveHouse(G, occ, occ.x + (h.x - e.x) * 2, occ.y + (h.y - e.y) * 2);   // out of the far side
    for (const m of occ.models) if (m.alive) COMBAT.damageModel(G, occ, m, GARRISON.breachDmg, e);
    occ.supp = Math.max(occ.supp, GARRISON.breachSupp);
    event(G, occ.owner, 'lost', occ.def.name + ' breached and forced out!', h.x, h.y);
    e.order = { type: 'idle' };
    enterHouse(G, e, h);
  }


  /* ---------------- dropped weapons and abandoned team weapons (CoH3) ----------------
     A team weapon whose crew is wiped out stays on the field, and any infantry squad (either side) can crew it:
     up to a full crew walks over from the squad and becomes a new team of that weapon; the rest stay as they were.
     Special small arms (BAR, MG 42 LMG, bazooka, Panzerschreck) can drop when their carrier dies; a squad picks one
     up by swapping it for a man's rifle (two picked-up weapons a squad at most). Blasts can wreck what lies there. */
  const DROPS = { chance: .55, life: 180, hp: 120, reach: 2, perSquad: 2,
    weapons: { bar: 'lmg', mg42lmg: 'lmg', bazooka: 'rocket_gunner', schreck: 'rocket_gunner' } };
  const dropSprite = k => k && DROPS.weapons[(D.W[k] && D.W[k].base) || k]; // squads own their guns ('us_riflemen:bar')
  function dropWeapon(G, kind, props) { (G.drops = G.drops || []).push({ id: G.nextDrop = (G.nextDrop || 0) + 1, kind, t: G.t, hp: DROPS.hp, ...props }); }
  function onModelDeath(G, sq, m) {
    if (dropSprite(m.weapon) && G.rng() < DROPS.chance) dropWeapon(G, 'weapon', { weapon: m.weapon, x: m.x + G.rng.range(-.4, .4), y: m.y + G.rng.range(-.4, .4), side: sq.weaponSide || G.players[sq.owner].side });
    if (sq.def.crewWeapon && !sq.def.emplaced && !sq.models.some(q => q.alive)) {
      const c = sq.crew, deployed = c && c.state !== 'packed';
      dropWeapon(G, 'team', { defId: sq.defId, upgrades: [...sq.upgrades].filter(id => (sq.def.upgrades || []).some(u => u.id === id && u.gun)), x: deployed ? c.x : sq.x, y: deployed ? c.y : sq.y, heading: c ? c.heading : sq.heading, side: sq.weaponSide || G.players[sq.owner].side });
    }
  }
  const dropById = (G, id) => (G.drops || []).find(d => d.id === id);
  function canPickUp(sq) { return sq.type === 'squad' && D.classRules(sq).pickUp !== false && sq.def.models.length > 1 && !sq.retreating; }   // class rule: team-weapon crews can't
  function orderPickup(G, sq, d) {
    if (!d || !canPickUp(sq)) return;
    if (d.kind === 'weapon' && (sq.picked || 0) >= DROPS.perSquad) { event(G, sq.owner, 'error', 'This squad already carries two picked-up weapons', sq.x, sq.y); return; }
    if (sq.garrison != null) leaveHouse(G, sq, d.x, d.y);
    sq.order = { type: 'pickup', drop: d.id }; sq.forceTarget = null; sq.slots = null; sq.buildQueue = [];
    setPath(G, sq, d.x, d.y);
  }
  function stepPickup(G, sq) {
    const d = dropById(G, sq.order.drop);
    if (!d) { sq.order = { type: 'idle' }; return; }
    const al = sq.models.filter(m => m.alive); if (!al.length) return;
    const near = al.some(m => Math.hypot(m.x - d.x, m.y - d.y) < DROPS.reach) || Math.hypot(sq.x - d.x, sq.y - d.y) < DROPS.reach;
    if (!near) { if (!sq.path || !sq.path.length) setPath(G, sq, d.x, d.y); return; }
    G.drops.splice(G.drops.indexOf(d), 1);
    sq.order = { type: 'idle' }; sq.path = null;
    if (d.kind === 'weapon') {
      // the man nearest the weapon drops his rifle for it (never the leader, never a man already carrying a special weapon)
      const cands = al.filter((m, i) => m !== sq.models[0] && !dropSprite(m.weapon) && !(m.weapon && D.W[m.weapon].kind === 'flame'));
      const m = (cands.length ? cands : al.slice(1)).sort((a, b) => U.dist2(a.x, a.y, d.x, d.y) - U.dist2(b.x, b.y, d.x, d.y))[0];
      if (!m) return;
      m.weapon = d.weapon; m.sprite = dropSprite(d.weapon); m.cd = 1; sq.picked = (sq.picked || 0) + 1;
      event(G, sq.owner, 'captured', sq.def.name + ' picked up a ' + D.W[d.weapon].name, d.x, d.y);
      return;
    }
    // a team weapon: up to a full crew leaves this squad and becomes a new team of it
    const tDef = D.SQUADS[d.defId], need = tDef.models.length, crewMen = al.slice(-need);
    const team = spawnSquad(G, d.defId, sq.owner, d.x, d.y);
    for (const id of d.upgrades || []) team.upgrades.add(id);   // a converted gun stays converted
    team.weaponSide = d.side; team.heading = d.heading;
    team.models.forEach((tm, i) => {
      const from = crewMen[i];
      if (!from) { tm.alive = false; return; }
      tm.x = from.x; tm.y = from.y; tm.hp = Math.min(tm.maxHp, from.hp);
      from.alive = false; from.left = true;   // walked over to the gun: not a casualty
    });
    team.crew.state = 'deployed'; team.crew.x = d.x; team.crew.y = d.y; team.crew.heading = d.heading; team.x = d.x; team.y = d.y;
    (G.became = G.became || {})[sq.id] = team.id; sq.slots = null;
    popRecount(G);
    event(G, sq.owner, 'captured', (d.side !== G.players[sq.owner].side ? 'Captured ' : 'Recrewed ') + tDef.name.replace(' Team', ''), d.x, d.y);
  }
  /* abandoned vehicles: the crew bails out, the hulk is neutral until a squad climbs in (two men become its crew) */
  function abandonVehicle(G, v) {
    const was = v.owner;
    if (v.cargo && v.cargo.length) unloadAll(G, v, 0);
    v.converting = null; v.unloadAt = null; v.unloadT = null;
    v.hp = Math.max(1, v.maxHp * COMBAT.CRIT.abandonHp); v.owner = -1; v.order = { type: 'idle' }; v.path = null; v.speed = 0; v.queue = []; v.forceTarget = null;
    event(G, was, 'lost', v.def.name + ' abandoned by its crew!', v.x, v.y);
    popRecount(G);
  }
  function stepRecrew(G, sq) {
    const v = G.byId.get(sq.order.target);
    if (!v || v.dead || v.owner >= 0) { sq.order = { type: 'idle' }; return; }
    const al = sq.models.filter(m => m.alive); if (!al.length) return;
    const reach = v.def.length / 2 + 2;
    if (Math.hypot(sq.x - v.x, sq.y - v.y) > reach && !al.some(m => Math.hypot(m.x - v.x, m.y - v.y) < reach)) { if (!sq.path || !sq.path.length) setPath(G, sq, v.x, v.y); return; }
    const crew = Math.min(2, al.length);
    for (const m of al.slice(-crew)) { m.alive = false; m.left = true; }
    v.owner = sq.owner; v.order = { type: 'idle' }; v.xp = 0; v.vet = 0;
    sq.order = { type: 'idle' }; sq.path = null; sq.slots = null;
    (G.became = G.became || {})[sq.id] = v.id;
    popRecount(G);
    event(G, sq.owner, 'captured', (v.def.side !== G.players[sq.owner].side ? 'Captured ' : 'Recrewed ') + v.def.name, v.x, v.y);
  }
  function stepDrops(G) {
    if (!G.drops || !G.drops.length) return;
    G.drops = G.drops.filter(d => d.hp > 0 && (d.kind === 'team' || G.t - d.t < DROPS.life));
  }

  /* uphill is slower: speed falls with the climb (rise over run) toward where the unit is heading, at most by 35%
     (vehicles 45%); downhill is a touch quicker */
  function slopeFactor(G, x, y, tx, ty, k) {
    const d = Math.hypot(tx - x, ty - y); if (d < .05) return 1;
    const L = Math.min(d, 2), ex = x + (tx - x) / d * L, ey = y + (ty - y) / d * L;
    const climb = (MAP.hAt(G.map, ex, ey) - MAP.hAt(G.map, x, y)) / L;
    return climb > 0 ? 1 - Math.min(k > .6 ? .45 : .35, climb * k) : 1 + Math.min(.05, -climb * .1);
  }
  const VAULT = { time: .6, slow: .5, kinds: new Set(['wall', 'hedge', 'sandbags', 'rubble', 'tanktrap', 'wreck']) };
  function crossesLow(G, ax, ay, bx, by) {
    for (const c of MAP.coversNear(G.map, ax, ay)) if (c.alive && VAULT.kinds.has(c.kind) && !(c.built < 1) && !c.blocksI && U.segX(ax, ay, bx, by, c.ax, c.ay, c.bx, c.by)) return true;
    return false;
  }
  /* ---------------- movement ---------------- */
  function isPinned(sq) { return sq.suppState === 2 && !sq.retreating; }
  function squadSpeed(sq) {
    let s = sq.def.speed;
    if (sq.retreating) s *= 1.25;
    else if (sq.suppState === 1) s *= .5;
    else if (sq.suppState === 2) s = 0;
    if (sq.crew && sq.crew.state !== 'packed') s = 0;
    return s;
  }
  function stepSquadMove(G, sq, dt) {
    const alive = sq.models.filter(m => m.alive);
    if (!alive.length) return;
    const nav = MAP.navGrids(G.map).inf;
    // the map changed (something built or destroyed somewhere): find a new way only if this one is now blocked,
    // so squads do not re-route, and their men lose the leader's trail, every time a sandbag goes up across the map
    if (sq.path && sq.pathVer !== G.map.version && sq.path.length) {
      if (MAP.pathOpen(nav, G.map, sq.x, sq.y, sq.path)) sq.pathVer = G.map.version;
      else { const end = sq.path[sq.path.length - 1]; setPath(G, sq, end.x, end.y); }
    }
    let moving = false;
    if (sq.path && sq.path.length && !(sq.order.type === 'attackMove' && sq.engageT > G.t)) {
      const wp = sq.path[0], sp = squadSpeed(sq) * dt * slopeFactor(G, sq.x, sq.y, wp.x, wp.y, .55);
      const dx = wp.x - sq.x, dy = wp.y - sq.y, d = Math.hypot(dx, dy);
      if (sp > 0) {
        moving = true;
        if (d <= sp) { sq.x = wp.x; sq.y = wp.y; sq.path.shift(); }
        else { sq.x += dx / d * sp; sq.y += dy / d * sp; sq.heading = Math.atan2(dy, dx); }
        sq.trail.push({ x: sq.x, y: sq.y }); if (sq.trail.length > 80) sq.trail.shift();
      }
      if (!sq.path.length) arrive(G, sq);
    }
    // slots: where each model stands
    if (!sq.building && sq.work) { sq.work = null; sq.workKey = null; sq.slots = null; }   // job done: back to a fire line
    if (!moving && !sq.slots) sq.slots = sq.building && sq.work ? workSlots(G, sq) : holdSlots(G, sq);
    const slotsFor = moving ? null : sq.slots;
    const speed = Math.max(1.5, squadSpeed(sq) * 1.15 || (sq.crew && sq.crew.state !== 'packed' ? 3 : 0));
    let k = 0;
    for (const m of sq.models) {
      if (!m.alive) continue;
      let tx, ty;
      if (sq.crew && sq.crew.state !== 'packed') { const p = crewSlot(G, sq, k); tx = p.x; ty = p.y; }
      else if (slotsFor && slotsFor[k]) {
        if (!MAP.walkable(nav, G.map, slotsFor[k].x, slotsFor[k].y)) { const o = MAP.nearestOpen(nav, G.map, slotsFor[k].x, slotsFor[k].y); slotsFor[k].x = o.x; slotsFor[k].y = o.y; }
        tx = slotsFor[k].x; ty = slotsFor[k].y;
        // a spot round a wall or hedge: walk round it on a short path instead of pressing into it
        if (m.goalX !== tx || m.goalY !== ty) { m.goalX = tx; m.goalY = ty; m.spath = MAP.lineClear(nav, G.map, m.x, m.y, tx, ty) ? null : MAP.findPath(G.map, m.x, m.y, tx, ty, false); }
        if (m.spath && m.spath.length) { if (Math.hypot(m.spath[0].x - m.x, m.spath[0].y - m.y) < .35) m.spath.shift(); if (m.spath.length) { tx = m.spath[0].x; ty = m.spath[0].y; } }
      } else {
        m.spath = null; m.goalX = null;
        const o = sq.offsets[m.i % sq.offsets.length], h = sq.heading;
        tx = sq.x + Math.cos(h) * o.f - Math.sin(h) * o.s + m.jx; ty = sq.y + Math.sin(h) * o.f + Math.cos(h) * o.s + m.jy;
        if (!MAP.walkable(nav, G.map, tx, ty) || !MAP.lineClear(nav, G.map, m.x, m.y, tx, ty)) {
          // follow the leader's trail
          let found = false;
          for (let i = sq.trail.length - 1; i >= 0; i -= 2) { const p = sq.trail[i]; if (MAP.lineClear(nav, G.map, m.x, m.y, p.x, p.y)) { tx = p.x; ty = p.y; found = true; break; } }
          if (!found) { tx = sq.x; ty = sq.y; }
        }
      }
      const dx = tx - m.x, dy = ty - m.y, d = Math.hypot(dx, dy);
      let step = Math.min(d, speed * dt * (d > 6 ? 1.3 : 1) * (d > .3 ? slopeFactor(G, m.x, m.y, tx, ty, .55) : 1));
      // CoH3 auto-vault: a man crossing a low wall, hedge, sandbag line, rubble or tank trap hops it and is slowed for a moment
      if (m.vaultT > 0) { m.vaultT = Math.max(0, m.vaultT - dt); step *= VAULT.slow; }
      else if (step > .01 && d > .05) { const nx2 = m.x + dx / d * (step + .3), ny2 = m.y + dy / d * (step + .3); if (crossesLow(G, m.x, m.y, nx2, ny2)) { m.vaultT = VAULT.time; step *= VAULT.slow; } }
      if (d > .05) {
        const nx = m.x + dx / d * step, ny = m.y + dy / d * step;
        if (MAP.walkable(nav, G.map, nx, ny) || !MAP.walkable(nav, G.map, m.x, m.y)) { m.x = nx; m.y = ny; }
        else { m.x = U.lerp(m.x, sq.x, .2); m.y = U.lerp(m.y, sq.y, .2); }
        if (step > .01) m.heading = Math.atan2(dy, dx);
      } else if (slotsFor && (slotsFor[k].a != null || sq.holdFace != null)) m.heading = U.turnTo(m.heading, slotsFor[k].a != null ? slotsFor[k].a : sq.holdFace, 4 * dt);   // in place: face the job, or the way the line faces
      m.vx = step / dt;
      // safety net: a man left inside an obstacle (a building raised on him, a wall built through him) steps out
      if (!MAP.walkable(nav, G.map, m.x, m.y) && !(sq.crew && sq.crew.state !== 'packed')) { m.blockT = (m.blockT || 0) + dt; if (m.blockT > 2) { const o = MAP.nearestOpen(nav, G.map, m.x, m.y); m.x = o.x; m.y = o.y; m.blockT = 0; sq.slots = null; } } else m.blockT = 0;
      k++;
    }
    // keep the squad's anchor on its men when it is not walking a path
    if (!moving && !(sq.crew && sq.crew.state !== 'packed')) {
      const cx = alive.reduce((a, m) => a + m.x, 0) / alive.length, cy = alive.reduce((a, m) => a + m.y, 0) / alive.length;
      sq.x = U.lerp(sq.x, cx, .02); sq.y = U.lerp(sq.y, cy, .02);
    }
    sq.moving = moving;
    sq.stillT = moving ? 0 : sq.stillT + dt;
  }
  function arrive(G, sq) {
    const o = sq.order;
    // walking orders hand straight on to the next queued one (no stop in between); other orders use paths along the way
    // and are followed up from step() once they finish
    if (sq.queue && sq.queue.length && (o.type === 'move' || o.type === 'attackMove')) { sq.order = { type: 'idle' }; nextQueued(G, sq); return; }
    if (o.type === 'move' || o.type === 'attackMove') {
      sq.face = o.face != null ? o.face : sq.heading; sq.faceSet = !!o.faceSet;
      sq.order = { type: 'idle' };
      if (sq.crew && sq.crew.state === 'packed') setup(G, sq, o.face != null ? o.face : sq.heading);
    }
    if (o.type === 'retreat') { sq.face = sq.heading; sq.faceSet = false; sq.order = { type: 'idle' }; sq.retreating = false; sq.supp = 0; sq.suppState = 0; }
    sq.slots = null;
  }
  /* ---------------- where each man stands when the squad stops ----------------
     CoH3 behaviour: the squad keeps a loose fire line across the way it faces, and a man drops into cover only when a
     piece of it is close to his own spot in that line and actually shields him from the threat. So clicking open
     ground gives a spread line there, clicking by a wall puts the men along the wall, and nobody runs off to cover
     several metres away. Used both when the squad arrives and for the move preview dots, so the preview is the truth.
     face: the angle the squad will face. Returns one {x, y, cover} per living man, in model order. */
  /* fight: the gap between men when an enemy is in sight within 42 m (2026-12-21, docs/plan/infantry-ai.md, stand-in):
     at 1.7 m a 4 m grenade in the middle of a five-man line reached every man; CoH3 squads stand looser in a fight. */
  const STAND = { spacing: 1.7, fight: 2.6, stagger: .9, reach: 2.8, radius: 5.2, coverStep: 1.25, behind: .85, light: .9 };
  function threatDir(G, sq, x, y) {
    let best = null, bd = 42 * 42;
    for (const e of G.ents) {
      if (e.dead || e.type === 'building' || !enemyOf(G, e.owner, sq.owner) || !FOG.visible(G, sq.owner, e)) continue;
      const d = U.dist2(e.x, e.y, x, y); if (d < bd) { bd = d; best = e; }
    }
    return best ? Math.atan2(best.y - y, best.x - x) : null;
  }
  function standPlan(G, sq, ax, ay, face) {
    const alive = sq.models.filter(m => m.alive), n = alive.length, nav = MAP.navGrids(G.map).inf, S = STAND;
    const fx = Math.cos(face), fy = Math.sin(face), rx = -fy, ry = fx, gap = threatDir(G, sq, ax, ay) != null ? S.fight : S.spacing;
    // the line: men side by side across the facing, every other one half a step back, the leader (man 0) centre-back
    const order = [];
    for (let i = 0; i < n; i++) order.push(i === 0 ? 0 : i % 2 ? (i + 1) / 2 : -i / 2);
    const slots = alive.map((m, k) => {
      const lat = order[k] * gap + (m.jx || 0) * .5, fwd = (k === 0 ? -S.stagger : (k % 2 ? 0 : -S.stagger * .6)) + (m.jy || 0) * .4;
      return { x: ax + rx * lat + fx * fwd, y: ay + ry * lat + fy * fwd };
    });
    // cover spots: along finished cover near the anchor, on the side away from the threat, only where the cover runs
    // across the line of fire (a wall pointing at the enemy shields nobody)
    const spots = [], seen = new Set();
    for (const bx of [-1, 0, 1]) for (const by of [-1, 0, 1]) for (const c of MAP.coversNear(G.map, ax + bx * 8, ay + by * 8)) {
      if (seen.has(c) || !c.alive || !c.cover || c.cover === 'negative' || (c.built != null && c.built < 1)) continue; seen.add(c);
      if (U.segDist2(ax, ay, c.ax, c.ay, c.bx, c.by) > (S.radius + 1) ** 2) continue;
      const L = Math.hypot(c.bx - c.ax, c.by - c.ay); if (L < .3) continue;
      const nx = -(c.by - c.ay) / L, ny = (c.bx - c.ax) / L, facing = nx * fx + ny * fy;
      if (Math.abs(facing) < .35) continue;
      const side = facing > 0 ? -1 : 1, cnt = Math.max(1, Math.round(L / S.coverStep));
      for (let i = 0; i < cnt; i++) {
        const t = (i + .5) / cnt, px = c.ax + (c.bx - c.ax) * t + nx * side * S.behind, py = c.ay + (c.by - c.ay) * t + ny * side * S.behind;
        if (Math.hypot(px - ax, py - ay) > S.radius || !MAP.walkable(nav, G.map, px, py)) continue;
        spots.push({ x: px, y: py, cover: c.cover, w: c.cover === 'heavy' ? 0 : S.light, used: false });
      }
    }
    // pair men with spots, cheapest first; a man only takes a spot within reach of his place in the line
    const pairs = [];
    slots.forEach((sl, k) => spots.forEach((sp, j) => { const d = Math.hypot(sp.x - sl.x, sp.y - sl.y); if (d <= S.reach) pairs.push({ k, j, c: d + sp.w }); }));
    pairs.sort((a, b) => a.c - b.c);
    const out = new Array(n).fill(null);
    for (const p of pairs) { if (out[p.k] || spots[p.j].used) continue; const sp = spots[p.j]; if (out.some(o => o && Math.hypot(o.x - sp.x, o.y - sp.y) < 1.05)) continue; sp.used = true; out[p.k] = { x: sp.x, y: sp.y, cover: sp.cover }; }
    // men left in the open close up on the ones in cover (a step behind them) so the squad stays together
    const inCover = out.filter(Boolean);
    let cx = 0, cy = 0; if (inCover.length) { for (const o of inCover) { cx += o.x; cy += o.y; } cx /= inCover.length; cy /= inCover.length; }
    for (let k = 0; k < n; k++) {
      if (out[k]) continue;
      let x = slots[k].x, y = slots[k].y;
      if (inCover.length * 2 >= n) { x += (cx - ax) * .5 - fx * 1.2; y += (cy - ay) * .5 - fy * 1.2; }
      if (!MAP.walkable(nav, G.map, x, y)) { const o = MAP.nearestOpen(nav, G.map, x, y); x = o.x; y = o.y; }
      // do not stand on top of someone: slide sideways along the line
      for (let tries = 0; tries < 6 && out.some(o => o && Math.hypot(o.x - x, o.y - y) < 1.05); tries++) { const sgn = tries % 2 ? -1 : 1; x += rx * sgn * (tries + 1) * .6; y += ry * sgn * (tries + 1) * .6; if (!MAP.walkable(nav, G.map, x, y)) { const o = MAP.nearestOpen(nav, G.map, x, y); x = o.x; y = o.y; } }
      out[k] = { x, y, cover: MAP.coverAt(G.map, x, y, x + fx * 10, y + fy * 10) };
    }
    return out;
  }
  /* Working (building, repairing): the men gather on the side of the job nearest the squad, a step out from it, side
     by side and facing it. Without this a working squad fell back to its fire line and cover spots up to 5 m off, its
     anchor drifted after the men, and once past the work range it walked back in: the squad kept wandering off. */
  function setWork(sq, w) {
    const key = w.kind + ':' + Math.round(w.x * 2) + ':' + Math.round(w.y * 2);   // a vehicle that moves half a metre gets new spots
    if (sq.workKey === key) return;
    sq.work = w; sq.workKey = key; sq.slots = null;
  }
  function workSlots(G, sq) {
    const w = sq.work, nav = MAP.navGrids(G.map).inf, alive = sq.models.filter(m => m.alive), n = alive.length, GAP = 1.3, OUT = 1.2;
    let pts = [];
    if (w.kind === 'ring') {
      const R = w.r + OUT, a0 = Math.atan2(sq.y - w.y, sq.x - w.x), da = GAP / R;
      for (let i = 0; i < n; i++) { const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * da; pts.push({ x: w.x + Math.cos(a) * R, y: w.y + Math.sin(a) * R }); }
    } else if (w.kind === 'box') {
      // walk the outline (a step outside it) from the point nearest the squad, alternating either way
      const hw = w.hw + OUT, hd = w.hd + OUT, P = 4 * (hw + hd);
      const at = t => { t = ((t % P) + P) % P; if (t < 2 * hw) return { x: w.x - hw + t, y: w.y - hd }; t -= 2 * hw; if (t < 2 * hd) return { x: w.x + hw, y: w.y - hd + t }; t -= 2 * hd; if (t < 2 * hw) return { x: w.x + hw - t, y: w.y + hd }; t -= 2 * hw; return { x: w.x - hw, y: w.y + hd - t }; };
      let best = 0, bd = 1e9; for (let t = 0; t < P; t += .5) { const q = at(t), d = U.dist2(q.x, q.y, sq.x, sq.y); if (d < bd) { bd = d; best = t; } }
      for (let i = 0; i < n; i++) pts.push(at(best + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * GAP));
    } else {
      // a wall or sandbag line: along it on the squad's side
      const L = Math.hypot(w.bx - w.ax, w.by - w.ay) || 1, ux = (w.bx - w.ax) / L, uy = (w.by - w.ay) / L;
      let nx = -uy, ny = ux; if ((sq.x - w.x) * nx + (sq.y - w.y) * ny < 0) { nx = -nx; ny = -ny; }
      for (let i = 0; i < n; i++) { const off = U.clamp((i % 2 ? 1 : -1) * Math.ceil(i / 2) * GAP, -L / 2, L / 2); pts.push({ x: w.x + ux * off + nx * OUT, y: w.y + uy * off + ny * OUT }); }
    }
    return pts.map(p => {
      if (!MAP.walkable(nav, G.map, p.x, p.y)) { const o = MAP.nearestOpen(nav, G.map, p.x, p.y); p = { x: o.x, y: o.y }; }
      return { x: p.x, y: p.y, cover: 'none', a: Math.atan2(w.y - p.y, w.x - p.x) };
    });
  }
  function holdSlots(G, sq) {
    // face: the way the player dragged, else the nearest enemy in sight, else the way the squad was walking
    let face = sq.faceSet ? sq.face : null;
    if (face == null) face = threatDir(G, sq, sq.x, sq.y);
    if (face == null) face = sq.face != null ? sq.face : sq.heading;
    sq.holdFace = face;
    return standPlan(G, sq, sq.x, sq.y, face);
  }
  /* crew positions round a deployed weapon (from art/crew_layout.json, artkit units -> metres) */
  function crewSlot(G, sq, k) {
    const c = sq.crew, h = c.heading, lay = G.layout && G.layout.weapons[(sq.owner >= 0 ? G.players[sq.owner].side : 'us') + '_' + sq.def.crewWeapon];
    const crew = lay ? lay.crew : [];
    let ox, oy;
    if (crew[k]) { ox = crew[k].x / 55; oy = -crew[k].y / 55; }
    else { ox = -2.2 - (k - crew.length) * .4; oy = (k - crew.length) % 2 ? 1.4 : -1.4; }
    return { x: c.x + Math.cos(h) * ox - Math.sin(h) * oy, y: c.y + Math.sin(h) * ox + Math.cos(h) * oy, rel: crew[k] ? crew[k].heading : 0, unit: crew[k] ? crew[k].unit : null };
  }

  function stepVehicleMove(G, v, dt) {
    const def = v.def;
    if (v.path && v.pathVer !== G.map.version && v.path.length) {
      if (MAP.pathOpen(MAP.navGrids(G.map).veh, G.map, v.x, v.y, v.path)) v.pathVer = G.map.version;
      else { const end = v.path[v.path.length - 1]; setPath(G, v, end.x, end.y); }
    }
    // a vehicle found inside an obstacle (a building raised round it, a wreck) is moved to open ground at once
    { const grid = MAP.navGrids(G.map).veh; if (!MAP.walkable(grid, G.map, v.x, v.y)) { const o = MAP.nearestOpen(grid, G.map, v.x, v.y, MAP.mainRegion(G.map, true)); v.x = o.x; v.y = o.y; if (v.path && v.path.length) { const end = v.path[v.path.length - 1]; setPath(G, v, end.x, end.y); } } }
    let target = null;
    if (v.path && v.path.length && (v.owner < 0 || (v.crit && v.crit.engine === 2))) { v.path = null; if (v.order.type !== 'attack') v.order = { type: 'idle' }; }
    if (v.path && v.path.length && !(v.order.type === 'attackMove' && v.engageT > G.t)) target = v.path[0];
    const eng = v.owner < 0 ? 0 : !v.crit ? 1 : v.crit.engine === 2 ? 0 : v.crit.engine === 1 ? .5 : 1;   // engine criticals; abandoned: nobody drives
    const accel = def.accel * Math.max(.3, eng), maxSp = def.speed * eng * (v.vet >= 3 && v.defId === 'us_chaffee' ? 1.33 : 1);
    const grid = MAP.navGrids(G.map).veh, rot = def.rot * Math.PI / 180;
    // the next waypoint already in a straight, clear line: head for it now instead of driving into the corner
    if (target && v.path.length > 1 && (v.skipT = (v.skipT || 0) - dt) <= 0) {
      v.skipT = .2;
      if (MAP.lineClear(grid, G.map, v.x, v.y, v.path[1].x, v.path[1].y)) { v.path.shift(); target = v.path[0]; }
    }
    if (target) {
      const dx = target.x - v.x, dy = target.y - v.y, d = Math.hypot(dx, dy);
      const rev = v.order.type === 'reverse' || v.autoRev;
      const want = Math.atan2(dy, dx) + (rev ? Math.PI : 0);
      v.heading = U.turnTo(v.heading, want, rot * dt);
      const off = Math.abs(U.angNorm(want - v.heading));
      // ease off smoothly with heading error rather than in steps; nearly stop only for a turn on the spot
      let desired = (off > 1.2 ? .15 : U.lerp(1, .35, off / 1.2)) * maxSp * (rev ? .45 : 1);
      if (v.path.length === 1) desired *= Math.min(1, d / 6 + .2);
      else {
        // brake ahead of a sharp corner so the turn is made rolling, not by overshooting and crawling back
        const n = v.path[1], turn = Math.abs(U.angNorm(Math.atan2(n.y - target.y, n.x - target.x) - Math.atan2(dy, dx)));
        const cornerSp = maxSp * U.clamp(1 - turn / 2.4, .3, 1), brake = (v.speed * v.speed - cornerSp * cornerSp) / (2 * accel) + 1;
        if (d < brake) desired = Math.min(desired, cornerSp);
      }
      v.speed = U.approach(v.speed, desired, accel * dt);
      if (d < 1.5 || (d < v.speed * dt * 2)) { v.path.shift(); if (!v.path.length) vehicleArrive(G, v); }
    } else {
      v.speed = U.approach(v.speed, 0, accel * 2 * dt);
      // told to face a way (right-drag, or the AI angling its front plate): turn there once stopped. Only a gun fixed in
      // the hull (StuG, Marder, Brummbär) gives way while it aims; a turret keeps firing while the hull turns, so a tank
      // that arrived tail-first under fire still swings its front round (it never did: it fired, so it never turned)
      if (v.faceTo != null && v.speed < .3) {
        const hullGun = v.weapons.length && !D.W[v.weapons[0].id].turret;
        if (hullGun && (v.order.type === 'attack' || G.t - v.lastFire < 3)) v.faceTo = null;
        else { v.heading = U.turnTo(v.heading, v.faceTo, rot * dt); if (Math.abs(U.angNorm(v.faceTo - v.heading)) < .02) v.faceTo = null; }
      }
    }
    if (v.speed > .01) {
      const dir = v.order.type === 'reverse' || v.autoRev ? -1 : 1;
      const sf = slopeFactor(G, v.x, v.y, v.x + Math.cos(v.heading) * dir * 3, v.y + Math.sin(v.heading) * dir * 3, .8);
      const nx = v.x + Math.cos(v.heading) * v.speed * sf * dt * dir, ny = v.y + Math.sin(v.heading) * v.speed * sf * dt * dir;
      if (MAP.walkable(grid, G.map, nx, ny) || !MAP.walkable(grid, G.map, v.x, v.y)) { v.x = nx; v.y = ny; v.dist += v.speed * dt; v.stuckT = 0; }
      else {
        // sidestep: try sliding past the corner before giving up
        const st = v.speed * dt * dir; let moved = false;
        for (const a of [.6, -.6, 1.2, -1.2]) { const sx = v.x + Math.cos(v.heading + a) * st, sy = v.y + Math.sin(v.heading + a) * st; if (MAP.walkable(grid, G.map, sx, sy)) { v.x = sx; v.y = sy; v.dist += Math.abs(st); moved = true; break; } }
        if (!moved) { v.speed *= .5; v.stuckT += dt; }
        // backing out goes to open ground joined to the battlefield: a lone open cell between sandbags and a house trapped vehicles
        if (v.stuckT > 1.2 && v.path && v.path.length) { const end = v.path[v.path.length - 1]; const o = MAP.nearestOpen(grid, G.map, v.x + Math.cos(v.heading + Math.PI) * 1.5, v.y + Math.sin(v.heading + Math.PI) * 1.5, MAP.mainRegion(G.map, true)); if (v.stuckT > 3) { v.x = o.x; v.y = o.y; } setPath(G, v, end.x, end.y); if (v.stuckT > 3) v.stuckT = 0; }
      }
      crush(G, v);
    }
    // vehicles push each other apart
    for (const o of G.ents) {
      if (o === v || o.type !== 'vehicle' || o.dead) continue;
      const dx = v.x - o.x, dy = v.y - o.y, d = Math.hypot(dx, dy), r = (v.def.width + o.def.width) * .6 + 1;
      if (d < r && d > .01) { const push = (r - d) * .5 * dt * 4, px = v.x + dx / d * push, py = v.y + dy / d * push; if (MAP.walkable(MAP.navGrids(G.map).veh, G.map, px, py)) { v.x = px; v.y = py; } }
    }
  }
  function vehicleArrive(G, v) {
    v.autoRev = false;
    if (v.unloadAt) { v.unloadAt = null; v.order = { type: 'idle' }; v.unloadT = G.t + D.TRANSPORT.unload; return; }
    if (v.queue && v.queue.length && v.order.type !== 'attack') { v.order = { type: 'idle' }; nextQueued(G, v); return; }
    if (v.order.type !== 'attack') { if (v.order.faceSet && v.order.type !== 'reverse') v.faceTo = v.order.face; v.order = { type: 'idle' }; }
  }
  function crush(G, v) {
    for (const c of MAP.coversNear(G.map, v.x, v.y)) {
      if (!c.alive) continue;
      const can = (v.def.soft ? ['wire'] : D.classRules(v).crush || ['wire']).includes(c.kind) || (v.def.dozer && (c.kind === 'tanktrap' || c.kind === 'wall'));   // class rule (DATA.CLASSES.vehicle)
      if (!can) continue;
      // a dozer blade reaches ahead of the tank, so it breaks tank traps it can't drive over
      const reach = v.def.dozer ? v.def.length * .5 + 1.6 : v.def.width * .5 + .3;
      if (U.segDist2(v.x, v.y, c.ax, c.ay, c.bx, c.by) >= reach * reach) continue;
      // only the pieces under the tracks go flat; the rest of the line stays standing
      let near = -1, nd = 1e9;
      for (let i = 0; i < c.php.length; i++) {
        const p = MAP.pieceAt(c, i), d = Math.hypot(p.x - v.x, p.y - v.y);
        if (d < nd) { nd = d; near = i; }
        if (d < reach + .5) c.php[i] = 0;
      }
      c.php[near] = 0;                                   // at least the piece it is on
      for (let i = 0; i < c.php.length; i++) if (c.php[i] <= 0) { const p = MAP.pieceAt(c, i); G.fx.push({ kind: 'chunks', x: p.x, y: p.y, t: G.t, life: .9, mat: c.kind, n: 5, seed: (G.rng() * 1e6) | 0, from: v.heading }); }
      MAP.breakCover(G.map, c, G);
    }
  }

  /* ---------------- territory, capture, economy ---------------- */
  function updateTerritory(G) {
    const m = G.map;
    for (const S of m.sectors) { if (S.base >= 0) S.owner = S.base; else S.owner = m.points[S.point].owner; S.supplied = false; }
    for (const P of G.players) {
      const start = m.sectors.find(S => S.base === P.slot); if (!start) continue;
      const stack = [start], seen = new Set([start.id]);
      while (stack.length) { const S = stack.pop(); S.supplied = true; for (const n of S.neigh) { const N = m.sectors[n]; if (!seen.has(n) && N.owner === P.slot) { seen.add(n); stack.push(N); } } }
    }
    for (const p of m.points) {
      const paying = p.owner >= 0 && m.sectors[p.sector].supplied;
      if (p.paying && !paying && p.owner === p.payOwner) event(G, p.owner, 'lost', 'Point cut off: no income', p.x, p.y);
      p.paying = paying; p.payOwner = p.owner;
    }
  }
  /* would this point be joined to slot's supplied territory if slot held it? only joined points pay income.
     Any point can be captured; a cut-off one still counts as a victory point but pays no resources. */
  function connected(G, slot, p) {
    const S = G.map.sectors[p.sector];
    if (p.owner === slot) return S.supplied;
    for (const n of S.neigh) { const N = G.map.sectors[n]; if (N.owner === slot && N.supplied) return true; }
    return false;
  }
  function stepCapture(G, dt) {
    for (const p of G.map.points) {
      const rate = [0, 0];
      for (const e of G.ents) {
        if (e.dead || e.owner < 0 || e.type === 'building') continue;
        if (e.type === 'squad' && (e.retreating || e.garrison != null || !e.models.some(m => m.alive) || e.suppState === 2)) continue;
        const mult = e.type === 'squad' ? (e.def.capture || 1) : (e.def.capture || 0);
        if (!mult) continue;
        if (U.dist2(e.x, e.y, p.x, p.y) > p.radius * p.radius) continue;
        rate[e.owner] = Math.max(rate[e.owner], mult * (e.vet >= 1 && e.defId === 'de_pioneers' ? 1.33 : 1));
      }
      // a resource cache standing on it: the point can't be taken until the cache is destroyed (CoH3)
      const cache = liveCache(G, p); p.locked = !!(cache && cache.built >= 1 && cache.owner === p.owner && p.owner >= 0);
      if (p.locked) rate[1 - p.owner] = 0;
      if (rate[0] && rate[1]) { p.contested = true; continue; }
      p.contested = false;
      const side = rate[0] ? 0 : rate[1] ? 1 : -1;
      if (side < 0) { if (p.owner < 0 && p.cap > 0) p.cap = Math.max(0, p.cap - dt / D.ECON.captureTime * .5); continue; }
      if (p.owner === side) { p.cap = 1; continue; }
      const step = rate[side] * dt / D.ECON.captureTime;
      if (p.owner >= 0) {             // decapture first
        p.cap -= step;
        if (p.cap <= 0) { const lost = p.owner; p.owner = -1; p.cap = 0; p.capSide = side; updateTerritory(G); event(G, lost, 'lost', 'Losing territory!', p.x, p.y); }
      } else {
        if (p.capSide !== side) { p.capSide = side; p.cap = Math.max(0, p.cap - step); if (p.cap > 0) continue; }
        p.cap += step;
        if (p.cap >= 1) { p.cap = 1; p.owner = side; updateTerritory(G); event(G, side, 'captured', (p.type === 'victory' ? 'Victory point' : 'Point') + ' captured' + (G.map.sectors[p.sector].supplied ? '' : ': cut off, no income'), p.x, p.y); }
      }
    }
  }
  function stepEconomy(G, dt) {
    const E = D.ECON;
    for (const P of G.players) {
      const inc = { mp: Math.max(E.baseIncome.mp * .25, E.baseIncome.mp - P.upkeep), mu: E.baseIncome.mu, fu: E.baseIncome.fu };
      for (const p of G.map.points) {
        if (p.owner !== P.slot || !G.map.sectors[p.sector].supplied) continue;
        const v = E.point[p.type], c = liveCache(G, p), k = c && c.built >= 1 && c.owner === P.slot ? 1 + D.DEFENCES[c.defId].bonus : 1;
        inc.mu += v.mu * k; inc.fu += v.fu * k;
      }
      if (P.level) for (const r in inc) inc[r] *= P.level.inc[r];   // AI difficulty
      P.income = inc;
      P.res.mp += inc.mp / 60 * dt; P.res.mu += inc.mu / 60 * dt; P.res.fu += inc.fu / 60 * dt;
    }
    // victory points
    const held = [0, 0];
    for (const p of G.map.points) if (p.type === 'victory' && p.owner >= 0) held[p.owner]++;
    G.players[0].vpHeld = held[0]; G.players[1].vpHeld = held[1];
    const diff = held[0] - held[1];
    if (diff) { const loser = diff > 0 ? 1 : 0; G.players[loser].vp -= Math.abs(diff) * E.vpDrainPerDiff * dt; }
    for (const P of G.players) if (P.vp <= 0 && !G.over) { P.vp = 0; G.over = { winner: 1 - P.slot, reason: 'Victory points' }; }
  }

  /* ---------------- reinforcement, retreat healing, upgrades ---------------- */
  function nearReinforcePoint(G, sq) {
    for (const e of G.ents) {
      if (e.dead || e.owner !== sq.owner) continue;
      if (e.type === 'building' && e.def.reinforce && e.built >= 1 && U.dist2(e.x, e.y, sq.x, sq.y) < (Math.max(e.w, e.d) / 2 + 16) ** 2) return e;
      if (e.type === 'vehicle' && e.def.reinforces && U.dist2(e.x, e.y, sq.x, sq.y) < D.TRANSPORT.reinforceReach ** 2) return e;
    }
    for (const h of G.map.houses) if (h.role === 'medical' && !h.dead && h.owner === sq.owner && U.dist2(h.x, h.y, sq.x, sq.y) < (D.BUNKER.medical.reach + h.w / 2) ** 2) return { type: 'bunker', x: h.x, y: h.y, def: {} };
    return null;
  }
  /* Engineers standing idle next to a damaged vehicle of their own side get to work on it (the AI sends its engineers to
     repair on purpose; this catches the player's too, e.g. a tank pulled back to base beside them). Out of combat only. */
  const AUTO_REPAIR = { reach: 14, every: 1, quiet: 5 };
  function autoRepair(G, sq) {
    if (!sq.def.builder || sq.retreating || sq.garrison != null || sq.order.type !== 'idle' || (sq.path && sq.path.length) || (sq.queue && sq.queue.length) || (sq.buildQueue && sq.buildQueue.length)) return;
    if ((sq.autoRepT || 0) > G.t || G.t - sq.lastHit < AUTO_REPAIR.quiet) return;
    sq.autoRepT = G.t + AUTO_REPAIR.every;
    let best = null, bd = AUTO_REPAIR.reach ** 2;
    for (const v of G.ents) {
      if (v.dead || v.type !== 'vehicle' || v.owner !== sq.owner || v.hp >= v.maxHp || v.speed > .6 || G.t - v.lastHit < AUTO_REPAIR.quiet) continue;
      const d = U.dist2(v.x, v.y, sq.x, sq.y); if (d < bd) { bd = d; best = v; }
    }
    if (best) orderEnt(G, sq, { type: 'repair', target: best.id });
  }
  /* a vehicle of the player's that is badly hurt: say so once, so it can be pulled back for repairs */
  function vehicleWatch(G, v) {
    if (v.owner < 0) return;
    const f = v.hp / v.maxHp;
    if (f < .35 && !v.lowWarned) { v.lowWarned = true; event(G, v.owner, 'lost', v.def.name + ' badly damaged: pull it back for repairs', v.x, v.y); }
    else if (f > .6) v.lowWarned = false;
  }
  function stepSquadSupport(G, sq, dt) {
    autoRepair(G, sq);
    const P = G.players[sq.owner], alive = sq.models.filter(m => m.alive).length;
    const inCombat = G.t - sq.lastHit < 4;
    const rp = (alive < sq.maxModels || sq.upgrading || alive) ? nearReinforcePoint(G, sq) : null;
    if (sq.upgrading) {
      sq.upgrading.t += dt;
      if (sq.upgrading.t >= sq.upgrading.total) {
        const u = sq.def.upgrades.find(x => x.id === sq.upgrading.id); sq.upgrades.add(u.id); sq.upgrading = null;
        if (u.swap) { const m = sq.models[u.swap.index]; if (m) { m.sprite = u.swap.sprite; m.weapon = u.swap.weapon; } }
        event(G, sq.owner, 'upgrade', u.name + ' fitted', sq.x, sq.y);
      }
    }
    if (rp && !inCombat) {
      // healing is no longer done here: only medical sources heal (CoH3), see stepHealing
      if (alive && alive < sq.maxModels && P.autoReinforce && !sq.retreating && !sq.def.emplaced) {
        sq.reinforceT += dt;
        const cost = { mp: sq.def.reinforce };
        if (sq.reinforceT >= 4.5 && canAfford(P, cost)) {
          sq.reinforceT = 0; pay(P, cost);
          const dead = sq.models.find(m => !m.alive);
          const i = dead.i, nm = makeModel(G, sq, i, rp.x + G.rng.range(-2, 2), rp.y + G.rng.range(-2, 2));
          const p = MAP.nearestOpen(MAP.navGrids(G.map).inf, G.map, nm.x, nm.y); nm.x = p.x; nm.y = p.y;
          sq.models[sq.models.indexOf(dead)] = nm; sq.slots = null; popRecount(G);
        }
      } else sq.reinforceT = 0;
    } else sq.reinforceT = 0;
  }

  /* ---------------- mines (CoH3: engineers lay them; hidden from the enemy until a minesweeper finds them) ---------------- */
  /* where a mine can go: open ground on the map, clear of houses and of other mines */
  function canMine(G, owner, id, x, y) {
    const def = D.MINES[id], m = G.map; if (!def) return 'Unknown';
    if (def.side !== G.players[owner].side) return 'Not this army';
    if (x < 2 || y < 2 || x > m.w - 2 || y > m.h - 2) return 'Off the map';
    if (!MAP.walkable(MAP.navGrids(m).inf, m, x, y) || MAP.houseAt(m, x, y, .5)) return 'Ground not clear';
    if ((G.mines || []).some(q => q.alive && Math.hypot(q.x - x, q.y - y) < 2)) return 'Too close to another mine';
    return null;
  }
  const hasSweeper = sq => sq.type === 'squad' && sq.upgrades && sq.upgrades.has('sweeper');
  function mineAt(G, x, y, r, slot) {   // a live mine near (x, y) that `slot` can see
    let best = null, bd = r * r;
    for (const q of G.mines || []) if (q.alive && (q.owner === slot || q.seen[slot])) { const d = U.dist2(q.x, q.y, x, y); if (d < bd) { bd = d; best = q; } }
    return best;
  }
  function orderDefuse(G, sq, o) {
    const mn = (G.mines || [])[o.mine];
    if (!hasSweeper(sq)) { event(G, sq.owner, 'error', 'Needs the Hazard Removal Package', sq.x, sq.y); return; }
    if (!mn || !mn.alive || mn.owner === sq.owner || !mn.seen[sq.owner]) return;
    if (sq.crew && sq.crew.state !== 'packed') return;
    sq.order = { type: 'defuse', mine: mn.id, t: 0 }; sq.forceTarget = null; sq.slots = null; sq.buildQueue = []; setPath(G, sq, mn.x, mn.y);
  }
  function stepDefuse(G, sq, dt) {
    const mn = G.mines[sq.order.mine];
    if (!mn || !mn.alive) { sq.order = { type: 'idle' }; sq.building = false; return; }
    const d = Math.hypot(sq.x - mn.x, sq.y - mn.y);
    if (d > (sq.building ? 4.5 : 2.5)) { sq.building = false; if (!sq.path || !sq.path.length) setPath(G, sq, mn.x, mn.y); return; }
    sq.path = null; sq.building = true; sq.buildAt = { x: mn.x, y: mn.y };
    setWork(sq, { kind: 'ring', x: mn.x, y: mn.y, r: .5 });
    sq.order.t += dt;
    if (sq.order.t >= D.SWEEPER.sweeper.defuse) {
      mn.alive = false; mn.defused = true; sq.order = { type: 'idle' }; sq.building = false;
      event(G, sq.owner, 'built', D.MINES[mn.defId].name + ' defused', mn.x, mn.y);
      addXp(G, sq, 20);
    }
  }
  /* sweepers find enemy mines within their detection range; an armed mine goes off under an enemy */
  function stepMines(G, dt) {
    const ms = G.mines; if (!ms || !ms.length) return;
    if ((G.t * 4 | 0) !== ((G.t - dt) * 4 | 0)) {
      const R = D.SWEEPER.sweeper.detect;
      for (const e of G.ents) if (!e.dead && hasSweeper(e)) {
        const r = R + (e.vet >= 1 ? 10 : 0);   // Superior Fieldcraft: +10 detection range (CoH3, veterancy)
        for (const q of ms) if (q.alive && q.owner !== e.owner && !q.seen[e.owner] && U.dist2(q.x, q.y, e.x, e.y) < r * r) { q.seen[e.owner] = true; event(G, e.owner, 'alert', 'Mine detected', q.x, q.y); }
      }
    }
    for (const q of ms) {
      if (!q.alive || q.built < 1) continue;
      const def = D.MINES[q.defId];
      let hit = null;
      for (const e of G.ents) {
        if (e.dead || e.owner < 0 || e.owner === q.owner) continue;
        if (e.type === 'vehicle') { if (U.dist2(e.x, e.y, q.x, q.y) < (e.def.length / 2 + def.trigger) ** 2) { hit = e; break; } }
        else if (e.type === 'squad' && def.kind === 'ap' && e.garrison == null && !(e.order.type === 'defuse' && e.order.mine === q.id)) {
          if (Math.abs(e.x - q.x) > 12 || Math.abs(e.y - q.y) > 12) continue;
          if (e.models.some(m => m.alive && U.dist2(m.x, m.y, q.x, q.y) < def.trigger * def.trigger)) { hit = e; break; }
        }
      }
      if (!hit) continue;
      q.alive = false; q.firedT = G.t;
      const src = G.byId.get(q.by) || null;
      const who = hit.owner;   // the blast can leave a vehicle abandoned (owner -1): count it for the side that drove it
      COMBAT.mineBlast(G, q, def, hit, src);
      G.players[who].mineHits = (G.players[who].mineHits || 0) + 1;
      event(G, who, 'lost', hit.def.name + ' hit a mine', q.x, q.y);
    }
  }

  /* ---------------- main step ---------------- */
  function step(G, dt) {
    if (G.over) return;
    G.t += dt;
    for (const e of G.ents) {
      if (e.dead) continue;
      if (e.type === 'squad') {
        if (!e.models.some(m => m.alive)) { kill(G, e); continue; }
        // team weapon timers
        if (e.crew) {
          if (e.crew.state === 'setting') { e.crew.t -= dt; if (e.crew.t <= 0) e.crew.state = 'deployed'; }
          else if (e.crew.state === 'tearing') { e.crew.t -= dt; if (e.crew.t <= 0) { e.crew.state = 'packed'; e.x = e.crew.x; e.y = e.crew.y; } }
        }
        if (e.order.type === 'build') { if (!stepBuild(G, e, dt)) e.order = { type: 'idle' }; }
        else if (e.order.type === 'repair') stepRepair(G, e, dt);
        else if (e.order.type === 'convert') stepConvert(G, e, dt);
        else if (e.order.type === 'defuse') stepDefuse(G, e, dt);
        else e.building = false;
        if (e.order.type === 'ability') stepAbility(G, e, dt);
        if (e.order.type === 'garrison') stepGarrisonOrder(G, e);
        if (e.order.type === 'pickup') stepPickup(G, e);
        if (e.order.type === 'recrew') stepRecrew(G, e);
        if (e.order.type === 'board') stepBoard(G, e);
        if (e.garrison != null) stepGarrisoned(G, e, dt); else stepSquadMove(G, e, dt);
        stepSquadSupport(G, e, dt);
      } else if (e.type === 'vehicle') {
        stepVehicleMove(G, e, dt);
        vehicleWatch(G, e);
        if (e.cargo && e.cargo.length) stepCargo(G, e, dt);
        if (e.converting) stepConversion(G, e, dt);
      }
      if (e.type !== 'building' && e.queue && e.queue.length && !e.dead && readyForNext(e)) nextQueued(G, e);   // a building's queue is its production line
    }
    finishBoarding(G);
    COMBAT.step(G, dt);
    stepDrops(G);
    stepMines(G, dt);
    stepBuildings(G, dt);
    stepBunkers(G, dt);
    stepHealing(G, dt);
    stepCapture(G, dt);
    stepEconomy(G, dt);
    if ((G.t * 4 | 0) !== ((G.t - dt) * 4 | 0)) FOG.update(G);
    if ((G.t | 0) !== ((G.t - dt) | 0)) popRecount(G);
    // lose condition: HQ destroyed or nothing left
    for (const P of G.players) if (!G.over && !hqOf(G, P.slot)) G.over = { winner: 1 - P.slot, reason: 'Headquarters destroyed' };
    // tidy dead entities
    if (G.ents.some(e => e.dead && e.reap < G.t)) { G.ents = G.ents.filter(e => !(e.dead && e.reap < G.t)); }
    if (G.corpses && G.corpses.length > 120) G.corpses.splice(0, G.corpses.length - 120);
  }
  function kill(G, e) {
    if (e.dead) return;
    e.dead = true; e.reap = G.t + .1; e.deadT = G.t;
    if (e.type === 'squad' && e.garrison != null) { const h = G.map.houses[e.garrison]; if (h && h.occ === e.id) h.occ = null; }
    if (e.type === 'building') { stampBuilding(G, e, false); G.fx.push({ kind: 'boom', x: e.x, y: e.y, t: G.t, big: 2, life: 4.5, src: 'wreck', snd: 'collapse' }); if (e.def.cost) { const still = G.ents.some(b => b !== e && !b.dead && b.type === 'building' && b.owner === e.owner && b.defId === e.defId); if (!still) G.players[e.owner].built.delete(e.defId); } }
    if (e.type === 'vehicle' && e.cargo && e.cargo.length) unloadAll(G, e, D.TRANSPORT.deathLoss);
    if (e.type === 'vehicle') {
      G.wrecks = G.wrecks || [];
      const w = { defId: e.defId, art: e.def.art, x: e.x, y: e.y, heading: e.heading, turret: e.turret, t: G.t, side: e.def.side };
      G.wrecks.push(w);
      const L = e.def.length * .5, c = Math.cos(e.heading), s = Math.sin(e.heading);
      G.map.addCover('wreck', e.x - c * L, e.y - s * L, e.x + c * L, e.y + s * L, { cover: 'heavy', blocksV: true, hp: 600 });
      G.fx.push({ kind: 'boom', x: e.x, y: e.y, t: G.t, big: 1.5, life: 4.5, src: 'wreck', snd: 'vehicle' });
    }
    G.byId.delete(e.id);
    popRecount(G);
  }

  return { DT, busy, canBoard, boardBlock, conversionBlock, buildingUpgradeBlock, healSources, healRateAt, unloadAll, canMine, mineAt, hasSweeper, cachePoint, liveCache, manEmplacement, abandonVehicle, STAND, standPlan, threatDir, damageHouse, houseOf, GARRISON, DROPS, onModelDeath, canPickUp, create, step, issue, unfinishedPit, spawnSquad, spawnVehicle, placeBuilding, canPlace, lineSections, sealsBase, buildReqMissing, canPit, prodBlock, canAfford, pay, unitDef, hqOf,
    vetBonus, addXp, event, kill, crewSlot, crewReady, weaponOf, isPinned, updateTerritory, connected, nearReinforcePoint, popRecount, setPath, enemyOf, setup, teardown };
})();
if (typeof module !== 'undefined') module.exports = SIM;
