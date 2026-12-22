// The generated sound effects: node game/test/sound.js. Every recipe gives clean audio (no NaN, no clipping, not silent,
// ends at silence), loops join without a click, every weapon has a sound, and a fight leaves what sound.js listens for.
const path = require('path'), fs = require('fs');
const src = p => path.join(__dirname, '..', 'src', p);
global.U = require(src('util.js')); global.DATA = require(src('data.js')); global.MAP = require(src('map.js'));
global.FOG = require(src('fog.js')); global.COMBAT = require(src('combat.js')); global.SIM = require(src('sim.js'));
const S = require(src('synth.js')), bad = []; let secs = 0; const t0 = Date.now();
for (const name in S.LIST) {
  const vs = S.render(name); if (!vs.length) bad.push(name + ': no variants');
  vs.forEach((b, i) => {
    let peak = 0, e = 0, step = 0, nan = false; secs += b.length / S.SR;
    for (let j = 0; j < b.length; j++) { if (!Number.isFinite(b[j])) nan = true; peak = Math.max(peak, Math.abs(b[j])); e += b[j] * b[j]; if (j) step = Math.max(step, Math.abs(b[j] - b[j - 1])); }
    const id = name + '#' + i, rms = Math.sqrt(e / b.length);
    if (nan) bad.push(id + ': NaN'); if (peak > 1) bad.push(id + ': clips at ' + peak.toFixed(2)); if (rms < .01) bad.push(id + ': nearly silent, rms ' + rms.toFixed(4));
    if (S.LOOPS.has(name)) { const seam = Math.abs(b[0] - b[b.length - 1]); if (seam > step * 1.05) bad.push(id + ': loop clicks'); }
    else if (Math.abs(b[b.length - 1]) > .01) bad.push(id + ': cut off at its end');
  });
}
for (const id in DATA.W) { const w = DATA.W[id], base = w.base || id; if (!S.WEAPON[base]) bad.push('no sound chosen for weapon ' + base); if (!S.LIST[S.forWeapon(base, w)]) bad.push('unknown sound for ' + id); }
// the marks the player listens to
const layout = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'art', 'crew_layout.json')));
const G = SIM.create({ seed: 7, crewLayout: layout }), heard = {}, seen = new Set();
const A = SIM.spawnSquad(G, 'us_riflemen', 0, 100, 100), B = SIM.spawnVehicle(G, 'de_pz4', 1, 112, 100); SIM.spawnVehicle(G, 'us_sherman', 0, 96, 104);
for (let i = 0; i < 60 / SIM.DT; i++) { SIM.step(G, SIM.DT); for (const f of G.fx) if (!seen.has(f)) { seen.add(f); const k = f.kind === 'muzzle' ? (f.w && f.src != null ? 'gun' : 'muzzle without its gun') : f.snd || f.kind; heard[k] = (heard[k] || 0) + 1; } }
if (!heard.gun) bad.push('no shot carried its weapon'); if (heard['muzzle without its gun']) bad.push('shots without their weapon');
if (!(heard.pen || heard.bounce || heard.boom)) bad.push('no shell landed');
SIM.kill(G, B.dead ? SIM.spawnVehicle(G, 'de_pz4', 1, 112, 100) : B); if (!G.fx.some(f => f.snd === 'vehicle')) bad.push('a destroyed vehicle is not marked');
console.log(Object.keys(S.LIST).length + ' sounds, ' + secs.toFixed(0) + ' s of audio made in ' + (Date.now() - t0) + ' ms;', JSON.stringify(heard));
console.log(bad.length ? 'PROBLEMS:\n' + bad.join('\n') : 'sound ok');
process.exit(bad.length ? 1 : 0);
