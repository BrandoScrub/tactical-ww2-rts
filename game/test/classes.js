/* Unit classes and squad-owned weapons hold together.
   node game/test/classes.js   -> "no problems" as its last line */
const D = require('../src/data.js');
const bad = [];
for (const [id, s] of Object.entries(D.SQUADS)) {
  if (!D.CLASSES.infantry[s.cls]) bad.push(`${id}: infantry class '${s.cls}' unknown`);
  const keys = s.weapons.concat((s.upgrades || []).map(u => u.swap && u.swap.weapon));
  for (const k of keys) {
    if (!k) continue;
    const w = D.W[k];
    if (!w) { bad.push(`${id}: weapon ${k} missing`); continue; }
    if (w.squad !== id) bad.push(`${id}: weapon ${k} is not this squad's own copy`);
    if (!D.W[w.base]) bad.push(`${id}: weapon ${k} has no base profile`);
  }
}
for (const [id, v] of Object.entries(D.VEHICLES)) {
  if (!D.CLASSES.vehicle[v.cls]) bad.push(`${id}: vehicle class '${v.cls}' unknown`);
  for (const k of v.weapons) if (!D.W[k]) bad.push(`${id}: weapon ${k} missing`);
}
for (const [k, w] of Object.entries(D.W)) if (!w.type) bad.push(`weapon ${k}: no type`);
for (const [k, w] of Object.entries(D.W)) if (w.type && !D.WEAPON_TYPES[w.type]) bad.push(`weapon ${k}: type '${w.type}' has no rules in WEAPON_TYPES`);
for (const [t, T] of Object.entries(D.WEAPON_TYPES)) if (T.vehicles && !D.VEHICLE_ORDER.includes(T.vehicles)) bad.push(`weapon type ${t}: vehicles '${T.vehicles}' unknown`);
/* the class rules do what docs/plan/unit-classes.md says */
const sq = id => ({ type: 'squad', def: D.SQUADS[id] }), veh = id => ({ type: 'vehicle', def: D.VEHICLES[id] });
const expect = (what, got, want) => { if (got !== want) bad.push(`rule: ${what}: got ${got}, want ${want}`); };
expect('MG team is a team weapon', D.targetClass(sq('us_hmg')), 'team');
expect('bunker MG is an emplacement', D.targetClass(sq('de_bunker_mg')), 'emplacement');
expect('team weapons take half suppression', D.classRules(sq('de_mortar')).suppTaken, .5);
expect('emplacements take no suppression', D.classRules(sq('us_howitzer')).suppTaken, 0);
expect('elite take less suppression', D.classRules(sq('de_stoss')).suppTaken < 1, true);
expect('crews cannot pick up weapons', D.classRules(sq('us_at_gun')).pickUp, false);
expect('riflemen can pick up weapons', D.classRules(sq('us_riflemen')).pickUp, true);
expect('rifle engages a jeep', D.reachesVehicle(D.W.garand, veh('us_jeep')), true);
expect('rifle engages a 251', D.reachesVehicle(D.W.kar98, veh('de_251')), true);
expect('rifle ignores a Sherman', D.reachesVehicle(D.W.garand, veh('us_sherman')), false);
expect('rifle ignores a Chaffee', D.reachesVehicle(D.W.garand, veh('us_chaffee')), false);
expect('.50 cal engages a 222', D.reachesVehicle(D.W.m2hb, veh('de_222')), true);
expect('MG 42 ignores a Panzer IV', D.reachesVehicle(D.W.mg42, veh('de_pz4')), false);
expect('sniper ignores a jeep', D.reachesVehicle(D.W.springfield, veh('us_jeep')), false);
expect('Pak 40 engages a Pershing', D.reachesVehicle(D.W.pak40, veh('us_pershing')), true);
expect('bazooka aims badly at infantry', D.typeVs(D.W.bazooka, sq('de_hmg'), 'acc'), .2);
expect('rifle barely marks an emplacement', D.typeVs(D.W.kar98, sq('us_howitzer'), 'dmg'), .25);
expect('flamer burns an emplacement', D.typeVs(D.W.flamer, sq('de_bunker_mg'), 'dmg'), 1);
expect('rifle against infantry is plain', D.typeVs(D.W.garand, sq('de_grenadiers'), 'dmg'), 1);
expect('medium tanks crush sandbags', D.classRules(veh('us_sherman')).crush.includes('sandbags'), true);
expect('ultra-light vehicles do not crush sandbags', D.classRules(veh('us_jeep')).crush.includes('sandbags'), false);
expect('heavies take fewer criticals', D.classRules(veh('de_tiger')).critK < 1, true);
const count = (list, key) => Object.values(list).reduce((n, u) => (n[u[key]] = (n[u[key]] || 0) + 1, n), {});
console.log('infantry', JSON.stringify(count(D.SQUADS, 'cls')), 'vehicles', JSON.stringify(count(D.VEHICLES, 'cls')));
bad.forEach(b => console.log('PROBLEM', b));
console.log(bad.length ? `${bad.length} problems` : 'no problems');
process.exit(bad.length ? 1 : 0);
