// Infantry AI rules that a match seldom shows on cue (docs/plan/infantry-ai.md). node game/test/infantryai.js
//   dodge:   an AI squad with a stick grenade landing among its men runs out of the blast, most of the time; the same squad with no AI
//            AI with dodging off loses more men (over 12 throws)
//   lanes:   a path across a set-up enemy MG's lane, found with the AI's danger layer, spends under half the metres in
//            the lane that the shortest path does (12 guns, random spots and facings)
//   barrage: a Riflemen squad shelled by a mortar barrage leaves after the first shell (AI.leaveBarrage) and loses fewer
//            men than one that stays (12 barrages)
//   spacing: a Riflemen squad that stops with an enemy in sight stands looser (SIM.STAND.fight): a grenade thrown into
//            the middle of it kills fewer men than at the old 1.7 m (24 throws)
//   AT hold: with two rifle squads to hold the line and no enemy vehicle about, an AI Bazooka squad heads for cover
//            behind its point, not onto it; with no line squads it takes the point itself
//   scouts:  an AI Scout squad heading for a point leaves it for another once an enemy squad is seen on it (SCOUT);
//            (with the scout rule off it used to walk on into them; the territory goals now steer it off as well)
//   closing: an AI Grenadier squad 33 m from Grenadiers in heavy cover walks into stick-grenade range and throws (GREN.close),
//            and kills more than with closing off (24 walls; most of the gain is the early throw)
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
  const cx = G.map.w / 2 - 40, cy = G.map.h / 2 - 40;   // the open ground round the middle, whatever the map's size
  for (let y = cy; y < cy + 80; y += 3) for (let x = cx; x < cx + 80; x += 3) { let ok = true; for (let dx = -8; dx <= 8 && ok; dx += 2) for (let dy = -8; dy <= 8 && ok; dy += 2) if (!MAP.walkable(nav, G.map, x + dx, y + dy)) ok = false; if (ok) return { x, y }; }
  return { x: G.map.w / 2, y: G.map.h / 2 };
}
function grenadeAt(dodgeChance, seed) {
  DATA.AI_LEVELS.hard.dodge = dodgeChance;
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
const chance = DATA.AI_LEVELS.hard.dodge;
for (let s = 0; s < 12; s++) { const a = grenadeAt(chance, 300 + s), b = grenadeAt(0, 300 + s); lostAi += a.lost; lostNo += b.lost; if (a.moved) moved++; }
DATA.AI_LEVELS.hard.dodge = chance;
console.log(`grenade among a Riflemen squad, 12 throws: men lost with dodging ${lostAi}, without ${lostNo}; dodged ${moved} times`);
check(moved >= 6 && moved < 12, 'the AI squad runs from most grenades lying among its men (not every one)');
check(lostAi < lostNo, 'dodging loses fewer men than not dodging');
let laneShort = 0, laneSafe = 0, lenShort = 0, lenSafe = 0;
for (let seed = 1; seed <= 12; seed++) {
  const G = SIM.create({ seed: 500 + seed, crewLayout: layout });
  G.ents = G.ents.filter(e => e.type === 'building'); G.byId = new Map(G.ents.map(e => [e.id, e]));
  const nav = MAP.navGrids(G.map).inf, q = MAP.nearestOpen(nav, G.map, 60 + G.rng() * 80, 60 + G.rng() * 80);
  const mg = SIM.spawnSquad(G, 'de_hmg', 1, q.x, q.y), face = G.rng() * Math.PI * 2; SIM.setup(G, mg, face);
  for (let i = 0; i < 80; i++) SIM.step(G, SIM.DT);
  SIM.spawnSquad(G, 'us_scouts', 0, mg.crew.x + Math.cos(face) * 15, mg.crew.y + Math.sin(face) * 15); FOG.update(G);   // to see the gun
  const cx = mg.crew.x + Math.cos(face) * 25, cy = mg.crew.y + Math.sin(face) * 25, px = -Math.sin(face), py = Math.cos(face);
  const A = MAP.nearestOpen(nav, G.map, cx + px * 28, cy + py * 28), B = MAP.nearestOpen(nav, G.map, cx - px * 28, cy - py * 28);
  AI.threatLayer(G, 0);
  const z = AI.dangerZones(G, { type: 'squad' }, [mg])[0];
  const walk = p => { let x = A.x, y = A.y, L = 0, inl = 0; for (const w of p) { const d = Math.hypot(w.x - x, w.y - y), k = Math.max(1, Math.ceil(d)); for (let i = 1; i <= k; i++) if (AI.inZone(G, z, x + (w.x - x) * i / k, y + (w.y - y) * i / k)) inl += d / k; L += d; x = w.x; y = w.y; } return [L, inl]; };
  const a = walk(MAP.findPath(G.map, A.x, A.y, B.x, B.y, false)), b = walk(MAP.findPath(G.map, A.x, A.y, B.x, B.y, false, G.threat[0]));
  lenShort += a[0]; laneShort += a[1]; lenSafe += b[0]; laneSafe += b[1];
}
console.log(`across an MG lane, 12 guns: metres in the lane ${laneShort.toFixed(0)} shortest way, ${laneSafe.toFixed(0)} the AI's way; path length ${lenShort.toFixed(0)} / ${lenSafe.toFixed(0)}`);
check(laneSafe < laneShort * .5, 'the AI path spends under half as long in the lane');
check(lenSafe < lenShort * 2, 'and is less than twice as long');
function shelled(leave, seed) {
  const G = SIM.create({ seed, crewLayout: layout });
  G.ents = G.ents.filter(e => e.type === 'building'); G.byId = new Map(G.ents.map(e => [e.id, e]));
  const nav = MAP.navGrids(G.map).inf, q = MAP.nearestOpen(nav, G.map, G.map.w * (.3 + G.rng() * .3), G.map.h * (.3 + G.rng() * .4));
  const sq = SIM.spawnSquad(G, 'us_riflemen', 0, q.x, q.y), mo = SIM.spawnSquad(G, 'de_mortar', 1, q.x + 55, q.y); SIM.setup(G, mo, Math.PI);
  for (let i = 0; i < 120; i++) SIM.step(G, SIM.DT);
  const n0 = sq.models.filter(m => m.alive).length;
  SIM.issue(G, [mo.id], { type: 'ability', id: 'barrage', x: sq.x, y: sq.y });
  for (let i = 0; i < 25 / SIM.DT; i++) { if (leave && i % 20 === 0) AI.leaveBarrage(G, G.players[0], sq); SIM.step(G, SIM.DT); }
  return n0 - sq.models.filter(m => m.alive).length;
}
let shLeave = 0, shStay = 0;
for (let s = 0; s < 12; s++) { shLeave += shelled(true, 700 + s); shStay += shelled(false, 700 + s); }
console.log(`mortar barrage on a Riflemen squad, 12 times: men lost leaving ${shLeave}, staying ${shStay}`);
check(shLeave < shStay * .5, 'a squad that leaves the barrage loses under half as many men');
function grenadeMiddle(gap, seed) {
  const was = SIM.STAND.fight; SIM.STAND.fight = gap;
  const G = SIM.create({ seed, crewLayout: layout });
  G.ents = G.ents.filter(e => e.type === 'building'); G.byId = new Map(G.ents.map(e => [e.id, e]));
  const nav = MAP.navGrids(G.map).inf, q = MAP.nearestOpen(nav, G.map, G.map.w * (.3 + G.rng() * .4), G.map.h * (.3 + G.rng() * .4));
  const sq = SIM.spawnSquad(G, 'us_riflemen', 0, q.x, q.y), th = SIM.spawnSquad(G, 'de_grenadiers', 1, q.x + 30, q.y);
  for (const m of [...sq.models, ...th.models]) m.weapon = null;
  SIM.issue(G, [sq.id], { type: 'move', x: q.x - 6, y: q.y + 3 });
  for (let i = 0; i < 200; i++) SIM.step(G, SIM.DT);
  const al = sq.models.filter(m => m.alive), cx = al.reduce((a, m) => a + m.x, 0) / al.length, cy = al.reduce((a, m) => a + m.y, 0) / al.length;
  COMBAT.throwGrenade(G, th, th.models[1], cx, cy, DATA.ABILITIES.stickGrenade);
  for (let i = 0; i < 80; i++) SIM.step(G, SIM.DT);
  SIM.STAND.fight = was;
  return al.length - sq.models.filter(m => m.alive).length;
}
let spWide = 0, spTight = 0;
for (let s = 0; s < 24; s++) { spWide += grenadeMiddle(SIM.STAND.fight, 900 + s); spTight += grenadeMiddle(SIM.STAND.spacing, 900 + s); }
console.log(`grenade in the middle of a stopped Riflemen squad, 24 throws: men lost ${spWide} at ${SIM.STAND.fight} m apart, ${spTight} at ${SIM.STAND.spacing} m`);
check(spWide < spTight * .8, 'a squad in a fight stands loose enough that one grenade kills fewer men');
function atHold(line, seed) {
  const G = SIM.create({ seed, crewLayout: layout });
  G.ents = G.ents.filter(e => e.type === 'building'); G.byId = new Map(G.ents.map(e => [e.id, e]));
  const me = G.players[0], hq = SIM.hqOf(G, 0), broke = () => { me.res.mp = me.res.mu = me.res.fu = 0; };
  for (let i = 0; i < line; i++) SIM.spawnSquad(G, 'us_riflemen', 0, hq.x + 6 + i * 4, hq.y + 6);
  const bz = SIM.spawnSquad(G, 'us_bazooka', 0, hq.x + 6, hq.y + 12);
  for (let i = 0; i < 6 / SIM.DT; i++) { broke(); AI.step(G, 0); SIM.step(G, SIM.DT); }
  const to = bz.path && bz.path.length ? bz.path[bz.path.length - 1] : bz;
  return bz.goalP ? Math.hypot(to.x - bz.goalP.x, to.y - bz.goalP.y) : 0;
}
let atBack = 0, atAlone = 0;
for (let s = 0; s < 4; s++) { atBack += atHold(2, 800 + s) / 4; atAlone += atHold(0, 800 + s) / 4; }
console.log(`AI Bazooka squad, no vehicle about: ends ${atBack.toFixed(1)} m from its point with two rifle squads, ${atAlone.toFixed(1)} m alone`);
check(atBack > 8 && atAlone < 6, 'an AT squad holds back behind the line, and takes the point when there is no line');
function scoutGoal(on, seed, foeAt) {
  const keep = { ...AI.SCOUT }; if (!on) Object.assign(AI.SCOUT, { neutral: 0, contested: 0, dist: 0 });
  const G = SIM.create({ seed, crewLayout: layout });
  G.ents = G.ents.filter(e => e.type === 'building'); G.byId = new Map(G.ents.map(e => [e.id, e]));
  const me = G.players[0], hq = SIM.hqOf(G, 0), sc = SIM.spawnSquad(G, 'us_scouts', 0, hq.x + 6, hq.y + 12);
  if (foeAt != null) {   // an unarmed enemy squad on the point, seen by an unarmed squad of ours 20 m off
    const p = G.map.points[foeAt], foe = SIM.spawnSquad(G, 'de_grenadiers', 1, p.x + 3, p.y), eye = SIM.spawnSquad(G, 'us_engineers', 0, p.x - 20, p.y);
    for (const m of [...foe.models, ...eye.models]) m.weapon = null;
  }
  for (let i = 0; i < 20; i++) SIM.step(G, SIM.DT);
  for (let i = 0; i < 4 / SIM.DT; i++) { me.res.mp = me.res.mu = me.res.fu = 0; AI.step(G, 0); SIM.step(G, SIM.DT); }
  Object.assign(AI.SCOUT, keep);
  return sc.goalP ? G.map.points.indexOf(sc.goalP) : -1;
}
let scLeft = 0, scStay = 0;
for (let s = 0; s < 4; s++) { const p0 = scoutGoal(false, 800 + s); if (scoutGoal(true, 800 + s, p0) !== p0) scLeft++; if (scoutGoal(false, 800 + s, p0) === p0) scStay++; }
console.log(`AI Scouts, enemy seen on their point, 4 games: went elsewhere ${scLeft} times; with the rule off kept on ${scStay} times`);
// (since the territory goals, AI.pointGoals, every capturer avoids a point the enemy stands on, so with the scout rule
// off the scouts mostly leave too: the control is printed, not checked)
check(scLeft >= 3, 'scouts leave a contested point to the line');
function grenadeDuel(close, site, seed) {
  const was = AI.GREN.close; AI.GREN.close = close;
  const G = SIM.create({ seed, crewLayout: layout });
  G.ents = G.ents.filter(e => e.type === 'building'); G.byId = new Map(G.ents.map(e => [e.id, e]));
  const c = site, L = Math.hypot(c.bx - c.ax, c.by - c.ay), nx = -(c.by - c.ay) / L, ny = (c.bx - c.ax) / L, cx = (c.ax + c.bx) / 2, cy = (c.ay + c.by) / 2, nav = MAP.navGrids(G.map).inf;
  const tq = MAP.nearestOpen(nav, G.map, cx - nx, cy - ny), tg = SIM.spawnSquad(G, 'de_grenadiers', 1, tq.x, tq.y);
  const aq = MAP.nearestOpen(nav, G.map, U.clamp(cx + nx * 33, 5, G.map.w - 5), U.clamp(cy + ny * 33, 5, G.map.h - 5)), sq = SIM.spawnSquad(G, 'de_grenadiers', 0, aq.x, aq.y);
  SIM.issue(G, [tg.id], { type: 'move', x: tq.x, y: tq.y, face: Math.atan2(aq.y - tq.y, aq.x - tq.x) });
  G.ai = { 1: { t: 1e9 } };   // the target holds its wall
  let thrown = 0;
  for (let i = 0; i < 60 / SIM.DT; i++) {
    const me = G.players[0]; me.res.mp = me.res.fu = 0; me.res.mu = 200;
    const cd = sq.cooldowns.stickGrenade || 0; AI.step(G, 0); SIM.step(G, SIM.DT); if ((sq.cooldowns.stickGrenade || 0) !== cd) thrown++;
  }
  AI.GREN.close = was;
  return { killed: tg.models.filter(m => !m.alive).length, thrown };
}
{
  const G0 = SIM.create({ seed: 1, crewLayout: layout }), walls = G0.map.covers.filter(c => c.cover === 'heavy' && Math.hypot(c.bx - c.ax, c.by - c.ay) > 4).slice(0, 24);
  let kOn = 0, kOff = 0, tOn = 0, tOff = 0;
  walls.forEach((w, i) => { const a = grenadeDuel(AI.GREN.close, w, 300 + i), b = grenadeDuel(0, w, 300 + i); kOn += a.killed; tOn += a.thrown; kOff += b.killed; tOff += b.thrown; });
  console.log(`Grenadiers vs Grenadiers behind ${walls.length} walls, 60 s: closing to throw ${kOn} killed, ${tOn} grenades; holding at 33 m ${kOff} killed, ${tOff} grenades`);
  check(kOn > kOff, 'a squad walks into grenade range of a squad behind a wall, and kills more');
}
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
