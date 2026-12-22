/* Skirmish AI: plays by the same rules and sees through the same fog as the player. Each second it spends
   resources (units and buildings in tech order), sends squads to the points worth taking or defending, pulls back
   squads and vehicles that are losing, sets up team weapons facing the enemy, throws grenades at enemies in cover
   and points anti-tank units at enemy vehicles. */
const AI = (() => {
  const D = DATA;
  /* unit wishes by phase: [unit, weight]; tech follows TECH below */
  const PLAN = {
    de: { early: [['de_grenadiers', 3], ['de_hmg', 2.2], ['de_mortar', 1.2], ['de_pioneers', .4], ['de_bike', .2], ['de_kettenkrad', .3]], mid: [['de_grenadiers', 2], ['de_hmg', 1.2], ['de_mortar', 1.2], ['de_schreck', 1.5], ['de_221', 1.2], ['de_222', 1.2], ['de_pz2', 1.2], ['de_marder', 1.2], ['de_flak30', .6], ['de_wirbelwind', 1], ['de_nebel', .7], ['de_panzergrenadiers', 2], ['de_at_gun', 1.2], ['de_stug', 2], ['de_251', 1], ['de_sniper', .5]], late: [['de_pz4', 3], ['de_brummbaer', 1], ['de_wirbelwind', .8], ['de_panther', 1.2], ['de_tiger', .8], ['de_stoss', 1.5], ['de_stug', 2], ['de_panzergrenadiers', 1.5], ['de_grenadiers', 1.5], ['de_at_gun', 1], ['de_pz2', 1]] },
    us: { early: [['us_riflemen', 3], ['us_hmg', 2], ['us_mortar', 1.2], ['us_engineers', .4], ['us_jeep', 2], ['us_scouts', .5]], mid: [['us_riflemen', 2], ['us_hmg', 2], ['us_mortar', 1.2], ['us_bazooka', 1.5], ['us_m8', 2], ['us_at_gun', 1.2], ['us_halftrack', 1], ['us_sniper', .5], ['us_chaffee', 1.5], ['us_stuart', 1.2]], late: [['us_sherman', 3], ['us_hellcat', 1.5], ['us_dozer', 1], ['us_m10', 1.2], ['us_pershing', 1.2], ['us_riflemen', 2], ['us_at_gun', 1], ['us_bazooka', 1]] },
  };
  /* a house or field work a squad can go into: not a cache, a gun pit or a converted bunker */
  const holdable = h => !h.noGarrison && !h.role;
  const CAP = { de_brummbaer: 1, de_wirbelwind: 1, de_nebel: 1, de_flak30: 1, de_kettenkrad: 1, us_dozer: 1, de_tiger: 1, us_pershing: 1, de_stoss: 2, us_scouts: 1, de_bike: 1, us_jeep: 1, de_mortar: 1, us_mortar: 1, de_hmg: 2, us_hmg: 2, de_sniper: 1, us_sniper: 1, de_251: 1, us_halftrack: 1 };
  /* Tech order and when each step is taken: once `army` squads are out or after `t` seconds, and (until `vehUntil` s) once
     `veh` fighting vehicles are out. Like a CoH3 player, the German AI picks one tier-2 Kompanie for the match (either
     unlocks the Panzer Kompanie) and adds the other only late; one vehicle, not two, before the top building. (Before:
     the German AI built both, then wanted two vehicles before the Panzer Kompanie, and the fuel never added up to a tank
     in 20 minutes.) The vehicle wanted before the top building is why the AI fields any at all: without it, it saved
     its fuel for the next building the whole game. standIn: the gate numbers. */
  const TECH = {
    us: () => [
      { b: 'us_barracks', army: 0, t: 0 },
      { b: 'us_motorpool', army: 4, t: 240 },
      { b: 'us_wsc', army: 6, t: 360 },
      { b: 'us_depot', army: 8, t: 480, veh: 1, vehUntil: 840 },
    ],
    de: (S, G) => {
      const first = S.branch || (S.branch = G.rng() < .5 ? 'de_luftwaffe' : 'de_pzgren'), other = first === 'de_luftwaffe' ? 'de_pzgren' : 'de_luftwaffe';
      return [
        { b: 'de_infanterie', army: 0, t: 0 },
        { b: first, army: 4, t: 220 },
        { b: 'de_panzer', army: 8, t: 480, veh: 1, vehUntil: 840 },
        { b: other, army: 12, t: 1080, veh: 2, vehUntil: 1200 },
      ];
    },
  };
  const TOP = { us: 'us_depot', de: 'de_panzer' };
  /* Which AI hurries its top building and first tank (spend, field works; docs/plan/coh3-gap-analysis.md 41). Only the
     US: its first tank comes from its fourth building, Germany's StuG from its second. With both hurrying, Germany's
     tanks came sooner too. */
  const HURRY = { us: true, de: false };
  const isFightingVehicle = def => def && def.armor && (def.cost.fu || 0) > 0 && !def.reinforces;
  /* what can hurt armour: anti-tank guns and rockets, and cannon that go through a light tank's front */
  const isAntiTank = def => !!def && (def.weapons || []).some(x => D.W[x] && (D.W[x].kind === 'at' || (D.W[x].kind === 'cannon' && D.W[x].pen[0] > 150)));
  /* enemy armour seen is remembered this long (s): it drives off, but it is still out there */
  const ARMOUR_MEMORY = 150;
  /* difficulty: how often it thinks and how well it dodges (DATA.AI_LEVELS); a side with none set plays as Hard */
  const levelOf = (G, slot) => G.players[slot].level || D.AI_LEVELS.hard;
  function step(G, slot) {
    const S = (G.ai || (G.ai = {}))[slot] || (G.ai[slot] = {}), me = G.players[slot];
    dodge(G, slot);
    if ((S.t || 0) > G.t) return;
    S.t = G.t + levelOf(G, slot).think;
    threatLayer(G, slot);
    const mine = G.ents.filter(e => !e.dead && e.owner === slot);
    spend(G, me, mine, S);
    fortify(G, me, mine, S);
    mines(G, me, mine, S);
    command(G, me, mine, S);
  }

  /* Field works: now and then an idle builder digs a fighting position by a point we hold on the side facing the
     enemy and lays a sandbag line in front of it (CoH3 engineers fortify held points). A few positions at most, and
     only with manpower to spare, so it never starves the army or the tech. */
  const FORT = { every: 20, maxPits: { us: 2, de: 3 }, spare: 120, from: 120 };
  function fortify(G, me, mine, S) {
    // the sandbags that go with a finished position
    for (const e of mine) if (e.fortQueue && e.type === 'squad' && !e.retreating && e.order.type !== 'build' && !e.buildQueue.length) { const o = e.fortQueue; e.fortQueue = null; SIM.issue(G, [e.id], o); }
    // man our empty positions: the nearest machine-gun team, else an infantry squad holding near it
    if ((S.manT || 0) < G.t) {
      S.manT = G.t + 3;
      for (const h of G.map.houses) {
        if (!h.pit || h.dead || h.built < 1 || h.occ != null || h.owner !== me.slot || !holdable(h) || mine.some(e => e.order && e.order.type === 'garrison' && e.order.house === h.id)) continue;
        const free = e => e.type === 'squad' && !e.retreating && e.garrison == null && !e.def.builder && e.order.type !== 'attack' && e.suppState < 2;
        const near = (e, r) => U.dist2(e.x, e.y, h.x, h.y) < r * r;
        // machine guns take positions through mgPlan (only one that watches the way in); riflemen man the rest, and only
        // when there is something coming
        const threat = G.ents.some(o => !o.dead && o.owner === 1 - me.slot && o.type !== 'building' && U.dist2(o.x, o.y, h.x, h.y) < 55 * 55 && FOG.visible(G, me.slot, o));
        const inf = !threat ? null : mine.filter(e => free(e) && !e.crew && near(e, 18)).sort((a, b) => U.dist2(a.x, a.y, h.x, h.y) - U.dist2(b.x, b.y, h.x, h.y))[0];
        if (inf) SIM.issue(G, [inf.id], { type: 'garrison', house: h.id });
      }
    }
    patchGaps(G, me, mine, S);
    fixWorks(G, me, mine, S);
    if (G.t < FORT.from || (S.fortT || 0) > G.t) return;
    S.fortT = G.t + FORT.every;
    // a position left half dug (its diggers retreated or died): a free builder goes back and finishes it
    const half = G.map.houses.find(h => h.pit && !h.dead && h.built < 1 && h.owner === me.slot && !mine.some(e => e.buildQueue && e.buildQueue.some(j => j.kind === 'pit' && j.id === h.id)));
    if (half) {
      const b = mine.filter(e => e.type === 'squad' && e.def.builder && !e.retreating && e.order.type !== 'build' && e.order.type !== 'repair' && e.suppState < 1 && G.t - e.lastHit > 8)
        .sort((x, y) => U.dist2(x.x, x.y, half.x, half.y) - U.dist2(y.x, y.y, half.x, half.y))[0];
      if (b) SIM.issue(G, [b.id], { type: 'build', what: half.defId, x: half.x, y: half.y });
      return;                                              // no new one while one is still open
    }
    if (fieldWorks(G, me, mine, S)) return;
    const id = me.side + '_position', def = D.DEFENCES[id]; if (!def) return;
    const b = mine.find(e => e.type === 'squad' && e.def.builder && !e.retreating && e.order.type !== 'build' && e.order.type !== 'repair' && !e.buildQueue.length && !e.fortQueue && G.t - e.lastHit > 5);
    if (!b || me.res.mp < (def.cost.mp || 0) + FORT.spare || S.topReady) return;
    const pits = G.map.houses.filter(h => h.pit && !h.dead && h.owner === me.slot && (h.defId === id || h.bunker));
    if (pits.length >= FORT.maxPits[me.side]) return;
    const hq = SIM.hqOf(G, me.slot), foe = SIM.hqOf(G, 1 - me.slot); if (!hq || !foe) return;
    const held = G.map.points.filter(p => p.owner === me.slot && !pits.some(h => U.dist2(h.x, h.y, p.x, p.y) < 20 * 20) && Math.hypot(p.x - hq.x, p.y - hq.y) < 90)
      .sort((a, c) => Math.hypot(a.x - foe.x, a.y - foe.y) - Math.hypot(c.x - foe.x, c.y - foe.y));
    const gun = D.W[me.side === 'us' ? 'm1919' : 'mg42'], R = gun.rng[2] * .9, arcHalf = gun.arc / 2 * Math.PI / 180;
    for (const p of held) {
      // dig where a machine gun in it would see the enemy's way in; skip points where no spot sees it
      const route = approach(G, me.slot, p), ahead = Math.atan2(foe.y - p.y, foe.x - p.x);
      let pick = null;
      for (const off of [0, .6, -.6, 1.1, -1.1, 1.6, -1.6]) for (const r of [p.radius + 4, p.radius + 7]) {
        const a = ahead + off, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r;
        if (SIM.canPit(G, me.slot, id, x, y)) continue;
        const v = routeView(G, route, x, y, R, arcHalf, false); if (!v || v.watch <= 0) continue;
        const sc = v.watch - Math.abs(off) * .5;
        if (!pick || sc > pick.sc) pick = { x, y, face: v.face, sc };
      }
      if (pick) {
        const { x, y, face } = pick;
        SIM.issue(G, [b.id], { type: 'build', what: id, x, y, face });
        // and a sandbag line 4 m in front of it, across the line of fire
        const fx = x + Math.cos(face) * 4.2, fy = y + Math.sin(face) * 4.2, px = -Math.sin(face) * 3, py = Math.cos(face) * 3;
        const sb = { type: 'build', what: 'sandbags', x: fx - px, y: fy - py, x2: fx + px, y2: fy + py };
        // only on open ground: not into a house, onto a wall or other cover, across a road, or into the position itself
        const nav = MAP.navGrids(G.map).inf; let clear = SIM.lineSections(G, 'sandbags', sb.x, sb.y, sb.x2, sb.y2).every(q => !q.err);
        for (let t = 0; t <= 1.0001 && clear; t += .125) { const qx = sb.x + (sb.x2 - sb.x) * t, qy = sb.y + (sb.y2 - sb.y) * t; if (!MAP.walkable(nav, G.map, qx, qy) || MAP.houseAt(G.map, qx, qy, 1) || G.map.road[(qy | 0) * G.map.w + (qx | 0)]) clear = false; }
        if (clear) b.fortQueue = sb;
        return;
      }
    }
  }

  /* Caches, a bunker and a howitzer (CoH3 players fortify and dig in as the match goes on). One thing per pass, only with
     money the army and the tech don't need: a cache on a resource point well behind the front; for the Germans a Concrete
     Bunker by a held point, turned into an MG 42 bunker when munitions allow; once the tier-3 building stands, one
     howitzer emplacement behind the HQ facing the enemy. All stand-ins for how players use them. */
  const WORKS = { cacheFrom: 300, cacheMax: 2, cacheSpare: 90, howFrom: 480, howFuSpare: 40, bunkerFrom: 240, bunkerSpare: 120, mgMu: 100, saveFor: 60, restFor: 90 };
  /* the next field work due and its price, kept back from unit buying for WORKS.saveFor seconds at most, then not again
     for WORKS.restFor (2026-12-20: with the spare fieldWorks asked for on top, unit buying spent the manpower first and
     no bunker, cache or howitzer was built in 22 AI matches) */
  function worksDue(G, me, mine, S) {
    if (!mine.some(e => e.type === 'squad' && e.def.builder && !e.retreating)) return null;
    const side = me.side, works = G.map.houses.filter(h => h.pit && !h.dead && h.owner === me.slot);
    let want = null;
    const hd = D.DEFENCES[side + '_howitzer_pit'];
    if (hd && S.hadTank && G.t > WORKS.howFrom && me.built.has(hd.req) && !works.some(h => h.defId === side + '_howitzer_pit')) want = { id: 'how', mp: hd.cost.mp, fu: hd.cost.fu };
    const bd = D.DEFENCES[side + '_bunker'];
    if (!want && bd && G.t > WORKS.bunkerFrom && !works.some(h => h.bunker)) want = { id: 'bunker', mp: bd.cost.mp, fu: 0 };
    const cd = D.DEFENCES[side + '_cache'];
    if (!want && cd && G.t > WORKS.cacheFrom && works.filter(h => h.cache).length < WORKS.cacheMax) want = { id: 'cache', mp: cd.cost.mp, fu: 0 };
    if (!want) { S.works = null; return null; }
    const W = S.works && S.works.id === want.id ? S.works : (S.works = { id: want.id, from: G.t });
    W.saving = (G.t - W.from) % (WORKS.saveFor + WORKS.restFor) < WORKS.saveFor;
    // while saving, fieldWorks starts it at its bare price (no spare on top); unit buying may dip to 80% of a reserve,
    // so a quarter more is kept
    return W.saving ? { mp: want.mp * 1.25, fu: want.fu * 1.25 } : null;
  }
  function fieldWorks(G, me, mine, S) {
    if (S.topReady) return false;
    const side = me.side, hq = SIM.hqOf(G, me.slot), foe = SIM.hqOf(G, 1 - me.slot); if (!hq || !foe) return false;
    const free = mine.filter(e => e.type === 'squad' && e.def.builder && !e.retreating && e.order.type === 'idle' && !e.buildQueue.length && !e.fortQueue && G.t - e.lastHit > 6);
    const near = (b, x, y) => free.slice().sort((a, c) => U.dist2(a.x, a.y, x, y) - U.dist2(c.x, c.y, x, y))[0];
    if (!free.length) return false;
    const saved = id => S.works && S.works.saving && S.works.id === id;   // its price was kept for it: no spare needed
    const works = G.map.houses.filter(h => h.pit && !h.dead && h.owner === me.slot);
    // a bunker of ours not yet converted: an MG 42 in it with munitions to spare
    const bk = works.find(h => h.bunker && h.built >= 1 && !h.role && !h.converting && h.occ == null);
    if (bk && me.res.mu >= WORKS.mgMu) { SIM.issue(G, [near(null, bk.x, bk.y).id], { type: 'convert', house: bk.id, role: 'mg' }); return true; }
    // one howitzer emplacement once its building stands and the first tank is out (its 60 fuel used to come out of the tank's)
    const howId = side + '_howitzer_pit', hd = D.DEFENCES[howId];
    if (hd && S.hadTank && G.t > WORKS.howFrom && me.built.has(hd.req) && !works.some(h => h.defId === howId) && me.res.mp >= hd.cost.mp + (saved('how') ? 0 : 60) && me.res.fu >= hd.cost.fu + (saved('how') ? 0 : WORKS.howFuSpare)) {
      const away = Math.atan2(foe.y - hq.y, foe.x - hq.x);
      for (const r of [22, 28, 34, 18]) for (const off of [0, .5, -.5, 1, -1]) {
        const x = hq.x + Math.cos(away + off) * r, y = hq.y + Math.sin(away + off) * r;
        if (SIM.canPit(G, me.slot, howId, x, y)) continue;
        const S2 = MAP.sectorAt(G.map, x, y); if (S2.owner !== me.slot) continue;
        SIM.issue(G, [near(null, x, y).id], { type: 'build', what: howId, x, y, face: Math.atan2(foe.y - y, foe.x - x) }); return true;
      }
    }
    // a cache on a resource point well behind the front
    const cId = side + '_cache', cd = D.DEFENCES[cId];
    if (cd && G.t > WORKS.cacheFrom && works.filter(h => h.cache).length < WORKS.cacheMax && me.res.mp >= cd.cost.mp + (saved('cache') ? 0 : WORKS.cacheSpare)) {
      const p = G.map.points.filter(p => p.owner === me.slot && p.type !== 'victory' && !SIM.liveCache(G, p) && G.map.sectors[p.sector].supplied && Math.hypot(p.x - hq.x, p.y - hq.y) < Math.hypot(p.x - foe.x, p.y - foe.y) * .9 && !SIM.canPit(G, me.slot, cId, p.x, p.y))
        .sort((a, b) => Math.hypot(a.x - hq.x, a.y - hq.y) - (a.type !== 'standard' ? 40 : 0) - Math.hypot(b.x - hq.x, b.y - hq.y) + (b.type !== 'standard' ? 40 : 0))[0];   // resource points first
      if (p) { SIM.issue(G, [near(null, p.x, p.y).id], { type: 'build', what: cId, x: p.x, y: p.y }); return true; }
    }
    // the Germans: one Concrete Bunker by the held point nearest the enemy that is still close to home
    const bId = side + '_bunker', bd = D.DEFENCES[bId];
    if (bd && G.t > WORKS.bunkerFrom && !works.some(h => h.bunker) && me.res.mp >= bd.cost.mp + (saved('bunker') ? 0 : WORKS.bunkerSpare)) {
      const held = G.map.points.filter(p => p.owner === me.slot && Math.hypot(p.x - hq.x, p.y - hq.y) < 95).sort((a, c) => Math.hypot(a.x - foe.x, a.y - foe.y) - Math.hypot(c.x - foe.x, c.y - foe.y));
      const gun = D.W.mg42bunker, R = gun.rng[2] * .9, arcHalf = gun.arc / 2 * Math.PI / 180;
      for (const p of held.slice(0, 2)) {
        const route = approach(G, me.slot, p), ahead = Math.atan2(foe.y - p.y, foe.x - p.x);
        let pick = null;
        for (const off of [0, .6, -.6, 1.1, -1.1]) for (const r of [p.radius + 5, p.radius + 8]) {
          const a = ahead + off, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r;
          if (SIM.canPit(G, me.slot, bId, x, y)) continue;
          const v = routeView(G, route, x, y, R, arcHalf, false); if (!v || v.watch <= 0) continue;
          const sc = v.watch - Math.abs(off) * .5; if (!pick || sc > pick.sc) pick = { x, y, face: v.face, sc };
        }
        if (pick) { SIM.issue(G, [near(null, pick.x, pick.y).id], { type: 'build', what: bId, x: pick.x, y: pick.y, face: pick.face }); return true; }
      }
    }
    return false;
  }
  /* our bunkers, caches and gun pits that took damage: a free builder patches them up when it is quiet */
  function fixWorks(G, me, mine, S) {
    if ((S.worksT || 0) > G.t) return; S.worksT = G.t + 8;
    const h = G.map.houses.find(h => h.pit && !h.dead && h.owner === me.slot && h.built >= 1 && (h.cache || h.bunker || h.gun) && h.hp < h.maxHp * .8 && G.t - (h.hitT || -99) > 12 &&
      !mine.some(e => e.order && e.order.type === 'repair' && e.order.house === h.id));
    if (!h) return;
    const b = mine.filter(e => e.type === 'squad' && e.def.builder && !e.retreating && e.order.type === 'idle' && !e.buildQueue.length && G.t - e.lastHit > 8).sort((a, c) => U.dist2(a.x, a.y, h.x, h.y) - U.dist2(c.x, c.y, h.x, h.y))[0];
    if (b && U.dist2(b.x, b.y, h.x, h.y) < 90 * 90) SIM.issue(G, [b.id], { type: 'repair', house: h.id });
  }

  /* Broken sandbag lines: when it is quiet, an idle builder re-lays the pieces shells and tanks knocked out of our own
     lines near the points we hold (a gap is debris of ours with no sandbags standing over it). A few pieces a pass. */
  const PATCH = { every: 15, quiet: 35, nearPoint: 30, max: 3 };
  function patchGaps(G, me, mine, S) {
    if ((S.patchT || 0) > G.t) return;
    S.patchT = G.t + PATCH.every;
    const b = mine.find(e => e.type === 'squad' && e.def.builder && !e.retreating && e.order.type === 'idle' && !e.buildQueue.length && !e.fortQueue && G.t - e.lastHit > 8);
    if (!b) return;
    const foes = G.ents.filter(e => !e.dead && e.owner === 1 - me.slot && e.type !== 'building');
    const gaps = [];
    for (const d of G.map.debris || []) {
      if (d.kind !== 'sandbags' || d.owner !== me.slot || !d.built || d.patched) continue;
      if (!G.map.points.some(p => p.owner === me.slot && U.dist2(p.x, p.y, d.x, d.y) < PATCH.nearPoint * PATCH.nearPoint)) continue;
      if (foes.some(e => U.dist2(e.x, e.y, d.x, d.y) < PATCH.quiet * PATCH.quiet)) continue;
      if (MAP.coversIn(G.map, d.x, d.y, .45).some(c => c.kind === 'sandbags')) { d.patched = true; continue; }
      gaps.push(d); if (gaps.length >= PATCH.max) break;
    }
    if (!gaps.length) return;
    gaps.forEach((d, i) => {
      const h = (d.len || 1) / 2, cx = Math.cos(d.ang) * h, cy = Math.sin(d.ang) * h;
      SIM.issue(G, [b.id], { type: 'build', what: 'sandbags', x: d.x - cx, y: d.y - cy, x2: d.x + cx, y2: d.y + cy }, i > 0);
      d.patched = true;
    });
  }

  function spend(G, me, mine, S) {
    const builders = mine.filter(e => e.type === 'squad' && e.def.builder);
    const buildings = mine.filter(e => e.type === 'building');
    // tech: next building in order, once a few squads are out
    const army = mine.filter(e => e.type !== 'building' && !(e.def && e.def.builder)).length;
    const owned = new Set(buildings.map(b => b.defId));
    const step = TECH[me.side](S, G).find(s => !owned.has(s.b) && !SIM.buildReqMissing(G, me.slot, s.b)), next = step && step.b;
    // fighting vehicles out or on order, and the ones the finished buildings can make
    const queuedUnits = buildings.flatMap(b => b.queue.map(q => q.unit));
    const vehicles = mine.filter(e => e.type === 'vehicle' && isFightingVehicle(e.def)).length + queuedUnits.filter(u => isFightingVehicle(SIM.unitDef(u))).length;
    const vehOpts = PLAN[me.side].mid.concat(PLAN[me.side].late).map(([u]) => u).filter((u, i, a) => a.indexOf(u) === i && isFightingVehicle(SIM.unitDef(u)) && buildings.some(b => b.built >= 1 && b.def.produce.includes(u)));
    // the top building's fuel is banked: it goes up now, ahead of a second and third anti-tank unit
    // and of field works. A lost light vehicle is still replaced first (until vehUntil): without it the US had half the
    // vehicles at minute 14 (0.5 against 1.0)
    // (the US AI had the Tank Depot's 140 fuel by minute 9-10 and ordered it at 10-22, its manpower always spoken for)
    const topReady = HURRY[me.side] && !!next && next === TOP[me.side] && me.res.fu >= (D.BUILDINGS[next].cost.fu || 0);
    S.topReady = topReady && !buildings.some(b => b.built < 1);   // field works and fighting positions wait too: 100-200 mp each
    const vehShort = vehOpts.length > 0 && !!step && vehicles < (step.veh || 0) && G.t < (step.vehUntil || 0);
    // enemy armour: what is in sight now, remembered for a while
    // (not ultralight vehicles: a Kettenkrad, motorcycle or jeep seen once set the US AI saving for bazookas and AT guns
    // instead of machine guns for minutes; patch 1.0)
    const armourNow = G.ents.filter(e => !e.dead && e.owner !== me.slot && e.owner >= 0 && e.type === 'vehicle' && e.def.armor && e.def.cls !== 'ultralight' && FOG.visible(G, me.slot, e)).length;
    if (armourNow >= (S.armour || 0) || G.t - (S.armourT || 0) > ARMOUR_MEMORY) { S.armour = armourNow; S.armourT = G.t; }
    const enemyV = S.armour || 0;
    // ...and what we have against it. Short of it, an anti-tank unit comes before the next building, before the vehicle
    // being saved for and before more riflemen. (Before: the Motor Pool was kept free for a vehicle the fuel never
    // came for, so the American AI never built an anti-tank gun; and once it began saving 140 fuel for the Tank Depot
    // it bought no vehicle either, for the rest of the match.)
    const antiTank = mine.filter(e => e.type !== 'building' && isAntiTank(e.def)).length + queuedUnits.filter(u => isAntiTank(SIM.unitDef(u))).length;
    let counter = null;
    if (enemyV > 0 && antiTank < Math.min(topReady ? 1 : 3, enemyV)) {
      const mpRate = Math.max(60, me.income ? me.income.mp : 240) / 60, fuRate0 = Math.max(1, me.income ? me.income.fu : 6) / 60;
      const wait = u => { const c = SIM.unitDef(u).cost; return Math.max(0, ((c.mp || 0) - me.res.mp) / mpRate, ((c.fu || 0) - me.res.fu) / fuRate0); };
      const opts = [...new Set(buildings.filter(b => b.built >= 1).flatMap(b => b.def.produce))].filter(u => isAntiTank(SIM.unitDef(u)));
      // the one that can be had soonest; of those within 20 s of each other, the one that costs more (the better one)
      if (opts.length) { const w0 = Math.min(...opts.map(wait)); counter = opts.filter(u => wait(u) <= w0 + 20).sort((a, b) => (SIM.unitDef(b).cost.fu || 0) - (SIM.unitDef(a).cost.fu || 0) || (SIM.unitDef(b).cost.mp || 0) - (SIM.unitDef(a).cost.mp || 0))[0]; }
    }
    // the next building's fuel is minutes away and there is no vehicle out: a vehicle now is worth more than a tank later
    const techFuel = next ? (D.BUILDINGS[next].cost.fu || 0) - me.res.fu : 0;
    if (vehicles > 0) S.hadVeh = true;
    const techFar = vehOpts.length > 0 && vehicles < 1 && !S.hadVeh && techFuel / (Math.max(1, me.income ? me.income.fu : 6) / 60) > 180;
    const wantTech = next && !vehShort && !techFar && !counter && (army >= step.army || G.t > step.t);
    // base buildings are ordered from the HQ and raise themselves
    const hqB = SIM.hqOf(G, me.slot);
    if (wantTech && hqB && SIM.canAfford(me, D.BUILDINGS[next].cost) && !buildings.some(b => b.built < 1)) {
      const spot = findSpot(G, me.slot, next);
      if (spot) SIM.issue(G, [hqB.id], { type: 'construct', what: next, x: spot.x, y: spot.y });
    }
    // no builder left: replace one first, ahead of everything else (repairs and field works need one)
    const builderQueued = buildings.some(b => b.queue.some(q => SIM.unitDef(q.unit).builder));
    if (!builders.length && !builderQueued) {
      const hqB = buildings.find(b => b.built >= 1 && b.def.produce.includes(me.F.builder));
      if (hqB && !hqB.queue.length && !SIM.prodBlock(G, hqB, me.F.builder)) { SIM.issue(G, [hqB.id], { type: 'produce', unit: me.F.builder }); return; }
    }
    // keep money for tech when it is close, but only what the tech is actually waiting on: saving manpower while fuel is
    // still far short just banks it (the old rule left 200+ manpower idle and starved the army)
    let reserve = { mp: 0, fu: 0 };
    // manpower is kept back once saving it up would take as long as the fuel still will, so both are there together (it
    // used to start 45 s before the fuel, and a 300 mp Tank Depot then waited up to 2 minutes for manpower)
    const mpRateNow = Math.max(60, me.income ? me.income.mp : 240) / 60;
    const mpDue = (c, fuWait, least) => fuWait > (HURRY[me.side] ? Math.max(30, ((c.mp || 0) - me.res.mp) / mpRateNow) : least) ? 0 : (c.mp || 0);
    if (wantTech) {
      const c = D.BUILDINGS[next].cost, fuShort = (c.fu || 0) - me.res.fu, fuRate = Math.max(1, me.income ? me.income.fu : 6) / 60;
      reserve = { mp: mpDue(c, fuShort / fuRate, 45), fu: c.fu || 0 };
    }
    // saving for a vehicle instead: pick one the buildings can make and keep its fuel (and its manpower once the fuel is
    // nearly there), so infantry spending doesn't eat it
    let saveFor = null;
    // the top building is up: save for one of its tanks, not for the light vehicle picked before it stood, and make the
    // first a medium (the US AI sat up to 10 minutes on a Pershing's or a Stuart's price with the Tank Depot standing)
    const topB = buildings.find(b => b.defId === TOP[me.side] && b.built >= 1);
    if (HURRY[me.side] && topB && !S.topSeen) { S.topSeen = true; S.saveFor = null; }
    if (mine.some(e => e.type === 'vehicle' && isTank(e.def)) || queuedUnits.some(u => isTank(SIM.unitDef(u))) || !HURRY[me.side]) S.hadTank = true;
    if (!wantTech && vehOpts.length && (vehShort || vehicles < 1 + (G.t > 600 ? 2 : 0) + (owned.has(TOP[me.side]) ? 1 : 0))) {
      if (!S.saveFor || !vehOpts.includes(S.saveFor)) {
        // with the top building up, the tank saved for comes from it, picked by the plan's weights (patch 1.0: an even
        // pick from every vehicle the buildings made meant mostly light vehicles: 2 Shermans and 3 Panzer IVs in 24
        // 35-minute matches)
        const late = topB ? PLAN[me.side].late.filter(([u]) => vehOpts.includes(u) && topB.def.produce.includes(u) && (S.hadTank || SIM.unitDef(u).cls !== 'heavy')) : [];
        if (late.length) { let r = G.rng() * late.reduce((a, [, w]) => a + w, 0); S.saveFor = late[0][0]; for (const [u, w] of late) { r -= w; if (r <= 0) { S.saveFor = u; break; } } }
        else S.saveFor = vehOpts[Math.floor(G.rng() * vehOpts.length)];
      }
      saveFor = S.saveFor;
      const c = SIM.unitDef(saveFor).cost, fuShort = (c.fu || 0) - me.res.fu, fuRate = Math.max(1, me.income ? me.income.fu : 6) / 60;
      reserve = { mp: mpDue(c, fuShort / fuRate, 30), fu: c.fu || 0 };
    } else S.saveFor = null;
    const phase = G.t < 240 ? 'early' : (owned.has(TOP[me.side]) ? 'late' : 'mid');
    // the first half-track (a transport, reinforce and heal point) may take fuel kept for tech: without this the
    // reserve always held the fuel and no AI ever built one (0 in 8 matches)
    // (only the first: a lost one was bought again at once, 35 fuel at a time, out of the Tank Depot's)
    if (HURRY[me.side] && mine.some(e => e.type === 'vehicle' && e.def.transport)) S.hadRide = true;
    const firstRide = (def, u) => !!def.transport && !S.hadRide && G.t > RIDE_FROM && !mine.some(e => e.defId === u) && !buildings.some(b => b.queue.some(q => q.unit === u));
    const wishes = PLAN[me.side][phase].concat(phase === 'late' ? PLAN[me.side].mid.map(([u, w]) => [u, w * .4]) : []);
    // the anti-tank unit's manpower comes first; fuel already being kept for a vehicle stays kept
    if (counter) { const c = SIM.unitDef(counter).cost; reserve = { mp: c.mp || 0, fu: Math.max(c.fu || 0, saveFor ? reserve.fu || 0 : 0) }; }
    // healing: the US orders a Medical Station beside the HQ, the Germans the HQ's Medical Station upgrade, once the
    // first building stands (CoH3 players get one early: nothing else heals). Not yet affordable: units wait for it,
    // unless tech or an anti-tank unit is being saved for (until MED.late: on the 260 m map the Germans were always
    // saving for something and went without healing in half the matches)
    const med = medical(G, me, mine, S, buildings, owned, reserve);
    if (med && (!wantTech && !counter || G.t > MED.late)) reserve = { mp: Math.max(reserve.mp || 0, med.mp || 0), fu: Math.max(reserve.fu || 0, med.fu || 0) };
    // field works (howitzer, bunker, cache): keep the next one's price for a while when it is due (see worksDue)
    const wk = !wantTech && !counter ? worksDue(G, me, mine, S) : null;
    if (wk) reserve = { mp: Math.max(reserve.mp || 0, wk.mp || 0), fu: Math.max(reserve.fu || 0, wk.fu || 0) };
    for (const b of buildings) {
      if (b.built < 1 || b.queue.length >= 1) continue;
      // one anti-tank unit is out and the vehicle being saved for can be paid for now: the vehicle goes first, so a
      // building that makes both (the Motor Pool) doesn't turn out guns only
      const vehNow = saveFor && antiTank >= 1 && b.def.produce.includes(saveFor) && SIM.canAfford(me, SIM.unitDef(saveFor).cost) && !SIM.prodBlock(G, b, saveFor);
      if (counter && b.def.produce.includes(counter) && !vehNow) {
        if (SIM.canAfford(me, SIM.unitDef(counter).cost) && !SIM.prodBlock(G, b, counter)) { SIM.issue(G, [b.id], { type: 'produce', unit: counter }); counter = null; reserve = { mp: 0, fu: saveFor ? reserve.fu || 0 : 0 }; }
        continue;   // this building waits for the anti-tank unit
      }
      if (saveFor && b.def.produce.includes(saveFor)) {
        if (SIM.canAfford(me, SIM.unitDef(saveFor).cost) && !SIM.prodBlock(G, b, saveFor)) { SIM.issue(G, [b.id], { type: 'produce', unit: saveFor }); S.saveFor = null; saveFor = null; reserve = { mp: counter ? reserve.mp : 0, fu: 0 }; }
        continue;   // this building waits for the vehicle
      }
      const opts = wishes.filter(([u]) => b.def.produce.includes(u)).map(([u, w]) => {
        const def = SIM.unitDef(u);
        let ww = w;
        if (enemyV && isAntiTank(def)) ww *= 1 + enemyV;
        if (firstRide(def, u)) ww *= 4;
        // fuel is being kept for something else: don't settle on a unit that needs it (the pick is kept until bought, so
        // a building that picked a vehicle while the fuel was spoken for built nothing at all)
        if ((def.cost.fu || 0) && me.res.fu - def.cost.fu < (reserve.fu || 0) * .8 && !firstRide(def, u)) ww = 0;
        if (def.builder && builders.length + (builderQueued ? 1 : 0) >= (G.t > 300 ? 2 : 1)) ww = 0;
        const have = mine.filter(e => e.defId === u).length + G.ents.filter(x => x.type === 'building' && x.owner === me.slot && x.queue.some(q => q.unit === u)).length;
        const cap = CAP[u] != null ? CAP[u] : 99; if (have >= cap) ww = 0;
        // fewer of what we already have: a mix of infantry, team weapons and vehicles, not one squad type spammed
        ww /= 1 + have * (def.armor ? .35 : .6);
        return [u, ww];
      }).filter(([, w]) => w > 0);
      if (!opts.length) continue;
      // keep the last pick until it is bought: re-rolling every second while saving up meant the cheapest unit in the
      // list was nearly always the one bought (mortars and MGs before riflemen)
      const picks = S.picks || (S.picks = {});
      let pick = opts.some(([u]) => u === picks[b.id]) ? picks[b.id] : null;
      if (!pick) {
        let tot = opts.reduce((a, [, w]) => a + w, 0), r = G.rng() * tot; pick = opts[0][0];
        for (const [u, w] of opts) { r -= w; if (r <= 0) { pick = u; break; } }
        picks[b.id] = pick;
      }
      const def = SIM.unitDef(pick), cost = def.cost;
      const after = { mp: me.res.mp - (cost.mp || 0), fu: me.res.fu - (cost.fu || 0) };
      if (after.mp < (reserve.mp || 0) * .8 || after.fu < (reserve.fu || 0) * .8 && (cost.fu || 0) && !firstRide(def, pick)) continue;
      const block = SIM.prodBlock(G, b, pick);
      if (!block) { SIM.issue(G, [b.id], { type: 'produce', unit: pick }); delete picks[b.id]; }
      else if (block === 'Population cap reached') delete picks[b.id];
    }
    // a machine gun's better gun first (the M1919's .50 cal), as soon as it can be paid for with a grenade left over
    for (const e of mine) if (e.type === 'squad' && e.def.crewWeapon && !e.upgrading && !e.retreating) {
      const up = (e.def.upgrades || []).find(u => u.gun && !e.upgrades.has(u.id));
      if (up && me.res.mu >= (up.cost.mu || 0) + SPEND.keep && SIM.nearReinforcePoint(G, e)) SIM.issue(G, [e.id], { type: 'upgrade', id: up.id });
    }
    // upgrades with spare munitions: a squad's light machine gun as soon as it can be paid for with a grenade left over
    // (it waited for 120 munitions, and the bank grew to 330 by 30 minutes), the rest from SPEND.other
    const wantUp = e => e.type === 'squad' && e.def.upgrades && !e.upgrading && !e.retreating && e.def.upgrades.find(u => !e.upgrades.has(u.id) &&
      me.res.mu >= (u.swap && u.swap.sprite === 'lmg' ? (u.cost.mu || 0) + SPEND.keep : SPEND.other) && !(u.swap && u.swap.sprite === 'flamethrower' && G.rng() < .7));
    for (const e of mine) { const up = SIM.nearReinforcePoint(G, e) && wantUp(e); if (up) SIM.issue(G, [e.id], { type: 'upgrade', id: up.id }); }
    // rich: a line squad with nothing to do goes back to the nearest reinforcing building for its gun, one at a time
    if (me.res.mu >= SPEND.rich && (S.fetchT || 0) < G.t && !S.assault) {
      S.fetchT = G.t + SPEND.fetchEvery;
      const homes = buildings.filter(b => b.built >= 1 && b.def.reinforce);
      const near = e => homes.reduce((a, b) => Math.min(a, Math.hypot(b.x - e.x, b.y - e.y)), 1e9);
      const e = mine.filter(e => e.type === 'squad' && !e.def.builder && !e.crew && e.garrison == null && e.order.type === 'idle' && G.t - e.lastHit > 10 && G.t - e.lastFire > 10 && near(e) < SPEND.fetchR && wantUp(e)).sort((a, b) => near(a) - near(b))[0];
      if (e && !SIM.nearReinforcePoint(G, e)) {
        const b = homes.reduce((a, b) => U.dist2(b.x, b.y, e.x, e.y) < U.dist2(a.x, a.y, e.x, e.y) ? b : a), a = Math.atan2(e.y - b.y, e.x - b.x), q = MAP.nearestOpen(MAP.navGrids(G.map).inf, G.map, b.x + Math.cos(a) * 12, b.y + Math.sin(a) * 12);
        SIM.issue(G, [e.id], { type: 'move', x: q.x, y: q.y }); e.commitT = G.t + Math.hypot(q.x - e.x, q.y - e.y) / e.def.speed + 3; e.goalP = null; e.fetchT = e.commitT;
      }
    }
  }
  /* spending munitions: keep: left over after a light machine gun; other: the bank for flamethrowers and the like;
     rich: from here squads fetch upgrades, grenades go at any squad standing still, and twice the mines are laid */
  const SPEND = { keep: 25, other: 120, rich: 150, fetchEvery: 15, fetchR: 110 };
  /* medium and heavy vehicles: what the top building is for */
  const isTank = def => isFightingVehicle(def) && (def.cls === 'medium' || def.cls === 'heavy');
  const MED = { from: 150, late: 420, convertMu: 160 };   // late: past this, healing goes ahead of tech and anti-tank saving
  const RIDE_FROM = 300;
  /* returns the cost still being waited for, if any */
  function medical(G, me, mine, S, buildings, owned, reserve) {
    // one medical half-track with munitions to spare (it still carries and reinforces)
    if (me.res.mu > MED.convertMu && !mine.some(v => v.type === 'vehicle' && (v.conversion || v.converting))) {
      const v = mine.find(v => v.type === 'vehicle' && (v.def.conversions || []).includes('medical') && !SIM.conversionBlock(G, v, 'medical'));
      if (v) SIM.issue(G, [v.id], { type: 'upgrade', id: 'medical' });
    }
    if (G.t < MED.from || !owned.has(me.F.buildings[0])) return null;
    const hqB = SIM.hqOf(G, me.slot); if (!hqB) return null;
    const spare = c => G.t > MED.late || me.res.mp - (c.mp || 0) >= (reserve.mp || 0) * .8 && me.res.fu - (c.fu || 0) >= (reserve.fu || 0) * .8;
    let wait = null;
    for (const id of me.F.support || []) {
      const def = D.BUILDINGS[id];
      if (!def.heal || buildings.some(b => b.defId === id)) continue;
      if (!SIM.canAfford(me, def.cost) || !spare(def.cost) || buildings.some(b => b.built < 1)) { wait = def.cost; continue; }
      const spot = findSpot(G, me.slot, id);
      if (spot) SIM.issue(G, [hqB.id], { type: 'construct', what: id, x: spot.x, y: spot.y });
    }
    for (const id of hqB.def.upgrades || []) {
      const why = SIM.buildingUpgradeBlock(G, hqB, id), c = D.HEAL.hqUpgrades[id].cost;
      if (why === 'Done' || why === 'Researching') continue;
      if (!why && spare(c)) SIM.issue(G, [hqB.id], { type: 'upgrade', id }); else wait = c;
    }
    return wait;
  }

  /* Half-tracks as transports: one idle near the HQ gives a lift to squads setting off for somewhere far, drives them
     to just short of where they were going, unloads them (at once if it comes under fire), and goes back for more
     while squads are gathering at the base. */
  const FERRY = { home: 40, pick: 32, far: 60, wait: 12, short: 14, threat: 40, recall: 130, hold: 25, recallEvery: 60 };
  function ferry(G, me, units, S, hq, vis) {
    const F = S.ferry || (S.ferry = {}), nav = MAP.navGrids(G.map);
    for (const id in F) if (!units.some(v => v.id === +id)) delete F[id];
    for (const v of units) {
      if (v.type !== 'vehicle' || !v.def.transport || v.owner !== me.slot) continue;
      const f = F[v.id], n = (v.cargo || []).length;
      if (f && f.phase === 'drive') {
        if (!n) {
          // back for more if squads are waiting at the base, else it goes about its work
          const waiting = units.some(s => s.type === 'squad' && !s.def.builder && !s.def.crewWeapon && !s.retreating && U.dist2(s.x, s.y, hq.x, hq.y) < 35 * 35);
          if (waiting && v.hp > v.maxHp * .5) { SIM.issue(G, [v.id], { type: 'move', x: hq.rally.x, y: hq.rally.y }); F[v.id] = { phase: 'return', t: G.t }; } else delete F[v.id];
          continue;
        }
        if (G.t - v.lastHit < 2 || v.hp < v.maxHp * .4) { if (v.unloadT == null) SIM.issue(G, [v.id], { type: 'unload' }); continue; }
        if (!v.unloadAt && v.unloadT == null && !(v.path && v.path.length)) SIM.issue(G, [v.id], { type: 'unload' });
        continue;
      }
      if (f && f.phase === 'return') { if (!(v.path && v.path.length)) F[v.id] = { phase: 'wait', t: G.t }; else if (G.t - f.t > 60 || G.t - v.lastHit < 3) { delete F[v.id]; continue; } else continue; }
      if (f && f.phase === 'load') {
        const coming = units.filter(s => s.type === 'squad' && s.order.type === 'board' && s.order.target === v.id).length;
        if (n && (!coming || G.t - f.t > FERRY.wait)) {
          for (const s of units) if (s.type === 'squad' && s.order.type === 'board' && s.order.target === v.id) SIM.issue(G, [s.id], { type: 'attackMove', x: f.x, y: f.y });
          const d = Math.hypot(f.x - v.x, f.y - v.y) || 1, k = Math.max(0, d - FERRY.short) / d;
          const p = MAP.nearestOpen(nav.veh, G.map, v.x + (f.x - v.x) * k, v.y + (f.y - v.y) * k, MAP.mainRegion(G.map, true));
          SIM.issue(G, [v.id], { type: 'unload', x: p.x, y: p.y }); F[v.id] = { phase: 'drive', t: G.t, x: f.x, y: f.y };
          continue;
        }
        if (!n && (!coming || G.t - f.t > FERRY.wait * 2)) delete F[v.id];
        continue;
      }
      if (n || v.fixing || G.t - v.lastHit < 5 || vis.some(o => U.dist2(o.x, o.y, v.x, v.y) < FERRY.threat * FERRY.threat)) { if (f) delete F[v.id]; continue; }
      // squads near it setting off for somewhere far, and it isn't the wrong way: a lift
      const riders = units.filter(s => s.type === 'squad' && !s.def.builder && SIM.canBoard(s, v) && s.order.x != null && (s.order.type === 'attackMove' || s.order.type === 'move') &&
        U.dist2(s.x, s.y, v.x, v.y) < FERRY.pick * FERRY.pick && Math.hypot(s.order.x - s.x, s.order.y - s.y) > FERRY.far && Math.hypot(s.order.x - v.x, s.order.y - v.y) > FERRY.far && Math.hypot(s.order.x - v.x, s.order.y - v.y) < Math.hypot(s.order.x - s.x, s.order.y - s.y) + 10 &&
        s.models.filter(m => m.alive).length >= s.maxModels - 1);
      if (riders.length) {
        const r0 = riders[0], mates = riders.filter(s => Math.hypot(s.order.x - r0.order.x, s.order.y - r0.order.y) < 40).slice(0, v.def.transport);
        SIM.issue(G, [v.id], { type: 'stop' });
        SIM.issue(G, mates.map(s => s.id), { type: 'board', target: v.id });
        F[v.id] = { phase: 'load', t: G.t, x: r0.order.x, y: r0.order.y };
        continue;
      }
      if (f && f.phase === 'wait') { if (G.t - f.t > FERRY.hold) delete F[v.id]; continue; }
      // squads gathering at the base (new, or back from a retreat) or about to be: it comes back for them and waits
      const dHome = Math.hypot(v.x - hq.x, v.y - hq.y);
      const atBase = units.some(s => s.type === 'squad' && !s.def.builder && !s.def.crewWeapon && !s.retreating && U.dist2(s.x, s.y, hq.x, hq.y) < 30 * 30) ||
        G.ents.some(b => b.type === 'building' && b.owner === me.slot && !b.dead && b.queue.length && D.SQUADS[b.queue[0].unit] && !D.SQUADS[b.queue[0].unit].crewWeapon && b.queue[0].total - b.queue[0].t < 12);
      if (atBase && dHome > FERRY.home && dHome < FERRY.recall && v.hp > v.maxHp * .5 && !(S.rideHome && S.rideHome[v.id] > G.t)) {
        SIM.issue(G, [v.id], { type: 'move', x: hq.rally.x, y: hq.rally.y }); F[v.id] = { phase: 'return', t: G.t };
        (S.rideHome = S.rideHome || {})[v.id] = G.t + FERRY.recallEvery;
      }
    }
  }
  function findSpot(G, slot, defId) {
    const hq = SIM.hqOf(G, slot); if (!hq) return null;
    const dir = slot ? -1 : 1, def = D.BUILDINGS[defId], m = G.map;
    // a clear strip all round, so buildings never box each other in: vehicles from a Motor Pool walled in by the HQ and
    // the Weapon Support Center couldn't drive out
    const PAD = 7;
    const clearAround = (x, y) => {
      for (let yy = Math.floor(y - def.size[1] / 2 - PAD); yy < Math.ceil(y + def.size[1] / 2 + PAD); yy++) for (let xx = Math.floor(x - def.size[0] / 2 - PAD); xx < Math.ceil(x + def.size[0] / 2 + PAD); xx++) {
        if (xx < 0 || yy < 0 || xx >= m.w || yy >= m.h) return false;
        if (m.block[yy * m.w + xx] & MAP.BV) return false;
      }
      return true;
    };
    for (const padded of [true, false]) for (let r = 16; r < 52; r += 4) for (let a = 0; a < 16; a++) {
      const ang = a / 16 * U.TAU, x = hq.x + Math.cos(ang) * r, y = hq.y + Math.sin(ang) * r;
      // keep behind the HQ (away from the enemy) where possible
      if ((x - y) * dir > (hq.x - hq.y) * dir + 18) continue;
      if (!SIM.canPlace(G, slot, defId, x, y) && !SIM.sealsBase(G, slot, defId, x, y) && (!padded || clearAround(x, y))) return { x, y };
    }
    return null;
  }

  /* Cover the AI moves squads to: a spot a step behind a finished cover segment (sandbags, wall, hedge, rubble, tank
     trap, wreck) that runs across the line of fire from `face`, within r metres of (x, y). Heavy cover beats light;
     nearer beats farther; a spot that walks the squad toward the enemy costs more. Wire gives no cover. */
  const COVER_SEEK = { behind: .85, heavyBonus: 4, advanceCost: .6, react: 10, snap: 9, cooldown: 7 };
  function coverSpot(G, x, y, face, r, fromX, fromY) {
    let best = null, bs = 1e9;
    for (const c of coverSpots(G, x, y, face, r, fromX, fromY)) if (c.score < bs) { bs = c.score; best = c; }
    return best;
  }
  /* every such spot, with its score (lower is better) */
  function coverSpots(G, x, y, face, r, fromX, fromY) {
    const nav = MAP.navGrids(G.map).inf, fx = Math.cos(face), fy = Math.sin(face), seen = new Set(), out = [];
    for (let gx = -1; gx <= 1; gx++) for (let gy = -1; gy <= 1; gy++) for (const c of MAP.coversNear(G.map, x + gx * 8, y + gy * 8)) {
      if (seen.has(c) || !c.alive || !c.cover || c.cover === 'negative' || c.built < 1) continue; seen.add(c);
      const L = Math.hypot(c.bx - c.ax, c.by - c.ay); if (L < .5) continue;
      const nx = -(c.by - c.ay) / L, ny = (c.bx - c.ax) / L, dot = nx * fx + ny * fy;
      if (Math.abs(dot) < .45) continue;                                // running along the line of fire: shields nobody
      const sd = dot > 0 ? -1 : 1, steps = Math.max(1, Math.round(L / 1.5));
      for (let i = 0; i < steps; i++) {
        const t = (i + .5) / steps, px = c.ax + (c.bx - c.ax) * t + nx * sd * COVER_SEEK.behind, py = c.ay + (c.by - c.ay) * t + ny * sd * COVER_SEEK.behind;
        const d = Math.hypot(px - x, py - y); if (d > r || !MAP.walkable(nav, G.map, px, py)) continue;
        const adv = fromX == null ? 0 : Math.max(0, (px - fromX) * fx + (py - fromY) * fy);
        const sc = d + adv * COVER_SEEK.advanceCost - (c.cover === 'heavy' ? COVER_SEEK.heavyBonus : 0);
        out.push({ x: px, y: py, cover: c.cover, score: sc });
      }
    }
    return out;
  }

  /* ---------------- machine guns: hold ground from cover, watching the way the enemy comes ----------------
     CoH3 players put HMGs behind cover (or in a building) beside the points they hold, aimed down the road or gap the
     enemy has to come through. Here: the enemy's walking route to the point (from its HQ) is sampled over its last
     ~70 m; samples where the route is squeezed (houses, walls, hedges either side) count more, as choke points. Each
     candidate spot near the point (behind cover across that route, a free house beside it, or open ground if nothing
     else) scores for cover, for how much of the route it sees inside its range and arc, and for staying near the point.
     The gun faces the middle of what it covers. */
  const MG = { search: 16, routeLen: 70, step: 3, chokeR: 8, every: 40, stay: 6 };
  function approach(G, slot, p) {
    const S = (G.aiRoutes || (G.aiRoutes = {})), key = slot + ':' + p.id, c = S[key];
    if (c && c.t > G.t && c.ver === G.map.version) return c.pts;
    const foe = SIM.hqOf(G, 1 - slot); if (!foe) return [];
    const path = MAP.findPath(G.map, foe.x, foe.y, p.x, p.y, false) || [];
    const nav = MAP.navGrids(G.map).inf, pts = [];
    // walk the route back from the point, a sample every MG.step metres
    let prev = { x: p.x, y: p.y }, run = 0, carry = 0;
    for (let i = path.length - 1; i >= -1 && run < MG.routeLen; i--) {
      const q = i >= 0 ? path[i] : { x: foe.x, y: foe.y }, L = Math.hypot(q.x - prev.x, q.y - prev.y);
      let t = MG.step - carry;
      while (t <= L && run + t < MG.routeLen) {
        const x = prev.x + (q.x - prev.x) * t / L, y = prev.y + (q.y - prev.y) * t / L;
        // how open the ground is across the route: blocked within chokeR either side makes it a choke point
        const ux = (q.x - prev.x) / (L || 1), uy = (q.y - prev.y) / (L || 1);
        let open = 0;
        for (const sd of [-1, 1]) for (let k = 1; k <= MG.chokeR; k++) { if (!MAP.walkable(nav, G.map, x - uy * k * sd, y + ux * k * sd)) break; open++; }
        if (Math.hypot(x - p.x, y - p.y) > p.radius) pts.push({ x, y, w: 1 + Math.max(0, MG.chokeR * 2 - open) / 4 });
        t += MG.step;
      }
      carry = L - (t - MG.step); run += L; prev = q;
    }
    S[key] = { t: G.t + MG.every, ver: G.map.version, pts };
    return pts;
  }
  /* how much of the enemy's way in a gun at (x, y) watches: the route samples it can see within R, weighted, and of
     those the ones inside its arc (a house sees out of every side) */
  function routeView(G, route, x, y, R, half, allRound) {
    let sx = 0, sy = 0, sw = 0;
    const seen = route.filter(q => { const d = Math.hypot(q.x - x, q.y - y); return d < R && d > 3 && MAP.los(G.map, x, y, q.x, q.y); });
    for (const q of seen) { sx += q.x * q.w; sy += q.y * q.w; sw += q.w; }
    if (!sw) return null;
    const face = Math.atan2(sy / sw - y, sx / sw - x);
    const watch = allRound ? sw : seen.reduce((a, q) => a + (Math.abs(U.angNorm(Math.atan2(q.y - y, q.x - x) - face)) <= half ? q.w : 0), 0);
    return { watch, face };
  }
  /* Candidates: spots behind cover, free farmhouses, free fighting positions (any side's, as in CoH3) and the house or
     position this gun already holds. A position is only worth it if the gun can see the way in from it: a pit dug on
     the wrong side of a crest scores nothing for watching and is passed over.
     The Flak 30 uses it too (it was set up in the open 84% of the time); towed guns can't go into a house. A spot another of our team weapons holds or is walking to is left to it (two MGs by one point used to pick
     the same sandbags, and the second set up in the open beside the first). */
  const TAKEN = 6;
  function mgPlan(G, me, e, p) {
    const w = SIM.weaponOf(e); if (!w) return null;
    const route = approach(G, me.slot, p); if (!route.length) return null;
    const search = MG.search;
    const others = G.ents.filter(o => !o.dead && o !== e && o.owner === me.slot && o.crew && !o.def.emplaced && !o.retreating)
      .map(o => o.crew.state !== 'packed' ? { x: o.crew.x, y: o.crew.y } : o.order && o.order.x != null ? { x: o.order.x, y: o.order.y } : null).filter(Boolean);
    const taken = (x, y) => others.some(q => U.dist2(q.x, q.y, x, y) < TAKEN * TAKEN);
    const R = w.rng[2] * .9, half = (w.arc || 60) / 2 * Math.PI / 180;
    // the way the enemy comes from: the route a little out from the point
    const mid = route[Math.min(route.length - 1, 6)], toward = Math.atan2(mid.y - p.y, mid.x - p.x);
    const cands = coverSpots(G, p.x, p.y, toward, p.radius + search).map(c => ({ x: c.x, y: c.y, cover: c.cover, kind: 'spot' }));
    if (!e.def.towed) for (const h of G.map.houses) {
      if (h.dead || !holdable(h) || (h.occ != null && h.occ !== e.id) || h.built < 1 || U.dist2(h.x, h.y, p.x, p.y) >= (p.radius + search) ** 2) continue;
      cands.push({ x: h.x, y: h.y, cover: 'garrison', kind: h.pit ? 'pit' : 'house', h });
    }
    for (const side of [0, 1, -1]) cands.push({ x: p.x - Math.cos(toward) * 6 - Math.sin(toward) * side * 9, y: p.y - Math.sin(toward) * 6 + Math.cos(toward) * side * 9, cover: 'none', kind: 'spot' });
    // where it is set up now, if near the point: it stays unless somewhere clearly better
    if (e.crew && e.crew.state === 'deployed' && e.garrison == null && U.dist2(e.crew.x, e.crew.y, p.x, p.y) < (p.radius + search) ** 2) {
      const sc = COMBAT.squadCover(G, e);
      cands.push({ x: e.crew.x, y: e.crew.y, cover: sc, kind: 'here' });
    }
    const nav = MAP.navGrids(G.map).inf;
    let best = null, bs = -1e9;
    for (const c of cands) {
      if (c.kind === 'spot' && (!MAP.walkable(nav, G.map, c.x, c.y) || taken(c.x, c.y))) continue;
      if (e.shelled && e.shelled.until > G.t && c.kind !== 'house' && U.dist2(c.x, c.y, e.shelled.x, e.shelled.y) < TEAM.avoidR ** 2) continue;   // being shelled there
      const v = routeView(G, route, c.x, c.y, R, half, c.kind === 'house'); if (!v) continue;
      const cov = c.cover === 'heavy' || c.cover === 'garrison' ? 9 : c.cover === 'light' ? 6 : 0;
      const far = Math.max(0, Math.hypot(c.x - p.x, c.y - p.y) - p.radius - 4);
      const score = v.watch * 1.4 + cov - far * .8 + ((c.h && c.h.id === e.garrison) || c.kind === 'here' ? MG.stay : 0);
      if (score > bs) { bs = score; best = { ...c, face: v.face, score }; }
    }
    return best;
  }

  /* ---------------- team weapons: keeping the crew alive ----------------
     What a CoH3 player does with every gun all game, and the AI didn't (2026-12-20 observation, docs/plan/unit-ai.md):
     - Shells landing on a set-up gun: pick it up and shift sideways to the next cover. A gun that sat still lost on
       average 1.4 men in the next 20 s; mortars were the MG's biggest killer. Reacts to the impact (a shell landing within
       shellR in the coming second), not to the shot, so it knows no more than a player watching the screen. The shelled
       spot is avoided for a while so the goal picker doesn't walk it straight back.
     - An enemy tank it can't hurt coming close (MGs, mortars; a Flak 30 against heavy armour): get out, away from the
       tank and towards home, before it is run down. Mortars lost a third of their men to vehicles. */
  const TEAM = { shellR: 9, dodge: 14, avoidR: 9, avoidFor: 45, tankR: 30, flee: 20, hold: 8 };
  function teamSafety(G, me, e, vis, hq) {
    if ((e.safeT || 0) > G.t) return e.order.type === 'move';   // still getting clear: leave its order be
    const w = SIM.weaponOf(e); if (!w || e.order.type === 'retreat') return false;
    const at = e.crew.state !== 'packed' ? e.crew : e;
    if (w.kind !== 'at') {
      let tank = null, td = 1e9;
      for (const v of vis) {
        if (v.type !== 'vehicle' || !v.def.armor || (v.crit && v.crit.gun)) continue;
        const d = Math.hypot(v.x - at.x, v.y - at.y); if (d > TEAM.tankR || d >= td) continue;
        if (COMBAT.weaponDps(w, v, d) >= COMBAT.unitDps(v, e, d) * .5) continue;   // it can fight this one
        tank = v; td = d;
      }
      if (tank) {
        const away = Math.atan2(at.y - tank.y, at.x - tank.x), home = Math.atan2(hq.y - at.y, hq.x - at.x);
        const a = Math.atan2(Math.sin(away) + Math.sin(home), Math.cos(away) + Math.cos(home));
        const q = MAP.nearestOpen(MAP.navGrids(G.map).inf, G.map, U.clamp(at.x + Math.cos(a) * TEAM.flee, 3, G.map.w - 3), U.clamp(at.y + Math.sin(a) * TEAM.flee, 3, G.map.h - 3));
        SIM.issue(G, [e.id], { type: 'move', x: q.x, y: q.y, face: Math.atan2(tank.y - q.y, tank.x - q.x) });
        e.safeT = G.t + TEAM.hold; return true;
      }
    }
    if (e.crew.state !== 'deployed') return false;
    const sh = G.projectiles.find(p => p.kind === 'mortar' && !p.smoke && p.owner !== me.slot && p.t1 - G.t < 1.1 && U.dist2(p.x, p.y, at.x, at.y) < TEAM.shellR ** 2);
    if (!sh) return false;
    e.shelledT = G.t;
    e.shelled = { x: at.x, y: at.y, until: G.t + TEAM.avoidFor };
    const nav = MAP.navGrids(G.map).inf, face = e.crew.heading;
    let best = null, bs = 1e9;
    for (const c of coverSpots(G, at.x, at.y, face, TEAM.dodge + 4)) {
      const d = Math.hypot(c.x - at.x, c.y - at.y);
      if (d < 7 || Math.hypot(c.x - sh.x, c.y - sh.y) < TEAM.avoidR + 2) continue;
      const fwd = (c.x - at.x) * Math.cos(face) + (c.y - at.y) * Math.sin(face);   // not forward into the enemy
      const sc = c.score + Math.max(0, fwd) * 1.5; if (sc < bs) { bs = sc; best = c; }
    }
    if (!best) {   // no cover near: sideways in the open, on the side away from the shell
      const side = ((sh.x - at.x) * -Math.sin(face) + (sh.y - at.y) * Math.cos(face)) > 0 ? -1 : 1;
      best = MAP.nearestOpen(nav, G.map, U.clamp(at.x - Math.sin(face) * side * TEAM.dodge, 3, G.map.w - 3), U.clamp(at.y + Math.cos(face) * side * TEAM.dodge, 3, G.map.h - 3));
    }
    SIM.issue(G, [e.id], { type: 'move', x: best.x, y: best.y, face });
    e.safeT = G.t + 4; return true;
  }
  /* Gun crews weigh the danger (owner, 2026-12-21): a crew goes back when the fire on it would kill it before it could
     get out of reach, not only at a third of its men like infantry. Incoming: what every enemy in sight and in its own
     reach does to this crew each second (a suppressed one counts half, a pinned one a tenth; heavy cover or a building
     a little over half), plus shells landing near it lately. Escape: packing the gun if it is set up, then walking out
     of the furthest such enemy's reach at retreat speed. It goes when the men it has left would last under
     CREW.margin times that, and only once it is actually being hit; not while it is winning the fight it is in (below).
     Numbers are stand-ins. */
  const CREW = { margin: 1.4, shellDps: 12, shellFor: 6, hitFor: 4, topShare: .6 };
  function crewDoomed(G, e, vis) {
    if (G.t - (e.lastHit || -99) > CREW.hitFor) return false;
    const al = e.models.filter(m => m.alive); if (al.length >= e.maxModels && G.t - (e.lastHit || -99) > 1) return false;
    const at = e.crew.state !== 'packed' ? e.crew : e, cov = e.garrison != null ? 'garrison' : COMBAT.squadCover(G, e);
    const coverMul = cov === 'heavy' || cov === 'garrison' ? .55 : cov === 'light' ? .8 : 1;
    let dps = 0, out = 0, top = null, topV = 0, topD = 0;
    for (const o of vis) {
      const d = Math.hypot(o.x - at.x, o.y - at.y), R = COMBAT.maxRangeOf(o); if (d > R + 2) continue;
      const v = COMBAT.unitDps(o, e, d) * (o.suppState === 2 ? .1 : o.suppState === 1 ? .5 : 1); if (v <= 0) continue;
      dps += v; out = Math.max(out, R + 3 - d);
      if (v > topV) { topV = v; top = o; topD = d; }
    }
    if ((e.shelledT || -99) > G.t - CREW.shellFor) { dps += CREW.shellDps; out = Math.max(out, 15); }
    dps *= coverMul; if (dps <= 0) return false;
    const w = SIM.weaponOf(e), pack = e.crew.state === 'deployed' ? (w.teardown || 2) : e.crew.state === 'packed' ? 0 : 2;
    const escape = pack + out / (e.def.speed * 1.25);
    const pool = al.reduce((a, m) => a + Math.max(0, m.hp), 0), last = pool / dps;
    if (last >= escape * CREW.margin) return false;
    // ...unless the gun is winning: most of the fire comes from one enemy that the set-up gun, facing it, kills first
    // (an AT gun against the tank shelling it, an MG against the squad charging it: suppression counts double)
    // (an anti-tank gun turns to a vehicle on its own, so for it the arc doesn't matter)
    const facing = w.arc && (w.kind === 'at' && top && top.type === 'vehicle' || top && Math.abs(U.angNorm(Math.atan2(top.y - at.y, top.x - at.x) - e.crew.heading)) <= w.arc / 2 * Math.PI / 180);
    if (top && topV >= dps * CREW.topShare && e.crew.state === 'deployed' && facing) {
      const mine = COMBAT.unitDps(e, top, topD) * (w.kind === 'mg' && top.type === 'squad' && top.suppState < 2 ? 2 : 1);
      const theirs = top.type === 'vehicle' ? top.hp : top.models.reduce((a, m) => a + (m.alive ? Math.max(0, m.hp) : 0), 0);
      if (mine > 0 && theirs / mine < last) return false;
    }
    return true;
  }
  /* a set-up anti-tank gun turns to an enemy vehicle in sight and reach outside its arc (it only pivoted after 1.5 s
     with nothing at all to shoot, so a tank coming in from the side drove past or killed it: 10% of the time a gun had a
     vehicle in reach, it was outside the arc) */
  function atTurn(G, e, vis) {
    const w = SIM.weaponOf(e), c = e.crew; if (!w || !w.arc || G.t - (e.cwFireT || -99) < 2) return;
    const half = w.arc / 2 * Math.PI / 180;
    let v = null, vd = 1e9;
    for (const o of vis) { if (o.type !== 'vehicle') continue; const d = Math.hypot(o.x - c.x, o.y - c.y); if (d < vd && d <= w.rng[2] && MAP.los(G.map, c.x, c.y, o.x, o.y)) { vd = d; v = o; } }
    if (!v) return;
    const a = Math.atan2(v.y - c.y, v.x - c.x);
    if (Math.abs(U.angNorm(a - c.heading)) > half) SIM.issue(G, [e.id], { type: 'setup', heading: a });
  }

  /* ---------------- vehicles: fall back to be repaired ----------------
     Below FIX.low health (or FIX.crit with an engine or gun critical), a vehicle breaks off, backs away from armour or guns in front of it, then
     drives to the repair spot behind the HQ and waits there; the nearest engineers come and fix it. It returns to the
     fight at FIX.done. An immobilised one stays and fights, and engineers go to it when the ground round it is clear. */
  const FIX = { low: .25, crit: .4, done: .92, backOff: 14, spotSpace: 6, hide: 21 };
  function repairSpot(G, slot, v) {
    const hq = SIM.hqOf(G, slot); if (!hq) return null;
    const ax = hq.rally.x - hq.x, ay = hq.rally.y - hq.y, L = Math.hypot(ax, ay) || 1;
    // beside the HQ, off to one side of where new units walk out, a slot per vehicle so they don't pile up
    const k = (v.id % 3) - 1, px = -ay / L, py = ax / L;
    const x = hq.x + ax / L * (hq.w * .5 + 6) + px * (10 + k * FIX.spotSpace), y = hq.y + ay / L * (hq.d * .5 + 6) + py * (10 + k * FIX.spotSpace);
    return MAP.nearestOpen(MAP.navGrids(G.map).veh, G.map, x, y, MAP.mainRegion(G.map, true));
  }
  /* Front plate to the danger (CoH3: good players angle the front armour at the AT gun or tank; front 55 degrees each
     side here, see COMBAT.facingArmor). A stopped AI medium or heavy tank with a turret turns its hull toward the most
     dangerous thing that can go through it and sees it; the turret keeps firing meanwhile. Guns fixed in the hull already
     turn to their target. Measured before this (8 skirmishes each): a stopped Sherman had its rear to the main threat
     69% of the time, the dozer 82%. */
  // cls: light vehicles keep to speed, their front plate stops little (100 skirmishes each: angling and backing up cost
  // the Chaffee 31 -> 39 losses, the Stuart 39 -> 43)
  const ANGLE = { off: .35, pad: 10, cls: ['medium', 'heavy'] };
  function angleArmour(G, e, visibleEnemies) {
    if (!ANGLE.cls.includes(e.def.cls) || e.owner < 0 || (e.path && e.path.length) || e.speed > .3 || (e.crit && e.crit.engine === 2) || e.order.type === 'reverse') return;
    const main = e.weapons.length ? D.W[e.weapons[0].id] : null;
    if (main && !main.turret) return;
    let best = null, bs = 0;
    for (const z of dangerZones(G, e, visibleEnemies)) {
      const d = Math.hypot(z.x - e.x, z.y - e.y); if (d > z.R + ANGLE.pad || !MAP.los(G.map, z.x, z.y, e.x, e.y)) continue;
      const s = COMBAT.unitDps(z.src, e, Math.min(d, z.R)) + 1 / (1 + d); if (s > bs) { bs = s; best = z; }
    }
    if (!best) return;
    const want = Math.atan2(best.y - e.y, best.x - e.x);
    if (Math.abs(U.angNorm(want - e.heading)) > ANGLE.off) e.faceTo = want;
  }
  /* Casemates (StuG, Marder, Brummbär: a gun in the hull with a 20-24 degree arc). On the move the AI drove past targets
     it could have shot: the Brummbär had a target in reach but outside its arc 58% of its time in a fight, the Marder 40%,
     the StuG 33%. CoH3 players stop a casemate and swing the hull onto the target. Here: moving, with something its gun can
     hurt in reach and sight but outside the arc, it stops (the hull then turns to aim, see COMBAT vehicleFire) and holds
     CASEMATE.hold s before the range rules may move it again. Stand-in. */
  const CASEMATE = { hold: 4, reach: .95 };
  function casemateHold(G, e, visibleEnemies) {
    const main = e.weapons.length ? D.W[e.weapons[0].id] : null;
    if (!main || main.turret || main.kind !== 'cannon' || !main.arc || e.owner < 0 || e.fixing || e.order.type === 'reverse' || (e.crit && (e.crit.engine === 2 || e.crit.gun))) return false;
    if ((e.caseT || 0) > G.t) return true;
    if (!(e.path && e.path.length)) return false;
    let t = null, ts = 0;
    for (const o of visibleEnemies) {
      const d = Math.hypot(o.x - e.x, o.y - e.y); if (d > main.rng[2] * CASEMATE.reach) continue;
      const v = COMBAT.weaponDps(main, o, d); if (v > ts && MAP.los(G.map, e.x, e.y, o.x, o.y)) { ts = v; t = o; }
    }
    if (!t || Math.abs(U.angNorm(Math.atan2(t.y - e.y, t.x - e.x) - e.heading)) <= main.arc / 2 * Math.PI / 180) return false;
    SIM.issue(G, [e.id], { type: 'stop' }); e.caseT = G.t + CASEMATE.hold; e.rangeT = Math.max(e.rangeT || 0, e.caseT);
    return true;
  }
  /* An unarmed vehicle (the Kettenkrad) has nothing to fight with: in skirmishes it spent 66% of its life with something
     that could hurt it in sight, and 15% within 12 m of enemy infantry, driving to points through the fight. Now, with
     an armed enemy in sight within its reach + UNARMED.pad m, it drives UNARMED.run m away from the nearest one, toward home,
     and holds that for UNARMED.hold s, then goes back to taking points. Stand-ins. */
  const UNARMED = { pad: 10, run: 25, hold: 5 };
  /* gap: metres kept between our vehicles' goal spots; r: rings tried round the point; stand-ins */
  const VSPREAD = { gap: 9, tries: 9, r: [6, 10, 14] };
  function unarmedAway(G, e, visibleEnemies) {
    if (e.weapons.length || e.owner < 0 || e.fixing) return false;
    if ((e.fleeT || 0) > G.t) return true;
    let foe = null, fd = 1e9;
    for (const o of visibleEnemies) {
      const d = Math.hypot(o.x - e.x, o.y - e.y);
      if (d < fd && d < COMBAT.maxRangeOf(o) + UNARMED.pad && COMBAT.unitDps(o, e, Math.max(1, d)) > 0) { fd = d; foe = o; }
    }
    if (!foe) return false;
    // away from it and toward home: straight away alone ran it into other enemies
    const hq = SIM.hqOf(G, e.owner), ax = (e.x - foe.x) / (fd || 1), ay = (e.y - foe.y) / (fd || 1);
    const hd = hq ? Math.hypot(hq.x - e.x, hq.y - e.y) || 1 : 1, hx = hq ? (hq.x - e.x) / hd : 0, hy = hq ? (hq.y - e.y) / hd : 0;
    const a = Math.atan2(ay + hy, ax + hx), grid = MAP.navGrids(G.map).veh;
    const q = MAP.nearestOpen(grid, G.map, U.clamp(e.x + Math.cos(a) * UNARMED.run, 3, G.map.w - 3), U.clamp(e.y + Math.sin(a) * UNARMED.run, 3, G.map.h - 3), MAP.mainRegion(G.map, true));
    SIM.issue(G, [e.id], { type: 'move', x: q.x, y: q.y }); e.fleeT = G.t + UNARMED.hold;
    return true;
  }
  function vehicleFix(G, me, e, visibleEnemies) {
    const crit = e.crit && (e.crit.engine || e.crit.gun);
    if (!e.fixing && (e.hp < e.maxHp * FIX.low || (crit && e.hp < e.maxHp * FIX.crit))) { e.fixing = true; e.backT = 0; }
    if (!e.fixing) return false;
    if (e.hp >= e.maxHp * FIX.done && !e.crit) { e.fixing = false; return false; }
    if (e.crit && e.crit.engine === 2) return true;                 // can't move: it fights where it is until repaired
    const spot = repairSpot(G, me.slot, e); if (!spot) return false;
    const d = Math.hypot(spot.x - e.x, spot.y - e.y);
    if (d < 8) { if (e.order.type !== 'idle' && e.order.type !== 'attack') SIM.issue(G, [e.id], { type: 'stop' }); return true; }
    // armour or anti-tank in front: back off first, front plate toward them
    const threat = visibleEnemies.find(o => U.dist2(o.x, o.y, e.x, e.y) < 45 * 45 && (o.type === 'vehicle' || (SIM.weaponOf(o) && SIM.weaponOf(o).kind === 'at') || (o.models && o.models.some(m => m.alive && m.weapon && D.W[m.weapon].kind === 'at'))));
    if (threat && !e.backT) {
      const away = Math.atan2(e.y - threat.y, e.x - threat.x), grid = MAP.navGrids(G.map).veh;
      // reverse to the nearest spot behind it (FIX.hide m at most) that no visible gun or tank can see: behind a house,
      // a crest, trees. It turns for home out of their sight; with none close, the old 14 m. 736 skirmishes: vehicles that
      // died on the way to repair 104 -> 94 (of about 430 that broke off), all vehicles lost 192 -> 185
      let q = null;
      if (FIX.hide) {
        const guns = visibleEnemies.filter(o => o.type === 'vehicle' || (SIM.weaponOf(o) && SIM.weaponOf(o).kind === 'at') || (o.models && o.models.some(m => m.alive && m.weapon && D.W[m.weapon].kind === 'at')));
        for (let r = 6; r <= FIX.hide && !q; r += 3) for (const a of [0, .45, -.45, .9, -.9]) {
          const x = e.x + Math.cos(away + a) * r, y = e.y + Math.sin(away + a) * r;
          if (!MAP.walkable(grid, G.map, x, y) || !MAP.lineClear(grid, G.map, e.x, e.y, x, y)) continue;
          if (guns.every(o => !MAP.los(G.map, o.x, o.y, x, y))) { q = { x, y }; break; }
        }
      }
      const hid = !!q;
      if (!q) q = MAP.nearestOpen(grid, G.map, e.x + Math.cos(away) * FIX.backOff, e.y + Math.sin(away) * FIX.backOff, MAP.mainRegion(G.map, true));
      e.backT = G.t + (hid ? Math.hypot(q.x - e.x, q.y - e.y) / (e.def.speed * .45) + 1 : 6); SIM.issue(G, [e.id], { type: 'reverse', x: q.x, y: q.y }); return true;
    }
    if (e.order.type === 'reverse' && e.backT > G.t) return true;
    if (e.order.type !== 'move' || Math.hypot(e.order.x - spot.x, e.order.y - spot.y) > 3) SIM.issue(G, [e.id], { type: 'move', x: spot.x, y: spot.y });
    return true;
  }

  /* Fighting range (own design; CoH3 players do it by hand). Every squad and vehicle fights from the distance where its
     own weapons do most against its target compared with what the target and the enemies beside it do back, read from
     the weapon profiles in data.js (COMBAT.unitDps): Riflemen and SMG squads close in on Grenadiers, Grenadiers and
     snipers keep their distance, anti-tank guns and tank destroyers stand off at the edge of their reach.
     It moves there only by a safe way. Danger zones: the fire lane of a set-up enemy machine gun (its arc and reach, where
     it can see) for infantry; the reach of anything that goes through its armour for a vehicle. A spot in a zone, or a
     way there through one, is ruled out unless it is where the unit already stands: it flanks round the side instead
     (spots round the target at the chosen range, both ways), and if every way closer is covered it holds and calls for
     help: smoke from a squad in throwing range, mortar smoke or shells on the gun, and a vehicle that can kill it.
     Stand-in numbers (no CoH3 source): re-checked every 3 s; a move needs a gain of 1.2 on the 10-point scale. */
  /* Infantry movement (2026-12-20, from AI-vs-AI observation, docs/plan/infantry-ai.md). Stand-ins, no CoH3 source:
     commit: once sent to a fighting or cover spot, a squad gets there and stays this long before the range and cover
       rules may move it again (they used to undo each other: 2-4 about-turns a minute);
     shot*: under fire (hit in the last 3 s), cover counts for more, and a squad already at or inside its best range pays
       more for every metre walked, so it takes the cover beside it instead of walking across open ground;
     spread / spreadCost: a spot this close to another of our squads (or where one is heading) scores less: two squads
       on one spot share every grenade and shell;
     goalStick: a squad keeps the point it is walking to unless another scores this much better;
     laneCost: a point whose straight way in crosses a set-up enemy machine gun's lane scores this much less;
     armourR / armourBack: a squad that cannot hurt a tank (no anti-tank weapon) gets out of its reach: from this close
       it falls back to this far, to cover if there is some. */
  const MOVE = { commit: 5, shotCover: { heavy: 5, light: 2.5 }, shotTravel: .12, spread: 7, spreadCost: 2, goalStick: 15, laneCost: 60, armourR: 22, armourBack: 32, armourEvery: 6, builderCover: 12 };
  const shotAt = (G, e) => G.t - (e.lastHit || -99) < 3;
  /* where our other squads are, or are heading: (x, y) pairs */
  function squadSpots(G, e, units) {
    const out = [];
    for (const o of units) if (o !== e && o.type === 'squad' && !o.retreating) { out.push([o.x, o.y]); if (o.order && o.order.x != null) out.push([o.order.x, o.order.y]); }
    return out;
  }
  const crowded = (spots, x, y) => spots.some(([sx, sy]) => U.dist2(sx, sy, x, y) < MOVE.spread * MOVE.spread);
  /* Snipers (2026-12-20, docs/plan/infantry-ai.md): they walked 60-67% of their life, spent most of their time under
     fire walking, and retreated at the first hit (the "a third of its men" rule rounds to one man). CoH3 snipers sit
     still in cover, camouflaged, at 40 m and more, and move after they are shot at. Stand-ins:
     hold: an enemy in sight within this reach and a sight line: stay and shoot;
     moveOn: shot at: move this far to cover away from the shooter, and hold that for `commit` s;
     back / coverR: watch a point from cover this far behind it (toward home);
     retreatHp: a one-man squad retreats below this share of its health. */
  const SNIPE = { hold: 50, moveOn: 14, commit: 8, back: 26, coverR: 10, retreatHp: .5 };
  /* AT squads (Bazooka, Panzerschreck; 2026-12-21, docs/plan/infantry-ai.md): with no enemy vehicle in sight they took
     points like riflemen and stood in the open; a CoH3 player keeps them in cover behind the line, ready for the
     vehicle. ATHOLD.back m behind the point toward home, in cover within ATHOLD.coverR m, and not counted as one of the
     point's takers, while the side has ATHOLD.line other fighting squads (else it is the line). Stand-ins. */
  const ATHOLD = { back: 14, coverR: 8, line: 2 };
  const isAtSquad = e => e.type === 'squad' && !e.crew && e.models.some(m => m.alive && m.weapon && D.W[m.weapon].kind === 'at');
  /* Scouts (2026-12-21, docs/plan/infantry-ai.md): a light, fast-capturing squad (capture 1.5, sight 45 m) the AI used as
     a weak rifle squad. Now it goes for the points nobody holds and nobody is fighting over, further afield (a smaller
     distance cost), and leaves contested points to the line. Its long-range rifles already keep it at 34 m (bestRange).
     Stand-ins. */
  const SCOUT = { neutral: 30, contested: 45, dist: .15 };
  const isScout = e => e.type === 'squad' && !e.crew && (e.def.capture || 1) > 1 && (e.def.sight || 0) >= 40 && !isSniper(e);
  const isSniper = e => e.type === 'squad' && e.maxModels === 1 && e.models.some(m => m.alive && m.weapon && D.W[m.weapon].kind === 'sniper');
  function sniper(G, me, e, vis, units) {
    if ((e.commitT || 0) > G.t) return true;
    const m = e.models.find(q => q.alive); if (!m) return false;
    if (shotAt(G, e)) {
      // shot at: slip away to other cover, sideways and back from the nearest enemy
      let foe = null, fd = 1e9; for (const o of vis) { const d = U.dist2(o.x, o.y, e.x, e.y); if (d < fd) { fd = d; foe = o; } }
      if (foe) {
        const face = Math.atan2(foe.y - e.y, foe.x - e.x), back = face + Math.PI;
        let best = null, bs = 1e9;
        for (const c of coverSpots(G, e.x + Math.cos(back) * 6, e.y + Math.sin(back) * 6, face, SNIPE.moveOn, e.x, e.y)) {
          const d = Math.hypot(c.x - e.x, c.y - e.y), df = Math.hypot(c.x - foe.x, c.y - foe.y);
          if (d < 5 || df > SNIPE.hold) continue;
          const sc = c.score - Math.min(df, 45) * .2; if (sc < bs) { bs = sc; best = c; }
        }
        const q = best || MAP.nearestOpen(MAP.navGrids(G.map).inf, G.map, U.clamp(e.x + Math.cos(back) * SNIPE.moveOn, 3, G.map.w - 3), U.clamp(e.y + Math.sin(back) * SNIPE.moveOn, 3, G.map.h - 3));
        SIM.issue(G, [e.id], { type: 'move', x: q.x, y: q.y, face }); e.commitT = G.t + SNIPE.commit; return true;
      }
    }
    // something to shoot from here: stay still (in cover it turns invisible, see camoInCover)
    if (vis.some(o => o.type === 'squad' && U.dist2(o.x, o.y, m.x, m.y) < SNIPE.hold * SNIPE.hold && MAP.los(G.map, m.x, m.y, o.x, o.y))) return true;
    return false;
  }

  /* Danger-aware paths (2026-12-20, docs/plan/infantry-ai.md): the infantry's paths were the shortest way on the 1 m
     grid, through machine-gun lanes and open ground in front of the enemy. Each second an AI side marks, on a THREAT.res m
     grid, the ground its visible enemies can shoot (a sight line from them): a set-up MG's arc and reach cost THREAT.mg a
     metre, other squads' reach (up to THREAT.reach m) THREAT.squad, vehicles that shoot infantry THREAT.vehicle; at most
     THREAT.cap a cell. MAP.findPath adds it to the cost of every metre walked, so a squad goes round when the way round
     isn't much longer and keeps behind houses and crests. AI infantry only (SIM.setPath). Stand-ins. */
  const THREAT = { res: 2, mg: 4, squad: 1, vehicle: 1.5, reach: 35, cap: 8, pad: 3 };
  function threatLayer(G, slot) {
    const R = THREAT.res, w = Math.ceil(G.map.w / R), h = Math.ceil(G.map.h / R);
    const T = (G.threat || (G.threat = {}))[slot] || (G.threat[slot] = { c: new Float32Array(w * h), res: R, w, t: 0 });
    T.c.fill(0); T.t = G.t;
    for (const o of G.ents) {
      if (o.dead || o.owner !== 1 - slot || o.type === 'building' || !FOG.visible(G, slot, o)) continue;
      let x0 = o.x, y0 = o.y, reach, wt, face = 0, half = Math.PI;
      if (o.type === 'squad') {
        if (o.retreating || o.garrison != null && G.map.houses[o.garrison] && G.map.houses[o.garrison].pit && !o.models.some(m => m.alive)) continue;
        if (COMBAT.isMg(o)) { const cw = SIM.weaponOf(o); x0 = o.crew.x; y0 = o.crew.y; reach = cw.rng[2] + THREAT.pad; wt = THREAT.mg; if (o.garrison == null && cw.arc) { face = o.crew.heading; half = cw.arc / 2 * Math.PI / 180 + .17; } }
        else { reach = Math.min(THREAT.reach, COMBAT.maxRangeOf(o)); wt = THREAT.squad; if (o.crew && SIM.weaponOf(o) && SIM.weaponOf(o).kind === 'indirect') reach = Math.min(reach, 20); }
      } else if (o.type === 'vehicle') {
        if (!o.def.weapons.some(k => D.W[k] && D.W[k].kind !== 'at')) continue;
        reach = Math.min(THREAT.reach, COMBAT.maxRangeOf(o)); wt = THREAT.vehicle;
      } else continue;
      const cx0 = Math.max(0, ((x0 - reach) / R) | 0), cx1 = Math.min(w - 1, ((x0 + reach) / R) | 0), cy0 = Math.max(0, ((y0 - reach) / R) | 0), cy1 = Math.min(h - 1, ((y0 + reach) / R) | 0);
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
        const px = (cx + .5) * R, py = (cy + .5) * R, dx = px - x0, dy = py - y0, d2 = dx * dx + dy * dy;
        if (d2 > reach * reach) continue;
        if (half < Math.PI && d2 > 4 && Math.abs(U.angNorm(Math.atan2(dy, dx) - face)) > half) continue;
        const i = cy * w + cx; if (T.c[i] >= THREAT.cap) continue;
        if (d2 > 9 && !MAP.los(G.map, x0, y0, px, py)) continue;
        T.c[i] = Math.min(THREAT.cap, T.c[i] + wt);
      }
    }
  }

  /* Dodging (2026-12-20, docs/plan/infantry-ai.md): a grenade or satchel lying by a squad's men is a thing CoH3 players
     see and run from. Checked every step, not once a second, since the fuse is 1.25-3 s: once a thrown charge has been on
     the ground DODGE.react s (a player's reaction), a squad with a man within its blast + DODGE.pad m runs DODGE.run m
     straight away from it, `dodge` of the time (DATA.AI_LEVELS; .75 on Hard) (an AI that dodges every grenade is no fun to play against). AI
     squads only (CoH3 leaves it to the player). Stand-ins. */
  const DODGE = { react: .4, pad: 1.5, run: 8 };
  /* where a grenade catches most of a squad's men: the man with the most mates within r (and how many that is) */
  /* close: a squad with a grenade ready and a good target (in heavy cover, a team weapon, or bunched) up to `close` m
     beyond throwing range walks in to range - 3, to cover on the way if there is some, and keeps that for `commit` s; it
     throws on arrival (the rule above). Not at a set-up MG whose arc covers the way in. (2026-12-21, docs/plan/infantry-ai.md,
     stand-ins) */
  const GREN = { clump: 3, close: 12, commit: 6, trade: .8 };
  function bunch(sq, r) {
    let best = null, bn = 0;
    const al = sq.models.filter(m => m.alive);
    for (const m of al) { let n = 0; for (const o of al) if (U.dist2(o.x, o.y, m.x, m.y) < r * r) n++; if (n > bn) { bn = n; best = m; } }
    return best ? { x: best.x, y: best.y, n: bn } : { x: sq.x, y: sq.y, n: 0 };
  }
  function dodge(G, slot) {
    const ps = G.projectiles; if (!ps || !ps.length) return;
    const nav = MAP.navGrids(G.map).inf;
    for (const p of ps) {
      if (p.kind !== 'grenade' || p.owner === slot || !p.ab || !p.ab.aoe || p.ab.smoke || p.snare || G.t < (p.land || p.t0) + DODGE.react || p.dodged && p.dodged[slot]) continue;
      (p.dodged || (p.dodged = {}))[slot] = true;
      const R = p.ab.aoe + DODGE.pad;
      for (const e of G.ents) {
        if (e.dead || e.owner !== slot || e.type !== 'squad' || e.retreating || e.garrison != null || e.crew || e.suppState === 2) continue;
        if (Math.abs(e.x - p.x) > R + 8 || Math.abs(e.y - p.y) > R + 8) continue;
        if (!e.models.some(m => m.alive && U.dist2(m.x, m.y, p.x, p.y) < R * R)) continue;
        if (G.rng() > levelOf(G, slot).dodge) continue;
        let a = Math.atan2(e.y - p.y, e.x - p.x); if (U.dist2(e.x, e.y, p.x, p.y) < .25) a = e.heading + Math.PI;
        const q = MAP.nearestOpen(nav, G.map, U.clamp(p.x + Math.cos(a) * (R + DODGE.run), 2, G.map.w - 2), U.clamp(p.y + Math.sin(a) * (R + DODGE.run), 2, G.map.h - 2));
        SIM.issue(G, [e.id], { type: 'move', x: q.x, y: q.y, face: e.heading }); e.commitT = G.t + 3; e.dodges = (e.dodges || 0) + 1;
      }
    }
  }
  /* backUp: a medium or heavy tank steps to a spot closer than this in reverse when driving there nose first would show the target its rear
     (the spot more than backOff rad from the target's bearing, COMBAT's rear arc) (stand-ins) */
  /* Leaving barrages (2026-12-20, docs/plan/infantry-ai.md). Stand-ins:
     BARRAGE: an enemy shell (mortar, rocket, howitzer) about to land within `r` m of a squad that isn't walking: it
       moves `move` m away, to cover if there is some, and keeps off for `hold` s. Reacts to the shell landing (as a
       player sees it), not to the shot. Team weapons have their own rule (teamSafety). */
  const BARRAGE = { r: 9, move: 13, hold: 10, soon: 1.1 };
  function leaveBarrage(G, me, e) {
    if (e.moving || (e.barrageT || 0) > G.t) return false;
    const sh = G.projectiles.find(p => p.kind === 'mortar' && !p.smoke && p.owner !== me.slot && p.t1 - G.t < BARRAGE.soon && U.dist2(p.x, p.y, e.x, e.y) < BARRAGE.r * BARRAGE.r);
    if (!sh) return false;
    const leaves = levelOf(G, me.slot).barrage;
    if (leaves < 1 && G.rng() > leaves) { e.barrageT = G.t + BARRAGE.hold; return false; }   // an easier AI sometimes sits it out
    const away = Math.atan2(e.y - sh.y, e.x - sh.x), face = e.holdFace != null ? e.holdFace : e.heading;
    let best = null, bs = 1e9;
    for (const c of coverSpots(G, e.x + Math.cos(away) * BARRAGE.move * .6, e.y + Math.sin(away) * BARRAGE.move * .6, face, BARRAGE.move, e.x, e.y)) {
      if (Math.hypot(c.x - sh.x, c.y - sh.y) < BARRAGE.r + 2 || Math.hypot(c.x - e.x, c.y - e.y) < 6) continue;
      if (c.score < bs) { bs = c.score; best = c; }
    }
    const q = best || MAP.nearestOpen(MAP.navGrids(G.map).inf, G.map, U.clamp(e.x + Math.cos(away) * BARRAGE.move, 3, G.map.w - 3), U.clamp(e.y + Math.sin(away) * BARRAGE.move, 3, G.map.h - 3));
    SIM.issue(G, [e.id], { type: 'move', x: q.x, y: q.y, face });
    e.barrageT = e.commitT = G.t + BARRAGE.hold; e.barrageDodges = (e.barrageDodges || 0) + 1;
    return true;
  }
  const RANGE = { backUp: 25, backOff: 2.18, front: .96, sideCost: .12, every: 3, minGain: 1.2, lanePad: 10 * Math.PI / 180, laneExtra: 3, travel: .05, angles: [0, .4, -.4, .8, -.8, 1.3, -1.3], callFor: 12 };
  /* where this unit must not walk into: machine-gun lanes for infantry, anti-tank reach for vehicles */
  function dangerZones(G, e, visibleEnemies) {
    const out = [];
    for (const o of visibleEnemies) {
      if (e.type === 'squad') {
        if (o.type !== 'squad' || !COMBAT.isMg(o)) continue;
        const w = SIM.weaponOf(o), c = o.crew;
        out.push({ src: o, x: c.x, y: c.y, R: w.rng[2] + RANGE.laneExtra, face: c.heading, half: o.garrison != null ? Math.PI : (w.arc || 360) / 2 * Math.PI / 180 + RANGE.lanePad });
      } else if (e.type === 'vehicle') {
        let R = 0;
        if (o.type === 'squad') {
          for (const m of o.models) if (m.alive && m.weapon && D.W[m.weapon].kind === 'at' && D.W[m.weapon].pen[1] > e.def.armor[0] * .6) R = Math.max(R, D.W[m.weapon].rng[2]);
          const cw = SIM.weaponOf(o);
          if (cw && cw.kind === 'at' && cw.pen[1] > e.def.armor[0] * .6) { const up = o.crew.state !== 'packed'; out.push({ src: o, x: up ? o.crew.x : o.x, y: up ? o.crew.y : o.y, R: cw.rng[2] + RANGE.laneExtra, face: o.crew.heading, half: up ? (cw.arc || 360) / 2 * Math.PI / 180 + RANGE.lanePad : Math.PI }); continue; }
        } else if (o.type === 'vehicle') for (const k of o.def.weapons) { const w = D.W[k]; if ((w.kind === 'cannon' || w.kind === 'at') && w.pen[1] > e.def.armor[0] * .6) R = Math.max(R, w.rng[2]); }
        if (R) out.push({ src: o, x: o.x, y: o.y, R: R + RANGE.laneExtra, face: 0, half: Math.PI });
      }
    }
    return out;
  }
  function inZone(G, z, x, y) {
    const d2 = U.dist2(x, y, z.x, z.y); if (d2 > z.R * z.R) return false;
    if (z.half < Math.PI && Math.abs(U.angNorm(Math.atan2(y - z.y, x - z.x) - z.face)) > z.half) return false;
    return MAP.los(G.map, z.x, z.y, x, y);
  }
  /* how many steps of the straight way from (ax, ay) to (bx, by) lie in a zone the unit isn't already in */
  function wayDanger(G, zones, ax, ay, bx, by, already) {
    let n = 0;
    for (const z of zones) { if (already.has(z)) continue; for (let i = 1; i <= 6; i++) if (inZone(G, z, ax + (bx - ax) * i / 6, ay + (by - ay) * i / 6)) { n++; break; } }
    return n;
  }
  /* the best distance to fight target t from, and how good each distance is (0..10) */
  function rangePlan(G, e, t, visibleEnemies) {
    const maxR = COMBAT.maxRangeOf(e), side = visibleEnemies.filter(o => o !== t && U.dist2(o.x, o.y, t.x, t.y) < 20 * 20);
    const theirs = d => COMBAT.unitDps(t, e, d) + side.reduce((a, o) => a + COMBAT.unitDps(o, e, d), 0);
    // vehicles keep 12 m off: grenades, satchels and close anti-tank rockets live inside that (stand-in)
    const d0 = e.type === 'vehicle' ? 12 : 4, ds = []; for (let d = d0; d <= maxR; d += 2.5) ds.push(d);
    const mine = ds.map(d => COMBAT.unitDps(e, t, d)), top = Math.max(...mine, 0);
    if (top <= 0) return null;
    const ratio = ds.map((d, i) => mine[i] / (theirs(d) + top * .25));
    const best = Math.max(...ratio);
    // within 3% of the best: the farthest such distance (no need to stand closer than that)
    let bd = ds[0]; for (let i = 0; i < ds.length; i++) if (ratio[i] >= best * .97) bd = ds[i];
    const score = d => { if (d > maxR) return 0; if (d < d0 - 2) return 0; const i = Math.min(ds.length - 1, Math.max(0, Math.round((d - d0) / 2.5))); return ratio[i] / best * 10; };
    return { d: bd, score, maxR };
  }
  /* the distance a unit type fights best from, for the unit card: against the other side's line infantry, or against its
     medium tank for a unit whose weapons are anti-tank. A fresh, full-strength unit, nothing beside the target. */
  const bestCache = {};
  function bestRange(defId) {
    if (bestCache[defId] !== undefined) return bestCache[defId];
    const stub = id => { const d = SIM.unitDef(id); return D.SQUADS[id] ? { type: 'squad', defId: id, def: d, x: 0, y: 0, models: d.weapons.map((w, i) => ({ alive: true, weapon: d.crewWeapon && i === 0 ? null : w })), crew: d.crewWeapon ? { state: 'deployed' } : null } : { type: 'vehicle', defId: id, def: d, x: 0, y: 0 }; };
    const def = SIM.unitDef(defId); if (!def) return null;
    const foe = def.side === 'us' ? 'de' : 'us', me = stub(defId);
    const inf = stub(foe + (foe === 'us' ? '_riflemen' : '_grenadiers')), tank = stub(foe + (foe === 'us' ? '_sherman' : '_pz4'));
    const vsTank = COMBAT.unitDps(me, tank, 15) > COMBAT.unitDps(me, inf, 15) * 1.5;
    const w = (def.crewWeapon ? [def.weapons[0]] : def.weapons).map(k => D.W[k]);
    if (w.some(x => x && x.kind === 'indirect')) return (bestCache[defId] = { d: null, vs: 'indirect', what: 'artillery: ' + (w.find(x => x && x.kind === 'indirect').minRange || 25) + ' m and out, needs no sight line' });
    const p = rangePlan(null, me, vsTank ? tank : inf, []);
    return (bestCache[defId] = p && { d: p.d, vs: vsTank ? 'armour' : 'infantry' });
  }
  /* move a squad or vehicle to its best fighting distance by a safe way; true if it was given an order */
  function engage(G, me, S, e, visibleEnemies, pts, resume, units) {
    if (e.crew || e.retreating || e.garrison != null || e.order.type === 'attack' || e.order.type === 'build' || e.order.type === 'repair' || e.fixing) return false;
    if (e.type === 'squad' && (e.suppState === 2 || !e.models.some(m => m.alive))) return false;
    if ((e.rangeT || 0) > G.t || (e.commitT || 0) > G.t) return false;
    const maxR = COMBAT.maxRangeOf(e);
    // the target: what this unit hurts most, nearer first
    let t = null, ts = 0;
    for (const o of visibleEnemies) {
      const d = Math.hypot(o.x - e.x, o.y - e.y); if (d > maxR + 15) continue;
      const v = COMBAT.unitDps(e, o, Math.min(d, maxR)) / (1 + d / 40); if (v > ts) { ts = v; t = o; }
    }
    if (!t) return false;
    const veh = e.type === 'vehicle';
    e.rangeT = G.t + RANGE.every;
    const plan = rangePlan(G, e, t, visibleEnemies); if (!plan) return false;
    const zones = dangerZones(G, e, visibleEnemies), already = new Set(zones.filter(z => inZone(G, z, e.x, e.y)));
    const grid = e.type === 'vehicle' ? MAP.navGrids(G.map).veh : MAP.navGrids(G.map).inf;
    // taking a point: stay inside its circle
    const cap = (e.type === 'squad' || e.def.capture) && pts.find(p => p.owner !== me.slot && Math.hypot(p.x - e.x, p.y - e.y) < p.radius);
    // under fire, cover counts for more and walking in the open costs more (MOVE)
    const shot = e.type === 'squad' && shotAt(G, e), CV = shot ? { heavy: MOVE.shotCover.heavy, light: MOVE.shotCover.light, garrison: MOVE.shotCover.heavy, negative: -2 } : { heavy: 3, light: 1.5, garrison: 3, negative: -2 };
    // (a squad that has to close to fight, Riflemen against Grenadiers, still closes: the walking cost only applies when it
    // is already at or inside its best range; with it always on, US squads stopped closing and lost 12 of 48 AI matches against 17)
    const travelCost = shot && plan.d >= Math.hypot(e.x - t.x, e.y - t.y) - 3 ? MOVE.shotTravel : RANGE.travel, others = e.type === 'squad' && units ? squadSpots(G, e, units) : [];
    const cover = (x, y) => e.type !== 'squad' ? 0 : (CV[MAP.coverAt(G.map, x, y, t.x, t.y)] || 0);
    const d0 = Math.hypot(e.x - t.x, e.y - t.y);
    const here = plan.score(d0) + (e.type === 'squad' ? (CV[COMBAT.squadCover(G, e)] || 0) : 0) - (already.size ? 4 : 0);
    const away = Math.atan2(e.y - t.y, e.x - t.x), armoured = veh && ANGLE.cls.includes(e.def.cls);
    let best = null, bs = here, blocked = 0, closer = 0;
    const tries = [];
    for (const r of [plan.d, plan.d - 4, plan.d + 4]) if (r >= 3 && r <= plan.maxR) for (const a of RANGE.angles) tries.push([r, away + a]);
    // a cover spot near the best distance on the way
    if (e.type === 'squad') for (const c of coverSpots(G, t.x + Math.cos(away) * plan.d, t.y + Math.sin(away) * plan.d, Math.atan2(t.y - e.y, t.x - e.x), 8, e.x, e.y)) tries.push([null, null, c.x, c.y]);
    // and cover close by the squad itself, so a squad under fire can take the wall beside it instead of a better distance across open ground
    if (e.type === 'squad') for (const c of coverSpots(G, e.x, e.y, Math.atan2(t.y - e.y, t.x - e.x), COVER_SEEK.react, e.x, e.y)) tries.push([null, null, c.x, c.y]);
    for (const [r, a, cx, cy] of tries) {
      let x = cx != null ? cx : t.x + Math.cos(a) * r, y = cy != null ? cy : t.y + Math.sin(a) * r;
      if (x < 2 || y < 2 || x > G.map.w - 2 || y > G.map.h - 2) continue;
      if (!MAP.walkable(grid, G.map, x, y)) { const q = MAP.nearestOpen(grid, G.map, x, y); if (Math.hypot(q.x - x, q.y - y) > 3) continue; x = q.x; y = q.y; }
      if (cap && Math.hypot(x - cap.x, y - cap.y) > cap.radius - 1) continue;
      if (!MAP.los(G.map, x, y, t.x, t.y)) continue;
      const d = Math.hypot(x - t.x, y - t.y), trav = Math.hypot(x - e.x, y - e.y);
      if (trav < 4) continue;
      const inside = zones.some(z => !already.has(z) && inZone(G, z, x, y));
      let via = null, way = !inside && wayDanger(G, zones, e.x, e.y, x, y, already);
      // the straight way crosses a lane: go round outside the gun's reach, on the spot's side of it
      if (way) for (const z of zones) {
        if (already.has(z)) continue;
        const a = Math.atan2(y - z.y, x - z.x), q = MAP.nearestOpen(grid, G.map, U.clamp(z.x + Math.cos(a) * (z.R + 4), 2, G.map.w - 2), U.clamp(z.y + Math.sin(a) * (z.R + 4), 2, G.map.h - 2));
        if (!zones.some(o => !already.has(o) && inZone(G, o, q.x, q.y)) && !wayDanger(G, zones, e.x, e.y, q.x, q.y, already) && !wayDanger(G, zones, q.x, q.y, x, y, already)) { via = q; way = 0; break; }
      }
      if (d < d0 - 3) { closer++; if (inside || way) blocked++; }
      if (inside || way) continue;   // never into a lane or across one on purpose
      // a medium or heavy tank driving across the target's front shows it a side: such a spot costs more the further the drive
      const side = !armoured ? 0 : (() => { const o = Math.abs(U.angNorm(Math.atan2(y - e.y, x - e.x) - Math.atan2(t.y - e.y, t.x - e.x))); return o > RANGE.front && o < RANGE.backOff ? trav * RANGE.sideCost : 0; })();
      const sc = plan.score(d) + cover(x, y) - side - (via ? Math.hypot(via.x - e.x, via.y - e.y) + Math.hypot(x - via.x, y - via.y) : trav) * travelCost - (crowded(others, x, y) ? MOVE.spreadCost : 0);
      if (sc > bs + RANGE.minGain) { bs = sc; best = { x, y, via }; }
    }
    // every way closer is covered by a gun: hold, and ask for smoke, shells or a vehicle on it
    if (closer && blocked === closer && plan.d < d0 - 3) {
      const z = zones.filter(z => z.src.type === 'squad').sort((a, b) => U.dist2(a.x, a.y, e.x, e.y) - U.dist2(b.x, b.y, e.x, e.y))[0];
      if (z) S.call = { id: z.src.id, until: G.t + RANGE.callFor };
    }
    if (!best) return false;
    if (best.via) { SIM.issue(G, [e.id], { type: 'move', x: best.via.x, y: best.via.y }); SIM.issue(G, [e.id], { type: 'move', x: best.x, y: best.y, face: Math.atan2(t.y - best.y, t.x - best.x) }, true); e.rangeT = G.t + RANGE.every * 3; }
    // a step back from a target in front: reverse, front plate still to it (CoH3), instead of turning tail
    // goes by where the target is, not where the hull points now, so a tank caught side-on still backs off nose first
    else if (veh && ANGLE.cls.includes(e.def.cls) && Math.hypot(best.x - e.x, best.y - e.y) < RANGE.backUp &&
             Math.abs(U.angNorm(Math.atan2(best.y - e.y, best.x - e.x) - Math.atan2(t.y - e.y, t.x - e.x))) > RANGE.backOff && MAP.lineClear(grid, G.map, e.x, e.y, best.x, best.y))
      SIM.issue(G, [e.id], { type: 'reverse', x: best.x, y: best.y });
    else SIM.issue(G, [e.id], { type: 'move', x: best.x, y: best.y, face: Math.atan2(t.y - best.y, t.x - best.x) });
    if (resume) SIM.issue(G, [e.id], resume, true);
    if (e.type === 'squad') e.commitT = G.t + MOVE.commit + Math.hypot(best.x - e.x, best.y - e.y) / (e.def.speed || 3.6);
    return true;
  }
  /* a gun pinning our approach was called out: smoke it, shell it, send a vehicle that can kill it */
  function answerCall(G, me, S, units) {
    const c = S.call; if (!c || c.until < G.t) { S.call = null; return; }
    const mg = G.byId.get(c.id);
    if (!mg || mg.dead || !FOG.visible(G, me.slot, mg)) { S.call = null; return; }
    const at = mg.crew && mg.crew.state !== 'packed' ? mg.crew : mg;
    if (!(MAP.inSmoke(G.map, at.x, at.y)) && (c.smokeT || 0) < G.t) {
      const sm = units.find(f => f.type === 'squad' && !f.retreating && f.def.abilities && f.def.abilities.includes('smokeGrenade') && (f.cooldowns.smokeGrenade || 0) < G.t && me.res.mu >= 15 && U.dist2(f.x, f.y, at.x, at.y) < 24 * 24)
        || (me.res.mu >= 40 && units.find(f => f.crew && f.crew.state === 'deployed' && f.def.abilities && f.def.abilities.includes('smokeBarrage') && (f.cooldowns.smokeBarrage || 0) < G.t && U.dist2(f.crew.x, f.crew.y, at.x, at.y) < 85 * 85 && U.dist2(f.crew.x, f.crew.y, at.x, at.y) > 30 * 30));
      if (sm) { SIM.issue(G, [sm.id], { type: 'ability', id: sm.crew ? 'smokeBarrage' : 'smokeGrenade', x: at.x, y: at.y }); c.smokeT = G.t + 15; }
    }
    const mo = units.find(f => f.crew && f.crew.state === 'deployed' && f.def.abilities && f.def.abilities.includes('barrage') && (f.cooldowns.barrage || 0) < G.t && U.dist2(f.crew.x, f.crew.y, at.x, at.y) < (D.ABILITIES.barrage.range - 2) ** 2 && U.dist2(f.crew.x, f.crew.y, at.x, at.y) > (D.ABILITIES.barrage.minRange + 2) ** 2);
    if (mo) SIM.issue(G, [mo.id], { type: 'ability', id: 'barrage', x: at.x, y: at.y });
    if (!c.sent) {
      const v = units.filter(f => f.type === 'vehicle' && !f.fixing && !f.def.reinforces && COMBAT.unitDps(f, mg, 25) > 0 && U.dist2(f.x, f.y, at.x, at.y) < 70 * 70)
        .sort((a, b) => COMBAT.unitDps(b, mg, 25) - COMBAT.unitDps(a, mg, 25))[0];
      if (v) { SIM.issue(G, [v.id], { type: 'attack', target: mg.id }); c.sent = v.id; }
    }
  }
  /* A howitzer shells (it never fires on its own): a set-up machine gun or other team weapon first, then a garrison or
     squad dug in for a few seconds, then a stopped vehicle, then an enemy bunker, gun pit or cache in sight; never
     closer than 12 m to our own men. The enemy works are what the CoH3 AI uses its artillery on too. */
  function emplacementFire(G, me, e, vis) {
    const ab = (e.def.abilities || [])[0], A = ab && D.ABILITIES[ab]; if (!A || (e.cooldowns[ab] || 0) > G.t || e.barrage) return;
    const at = e.crew, inReach = (x, y) => { const d = Math.hypot(x - at.x, y - at.y); return d < A.range - 3 && d > (A.minRange || 0) + 3; };
    const friendly = (x, y) => G.ents.some(o => !o.dead && o.owner === me.slot && o.type !== 'building' && o !== e && U.dist2(o.x, o.y, x, y) < 12 * 12);
    let best = null, bs = 1e9;
    for (const o of vis) {
      if (!inReach(o.x, o.y) || friendly(o.x, o.y)) continue;
      const sc = o.type === 'vehicle' ? (o.speed > 1 ? null : 40) : o.retreating || o.moving ? null : COMBAT.isMg(o) ? 0 : COMBAT.isTeam(o) ? 10 : o.garrison != null ? 15 : (o.coverT || 0) >= COMBAT.MORTAR.dugIn ? 25 : (o.stillT || 0) >= 6 ? 35 : null;
      if (sc != null && sc < bs) { bs = sc; best = o; }
    }
    if (!best) for (const h of G.map.houses) if (h.pit && !h.dead && h.owner === 1 - me.slot && h.built >= 1 && FOG.seen(G, me.slot, h.x, h.y) && inReach(h.x, h.y) && !friendly(h.x, h.y)) { best = h; break; }
    if (best) SIM.issue(G, [e.id], { type: 'ability', id: ab, x: best.x, y: best.y });
  }
  /* the player's own units on attack-move settle at their best range too, then carry on to where they were sent */
  function assist(G, slot) {
    const S = (G.ai || (G.ai = {}))['p' + slot] || (G.ai['p' + slot] = {}), me = G.players[slot];
    if ((S.t || 0) > G.t) return;
    S.t = G.t + 1;
    const vis = G.ents.filter(o => !o.dead && o.owner === 1 - slot && o.type !== 'building' && FOG.visible(G, slot, o));
    if (!vis.length) return;
    for (const e of G.ents) {
      if (e.dead || e.owner !== slot || e.type === 'building' || e.holdFire) continue;
      const am = e.order.type === 'attackMove' ? e.order : e.order.type === 'move' && e.engaged && e.queue && e.queue[0] && e.queue[0].type === 'attackMove' ? e.queue[0] : null;
      if (!am) continue;
      if (engage(G, me, S, e, vis, G.map.points, { type: 'attackMove', x: am.x, y: am.y })) e.engaged = true;
    }
  }
  /* Snares and satchels (CoH3 players throw them at vehicles in reach and at guns and garrisons that sit still).
     A snare goes at the nearest enemy vehicle within its range plus SNARE_AI.chase m; a satchel at a set-up team
     weapon, a garrison, an enemy field work or a vehicle that has stopped, within its range plus SATCHEL_AI.chase m,
     with SATCHEL_AI.spare munitions left over. Stand-in numbers. */
  const SNARE_AI = { chase: 6 }, SATCHEL_AI = { chase: 6, spare: 20 };
  function charges(G, me, e, visibleEnemies) {
    const abs = e.def.abilities || [];
    const sn = abs.find(a => D.ABILITIES[a].snare && (e.cooldowns[a] || 0) < G.t && SIM.canAfford(me, D.ABILITIES[a].cost));
    if (sn) {
      const A = D.ABILITIES[sn];
      const v = visibleEnemies.filter(o => o.type === 'vehicle' && o.owner >= 0).map(o => ({ o, d: Math.hypot(o.x - e.x, o.y - e.y) - o.def.length / 2 })).filter(t => t.d < A.range + SNARE_AI.chase).sort((a, b) => a.d - b.d)[0];
      if (v) { SIM.issue(G, [e.id], { type: 'ability', id: sn, x: v.o.x, y: v.o.y, target: v.o.id }); return true; }
    }
    const sa = abs.find(a => D.ABILITIES[a].satchel && (e.cooldowns[a] || 0) < G.t && me.res.mu >= (D.ABILITIES[a].cost.mu || 0) + SATCHEL_AI.spare);
    if (sa) {
      const A = D.ABILITIES[sa], reach = A.range + SATCHEL_AI.chase;
      const still = o => o.type === 'squad' ? (o.garrison != null || (o.crew && o.crew.state === 'deployed')) : o.type === 'vehicle' && o.speed < .5;
      const t = visibleEnemies.filter(o => o.owner >= 0 && still(o) && U.dist2(o.x, o.y, e.x, e.y) < reach * reach).sort((a, b) => U.dist2(a.x, a.y, e.x, e.y) - U.dist2(b.x, b.y, e.x, e.y))[0]
        || G.map.houses.find(h => h.pit && !h.dead && h.built >= 1 && h.owner === 1 - me.slot && (h.gun || h.cache || h.bunker) && U.dist2(h.x, h.y, e.x, e.y) < reach * reach && FOG.seen(G, me.slot, h.x, h.y));
      if (t) {
        const at = t.type === 'squad' && t.crew && t.crew.state === 'deployed' ? t.crew : t;
        SIM.issue(G, [e.id], { type: 'ability', id: sa, x: at.x, y: at.y }); return true;
      }
    }
    return false;
  }

  /* Mines (CoH3 engineers mine the way into points they hold). Now and then a free builder with munitions to spare
     lays one on the enemy's route into the held point nearest the front, MINES_AI.near-far m out from the point, at
     the most squeezed stretch; an anti-tank mine once enemy armour has been seen (or late), else an anti-personnel
     one. A few at a time. A builder fits the Hazard Removal Package once one of ours has hit a mine or the match runs
     long, and a sweeper defuses mines it found when no enemy is near. Stand-in numbers. */
  const MINES_AI = { from: 150, every: 25, max: 4, spare: 15, near: 7, far: 22, gap: 5, atFrom: 480, sweepFrom: 420, sweepSpare: 10, defuseR: 30, quiet: 25 };
  function mines(G, me, mine, S) {
    const slot = me.slot, builders = mine.filter(e => e.type === 'squad' && e.def.builder && !e.retreating);
    const quiet = e => !G.ents.some(o => !o.dead && o.owner === 1 - slot && o.type !== 'building' && U.dist2(o.x, o.y, e.x, e.y) < MINES_AI.quiet * MINES_AI.quiet && FOG.visible(G, slot, o));
    const idle = e => e.order.type === 'idle' && !e.buildQueue.length && !e.fortQueue && !(e.queue && e.queue.length) && G.t - e.lastHit > 6;
    // sweep: defuse what our sweepers found
    for (const b of builders) {
      if (!SIM.hasSweeper(b) || !idle(b) || !quiet(b)) continue;
      const q = (G.mines || []).filter(m => m.alive && m.owner !== slot && m.seen[slot] && U.dist2(m.x, m.y, b.x, b.y) < MINES_AI.defuseR ** 2 && !mine.some(o => o.order && o.order.type === 'defuse' && o.order.mine === m.id))
        .sort((a, c) => U.dist2(a.x, a.y, b.x, b.y) - U.dist2(c.x, c.y, b.x, b.y))[0];
      if (q) SIM.issue(G, [b.id], { type: 'defuse', mine: q.id });
    }
    // fit a minesweeper on one builder
    if (!builders.some(SIM.hasSweeper) && ((me.mineHits || 0) > 0 || G.t > MINES_AI.sweepFrom) && me.res.mu >= D.SWEEPER.cost.mu + MINES_AI.sweepSpare) {
      const b = builders.find(e => idle(e) && !e.upgrading && SIM.nearReinforcePoint(G, e) && (e.def.upgrades || []).some(u => u.id === 'sweeper'));
      if (b) SIM.issue(G, [b.id], { type: 'upgrade', id: 'sweeper' });
    }
    // lay
    if (G.t < MINES_AI.from || (S.mineT || 0) > G.t) return;
    S.mineT = G.t + MINES_AI.every;
    const ours = (G.mines || []).filter(m => m.alive && m.owner === slot);
    if (ours.length >= MINES_AI.max * (me.res.mu >= SPEND.rich ? 2 : 1)) return;
    const b = builders.find(e => (e.def.mines || []).length && idle(e) && quiet(e)); if (!b) return;
    const kind = (S.armour || 0) > 0 || G.t > MINES_AI.atFrom ? 'at' : 'ap', id = b.def.mines.find(m => D.MINES[m].kind === kind) || b.def.mines[0], def = D.MINES[id];
    if (me.res.mu < (def.cost.mu || 0) + MINES_AI.spare) return;
    const hq = SIM.hqOf(G, slot), foe = SIM.hqOf(G, 1 - slot); if (!hq || !foe) return;
    const held = G.map.points.filter(p => p.owner === slot && Math.hypot(p.x - hq.x, p.y - hq.y) < 110).sort((a, c) => Math.hypot(a.x - foe.x, a.y - foe.y) - Math.hypot(c.x - foe.x, c.y - foe.y));
    for (const p of held.slice(0, 3)) {
      const spots = approach(G, slot, p).filter(q => { const d = Math.hypot(q.x - p.x, q.y - p.y); return d > p.radius + MINES_AI.near - 4 && d < p.radius + MINES_AI.far; })
        .filter(q => !ours.some(m => U.dist2(m.x, m.y, q.x, q.y) < MINES_AI.gap * MINES_AI.gap) && !SIM.canMine(G, slot, id, q.x, q.y)).sort((a, c) => c.w - a.w);
      if (spots.length) { SIM.issue(G, [b.id], { type: 'build', what: id, x: spots[0].x, y: spots[0].y }); return; }
    }
  }

  /* Which points to go for (CoH3 players: spread out at the start, one squad to each nearby point, fuel and
     munitions first, the closest victory point once there is a squad to spare; take points joined to your territory so
     they pay; win back what was lost; take the enemy point that cuts others of theirs off; a held point needs nobody
     unless it is under threat).
     v: what the point is worth (40 score each); want: how many capturers it needs before another one is wasted there.
     A point we hold and nobody threatens is worth only CAPTURE.heldQuiet of its value (it held squads on it for good
     before, with the map's other half left neutral); the frontline ones a little more. Stand-in numbers. */
  const CAPTURE = { type: { victory: 3.2, fuel: 2.4, munitions: 2, standard: 1.3 }, walk: .5, crowd: 45, heldQuiet: .1, heldFront: .2, vpEarly: .6, vpFull: 360, threatR: 30,
    unjoined: .5, enemyHeld: 1.15, ourHalf: 1.35, cutEach: .5, guarded: 14 };
  function pointGoals(G, slot, visibleEnemies, cappers) {
    const enemy = 1 - slot, pts = G.map.points, secs = G.map.sectors;
    const hq = SIM.hqOf(G, slot), foe = SIM.hqOf(G, enemy);
    // the enemy's supplied sectors if one sector were lost: points of theirs that would be cut off by taking it
    const supplied = (owner, without) => {
      const seen = new Set(), st = [];
      secs.forEach((S, i) => { if (S.base === owner && i !== without) { seen.add(i); st.push(i); } });
      while (st.length) { const i = st.pop(); for (const n of secs[i].neigh) if (!seen.has(n) && n !== without && secs[n].owner === owner) { seen.add(n); st.push(n); } }
      return seen;
    };
    const theirs = pts.filter(p => p.owner === enemy), base = supplied(enemy, -1);
    return pts.map(p => {
      let v = CAPTURE.type[p.type] || 1.3, want = 1;
      // early on fuel and munitions come first; a victory point grows to its full worth by CAPTURE.vpFull s (the VP
      // count only matters once there is a difference to bleed)
      if (p.type === 'victory') v *= U.clamp(CAPTURE.vpEarly + (1 - CAPTURE.vpEarly) * G.t / CAPTURE.vpFull, CAPTURE.vpEarly, 1);
      const near = visibleEnemies.filter(e => e.type !== 'building' && U.dist2(e.x, e.y, p.x, p.y) < CAPTURE.threatR * CAPTURE.threatR);
      const threat = near.length || (p.owner === slot && p.cap < 1) || (p.owner < 0 && p.capSide === enemy && p.cap > 0);
      const ourSide = hq && foe ? U.dist2(p.x, p.y, hq.x, hq.y) < U.dist2(p.x, p.y, foe.x, foe.y) : false;
      if (p.owner === slot) {
        const front = [...secs[p.sector].neigh].some(n => secs[n].owner !== slot && secs[n].base < 0 || secs[n].base === enemy);
        v *= threat ? 1.1 : front ? CAPTURE.heldFront : CAPTURE.heldQuiet;
        if (threat) want = Math.max(1, near.length);
      } else {
        if (!SIM.connected(G, slot, p) && p.type !== 'victory') v *= CAPTURE.unjoined;   // a cut-off point pays nothing (victory points still count)
        if (p.owner === enemy) {
          v *= CAPTURE.enemyHeld * (ourSide ? CAPTURE.ourHalf : 1);   // win back what was ours
          const after = supplied(enemy, p.sector);
          v += CAPTURE.cutEach * theirs.filter(q => q !== p && base.has(q.sector) && !after.has(q.sector)).length;
          want = 2;
        }
        if (near.length) { want = Math.max(want, near.length + 1); v -= Math.min(near.length, 3) * CAPTURE.guarded / 40; }
      }
      const takerIds = new Set(cappers.filter(e => e.goalP === p || U.dist2(e.x, e.y, p.x, p.y) < (p.radius + 4) ** 2 ||
        e.order && e.order.x != null && U.dist2(e.order.x, e.order.y, p.x, p.y) < (p.radius + 4) ** 2).map(e => e.id));
      return { p, v, want, takerIds, threat: !!threat };
    });
  }

  /* ---------------- the kill: assaulting the enemy base (docs/plan/assault-ai.md) ----------------
     The AI had no order to attack a base building, so no AI match ever ended by HQ destruction. Now a side that is clearly
     stronger gathers its army short of the enemy base, goes in together, and shoots the HQ down; it calls it off when the
     fight turns. Both sides also bring units home when the enemy is in their base.
     Strength is population times health. The enemy's is what this side has seen lately (`memory` s, fading), never less
     than `unseen` (it can't know what it hasn't seen).
     ratio: how much stronger it must be to go, easing to ratioLate between lateFrom and lateTo s so a long even match
       still ends; own: the least strength to go with; siege: units that can hurt a building it needs;
     stage: metres short of the enemy HQ where it gathers, for gatherFor s at most or until `ready` of the strength is there;
     quit: called off when it is down to this ratio or this share of what it went in with; rest: s before the next try;
     siegeWait: s it goes on with no unit left that can hurt the HQ;
     guard: with this many line squads one stays home to hold points; quietR: a gun shoots the HQ only while nothing that
       hurts it is this near; grenMu / rich: munitions above which squads throw grenades at the HQ too.
     All stand-ins. */
  const ASSAULT = { from: 540, memory: 150, unseen: 14, ratio: 1.6, ratioLate: 1.15, lateFrom: 900, lateTo: 1800, own: 26, siege: 2, stage: 75, gatherR: 24, gatherFor: 50, ready: .7,
    quit: .75, spent: .4, siegeWait: 45, rest: 75, guard: 5, close: 26, quietR: 30, grenMu: 110, home: 50, homeR: 1.3 };
  const healthOf = e => e.type === 'vehicle' ? e.hp / e.maxHp : e.models.reduce((a, m) => a + (m.alive ? Math.max(0, m.hp) / m.maxHp : 0), 0) / e.maxModels;
  const strengthOf = e => e.def.pop * healthOf(e);
  const canSiege = e => !e.retreating && !(e.crit && e.crit.gun) && (e.type === 'vehicle' ? e.def.weapons.some(k => D.W[k].kind === 'cannon' || D.W[k].kind === 'at')
    : e.models.some(m => m.alive && m.weapon && D.W[m.weapon].kind === 'at') || !!SIM.weaponOf(e) && ['at', 'cannon'].includes(SIM.weaponOf(e).kind));
  const fighter = e => !e.def.emplaced && !e.def.builder && !e.def.reinforces && !(e.type === 'vehicle' && !e.def.weapons.length);
  /* what this side knows of the enemy's strength */
  function enemyStrength(G, S, vis) {
    const M = S.known || (S.known = {});
    for (const o of vis) if (!o.def.emplaced) M[o.id] = { v: strengthOf(o), t: G.t };
    let sum = 0;
    for (const id in M) { const o = G.byId.get(+id), age = G.t - M[id].t; if (!o || o.dead || age > ASSAULT.memory) delete M[id]; else sum += M[id].v * (1 - .5 * age / ASSAULT.memory); }
    return Math.max(ASSAULT.unseen, sum);
  }
  function assaultPlan(G, me, S, units, vis, hq, foe) {
    const A = ASSAULT, army = units.filter(e => fighter(e) && !isScout(e) && !e.def.capture || fighter(e) && e.type === 'squad' && !isScout(e));
    // one line squad stays to hold points while the rest go
    const line = army.filter(e => e.type === 'squad' && !e.crew && !isAtSquad(e) && !isSniper(e));
    const guard = line.length >= A.guard ? line.reduce((a, b) => U.dist2(b.x, b.y, hq.x, hq.y) < U.dist2(a.x, a.y, hq.x, hq.y) ? b : a) : null;
    const fit = army.filter(e => e !== guard && !e.retreating && !e.fixing && healthOf(e) > (S.assault ? .3 : .5));
    const own = fit.reduce((a, e) => a + strengthOf(e), 0), theirs = enemyStrength(G, S, vis), siege = fit.filter(canSiege).length;
    let a = S.assault;
    if (!a) {
      if (!foe || G.t < A.from || (S.assaultT || 0) > G.t) return null;
      const need = U.clamp(A.ratio + (A.ratioLate - A.ratio) * (G.t - A.lateFrom) / (A.lateTo - A.lateFrom), A.ratioLate, A.ratio);
      const held = s => G.map.points.filter(p => p.owner === s).length;
      if (own < A.own || siege < A.siege || own < theirs * need || held(me.slot) < held(1 - me.slot) * .8) return null;
      // gather on the way in, A.stage m of walking short of the enemy HQ
      const path = MAP.findPath(G.map, hq.x, hq.y, foe.x, foe.y, true) || []; let left = A.stage, prev = { x: foe.x, y: foe.y }, at = null;
      for (let i = path.length - 1; i >= 0 && !at; i--) { const L = Math.hypot(path[i].x - prev.x, path[i].y - prev.y); if (L >= left) at = { x: prev.x + (path[i].x - prev.x) * left / L, y: prev.y + (path[i].y - prev.y) * left / L }; else { left -= L; prev = path[i]; } }
      if (!at) at = { x: foe.x + (hq.x - foe.x) * .3, y: foe.y + (hq.y - foe.y) * .3 };
      a = S.assault = { phase: 'gather', t: G.t, x: at.x, y: at.y, start: own };
    }
    if (siege) a.siegeT = G.t;
    // (its last gun away for repair: the rest hold on for A.siegeWait s, it is often back in time)
    if (!foe || own < theirs * A.quit || own < a.start * A.spent || G.t - (a.siegeT || a.t) > A.siegeWait) { S.assault = null; S.assaultT = G.t + A.rest; return null; }
    a.guard = guard ? guard.id : null; a.ids = new Set(fit.map(e => e.id));
    if (a.phase === 'gather') {
      const there = fit.filter(e => U.dist2(e.x, e.y, a.x, a.y) < A.gatherR * A.gatherR || U.dist2(e.x, e.y, foe.x, foe.y) < A.stage * A.stage * .8).reduce((q, e) => q + strengthOf(e), 0);
      const first = a.first || (there > 0 ? a.first = G.t : 0);
      if (there >= own * A.ready || first && G.t - first > A.gatherFor || G.t - a.t > A.gatherFor * 3) a.phase = 'go';
    }
    return a;
  }
  /* one unit's part in it; true when it has its orders */
  function assaultUnit(G, me, e, a, foe, vis, units) {
    if (!a.ids.has(e.id)) return false;
    const A = ASSAULT, R = Math.max(foe.w, foe.d) / 2, d = Math.hypot(foe.x - e.x, foe.y - e.y), face = Math.atan2(foe.y - e.y, foe.x - e.x);
    const deployed = e.crew && e.crew.state !== 'packed', cw = e.crew ? SIM.weaponOf(e) : null;
    const nav = MAP.navGrids(G.map)[e.type === 'vehicle' ? 'veh' : 'inf'], region = e.type === 'vehicle' ? MAP.mainRegion(G.map, true) : undefined;
    const walking = (x, y, r) => e.order.x != null && e.path && e.path.length && U.dist2(e.order.x, e.order.y, x, y) < r * r;
    const go = (x, y, r) => {
      if (walking(x, y, r)) return true;
      const h = (e.id % 7) / 7 * U.TAU, k = r * .55, q = MAP.nearestOpen(nav, G.map, U.clamp(x + Math.cos(h) * k, 3, G.map.w - 3), U.clamp(y + Math.sin(h) * k, 3, G.map.h - 3), region);
      if (U.dist2(q.x, q.y, e.x, e.y) < 25) return true;
      SIM.issue(G, [e.id], { type: e.crew ? 'move' : 'attackMove', x: q.x, y: q.y, face }); e.goalP = null; return true;
    };
    if ((e.commitT || 0) > G.t) return true;
    // a gun in a fight stays on it
    if (deployed && vis.some(o => !o.retreating && U.dist2(o.x, o.y, e.crew.x, e.crew.y) < cw.rng[2] ** 2) && G.t - e.lastFire < 8) return true;
    if (a.phase === 'gather') return d < A.stage * .8 || go(a.x, a.y, A.gatherR * .7);
    const known = FOG.visible(G, me.slot, foe);
    // mortars and rockets: shell the HQ from their reach
    if (cw && cw.kind === 'indirect') {
      const bar = (e.def.abilities || []).find(k => D.ABILITIES[k].shots && !D.ABILITIES[k].smoke), B = bar && D.ABILITIES[bar]; if (!B) return false;
      if (d > B.range - 5) return go(foe.x - Math.cos(face) * (B.range - 15), foe.y - Math.sin(face) * (B.range - 15), 10);
      if (known && d > (B.minRange || 0) + 2 && (e.cooldowns[bar] || 0) < G.t && !e.barrage && e.order.type !== 'ability') SIM.issue(G, [e.id], { type: 'ability', id: bar, x: foe.x, y: foe.y });
      return true;
    }
    if (canSiege(e) && known) {
      if (e.order.type === 'attack' && e.order.target === foe.id && !deployed) return true;
      if (deployed) {   // an AT gun: turned to the HQ in reach, else moved up
        if (d > cw.rng[2] * .85) return G.t - e.lastFire < 5 || go(foe.x - Math.cos(face) * cw.rng[2] * .7, foe.y - Math.sin(face) * cw.rng[2] * .7, 6);
        if (Math.abs(U.angNorm(face - e.crew.heading)) > (cw.arc || 60) / 2 * Math.PI / 180) SIM.issue(G, [e.id], { type: 'setup', heading: face });
        else if (e.forceTarget !== foe.id) SIM.issue(G, [e.id], { type: 'attack', target: foe.id });
        return true;
      }
      if (d < 75) { SIM.issue(G, [e.id], { type: 'attack', target: foe.id }); return true; }
      return go(foe.x, foe.y, 30);
    }
    // the rest cover them: up to the HQ's walls, and with munitions to spare grenades at it
    if (e.type === 'squad' && !e.crew && known && me.res.mu > A.grenMu && e.suppState < 1) {
      const k = (e.def.abilities || []).find(q => { const B = D.ABILITIES[q]; return B.aoe && B.target === 'ground' && !B.shots && !B.smoke && (e.cooldowns[q] || 0) < G.t; });
      if (k && d < D.ABILITIES[k].range + R + 6) { SIM.issue(G, [e.id], { type: 'ability', id: k, x: foe.x - Math.cos(face) * (R - 1), y: foe.y - Math.sin(face) * (R - 1) }); return true; }
    }
    if (e.garrison != null && d < 45) return true;
    if (d < A.close + R) return true;
    return deployed && G.rng() > .15 ? true : go(foe.x - Math.cos(face) * (A.close - 6), foe.y - Math.sin(face) * (A.close - 6), 14);
  }
  /* a siege unit shooting at the HQ breaks off when something near is hurting it; it goes back to the HQ after */
  function siegeBreak(G, e, foe, vis) {
    if (!foe || e.order.type !== 'attack' || e.order.target !== foe.id || (e.siegeT || 0) > G.t || G.t - e.lastHit > 3) return;
    const pool = e.type === 'vehicle' ? e.maxHp : e.models.reduce((a, m) => a + m.maxHp, 0);
    if (vis.some(o => !o.retreating && U.dist2(o.x, o.y, e.x, e.y) < ASSAULT.quietR ** 2 && COMBAT.unitDps(e, o, 20) > 0 && COMBAT.unitDps(o, e, 20) > pool / 60)) { SIM.issue(G, [e.id], { type: 'stop' }); e.siegeT = G.t + 10; }
  }
  /* the enemy in our base: the nearest units, ASSAULT.homeR times what is there, come back and fight it */
  function defendBase(G, me, S, units, vis, hq) {
    const A = ASSAULT, base = G.ents.filter(b => b.type === 'building' && !b.dead && b.owner === me.slot);
    const inBase = vis.filter(o => !o.retreating && o.def.pop && base.some(b => U.dist2(b.x, b.y, o.x, o.y) < A.home * A.home));
    S.home = null; if (!inBase.length) return;
    const need = inBase.reduce((a, o) => a + strengthOf(o), 0) * A.homeR, at = inBase.reduce((a, o) => U.dist2(o.x, o.y, hq.x, hq.y) < U.dist2(a.x, a.y, hq.x, hq.y) ? o : a);
    let got = 0; const ids = new Set();
    for (const e of units.filter(e => fighter(e) && !e.retreating && !e.fixing).sort((a, b) => U.dist2(a.x, a.y, hq.x, hq.y) - U.dist2(b.x, b.y, hq.x, hq.y))) { if (got >= need) break; got += strengthOf(e); ids.add(e.id); }
    S.home = { ids, x: at.x, y: at.y };
  }
  function goHome(G, e, H) {
    if (!H || !H.ids.has(e.id) || e.garrison != null && U.dist2(e.x, e.y, H.x, H.y) < 40 * 40) return false;
    if ((e.commitT || 0) > G.t || U.dist2(e.x, e.y, H.x, H.y) < 28 * 28) return false;
    if (e.crew && e.crew.state !== 'packed' && G.t - e.lastFire < 8) return true;
    if (e.path && e.path.length && e.order.x != null && U.dist2(e.order.x, e.order.y, H.x, H.y) < 25 * 25) return true;
    SIM.issue(G, [e.id], { type: e.crew ? 'move' : 'attackMove', x: H.x, y: H.y, face: Math.atan2(H.y - e.y, H.x - e.x) }); e.goalP = null; return true;
  }

  function command(G, me, mine, S) {
    const slot = me.slot, enemy = 1 - slot, pts = G.map.points;
    const hq = SIM.hqOf(G, slot); if (!hq) return;
    const enemyHq = SIM.hqOf(G, enemy);
    const visibleEnemies = G.ents.filter(e => !e.dead && e.owner === enemy && e.type !== 'building' && FOG.visible(G, slot, e));
    const units = mine.filter(e => e.type !== 'building');
    // Only infantry and vehicles with `capture` (the Kettenkrad's stand-in) can take a point; a jeep, armoured car or
    // tank can't (CoH3). Those go only to points we hold or points our own capturers are taking, as escort, and don't
    // count as the point's taker (a jeep counted as one kept squads away while it sat on a point it could never take).
    const canCapture = e => e.type === 'squad' || !!e.def.capture;
    // AT squads hang back only while the line has squads of its own to take the points (ATHOLD.line)
    const lineSquads = units.filter(u => u.type === 'squad' && !u.crew && !u.retreating && !u.def.builder && !isSniper(u) && !isAtSquad(u)).length;
    const goals = pointGoals(G, slot, visibleEnemies, units.filter(e => canCapture(e) && !e.retreating && !isSniper(e) && !e.def.emplaced && !(isAtSquad(e) && lineSquads >= ATHOLD.line)));
    answerCall(G, me, S, units);
    defendBase(G, me, S, units, visibleEnemies, hq);
    const push = assaultPlan(G, me, S, units, visibleEnemies, hq, enemyHq);
    const infZones = dangerZones(G, { type: 'squad' }, visibleEnemies);   // set-up enemy machine guns' lanes
    // a squad walking a path that now runs through a lane it isn't in (the gun set up after the path was found): find
    // the way again, round it (threatLayer)
    if (infZones.length) for (const e of units) {
      if (e.type !== 'squad' || e.crew || e.retreating || !e.path || !e.path.length || (e.relaneT || 0) > G.t) continue;
      const inside = new Set(infZones.filter(z => inZone(G, z, e.x, e.y)));
      let x = e.x, y = e.y, hit = false;
      for (const w of e.path) { if (wayDanger(G, infZones, x, y, w.x, w.y, inside)) { hit = true; break; } x = w.x; y = w.y; }
      if (hit) { const end = e.path[e.path.length - 1]; SIM.setPath(G, e, end.x, end.y); e.relaneT = G.t + 5; }
    }
    for (const e of units) {
      if (e.type === 'squad' && e.def.emplaced) { emplacementFire(G, me, e, visibleEnemies); continue; }
      if (e.type === 'vehicle' && S.ferry && S.ferry[e.id]) continue;   // ferrying squads (below)
      if (e.type === 'squad' && e.order.type === 'board' && !(G.t - e.lastHit < 3)) continue;   // walking to its ride
      // pull back when losing (a one-man squad, the sniper: below half health, not at the first hit)
      if (e.type === 'squad') {
        const al = e.models.filter(m => m.alive).length;
        const solo = e.maxModels === 1 && e.models[0].alive ? e.models[0].hp / e.models[0].maxHp < SNIPE.retreatHp : null;
        if (!e.retreating && (((solo != null ? solo : al <= Math.ceil(e.maxModels / (e.def.builder ? 2 : 3))) || e.def.builder && al < e.maxModels && G.t - e.lastHit < 3) && G.t - e.lastHit < 5 || e.suppState === 2 && G.rng() < .3)) { SIM.issue(G, [e.id], { type: 'retreat' }); continue; }
        if (!e.retreating && e.crew && !e.def.emplaced && crewDoomed(G, e, visibleEnemies)) { SIM.issue(G, [e.id], { type: 'retreat' }); continue; }
        if (e.retreating) continue;
        // just back from a retreat: wait to refill
        if (al < e.maxModels && SIM.nearReinforcePoint(G, e) && me.res.mp > e.def.reinforce) { if (e.order.type !== 'idle') SIM.issue(G, [e.id], { type: 'stop' }); continue; }
      } else if (e.type === 'vehicle') { const fixing = vehicleFix(G, me, e, visibleEnemies); angleArmour(G, e, visibleEnemies); if (fixing || casemateHold(G, e, visibleEnemies) || unarmedAway(G, e, visibleEnemies)) continue; }
      if (e.type === 'squad' && !e.crew && e.garrison == null && leaveBarrage(G, me, e)) continue;
      // a builder shot at while working leaves the job for cover (a half-dug position is finished later, see fortify);
      // it used to keep digging in the open and lost about a third of its men that way
      if (e.type === 'squad' && e.def.builder && (e.order.type === 'build' || e.order.type === 'repair') && shotAt(G, e) && COMBAT.squadCover(G, e) !== 'heavy') {
        const foe = visibleEnemies.filter(o => o.type !== 'building').sort((a, b) => U.dist2(a.x, a.y, e.x, e.y) - U.dist2(b.x, b.y, e.x, e.y))[0];
        if (foe && U.dist2(foe.x, foe.y, e.x, e.y) < 45 * 45) {
          const face = Math.atan2(foe.y - e.y, foe.x - e.x), away = face + Math.PI;
          const sp = coverSpot(G, e.x + Math.cos(away) * 5, e.y + Math.sin(away) * 5, face, MOVE.builderCover, e.x, e.y);
          const q = sp || MAP.nearestOpen(MAP.navGrids(G.map).inf, G.map, U.clamp(e.x + Math.cos(away) * 14, 2, G.map.w - 2), U.clamp(e.y + Math.sin(away) * 14, 2, G.map.h - 2));
          SIM.issue(G, [e.id], { type: 'move', x: q.x, y: q.y, face }); e.commitT = G.t + MOVE.commit; continue;
        }
      }
      if (e.def.builder && (e.order.type === 'build' || e.order.type === 'repair' || e.order.type === 'defuse')) continue;
      // a snare or satchel on its way: let it land
      if (e.type === 'squad' && e.order.type === 'ability' && D.ABILITIES[e.order.id] && (D.ABILITIES[e.order.id].snare || D.ABILITIES[e.order.id].satchel)) continue;
      // a squad that can't hurt a tank gets out of its reach instead of standing in front of it (CoH3 players pull
      // infantry off armour they can't fight); to cover if there is some. A squad with a snare ready stays and throws it
      // (charges, below)
      const snareReady = e.type === 'squad' && (e.def.abilities || []).some(k => D.ABILITIES[k].snare && (e.cooldowns[k] || 0) < G.t && SIM.canAfford(me, D.ABILITIES[k].cost));
      if (e.type === 'squad' && !e.crew && e.garrison == null && !snareReady && (e.armourT || 0) < G.t && !e.models.some(m => m.alive && m.weapon && D.W[m.weapon].kind === 'at')) {
        const tank = visibleEnemies.filter(o => o.type === 'vehicle' && !COMBAT.isLight(o) && o.def.weapons.length && U.dist2(o.x, o.y, e.x, e.y) < MOVE.armourR * MOVE.armourR)
          .sort((a, b) => U.dist2(a.x, a.y, e.x, e.y) - U.dist2(b.x, b.y, e.x, e.y))[0];
        if (tank) {
          e.armourT = G.t + MOVE.armourEvery;
          const a = Math.atan2(e.y - tank.y, e.x - tank.x), face = a + Math.PI, nav = MAP.navGrids(G.map).inf;
          const bx = U.clamp(tank.x + Math.cos(a) * MOVE.armourBack, 2, G.map.w - 2), by = U.clamp(tank.y + Math.sin(a) * MOVE.armourBack, 2, G.map.h - 2);
          const sp = coverSpot(G, bx, by, face, 8, e.x, e.y), q = sp || MAP.nearestOpen(nav, G.map, bx, by);
          SIM.issue(G, [e.id], { type: 'move', x: q.x, y: q.y, face }); e.commitT = G.t + MOVE.commit; continue;
        }
      }
      // repair: a vehicle falling back for it (wherever it is, if the ground round it is clear), else any damaged one near
      if (e.def.builder) {
        const safe = v => !visibleEnemies.some(o => U.dist2(o.x, o.y, v.x, v.y) < 25 * 25);
        const taken = v => units.filter(b => b !== e && b.order.type === 'repair' && b.order.target === v.id).length;
        const hurt = units.filter(v => v.type === 'vehicle' && v.hp < v.maxHp && (v.fixing ? U.dist2(v.x, v.y, e.x, e.y) < 110 * 110 : v.hp < v.maxHp * .7 && U.dist2(v.x, v.y, e.x, e.y) < 40 * 40) && safe(v) && taken(v) < 2)
          .sort((a, b) => (b.fixing ? 1 : 0) - (a.fixing ? 1 : 0) || U.dist2(a.x, a.y, e.x, e.y) - U.dist2(b.x, b.y, e.x, e.y))[0];
        if (hurt) { SIM.issue(G, [e.id], { type: 'repair', target: hurt.id }); continue; }
      }
      // team weapons get out from under shells and away from tanks they can't hurt
      if (e.crew && !e.def.emplaced && e.garrison == null && teamSafety(G, me, e, visibleEnemies, hq)) continue;
      if (e.type === 'squad' && charges(G, me, e, visibleEnemies)) continue;
      // anti-tank: go for visible vehicles
      const atWeapon = e.type === 'squad' ? e.models.some(m => m.alive && m.weapon && D.W[m.weapon].kind === 'at') || (SIM.weaponOf(e) && SIM.weaponOf(e).kind === 'at') : !!e.def.weapons.length && D.W[e.def.weapons[0]].kind === 'cannon' && D.W[e.def.weapons[0]].pen[0] >= 150;
      if (atWeapon) {
        const tv = visibleEnemies.filter(v => v.type === 'vehicle').sort((a, b) => U.dist2(a.x, a.y, e.x, e.y) - U.dist2(b.x, b.y, e.x, e.y))[0];
        if (tv && U.dist2(tv.x, tv.y, e.x, e.y) < 60 * 60) { if (e.order.type !== 'attack' || e.order.target !== tv.id) { if (e.crew) { if (e.crew.state === 'packed') SIM.issue(G, [e.id], { type: 'setup', heading: Math.atan2(tv.y - e.y, tv.x - e.x) }); else if (e.crew.state === 'deployed') atTurn(G, e, visibleEnemies); } else SIM.issue(G, [e.id], { type: 'attack', target: tv.id }); } continue; }
      }
      // team weapons: a gun still packed and walking stops and sets up when enemy infantry come into its range, instead
      // of walking into them (it only set up on arrival before)
      if (e.crew && e.crew.state === 'packed' && e.order.type !== 'retreat') {
        const cw = SIM.weaponOf(e);
        if (cw && cw.kind !== 'at') {
          const far = cw.rng[2] * (cw.kind === 'indirect' ? .95 : .85), near = cw.minRange || 0;
          const tgt = visibleEnemies.filter(o => o.type === 'squad' && !o.retreating).map(o => ({ o, d: Math.hypot(o.x - e.x, o.y - e.y) })).filter(t => t.d < far && t.d > near + 3).sort((a, b) => a.d - b.d)[0];
          if (tgt) {
            const face = Math.atan2(tgt.o.y - e.y, tgt.o.x - e.x);
            // a machine gun ducks behind cover a few steps away first, and sets up there on arrival; in the open only if there is none
            if (cw.kind === 'mg') {
              if ((e.mgCoverT || 0) > G.t && e.order.type === 'move') continue;
              const sp = coverSpot(G, e.x, e.y, face, 9, e.x, e.y);
              if (sp && Math.hypot(sp.x - e.x, sp.y - e.y) > 1.5 && Math.hypot(tgt.o.x - sp.x, tgt.o.y - sp.y) > near + 3) { e.mgCoverT = G.t + 6; SIM.issue(G, [e.id], { type: 'move', x: sp.x, y: sp.y, face: Math.atan2(tgt.o.y - sp.y, tgt.o.x - sp.x) }); continue; }
            }
            SIM.issue(G, [e.id], { type: 'setup', heading: face }); continue;
          }
        }
      }
      // a set-up machine gun with enemy infantry in its reach keeps firing: no new orders move it off its gun
      if (e.crew && e.crew.state !== 'packed' && COMBAT.isMg(e) && e.garrison == null) {
        const cw = SIM.weaponOf(e);
        if (visibleEnemies.some(o => o.type === 'squad' && !o.retreating && U.dist2(o.x, o.y, e.crew.x, e.crew.y) < (cw.rng[2] + 5) ** 2)) continue;
      }
      // grenades at enemies in cover, and at men bunched up (DODGE.clump or more within the blast of one of them)
      if (e.type === 'squad' && e.def.abilities && (me.res.mu > 40 || e.crew)) {   // the HE barrage is free
        const ab = e.def.abilities.find(a => !D.ABILITIES[a].shots && a !== 'breach' && !D.ABILITIES[a].smoke && D.ABILITIES[a].target === 'ground' && !D.ABILITIES[a].satchel && (e.cooldowns[a] || 0) < G.t);
        if (ab) {
          const A = D.ABILITIES[ab];
          const tgt = visibleEnemies.find(o => o.type === 'squad' && U.dist2(o.x, o.y, e.x, e.y) < (A.range - 2) ** 2 && U.dist2(o.x, o.y, e.x, e.y) > ((A.minRange || 6) + 1) ** 2 && (COMBAT.squadCover(G, o) === 'heavy' || o.def.crewWeapon || !o.moving && (me.res.mu >= SPEND.rich || bunch(o, A.aoe || 4).n >= GREN.clump)));
          if (tgt && G.rng() < .5) { const b = bunch(tgt, A.aoe || 4); SIM.issue(G, [e.id], { type: 'ability', id: ab, x: b.x, y: b.y }); continue; }
          if (!tgt && !e.crew && (e.grenCloseT || 0) < G.t && e.suppState < 1) {
            const far = visibleEnemies.filter(o => o.type === 'squad' && !o.retreating && (COMBAT.squadCover(G, o) === 'heavy' || o.def.crewWeapon && !COMBAT.isMg(o) || !o.moving && bunch(o, A.aoe || 4).n >= GREN.clump))
              .map(o => ({ o, d: Math.hypot(o.x - e.x, o.y - e.y) })).filter(t => t.d >= A.range - 2 && t.d < A.range + GREN.close && COMBAT.unitDps(e, t.o, A.range - 3) >= COMBAT.unitDps(t.o, e, A.range - 3) * GREN.trade).sort((a, b) => a.d - b.d)[0];
            if (far && !infZones.some(z => inZone(G, z, far.o.x + (e.x - far.o.x) * (A.range - 3) / far.d, far.o.y + (e.y - far.o.y) * (A.range - 3) / far.d))) {
              const o = far.o, k = (A.range - 3) / far.d, gx = o.x + (e.x - o.x) * k, gy = o.y + (e.y - o.y) * k, face = Math.atan2(o.y - gy, o.x - gx);
              const sp = coverSpot(G, gx, gy, face, 4, e.x, e.y), q = sp && Math.hypot(sp.x - o.x, sp.y - o.y) < A.range - 1.5 ? sp : MAP.nearestOpen(MAP.navGrids(G.map).inf, G.map, gx, gy);
              SIM.issue(G, [e.id], { type: 'move', x: q.x, y: q.y, face }); e.grenCloseT = G.t + GREN.commit * 2; e.commitT = G.t + GREN.commit; e.grenCloses = (e.grenCloses || 0) + 1; continue;
            }
          }
        }
        // smoke off an enemy machine gun that has us suppressed
        if (e.def.abilities.includes('smokeGrenade') && e.suppState >= 1 && (e.cooldowns.smokeGrenade || 0) < G.t && me.res.mu >= 30) {
          const mg = visibleEnemies.find(o => o.type === 'squad' && o.crew && o.crew.state === 'deployed' && SIM.weaponOf(o).kind === 'mg' && U.dist2(o.x, o.y, e.x, e.y) < 24 * 24);
          if (mg) { SIM.issue(G, [e.id], { type: 'ability', id: 'smokeGrenade', x: mg.crew.x, y: mg.crew.y }); continue; }
        }
        if (e.def.abilities.includes('smokeBarrage') && (e.cooldowns.smokeBarrage || 0) < G.t && e.crew && e.crew.state === 'deployed' && me.res.mu >= 40) {
          const mg = visibleEnemies.find(o => o.type === 'squad' && o.crew && o.crew.state === 'deployed' && SIM.weaponOf(o).kind === 'mg' && units.some(f => f.type === 'squad' && f.suppState === 2 && U.dist2(f.x, f.y, o.x, o.y) < 40 * 40) && U.dist2(o.x, o.y, e.x, e.y) < 85 * 85 && U.dist2(o.x, o.y, e.x, e.y) > 30 * 30);
          if (mg) { SIM.issue(G, [e.id], { type: 'ability', id: 'smokeBarrage', x: mg.crew.x, y: mg.crew.y }); continue; }
        }
        // breach an enemy garrison close by
        if (e.def.abilities.includes('breach') && (e.cooldowns.breach || 0) < G.t && me.res.mu >= 30) {
          const gs = visibleEnemies.find(o => o.type === 'squad' && o.garrison != null && U.dist2(o.x, o.y, e.x, e.y) < 35 * 35);
          if (gs && G.rng() < .6) { SIM.issue(G, [e.id], { type: 'ability', id: 'breach', x: gs.x, y: gs.y }); continue; }
        }
        const bar = e.def.abilities.find(a => D.ABILITIES[a].shots && !D.ABILITIES[a].smoke);   // the mortar's barrage, the Nebelwerfer's salvo
        if (bar && (e.cooldowns[bar] || 0) < G.t && e.crew && e.crew.state === 'deployed') {
          // a set-up machine gun first, then other team weapons, then squads that have sat in cover or a building for a few seconds
          const A = D.ABILITIES[bar], cx = e.crew.x, cy = e.crew.y;
          const inReach = o => o.type === 'squad' && !o.retreating && !o.moving && U.dist2(o.x, o.y, cx, cy) < (A.range - 2) ** 2 && U.dist2(o.x, o.y, cx, cy) > ((A.minRange || 25) + 2) ** 2;
          const tgt = visibleEnemies.find(o => inReach(o) && COMBAT.isMg(o)) || visibleEnemies.find(o => inReach(o) && COMBAT.isTeam(o)) || visibleEnemies.find(o => inReach(o) && (o.coverT || 0) >= COMBAT.MORTAR.dugIn);
          if (tgt) { SIM.issue(G, [e.id], { type: 'ability', id: bar, x: tgt.x, y: tgt.y }); continue; }
        }
        // nothing worth shelling in reach, but an enemy machine gun or dug-in squad in sight a little further: move up behind it to range
        if (e.crew && SIM.weaponOf(e) && SIM.weaponOf(e).kind === 'indirect' && (e.mortarT || 0) < G.t && !(e.crew.state === 'deployed' && G.t - e.lastFire < 6)) {
          const w = SIM.weaponOf(e), at = e.crew.state !== 'packed' ? e.crew : e;
          const prey = visibleEnemies.map(o => ({ o, d: Math.hypot(o.x - at.x, o.y - at.y) })).map(t => ({ ...t, s: t.o.type === 'squad' && !t.o.moving && !t.o.retreating ? (COMBAT.isMg(t.o) ? t.d - 90 : COMBAT.isTeam(t.o) ? t.d - 45 : (t.o.coverT || 0) >= COMBAT.MORTAR.dugIn ? t.d - 25 : null) : null })).filter(t => t.s != null).sort((a, b) => a.s - b.s);
          const inRange = prey.some(t => t.d <= w.rng[2] * .95 && t.d > (w.minRange || 0) + 2);
          const t = prey[0];
          if (!inRange && t && t.d < w.rng[2] + 45 && !visibleEnemies.some(o => U.dist2(o.x, o.y, at.x, at.y) < 25 * 25)) {
            const home = Math.atan2(hq.y - t.o.y, hq.x - t.o.x), R = w.rng[2] * .78;
            const q = MAP.nearestOpen(MAP.navGrids(G.map).inf, G.map, t.o.x + Math.cos(home) * R, t.o.y + Math.sin(home) * R);
            e.mortarT = G.t + 15;
            SIM.issue(G, [e.id], { type: 'move', x: q.x, y: q.y, face: Math.atan2(t.o.y - q.y, t.o.x - q.x) }); continue;
          }
        }
      }
      // crew abandoned guns and pick up dropped weapons nearby when no enemy is close to them
      if (SIM.canPickUp(e) && e.order.type !== 'pickup' && G.drops && G.drops.length && G.rng() < .5) {
        const d = G.drops.find(d => U.dist2(d.x, d.y, e.x, e.y) < 22 * 22 && (d.kind === 'team' ? e.models.filter(m => m.alive).length >= 3 : (e.picked || 0) < 2) && FOG.seen(G, slot, d.x, d.y) && !visibleEnemies.some(o => U.dist2(o.x, o.y, d.x, d.y) < 15 * 15));
        if (d) { SIM.issue(G, [e.id], { type: 'pickup', drop: d.id }); continue; }
      }
      // climb into abandoned vehicles nearby
      if (SIM.canPickUp(e) && e.order.type !== 'recrew' && e.models.filter(m => m.alive).length >= 3 && G.rng() < .5) {
        const v = G.ents.find(v => !v.dead && v.type === 'vehicle' && v.owner < 0 && U.dist2(v.x, v.y, e.x, e.y) < 25 * 25 && FOG.seen(G, slot, v.x, v.y) && !visibleEnemies.some(o => U.dist2(o.x, o.y, v.x, v.y) < 15 * 15));
        if (v) { SIM.issue(G, [e.id], { type: 'recrew', target: v.id }); continue; }
      }
      if (push) siegeBreak(G, e, enemyHq, visibleEnemies);
      // fight from the best distance, by a safe way
      if (isSniper(e) && sniper(G, me, e, visibleEnemies, units)) continue;
      if (e.type !== 'vehicle' || !e.def.reinforces) { if (engage(G, me, S, e, visibleEnemies, pts, null, units)) continue; }
      // a tank or gun with nothing to fight near it shells an enemy cache, bunker or gun pit it can see
      if (e.type === 'vehicle' && e.order.type !== 'attack' && e.def.weapons.length && D.W[e.def.weapons[0]].kind === 'cannon' && !visibleEnemies.some(o => U.dist2(o.x, o.y, e.x, e.y) < 45 * 45)) {
        const h = G.map.houses.find(h => h.pit && !h.dead && h.owner === enemy && h.built >= 1 && (h.cache || h.bunker || h.gun) && FOG.seen(G, slot, h.x, h.y) && U.dist2(h.x, h.y, e.x, e.y) < 60 * 60);
        if (h) { SIM.issue(G, [e.id], { type: 'attack', house: h.id }); continue; }
      }
      // the enemy is in our base, or we are going for theirs (ASSAULT)
      if (goHome(G, e, S.home)) continue;
      if (push && assaultUnit(G, me, e, push, enemyHq, visibleEnemies, units)) continue;
      // a garrison mostly holds its house
      if (e.garrison != null && G.rng() > .04) continue;
      // caught in the open in a fight: take the nearest cover across the line of fire (CoH3 players do this all game);
      // a commit (MOVE) covers the walk to a spot, not standing shot in the open after it
      if (e.type === 'squad' && !e.crew && e.garrison == null && !(e.def.builder && e.order.type === 'build') && (e.coverT || 0) < G.t && ((e.commitT || 0) < G.t || !(e.path && e.path.length)) &&
          (G.t - e.lastHit < 3 || G.t - e.lastFire < 3) && e.suppState < 2) {
        const sc = COMBAT.squadCover(G, e);
        if (sc === 'none' || sc === 'negative') {
          let foe = null, fd = 1e9; for (const o of visibleEnemies) { const d = U.dist2(o.x, o.y, e.x, e.y); if (d < fd) { fd = d; foe = o; } }
          if (foe && fd < 60 * 60) {
            const face = Math.atan2(foe.y - e.y, foe.x - e.x);
            // taking a point: stay inside its circle
            const cap = pts.find(p => p.owner !== slot && Math.hypot(p.x - e.x, p.y - e.y) < p.radius + 2);
            let spot = coverSpot(G, e.x, e.y, face, COVER_SEEK.react, e.x, e.y);
            if (spot && cap && Math.hypot(spot.x - cap.x, spot.y - cap.y) > cap.radius - .8) spot = null;
            e.coverT = G.t + COVER_SEEK.cooldown;
            if (spot) { SIM.issue(G, [e.id], { type: 'move', x: spot.x, y: spot.y, face }); e.commitT = G.t + MOVE.commit; continue; }
          }
        }
      }
      // holding a fighting position: stay in it while enemies are near (a machine gun also while the point it guards
      // is ours). Without this the goal picker sent the squad off to another point and the manning rule put the next
      // squad in, over and over (46 changes of occupant in one position in a 15-minute match).
      if (e.type === 'squad' && e.garrison != null && G.map.houses[e.garrison] && G.map.houses[e.garrison].pit) {
        const h = G.map.houses[e.garrison];
        const guarded = pts.some(p => p.owner !== enemy && U.dist2(p.x, p.y, h.x, h.y) < 26 * 26);
        // a machine gun keeps the position by a point we hold; anyone else stays only while there is an enemy near
        if (guarded && e.crew || visibleEnemies.some(o => U.dist2(o.x, o.y, h.x, h.y) < 45 * 45)) continue;
      }
      // busy moving or fighting: let it be, but re-target now and then
      if ((e.fetchT || 0) > G.t && e.type === 'squad' && G.t - e.lastHit > 3) continue;   // off to fetch an upgrade
      const busy = (e.path && e.path.length) || e.order.type === 'attack' || (e.crew && e.crew.state !== 'packed' && G.t - e.lastFire < 8) || (G.t - e.lastFire < 3);
      if (busy && G.rng() > .08) continue;
      // a set-up gun stays put while it has enemies in reach; otherwise it moves on now and then
      if (e.crew && e.crew.state !== 'packed') {
        const cw = SIM.weaponOf(e), reach = cw ? cw.rng[2] : 40;
        if (visibleEnemies.some(o => U.dist2(o.x, o.y, e.crew.x, e.crew.y) < reach * reach) || G.rng() > .05) continue;
      }
      // pick a goal: high value, near, not already crowded, not through a machine gun's lane; keep the one we are
      // walking to unless another is clearly better (it re-picked every few seconds and walked back and forth)
      let best = null, bs = -1e9, cur = null, curS = -1e9;
      const scout = isScout(e), capper = canCapture(e), lanes = e.type === 'squad' && !e.crew ? infZones : [], inLane = new Set(lanes.filter(z => inZone(G, z, e.x, e.y)));
      for (const g of goals) {
        if (!capper && g.p.owner !== slot && !g.takerIds.size) continue;
        const d = Math.hypot(g.p.x - e.x, g.p.y - e.y);
        // builders take only points close to home: losing the only builder stalls the whole tech tree
        if (e.def.builder && Math.hypot(g.p.x - hq.x, g.p.y - hq.y) > 75) continue;
        const isMg = e.crew && e.def.crewWeapon === 'tripod_mg';
        // others already on it or on their way: past what the point needs, each one more costs CAPTURE.crowd (squads
        // spread over the map instead of all walking to the same victory point)
        const others = g.takerIds.size - (g.takerIds.has(e.id) ? 1 : 0);
        let s = g.v * 40 - d * CAPTURE.walk - (capper ? Math.max(0, others - g.want + 1) * CAPTURE.crowd : 0) + (e.type === 'vehicle' && g.p.type === 'victory' ? 20 : 0) + (isMg ? (g.p.owner === slot ? 35 : g.p.owner === enemy ? -25 : 0) : 0);
        if (lanes.length && wayDanger(G, lanes, e.x, e.y, g.p.x, g.p.y, inLane)) s -= MOVE.laneCost;
        if (scout) s += (g.p.owner === -1 ? SCOUT.neutral : 0) - (g.threat ? SCOUT.contested : 0) + d * (CAPTURE.walk - SCOUT.dist);
        if (e.goalP === g.p) { cur = g; curS = s; }
        if (s > bs) { bs = s; best = g; }
      }
      // (a point already ours with nobody at it isn't worth sticking to: the squad moves on to the next one)
      if (cur && cur !== best && curS > bs - MOVE.goalStick && !(cur.p.owner === slot && !cur.threat)) best = cur;
      if (!best) continue;
      // still walking to the same point: let it get there (a fresh order only moved the spot a few metres, or back)
      const holdBack = isSniper(e) || isAtSquad(e) && lineSquads >= ATHOLD.line;   // AT squads hold back behind the line: not a taker
      if (best === cur && e.path && e.path.length && !e.crew) { if (capper && !holdBack) best.takerIds.add(e.id); continue; }
      e.goalP = best.p;
      for (const g of goals) g.takerIds.delete(e.id);
      if (capper && !holdBack) best.takerIds.add(e.id);
      const p = best.p;
      // team weapons sit a little back from the point, facing the enemy
      const toward = enemyHq ? Math.atan2(enemyHq.y - p.y, enemyHq.x - p.x) : 0;
      // a sniper watches the point from cover well behind it, and doesn't walk onto it
      // so does an AT squad, closer (ATHOLD), until a vehicle shows up (then the anti-tank rule above sends it in)
      if (holdBack) {
        const back = isSniper(e) ? SNIPE.back : ATHOLD.back, cr = isSniper(e) ? SNIPE.coverR : ATHOLD.coverR;
        const bx = U.clamp(p.x - Math.cos(toward) * back, 3, G.map.w - 3), by = U.clamp(p.y - Math.sin(toward) * back, 3, G.map.h - 3);
        const sp = coverSpot(G, bx, by, toward, cr, bx, by), q = sp || MAP.nearestOpen(MAP.navGrids(G.map).inf, G.map, bx, by);
        if (U.dist2(q.x, q.y, e.x, e.y) > 6 * 6) SIM.issue(G, [e.id], { type: 'move', x: q.x, y: q.y, face: toward });
        continue;
      }
      let tx = p.x + G.rng.range(-4, 4), ty = p.y + G.rng.range(-4, 4);
      // not on top of another of our squads (or where one is heading): a few tries round the point
      if (e.type === 'squad' && !e.crew) { const others = squadSpots(G, e, units); for (let k = 0; k < 6 && crowded(others, tx, ty); k++) { const a = G.rng() * U.TAU, r = G.rng.range(2, Math.max(3, p.radius - 1)); tx = p.x + Math.cos(a) * r; ty = p.y + Math.sin(a) * r; } }
      if (e.crew) { tx = p.x - Math.cos(toward) * 8; ty = p.y - Math.sin(toward) * 8; }
      // a vehicle: not on top of another of ours (or where one is heading). Two sent to one point parked on the same spot
      // and spent their time shoving each other (Chaffee 38% of its life in matches). Tries round the point, our side first.
      if (e.type === 'vehicle') {
        const vs = []; for (const o of units) if (o !== e && o.type === 'vehicle') { vs.push([o.x, o.y]); if (o.order && o.order.x != null) vs.push([o.order.x, o.order.y]); }
        const busy = (x, y) => vs.some(([vx, vy]) => U.dist2(vx, vy, x, y) < VSPREAD.gap * VSPREAD.gap), grid = MAP.navGrids(G.map).veh;
        for (let k = 0; k < VSPREAD.tries && (busy(tx, ty) || !MAP.walkable(grid, G.map, tx, ty)); k++) {
          const a = toward + Math.PI + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * .7, r = VSPREAD.r[k % VSPREAD.r.length];
          tx = U.clamp(p.x + Math.cos(a) * r, 3, G.map.w - 3); ty = U.clamp(p.y + Math.sin(a) * r, 3, G.map.h - 3);
        }
      }
      if (!(e.crew && e.def.crewWeapon === 'tripod_mg') && e.garrison != null && G.map.houses[e.garrison] && G.map.houses[e.garrison].pit && U.dist2(e.x, e.y, p.x, p.y) < 25 * 25) continue;   // already holding it from a position
      // a machine gun: behind cover, in a house or in a fighting position by the point, whichever watches most of the
      // enemy's way in (a position or house it already holds gets a bonus, so it doesn't hop about)
      if (e.crew && (e.def.crewWeapon === 'tripod_mg' || e.def.crewWeapon === 'anti_aircraft_gun')) {
        const plan = mgPlan(G, me, e, p);
        if (plan && plan.h && plan.h.id === e.garrison) continue;
        if (plan && plan.kind === 'here') { if (Math.abs(U.angNorm(plan.face - e.crew.heading)) > .5) SIM.issue(G, [e.id], { type: 'setup', heading: plan.face }); continue; }
        if (plan) {
          if (plan.h) { SIM.issue(G, [e.id], { type: 'garrison', house: plan.h.id }); continue; }
          if (U.dist2(plan.x, plan.y, e.crew.state !== 'packed' ? e.crew.x : e.x, e.crew.state !== 'packed' ? e.crew.y : e.y) < 2.5 * 2.5) { if (e.crew.state !== 'packed' && Math.abs(U.angNorm(plan.face - e.crew.heading)) > .5) SIM.issue(G, [e.id], { type: 'setup', heading: plan.face }); continue; }
          SIM.issue(G, [e.id], { type: 'move', x: plan.x, y: plan.y, face: plan.face }); continue;
        }
      }
      // infantry sometimes hold the point from a house beside it
      if (e.type === 'squad' && !e.def.builder && !e.crew && G.rng() < .3) {
        const h = G.map.houses.find(h => !h.dead && holdable(h) && h.occ == null && !(h.built < 1) && U.dist2(h.x, h.y, p.x, p.y) < 14 * 14);
        if (h) { SIM.issue(G, [e.id], { type: 'garrison', house: h.id }); continue; }
      }
      // infantry stop behind cover near the point when there is some, rather than on open ground
      // (a point still to take: only cover inside its capture circle, or the squad would sit outside it and never take it)
      if (e.type === 'squad' && !e.crew) { const sp = coverSpot(G, p.x, p.y, toward, p.owner === slot ? p.radius + COVER_SEEK.snap : p.radius - 1); if (sp && (p.owner === slot || Math.hypot(sp.x - p.x, sp.y - p.y) < p.radius - .8)) { tx = sp.x; ty = sp.y; } }
      if (U.dist2(tx, ty, e.x, e.y) < 6 * 6) continue;   // already there
      SIM.issue(G, [e.id], { type: e.crew ? 'move' : 'attackMove', x: tx, y: ty, face: toward });
    }
    ferry(G, me, units, S, hq, visibleEnemies);
  }
  return { ASSAULT, CAPTURE, pointGoals, DODGE, GREN, SNIPE, ATHOLD, SCOUT, MOVE, THREAT, BARRAGE, leaveBarrage, threatLayer, step, assist, coverSpot, coverSpots, engage, bestRange, rangePlan, dangerZones, inZone, mgPlan, approach, repairSpot, angleArmour };
})();
if (typeof module !== 'undefined') module.exports = AI;
