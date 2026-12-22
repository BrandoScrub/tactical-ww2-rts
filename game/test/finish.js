// Do AI matches end, and how? AI against AI on the default map, each faction on each side in turn.
// node game/test/finish.js [games=8] [minutes=35] [firstSeed=101] [--json]
// Reports how matches ended and when, wins per faction, base assaults (started, called off, the worst an enemy HQ got),
// and per side at 10, 20 and 30 minutes: population, fighting units, and what sits unspent.
// --check (ship.py): a side far ahead assaults the base and destroys the HQ; a weak one doesn't; a losing assault is
// called off; a base under attack is defended.
const path = require('path'), fs = require('fs');
const src = p => path.join(__dirname, '..', 'src', p);
global.U = require(src('util.js')); global.DATA = require(src('data.js')); global.MAP = require(src('map.js'));
global.FOG = require(src('fog.js')); global.COMBAT = require(src('combat.js')); global.SIM = require(src('sim.js')); global.AI = require(src('ai.js'));
const layout = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'art', 'crew_layout.json')));
const args = process.argv.slice(2).filter(a => !a.startsWith('--')), json = process.argv.includes('--json');

function match(seed, playerSide, mins) {
  const G = SIM.create({ seed, playerSide, crewLayout: layout });
  const r = { seed, sides: G.players.map(p => p.side), marks: {}, assaults: [0, 0], calledOff: [0, 0], hqLow: [1, 1], spentMu: [0, 0] };
  const was = [false, false]; let next = 0, lastMu = G.players.map(p => p.res.mu);
  while (G.t < mins * 60 && !G.over) {
    AI.step(G, 0); AI.step(G, 1); SIM.step(G, SIM.DT);
    for (const P of G.players) { if (P.res.mu < lastMu[P.slot] - 3) r.spentMu[P.slot] += lastMu[P.slot] - P.res.mu; lastMu[P.slot] = P.res.mu; }
    if (G.t < next) continue; next += 1;
    for (const s of [0, 1]) {
      const a = !!(G.ai[s] && G.ai[s].assault); if (a && !was[s]) r.assaults[s]++; if (!a && was[s]) r.calledOff[s]++; was[s] = a;
      const hq = SIM.hqOf(G, s); r.hqLow[s] = Math.min(r.hqLow[s], hq ? hq.hp / hq.maxHp : 0);
    }
    const m = Math.round(G.t / 60); if (m % 10 === 0 && m && !r.marks[m] && Math.abs(G.t - m * 60) < 1.5) r.marks[m] = G.players.map(P => {
      const u = G.ents.filter(e => !e.dead && e.owner === P.slot && e.type !== 'building');
      return { pop: P.pop, squads: u.filter(e => e.type === 'squad').length, veh: u.filter(e => e.type === 'vehicle').length, mp: P.res.mp, mu: P.res.mu, fu: P.res.fu, vp: P.vp };
    });
  }
  r.t = G.t; r.vp = G.players.map(p => p.vp);
  r.end = !G.over ? 'time' : /Head/.test(G.over.reason) ? 'hq' : 'vp';
  r.winner = G.over ? G.over.winner : r.vp[0] === r.vp[1] ? -1 : r.vp[0] > r.vp[1] ? 0 : 1;
  return r;
}
function report(rs, mins) {
  const n = rs.length, c = k => rs.filter(r => r.end === k).length, med = a => a.sort((x, y) => x - y)[a.length >> 1];
  console.log(`${n} matches: HQ destroyed ${c('hq')}, victory points ${c('vp')}, unfinished at ${mins} min ${c('time')}; median length ${(med(rs.map(r => r.t)) / 60).toFixed(1)} min`);
  for (const s of ['us', 'de']) console.log(`  ${s.toUpperCase()} won ${rs.filter(r => r.winner >= 0 && r.sides[r.winner] === s).length} (by HQ ${rs.filter(r => r.end === 'hq' && r.sides[r.winner] === s).length}, unfinished but ahead ${rs.filter(r => r.end === 'time' && r.winner >= 0 && r.sides[r.winner] === s).length})`);
  console.log(`  assaults a match ${(rs.reduce((a, r) => a + r.assaults[0] + r.assaults[1], 0) / n).toFixed(1)}, called off ${(rs.reduce((a, r) => a + r.calledOff[0] + r.calledOff[1], 0) / n).toFixed(1)}`);
  for (const m of [10, 20, 30]) for (const s of ['us', 'de']) {
    const v = rs.filter(r => r.marks[m]).map(r => r.marks[m][r.sides.indexOf(s)]); if (!v.length) continue;
    const av = k => (v.reduce((a, x) => a + x[k], 0) / v.length).toFixed(k === 'veh' || k === 'squads' ? 1 : 0);
    console.log(`  ${m} min ${s.toUpperCase()} (${v.length} still going): pop ${av('pop')}, squads ${av('squads')}, vehicles ${av('veh')}; banked mp ${av('mp')} mu ${av('mu')} fu ${av('fu')}`);
  }
  console.log(`  munitions spent a minute, each side ${(rs.reduce((a, r) => a + (r.spentMu[0] + r.spentMu[1]) / 2 / (r.t / 60), 0) / n).toFixed(1)}`);
}
/* set scenes: the AI is slot 1, slot 0 does nothing; both purses kept empty so nothing new is built */
function check() {
  const bad = [];
  const scene = (side1, mine, foes) => {
    const G = SIM.create({ seed: 5, playerSide: side1 === 'us' ? 'de' : 'us', crewLayout: layout });
    G.t = 700;   // past ASSAULT.from
    const A = SIM.hqOf(G, 0), B = SIM.hqOf(G, 1), at = f => ({ x: B.x + (A.x - B.x) * f, y: B.y + (A.y - B.y) * f });
    const put = (ids, slot, f) => ids.map((id, i) => { const v = !!DATA.VEHICLES[id], c = at(f), q = MAP.nearestOpen(MAP.navGrids(G.map)[v ? 'veh' : 'inf'], G.map, c.x + (i % 3 - 1) * 9, c.y + (i / 3 | 0) * 9, v ? MAP.mainRegion(G.map, true) : undefined); return (v ? SIM.spawnVehicle : SIM.spawnSquad)(G, id, slot, q.x, q.y); });
    const run = (secs, stop) => { for (let i = 0; i < secs / SIM.DT && !G.over; i++) { G.players.forEach(P => { P.res.mp = P.res.mu = P.res.fu = 0; }); AI.step(G, 1); SIM.step(G, SIM.DT); if (stop && stop()) return true; } return false; };
    return { G, A, B, put, run, mine: put(mine, 1, .35), foes: put(foes, 0, .9) };
  };
  const armies = { de: ['de_pz4', 'de_stug', 'de_grenadiers', 'de_grenadiers', 'de_panzergrenadiers'], us: ['us_sherman', 'us_m10', 'us_riflemen', 'us_riflemen', 'us_riflemen'] };
  for (const side of ['de', 'us']) {
    const S = scene(side, armies[side], []); S.run(420);
    if (!S.G.over || S.G.over.winner !== 1 || !/Head/.test(S.G.over.reason)) bad.push(`${side}: far ahead, but the enemy HQ still stands after 7 min (${S.A.hp | 0} health)`);
  }
  { const S = scene('de', ['de_grenadiers'], []); if (S.run(60, () => S.G.ai[1].assault)) bad.push('one squad on its own set off to assault the base'); }
  { // the fight turns: a strong enemy force comes into sight
    const S = scene('de', armies.de, []);
    if (!S.run(30, () => S.G.ai[1].assault)) bad.push('no assault to call off');
    else { S.put(['us_sherman', 'us_pershing', 'us_pershing', 'us_sherman', 'us_m10', 'us_riflemen', 'us_riflemen'], 0, .45); if (!S.run(20, () => !S.G.ai[1].assault)) bad.push('an assault went on against a much stronger enemy'); }
  }
  { // an enemy squad in the base brings units home
    const S = scene('de', ['de_grenadiers', 'de_grenadiers'], []), c = { x: S.B.x + (S.A.x - S.B.x) * .1, y: S.B.y + (S.A.y - S.B.y) * .1 };
    SIM.spawnSquad(S.G, 'us_riflemen', 0, c.x, c.y);
    if (!S.run(40, () => S.mine.some(e => !e.dead && Math.hypot(e.x - c.x, e.y - c.y) < 40))) bad.push('nobody came home to defend the base');
  }
  { // a base building is seen once its walls are (its own walls hid it from a tank beside it)
    const S = scene('de', ['de_pz4'], []), t = S.mine[0], q = MAP.nearestOpen(MAP.navGrids(S.G.map).veh, S.G.map, S.A.x + 18, S.A.y - 18); t.x = q.x; t.y = q.y;
    SIM.step(S.G, SIM.DT); FOG.update(S.G); if (!FOG.visible(S.G, 1, S.A)) bad.push('a tank beside the enemy HQ cannot see it');
  }
  console.log(bad.length ? 'finish problems:\n  ' + bad.join('\n  ') : 'finish ok');
  process.exit(bad.length ? 1 : 0);
}
if (process.argv.includes('--check')) check();
if (args[0] === 'merge') { report(args.slice(1).flatMap(f => JSON.parse(fs.readFileSync(f))), 35); process.exit(0); }
const games = +(args[0] || 8), mins = +(args[1] || 35), seed0 = +(args[2] || 101), rs = [];
for (let g = 0; g < games; g++) rs.push(match(seed0 + g * 17, g % 2 ? 'de' : 'us', mins));
if (json) console.log(JSON.stringify(rs)); else report(rs, mins);
