// Infantry AI rules that a match seldom shows on cue (docs/plan/infantry-ai.md). node game/test/infantryai.js
//   dodge:   an AI squad with a stick grenade landing among its men runs out of the blast, most of the time; the same squad with no AI
//            AI with dodging off loses more men (over 12 throws)
//   sniper:  an AI sniper hit once (still over half health) keeps shooting instead of retreating; below half it retreats
// Prints 'infantryai ok' when every check holds.
const path = require('path'), fs = require('fs');
const src = p => path.join(__dirname, '..', 'src', p);
global.U = require(src('util.js')); global.DATA = require(src('data.js')); global.MAP = require(src('map.js'));
global.FOG = require(src('fog.js')); global.COMBAT = require(src('combat.js')); global.SIM = require(src('sim.js')); global.AI = require(src('ai.js'));
const layout = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'art', 'crew_layout.json')));
let bad = 0; const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) bad++; };
function openSpot(G) {   // a stretch of open, flat ground away from both bases
  const nav = MAP.navGrids(G.map).inf;
  for (let y = 60; y < 140; y += 3) for (let x = 60; x < 140; x += 3) { let ok = true; for (let dx = -8; dx <= 8 && ok; dx += 2) for (let dy = -8; dy <= 8 && ok; dy += 2) if (!MAP.walkable(nav, G.map, x + dx, y + dy)) ok = false; if (ok) return { x, y }; }
  return { x: 100, y: 100 };
}
function grenadeAt(dodgeChance, seed) {
  AI.DODGE.chance = dodgeChance;
  const G = SIM.create({ seed, crewLayout: layout });
  G.ents = G.ents.filter(e => e.type === 'building'); G.byId = new Map(G.ents.map(e => [e.id, e]));
  const at = openSpot(G), sq = SIM.spawnSquad(G, 'us_riflemen', 0, at.x, at.y), thrower = SIM.spawnSquad(G, 'de_grenadiers', 1, at.x + 30, at.y);
  thrower.models.forEach(m => { m.weapon = null; });   // only the grenade hurts
  for (let i = 0; i < 40; i++) SIM.step(G, SIM.DT);
  const n0 = sq.models.filter(m => m.alive).length, m = sq.models.find(q => q.alive);
  COMBAT.throwGrenade(G, thrower, thrower.models[1], m.x, m.y, DATA.ABILITIES.stickGrenade);
  G.ai = { 0: { t: 1e9 } };   // only the per-step dodge runs, not the once-a-second orders (they walk the squad off anyway)
  for (let i = 0; i < 4 / SIM.DT; i++) { AI.step(G, 0); SIM.step(G, SIM.DT); }
  return { lost: n0 - sq.models.filter(q => q.alive).length, moved: !!sq.dodges };
}
let lostAi = 0, lostNo = 0, moved = 0;
const chance = AI.DODGE.chance;
for (let s = 0; s < 12; s++) { const a = grenadeAt(chance, 300 + s), b = grenadeAt(0, 300 + s); lostAi += a.lost; lostNo += b.lost; if (a.moved) moved++; }
AI.DODGE.chance = chance;
console.log(`grenade among a Riflemen squad, 12 throws: men lost with dodging ${lostAi}, without ${lostNo}; dodged ${moved} times`);
check(moved >= 6 && moved < 12, 'the AI squad runs from most grenades lying among its men (not every one)');
check(lostAi < lostNo, 'dodging loses fewer men than not dodging');
function sniperHit(frac) {
  const G = SIM.create({ seed: 77, crewLayout: layout });
  G.ents = G.ents.filter(e => e.type === 'building'); G.byId = new Map(G.ents.map(e => [e.id, e]));
  const at = openSpot(G), sn = SIM.spawnSquad(G, 'us_sniper', 0, at.x, at.y);
  SIM.spawnSquad(G, 'de_grenadiers', 1, at.x + 44, at.y);
  for (let i = 0; i < 20; i++) SIM.step(G, SIM.DT);
  const m = sn.models[0]; m.hp = m.maxHp * frac; sn.lastHit = G.t;
  for (let i = 0; i < 1.5 / SIM.DT; i++) { AI.step(G, 0); SIM.step(G, SIM.DT); }
  return sn.retreating;
}
check(!sniperHit(.8), 'a sniper hit once (80% health) does not retreat');
check(sniperHit(.3), 'a sniper below half health retreats');
console.log(bad ? bad + ' problems' : 'infantryai ok');
