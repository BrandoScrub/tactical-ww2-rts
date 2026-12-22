/* Pictures for the ground and the effects, painted once in code and then drawn as sprites: shell craters, soot, smoke
   and dust puffs, fire, the flash, earth thrown up, burnt-out wrecks, standing wheat. Everything is lit from the upper
   left of the screen like the unit and building art. render.js decides where and when each is drawn.
   Sprites stay at 256 px or less so the WebGL view keeps them on its shared pages (many in one batch). */
const FXART = (() => {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, ramp = (v, a, b) => clamp((v - a) / (b - a), 0, 1), smooth = t => t * t * (3 - 2 * t);
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  /* smooth value noise in 0..1, repeating every 32 cells; fbm: three octaves of it */
  function noise(seed) {
    const r = U.rng(seed), N = 32, g = new Float32Array(N * N); for (let i = 0; i < g.length; i++) g[i] = r();
    const at = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = smooth(x - xi), fy = smooth(y - yi), x0 = xi & 31, x1 = xi + 1 & 31, y0 = (yi & 31) * N, y1 = (yi + 1 & 31) * N;
      const a = g[y0 + x0], b = g[y0 + x1], c = g[y1 + x0], d = g[y1 + x1]; return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy; };
    return { at, fbm: (x, y) => at(x, y) * .55 + at(x * 2.1 + 7, y * 2.1 + 3) * .29 + at(x * 4.3 + 1, y * 4.3 + 9) * .16 };
  }
  /* a tile's pixels at size n, or null (missing, or a page that may not read its own pictures) */
  function pixels(im, n) {
    if (!im) return null;
    try { const c = canvas(n, n), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, n, n); return g.getImageData(0, 0, n, n).data; } catch (e) { return null; }
  }

  /* ---------------- craters ----------------
     Each is a little height map in units of its radius: a ragged bowl, a raised lip and clods thrown out in rays. It is
     lit from the upper left and seen at the game's camera angle, so the near lip hides part of the bowl and the far wall
     shows. The sprite is a ground-plane square reaching CRATER_E radii from the middle. */
  const CRATER_E = 1.95, CRATER_N = 14;
  function crater(v, tile) {
    const N = 224, r = U.rng(900 + v * 17), n = noise(40 + v), n2 = noise(140 + v), H = new Float32Array(N * N), RHO = new Float32Array(N * N);
    const depth = .2 + r() * .15, lip = .07 + r() * .05, wob = .16 + r() * .16, ox = (r() - .5) * .22, oy = (r() - .5) * .22, soot = r() * .55, reach = .55 + r() * .45;
    const second = v % 4 === 3 ? { x: (r() < .5 ? -1 : 1) * .55, y: (r() - .5) * .8, s: .5 } : null;   // every fourth: two hits run together
    const rho = (x, y, c, sc, k) => { const a = Math.atan2(y, x), R = c * (1 + wob * (n.fbm(Math.cos(a) * 1.3 + 5 + k, Math.sin(a) * 1.3 + 5) * 2 - 1) + .05 * (n2.at(Math.cos(a) * 4 + 9, Math.sin(a) * 4 + 9 + k) - .5)); return Math.hypot(x, y) / (R * sc); };
    const bowl = q => q < 1 ? -depth * Math.pow(1 - q * q, .85) + lip * smooth(ramp(q, .55, 1)) : lip * Math.exp(-(q - 1) / .24);
    const clods = Array.from({ length: 26 }, () => { const a = r() * U.TAU, d = .95 + Math.pow(r(), 1.6) * .85, s = .025 + r() * r() * .075; return [Math.cos(a) * d, Math.sin(a) * d, s]; });
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = ((i + .5) / N * 2 - 1) * CRATER_E, y = ((j + .5) / N * 2 - 1) * CRATER_E; let q = rho(x - ox * .3, y - oy * .3, .86, 1, 0), h = bowl(q);
      if (second) { const q2 = rho(x - second.x, y - second.y, .86, second.s, 3), h2 = bowl(q2) * .6; if (q2 < 1.1) h = Math.min(h, h2); q = Math.min(q, 1 + (q2 - 1) * second.s); }
      h += (n2.fbm(x * 5 + 11, y * 5 + 4) - .5) * .085 * ramp(q, 2, .9);
      for (const c of clods) { const dx = x - c[0], dy = y - c[1], d2 = dx * dx + dy * dy; if (d2 < c[2] * c[2]) h += Math.sqrt(c[2] * c[2] - d2) * .9; }
      H[j * N + i] = h; RHO[j * N + i] = q;
    }
    const c = canvas(N, N), g = c.getContext('2d'), img = g.createImageData(N, N), d = img.data, px = N / (2 * CRATER_E), T = 128;
    const hAt = (i, j) => H[clamp(j | 0, 0, N - 1) * N + clamp(i | 0, 0, N - 1)];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      // the camera looks along (-1, -1) and down: find the ground this pixel shows, highest first
      let gi = i, gj = j; for (let h = .3; h > -.6; h -= .02) { const s = h * 1.09 * px; if (hAt(i + s, j + s) >= h) { gi = i + s; gj = j + s; break; } }
      const hh = hAt(gi, gj), q = RHO[clamp(gj | 0, 0, N - 1) * N + clamp(gi | 0, 0, N - 1)];
      const sx = (hAt(gi + 1.5, gj) - hAt(gi - 1.5, gj)) * px / 3, sy = (hAt(gi, gj + 1.5) - hAt(gi, gj - 1.5)) * px / 3;
      const nl = 1 / Math.sqrt(1 + sx * sx + sy * sy), lit = (sx * .74 + sy * .08 + .67) * nl;   // light from -x: the screen's upper left
      const x = (gi / N * 2 - 1) * CRATER_E, y = (gj / N * 2 - 1) * CRATER_E, ang = Math.atan2(y, x);
      // thrown earth: solid on the lip, then rays and patches
      const ray = n.at(Math.cos(ang) * 3.2 + 20, Math.sin(ang) * 3.2 + 20), patch = n2.fbm(x * 3.4 + 2, y * 3.4 + 8);
      let a = 1 - ramp(q, 1.08, 1.12 + reach * (.25 + ray)); a = ramp(a * .8 + patch * .55, .42, .8) * ramp(CRATER_E - Math.max(Math.abs(x), Math.abs(y)), 0, .25);
      if (q < 1.05) a = 1; let clod = false;
      for (const k of clods) { const dx = x - k[0], dy = y - k[1]; const d2 = dx * dx + dy * dy; if (d2 < k[2] * k[2]) { a = Math.max(a, .95); clod = true; } else if ((dx - .03) ** 2 + (dy - .01) ** 2 < k[2] * k[2] * 1.3) a = Math.max(a, .35); }
      const t = tile ? ((gj * 1.1 + v * 31 | 0) % T * T + (gi * 1.1 + v * 57 | 0) % T) * 4 : 0;
      let R = tile ? tile[t] : 98, G = tile ? tile[t + 1] : 74, B = tile ? tile[t + 2] : 50;
      const dry = ramp(q, .75, 1.15), deep = ramp(-hh, .02, depth);          // dry crumbled lip, damp dark floor
      const m = (1.1 + dry * .3 - deep * .3) * (.4 + .85 * clamp(lit, 0, 1.15)) * (clod ? 1.08 : 1), s = 1 - soot * ramp(q, 1.1, .1) * .8;
      R = (R + dry * 6) * m * s; G = (G + dry * 7) * m * s; B = (B + dry * 6) * m * s;
      const o = (j * N + i) * 4; d[o] = clamp(R, 0, 255); d[o + 1] = clamp(G, 0, 255); d[o + 2] = clamp(B, 0, 255); d[o + 3] = a * 255;
    }
    g.putImageData(img, 0, 0); return c;
  }
  /* soot blown over the ground: a dark middle breaking into uneven rays (ground-plane square, alpha only) */
  function sootMark(v) {
    const N = 128, n = noise(300 + v), n2 = noise(330 + v), c = canvas(N, N), g = c.getContext('2d'), img = g.createImageData(N, N), d = img.data;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i + .5) / N * 2 - 1, y = (j + .5) / N * 2 - 1, q = Math.hypot(x, y), a = Math.atan2(y, x);
      const R = .5 + .5 * n.fbm(Math.cos(a) * 3.4 + 9, Math.sin(a) * 3.4 + 9), f = smooth(ramp(R - q, -.06, .5)) * (.55 + .7 * n2.fbm(x * 5 + 6, y * 5 + 6)), o = (j * N + i) * 4;
      d[o] = 26; d[o + 1] = 21; d[o + 2] = 16; d[o + 3] = clamp(f, 0, 1) * 255 * ramp(1 - q, 0, .15);
    }
    g.putImageData(img, 0, 0); return c;
  }

  /* ---------------- puffs ----------------
     A billow of round lumps with a torn edge. lit(shade 0..1, thick 0..1) -> [r, g, b, a]. */
  function billow(seed, lumps, paint, N = 112) {
    const r = U.rng(seed), n = noise(seed + 5), L = []; for (let i = 0; i < lumps; i++) { const a = r() * U.TAU, d = Math.sqrt(r()) * .5, s = .24 + r() * .22; L.push([Math.cos(a) * d, Math.sin(a) * d * .9, s]); } L.push([0, 0, .45]);
    const Z = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      let x = (i + .5) / N * 2 - 1, y = (j + .5) / N * 2 - 1; const wx = (n.fbm(x * 3 + 5, y * 3 + 5) - .5) * .34, wy = (n.fbm(x * 3 + 15, y * 3 + 5) - .5) * .34; x += wx; y += wy;
      let z = 0; for (const l of L) { const q = l[2] * l[2] - (x - l[0]) ** 2 - (y - l[1]) ** 2; if (q > 0) z = Math.max(z, Math.sqrt(q) + .12); } Z[j * N + i] = z;
    }
    const c = canvas(N, N), g = c.getContext('2d'), img = g.createImageData(N, N), d = img.data, at = (i, j) => Z[clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      let z = 0, w = 0; for (let b = -2; b <= 2; b += 2) for (let a = -2; a <= 2; a += 2) { z += at(i + a, j + b); w++; } z /= w;
      const dx = (at(i + 3, j) - at(i - 3, j)) * N / 12, dy = (at(i, j + 3) - at(i, j - 3)) * N / 12, x = (i + .5) / N * 2 - 1, y = (j + .5) / N * 2 - 1;
      const shade = clamp(.55 + (dx * .55 + dy * .7) * .3, 0, 1), thick = ramp(z, .04, .42) * ramp(1 - Math.hypot(x, y), 0, .16), p = paint(shade, thick, n.fbm(x * 6 + 3, y * 6 + 3)), o = (j * N + i) * 4;
      d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2]; d[o + 3] = clamp(p[3], 0, 1) * 255;
    }
    g.putImageData(img, 0, 0); return c;
  }
  const tinted = (lo, hi, k) => (s, t, n) => { const m = clamp(s * .85 + n * .3 - .1, 0, 1); return [lo[0] + (hi[0] - lo[0]) * m, lo[1] + (hi[1] - lo[1]) * m, lo[2] + (hi[2] - lo[2]) * m, smooth(t) * k]; };
  const heat = (s, t, n) => { const v = clamp(t * .62 + (n - .5) * 1.15 + (s - .5) * .35, 0, 1);   // dull red edge, orange, yellow, near white
    const S = [[70, 26, 14], [196, 66, 18], [248, 146, 40], [255, 214, 104], [255, 246, 206]], f = v * 3.999, i = f | 0, q = f - i; return [0, 1, 2].map(k => S[i][k] + (S[i + 1][k] - S[i][k]) * q).concat(ramp(t, 0, .6) * .95); };
  /* a soft round glow */
  function glow() {
    const N = 96, c = canvas(N, N), g = c.getContext('2d'), q = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
    q.addColorStop(0, 'rgba(255,176,84,.75)'); q.addColorStop(.4, 'rgba(255,160,70,.32)'); q.addColorStop(1, 'rgba(255,150,60,0)'); g.fillStyle = q; g.fillRect(0, 0, N, N); return c;
  }
  /* the flash: a hard uneven star of light */
  function flash(seed) {
    const N = 128, n = noise(seed), r = U.rng(seed), sp = Array.from({ length: 9 }, () => [r() * U.TAU, .55 + r() * .45, .05 + r() * .09]), c = canvas(N, N), g = c.getContext('2d'), img = g.createImageData(N, N), d = img.data;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i + .5) / N * 2 - 1, y = (j + .5) / N * 2 - 1, q = Math.hypot(x, y), a = Math.atan2(y, x); let v = ramp(.36 + .16 * n.fbm(Math.cos(a) * 3 + 4, Math.sin(a) * 3 + 4) - q, 0, .2);
      for (const s of sp) { let da = Math.abs(a - s[0]) % U.TAU; da = Math.min(da, U.TAU - da); v = Math.max(v, ramp(s[1] - q, 0, .5) * ramp(s[2] * (1.2 - q) - da * q, 0, .05)); }
      const o = (j * N + i) * 4; d[o] = 255; d[o + 1] = 205 + 50 * v; d[o + 2] = 110 + 130 * v; d[o + 3] = v * 255;
    }
    g.putImageData(img, 0, 0); return c;
  }
  /* earth thrown up: jets of soil from one point (bottom middle), ragged at the tips */
  function fountain(seed) {
    const W = 144, H = 176, c = canvas(W, H), g = c.getContext('2d'), r = U.rng(seed), cols = ['#4c3a26', '#5d4830', '#6f583b', '#3b2d1e', '#82694a'];
    for (let i = 0; i < 26; i++) {
      const a = (r() + r() - 1) * .85, L = H * (.45 + r() * .5) * (1 - Math.abs(a) * .45), n = 16; g.fillStyle = cols[r() * cols.length | 0];
      for (let j = 0; j < n; j++) { const t = (j + r()) / n, w = (1.5 + 5.5 * Math.sin(Math.PI * Math.min(1, t * .8 + .12))) * (.6 + r() * .7), x = W / 2 + Math.sin(a) * L * t + (r() - .5) * 7 * t, y = H - 4 - Math.cos(a) * L * t;
        g.globalAlpha = .8 * (1 - t * .55); g.beginPath(); g.ellipse(x, y, w * .75, w * 1.5, a, 0, U.TAU); g.fill(); }
    }
    for (let i = 0; i < 60; i++) { const a = (r() - .5) * 1.7, L = H * (.4 + r() * .55); g.globalAlpha = .85; g.fillStyle = cols[r() * 4 | 0]; const s = 1 + r() * 2.4; g.fillRect(W / 2 + Math.sin(a) * L * .75, H - 6 - Math.cos(a) * L, s, s); }
    return c;
  }

  /* ---------------- standing wheat ---------------- */
  function wheat(seed) {
    const W = 72, H = 40, c = canvas(W, H), g = c.getContext('2d'), r = U.rng(seed), stalk = ['#7a5f2a', '#8a6c30', '#997a38'], ear = ['#b48d42', '#c29c4c', '#a67f38', '#cfab5a'];
    g.lineCap = 'round';
    for (let i = 0; i < 74; i++) {
      const row = i / 74, x = 6 + r() * (W - 12), y = H - 9 + row * 7 - Math.abs(x - W / 2) * .06, h = 10 + r() * 6, lean = (r() - .35) * 5;
      g.strokeStyle = stalk[r() * 3 | 0]; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x, y - h * .6, x + lean, y - h); g.stroke();
      g.strokeStyle = ear[r() * 4 | 0]; g.lineWidth = 2.1; g.beginPath(); g.moveTo(x + lean, y - h); g.lineTo(x + lean * 1.4, y - h - 4.5); g.stroke();
    }
    return c;
  }

  let S = null;
  /* every sprite, made on first use; crater_earth: the painted soil tile (optional) */
  function sprites(crater_earth) {
    if (S) return S;
    const T = pixels(crater_earth, 128), many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
    return (S = {
      crater: many(CRATER_N, i => crater(i, T)), soot: many(4, sootMark),
      smoke: many(5, i => billow(500 + i, 9, tinted([44, 41, 38], [128, 122, 113], .8))),
      dust: many(4, i => billow(540 + i, 9, tinted([92, 74, 50], [178, 154, 116], .72))),
      white: many(5, i => billow(580 + i, 9, tinted([150, 152, 152], [240, 240, 236], .8))),
      fire: many(5, i => billow(620 + i, 7, heat)), glow: [glow()], flash: many(3, i => flash(660 + i)), fountain: many(4, i => fountain(690 + i)), wheat: many(5, i => wheat(720 + i))
    });
  }
  const list = () => S ? Object.values(S).flat() : [];

  /* ---------------- wrecks ----------------
     A vehicle's own sprite burnt out: hull and turret drawn apart (the turret knocked askew, or blown off beside the
     hull), paint gone to soot, bare rust and pale ash, a torn hole, the whole thing settled on one side. Painted once a
     wreck. Returns {c, ax, ay} (anchor: the wreck's middle on the ground), or null if the sprite's pixels can't be read. */
  function wreck(lib, key, w) {
    const o = lib[key]; if (!o) return null;
    const N = 400, c = canvas(N, N), g = c.getContext('2d', { willReadFrequently: true }), r = U.rng(((w.x * 131 + w.y * 977) | 0) + 3), cx = N / 2, cy = N * .58, deg = 180 / Math.PI;
    const layers = o.m.layers || {}, clip = Object.keys(o.m.clips).find(n => { const q = o.m.clips[n].rects || o.m.clips[n].files; return q && q.L; }), top = layers.U && layers.L && clip;
    const hi = d => { const n = o.m.headings; return ((Math.round(d / 360 * n) % n) + n) % n; };
    const sock = d => o.m.clips[clip].socket ? o.m.clips[clip].socket[hi(d)][0] : [0, 0];   // where the turret sits, per heading
    const tilt = (r() - .5) * .13, blown = top && r() < .4;
    g.save(); g.translate(cx, cy); g.rotate(tilt); g.scale(1, .95);
    if (top) {
      UnitKit.drawLayer(g, o, 'L', clip, 0, hi(w.heading * deg), 0, 0, 1);
      if (!blown) { g.translate((r() - .5) * 9, 2 + r() * 2); g.rotate((r() - .5) * .16); const td = w.turret * deg + (r() - .5) * 70, A = sock(w.heading * deg), B = sock(td); UnitKit.drawLayer(g, o, 'U', clip, 0, hi(td), A[0] - B[0], A[1] - B[1], 1); }
    } else ArtKit.drawUnit(g, lib, key, { clip: 'idle', frame: 0, heading: w.heading * deg, upperHeading: w.turret * deg }, 0, 0, 1);
    g.restore();
    if (blown) {
      g.save(); const A = sock(w.heading * deg); g.translate(cx + A[0], cy + A[1] * .95); g.fillStyle = '#14110f'; g.beginPath(); g.ellipse(0, 0, 19, 10, 0, 0, U.TAU); g.fill(); g.restore();   // the empty turret ring
      const s = r() < .5 ? -1 : 1; g.save(); g.translate(cx + s * (62 + r() * 14), cy + 34 + r() * 10); g.rotate(s * (.25 + r() * .3)); const td = w.turret * deg + 120 + r() * 120, B = sock(td); UnitKit.drawLayer(g, o, 'U', clip, 0, hi(td), -B[0], -B[1] - 6, 1); g.restore();
    }
    let img; try { img = g.getImageData(0, 0, N, N); } catch (e) { return null; }
    const d = img.data, n = noise((r() * 1e5) | 0), n2 = noise((r() * 1e5) | 0); let x0 = N, y0 = N, x1 = 0, y1 = 0;
    const holes = Array.from({ length: 2 + (r() * 2 | 0) }, () => [cx + (r() - .5) * 70, cy - 12 + (r() - .5) * 30, 5 + r() * 6]);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const p = (j * N + i) * 4; if (d[p + 3] < 8) continue;
      if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j;
      const l = (d[p] * .3 + d[p + 1] * .59 + d[p + 2] * .11) / 255, a = n.fbm(i / 15, j / 15), b = n2.fbm(i / 9, j / 9), rust = ramp(a, .5, .66) * .85, ash = ramp(b, .64, .82) * .7 * ramp(l, .12, .4);
      let m = .16 + l * 1.25, R = 88 + (142 - 88) * rust, G = 82 + (84 - 82) * rust, B = 76 + (48 - 76) * rust; R += (176 - R) * ash; G += (170 - G) * ash; B += (160 - B) * ash;
      m *= 1 - .6 * ramp(n.fbm(i / 26 + 9, j / 26 + 9), .48, .7);                                                                  // soot licks
      for (const h of holes) { const q = Math.hypot(i - h[0], (j - h[1]) * 1.5) / (h[2] * (.7 + .7 * n2.at(i / 4, j / 4))); if (q < 1) m *= .16; else if (q < 1.3) m *= 1.45; }
      d[p] = clamp(R * m, 0, 255); d[p + 1] = clamp(G * m, 0, 255); d[p + 2] = clamp(B * m, 0, 255);
    }
    if (x1 < x0) return null;
    g.putImageData(img, 0, 0); const W = x1 - x0 + 3, HH = y1 - y0 + 3, out = canvas(W, HH); out.getContext('2d').drawImage(c, -x0 + 1, -y0 + 1);
    return { c: out, ax: cx - x0 + 1, ay: cy - y0 + 1 };
  }

  /* ---------------- territory borders ----------------
     The sector grid's edges joined into one line per pair of neighbours, then smoothed. The points where three sectors
     meet stay put, so the lines still join up. Each: {a, b, pts, left, right (pts moved in to each side), box}. */
  function borders(m) {
    const gw = m.secW, gh = m.secH, s = m.SEC, W = gw + 1, pairs = new Map();
    const add = (a, b, p, q) => { const k = Math.min(a, b) * 4096 + Math.max(a, b); let P = pairs.get(k); if (!P) pairs.set(k, P = new Map()); for (const [u, v] of [[p, q], [q, p]]) { if (!P.has(u)) P.set(u, []); P.get(u).push(v); } };
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const a = m.sectorGrid[y * gw + x];
      if (x + 1 < gw) { const b = m.sectorGrid[y * gw + x + 1]; if (a !== b) add(a, b, y * W + x + 1, (y + 1) * W + x + 1); }
      if (y + 1 < gh) { const b = m.sectorGrid[(y + 1) * gw + x]; if (a !== b) add(a, b, (y + 1) * W + x, (y + 1) * W + x + 1); }
    }
    const cell = (x, y) => m.sectorGrid[clamp(Math.floor(y), 0, gh - 1) * gw + clamp(Math.floor(x), 0, gw - 1)], out = [];
    for (const P of pairs.values()) {
      const take = (u, v) => { const A = P.get(u), B = P.get(v); A.splice(A.indexOf(v), 1); B.splice(B.indexOf(u), 1); };
      const run = u => {
        const ids = [u]; let at = u; while (P.get(at).length) { const nx = P.get(at)[0]; take(at, nx); ids.push(nx); at = nx; if (P.get(at).length > 1) break; }
        if (ids.length < 2) return;
        let pts = ids.map(i => [i % W, i / W | 0]); const [p, q] = pts, dx = q[0] - p[0], dy = q[1] - p[1], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, loop = at === u;
        const a = cell(mx + dy * .5, my - dx * .5), b = cell(mx - dy * .5, my + dx * .5);          // a: the side of the normal (dy, -dx)
        for (let it = 0; it < 24; it++) pts = pts.map((c, i) => { if (!loop && (i === 0 || i === pts.length - 1)) return c; const L = pts[(i - 1 + pts.length) % pts.length], R = pts[(i + 1) % pts.length]; return [(L[0] + c[0] * 2 + R[0]) / 4, (L[1] + c[1] * 2 + R[1]) / 4]; });
        pts = pts.filter((c, i) => i % 2 === 0 || i === pts.length - 1).map(c => [c[0] * s, c[1] * s]); if (loop) pts.push(pts[0]);
        const side = off => pts.map((c, i) => { const A = pts[Math.max(0, i - 1)], B = pts[Math.min(pts.length - 1, i + 1)], ex = B[0] - A[0], ey = B[1] - A[1], l = Math.hypot(ex, ey) || 1; return [c[0] + ey / l * off, c[1] - ex / l * off]; });
        const xs = pts.map(c => c[0]), ys = pts.map(c => c[1]);
        out.push({ a, b, pts, line: [side(.3), side(-.3)], band: [side(.95), side(-.95)], box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
      };
      for (const [u, L] of P) if (L.length === 1) run(u);
      for (const [u, L] of P) while (L.length) run(u);
    }
    return out;
  }
  return { sprites, list, wreck, borders, CRATER_E };
})();
