/* Mines, minesweepers, anti-tank snares and satchel charges.
   node game/test/mines.js   -> "mines ok" as its last line
   1. Engineers / Pioneers lay an anti-tank mine; it is hidden from the enemy; an enemy tank driving over it takes
      damage and engine damage and the mine is gone. Infantry walk over an anti-tank mine without setting it off.
   2. An anti-personnel mine goes off under enemy infantry and hurts them.
   3. A builder with the Hazard Removal Package finds an enemy mine in range and defuses it.
   4. Sticky Bomb and Panzerfaust hit a tank: 120 damage, crew shocked; engine damage on a tank at half health.
   5. A satchel charge wrecks a set-up machine-gun team.
   6. AI against AI: both armies lay mines and throw snares over a few matches. */
const path = require('path'), fs = require('fs');
const src = p => path.join(__dirname, '..', 'src', p);
global.U = require(src('util.js')); global.DATA = require(src('data.js')); global.MAP = require(src('map.js'));
global.FOG = require(src('fog.js')); global.COMBAT = require(src('combat.js')); global.SIM = require(src('sim.js')); global.AI = require(src('ai.js'));
const layout = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'art', 'crew_layout.json')));
const bad = [], run = (G, s, ai) => { for (let i = 0; i < s / SIM.DT; i++) { if (ai) { AI.step(G, 0); AI.step(G, 1); } SIM.step(G, SIM.DT); if (G.over) break; } };
const rich = G => G.players.forEach(P => { P.res.mp = 1e5; P.res.mu = 1e5; P.res.fu = 1e5; });
/* an open strip of ground away from both bases: a row of points every 2 m along y = Y that infantry and vehicles can use */
function strip(G) {
  const nav = MAP.navGrids(G.map);
  for (let y = 60; y < 140; y += 2) {
    let ok = true;
    for (let x = 70; x <= 130; x += 2) if (!MAP.walkable(nav.veh, G.map, x, y) || !MAP.walkable(nav.inf, G.map, x, y) || MAP.houseAt(G.map, x, y, 2)) { ok = false; break; }
    if (ok) return y;
  }
  return 100;
}

for (const side of ['us', 'de']) {
  const foeSide = side === 'us' ? 'de' : 'us', M = DATA.SQUADS[side === 'us' ? 'us_engineers' : 'de_pioneers'].mines;
  const at = M.find(m => DATA.MINES[m].kind === 'at'), ap = M.find(m => DATA.MINES[m].kind === 'ap');
  // 1. anti-tank mine
  {
    const G = SIM.create({ seed: 3, playerSide: side, crewLayout: layout }); rich(G);
    const Y = strip(G), eng = SIM.spawnSquad(G, side === 'us' ? 'us_engineers' : 'de_pioneers', 0, 96, Y);
    SIM.issue(G, [eng.id], { type: 'build', what: at, x: 100, y: Y }); run(G, 16);
    const mn = G.mines.find(m => m.defId === at);
    if (!mn || mn.built < 1) bad.push(`${side}: ${at} not laid after 16 s (${mn && mn.built.toFixed(2)})`);
    else {
      if (mn.seen[1]) bad.push(`${side}: the enemy can see the new mine`);
      SIM.issue(G, [eng.id], { type: 'move', x: 80, y: Y }); run(G, 4);
      const inf = SIM.spawnSquad(G, foeSide === 'us' ? 'us_riflemen' : 'de_grenadiers', 1, 112, Y);
      SIM.issue(G, [inf.id], { type: 'move', x: 90, y: Y }); run(G, 8);
      if (!mn.alive) bad.push(`${side}: ${at} went off under infantry`);
      inf.dead = true; G.ents = G.ents.filter(e => e !== inf); G.byId.delete(inf.id);
      const tank = SIM.spawnVehicle(G, foeSide === 'us' ? 'us_sherman' : 'de_pz4', 1, 118, Y, Math.PI);
      const hp0 = tank.hp;
      SIM.issue(G, [tank.id], { type: 'move', x: 86, y: Y }); run(G, 12);
      if (mn.alive) bad.push(`${side}: ${at} did not go off under a ${tank.def.name}`);
      else {
        if (!(tank.hp <= hp0 - DATA.MINES[at].vehDmg + 1)) bad.push(`${side}: ${tank.def.name} took ${hp0 - tank.hp} from ${at} (want ${DATA.MINES[at].vehDmg})`);
        if (!tank.crit || tank.crit.engine < 1) bad.push(`${side}: no engine damage from ${at}`);
      }
    }
  }
  // 2. anti-personnel mine
  {
    const G = SIM.create({ seed: 4, playerSide: side, crewLayout: layout }); rich(G);
    const Y = strip(G), eng = SIM.spawnSquad(G, side === 'us' ? 'us_engineers' : 'de_pioneers', 0, 96, Y);
    SIM.issue(G, [eng.id], { type: 'build', what: ap, x: 100, y: Y }); run(G, 16);
    SIM.issue(G, [eng.id], { type: 'move', x: 70, y: Y }); run(G, 4);
    const inf = SIM.spawnSquad(G, foeSide === 'us' ? 'us_riflemen' : 'de_grenadiers', 1, 116, Y);
    const hp0 = inf.models.reduce((a, m) => a + Math.max(0, m.hp), 0);
    SIM.issue(G, [inf.id], { type: 'move', x: 88, y: Y }); run(G, 9);
    const mn = G.mines.find(m => m.defId === ap), hp1 = inf.models.reduce((a, m) => a + (m.alive ? Math.max(0, m.hp) : 0), 0);
    if (!mn || mn.alive) bad.push(`${side}: ${ap} did not go off under infantry`);
    else if (hp0 - hp1 < 60) bad.push(`${side}: ${ap} did only ${Math.round(hp0 - hp1)} damage to the squad`);
  }
  // 3. sweeper finds and defuses an enemy mine
  {
    const G = SIM.create({ seed: 5, playerSide: side, crewLayout: layout }); rich(G);
    const Y = strip(G), foeEng = SIM.spawnSquad(G, foeSide === 'us' ? 'us_engineers' : 'de_pioneers', 1, 104, Y);
    const fm = DATA.SQUADS[foeEng.defId].mines[0];
    SIM.issue(G, [foeEng.id], { type: 'build', what: fm, x: 100, y: Y }); run(G, 16);
    SIM.issue(G, [foeEng.id], { type: 'move', x: 130, y: Y }); run(G, 4);
    const mn = G.mines.find(m => m.owner === 1);
    const sw = SIM.spawnSquad(G, side === 'us' ? 'us_engineers' : 'de_pioneers', 0, 66, Y);
    sw.upgrades.add('sweeper'); run(G, 1);
    if (!mn || !mn.alive) bad.push(`${side}: setup: enemy mine missing`);
    else if (!mn.seen[0]) bad.push(`${side}: a sweeper 34 m away did not find the mine`);
    else {
      SIM.issue(G, [sw.id], { type: 'defuse', mine: mn.id }); run(G, 20);
      if (mn.alive) bad.push(`${side}: the sweeper did not defuse the mine in 20 s`);
      if (!mn.defused) bad.push(`${side}: the mine went off instead of being defused`);
    }
    const plain = SIM.spawnSquad(G, side === 'us' ? 'us_engineers' : 'de_pioneers', 0, 66, Y + 4);
    SIM.issue(G, [plain.id], { type: 'defuse', mine: 0 });
    if (plain.order.type === 'defuse') bad.push(`${side}: a squad with no sweeper took a defuse order`);
  }
  // 4. snare
  {
    const G = SIM.create({ seed: 6, playerSide: side, crewLayout: layout }); rich(G);
    const Y = strip(G), sq = SIM.spawnSquad(G, side === 'us' ? 'us_riflemen' : 'de_grenadiers', 0, 90, Y), ab = side === 'us' ? 'stickyBomb' : 'panzerfaust';
    const tank = SIM.spawnVehicle(G, foeSide === 'us' ? 'us_sherman' : 'de_pz4', 1, 112, Y, Math.PI); tank.holdFire = true;
    const hp0 = tank.hp;
    SIM.issue(G, [sq.id], { type: 'ability', id: ab, x: tank.x, y: tank.y, target: tank.id }); run(G, 8);
    if (!((sq.cooldowns[ab] || 0) > G.t)) bad.push(`${side}: ${ab} not used on a tank 22 m away`);
    else if (Math.round(hp0 - tank.hp) < DATA.ABILITIES[ab].dmg) bad.push(`${side}: ${ab} did ${Math.round(hp0 - tank.hp)} damage (want ${DATA.ABILITIES[ab].dmg})`);
    else if (!tank.crit || !(tank.crit.shockT > 0)) bad.push(`${side}: ${ab} did not shock the crew`);
    tank.hp = tank.maxHp * .45; tank.crit = null; sq.cooldowns[ab] = 0;
    SIM.issue(G, [sq.id], { type: 'ability', id: ab, x: tank.x, y: tank.y, target: tank.id }); run(G, 6);
    if (!tank.dead && (!tank.crit || tank.crit.engine < 1)) bad.push(`${side}: ${ab} on a tank at 45% health did no engine damage`);
  }
}
// 5. satchel on a set-up MG
{
  const G = SIM.create({ seed: 7, playerSide: 'us', crewLayout: layout }); rich(G);
  const Y = strip(G), eng = SIM.spawnSquad(G, 'us_engineers', 0, 88, Y), mg = SIM.spawnSquad(G, 'de_hmg', 1, 100, Y);
  SIM.setup(G, mg, Math.PI / 2); mg.holdFire = true; run(G, 5);
  const n0 = mg.models.filter(m => m.alive).length;
  SIM.issue(G, [eng.id], { type: 'ability', id: 'satchel', x: mg.crew.x, y: mg.crew.y }); run(G, 9);
  const n1 = mg.dead ? 0 : mg.models.filter(m => m.alive).length;
  if (!((eng.cooldowns.satchel || 0) > G.t)) bad.push('satchel not thrown');
  else if (n0 - n1 < 2) bad.push(`satchel killed only ${n0 - n1} of a set-up MG team (${n0} men)`);
}
// 6. AI against AI
{
  const tally = { mines: [0, 0], snares: [0, 0], hits: [0, 0], sweepers: [0, 0] };
  for (const seed of [11, 12, 13]) {
    const G = SIM.create({ seed, mode: 'spectate', crewLayout: layout });
    const used = new Set();
    for (let t = 0; t < 16 * 60 && !G.over; t += 1) {
      run(G, 1, true);
      for (const e of G.ents) if (e.type === 'squad') for (const ab of ['stickyBomb', 'panzerfaust']) if ((e.cooldowns[ab] || 0) > G.t && !used.has(e.id + ab + Math.floor(e.cooldowns[ab]))) { used.add(e.id + ab + Math.floor(e.cooldowns[ab])); tally.snares[e.owner]++; }
      for (const e of G.ents) if (!e.dead && SIM.hasSweeper(e) && !used.has('sw' + e.id)) { used.add('sw' + e.id); tally.sweepers[e.owner]++; }
    }
    for (const m of G.mines) tally.mines[m.owner]++;
    G.players.forEach((P, i) => { tally.hits[i] += P.mineHits || 0; });
  }
  console.log('AI vs AI, 3 x 16 min [slot0, slot1]: mines laid', tally.mines.join('/'), '· mine hits taken', tally.hits.join('/'), '· snares thrown', tally.snares.join('/'), '· sweepers fitted', tally.sweepers.join('/'));
  if (tally.mines[0] + tally.mines[1] < 4) bad.push('the AI laid hardly any mines (' + tally.mines.join('/') + ')');
  if (tally.snares[0] + tally.snares[1] < 2) bad.push('the AI threw hardly any snares (' + tally.snares.join('/') + ')');
}
for (const b of bad) console.log('PROBLEM', b);
console.log(bad.length ? bad.length + ' problems' : 'mines ok');
process.exit(bad.length ? 1 : 0);
