// How well the AI takes and keeps territory: AI against AI, both sides measured.
// node game/test/territory.js [games=8] [minutes=16] [seed0=11]
// node game/test/territory.js --check   (ship.py) 4 games of 5 minutes: each side holds CHECK.held points on average at
//   4 minutes and no more than CHECK.neutral stay neutral (main before the fix: 2 and 2.8 held, 13.6 neutral)
// Per side (averaged): points held and points paying (joined to the base) over time, neutral points left, minutes to
// reach 6 and 9 points, cut-off points, how many points were being taken at once in the first 3 minutes, how long a
// lost point stayed lost, and VP / win counts.
const path = require('path'), fs = require('fs');
const src = p => path.join(__dirname, '..', 'src', p);
global.U = require(src('util.js')); global.DATA = require(src('data.js')); global.MAP = require(src('map.js'));
global.FOG = require(src('fog.js')); global.COMBAT = require(src('combat.js')); global.SIM = require(src('sim.js')); global.AI = require(src('ai.js'));
const layout = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'art', 'crew_layout.json')));
const check = process.argv.includes('--check'), args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const CHECK = { held: 3, neutral: 9 };
const games = check ? 4 : +(args[0] || 8), mins = check ? 5 : +(args[1] || 16), seed0 = +(args[2] || 11);
const marks = [1, 2, 3, 4, 6, 8, 10, 12, 16].filter(m => m <= mins);
const T = { us: {}, de: {} }, add = (s, k, v) => T[s][k] = (T[s][k] || 0) + v;
const wins = { us: 0, de: 0, none: 0 };
const t0 = Date.now();
for (let g = 0; g < games; g++) {
  const G = SIM.create({ seed: seed0 + g * 13, playerSide: g % 2 ? 'de' : 'us', crewLayout: layout });
  const side = s => G.players[s].side, pts = G.map.points;
  const reach = [{}, {}], lostAt = new Map(), regain = [[], []], parallel = [0, 0], cut = [0, 0], firstVp = [null, null];
  let mi = 0, samples = 0, prevOwner = pts.map(p => p.owner);
  while (G.t < mins * 60 && !G.over) {
    AI.step(G, 0); AI.step(G, 1); SIM.step(G, SIM.DT);
    pts.forEach((p, i) => {
      const was = prevOwner[i];
      if (was !== p.owner) {
        if (was >= 0) lostAt.set(i + ':' + was, G.t);
        if (p.owner >= 0 && lostAt.has(i + ':' + p.owner)) { regain[p.owner].push(G.t - lostAt.get(i + ':' + p.owner)); lostAt.delete(i + ':' + p.owner); }
        if (p.owner >= 0 && p.type === 'victory' && firstVp[p.owner] == null) firstVp[p.owner] = G.t;
        prevOwner[i] = p.owner;
      }
    });
    for (const s of [0, 1]) {
      const n = pts.filter(p => p.owner === s).length;
      for (const k of [6, 9]) if (n >= k && reach[s][k] == null) reach[s][k] = G.t;
    }
    if (Math.round(G.t / SIM.DT) % Math.round(1 / SIM.DT) === 0) {   // once a second
      samples++;
      for (const s of [0, 1]) {
        cut[s] += pts.filter(p => p.owner === s && !p.paying).length;
        if (G.t <= 180) parallel[s] += pts.filter(p => p.owner !== s && p.capSide === s && p.cap > 0 && p.cap < 1 || p.owner !== s && G.ents.some(e => !e.dead && e.owner === s && e.type === 'squad' && !e.retreating && U.dist2(e.x, e.y, p.x, p.y) < p.radius * p.radius)).length;
      }
    }
    while (mi < marks.length && G.t >= marks[mi] * 60) {
      for (const s of [0, 1]) {
        add(side(s), 'held' + marks[mi], pts.filter(p => p.owner === s).length);
        add(side(s), 'pay' + marks[mi], pts.filter(p => p.owner === s && p.paying).length);
        add(side(s), 'n' + marks[mi], 1);
      }
      add('us', 'neutral' + marks[mi], pts.filter(p => p.owner < 0).length); add('de', 'neutral' + marks[mi], pts.filter(p => p.owner < 0).length);
      mi++;
    }
  }
  const secs = Math.max(1, samples), early = Math.min(180, G.t);
  for (const s of [0, 1]) {
    const S = side(s);
    add(S, 'games', 1);
    for (const k of [6, 9]) add(S, 'reach' + k, reach[s][k] != null ? reach[s][k] / 60 : mins);
    add(S, 'cut', cut[s] / secs);
    add(S, 'parallel', parallel[s] / Math.max(1, early));
    add(S, 'firstVp', firstVp[s] != null ? firstVp[s] / 60 : mins);
    for (const r of regain[s]) { add(S, 'regainSum', r / 60); add(S, 'regainN', 1); }
    for (const [k, t] of lostAt) if (+k.split(':')[1] === s) { add(S, 'regainSum', (G.t - t) / 60); add(S, 'regainN', 1); add(S, 'neverBack', 1); }
    add(S, 'vp', G.players[s].vp);
  }
  const vp = G.players.map(p => p.vp);
  if (G.over) wins[side(G.over.winner)]++; else if (vp[0] !== vp[1]) wins[side(vp[0] > vp[1] ? 0 : 1)]++; else wins.none++;
}
for (const S of ['us', 'de']) {
  const t = T[S], n = t.games, f = (k, d = 1) => t[k] == null ? '-' : (t[k] / n).toFixed(d);
  console.log(`${S}: held ${marks.map(m => `${m}m ${t['n' + m] ? (t['held' + m] / t['n' + m]).toFixed(1) : '-'}`).join(', ')}`);
  console.log(`    paying ${marks.map(m => `${m}m ${t['n' + m] ? (t['pay' + m] / t['n' + m]).toFixed(1) : '-'}`).join(', ')}`);
  console.log(`    6 pts at min ${f('reach6')}, 9 pts at min ${f('reach9')} (${mins} = never), first VP at min ${f('firstVp')}`);
  console.log(`    points being taken at once (first 3 min) ${f('parallel', 2)}, cut-off points held ${f('cut', 2)}`);
  console.log(`    lost points: ${t.regainN || 0} lost, back after ${t.regainN ? (t.regainSum / t.regainN).toFixed(1) : '-'} min avg, ${t.neverBack || 0} never retaken; end VP ${f('vp', 0)}`);
}
const m = T.us;
console.log(`neutral points left: ${marks.map(k => `${k}m ${m['n' + k] ? (m['neutral' + k] / m['n' + k]).toFixed(1) : '-'}`).join(', ')}`);
console.log('won / ahead at end:', JSON.stringify(wins), `wall ${((Date.now() - t0) / 1000).toFixed(0)} s`);
if (check) {
  const bad = [];
  for (const S of ['us', 'de']) { const h = T[S].held4 / T[S].n4; if (!(h >= CHECK.held)) bad.push(`${S} holds ${h.toFixed(1)} points at 4 min (want ${CHECK.held}+)`); }
  const nt = T.us.neutral4 / T.us.n4; if (!(nt <= CHECK.neutral)) bad.push(`${nt.toFixed(1)} points neutral at 4 min (want ${CHECK.neutral} or fewer)`);
  console.log(bad.length ? 'territory problems:\n  ' + bad.join('\n  ') : 'territory ok');
}
