// AI difficulty (DATA.AI_LEVELS): each level against Hard, on the default map, each faction and each side in turn.
// node game/test/difficulty.js [games=8] [minutes=20] [firstSeed=101] [level ...]   wins per level
// node game/test/difficulty.js --check     quick: the levels are wired in (income, Hard = no level set, player untouched)
//                                          and an Easy AI ends up behind a Hard one; prints "difficulty ok"
const path = require('path'), fs = require('fs');
const src = p => path.join(__dirname, '..', 'src', p);
global.U = require(src('util.js')); global.DATA = require(src('data.js')); global.MAP = require(src('map.js'));
global.FOG = require(src('fog.js')); global.COMBAT = require(src('combat.js')); global.SIM = require(src('sim.js')); global.AI = require(src('ai.js'));
const layout = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'art', 'crew_layout.json')));
const args = process.argv.slice(2).filter(a => !a.startsWith('--')), nums = args.filter(a => !isNaN(a)), names = args.filter(a => isNaN(a));
const LV = DATA.AI_LEVELS;

/* one match of `lv` against Hard; g picks the faction (g % 2) and the map side (g / 2 % 2) of the level under test */
function match(lv, g, seed, mins) {
  const slot = (g >> 1) % 2, side = g % 2 ? 'de' : 'us', other = side === 'us' ? 'de' : 'us';
  const G = SIM.create({ seed, playerSide: slot === 0 ? side : other, crewLayout: layout, difficulty: slot === 0 ? [lv, 'hard'] : ['hard', lv] });
  const lost = [0, 0]; G.stats = { pin() {}, kill(G, s, sq) { if (sq && sq.owner >= 0) lost[sq.owner]++; } };
  while (G.t < mins * 60 && !G.over) { AI.step(G, 0); AI.step(G, 1); SIM.step(G, SIM.DT); }
  const vp = G.players.map(p => p.vp), w = G.over ? G.over.winner : vp[0] === vp[1] ? -1 : vp[0] > vp[1] ? 0 : 1;
  return { side, t: G.t, over: !!G.over, won: w === slot, vp: vp[slot], foeVp: vp[1 - slot], lost: lost[slot], killed: lost[1 - slot] };
}

if (process.argv.includes('--check')) {
  const bad = [], ok = (c, m) => { if (!c) bad.push(m); };
  const make = o => SIM.create({ seed: 7, playerSide: 'us', crewLayout: layout, ...o });
  for (const k in LV) {
    const G = make({ difficulty: k }); SIM.step(G, SIM.DT);
    ok(G.players[0].level === null, `${k}: the player has an AI level`);
    ok(G.players[1].level === LV[k], `${k}: the AI did not get its level`);
    const base = G.players[0].income;
    for (const r of ['mp', 'mu', 'fu']) ok(Math.abs(G.players[1].income[r] - base[r] * LV[k].inc[r]) < 3, `${k}: AI ${r} income ${G.players[1].income[r]} against the player's ${base[r]}`);
  }
  ok(make({}).players[1].level === LV.hard && make({ difficulty: 'nonsense' }).players[1].level === LV.hard, 'no level given is not Hard');
  const r = [0, 1, 2, 3].map(g => match('easy', g, 101 + g * 17, 14)), ahead = r.filter(x => x.won).length;
  ok(ahead <= 1, `Easy was ahead of Hard in ${ahead} of 4 matches`);
  console.log(bad.length ? bad.join('\n') : `Easy ahead of Hard in ${ahead} of 4\ndifficulty ok`);
  process.exit(bad.length ? 1 : 0);
}

const games = +(nums[0] || 8), mins = +(nums[1] || 20), seed0 = +(nums[2] || 101);
for (const lv of names.length ? names : Object.keys(LV)) {
  const r = []; for (let g = 0; g < games; g++) r.push(match(lv, g, seed0 + g * 17, mins));
  const avg = f => (r.reduce((a, x) => a + f(x), 0) / r.length), of = s => r.filter(x => x.side === s);
  console.log(`${lv} against hard: won ${r.filter(x => x.won).length}/${r.length} (US ${of('us').filter(x => x.won).length}/${of('us').length}, DE ${of('de').filter(x => x.won).length}/${of('de').length}), ` +
    `finished ${r.filter(x => x.over).length}, VP left ${avg(x => x.vp).toFixed(0)} to ${avg(x => x.foeVp).toFixed(0)}, men lost ${avg(x => x.lost).toFixed(0)}, killed ${avg(x => x.killed).toFixed(0)}, length ${avg(x => x.t / 60).toFixed(1)} min`);
}
