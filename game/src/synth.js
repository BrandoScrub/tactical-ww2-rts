/* The game's sound effects, made from maths when the game loads: no audio files, nothing to download or license.
   Each entry in SYNTH.LIST is a recipe that returns one or more variants (mono Float32Array at SYNTH.SR). Plain
   arithmetic with no browser calls, so game/test/sound.js checks every sound in Node. Playing them is sound.js.
   The recipes follow how the real thing works (a muzzle blast is a snap, a low-passed
   burst of noise and a thump; a machine gun is that at its real cyclic rate), but levels and colours are stand-ins. */
const SYNTH = (() => {
  const SR = 32000, TAU = Math.PI * 2;
  let seed = 1;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const nz = () => rnd() * 2 - 1;
  const buf = s => new Float32Array(Math.max(1, Math.round(s * SR)));

  /* ---------------- building blocks: each adds into `o` starting at `at` seconds ---------------- */
  /* noise through a state-variable filter whose cutoff slides f0 -> f1, with a fast attack and exponential decay */
  function noise(o, at, dur, amp, dec, f0, f1, mode = 'lp', q = .7, att = .0005) {
    const s = Math.round(at * SR), n = Math.min(o.length - s, Math.round(dur * SR)); let lo = 0, bd = 0, g = 0, r = 0, h = 0;
    const damp = 1 / q, kd = Math.exp(-1 / (dec * SR)); let env = 1;
    for (let i = 0; i < n; i++) {
      if (!(i & 15)) { const f = Math.min(SR * .45, f0 * Math.pow(f1 / f0, i / n)); g = Math.tan(Math.PI * f / SR); r = 1 / (1 + g * (g + damp)); }
      const x = nz(); h = (x - (damp + g) * bd - lo) * r;
      const b = g * h + bd; bd = g * h + b; const l = g * b + lo; lo = g * b + l;
      const a = i < att * SR ? i / (att * SR) : 1, end = n - i < 200 ? (n - i) / 200 : 1;
      if (s + i >= 0) o[s + i] += (mode === 'lp' ? l : mode === 'bp' ? b * damp : h) * env * a * end * amp;
      env *= kd;
    }
  }
  /* a sine sliding f0 -> f1 (fast at first), exponential decay */
  function tone(o, at, dur, amp, dec, f0, f1, att = .001, slide = .3) {
    const s = Math.round(at * SR), n = Math.min(o.length - s, Math.round(dur * SR)); let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR, f = f1 + (f0 - f1) * Math.exp(-t / (dur * slide)); ph += f / SR;
      const end = n - i < 200 ? (n - i) / 200 : 1;
      o[s + i] += Math.sin(ph * TAU) * Math.exp(-t / dec) * Math.min(1, t / att) * end * amp;
    }
  }
  /* struck metal: a few inharmonic partials */
  function metal(o, at, dur, amp, dec, f, parts = [1, 1.48, 2.31, 3.17, 4.43]) { parts.forEach((p, i) => { if (f * p < SR * .45) tone(o, at, dur, amp / (1 + i * .7), dec / (1 + i * .5), f * p, f * p, .0008); }); }
  function add(o, x, at, g = 1) { const s = Math.round(at * SR); for (let i = 0; i < x.length && s + i < o.length; i++) o[s + i] += x[i] * g; }
  /* soft clip, remove DC, fade the end, set the peak */
  function done(o, peak = .9, drive = 1) {
    let lx = 0, ly = 0, m = 0; const n = o.length;
    for (let i = 0; i < n; i++) { const x = Math.tanh(o[i] * drive); ly = x - lx + .9985 * ly; lx = x; o[i] = ly; }
    const f = Math.min(n, Math.round(.02 * SR)); for (let i = 0; i < f; i++) o[n - 1 - i] *= i / f;
    for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(o[i]));
    if (m > 0) for (let i = 0; i < n; i++) o[i] *= peak / m;
    return o;
  }
  /* turn a longer take into a seamless loop: the overrun is cross-faded into the start */
  function loop(o, len) { const n = Math.round(len * SR), x = o.length - n, r = o.slice(0, n); for (let i = 0; i < x; i++) { const a = i / x; r[i] = o[i] * Math.sqrt(a) + o[n + i] * Math.sqrt(1 - a); } return r; }
  function level(o, peak) { let m = 0; for (const v of o) m = Math.max(m, Math.abs(v)); for (let i = 0; i < o.length; i++) o[i] *= peak / m; return o; }
  const vary = (n, f) => Array.from({ length: n }, (_, i) => f(i));

  /* ---------------- guns ---------------- */
  /* c: snap (supersonic crack), fc: brightness of the blast, d: its length, th/f: thump level and pitch, */
  function shot(o, at, p, g = 1) {
    noise(o, at, .02, (p.c || .8) * g, .0035, 5200, 3000, 'hp', .8, .0001);
    noise(o, at, p.d * 5, 1.5 * g, p.d, p.fc, p.fc * .22, 'lp', .9);
    noise(o, at + .002, p.d * 3, .7 * g, p.d * .6, p.fc * .45, p.fc * .3, 'bp', 1.2);
    tone(o, at, p.d * 5, (p.th || .8) * g, p.d * 1.3, p.f * 2.6, p.f, .0008, .12);
  }
  /* the report rolling round the valley: soft noise and two or three slaps off hills and walls */
  function tail(o, at, len, amp, fc) {
    noise(o, at + .012, len, amp, len * .24, fc, fc * .35, 'lp', .6, .012);
    for (const [t, g] of [[.09, .6], [.17, .42], [.29, .28]]) if (t < len) noise(o, at + t * (.9 + rnd() * .25), len - t, amp * g, .05, fc * .8, fc * .4, 'lp', .7, .008);
  }
  const single = p => { const o = buf(p.len); shot(o, 0, p); tail(o, 0, p.len, p.tl, p.fc * .35); if (p.extra) p.extra(o); return done(o, p.peak || .9, p.drive || 1.8); };
  function bolt(o, at, g = .16) { for (const [t, f] of [[0, 2100], [.09, 1500], [.27, 1750], [.36, 2500]]) { noise(o, at + t, .03, g, .006, f * 1.6, f, 'bp', 3); metal(o, at + t, .05, g * .25, .012, f); } }
  /* n rounds at the gun's real cyclic rate (rounds a minute), one tail at the end; how long it lasts is n / rate */
  function burst(p, rpm, n) {
    const gap = 60 / rpm, o = buf(gap * n + p.len);
    for (let i = 0; i < n; i++) { const j = rnd(); shot(o, i * gap + rnd() * gap * .05, { ...p, fc: p.fc * (.92 + j * .16), f: p.f * (.96 + j * .08) }, .85 + rnd() * .25); if (p.clack) noise(o, i * gap + gap * .45, .02, p.clack, .004, 3200, 2200, 'bp', 3); }
    tail(o, (n - 1) * gap, p.len, p.tl, p.fc * .35);
    return done(o, p.peak || .85, p.drive || 1.6);
  }
  const bursts = (p, rpm, ns) => Object.assign(() => ns.map(n => burst(p, rpm, n)), { tail: p.len });   // .tail: seconds after the last round

  /* ---------------- blasts ---------------- */
  function blast(s, extra) {   // s: size, about .6 (grenade) to 2 (howitzer shell)
    const len = .9 + s * .9, o = buf(len);
    noise(o, 0, .03, 1, .005, 4500, 2500, 'hp', .7, .0001);
    noise(o, 0, len, 2, .07 + .09 * s, 3600 / Math.sqrt(s), 160, 'lp', .8);
    tone(o, 0, .5 + s * .35, 1.5, .1 + .1 * s, 130 / Math.sqrt(s), 34, .001, .16);
    noise(o, .05, len - .05, .5 * s, .25 * s, 700, 110, 'lp', .7, .03);
    for (let i = 0; i < 14 * s; i++) noise(o, .12 + rnd() * rnd() * (len - .2), .05, .1 + rnd() * .1, .01, 900 + rnd() * 2600, 700, 'bp', 2);   // earth and stones coming down
    if (extra) extra(o, len);
    return done(o, .95, 1.7);
  }

  /* ---------------- engines: loops of a whole number of firing cycles ---------------- */
  function engine(p) {
    const len = p.len || 1.6, over = .25, o = buf(len + over), cyc = Math.round(p.hz * len), f = cyc / len, ph = [], am = [];
    for (let h = 1; h <= p.h; h++) { ph.push(rnd() * TAU); am.push(Math.pow(h, -p.roll) * (.6 + rnd() * .8)); }
    const lf = p.cyl;   // each cylinder a little louder or softer than the next: the lope of a real engine
    const k = Array.from({ length: lf }, () => 1 - rnd() * p.rough);
    for (let i = 0; i < o.length; i++) {
      const t = i / SR, c = f * t, fire = c % 1, cy = k[Math.floor(c) % lf]; let v = 0;
      for (let h = 0; h < p.h; h++) v += Math.sin(TAU * (h + 1) * c + ph[h]) * am[h];
      o[i] = v * cy * (.55 + .6 * Math.exp(-fire * 3.2));
    }
    const n = buf(len + over); noise(n, 0, len + over, p.hiss, 1e4, p.hf, p.hf, 'bp', .8, .0001);
    for (let i = 0; i < o.length; i++) o[i] = Math.tanh((o[i] * .35 + n[i] * (.5 + .7 * Math.exp(-((f * i / SR) % 1) * 4))) * 1.3);
    return level(loop(o, len), .7);
  }
  function tracks() {   // links slapping the wheels and return rollers, a squeal now and then
    const len = 2, over = .25, o = buf(len + over);
    noise(o, 0, len + over, .22, 1e4, 420, 420, 'lp', .7, .0001);
    for (let i = 0; i < 34; i++) { const t = i * (len / 32), g = .5 + rnd() * .5; if (t > len + over - .06) break; noise(o, t, .05, .7 * g, .012, 1900, 900, 'bp', 1.6); metal(o, t, .06, .1 * g, .014, 620 + rnd() * 260); }
    for (const t of [.35, 1.3]) for (let i = 0, ph = 0, n = .28 * SR; i < n; i++) { const e = Math.sin(Math.PI * i / n), f = 1650 + 240 * Math.sin(i / SR * 34) + t * 90; ph += f / SR; o[Math.round(t * SR) + i] += Math.sin(TAU * ph) * e * e * .07; }
    return level(loop(o, len), .7);
  }

  /* ---------------- interface and alerts ---------------- */
  /* a field-telephone / brass colour: a few harmonics, soft attack */
  function note(o, at, f, dur, amp, bright = .5) { for (let h = 1; h <= 6; h++) if (f * h < SR * .45) tone(o, at, dur, amp * Math.pow(bright, h - 1), dur * .38 / (1 + h * .12), f * h, f * h, .006); }
  function drum(o, at, amp, f = 82) { tone(o, at, .5, amp, .13, f * 1.7, f, .002, .1); noise(o, at, .12, amp * .5, .02, 900, 300, 'lp', .8); }
  function snare(o, at, amp) { noise(o, at, .12, amp, .03, 5200, 2600, 'bp', .7); tone(o, at, .08, amp * .5, .02, 260, 180); }
  const make = (len, f, peak = .6) => () => { const o = buf(len); f(o); return [done(o, peak, 1.1)]; };

  const G = {   // muzzle blasts, by what they fire
    rifle: { len: .75, c: 1, fc: 5200, d: .02, th: .8, f: 120, tl: .22 },
    pistol: { len: .4, c: .5, fc: 3600, d: .014, th: .75, f: 165, tl: .12, clack: .16 },
    lmg: { len: .6, c: .9, fc: 4800, d: .017, th: .8, f: 125, tl: .2, clack: .1 },
    fifty: { len: .9, c: .9, fc: 3900, d: .028, th: 1.1, f: 88, tl: .3, clack: .1 },
    auto20: { len: .9, c: .9, fc: 3300, d: .034, th: 1.2, f: 80, tl: .32 },
  };
  function cannon(s, bright) {   // s: about .6 (37 mm) to 1.8 (15 cm)
    return single({ len: .8 + s * .8, c: 1.2, fc: bright, d: .035 + .03 * s, th: 1.5, f: 74 / Math.sqrt(s), tl: .42 + .12 * s, peak: .95, drive: 2.2,
      extra: o => metal(o, .32 + s * .1, .2, .045, .05, 900) });
  }

  /* name -> function returning its variants */
  const LIST = {
    // rifles
    garand: () => vary(3, i => single({ ...G.rifle, fc: 5000 + i * 300, extra: i === 2 ? o => metal(o, .16, .4, .1, .1, 3150, [1, 1.52, 2.1]) : null })),   // the last has the clip's ping
    kar98: () => vary(2, i => single({ ...G.rifle, len: 1, fc: 4500 + i * 300, d: .023, f: 105, tl: .26, extra: o => bolt(o, .45, .1) })),
    carbine: () => vary(2, i => single({ ...G.rifle, len: .55, fc: 4500 + i * 400, d: .015, f: 150, th: .6, tl: .16, peak: .75 })),
    sniper: () => vary(2, () => single({ ...G.rifle, len: 1.5, c: 1.4, fc: 5600, d: .026, f: 95, tl: .4, extra: o => bolt(o, .8, .07) })),
    // automatic weapons at their cyclic rates
    thompson: bursts(G.pistol, 700, [4, 6]), grease: bursts({ ...G.pistol, fc: 2900, f: 145 }, 450, [3, 4]), mp40: bursts({ ...G.pistol, fc: 4000, f: 180 }, 500, [3, 5]),
    stg44: bursts({ ...G.lmg, fc: 4200, f: 140 }, 550, [3, 4]), bar: bursts(G.lmg, 500, [3, 5]),
    mg42: bursts({ ...G.lmg, d: .013, clack: .05, fc: 5200 }, 1200, [12, 18]), mg34: bursts({ ...G.lmg, d: .015 }, 850, [7, 10]), cal30: bursts({ ...G.lmg, d: .02, f: 112 }, 500, [5, 7]), cal50: bursts(G.fifty, 500, [4, 6]),
    auto20: bursts(G.auto20, 280, [2, 3]), quad20: bursts({ ...G.auto20, d: .026 }, 800, [8, 10]),
    // guns, by calibre
    gun37: () => [cannon(.55, 5000)], gun75: () => vary(2, i => cannon(1, 3700 + i * 250)), gun76: () => vary(2, i => cannon(1.1, 4700 + i * 250)), gun88: () => [cannon(1.4, 4100)], gun150: () => [cannon(1.9, 2400)],
    mortar: () => vary(2, i => { const o = buf(.7); noise(o, 0, .3, .9, .035, 1300, 260, 'lp', 2.2); tone(o, 0, .35, 1.5, .07, 250 + i * 20, 88, .001, .14); metal(o, .01, .3, .12, .07, 540, [1, 1.51, 2.3]); tail(o, 0, .7, .16, 700); return done(o, .85, 1.5); }),
    rocket: () => vary(2, () => { const o = buf(1.3); noise(o, 0, .02, 1, .004, 4000, 3000, 'hp'); noise(o, 0, .5, 1.4, .06, 3400, 500, 'lp'); tone(o, 0, .3, .9, .07, 190, 70); noise(o, .03, 1.2, .7, .3, 3200, 700, 'bp', .9, .03); return done(o, .9, 1.6); }),
    nebel: () => { const o = buf(1.9); noise(o, 0, 1.9, 1, .55, 2600, 480, 'bp', 1.1, .04); let ph = 0; for (let i = 0; i < 1.7 * SR; i++) { const t = i / SR, f = 520 + 420 * Math.sin(Math.min(1, t / .7) * Math.PI / 2) - 260 * Math.max(0, t - .7); ph += f / SR; const s = (ph % 1) * 2 - 1; o[i] += s * .4 * Math.min(1, t / .08) * Math.exp(-t / .6); } return [done(o, .85, 1.3)]; },
    flame: () => vary(2, () => { const o = buf(1.1); noise(o, 0, 1.1, 1, .5, 700, 1500, 'lp', .8, .08); noise(o, 0, 1.1, .35, .4, 2600, 1800, 'bp', .8, .1); for (let i = 0; i < o.length; i++) o[i] *= .75 + .25 * Math.sin(i / SR * TAU * 13 + Math.sin(i / SR * 40)); return done(o, .7, 1.2); }),
    throwpin: make(.35, o => { metal(o, 0, .2, .3, .04, 2600); noise(o, .1, .2, .5, .05, 1500, 700, 'bp', 1, .04); }, .4),
    // things landing
    boomS: () => vary(2, () => blast(.6)), boomM: () => vary(3, i => blast(1 + i * .08)), boomL: () => vary(2, i => blast(1.8 + i * .15)),
    vehicle: () => vary(2, () => blast(1.7, (o, len) => { for (let i = 0; i < 9; i++) metal(o, .1 + rnd() * (len - .7), .35, .07 + rnd() * .1, .07, 260 + rnd() * 700); noise(o, .25, len - .25, .5, .5, 900, 240, 'lp', .7, .15); })),
    collapse: () => vary(2, () => { const o = buf(2.6); tone(o, 0, .8, 1, .2, 95, 36); noise(o, 0, 2.5, 1, .6, 1100, 150, 'lp', .7, .05); for (let i = 0; i < 55; i++) { const t = rnd() * rnd() * 2.2; noise(o, t, .08, .2 + rnd() * .45, .016, 500 + rnd() * 2200, 350, 'bp', 1.8); } return done(o, .9, 1.4); }),
    pen: () => vary(2, i => { const o = buf(1); noise(o, 0, .02, 1.2, .004, 4500, 3000, 'hp'); metal(o, 0, .6, .55, .09, 330 + i * 45, [1, 1.53, 2.27, 3.4, 5.1]); noise(o, 0, .7, 1.2, .09, 2400, 260, 'lp'); tone(o, 0, .4, 1, .1, 150, 52); return done(o, .9, 1.8); }),
    bounce: () => vary(3, i => { const o = buf(1.1); noise(o, 0, .02, .8, .004, 5000, 3500, 'hp'); metal(o, 0, .9, .6, .2, 560 + i * 90, [1, 1.47, 2.09, 2.9, 4.2]); let ph = 0; for (let j = 0; j < .7 * SR; j++) { const t = j / SR; ph += (2700 - 1700 * Math.min(1, t / .6)) / SR; o[j] += Math.sin(TAU * ph) * .13 * Math.min(1, t / .02) * Math.exp(-t / .2); } return done(o, .75, 1.2); }),
    ricochet: () => vary(3, i => { const o = buf(.55); noise(o, 0, .04, .7, .006, 3600, 2000, 'bp', 1.5); let ph = 0; for (let j = 0; j < .5 * SR; j++) { const t = j / SR; ph += (3300 - i * 350 - 1900 * t / .5 + 120 * Math.sin(t * 160)) / SR; o[j] += Math.sin(TAU * ph) * .3 * Math.min(1, t / .015) * Math.exp(-t / .13); } return done(o, .4); }),
    dirt: () => vary(3, () => { const o = buf(.18); noise(o, 0, .16, 1, .02, 1700 + rnd() * 900, 400, 'lp', .8); return done(o, .4); }),
    smoke: () => { const o = buf(1.6); tone(o, 0, .2, .6, .04, 300, 120); noise(o, 0, 1.6, .5, .5, 3800, 1500, 'bp', .6, .05); return [done(o, .5)]; },
    incoming: () => { const o = buf(1.3); let ph = 0; for (let i = 0; i < o.length; i++) { const t = i / o.length, f = 1750 - 1050 * t * t; ph += f / SR; o[i] = (Math.sin(TAU * ph) * .5 + Math.sin(TAU * ph * 2.01) * .1) * Math.pow(t, 1.6); } noise(o, 0, 1.3, .16, 9, 1500, 800, 'bp', 1.5, .8); return [done(o, .5)]; },   // peaks as it lands
    // loops
    engLight: () => [engine({ hz: 62, h: 14, roll: .8, cyl: 4, rough: .25, hiss: .5, hf: 1500 })], engTruck: () => [engine({ hz: 50, h: 14, roll: .9, cyl: 6, rough: .25, hiss: .6, hf: 900 })],
    engTankUS: () => [engine({ hz: 44, h: 16, roll: .85, cyl: 9, rough: .4, hiss: .9, hf: 620 })], engTankDE: () => [engine({ hz: 58, h: 16, roll: 1, cyl: 12, rough: .2, hiss: .8, hf: 760 })],
    tracks: () => [tracks()],
    wind: () => { const o = buf(9); noise(o, 0, 9, .5, 1e4, 330, 330, 'lp', .6, .0001); noise(o, 0, 9, .1, 1e4, 1500, 1500, 'bp', .5, .0001); const r = loop(o, 8); for (let i = 0; i < r.length; i++) r[i] *= .65 + .25 * Math.sin(TAU * i / r.length) + .1 * Math.sin(TAU * 3 * i / r.length + 1); return [level(r, .5)]; },
    cicadas: () => { const o = buf(4.4); noise(o, 0, 4.4, 1, 1e4, 5200, 5200, 'bp', 5, .0001); const r = loop(o, 4); for (let i = 0; i < r.length; i++) { const t = i / SR; r[i] *= (.55 + .45 * Math.sin(TAU * 24 * t)) * (.6 + .4 * Math.sin(TAU * t / 2)); } return [level(r, .35)]; },   // Italy in summer
    bird: () => vary(4, i => { const o = buf(1.1); let t = 0; for (let k = 0; k < 3 + i; k++) { const f = 2700 + rnd() * 1500, d = .06 + rnd() * .1, up = nz() * 900; for (let j = 0, ph = 0, n = d * SR; j < n; j++) { ph += (f + up * j / n) / SR; const e = Math.sin(Math.PI * j / n), at = Math.round(t * SR) + j; if (at < o.length) o[at] += Math.sin(TAU * ph) * e * e; } t += d + .03 + rnd() * .1; } return done(o, .35); }),
    rumble: () => vary(3, () => { const o = buf(3); for (let k = 0; k < 2 + rnd() * 3; k++) { const t = rnd() * 1.6; noise(o, t, 3 - t, 1, .28, 170, 55, 'lp', .8, .05); } return done(o, .6); }),   // the front, miles off
    // selecting and ordering: kit, metal and engines instead of voices
    selInf: () => vary(3, () => { const o = buf(.3); noise(o, 0, .1, .6, .025, 1400, 700, 'bp', 1, .01); noise(o, .09, .1, .8, .02, 2600, 1300, 'bp', 1.5, .004); metal(o, .1, .08, .12, .018, 1500 + rnd() * 500); return done(o, .5); }),
    selTeam: () => { const o = buf(.4); metal(o, 0, .3, .5, .05, 420); noise(o, 0, .05, .7, .008, 2200, 1200, 'bp', 2); noise(o, .13, .05, .8, .008, 1700, 900, 'bp', 2); metal(o, .13, .2, .4, .04, 610); return [done(o, .5)]; },
    selVeh: () => { const e = engine({ hz: 48, h: 12, roll: .9, cyl: 6, rough: .3, hiss: .7, hf: 700 }), o = buf(.7); for (let i = 0, p = 0; i < o.length; i++) { const t = i / o.length; p += .9 + .7 * Math.sin(Math.PI * t); o[i] = e[Math.floor(p) % e.length] * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.02)), .7); } return [done(o, .5)]; },
    selBld: make(.3, o => { tone(o, 0, .2, .8, .05, 190, 120); noise(o, 0, .06, .4, .012, 900, 500, 'lp'); }, .4),
    ordMove: () => vary(2, () => { const o = buf(.5); for (const t of [0, .13, .27]) { noise(o, t, .09, .8, .018, 800, 260, 'lp', .9, .003); noise(o, t + .02, .06, .2, .015, 3000, 1800, 'bp', 1); } return done(o, .45); }),
    ordAttack: make(.5, o => { bolt(o, 0, .8); }, .5),
    click: make(.06, o => { noise(o, 0, .03, .8, .004, 2600, 1500, 'bp', 2); tone(o, 0, .04, .4, .01, 700, 420); }, .35),
    place: make(.35, o => { tone(o, 0, .2, 1, .05, 170, 80); noise(o, 0, .15, .8, .03, 1300, 400, 'lp'); }, .5),
    whistle: () => { const o = buf(1.15); for (const [at, d] of [[0, .28], [.36, .72]]) for (let i = 0, ph = 0, n = d * SR; i < n; i++) { const t = i / SR, f = 2350 + 130 * Math.sign(Math.sin(TAU * 27 * t)) * .5 + 40 * Math.sin(t * 9); ph += f / SR; const e = Math.min(1, i / 500, (n - i) / 1200); o[Math.round(at * SR) + i] += (Math.sin(TAU * ph) + .3 * Math.sin(TAU * 2 * ph) + nz() * .12) * e * (.8 + .2 * Math.sin(TAU * 27 * t)); } return [done(o, .5)]; },   // an officer's whistle: retreat
    // alerts
    alAttack: make(.6, o => { note(o, 0, 392, .22, .6, .6); note(o, .15, 392, .22, .6, .6); note(o, .3, 330, .3, .5, .6); }, .5),
    alLost: make(1.1, o => { drum(o, 0, 1); note(o, .02, 220, .7, .5, .6); note(o, .3, 174.6, .8, .5, .6); }, .6),
    alGood: make(.7, o => { note(o, 0, 523, .3, .5, .4); note(o, .13, 784, .5, .5, .4); }, .45),
    alReady: make(.6, o => { snare(o, 0, .5); snare(o, .09, .4); note(o, .1, 587, .4, .4, .4); }, .45),
    alCapture: make(1, o => { note(o, 0, 392, .3, .5, .5); note(o, .14, 523, .3, .5, .5); note(o, .28, 659, .6, .5, .5); }, .5),
    alVet: make(1, o => { for (let i = 0; i < 6; i++) snare(o, i * .05, .2 + i * .04); note(o, .3, 659, .3, .4, .5); note(o, .42, 880, .5, .4, .5); }, .5),
    alError: make(.22, o => { note(o, 0, 156, .1, .7, .7); note(o, .09, 139, .12, .7, .7); }, .4),
    alPinned: make(.5, o => { for (let i = 0; i < 3; i++) note(o, i * .11, 294, .14, .6, .7); }, .45),
    victory: make(3.4, o => { [[0, 392], [.2, 392], [.4, 523], [.8, 659], [1.2, 784]].forEach(([t, f], i) => { note(o, t, f, i === 4 ? 2.1 : .5, .5, .55); note(o, t, f / 2, i === 4 ? 2.1 : .5, .4, .55); }); note(o, 1.2, 523, 2.1, .35, .5); for (let i = 0; i < 8; i++) snare(o, .8 + i * .05, .1 + i * .03); drum(o, 1.2, 1); }, .7),
    defeat: make(3.4, o => { [[0, 294], [.6, 262], [1.2, 220]].forEach(([t, f], i) => { note(o, t, f, i === 2 ? 2.1 : .8, .5, .55); note(o, t, f / 2, i === 2 ? 2.1 : .8, .5, .5); drum(o, t, .8, 65); }); note(o, 1.2, 261.6 / 2, 2.1, .3, .5); }, .65),
  };
  const LOOPS = new Set(['engLight', 'engTruck', 'engTankUS', 'engTankDE', 'tracks', 'wind', 'cicadas']);
  function render(name) { seed = 0; for (const c of name) seed = (seed * 31 + c.charCodeAt(0)) >>> 0; return LIST[name](); }

  /* which sound a weapon makes, by its id in DATA.W (a squad's own copy counts as its base weapon) */
  const WEAPON = { garand: 'garand', garandScout: 'garand', kar98: 'kar98', g43rifle: 'carbine', carbine: 'carbine', springfield: 'sniper', g43: 'sniper',
    thompson: 'thompson', greaseGun: 'grease', mp40: 'mp40', mp44: 'stg44', bar: 'bar', mg42lmg: 'mg42', mg42stoss: 'mg42', mg42: 'mg42', mg42bunker: 'mg42', mg42ht: 'mg42',
    mg34hull: 'mg34', mg34coax: 'mg34', mg34car: 'mg34', mg34bike: 'mg34', m1919: 'cal30', coax30: 'cal30', hull30: 'cal30', m8coax: 'cal30', jeep30: 'cal30', m2hb: 'cal50', m2hbTeam: 'cal50',
    flamer: 'flame', bazooka: 'rocket', schreck: 'rocket', wirbel20: 'quad20', flak30gun: 'auto20', pz2_20: 'auto20', m8_37: 'gun37', stuart37: 'gun37', gun57: 'gun76',
    pak40: 'gun76', m10_76: 'gun76', hellcat76: 'gun76', marder76: 'gun76', panther75: 'gun76', sherman75: 'gun75', chaffee75: 'gun75', pz4_75: 'gun75', stug75: 'gun75', m26_90: 'gun88', tiger88: 'gun88',
    dozer105: 'gun150', brumm150: 'gun150', how105us: 'gun150', how105de: 'gun150', mortar81: 'mortar', mortar60: 'mortar', grw34: 'mortar', nebel150: 'nebel' };
  const BY_TYPE = { rifle: 'garand', smg: 'mp40', assault: 'stg44', lmg: 'bar', sniper: 'sniper', flamer: 'flame', hmg: 'cal30', vehicle_mg: 'cal30', autocannon: 'auto20', launcher: 'rocket', at_gun: 'gun76', tank_gun: 'gun75', mortar: 'mortar', howitzer: 'gun150' };
  const forWeapon = (id, w) => WEAPON[id] || (w && BY_TYPE[w.type]) || 'garand';
  return { SR, LIST, LOOPS, WEAPON, render, forWeapon };
})();
if (typeof module !== 'undefined') module.exports = SYNTH;
