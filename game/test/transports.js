/* Half-track transports and healing hold together (DATA.TRANSPORT, DATA.HEAL).
   node game/test/transports.js   -> "transports ok" as its last line
   1. Both half-tracks carry two squads: a squad boards within reach and leaves the field (no target, still counted
      for population), a third is refused, team weapons are refused; the half-track drives them and unloads them
      behind it, every man accounted for; a move-then-unload order unloads at the spot.
   2. Passengers are reinforced from the half-track; when it is destroyed half the men inside die.
   3. Healing: a bare HQ heals slowly; the US Medical Station (ordered from the HQ) heals within its reach
      and not beyond, and not while under fire; the German HQ heals once its Medical Station upgrade is done; a
      half-track with the Medical Conversion heals near it while it stands still, and the men riding in it.
   4. The AI: in long matches the US builds a Medical Station and the Germans the HQ upgrade, and both ferry squads. */
const path = require('path'), fs = require('fs');
const src = p => path.join(__dirname, '..', 'src', p);
global.U = require(src('util.js')); global.DATA = require(src('data.js')); global.MAP = require(src('map.js'));
global.FOG = require(src('fog.js')); global.COMBAT = require(src('combat.js')); global.SIM = require(src('sim.js')); global.AI = require(src('ai.js'));
const layout = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'art', 'crew_layout.json')));
const D = DATA, bad = [], run = (G, s, f) => { for (let i = 0; i < s / SIM.DT; i++) { SIM.step(G, SIM.DT); if (f && f()) return true; } return false; };
const fresh = side => { const G = SIM.create({ seed: 5, playerSide: side, crewLayout: layout }); G.players.forEach(P => { P.res.mp = 5000; P.res.mu = 2000; P.res.fu = 2000; }); return G; };
const alive = sq => sq.models.filter(m => m.alive).length;
const hurt = (sq, f) => { for (const m of sq.models) if (m.alive) m.hp = m.maxHp * f; };
const hpOf = sq => sq.models.reduce((a, m) => a + (m.alive ? m.hp : 0), 0);

/* 1-2. transports */
for (const side of ['us', 'de']) {
  const G = fresh(side), hq = SIM.hqOf(G, 0), vid = side === 'us' ? 'us_halftrack' : 'de_251', inf = side === 'us' ? 'us_riflemen' : 'de_grenadiers', team = side === 'us' ? 'us_hmg' : 'de_hmg';
  const nav = MAP.navGrids(G.map);
  const at = (x, y, veh) => MAP.nearestOpen(veh ? nav.veh : nav.inf, G.map, x, y);
  const c = at(hq.x + (side === 'us' ? 30 : -30), hq.y + (side === 'us' ? -30 : 30), true);
  const v = SIM.spawnVehicle(G, vid, 0, c.x, c.y);
  if (D.VEHICLES[vid].transport !== 2) bad.push(`${side}: ${vid} carries ${D.VEHICLES[vid].transport} squads, CoH3 has 2`);
  const p1 = at(c.x + 14, c.y + 4), p2 = at(c.x - 14, c.y + 4), p3 = at(c.x + 4, c.y - 14);
  const a = SIM.spawnSquad(G, inf, 0, p1.x, p1.y), b = SIM.spawnSquad(G, inf, 0, p2.x, p2.y), x3 = SIM.spawnSquad(G, inf, 0, p3.x, p3.y), tw = SIM.spawnSquad(G, team, 0, p3.x, p3.y + 2);
  run(G, 1);
  const pop0 = G.players[0].pop;
  SIM.issue(G, [a.id, b.id], { type: 'board', target: v.id });
  run(G, 30, () => (v.cargo || []).length === 2);
  if ((v.cargo || []).length !== 2) { bad.push(`${side}: two squads didn't board in 30 s (${(v.cargo || []).length} in)`); continue; }
  if (G.ents.includes(a) || G.byId.get(a.id)) bad.push(`${side}: a passenger is still on the field`);
  run(G, 1);
  if (G.players[0].pop !== pop0) bad.push(`${side}: population changed when squads boarded (${pop0} -> ${G.players[0].pop})`);
  SIM.issue(G, [x3.id], { type: 'board', target: v.id }); run(G, 15);
  if (v.cargo.length !== 2 || x3.carrier != null) bad.push(`${side}: a third squad got in`);
  SIM.issue(G, [tw.id], { type: 'board', target: v.id }); run(G, 10);
  if (tw.carrier != null) bad.push(`${side}: a team weapon boarded`);
  // drive, then unload at a spot
  const dest = at(G.map.w / 2, G.map.h / 2, true), men = alive(a) + alive(b);
  SIM.issue(G, [v.id], { type: 'unload', x: dest.x, y: dest.y });
  run(G, 90, () => !v.cargo.length);
  if (v.cargo.length) bad.push(`${side}: move-and-unload never unloaded (half-track ${Math.hypot(v.x - dest.x, v.y - dest.y).toFixed(0)} m from the spot)`);
  else {
    if (Math.hypot(v.x - dest.x, v.y - dest.y) > 10) bad.push(`${side}: unloaded ${Math.hypot(v.x - dest.x, v.y - dest.y).toFixed(0)} m from the spot asked`);
    if (!G.ents.includes(a) || !G.byId.get(b.id)) bad.push(`${side}: unloaded squads aren't back on the field`);
    if (alive(a) + alive(b) !== men) bad.push(`${side}: men lost unloading (${men} -> ${alive(a) + alive(b)})`);
    for (const m of a.models.concat(b.models)) if (m.alive && Math.hypot(m.x - v.x, m.y - v.y) > 10) { bad.push(`${side}: a man unloaded ${Math.hypot(m.x - v.x, m.y - v.y).toFixed(0)} m from the half-track`); break; }
  }
  // reinforced on board: a squad short of men boards, the half-track reinforces it
  a.models[0].alive = false; a.models[1].alive = false;
  SIM.issue(G, [a.id], { type: 'board', target: v.id });
  run(G, 40, () => a.carrier != null && alive(a) === a.maxModels);
  if (a.carrier == null) bad.push(`${side}: the short squad didn't board`);
  else if (alive(a) !== a.maxModels) bad.push(`${side}: passengers weren't reinforced from the half-track (${alive(a)}/${a.maxModels})`);
  // destroyed with men inside: half of them die
  SIM.issue(G, [b.id], { type: 'board', target: v.id }); run(G, 30, () => b.carrier != null);
  const inside = alive(a) + alive(b);
  const perSquad = [alive(a), alive(b)];
  SIM.kill(G, v);
  run(G, .5);
  const out = (a.dead ? 0 : alive(a)) + (b.dead ? 0 : alive(b));
  const lost = inside - out, expect = perSquad.reduce((t, n) => t + Math.floor(n * D.TRANSPORT.deathLoss), 0);
  if (lost !== expect) bad.push(`${side}: ${lost} of ${inside} men died with the half-track, want ${expect} (half of each squad)`);
  if (!G.ents.includes(a)) bad.push(`${side}: survivors weren't thrown out of the wreck`);
}

/* 3. healing */
{
  // the bare HQ heals, slowly
  for (const side of ['us', 'de']) {
    const G = fresh(side), hq = SIM.hqOf(G, 0), inf = side === 'us' ? 'us_riflemen' : 'de_grenadiers';
    const p = MAP.nearestOpen(MAP.navGrids(G.map).inf, G.map, hq.x + (side === 'us' ? 14 : -14), hq.y + (side === 'us' ? -12 : 12));
    const sq = SIM.spawnSquad(G, inf, 0, p.x, p.y); hurt(sq, .5); const h0 = hpOf(sq);
    run(G, 10);
    const r0 = (hpOf(sq) - h0) / 10 / alive(sq);
    if (Math.abs(r0 - D.HEAL.hq.rate) > .1) bad.push(`${side}: the bare HQ heals ${r0.toFixed(2)} a man a second, want ${D.HEAL.hq.rate}`);
    if (D.HEAL.hq.rate * 3 > D.HEAL.conversions.medical.rate) bad.push(`${side}: the HQ heals nearly as fast as a medical source`);
    if (side === 'de') {
      // the HQ upgrade
      SIM.issue(G, [hq.id], { type: 'upgrade', id: 'medical' });
      if (!hq.upgrading) { bad.push('de: the HQ Medical Station upgrade did not start'); continue; }
      run(G, D.HEAL.hqUpgrades.medical.time + 1);
      if (!hq.upgrades || !hq.upgrades.has('medical')) { bad.push('de: the HQ Medical Station upgrade did not finish'); continue; }
      hurt(sq, .4); const h1 = hpOf(sq); run(G, 5);
      const rate = (hpOf(sq) - h1) / 5 / alive(sq);
      if (Math.abs(rate - D.HEAL.hqUpgrades.medical.rate) > .3) bad.push(`de: upgraded HQ heals ${rate.toFixed(2)} a man a second, want ${D.HEAL.hqUpgrades.medical.rate}`);
    }
  }
  // the US Medical Station
  {
    const G = fresh('us'), hq = SIM.hqOf(G, 0), nav = MAP.navGrids(G.map).inf;
    let spot = null;
    for (let r = 20; r < 60 && !spot; r += 3) for (let a = 0; a < 24 && !spot; a++) { const x = hq.x + Math.cos(a / 24 * U.TAU) * r, y = hq.y + Math.sin(a / 24 * U.TAU) * r; if (!SIM.canPlace(G, 0, 'us_medical', x, y)) spot = { x, y }; }
    if (!spot) bad.push('us: nowhere to place a Medical Station');
    else {
      SIM.issue(G, [hq.id], { type: 'construct', what: 'us_medical', x: spot.x, y: spot.y });
      const ms = G.ents.find(e => e.defId === 'us_medical');
      if (!ms) bad.push('us: the HQ did not order a Medical Station');
      else {
        if (G.players[0].res.mp !== 5000 - D.BUILDINGS.us_medical.cost.mp) bad.push('us: Medical Station cost not paid');
        const near = MAP.nearestOpen(nav, G.map, spot.x + 12, spot.y + 8), far = MAP.nearestOpen(nav, G.map, spot.x + (spot.x < 100 ? 60 : -60), spot.y + (spot.y < 100 ? 40 : -40));
        const s1 = SIM.spawnSquad(G, 'us_riflemen', 0, near.x, near.y), s2 = SIM.spawnSquad(G, 'us_riflemen', 0, far.x, far.y);
        hurt(s1, .4); hurt(s2, .4);
        let h1 = hpOf(s1); run(G, 5);
        if (hpOf(s1) > h1 + .01) bad.push('us: an unfinished Medical Station heals');
        run(G, D.BUILDINGS.us_medical.time + 1);
        if (ms.built < 1) bad.push('us: the Medical Station did not finish');
        h1 = hpOf(s1); const h2 = hpOf(s2); run(G, 5);
        const rate = (hpOf(s1) - h1) / 5 / alive(s1);
        if (Math.abs(rate - D.BUILDINGS.us_medical.heal.rate) > .3) bad.push(`us: the Medical Station heals ${rate.toFixed(2)} a man a second, want ${D.BUILDINGS.us_medical.heal.rate}`);
        if (Math.hypot(s2.x - ms.x, s2.y - ms.y) > D.BUILDINGS.us_medical.heal.reach && hpOf(s2) > h2 + .01) bad.push('us: the Medical Station heals beyond its reach');
        hurt(s1, .4); s1.lastHit = G.t; h1 = hpOf(s1); run(G, 2);
        if (hpOf(s1) > h1 + .01) bad.push('us: healed while under fire');
        if (SIM.buildReqMissing(G, 0, 'us_medical')) bad.push('us: a second Medical Station is refused: ' + SIM.buildReqMissing(G, 0, 'us_medical'));
      }
    }
  }
  // medical half-tracks
  for (const side of ['us', 'de']) {
    const G = fresh(side), hq = SIM.hqOf(G, 0), vid = side === 'us' ? 'us_halftrack' : 'de_251', inf = side === 'us' ? 'us_riflemen' : 'de_grenadiers';
    const nav = MAP.navGrids(G.map), c = MAP.nearestOpen(nav.veh, G.map, G.map.w / 2, G.map.h / 2);
    const v = SIM.spawnVehicle(G, vid, 0, c.x, c.y), mu0 = G.players[0].res.mu;
    SIM.issue(G, [v.id], { type: 'upgrade', id: 'medical' });
    if (!v.converting) { bad.push(`${side}: the Medical Conversion did not start`); continue; }
    const cost = D.HEAL.conversions.medical.cost[side].mu;
    if (Math.abs(mu0 - G.players[0].res.mu - cost) > .01) bad.push(`${side}: the Medical Conversion cost ${mu0 - G.players[0].res.mu} mu, want ${cost}`);
    const p = MAP.nearestOpen(nav.inf, G.map, c.x + 8, c.y + 3), sq = SIM.spawnSquad(G, inf, 0, p.x, p.y); hurt(sq, .4);
    let h = hpOf(sq); run(G, 5);
    if (hpOf(sq) > h + .01) bad.push(`${side}: heals before the conversion is fitted`);
    run(G, D.HEAL.conversions.medical.time);
    if (v.conversion !== 'medical') { bad.push(`${side}: the Medical Conversion did not finish`); continue; }
    h = hpOf(sq); run(G, 5);
    const rate = (hpOf(sq) - h) / 5 / alive(sq);
    if (Math.abs(rate - D.HEAL.conversions.medical.rate) > .3) bad.push(`${side}: the medical half-track heals ${rate.toFixed(2)} a man a second, want ${D.HEAL.conversions.medical.rate}`);
    hurt(sq, .4); SIM.issue(G, [sq.id], { type: 'board', target: v.id }); run(G, 15, () => sq.carrier != null);
    if (sq.carrier == null) bad.push(`${side}: couldn't board the medical half-track`);
    else { h = hpOf(sq); run(G, 5); if (hpOf(sq) <= h + 1) bad.push(`${side}: men riding in the medical half-track aren't healed`); }
  }
}

/* 4. the AI uses them */
{
  const seeds = [3, 8, 13, 21], mins = +(process.argv[2] || 16);
  const seen = { us_medical: 0, de_hqmed: 0, boarded: [0, 0], medConv: 0 };
  for (const seed of seeds) {
    const G = SIM.create({ seed, mode: 'spectate', crewLayout: layout });
    let boardedNow = [false, false];
    for (let i = 0; i < mins * 60 / SIM.DT; i++) {
      SIM.step(G, SIM.DT); AI.step(G, 0); AI.step(G, 1);
      if (i % 20 === 0) for (const v of G.ents) if (v.type === 'vehicle' && v.owner >= 0 && v.cargo && v.cargo.length) boardedNow[v.owner] = true;
    }
    if (G.ents.some(e => e.defId === 'us_medical' && !e.dead) || G.players.some(P => P.side === 'us' && P.built.has('us_medical'))) seen.us_medical++;
    const dhq = G.ents.find(e => e.defId === 'de_hq' && !e.dead); if (dhq && dhq.upgrades && dhq.upgrades.has('medical')) seen.de_hqmed++;
    if (G.ents.some(e => e.type === 'vehicle' && e.conversion === 'medical')) seen.medConv++;
    boardedNow.forEach((b, s) => { if (b) seen.boarded[G.players[s].side === 'us' ? 0 : 1]++; });
  }
  console.log(`AI over ${seeds.length} matches of ${mins} min: US Medical Station ${seen.us_medical}, German HQ medical ${seen.de_hqmed}, medical half-tracks ${seen.medConv}, matches with squads ridden in a half-track US ${seen.boarded[0]} DE ${seen.boarded[1]}`);
  if (seen.us_medical < seeds.length - 1) bad.push(`AI: the US built a Medical Station in only ${seen.us_medical} of ${seeds.length} matches`);
  if (seen.de_hqmed < seeds.length - 1) bad.push(`AI: the Germans upgraded the HQ in only ${seen.de_hqmed} of ${seeds.length} matches`);
}

if (bad.length) { console.log(bad.join('\n')); process.exit(1); }
console.log('transports ok');
