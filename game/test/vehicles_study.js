/* Vehicle movement study: how every vehicle drives and fights under the AI, measured. Not part of ship.py (minutes).
   node game/test/vehicles_study.js scen [seeds=8] [secs=150] [ids]  -> each vehicle (or the comma-separated ids) with two
        line squads against a line squad, an anti-tank gun and a medium tank, mid-map, both sides AI-run; only it is measured
   node game/test/vehicles_study.js match [seeds=4] [mins=25] [first=1] -> AI against AI, both sides of the map, every vehicle
   Prints one JSON row per vehicle type. Columns: docs/plan/vehicle-ai.md ("How it was measured"). */
const path = require('path'), fs = require('fs'), Module = require('module');
const src = p => path.join(__dirname, '..', 'src', p);
global.U = require(src('util.js')); global.DATA = require(src('data.js')); global.MAP = require(src('map.js')); global.FOG = require(src('fog.js'));
{ // combat.js with a hook on the armour face each hit is checked against (front, side or rear) and the weapon that fired
  let code = fs.readFileSync(src('combat.js'), 'utf8');
  const swaps = [['const armor = facingArmor(t, from.x, from.y), pen', 'const armor = facingArmor(t, from.x, from.y, w), pen'],
    ['const armor = facingArmor(v, p.fx, p.fy), pen', 'const armor = facingArmor(v, p.fx, p.fy, p.w), pen'],
    ['function facingArmor(v, sx, sy) {\n    const rel = Math.abs(U.angNorm(Math.atan2(sy - v.y, sx - v.x) - v.heading));',
     'function facingArmor(v, sx, sy, w) {\n    const rel = Math.abs(U.angNorm(Math.atan2(sy - v.y, sx - v.x) - v.heading));\n    if (w && global.__HIT) global.__HIT(v, rel < 0.96 ? 0 : rel > 2.18 ? 2 : 1, w);']];
  for (const [a, b] of swaps) { if (!code.includes(a)) { console.error('combat.js changed: update the hook in vehicles_study.js'); process.exit(1); } code = code.replace(a, b); }
  const m = new Module(src('combat.js'), module); m.filename = src('combat.js'); m.paths = module.paths; m._compile(code, src('combat.js')); global.COMBAT = m.exports;
}
global.SIM = require(src('sim.js')); global.AI = require(src('ai.js'));
const D = DATA;
const layout = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'art', 'crew_layout.json')));
const mode = process.argv[2] || 'match', seeds = +(process.argv[3] || 4), dur = +(process.argv[4] || (mode === 'match' ? 25 : 120));

const stats = {};   // defId -> aggregate
const S = id => stats[id] || (stats[id] = { n: 0, alive: 0, combat: 0, moving: 0, spRatio: 0, stuck: 0, nudge: 0, rev: 0, spin: 0,
  hitsHeavy: [0, 0, 0], hitsAll: [0, 0, 0], stopFace: [0, 0, 0], close: 0, alone: 0, bump: 0, orders: 0, dist: 0, road: 0,
  fix: 0, fixDied: 0, fixReached: 0, died: 0, abandoned: 0, idleSafe: 0, outArc: 0, lifeSum: 0, hpLostSum: 0, kills: 0, inZone: 0, frontTowardDuringMove: [0, 0, 0], killedBy: {} });
const track = new Map();   // vehicle id -> per-vehicle state
global.__HIT = (v, face, w) => { if (global.__SUBJ != null && v.id !== global.__SUBJ) return; if (!track.has(v.id)) return; const s = S(v.defId); s.hitsAll[face]++; if (w.kind === 'cannon' || w.kind === 'at') s.hitsHeavy[face]++; };

function threats(G, v) {
  const out = [];
  for (const o of G.ents) {
    if (o.dead || o.type === 'building' || o.owner !== 1 - v.owner) continue;
    const d = Math.hypot(o.x - v.x, o.y - v.y); if (d > 70) continue;
    if (o.type === 'squad' && !o.models.some(m => m.alive)) continue;
    const dps = COMBAT.unitDps(o, v, d); if (dps <= 0) continue;
    if (!MAP.los(G.map, o.x, o.y, v.x, v.y)) continue;
    out.push({ o, d, dps });
  }
  return out;
}
const faceOf = (v, x, y) => { const rel = Math.abs(U.angNorm(Math.atan2(y - v.y, x - v.x) - v.heading)); return rel < .96 ? 0 : rel > 2.18 ? 2 : 1; };

function sample(G, dt) {
  for (const v of G.ents) {
    if (v.type !== 'vehicle') continue;
    if (global.__SUBJ != null && v.id !== global.__SUBJ) continue;
    let T = track.get(v.id);
    if (!T) { if (v.dead || v.owner < 0) continue; T = { defId: v.defId, born: G.t, ox: null, oy: null, last: { x: v.x, y: v.y }, fixing: false, done: false, hp0: v.maxHp, owner: v.owner }; track.set(v.id, T); S(v.defId).n++; }
    if (T.done) continue;
    const s = S(T.defId);
    if (v.dead || v.owner < 0) {
      T.done = true; s.died++; if (v.owner < 0 && !v.dead) s.abandoned++; s.lifeSum += G.t - T.born; if (T.fixing) s.fixDied++;
      continue;
    }
    s.alive += dt;
    const th = threats(G, v), inCombat = th.length > 0;
    const maxSp = v.def.speed;
    if (inCombat) s.combat += dt;
    if (v.speed > .5) { s.moving += dt; s.spRatio += dt * v.speed / maxSp; }
    if (v.stuckT > 0) s.stuck += dt;
    if (T.lastStuck > 2.9 && v.stuckT === 0) s.nudge++;
    T.lastStuck = v.stuckT;
    if (v.order.type === 'reverse' || v.autoRev) s.rev += dt;
    if (v.path && v.path.length && v.speed < .8) { const tg = v.path[0], off = Math.abs(U.angNorm(Math.atan2(tg.y - v.y, tg.x - v.x) - v.heading)); if (off > 1.2 && !(v.order.type === 'reverse' || v.autoRev)) s.spin += dt; }
    if (inCombat) {
      const big = th.filter(t => t.o.type === 'vehicle' || (COMBAT.unitDps(t.o, v, t.d) > 4)).sort((a, b) => b.dps - a.dps)[0] || th[0];
      const f = faceOf(v, big.o.x, big.o.y);
      if (v.speed < .3) s.stopFace[f] += dt; else s.frontTowardDuringMove[f] += dt;
      if (!G.ents.some(o => !o.dead && o.owner === v.owner && o.type === 'squad' && U.dist2(o.x, o.y, v.x, v.y) < 30 * 30)) s.alone += dt;
      // casemate: a visible target in range but outside its gun arc
      const w = D.W[v.def.weapons[0]];
      if (w && !w.turret) { const a = (w.arc || 30) / 2 * Math.PI / 180; const t = th[0]; if (t.d < w.rng[2] && Math.abs(U.angNorm(Math.atan2(t.o.y - v.y, t.o.x - v.x) - v.heading)) > a) s.outArc += dt; }
      try { const z = AI.dangerZones(G, v, th.map(t => t.o)); if (z.some(q => AI.inZone(G, q, v.x, v.y))) s.inZone += dt; } catch (e) {}
    } else if (v.order.type === 'idle' && !(v.path && v.path.length) && v.speed < .3 && !v.fixing) {
      if (!G.ents.some(o => !o.dead && o.owner === 1 - v.owner && o.type !== 'building' && U.dist2(o.x, o.y, v.x, v.y) < 60 * 60)) s.idleSafe += dt;
    }
    if (G.ents.some(o => !o.dead && o.owner === 1 - v.owner && o.type === 'squad' && o.models.some(m => m.alive) && U.dist2(o.x, o.y, v.x, v.y) < 12 * 12)) s.close += dt;
    for (const o of G.ents) if (o !== v && o.type === 'vehicle' && !o.dead && Math.hypot(v.x - o.x, v.y - o.y) < (v.def.width + o.def.width) * .6 + 1) { s.bump += dt; break; }
    if (v.order.x != null && (T.ox == null || Math.hypot(v.order.x - T.ox, v.order.y - T.oy) > 3)) { s.orders++; T.ox = v.order.x; T.oy = v.order.y; }
    const step = Math.hypot(v.x - T.last.x, v.y - T.last.y); s.dist += step;
    if (G.map.road[(v.y | 0) * G.map.w + (v.x | 0)]) s.road += step;
    T.last = { x: v.x, y: v.y };
    if (v.fixing && !T.fixing) s.fix++;
    if (v.fixing) { const sp = AI.repairSpot(G, v.owner, v); if (sp && Math.hypot(sp.x - v.x, sp.y - v.y) < 8 && !T.reached) { s.fixReached++; T.reached = true; } }
    else T.reached = false;
    T.fixing = !!v.fixing;
  }
}
function finish(G) {
  for (const [id, T] of track) if (!T.done) { const s = S(T.defId); s.lifeSum += G.t - T.born; T.done = true; }
}

function runMatch(seed, side) {
  track.clear(); global.__SUBJ = null;
  const G = SIM.create({ seed, playerSide: side, crewLayout: layout });
  let acc = 0;
  while (G.t < dur * 60 && !G.over) {
    AI.step(G, 0); AI.step(G, 1); SIM.step(G, SIM.DT); acc += SIM.DT;
    if (acc >= .5) { sample(G, acc); acc = 0; }
  }
  finish(G);
}

// scenario: vehicle X with two line squads vs a line squad, an AT gun and a medium tank, mid-map, both AIs in charge
function runScen(seed, vid) {
  track.clear(); global.__SUBJ = -1;
  const vd = D.VEHICLES[vid], side = vd.side, foe = side === 'us' ? 'de' : 'us';
  const G = SIM.create({ seed, playerSide: side, crewLayout: layout });
  G.players.forEach(P => { P.res.mp = 0; P.res.mu = 0; P.res.fu = 0; });
  const A = SIM.hqOf(G, 0), B = SIM.hqOf(G, 1), L = Math.hypot(B.x - A.x, B.y - A.y), ux = (B.x - A.x) / L, uy = (B.y - A.y) / L;
  const nav = MAP.navGrids(G.map);
  const at = (f, side) => { const q = MAP.nearestOpen(side === 'v' ? nav.veh : nav.inf, G.map, A.x + ux * L * f + (seed % 3 - 1) * 8 * -uy, A.y + uy * L * f + (seed % 3 - 1) * 8 * ux, MAP.mainRegion(G.map, side === 'v')); return q; };
  let p = at(.36, 'v'); const v = SIM.spawnVehicle(G, vid, 0, p.x, p.y, Math.atan2(uy, ux)); global.__SUBJ = v.id;
  for (const k of [0, 1]) { p = at(.33, 'i'); SIM.spawnSquad(G, side === 'us' ? 'us_riflemen' : 'de_grenadiers', 0, p.x + k * 4, p.y + k * 3); }
  p = at(.64, 'i'); SIM.spawnSquad(G, foe === 'us' ? 'us_riflemen' : 'de_grenadiers', 1, p.x, p.y);
  p = at(.66, 'i'); const g = SIM.spawnSquad(G, foe === 'us' ? 'us_at_gun' : 'de_at_gun', 1, p.x + 6, p.y - 4);
  p = at(.68, 'v'); const foeT = SIM.spawnVehicle(G, foe === 'us' ? 'us_sherman' : 'de_pz4', 1, p.x, p.y, Math.atan2(-uy, -ux));
  // only the scenario vehicle is measured
  const t0 = G.t; let acc = 0;
  while (G.t - t0 < dur && !G.over) {
    AI.step(G, 0); AI.step(G, 1); SIM.step(G, SIM.DT); acc += SIM.DT;
    if (acc >= .5) { sample(G, acc); acc = 0; }
  }
  finish(G);
  const st = S(vid); st.foeTank = (st.foeTank || 0) + (foeT.dead || foeT.owner < 0 ? 1 : 0); st.foeGun = (st.foeGun || 0) + (g.dead ? 1 : 0); st.hpEnd = (st.hpEnd || 0) + (v.dead || v.owner < 0 ? 0 : v.hp / v.maxHp);
  return v;
}

const first = +(process.argv[5] || 1);   // match mode: the first seed, to split a long run over several processes
if (mode === 'match') for (let s = first; s < first + seeds; s++) for (const side of ['us', 'de']) runMatch(s * 11, side);
else {
  const only = process.argv[5];
  for (const vid of Object.keys(D.VEHICLES)) { if (only && !only.split(',').includes(vid)) continue; for (let s = 1; s <= seeds; s++) runScen(s * 7, vid); }
}
const pct = (a, b) => b ? Math.round(100 * a / b) : '-';
const rows = Object.entries(stats).sort().map(([id, s]) => {
  const hh = s.hitsHeavy, ht = hh[0] + hh[1] + hh[2], sf = s.stopFace, st = sf[0] + sf[1] + sf[2], mf = s.frontTowardDuringMove, mt = mf[0] + mf[1] + mf[2];
  return { id, n: s.n, life: Math.round(s.lifeSum / Math.max(1, s.n)), died: s.died, aband: s.abandoned, combat: pct(s.combat, s.alive), moving: pct(s.moving, s.alive), spd: pct(s.spRatio, s.moving),
    stuck: pct(s.stuck, s.alive), nudge: s.nudge, rev: pct(s.rev, s.alive), spin: pct(s.spin, s.moving + s.spin), heavyHits: ht, hitF_S_R: hh.map(x => pct(x, ht)).join('/'),
    stopF_S_R: sf.map(x => pct(x, st)).join('/'), moveF_S_R: mf.map(x => pct(x, mt)).join('/'), closeInf: pct(s.close, s.alive), aloneCombat: pct(s.alone, s.combat), inZoneCombat: pct(s.inZone, s.combat),
    bump: pct(s.bump, s.alive), ordPerMin: (s.orders / Math.max(1, s.alive / 60)).toFixed(1), road: pct(s.road, s.dist), idleSafe: pct(s.idleSafe, s.alive), outArc: pct(s.outArc, s.combat), fix: s.fix, fixReach: s.fixReached, fixDied: s.fixDied, foeTank: s.foeTank, foeGun: s.foeGun, hpEnd: s.hpEnd != null ? (s.hpEnd / s.n).toFixed(2) : '-' };
});
console.log(JSON.stringify(rows));
