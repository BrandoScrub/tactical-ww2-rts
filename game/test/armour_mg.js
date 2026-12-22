// When each side gets its armour, and what its machine guns do: AI against AI on the default map.
// node game/test/armour_mg.js [games=8] [minutes=35] [firstSeed=101] [--json]
// Per faction: wins, when each tier building stands, the first medium or heavier vehicle, fuel banked and spent; per
// machine gun built: kills, pins, share of its life set up and firing, life, men it faced. --json prints one line per run.
const path = require('path'), fs = require('fs');
const src = p => path.join(__dirname, '..', 'src', p);
global.U = require(src('util.js')); global.DATA = require(src('data.js')); global.MAP = require(src('map.js'));
global.FOG = require(src('fog.js')); global.COMBAT = require(src('combat.js')); global.SIM = require(src('sim.js')); global.AI = require(src('ai.js'));
const layout = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'art', 'crew_layout.json')));
const args = process.argv.slice(2).filter(a => !a.startsWith('--')), json = process.argv.includes('--json');
const games = +(args[0] || 8), mins = +(args[1] || 35), seed0 = +(args[2] || 101);
const out = [];
for (let g = 0; g < games; g++) {
  const G = SIM.create({ seed: seed0 + g * 17, playerSide: g % 2 ? 'de' : 'us', crewLayout: layout });
  const R = { seed: seed0 + g * 17 }, ids = new Set(), guns = {};
  for (const P of G.players) R[P.side] = { stands: {}, firstMedium: null, mediums: 0, built: {}, kills: 0, fuEarned: 0, vp20: 0, mg: { n: 0, kills: 0, pins: 0, life: 0, set: 0, fire: 0, conv: 0 } };
  const T = o => R[G.players[o].side];
  G.stats = {
    pin(G, sq) { const s = G.byId.get(sq.suppBy); if (s && s.owner >= 0 && s.def && s.def.crewWeapon === 'tripod_mg' && !s.def.emplaced) T(s.owner).mg.pins++; },
    kill(G, s, sq) { if (!sq || sq.owner < 0 || !s || s.owner < 0 || s.owner === sq.owner) return; T(s.owner).kills++; if (s.def && s.def.crewWeapon === 'tripod_mg' && !s.def.emplaced) T(s.owner).mg.kills++; },
  };
  while (G.t < mins * 60 && !G.over) {
    AI.step(G, 0); AI.step(G, 1); SIM.step(G, SIM.DT);
    for (const P of G.players) T(P.slot).fuEarned += P.income.fu * SIM.DT / 60;
    for (const e of G.ents) {
      if (e.dead || e.owner < 0) continue;
      const t = T(e.owner);
      if (e.type === 'building') { if (e.built >= 1 && t.stands[e.defId] == null) t.stands[e.defId] = G.t / 60; continue; }
      const mg = e.def.crewWeapon === 'tripod_mg' && !e.def.emplaced;
      if (!ids.has(e.id)) {
        ids.add(e.id); t.built[e.defId] = (t.built[e.defId] || 0) + 1;
        if (e.type === 'vehicle' && (e.def.cls === 'medium' || e.def.cls === 'heavy')) { t.mediums++; if (t.firstMedium == null) t.firstMedium = G.t / 60; }
        if (mg) t.mg.n++;
      }
      if (mg && e.crew) { t.mg.life += SIM.DT; if (e.crew.state === 'deployed') t.mg.set += SIM.DT; if (G.t - (e.lastFire == null ? -99 : e.lastFire) < 1) t.mg.fire += SIM.DT; }
    }
  }
  for (const e of G.ents) if (e.upgrades && e.upgrades.has('m2hb')) T(e.owner).mg.conv++;
  const w = G.over ? G.over.winner : G.players[0].vp === G.players[1].vp ? -1 : G.players[0].vp > G.players[1].vp ? 0 : 1;
  R.win = w < 0 ? 'draw' : G.players[w].side; R.over = !!G.over; R.t = G.t / 60; out.push(R);
}
if (json) { console.log(JSON.stringify(out)); process.exit(0); }
report(out);
function report(L) {
  const med = a => { a = a.slice().sort((x, y) => x - y); const n = a.length; return n ? n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2 : NaN; };
  const T = x => x > 900 ? 'never' : x.toFixed(1);
  console.log(`${L.length} matches: US ${L.filter(r => r.win === 'us').length}, DE ${L.filter(r => r.win === 'de').length}; finished ${L.filter(r => r.over).length}`);
  for (const s of ['us', 'de']) {
    const X = L.map(r => r[s]), sum = f => X.reduce((a, x) => a + f(x), 0), m = k => sum(x => x.mg[k]);
    const st = [...new Set(X.flatMap(x => Object.keys(x.stands)))].filter(b => !/_hq$/.test(b));
    console.log(`${s.toUpperCase()}: first medium+ median ${T(med(X.map(x => x.firstMedium == null ? 999 : x.firstMedium)))} min, by 25 min in ${X.filter(x => x.firstMedium != null && x.firstMedium <= 25).length}/${L.length}; medium+ a match ${(sum(x => x.mediums) / L.length).toFixed(2)}; fuel a min ${(sum(x => x.fuEarned) / L.reduce((a, r) => a + r.t, 0)).toFixed(1)}`);
    console.log('  stands (median min, matches): ' + st.map(b => { const v = X.filter(x => x.stands[b] != null).map(x => x.stands[b]); return `${b.slice(3)} ${med(v).toFixed(1)} (${v.length})`; }).join(', '));
    console.log(`  MG: ${(m('n') / L.length).toFixed(2)} a match, each: kills ${(m('kills') / m('n')).toFixed(2)}, pins ${(m('pins') / m('n')).toFixed(2)}, life ${(m('life') / m('n') / 60).toFixed(1)} min, set up ${(100 * m('set') / m('life')).toFixed(0)}%, firing ${(100 * m('fire') / m('life')).toFixed(0)}%, kills a firing min ${(m('kills') / (m('fire') / 60)).toFixed(2)}`);
    const B = {}; X.forEach(x => Object.entries(x.built).forEach(([k, v]) => B[k] = (B[k] || 0) + v));
    console.log('  built a match: ' + Object.entries(B).sort().map(([k, v]) => `${k.slice(3)} ${(v / L.length).toFixed(1)}`).join(', '));
  }
}
module.exports = report;
