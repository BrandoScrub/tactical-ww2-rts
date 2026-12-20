// Team weapon behaviour report: every crew weapon (MGs, mortars, AT guns, Flak 30, Nebelwerfer, howitzers) in AI-vs-AI
// games, per unit type: how much of its life it spends set up, walking or idle, in what cover, firing or with nothing in
// reach, caught packed, what kills its crew (and from outside its arc), how often it moves, retreats or is wiped.
// node game/test/teamai.js [games=8] [minutes=18] [firstSeed=11]      (see docs/plan/unit-ai-team-weapons.md)
const path = require('path'), fs = require('fs');
const repo = path.join(__dirname, '..', '..');
const src = p => path.join(repo, 'game', 'src', p);
global.U = require(src('util.js')); global.DATA = require(src('data.js')); global.MAPS = require(src('maps.js')); global.MAP = require(src('map.js'));
global.FOG = require(src('fog.js')); global.COMBAT = require(src('combat.js')); global.SIM = require(src('sim.js')); global.AI = require(src('ai.js'));
const layout = JSON.parse(fs.readFileSync(path.join(repo, 'art', 'crew_layout.json')));
const games = +(process.argv[2] || 8), mins = +(process.argv[3] || 18), seed0 = +(process.argv[4] || 11);
const DT = SIM.DT;
const U_ = {};   // per defId tallies
const T = id => U_[id] || (U_[id] = { n: 0, life: 0, mvPacked: 0, stillPacked: 0, trans: 0, dep: 0, depCov: { heavy: 0, light: 0, garrison: 0, pit: 0, none: 0, negative: 0 },
  depBusy: 0, depOutArc: 0, depIdleNoEnemy: 0, depEnemyInRange: 0, packedEnemyInRange: 0, packedUnderFire: 0, depUnderFire: 0,
  shots: 0, infKills: 0, vehKills: 0, xp: 0, wiped: 0, wipedPacked: 0, retreats: 0, relocs: 0, ptDist: 0, ptDistN: 0, screen: 0,
  lossBy: {}, lossOutArc: 0, lossTot: 0, pins: 0, vehInReach: 0, vehInReachFiring: 0, frontDist: 0, frontDistN: 0, barr: 0, setupsInOpenNearCover: 0, setups: 0 });
const isTW = e => e.type === 'squad' && e.def.crewWeapon;
for (let g = 0; g < games; g++) {
  const G = SIM.create({ seed: seed0 + g * 13, playerSide: g % 2 ? 'de' : 'us', crewLayout: layout });
  const st = new Map();
  G.stats = {
    kill(G, s, sq) {
      if (s && isTW(s)) { const t = T(s.defId); t.infKills++; }
      if (isTW(sq)) {
        const t = T(sq.defId); t.lossTot++;
        const k = !s ? 'unknown' : s.type === 'vehicle' ? 'vehicle' : isTW(s) ? (SIM.weaponOf(s).kind === 'indirect' ? 'artillery' : 'teamweapon') : s.def.cls === 'elite' ? 'elite inf' : 'infantry';
        t.lossBy[k] = (t.lossBy[k] || 0) + 1;
        if (s && sq.crew && sq.crew.state !== 'packed' && SIM.weaponOf(sq).arc && k !== 'artillery') {
          const a = Math.abs(U.angNorm(Math.atan2(s.y - sq.crew.y, s.x - sq.crew.x) - sq.crew.heading));
          if (a > SIM.weaponOf(sq).arc / 2 * Math.PI / 180) t.lossOutArc++;
        }
      }
    },
    pin(G, sq) { /* attribute to any MG with this squad in arc+reach that fired this step */
      for (const e of G.ents) if (!e.dead && isTW(e) && e.owner === 1 - sq.owner && e.cwFireT === G.t && SIM.weaponOf(e).kind === 'mg') { T(e.defId).pins++; break; }
    },
  };
  const vehBefore = new Map();
  while (G.t < mins * 60 && !G.over) {
    AI.step(G, 0); AI.step(G, 1);
    for (const v of G.ents) if (v.type === 'vehicle' && !v.dead) vehBefore.set(v.id, v);
    SIM.step(G, DT);
    const vis = [0, 1].map(s => G.ents.filter(o => !o.dead && o.owner === 1 - s && o.type !== 'building' && FOG.visible(G, s, o)));
    for (const e of G.ents) {
      if (e.owner < 0 || !isTW(e)) continue;
      const t = T(e.defId);
      let s = st.get(e.id);
      if (!s) { s = { last: e.lastFire, cw: e.cwFireT, state: e.crew.state, retreating: false, xp: e.xp }; st.set(e.id, s); t.n++; }
      if (e.dead) { if (!s.done) { s.done = true; if (!e.models.some(m => m.alive)) { t.wiped++; if (s.state === 'packed') t.wipedPacked++; } } continue; }
      const w = SIM.weaponOf(e); if (!w) continue;
      t.life += DT;
      if (e.xp > s.xp) { t.xp += e.xp - s.xp; s.xp = e.xp; }
      if (e.retreating && !s.retreating) t.retreats++;
      s.retreating = e.retreating;
      if (e.cwFireT !== s.cw && e.cwFireT != null) { t.shots++; s.cw = e.cwFireT; }
      if (e.barrage && !s.barr) t.barr++;
      s.barr = !!e.barrage;
      const c = e.crew, at = c.state === 'packed' ? e : c;
      const R = w.rng[2], minR = w.minRange || 0, half = w.arc ? w.arc / 2 * Math.PI / 180 : Math.PI;
      const V = vis[e.owner];
      const inR = V.filter(o => { const d = Math.hypot(o.x - at.x, o.y - at.y); return d <= R && d >= minR && (w.kind === 'at' ? true : o.type === 'squad') && (w.kind === 'indirect' || MAP.los(G.map, at.x, at.y, o.x, o.y)); });
      const shot = G.t - (e.lastHit || -99) < 2;
      if (c.state !== s.state) { if (s.state === 'deployed' && c.state === 'tearing') t.relocs++; if (c.state === 'deployed' && s.state === 'setting') { t.setups++;
          const sc = e.garrison != null ? 'garrison' : COMBAT.squadCover(G, e);
          if ((sc === 'none' || sc === 'negative') && e.def.crewWeapon === 'tripod_mg') { /* was there cover within 10 m? */
            const foe = V[0]; let near = false; for (const cc of MAP.coversNear(G.map, c.x, c.y)) if (cc.alive && cc.cover && cc.cover !== 'negative' && Math.hypot((cc.ax + cc.bx) / 2 - c.x, (cc.ay + cc.by) / 2 - c.y) < 10) near = true;
            if (near) t.setupsInOpenNearCover++; } }
        s.state = c.state; }
      if (c.state === 'packed') {
        if (e.path && e.path.length) t.mvPacked += DT; else t.stillPacked += DT;
        if (inR.length && w.kind !== 'at') t.packedEnemyInRange += DT;
        if (shot) t.packedUnderFire += DT;
      } else if (c.state !== 'deployed') t.trans += DT;
      else {
        t.dep += DT;
        if (shot) t.depUnderFire += DT;
        let sc = e.garrison != null ? (G.map.houses[e.garrison].pit ? 'pit' : 'garrison') : null;
        if (!sc) { let foe = null, fd = 1e9; for (const o of V) { const d = U.dist2(o.x, o.y, c.x, c.y); if (d < fd) { fd = d; foe = o; } }
          const hq = SIM.hqOf(G, 1 - e.owner); const f = foe || hq; sc = f ? MAP.coverAt(G.map, c.x, c.y, f.x, f.y) : 'none'; }
        t.depCov[sc] = (t.depCov[sc] || 0) + DT;
        const inArc = inR.filter(o => Math.abs(U.angNorm(Math.atan2(o.y - c.y, o.x - c.x) - c.heading)) <= half);
        if (inR.length) { t.depEnemyInRange += DT; if (!inArc.length) t.depOutArc += DT; } else t.depIdleNoEnemy += DT;
        if (G.t - (e.cwFireT || -99) < 3) t.depBusy += DT;
        if (w.kind === 'at') { const vr = V.some(o => o.type === 'vehicle' && Math.hypot(o.x - c.x, o.y - c.y) <= R); if (vr) { t.vehInReach += DT; if (G.t - (e.cwFireT || -99) < 6) t.vehInReachFiring += DT; } }
        let pd = 1e9; for (const p of G.map.points) pd = Math.min(pd, Math.hypot(p.x - c.x, p.y - c.y)); t.ptDist += pd; t.ptDistN++;
        // friendly infantry within 15 m (a screen)
        if (G.ents.some(o => !o.dead && o.owner === e.owner && o.type === 'squad' && !o.def.crewWeapon && U.dist2(o.x, o.y, c.x, c.y) < 15 * 15)) t.screen += DT;
        // how far forward: distance to nearest visible enemy
        if (V.length) { let d = 1e9; for (const o of V) d = Math.min(d, Math.hypot(o.x - c.x, o.y - c.y)); t.frontDist += d; t.frontDistN++; }
      }
    }
    for (const [id, v] of vehBefore) if (v.dead && v.deadT === G.t) { /* credit nearest AT gun of the other side that fired in the last 1 s */
      const g2 = G.ents.find(o => !o.dead && isTW(o) && o.owner === 1 - v.owner && SIM.weaponOf(o).kind === 'at' && G.t - (o.cwFireT || -99) < 4 && U.dist2(o.crew.x, o.crew.y, v.x, v.y) < 65 * 65);
      if (g2) T(g2.defId).vehKills++; }
    vehBefore.clear();
  }
}
const pct = (a, b) => b ? (100 * a / b).toFixed(0) + '%' : '-';
const out = {};
for (const [id, t] of Object.entries(U_).sort()) {
  const L = t.life || 1, D = t.dep || 1;
  out[id] = {
    perGame: (t.n / games).toFixed(2), lifeMin: (t.life / Math.max(1, t.n) / 60).toFixed(1),
    deployed: pct(t.dep, L), movingPacked: pct(t.mvPacked, L), idlePacked: pct(t.stillPacked, L), settingUpOrDown: pct(t.trans, L),
    cover: Object.fromEntries(Object.entries(t.depCov).filter(([, v]) => v > 0).map(([k, v]) => [k, pct(v, D)])),
    depNoEnemyInReach: pct(t.depIdleNoEnemy, D), depEnemyOutsideArcOnly: pct(t.depOutArc, D), depFiring: pct(t.depBusy, D),
    packedWithTargetInReach: pct(t.packedEnemyInRange, L), packedUnderFire: pct(t.packedUnderFire, L), depUnderFire: pct(t.depUnderFire, D),
    shotsPerDepMin: (t.shots / (D / 60)).toFixed(1), infKillsPerGame: (t.infKills / games).toFixed(1), vehKillsPerGame: (t.vehKills / games).toFixed(2), pinsPerGame: (t.pins / games).toFixed(1), xpPerMinAlive: (t.xp / (L / 60)).toFixed(0),
    wipedPct: pct(t.wiped, t.n), wipedWhilePacked: t.wiped ? pct(t.wipedPacked, t.wiped) : '-', retreatsPerUnit: (t.retreats / Math.max(1, t.n)).toFixed(2), relocsPerDepMin: (t.relocs / (D / 60)).toFixed(2),
    avgDistToPoint: (t.ptDist / Math.max(1, t.ptDistN)).toFixed(0), infScreenNearby: pct(t.screen, D), avgDistNearestEnemy: (t.frontDist / Math.max(1, t.frontDistN)).toFixed(0),
    crewLostTo: t.lossBy, crewLostFromOutsideArc: t.lossTot ? pct(t.lossOutArc, t.lossTot) : '-',
    vehInReachTime: pct(t.vehInReach, D), firingWhileVehInReach: pct(t.vehInReachFiring, t.vehInReach), barragesPerGame: (t.barr / games).toFixed(1),
    mgSetupsInOpenWithCoverWithin10m: t.setups ? pct(t.setupsInOpenNearCover, t.setups) : '-',
  };
}
console.log(JSON.stringify(out, null, 1));
