// Infantry movement check: AI-vs-AI matches, how each infantry squad type moves and fights (docs/plan/infantry-ai.md).
// node game/test/infantry.js [games=6] [minutes=18] [firstSeed=101] [out.json]
//   SCEN=1  every infantry squad of both sides is placed by its HQ at the start (the elites seldom appear otherwise)
//   RICH=1  both AIs get resources topped up, so they build the late units
// Prints one table row per measure, one column per squad type. Not part of ship.py: run it before and after an
// infantry AI change and compare.
const path = require('path'), fs = require('fs'), R = path.join(__dirname, '..', 'src') + '/';
global.U = require(R + 'util.js'); global.DATA = require(R + 'data.js'); global.MAP = require(R + 'map.js');
global.FOG = require(R + 'fog.js'); global.COMBAT = require(R + 'combat.js'); global.SIM = require(R + 'sim.js'); global.AI = require(R + 'ai.js');
const layout = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'art', 'crew_layout.json')));
const games = +(process.argv[2] || 4), mins = +(process.argv[3] || 18), seed0 = +(process.argv[4] || 101);
const INF = new Set(Object.keys(DATA.SQUADS).filter(k => !DATA.SQUADS[k].crewWeapon));
const T = {}; const A = (k, f, v = 1) => { const t = T[k] || (T[k] = {}); t[f] = (t[f] || 0) + v; };
// order churn: wrap issue
const origIssue = SIM.issue; let curG = null;
const caller = () => { const st = new Error().stack.split('\n').slice(2).find(l => l.includes('ai.js')); if (!st) return 'sim'; const m = st.match(/at (\S+) .*ai\.js:(\d+)/); if (!m) return 'ai?'; const ln = +m[2]; return ln < 680 ? 'engage' : 'cmd' + ln; };
SIM.issue = function (G, ids, o, q) { const who = caller();
  for (const id of ids) { const e = G.byId.get(id); if (e && e.type === 'squad' && INF.has(e.defId) && !q) {
    A(e.defId, 'orders'); if (o.type === 'move' || o.type === 'attackMove') {
      A(e.defId, 'moveOrders');
      if (e.lastMv && G.t - e.lastMv.t < 6) { const a1 = Math.atan2(e.lastMv.y - e.y, e.lastMv.x - e.x), a2 = Math.atan2(o.y - e.y, o.x - e.x); if (Math.abs(U.angNorm(a1 - a2)) > Math.PI / 2 && Math.hypot(o.x - e.x, o.y - e.y) > 4) A(e.defId, 'reversals'); A(e.defId, 'rev:' + e.lastMv.who + '>' + who); }
      e.lastMv = { t: G.t, x: o.x, y: o.y, who }; A(e.defId, 'mv:' + who); e.mvWho = who;
      const p = MAP.findPath(G.map, e.x, e.y, o.x, o.y, false); let L = 0, x = e.x, y = e.y; for (const w of p) { L += Math.hypot(w.x - x, w.y - y); x = w.x; y = w.y; }
      const st = Math.hypot(o.x - e.x, o.y - e.y); if (st > 15) { A(e.defId, 'pathLen', L); A(e.defId, 'pathStraight', st); }
      if (o.type === 'attackMove') A(e.defId, 'attackMoves');
    }
    if (o.type === 'retreat') A(e.defId, 'retreats');
    if (o.type === 'garrison') A(e.defId, 'garrisonOrders');
    if (o.type === 'ability') A(e.defId, 'ability:' + o.id);
  } }
  return origIssue.apply(this, arguments);
};
const DT = SIM.DT;
for (let g = 0; g < games; g++) {
  const G = SIM.create({ seed: seed0 + g * 17, playerSide: g % 2 ? 'de' : 'us', crewLayout: layout }); curG = G;
  const seen = new Set(), xpOf = new Map(); const prevAlive = new Map(), lastPos = new Map();
  let step = 0;
  if (process.env.SCEN) for (const P of G.players) { const hq = SIM.hqOf(G, P.slot); const ids = [...INF].filter(k => DATA.SQUADS[k].side === P.side);
    ids.forEach((k, i) => { const a = i / ids.length * Math.PI * 2; const q = MAP.nearestOpen(MAP.navGrids(G.map).inf, G.map, hq.x + Math.cos(a) * 14, hq.y + Math.sin(a) * 14); SIM.spawnSquad(G, k, P.slot, q.x, q.y); }); }
  while (G.t < mins * 60 && !G.over) {
    if (process.env.RICH && step % 200 === 0) G.players.forEach(P => { P.res.mp = Math.max(P.res.mp, 3000); P.res.mu = Math.max(P.res.mu, 800); P.res.fu = Math.max(P.res.fu, 800); });
    AI.step(G, 0); AI.step(G, 1); SIM.step(G, DT); step++;
    const sample = step % 4 === 0, sdt = DT * 4;   // 5 Hz sampling
    for (const e of G.ents) {
      if (e.type !== 'squad' || !INF.has(e.defId) || e.owner < 0) continue;
      const k = e.defId;
      const al = e.models.filter(m => m.alive);
      const pa = prevAlive.get(e.id); if (pa != null && al.length < pa) { A(k, 'menLost', pa - al.length); if (e.retreating) A(k, 'lostRetreating', pa - al.length); else if (e.moving) A(k, 'lostMoving', pa - al.length); if (e.building) A(k, 'lostBuilding', pa - al.length); if (e.garrison != null) A(k, 'lostGarrison', pa - al.length); }
      prevAlive.set(e.id, al.length);
      if (e.dead || !al.length) continue;
      if (!seen.has(e.id)) { seen.add(e.id); A(k, 'fielded'); }
      xpOf.set(e.id, [k, e.xp, al.length, e.dodges || 0, e.barrageDodges || 0]);
      if (!sample) continue;
      A(k, 'time', sdt);
      const enemies = G.ents.filter(o => !o.dead && o.owner === 1 - e.owner && o.type !== 'building' && FOG.visible(G, e.owner, o));
      let foe = null, fd = 1e9; for (const o of enemies) { const d = Math.hypot(o.x - e.x, o.y - e.y); if (d < fd) { fd = d; foe = o; } }
      const shot = G.t - e.lastHit < 3, firing = G.t - e.lastFire < 1;
      if (e.retreating) { A(k, 'tRetreat', sdt); continue; }
      if (e.garrison != null) A(k, 'tGarrison', sdt);
      if (e.moving) A(k, 'tMoving', sdt); else A(k, 'tStill', sdt);
      if (e.suppState === 1) A(k, 'tSupp', sdt); if (e.suppState === 2) A(k, 'tPinned', sdt);
      if (e.building) A(k, 'tBuilding', sdt);
      if (foe && fd < 45) A(k, 'tContact', sdt);
      if (shot) {
        A(k, 'tShot', sdt); if (e.moving) A(k, 'tShotMoving', sdt);
        const c = e.garrison != null ? 'garrison' : COMBAT.squadCover(G, e); // per-man vs any
        // cover against the nearest enemy, per man
        let n = 0, cv = { heavy: 0, light: 0, none: 0, negative: 0, garrison: 0 };
        for (const m of al) { const cc = e.garrison != null ? 'garrison' : foe ? MAP.coverAt(G.map, m.x, m.y, foe.x, foe.y) : MAP.coverAt(G.map, m.x, m.y); cv[cc]++; n++; }
        for (const c2 in cv) A(k, 'shotCov_' + c2, sdt * cv[c2] / n);
        if (!e.moving && (cv.none + cv.negative) / n > .5 && e.garrison == null) {
          const nearCover = foe && AI.coverSpot && AI.coverSpot(G, e.x, e.y, Math.atan2(foe.y - e.y, foe.x - e.x), 10, e.x, e.y);
          A(k, nearCover ? 'openStillCoverNear' : 'openStillNoCover', sdt); A(k, 'openStillOrder:' + e.order.type + (e.order.type === 'idle' && (e.coverT || 0) > G.t ? '+cd' : '') + ((e.commitT || 0) > G.t ? '+commit' : ''), sdt);
          if (!e.moving && foe && fd < 45 && G.t - e.lastFire > 2) A(k, 'openStillNotFiring', sdt);
          A(k, 'openStill:' + ((e.commitT || 0) > G.t ? 'committed' : (e.coverT || 0) > G.t ? 'coverCooldown' : e.suppState === 2 ? 'pinned' : e.order.type), sdt);
        }
        if (e.moving && (cv.none + cv.negative) / n > .5) { A(k, 'tShotOpenMoving', sdt); A(k, 'som:' + (e.mvWho || '?') + ':' + e.order.type, sdt); }
      }
      // inside a visible set-up enemy MG lane
      const zones = AI.dangerZones(G, e, enemies);
      if (zones.some(z => AI.inZone(G, z, e.x, e.y))) { A(k, 'tInMgLane', sdt); if (e.moving) A(k, 'tInMgLaneMoving', sdt); }
      // near an enemy vehicle with no AT weapon
      const hasAT = al.some(m => m.weapon && DATA.W[m.weapon].kind === 'at');
      const veh = enemies.filter(o => o.type === 'vehicle' && !COMBAT.isLight(o) && o.def.weapons.length);
      const vd = veh.reduce((a, o) => Math.min(a, Math.hypot(o.x - e.x, o.y - e.y)), 1e9);
      if (vd < 25) { A(k, hasAT ? 'tNearVehAT' : 'tNearVehNoAT', sdt); }
      if (hasAT && veh.length && firing) { A(k, 'atFireDist', vd); A(k, 'atFireN'); }
      // fighting distance
      if (firing && foe) {
        A(k, 'fireN'); A(k, 'fireDist', fd);
        const br = AI.bestRange(k); if (br && br.d) A(k, 'fireDistErr', Math.abs(fd - br.d));
        // is the target in cover against us?
        if (foe.type === 'squad') { const fm = foe.models.filter(m => m.alive); let tc = 0; for (const m of fm) { const cc = foe.garrison != null ? 'garrison' : MAP.coverAt(G.map, m.x, m.y, e.x, e.y); if (cc === 'heavy' || cc === 'garrison') tc++; } if (fm.length && tc / fm.length > .5) A(k, 'fireIntoHeavy'); }
        const dh = MAP.hAt(G.map, e.x, e.y) - MAP.hAt(G.map, foe.x, foe.y); if (dh >= 2.5) A(k, 'fireHigh'); if (dh <= -2.5) A(k, 'fireLow');
      }
      // spacing: men within 4 m of each man (grenade radius), spread
      let close = 0; for (const m of al) for (const o of al) if (o !== m && Math.hypot(o.x - m.x, o.y - m.y) < 4) close++;
      A(k, 'closePairs', close / al.length); A(k, 'spacingN');
      const cx = al.reduce((a, m) => a + m.x, 0) / al.length, cy = al.reduce((a, m) => a + m.y, 0) / al.length;
      const spread = Math.max(...al.map(m => Math.hypot(m.x - cx, m.y - cy)));
      if (e.moving) { A(k, 'moveSpread', spread); A(k, 'moveSpreadN'); if (spread > 12) A(k, 'tStrung', sdt); }
      // other friendly infantry squads within 8 m (blobbing)
      const blob = G.ents.filter(o => o !== e && !o.dead && o.type === 'squad' && o.owner === e.owner && Math.hypot(o.x - e.x, o.y - e.y) < 8).length;
      if (blob >= 1) A(k, 'tBlob', sdt); if (blob >= 2) A(k, 'tBlob3', sdt);
      // stuck: has a path, not pinned, moved < .6 m in 3 s
      const lp = lastPos.get(e.id);
      if (!lp || G.t - lp.t >= 3) { if (lp && e.path && e.path.length && e.suppState < 2 && !(e.crew) && Math.hypot(e.x - lp.x, e.y - lp.y) < .6 && !(e.order.type === 'attackMove' && e.engageT > G.t)) A(k, 'stuck3s'); lastPos.set(e.id, { t: G.t, x: e.x, y: e.y }); }
      // idle in the open with an enemy in sight, not firing
      if (!e.moving && foe && fd < 40 && !firing && COMBAT.squadCover(G, e) === 'none' && e.garrison == null) A(k, 'tIdleOpenEnemy', sdt);
      // on a road while enemy within 45
      if (G.map.road[(e.y | 0) * G.map.w + (e.x | 0)] && foe && fd < 45) A(k, 'tRoadContact', sdt);
      // capturing
      if (G.map.points.some(p => p.owner !== e.owner && Math.hypot(p.x - e.x, p.y - e.y) < p.radius)) A(k, 'tCapturing', sdt);
    }
  }
  for (const [, [k, xp, , dg, bd]] of xpOf) { A(k, 'xp', xp); A(k, 'dodges', dg); A(k, 'barrageDodges', bd); }
  // kills: count by xp? use G.stats if present
  process.stderr.write(`game ${g} done t=${G.t.toFixed(0)} over=${JSON.stringify(G.over)}\n`);
}
if (process.argv[5]) fs.writeFileSync(process.argv[5], JSON.stringify(T, null, 1));
// the table
const r = (t, a, b, mul = 100, dp = 0) => t[b] ? (mul * (t[a] || 0) / t[b]).toFixed(dp) : '-';
const ROWS = [['fielded', t => String(t.fielded || 0)], ['minutes alive', t => (t.time / 60).toFixed(0)], ['moving %', t => r(t, 'tMoving', 'time')], ['retreating %', t => r(t, 'tRetreat', 'time')],
  ['garrisoned %', t => r(t, 'tGarrison', 'time')], ['under fire %', t => r(t, 'tShot', 'time')],
  ['under fire: heavy %', t => r(t, 'shotCov_heavy', 'tShot')], ['under fire: light %', t => r(t, 'shotCov_light', 'tShot')], ['under fire: garrison %', t => r(t, 'shotCov_garrison', 'tShot')],
  ['under fire: open %', t => t.tShot ? (100 * ((t.shotCov_none || 0) + (t.shotCov_negative || 0)) / t.tShot).toFixed(0) : '-'],
  ['under fire and moving %', t => r(t, 'tShotMoving', 'tShot')], ['under fire, moving in the open %', t => r(t, 'tShotOpenMoving', 'tShot')],
  ['suppressed % / pinned %', t => r(t, 'tSupp', 'time') + ' / ' + r(t, 'tPinned', 'time')], ['in a set-up MG lane, s/min', t => r(t, 'tInMgLane', 'time', 60, 1)],
  ['within 22 m of a tank, no AT weapon, s/min', t => r(t, 'tNearVehNoAT', 'time', 60, 1)], ['firing distance, m', t => r(t, 'fireDist', 'fireN', 1)], ['off its best range, m', t => r(t, 'fireDistErr', 'fireN', 1)],
  ['firing into heavy cover %', t => r(t, 'fireIntoHeavy', 'fireN')], ['firing from high ground %', t => r(t, 'fireHigh', 'fireN')],
  ['squadmates within 4 m, per man', t => r(t, 'closePairs', 'spacingN', 1, 1)], ['another squad within 8 m %', t => r(t, 'tBlob', 'time')],
  ['orders/min', t => r(t, 'orders', 'time', 60, 1)], ['about-turns/min (new move > 90 deg off within 6 s)', t => r(t, 'reversals', 'time', 60, 2)],
  ['stuck 3 s, per min', t => r(t, 'stuck3s', 'time', 60, 2)], ['on a road in contact %', t => r(t, 'tRoadContact', 'tContact')], ['capturing %', t => r(t, 'tCapturing', 'time')],
  ['men lost/min', t => r(t, 'menLost', 'time', 60, 2)], ['of them: walking %', t => r(t, 'lostMoving', 'menLost')], ['of them: retreating %', t => r(t, 'lostRetreating', 'menLost')], ['of them: building %', t => r(t, 'lostBuilding', 'menLost')],
  ['xp/min', t => r(t, 'xp', 'time', 60)], ['grenades thrown/min', t => (60 * Object.keys(t).filter(a => a.startsWith('ability:') && /Grenade/.test(a) && !/smoke/.test(a)).reduce((a, b) => a + t[b], 0) / t.time).toFixed(2)],
  ['grenade dodges/min', t => r(t, 'dodges', 'time', 60, 2)], ['barrages left/min', t => r(t, 'barrageDodges', 'time', 60, 2)], ['retreats/min', t => r(t, 'retreats', 'time', 60, 2)]];
const ks = [...INF].filter(k => T[k]);
console.log('| | ' + ks.join(' | ') + ' |'); console.log('|---'.repeat(ks.length + 1) + '|');
for (const [n, f] of ROWS) console.log('| ' + n + ' | ' + ks.map(k => f(T[k])).join(' | ') + ' |');
