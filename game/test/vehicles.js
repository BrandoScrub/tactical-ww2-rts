/* Vehicle movement under fire.
   node game/test/vehicles.js   -> "vehicles ok" as its last line
   1. An AI medium or heavy tank (turret) stopped tail-on to an enemy tank swings its front plate round to it while the turret keeps
      firing (before: it fired, so it never turned, and sat with its rear to the threat).
   2. The player's tanks don't turn on their own (CoH3: angling is the player's job), but a facing order is carried out
      even while the turret is firing. */
const path = require('path'), fs = require('fs');
const src = p => path.join(__dirname, '..', 'src', p);
global.U = require(src('util.js')); global.DATA = require(src('data.js')); global.MAP = require(src('map.js'));
global.FOG = require(src('fog.js')); global.COMBAT = require(src('combat.js')); global.SIM = require(src('sim.js')); global.AI = require(src('ai.js'));
const layout = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'art', 'crew_layout.json')));
const bad = [];
const front = (v, x, y) => Math.abs(U.angNorm(Math.atan2(y - v.y, x - v.x) - v.heading));

/* an open stretch mid-map: our tank tail-on to an enemy tank 30 m off along the line between the HQs */
function setting(seed, tankId, foeId, tankSlot) {
  const side = tankSlot === 1 ? (tankId.startsWith('us') ? 'de' : 'us') : tankId.slice(0, 2);
  for (let f = .4; f < .6; f += .02) for (const s of [0, 8, -8, 16, -16]) {
    const G = SIM.create({ seed, playerSide: side, crewLayout: layout });
    G.players.forEach(P => { P.res.mp = 0; P.res.mu = 0; P.res.fu = 0; });
    const A = SIM.hqOf(G, 0), B = SIM.hqOf(G, 1), L = Math.hypot(B.x - A.x, B.y - A.y), ux = (B.x - A.x) / L, uy = (B.y - A.y) / L, nav = MAP.navGrids(G.map);
    const tx = A.x + ux * L * f - uy * s, ty = A.y + uy * L * f + ux * s, gx = tx + ux * 30 * (tankSlot ? -1 : 1), gy = ty + uy * 30 * (tankSlot ? -1 : 1);
    if (!MAP.walkable(nav.veh, G.map, tx, ty) || !MAP.walkable(nav.veh, G.map, gx, gy)) continue;
    const toFoe = Math.atan2(gy - ty, gx - tx);
    const tank = SIM.spawnVehicle(G, tankId, tankSlot, tx, ty, toFoe + Math.PI);   // tail to the enemy
    const foe = SIM.spawnVehicle(G, foeId, 1 - tankSlot, gx, gy, toFoe + Math.PI);
    SIM.step(G, .3);
    if (FOG.visible(G, tankSlot, foe) && FOG.visible(G, 1 - tankSlot, tank)) return { G, tank, foe };   // they see each other
  }
  return null;
}
// the AI's angling on its own (the rest of the AI would also move the tank about): called as AI.step calls it
function run(G, secs, angle) {
  for (let i = 0; i < secs / SIM.DT; i++) {
    if (angle) AI.angleArmour(G, angle, G.ents.filter(e => !e.dead && e.owner === 1 - angle.owner && e.type !== 'building' && FOG.visible(G, angle.owner, e)));
    SIM.step(G, SIM.DT);
  }
}

for (const [tankId, foeId] of [['us_sherman', 'de_pz4'], ['de_pz4', 'us_sherman'], ['us_m10', 'de_pz4'], ['de_tiger', 'us_pershing']]) {
  const S = setting(5, tankId, foeId, 1); if (!S) { bad.push(`${tankId}: no open ground for the test`); continue; }
  const { G, tank, foe } = S;
  let fired = false;
  for (let k = 0; k < 16 && !tank.dead; k++) { run(G, .5, tank); if (G.t - tank.lastFire < 1) fired = true; }
  if (tank.dead || tank.owner < 0) { bad.push(`${tankId}: lost before it could turn (test setting too hard)`); continue; }
  const off = front(tank, foe.x, foe.y);
  if (!fired) bad.push(`${tankId}: its turret never fired while it turned`);
  if (off > .96) bad.push(`${tankId} (AI) still shows its ${off > 2.18 ? 'rear' : 'side'} to the enemy tank after 8 s (${(off * 180 / Math.PI) | 0} degrees off)`);
}

{ // the player's tank: no turning of its own; a facing order is carried out while the turret fires
  const S = setting(7, 'us_sherman', 'de_pz4', 0);
  if (!S) bad.push('player tank: no open ground for the test');
  else {
    const { G, tank, foe } = S, h0 = tank.heading;
    run(G, 3);
    if (Math.abs(U.angNorm(tank.heading - h0)) > .05) bad.push('the player\'s tank turned on its own');
    const toFoe = Math.atan2(foe.y - tank.y, foe.x - tank.x);
    tank.faceTo = toFoe;   // what a right-drag on the spot leaves once the tank arrives
    let fired = false;
    for (let k = 0; k < 12; k++) { run(G, .5); if (G.t - tank.lastFire < .6) fired = true; }
    if (!fired) bad.push('player tank: the turret was not firing during the test');
    if (front(tank, foe.x, foe.y) > .3) bad.push('the player\'s tank did not finish turning to the way it was told while its turret fired');
  }
}

bad.forEach(b => console.log('PROBLEM', b));
console.log(bad.length ? bad.length + ' problems' : 'vehicles ok');
