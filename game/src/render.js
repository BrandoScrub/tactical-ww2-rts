/* Drawing the battlefield: isometric ground, scenery, stand-in buildings, the artkit unit sprites with their crews,
   cover, effects, fog and the markers in the game world (decorators, rings, capture points, sector lines).
   World metres -> screen: sx = (x - y) * 22k, sy = (x + y) * 11k, the same frame the art was exported in
   (55 artkit units a metre at 0.4 px a unit = 22 px a metre at zoom k = 1). */
const RENDER = (() => {
  const ZOOM_MIN = .3;                     // how far out the camera goes (was .55)
  const PXM = 22, VZ = 24;                 // ground px per metre along an axis, screen px per metre of height
  const TEAM = ['#4aa3ff', '#ff5a4a'], TEAM_D = ['#1c4f86', '#86241c'];
  const R = { opt: { shadows: true, corpses: true, shake: true, light: true }, cam: { x: 40, y: 160, k: 1 }, W: 1, H: 1, ctx: null, lib: {}, ground: null, fogC: null, mem: new Map(), sprites: {}, hover: null };

  /* ---------------- camera ---------------- */
  /* world (x, y, z above the ground) -> screen, and back. The ground is drawn flat: height is painted into the ground
     texture as relief shading (see shadeGround) rather than lifted, which keeps the flat painted look of the game. The
     height rules (sight, cover, speed) use the true terrain all the same. */
  function toScreen(x, y, z) { const c = R.cam, k = c.k; return [((x - y) - (c.x - c.y)) * PXM * k + R.W / 2, ((x + y) - (c.x + c.y)) * PXM * .5 * k + R.H / 2 - (z || 0) * VZ * k]; }
  function toWorld(sx, sy) { const c = R.cam, k = c.k; const a = (sx - R.W / 2) / (PXM * k) + (c.x - c.y), b = (sy - R.H / 2) / (PXM * .5 * k) + (c.x + c.y); return [(a + b) / 2, (b - a) / 2]; }
  function clampCam(G) { const c = R.cam; c.x = U.clamp(c.x, 5, G.map.w - 5); c.y = U.clamp(c.y, 5, G.map.h - 5); c.k = U.clamp(c.k, ZOOM_MIN, 1.6); }

  /* ---------------- one-off art: ground texture, trees, props, icons ---------------- */
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function noise2(seed) {
    const r = U.rng(seed), N = 64, g = new Float32Array(N * N); for (let i = 0; i < g.length; i++) g[i] = r();
    return (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, s = t => t * t * (3 - 2 * t);
      const v = (a, b) => g[((b % N + N) % N) * N + ((a % N + N) % N)];
      return U.lerp(U.lerp(v(xi, yi), v(xi + 1, yi), s(fx)), U.lerp(v(xi, yi + 1), v(xi + 1, yi + 1), s(fx)), s(fy)); };
  }
  /* Painted ground tiles (art/ground/*.jpg, sources in styles/ww2/tiles/): flat seamless squares, each covering TILE_M
     metres. loadGround() fetches them at start-up; without them (a missing file, or no browser) the flat stand-in
     ground below is drawn instead, so nothing else depends on them. */
  const GROUND_TILES = ['ground_dry_grass', 'ground_dry_grass_patchy', 'ground_dry_grass_scorched', 'ground_green_grass',
    'ground_white_road', 'ground_white_road_alt', 'ground_dirt', 'ground_dirt_alt', 'field_wheat', 'field_stubble',
    'field_stubble_alt', 'field_ploughed', 'ground_olive_grove', 'crater_earth'];
  const TILE_M = { _: 6, ground_white_road: 6.4, ground_white_road_alt: 6.4, field_ploughed: 7, field_stubble: 6, field_wheat: 5 };
  const ROAD_W = 5.6;                       // gravel width in metres (the old stand-in's middle stroke)
  const TRACK_W = 3.6;                      // dirt farm track width in metres
  R.tiles = {};
  function loadGround(base) {
    return Promise.all(GROUND_TILES.map(n => new Promise(res => {
      const im = new Image(); im.onload = () => { R.tiles[n] = im; res(); }; im.onerror = () => res(); im.src = base + n + '.jpg';
    })));
  }
  /* Painted materials the game draws with itself (art/materials/*.jpg, 256 px, sources in styles/ww2/tiles/): house
     walls and roofs, shutters, doors, sandbags, field walls, hedges, crates, rubble. Each covers MAT_M metres. Missing
     ones fall back to the flat colours, so nothing depends on them. */
  const MATS = ['wall_stucco', 'wall_stone', 'stone_dressed', 'roof_tile', 'charred', 'shutter', 'timber', 'sandbag',
    'field_wall', 'hedge_foliage', 'planks', 'rubble', 'steel'];
  const MAT_M = { _: 3, shutter: 1, timber: 1.5, sandbag: 1, planks: 1.6, steel: 1, hedge_foliage: 2.5, rubble: 3 };
  R.mats = {};
  function loadMats(base) {
    return Promise.all(MATS.map(n => new Promise(res => {
      const im = new Image(); im.onload = () => { R.mats[n] = im; res(); }; im.onerror = () => res(); im.src = base + n + '.jpg';
    })));
  }
  /* fill the current path of g (a 2D context) with material n at ppm px a metre; false if the material is missing */
  function matFill(g, n, ppm, ox = 0, oy = 0) {
    const im = R.mats[n]; if (!im) return false;
    const px = Math.max(4, Math.round((MAT_M[n] || MAT_M._) * ppm)), key = n + '@' + px;
    R.matTiles = R.matTiles || {};
    let t = R.matTiles[key];
    if (!t) { t = R.matTiles[key] = canvas(px, px); const tg = t.getContext('2d'); tg.imageSmoothingQuality = 'high'; tg.drawImage(im, 0, 0, px, px); }
    g.save(); g.translate(ox, oy); g.fillStyle = g.createPattern(t, 'repeat'); g.fill(); g.restore();   // the path keeps its place, the pattern shifts
    return true;
  }
  /* A face atlas: flat faces (walls, roof slopes, gables) painted once in face space at FPM px a metre, packed in one
     canvas, then each drawn through the affine map face -> screen. One texture per house, so the WebGL batcher
     takes it as a single image; bump atlas._gv after repainting. */
  const FPM = 32;
  function atlas(faces) {            // faces: [{w, h}] in metres -> {c, r: [{x, y, w, h}]}
    let y = 2, W = 4; const r = faces.map(f => { const w = Math.ceil(f.w * FPM), h = Math.ceil(f.h * FPM), o = { x: 2, y, w, h }; y += h + 4; W = Math.max(W, w + 4); return o; });
    return { c: canvas(W, y), r };
  }
  /* draw atlas rect rc onto the main context: face origin O (world x, y, z), u and v unit world directions */
  function drawFace(c, A, rc, O, u, v) {
    const [ox, oy] = toScreen(...O), [ux, uy] = toScreen(O[0] + u[0], O[1] + u[1], O[2] + u[2]), [vx, vy] = toScreen(O[0] + v[0], O[1] + v[1], O[2] + v[2]);
    c.setTransform((ux - ox) / FPM, (uy - oy) / FPM, (vx - ox) / FPM, (vy - oy) / FPM, ox, oy);
    c.drawImage(A.c, rc.x + .5, rc.y + .5, rc.w - 1, rc.h - 1, .5, .5, rc.w - 1, rc.h - 1);
    c.setTransform(1, 0, 0, 1, 0, 0);
  }
  /* Prop art (art/props.json, made by tools/build_props.py from models/defences.py and models/terrain.py): field
     defences, walls, hedges, trees and rock as sprite strips, one frame per heading, at the unit art's scale (1 sprite
     px = 1 screen px at zoom 1). Line pieces ('len' metres long) are repeated along a cover line; each has 'first',
     'last' and 'solo' versions whose open ends are drawn whole. Without the file the canvas stand-ins below are used. */
  R.props = null;
  function loadProps(base) {
    return fetch(base + 'props.json').then(r => r.ok ? r.json() : null).then(P => {
      if (!P) return;
      const jobs = [];
      const load = rec => jobs.push(new Promise(res => { const im = new Image(); im.onload = () => { rec.img = im; res(); }; im.onerror = () => res(); im.src = base + rec.src; }));
      for (const k in P) { load(P[k]); for (const e in P[k].ends || {}) load(P[k].ends[e]); if (P[k].front) load(P[k].front); }
      return Promise.all(jobs).then(() => { R.props = P; });
    }).catch(() => {});
  }
  /* one prop frame with its origin at screen (sx, sy); ang: world heading in radians; end: 'first' | 'last' | 'solo' */
  function drawProp(c, key, sx, sy, k, ang, end, scale) {
    const P = R.props, r0 = P && P[key]; if (!r0) return false;
    const r = end ? (r0.ends && r0.ends[end]) || r0[end] || r0 : r0; if (!r.img) return false;
    const n = r.headings, i = n === 1 ? 0 : ((Math.round(((ang || 0) * 180 / Math.PI) / r.span * n) % n) + n) % n;
    const [fw, fh] = r.frame, [ax, ay] = r.anchor, s = k * (scale || 1);
    c.drawImage(r.img, i * fw, 0, fw, fh, sx - ax * s, sy - ay * s, fw * s, fh * s);
    return true;
  }
  const hasProp = key => !!(R.props && R.props[key] && R.props[key].img);

  /* Relief shading baked over the ground texture, in the manner of a painted map: slopes turned from the light (upper
     left) take a soft shadow, slopes toward it and the tops a little warm light. Gentle on purpose so it sits with the
     painted ground; the H view shows exact heights. */
  function shadeGround(G, ground, S) {
    const m = G.map; if (!m.hgt) return;
    const P = 2, W = m.w * P, H = m.h * P, sc = canvas(W, H), sg = sc.getContext('2d'), img = sg.createImageData(W, H), d = img.data;
    const L = [-.6, -.45, .66], Ln = Math.hypot(...L), lx = L[0] / Ln, ly = L[1] / Ln, lz = L[2] / Ln, flat = lz;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const wx = (x + .5) / P, wy = (y + .5) / P, h = MAP.hAt(m, wx, wy);
      const dx = (MAP.hAt(m, wx + .7, wy) - MAP.hAt(m, wx - .7, wy)) / 1.4 * 1.6, dy = (MAP.hAt(m, wx, wy + .7) - MAP.hAt(m, wx, wy - .7)) / 1.4 * 1.6;
      const n = Math.hypot(dx, dy, 1), lum = (-dx * lx - dy * ly + lz) / n / flat;
      let r, g, bl, a;
      if (lum < 1) { r = 40; g = 30; bl = 18; a = Math.min(.3, (1 - lum) * .8); }
      else { r = 255; g = 240; bl = 205; a = Math.min(.12, (lum - 1) * .6); }
      if (h > 1.5) { const ta = Math.min(.07, (h - 1.5) * .015); r = r * (1 - ta) + 250 * ta; g = g * (1 - ta) + 232 * ta; bl = bl * (1 - ta) + 185 * ta; a = a + ta * (1 - a); }
      const i = (y * W + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = bl; d[i + 3] = a * 255;
    }
    sg.putImageData(img, 0, 0);
    const g2 = ground.getContext('2d'); g2.save(); g2.imageSmoothingEnabled = true; g2.drawImage(sc, 0, 0, ground.width, ground.height); g2.restore();
  }
  /* the height view (H): the ground coloured by elevation in 1 m bands, green low to red-brown high, with contours */
  function buildHeightView(G) {
    const m = G.map, P = 4, W = m.w * P, H = m.h * P, c = canvas(W, H), g = c.getContext('2d'), img = g.createImageData(W, H), d = img.data;
    const ramp = [[54, 110, 60], [104, 150, 64], [180, 180, 70], [222, 170, 66], [214, 120, 52], [170, 72, 44], [120, 46, 40]];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const wx = (x + .5) / P, wy = (y + .5) / P, h = MAP.hAt(m, wx, wy), b = Math.min(ramp.length - 1, Math.floor(h)), col = ramp[b];
      const edge = Math.floor(MAP.hAt(m, wx + .25, wy)) !== Math.floor(h) || Math.floor(MAP.hAt(m, wx, wy + .25)) !== Math.floor(h);
      const i = (y * W + x) * 4; d[i] = edge ? 30 : col[0]; d[i + 1] = edge ? 24 : col[1]; d[i + 2] = edge ? 16 : col[2]; d[i + 3] = edge ? 190 : 125;
    }
    g.putImageData(img, 0, 0);
    R.heightC = c; R.heightKey = m.seed + ':' + m.w;
  }
  function buildGround(G) {
    // the ground depends only on the map, so a second match on the same map reuses it
    if (R.ground && R.groundKey === G.map.seed + ':' + G.map.w) return;
    R.groundKey = G.map.seed + ':' + G.map.w;
    if (!R.tiles.ground_dry_grass) { R.groundS = 8; buildGroundFlat(G); } else buildGroundPainted(G);
    shadeGround(G, R.ground, R.groundS);
    buildOuter(G);
  }
  /* the land past the map edge: the same dry grass carried on, dimmed and fading into the background, so the map
     sits in a landscape instead of a dark void (CoH3 shows the terrain beyond the play area, greyed out) */
  const OUTER_M = 90, OUTER_S = 5;
  function buildOuter(G) {
    const m = G.map, S = OUTER_S, P = OUTER_M, W = (m.w + 2 * P) * S, H = (m.h + 2 * P) * S, c = canvas(W, H), g = c.getContext('2d');
    const tile = (n, px) => { const im = R.tiles[n]; if (!im) return null; const t = canvas(px, px); t.getContext('2d').drawImage(im, 0, 0, px, px); return g.createPattern(t, 'repeat'); };
    const grass = tile('ground_dry_grass', Math.round((TILE_M.ground_dry_grass || TILE_M._) * S));
    g.fillStyle = grass || '#8a7a52'; g.fillRect(0, 0, W, H);
    const dirt = tile('ground_dirt', Math.round((TILE_M.ground_dirt || TILE_M._) * S));
    if (dirt) {                                          // a few broad dirt patches so the repeat doesn't read
      g.globalAlpha = .35; g.fillStyle = dirt;
      for (let i = 0; i < 26; i++) { const a = i * 2.39996, r = (m.w / 2 + P * .55) * S, x = W / 2 + Math.cos(a) * r * (.9 + .25 * Math.sin(i * 1.7)), y = H / 2 + Math.sin(a) * r * (.9 + .25 * Math.cos(i * 1.3)); g.beginPath(); g.ellipse(x, y, (14 + (i * 7) % 16) * S, (9 + (i * 5) % 11) * S, a, 0, U.TAU); g.fill(); }
      g.globalAlpha = 1;
    }
    // the roads that leave the map carry on out of it, along their last stretch
    const road = tile('ground_white_road', Math.round((TILE_M.ground_white_road || TILE_M._) * S));
    if (road) {
      g.strokeStyle = road; g.lineCap = 'butt';
      for (const { kind, pts: rd } of m.roads) for (const [a, b] of [[rd[0], rd[1]], [rd[rd.length - 1], rd[rd.length - 2]]]) {
        g.lineWidth = (kind === 'track' ? TRACK_W : ROAD_W) * S;
        if (Math.min(a[0], a[1], m.w - a[0], m.h - a[1]) > 20) continue;                 // ends inside the map
        const dx = a[0] - b[0], dy = a[1] - b[1], L = Math.hypot(dx, dy);
        g.beginPath(); g.moveTo((b[0] + P) * S, (b[1] + P) * S); g.lineTo((a[0] + dx / L * 200 + P) * S, (a[1] + dy / L * 200 + P) * S); g.stroke();
      }
    }
    g.fillStyle = 'rgba(26,28,22,.42)'; g.fillRect(0, 0, W, H);                 // out of play: dimmed
    // fade to the background colour with distance from the map edge
    const fade = (x0, y0, x1, y1, rx, ry, rw, rh) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, 'rgba(32,35,28,0)'); gr.addColorStop(1, 'rgba(32,35,28,1)'); g.fillStyle = gr; g.fillRect(rx, ry, rw, rh); };
    const e0 = P * S, near = e0 * .25;
    fade(0, e0 - near, 0, 0, 0, 0, W, e0 - near); fade(0, H - e0 + near, 0, H, 0, H - e0 + near, W, e0 - near);
    fade(e0 - near, 0, 0, 0, 0, 0, e0 - near, H); fade(W - e0 + near, 0, W, 0, W - e0 + near, 0, e0 - near, H);
    R.outer = c;
  }
  function buildGroundPainted(G) {
    const m = G.map, S = R.groundS = 12, W = m.w * S, H = m.h * S, c = canvas(W, H), g = c.getContext('2d');
    // a tile pattern at S px a metre (the tile pre-scaled once, so the pattern repeats every TILE_M metres)
    const pat = (n, ctx) => {
      const im = R.tiles[n]; if (!im) return null;
      const px = Math.round((TILE_M[n] || TILE_M._) * S), t = canvas(px, px), tg = t.getContext('2d');
      tg.imageSmoothingQuality = 'high'; tg.drawImage(im, 0, 0, px, px);
      return (ctx || g).createPattern(t, 'repeat');
    };
    // a soft mask from a function of world metres, at 2 px a metre, smoothed up to the ground size
    const mask = fn => {
      const R2 = 2, mw = m.w * R2, mh = m.h * R2, mc = canvas(mw, mh), mg = mc.getContext('2d'), img = mg.createImageData(mw, mh), d = img.data;
      for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) { const i = (y * mw + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = Math.max(0, Math.min(255, fn((x + .5) / R2, (y + .5) / R2) * 255)); }
      mg.putImageData(img, 0, 0); return mc;
    };
    // paint tile n through a mask onto the ground, at strength alpha
    const layer = (n, mc, alpha = 1) => {
      const p = pat(n); if (!p) return;
      const l = canvas(W, H), lg = l.getContext('2d'); lg.fillStyle = pat(n, lg); lg.fillRect(0, 0, W, H);
      lg.globalCompositeOperation = 'destination-in'; lg.imageSmoothingQuality = 'high'; lg.drawImage(mc, 0, 0, W, H);
      g.globalAlpha = alpha; g.drawImage(l, 0, 0); g.globalAlpha = 1;
    };
    const n1 = noise2(11), n2 = noise2(23), n3 = noise2(37), n4 = noise2(53);
    const ramp = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)));
    // 1. dry grass everywhere; patchy grass, scorched grass and green patches over it break up the repeat
    g.fillStyle = pat('ground_dry_grass'); g.fillRect(0, 0, W, H);
    layer('ground_dry_grass_patchy', mask((x, y) => ramp(n1(x / 11, y / 11), .5, .72)));
    layer('ground_dry_grass_scorched', mask((x, y) => ramp(n3(x / 16 + 3, y / 16), .6, .8)), .8);
    layer('ground_green_grass', mask((x, y) => ramp(n2(x / 14 + 7, y / 14), .6, .78)), .7);
    // 2. trodden earth: yards round the farmhouses, the capture points and the two bases, with ragged edges
    const yards = [];
    for (const h of m.houses) yards.push([h.x, h.y, Math.max(h.w, h.d) / 2 + 4.5]);
    for (const p of m.points) yards.push([p.x, p.y, p.radius + 1.5]);
    for (const b of m.bases) yards.push([b.x, b.y, 15]);
    const yardMask = mask((x, y) => {
      let v = 0; const wob = (n4(x / 2.2, y / 2.2) - .5) * 3.2;
      for (const [cx, cy, r] of yards) { const dd = Math.hypot(x - cx, y - cy); if (dd < r + 3) v = Math.max(v, ramp(r + wob - dd, 0, 2.2)); }
      return v;
    });
    layer('ground_dirt', yardMask, .95);
    // 3. fields: each kind's tile in its rotated plot, rows along the plot, a darker worn margin round it
    const FIELD = { wheat: ['field_wheat', 1], stubble: ['field_stubble', 1], ploughed: ['field_ploughed', 1], green: ['ground_green_grass', 1],
                    olive: ['ground_olive_grove', .9] };   // a little dry grass shows through under the olives
    const polyPath = (ctx, P) => { ctx.beginPath(); P.forEach(([x, y], i) => i ? ctx.lineTo(x * S, y * S) : ctx.moveTo(x * S, y * S)); ctx.closePath(); };
    for (const f of m.fields) {
      const [n, a] = FIELD[f.kind] || []; const p = n && pat(n);
      let cx = 0, cy = 0; for (const [x, y] of f.pts) { cx += x / f.pts.length; cy += y / f.pts.length; }
      g.save(); polyPath(g, f.pts); g.clip();
      if (p) { g.translate(cx * S, cy * S); g.rotate(f.rot); g.globalAlpha = a; g.fillStyle = p; const big = 160 * S; g.fillRect(-big, -big, 2 * big, 2 * big); g.globalAlpha = 1; }
      g.restore();
      polyPath(g, f.pts); g.strokeStyle = 'rgba(70,56,32,.35)'; g.lineWidth = .6 * S; g.lineJoin = 'round'; g.stroke();
    }
    // 4. roads: a dusty shoulder, then the gravel laid segment by segment so the wheel ruts follow the road
    //    Farm tracks: the same, narrower, in packed dirt (drawn first, so the gravel roads lie over their ends).
    const roadPat = [pat('ground_white_road'), pat('ground_white_road_alt')], rt = (TILE_M.ground_white_road) * S;
    const trackPat = [pat('ground_dirt'), pat('ground_dirt_alt')];
    const order = m.roads.filter(r => r.kind === 'track').concat(m.roads.filter(r => r.kind !== 'track'));
    let seg = 0;
    for (const { kind, pts: rd } of order) {
      const track = kind === 'track', RW = track ? TRACK_W : ROAD_W;
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); rd.forEach(([x, y], i) => i ? g.lineTo(x * S, y * S) : g.moveTo(x * S, y * S));
      g.strokeStyle = track ? 'rgba(110,86,56,.4)' : 'rgba(150,128,92,.45)'; g.lineWidth = (RW + (track ? 1.6 : 2.4)) * S; g.stroke();
      g.strokeStyle = track ? 'rgba(150,120,84,.9)' : 'rgba(196,180,150,.9)'; g.lineWidth = (RW + .3) * S; g.stroke();   // joins and bends under the gravel
      for (let i = 0; i < rd.length - 1; i++, seg++) {
      const [ax, ay] = rd[i], [bx, by] = rd[i + 1], L = Math.hypot(bx - ax, by - ay) * S, hw = RW * S / 2;
      g.save(); g.translate(ax * S, ay * S); g.rotate(Math.atan2(by - ay, bx - ax));
      g.beginPath(); g.rect(-hw * .35, -hw, L + hw * .7, 2 * hw); g.clip();
      g.translate(seg * 97 % rt, -rt / 2);                   // centre the tile's ruts on the road; vary where each segment starts
      const pp = track ? trackPat : roadPat;
      if (track) { g.globalAlpha = .85; g.translate(0, rt / 2 - hw); }
      g.fillStyle = pp[seg % 3 === 2 ? 1 : 0] || pp[0]; g.fillRect(-rt - hw, 0, L + 2 * rt + 2 * hw, track ? 2 * hw + 2 : rt);
      if (track) {                                              // two wheel ruts along the lane
        g.globalAlpha = .28; g.fillStyle = '#4a3820'; g.fillRect(-hw, hw * .45, L + 2 * hw, .35 * S); g.fillRect(-hw, hw * 1.55 - .35 * S, L + 2 * hw, .35 * S);
      }
      g.globalAlpha = 1;
      g.restore();
      }
    }
    R.ground = c;
  }
  function buildGroundFlat(G) {
    const m = G.map, S = 8, c = canvas(m.w * S, m.h * S), g = c.getContext('2d');
    const n1 = noise2(11), n2 = noise2(23), n3 = noise2(37);
    const img = g.createImageData(c.width, c.height), d = img.data;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      const wx = x / S, wy = y / S;
      const a = n1(wx / 9, wy / 9) * .6 + n2(wx / 3, wy / 3) * .3 + n3(wx * 1.3, wy * 1.3) * .1;
      // dry Italian grass: olive-ochre with greener patches
      let r = 132 + a * 46, gg = 128 + a * 38, b = 74 + a * 20;
      const green = n2(wx / 14 + 7, wy / 14);
      if (green > .58) { const t = (green - .58) * 2.2; r -= 28 * t; gg -= 4 * t; b -= 12 * t; }
      const i = (y * c.width + x) * 4; d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // fields
    const fcol = { wheat: ['#c8a85c', '#b8964a'], stubble: ['#b39a62', '#a08850'], green: ['#7f8a46', '#6e7a3c'], ploughed: ['#8a6a46', '#79593a'], olive: ['#8b8752', '#7d7946'] };
    for (const f of m.fields) {
      const [c1, c2] = fcol[f.kind] || fcol.green;
      const path = () => { g.beginPath(); f.pts.forEach(([x, y], i) => i ? g.lineTo(x * S, y * S) : g.moveTo(x * S, y * S)); g.closePath(); };
      g.save(); path(); g.clip(); g.globalAlpha = .55; g.fillStyle = c1; g.fill();
      let cx = 0, cy = 0; for (const [x, y] of f.pts) { cx += x / f.pts.length; cy += y / f.pts.length; }
      g.translate(cx * S, cy * S); g.rotate(f.rot); g.globalAlpha = .35; g.strokeStyle = c2; g.lineWidth = 3;
      for (let k = -100 * S; k < 100 * S; k += 10) { g.beginPath(); g.moveTo(-100 * S, k); g.lineTo(100 * S, k); g.stroke(); }
      g.restore();
    }
    g.globalAlpha = 1;
    // roads: dusty white gravel with wheel ruts
    for (const { kind, pts: rd } of m.roads) {
      const q = kind === 'track' ? TRACK_W / ROAD_W : 1;
      g.lineCap = 'round'; g.lineJoin = 'round';
      const path = () => { g.beginPath(); rd.forEach(([x, y], i) => i ? g.lineTo(x * S, y * S) : g.moveTo(x * S, y * S)); };
      path(); g.strokeStyle = 'rgba(120,104,72,.55)'; g.lineWidth = 7.4 * q * S; g.stroke();
      path(); g.strokeStyle = q < 1 ? '#9c7d56' : '#c9b48a'; g.lineWidth = 5.6 * q * S; g.stroke();
      path(); g.strokeStyle = 'rgba(150,128,90,.55)'; g.lineWidth = 3.4 * q * S; g.setLineDash([]); g.stroke();
      path(); g.strokeStyle = q < 1 ? '#a88a62' : '#d4c197'; g.lineWidth = 2.2 * q * S; g.stroke();
    }
    // speckle
    const r = U.rng(5);
    for (let i = 0; i < 9000; i++) { g.fillStyle = r() < .5 ? 'rgba(70,60,30,.25)' : 'rgba(230,220,170,.2)'; g.fillRect(r() * c.width, r() * c.height, 1 + r() * 2, 1 + r() * 2); }
    R.ground = c;
  }
  function treeSprite(kind, seed) {
    const key = kind + seed % 5; if (R.sprites[key]) return R.sprites[key];
    const r = U.rng(seed % 5 + 3);
    if (kind === 'cypress') {
      const c = canvas(60, 200), g = c.getContext('2d');
      g.fillStyle = '#4a3a24'; g.fillRect(28, 176, 5, 20);
      for (let i = 0; i < 26; i++) {
        const t = i / 26, y = 186 - t * 170, w = 22 * Math.sin(Math.PI * Math.min(1, t * 1.15 + .05)) * (1 - t * .35);
        g.fillStyle = `hsl(${105 + r() * 15},${30 + r() * 10}%,${16 + r() * 10 + (1 - t) * 4}%)`;
        g.beginPath(); g.ellipse(30 + r.range(-3, 3), y, w * .6 + 3, 10, 0, 0, U.TAU); g.fill();
      }
      g.fillStyle = 'rgba(255,255,220,.08)'; g.beginPath(); g.ellipse(24, 100, 7, 60, 0, 0, U.TAU); g.fill();
      return R.sprites[key] = { c, ax: 30, ay: 192 };
    }
    const c = canvas(150, 140), g = c.getContext('2d');
    g.strokeStyle = '#5b4a33'; g.lineWidth = 6; g.beginPath(); g.moveTo(75, 134); g.quadraticCurveTo(70 + r.range(-8, 8), 100, 75, 72); g.stroke();
    for (let i = 0; i < 46; i++) {
      const a = r() * U.TAU, d = Math.sqrt(r()) * 46, x = 75 + Math.cos(a) * d * 1.25, y = 66 + Math.sin(a) * d * .7 - 8;
      const l = 24 + (y < 60 ? 10 : 0) + r() * 10 - (x > 80 ? 4 : 0);
      g.fillStyle = `hsl(${78 + r() * 18},${18 + r() * 12}%,${l}%)`;
      g.beginPath(); g.ellipse(x, y, 10 + r() * 8, 8 + r() * 5, 0, 0, U.TAU); g.fill();
    }
    return R.sprites[key] = { c, ax: 75, ay: 134 };
  }
  /* cover and crate sprites: painted from the materials (sandbag, field_wall, hedge_foliage, planks, rubble) when they
     loaded, else the flat stand-ins. Drawn at twice the size they are shown at, so they stay crisp zoomed in. */
  function propSprites() {
    if (R.sprites.bag) return;
    propSpritesFlat();
    if (!R.mats.sandbag) return;
    const ell = (g, x, y, rx, ry) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, U.TAU); };
    const lit = (g, w, h, top, bot) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, `rgba(255,240,210,${top})`); gr.addColorStop(.45, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(20,14,8,${bot})`); g.globalCompositeOperation = 'source-atop'; g.fillStyle = gr; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; };
    // sandbag: a stuffed hessian sack, tied ends, seam down the middle
    const bag = canvas(48, 28), g = bag.getContext('2d');
    ell(g, 24, 14, 22, 12); matFill(g, 'sandbag', 40); lit(g, 48, 28, .28, .45);
    g.strokeStyle = 'rgba(55,42,24,.7)'; g.lineWidth = 1.5; ell(g, 24, 14, 22, 12); g.stroke();
    g.strokeStyle = 'rgba(55,42,24,.35)'; g.beginPath(); g.moveTo(5, 13); g.quadraticCurveTo(24, 17, 43, 13); g.stroke();
    R.sprites.bag = bag;
    // field wall: dry-laid stone, a row of blocks with a top course
    const stone = canvas(48, 32), s2 = stone.getContext('2d');
    s2.beginPath(); s2.moveTo(2, 6); s2.lineTo(10, 2); s2.lineTo(38, 2); s2.lineTo(46, 6); s2.lineTo(46, 30); s2.lineTo(2, 30); s2.closePath(); matFill(s2, 'field_wall', 60); lit(s2, 48, 32, .25, .5);
    s2.fillStyle = 'rgba(20,14,8,.18)'; s2.fillRect(2, 20, 44, 10); s2.strokeStyle = 'rgba(45,38,28,.55)'; s2.lineWidth = 1.2; s2.stroke();
    R.sprites.stone = stone;
    // rubble: broken masonry and plaster in a heap
    const rub = canvas(48, 32), rg = rub.getContext('2d'), rr2 = U.rng(21);
    rg.beginPath(); rg.moveTo(1, 30); for (let i = 0; i <= 8; i++) rg.lineTo(2 + i * 5.5, 30 - Math.sin(i / 8 * Math.PI) * (16 + rr2() * 8)); rg.lineTo(47, 30); rg.closePath(); matFill(rg, 'rubble', 70); lit(rg, 48, 32, .2, .5);
    for (let i = 0; i < 5; i++) { rg.beginPath(); rg.rect(6 + rr2() * 34, 10 + rr2() * 14, 5 + rr2() * 5, 3 + rr2() * 3); matFill(rg, 'stone_dressed', 60); rg.strokeStyle = 'rgba(40,32,24,.5)'; rg.stroke(); }
    R.sprites.rubble = rub;
    // hedge: clumps of foliage, sun on top, dark underneath
    const hedge = canvas(60, 52), hg = hedge.getContext('2d'), rh = U.rng(9);
    hg.beginPath(); for (let i = 0; i < 16; i++) { const x = 12 + rh() * 36, y = 16 + rh() * 24; hg.moveTo(x + 12, y); hg.ellipse(x, y, 12, 10, 0, 0, U.TAU); }
    matFill(hg, 'hedge_foliage', 50); lit(hg, 60, 52, .22, .55);
    hg.globalCompositeOperation = 'source-atop'; for (let i = 0; i < 10; i++) { hg.fillStyle = `rgba(${rh() < .5 ? '255,240,180,.10' : '10,14,4,.22'})`; ell(hg, 10 + rh() * 40, 12 + rh() * 28, 6, 5); hg.fill(); } hg.globalCompositeOperation = 'source-over';
    R.sprites.hedge = hedge;
    // ammunition / fuel crate: planks, darker side, rope handle
    const crate = canvas(48, 44), cg = crate.getContext('2d');
    cg.beginPath(); cg.rect(4, 12, 40, 28); matFill(cg, 'planks', 36); cg.fillStyle = 'rgba(20,14,8,.25)'; cg.fill();
    cg.beginPath(); cg.rect(4, 4, 40, 12); matFill(cg, 'planks', 36, 7, 3); cg.fillStyle = 'rgba(255,240,210,.12)'; cg.fill();
    cg.strokeStyle = 'rgba(40,28,14,.75)'; cg.lineWidth = 2; cg.strokeRect(4, 4, 40, 36); cg.beginPath(); cg.moveTo(4, 16); cg.lineTo(44, 16); cg.moveTo(10, 16); cg.lineTo(10, 40); cg.moveTo(38, 16); cg.lineTo(38, 40); cg.stroke();
    R.sprites.crate = crate;
  }
  function propSpritesFlat() {
    const bag = canvas(24, 14), g = bag.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 14); gr.addColorStop(0, '#d2c49c'); gr.addColorStop(1, '#8e8060');
    g.fillStyle = gr; g.beginPath(); g.ellipse(12, 7, 11, 6, 0, 0, U.TAU); g.fill(); g.strokeStyle = 'rgba(60,50,30,.6)'; g.lineWidth = 1; g.stroke();
    R.sprites.bag = bag;
    const stone = canvas(24, 16), s = stone.getContext('2d');
    s.fillStyle = '#b3a993'; s.fillRect(1, 1, 22, 14); s.fillStyle = '#958b76'; s.fillRect(1, 10, 22, 5); s.strokeStyle = 'rgba(50,45,35,.6)'; s.strokeRect(1, 1, 22, 14);
    R.sprites.stone = stone;
    const hedge = canvas(30, 26), h = hedge.getContext('2d'); const rr = U.rng(9);
    for (let i = 0; i < 16; i++) { h.fillStyle = `hsl(${90 + rr() * 20},28%,${18 + rr() * 12}%)`; h.beginPath(); h.ellipse(6 + rr() * 18, 8 + rr() * 12, 6, 5, 0, 0, U.TAU); h.fill(); }
    R.sprites.hedge = hedge;
    const trap = canvas(30, 30), t = trap.getContext('2d'); t.strokeStyle = '#4b4b4b'; t.lineWidth = 3.5;
    [[4, 26, 26, 6], [4, 6, 26, 26], [15, 2, 15, 28]].forEach(([a, b, c2, d]) => { t.beginPath(); t.moveTo(a, b); t.lineTo(c2, d); t.stroke(); });
    t.strokeStyle = '#8a8a8a'; t.lineWidth = 1; [[4, 26, 26, 6], [4, 6, 26, 26]].forEach(([a, b, c2, d]) => { t.beginPath(); t.moveTo(a, b - 1); t.lineTo(c2, d - 1); t.stroke(); });
    R.sprites.trap = trap;
    const crate = canvas(24, 22), cg = crate.getContext('2d'); cg.fillStyle = '#7a6440'; cg.fillRect(2, 6, 20, 14); cg.fillStyle = '#93784c'; cg.fillRect(2, 2, 20, 6); cg.strokeStyle = 'rgba(40,30,15,.7)'; cg.strokeRect(2, 2, 20, 18);
    R.sprites.crate = crate;
  }

  /* ---------------- unit markers ----------------
     What a marker says, in the order the eye needs it: whose (the whole plate is the side's colour, and its shape
     differs: yours has square ends, the enemy's pointed ones), what (one bold symbol from icons.js), how it is (the bar
     under it: one block a man, so men left and health read together; vehicles and buildings one bar) and what is
     happening to it (a round badge on the right corner). Sizes are screen pixels at any zoom, easing down a little when
     zoomed far out. Drawn once per look at the screen's own sharpness, then stamped. */
  const HEALTH_COL = f => f > .6 ? '#6fce58' : f > .3 ? '#ffc02e' : '#ff4b36';
  const PLATE = ['#2468b4', '#b52d1f'], PLATE_NONE = '#5d605c';
  const MW = 32, MH = 23;                       // plate, screen px
  const inkScale = () => { const d = R.dpr || 1; return d <= 1 ? 2 : d < 1.75 ? 3 : Math.ceil(d); };
  function platePath(g, slot, w, h) {
    g.beginPath();
    if (slot === 1) { const n = h * .3; g.moveTo(-w / 2 + n * .3, -h / 2); g.lineTo(w / 2 - n * .3, -h / 2); g.lineTo(w / 2 + n, 0); g.lineTo(w / 2 - n * .3, h / 2); g.lineTo(-w / 2 + n * .3, h / 2); g.lineTo(-w / 2 - n, 0); g.closePath(); }
    else g.roundRect(-w / 2, -h / 2, w, h, 4);
  }
  /* the plate with its symbol. look: 'n', 'sel' (picked), 'build' (going up: hollow, so it isn't taken for working) */
  function plate(glyph, slot, look) {
    const q = inkScale(), key = 'plate:' + glyph + slot + look + q; if (R.sprites[key]) return R.sprites[key];
    const c = canvas((MW + 20) * q, (MH + 10) * q), g = c.getContext('2d'); g.scale(q, q); g.translate((MW + 20) / 2, (MH + 10) / 2); g.lineJoin = 'round';
    const col = PLATE[slot] || PLATE_NONE;
    platePath(g, slot, MW, MH); g.strokeStyle = 'rgba(8,10,12,.9)'; g.lineWidth = look === 'sel' ? 7 : 4; g.stroke();
    g.fillStyle = look === 'build' ? '#1b2328' : col; g.fill();
    g.strokeStyle = look === 'sel' ? '#fff' : look === 'build' ? (TEAM[slot] || '#b0ab9a') : 'rgba(255,255,255,.38)'; g.lineWidth = look === 'sel' ? 3 : 1.3; if (look === 'build') g.setLineDash([4, 2.5]); g.stroke(); g.setLineDash([]);
    g.imageSmoothingQuality = 'high'; g.drawImage(ICON.get(glyph, 20 * q * 2), -10.5, -10.5, 21, 21);
    c._w = MW + 20; c._h = MH + 10; return R.sprites[key] = c;
  }
  /* a round badge with a symbol: states, jobs, damage */
  function badgeImg(name, fill, ink) {
    const q = inkScale(), key = 'badge:' + name + fill + q; if (R.sprites[key]) return R.sprites[key];
    const c = canvas(22 * q, 22 * q), g = c.getContext('2d'); g.scale(q, q); g.translate(11, 11);
    g.fillStyle = 'rgba(8,10,12,.92)'; g.beginPath(); g.arc(0, 0, 10.6, 0, U.TAU); g.fill(); g.fillStyle = fill; g.beginPath(); g.arc(0, 0, 9, 0, U.TAU); g.fill();
    g.imageSmoothingQuality = 'high'; g.drawImage(ICON.get(name, 28 * q, ink || '#14181a'), -6.6, -6.6, 13.2, 13.2);
    return R.sprites[key] = c;
  }
  /* cover as a shield whose shape says it too: heavy whole, light half, exposed (red cover) broken */
  function coverImg(cov) {
    const q = inkScale(), key = 'cover:' + cov + q; if (R.sprites[key]) return R.sprites[key];
    const c = canvas(16 * q, 18 * q), g = c.getContext('2d'); g.scale(q, q); g.translate(8, 9);
    const sh = () => { g.beginPath(); g.moveTo(0, -7); g.lineTo(6, -5); g.lineTo(6, 0); g.quadraticCurveTo(5.4, 4.6, 0, 7.2); g.quadraticCurveTo(-5.4, 4.6, -6, 0); g.lineTo(-6, -5); g.closePath(); };
    const col = (DATA.COVER[cov] || {}).colour || '#ddd';
    sh(); g.strokeStyle = 'rgba(8,10,12,.95)'; g.lineWidth = 3.4; g.lineJoin = 'round'; g.stroke(); g.fillStyle = '#1b2328'; g.fill();
    g.save(); sh(); g.clip(); g.fillStyle = col; g.fillRect(-8, -9, cov === 'light' ? 8 : 16, 18); g.restore();
    sh(); g.strokeStyle = col; g.lineWidth = 1.4; g.stroke();
    if (cov !== 'light' && cov !== 'heavy' && cov !== 'garrison') { g.strokeStyle = '#14181a'; g.lineWidth = 2; g.beginPath(); g.moveTo(-1, -7); g.lineTo(2, -2); g.lineTo(-2, 1.4); g.lineTo(1, 7); g.stroke(); }
    return R.sprites[key] = c;
  }
  /* the health bar: seg blocks (men of a full squad), the living ones filled; seg 0 is one plain bar */
  function healthBar(c, x, y, w, h, f, seg, alive, col) {
    c.fillStyle = 'rgba(8,10,12,.92)'; c.fillRect(x - w / 2 - 1.5, y - 1.5, w + 3, h + 3);
    c.fillStyle = col || HEALTH_COL(f);
    if (!seg) { c.fillRect(x - w / 2, y, w * U.clamp(f, 0, 1), h); return; }
    // each living man is a block; the last one drains with the wounds the squad carries
    const gap = 1.5, bw = (w - gap * (seg - 1)) / seg, full = U.clamp(f, 0, 1) * seg;
    for (let i = 0; i < seg; i++) {
      const bx = x - w / 2 + i * (bw + gap);
      if (i >= alive) { c.globalAlpha = .22; c.fillStyle = '#fff'; c.fillRect(bx, y, bw, h); c.globalAlpha = 1; continue; }
      const v = U.clamp(full - i, .25, 1); c.globalAlpha = .35; c.fillStyle = col || HEALTH_COL(f); c.fillRect(bx, y, bw, h); c.globalAlpha = 1; c.fillRect(bx, y + h * (1 - v), bw, h * v);
    }
  }
  const healthOf = e => e.type === 'squad' ? e.models.reduce((a, m) => a + (m.alive ? Math.max(0, m.hp) : 0), 0) / ((e.models[0] && e.models[0].maxHp || e.def.hp) * e.maxModels)
    : e.type === 'building' && e.built < 1 ? e.built : Math.max(0, e.hp / e.maxHp);
  R.HEALTH_COL = HEALTH_COL; R.TEAM = TEAM; R.PLATE = PLATE; R.healthOf = healthOf; R.platePath = platePath;

  /* ---------------- per-frame ---------------- */
  function init(canvasEl, lib, G) {
    R.G = G;
    R.canvas = canvasEl; R.lib = lib;
    if (!R.ctx) R.ctx = (typeof GLCanvas !== 'undefined' ? GLCanvas.create(canvasEl) : canvasEl.getContext('2d'));   // one context per page
    R.fogImg = null; R.mem = new Map();
    buildGround(G); propSprites();
    R.fogC = canvas(G.map.w / FOG.C, G.map.h / FOG.C);
    R.cam.x = G.map.bases[0].x + 16; R.cam.y = G.map.bases[0].y - 16;
    buildSectorEdges(G); buildWheat(G); buildWires(G); fxs();
  }
  /* w, h: the view in CSS pixels, which all drawing, the camera and the mouse work in. dpr: canvas pixels per CSS pixel;
     every absolute transform set on the view is scaled by it, so nothing else needs to know. */
  function resize(w, h, dpr) {
    R.W = w; R.H = h; R.dpr = dpr;
    const c = R.ctx; if (!c) return;
    if (!c.setAbs) { c.setAbs = c.setTransform; c.setTransform = (a, b, cc, d, e, f) => { const r = R.dpr || 1; c.setAbs(a * r, b * r, cc * r, d * r, e * r, f * r); }; }
    c.setTransform(1, 0, 0, 1, 0, 0);
  }

  function buildSectorEdges(G) { R.borders = FXART.borders(G.map); }

  function updateFogCanvas(G, slot) {
    const P = G.players[slot], c = R.fogC, g = c.getContext('2d'), gw = c.width, gh = c.height;
    if (!R.fogImg) R.fogImg = g.createImageData(gw, gh);
    const d = R.fogImg.data;
    for (let i = 0; i < gw * gh; i++) { const v = P.vis[i]; d[i * 4] = 8; d[i * 4 + 1] = 10; d[i * 4 + 2] = 14; d[i * 4 + 3] = v === 2 ? 0 : v === 1 ? 110 : 190; }
    g.putImageData(R.fogImg, 0, 0);
  }

  const fxs = () => FXART.sprites(R.tiles.crater_earth);
  /* one round-ish sprite centred on screen (x, y), rad px from middle to edge, turned by rot, at strength a */
  function puff(c, im, x, y, rad, rot, a) {
    if (a <= .01) return;
    c.globalAlpha = Math.min(1, a);
    if (rot) { c.save(); c.translate(x, y); c.rotate(rot); c.drawImage(im, -rad, -rad, 2 * rad, 2 * rad); c.restore(); } else c.drawImage(im, x - rad, y - rad, 2 * rad, 2 * rad);
    c.globalAlpha = 1;
  }
  /* draw ground-plane sprites (world metres) through the same iso transform as the ground */
  function onGround(c, k, f) {
    const [ox, oy] = toScreen(0, 0); c.setTransform(PXM * k, PXM * .5 * k, -PXM * k, PXM * .5 * k, ox, oy); f(); c.setTransform(1, 0, 0, 1, 0, 0);
  }
  const pick = (L, x, y) => L[Math.abs(Math.round(x * 71 + y * 137)) % L.length];
  /* craters, oldest first, so a fresh one throws its earth over the ones it lands on */
  function drawCraters(G, c, k, vis) {
    const S = fxs().crater;
    onGround(c, k, () => { for (const cr of G.map.craters) { if (!vis(cr.x, cr.y, 60 + cr.r * 62 * k)) continue; const e = cr.r * FXART.CRATER_E; c.drawImage(pick(S, cr.x, cr.y), cr.x - e, cr.y - e, 2 * e, 2 * e); } });
  }
  /* Camera shake from blasts near the middle of the view: a quick decaying jolt, stronger for bigger blasts and fading
     out with distance from the camera (none past ~60 m). */
  function shakeOffset(G) {
    const a = G.shakeAt; if (!R.opt.shake || !a || !G.shake) return null;
    const age = G.t - a.t; if (age < 0 || age > .6) return null;
    const d = Math.hypot(a.x - R.cam.x, a.y - R.cam.y), near = U.clamp(1 - (d - 15) / 45, 0, 1);
    if (!near || !FOG.shownNow(G, a.x, a.y)) return null;
    const amp = G.shake * near * Math.exp(-age * 7) * .55, w = age * 70;
    return { x: Math.sin(w * 1.3) * amp, y: Math.cos(w * 1.7) * amp };
  }
  function frame(G, ui, alpha) {
    const sh = shakeOffset(G);
    if (sh) { R.cam.x += sh.x; R.cam.y += sh.y; }
    try { frameInner(G, ui, alpha); } finally { if (R.lit) LIGHT.abort(R.ctx); if (sh) { R.cam.x -= sh.x; R.cam.y -= sh.y; } }
  }
  const SHADOW_BLUR = 5;     // how far a shadow's edge spreads at zoom 1, CSS px
  function frameInner(G, ui, alpha) {
    R.G = G;
    const c = R.ctx, k = R.cam.k;
    FOG.view.all = !!ui.noFog; FOG.view.slot = ui.fogSide || 0;
    c.setTransform(1, 0, 0, 1, 0, 0);
    // sun, soft shadows and the colour grade (light.js); without them everything goes straight to the screen
    const lit = R.lit = !!R.opt.light && typeof LIGHT !== 'undefined' && LIGHT.begin(c);
    const vis = (x, y, pad) => { const [sx, sy] = toScreen(x, y); return sx > -pad && sx < R.W + pad && sy > -pad && sy < R.H + pad * 1.5; };
    // shadows of everything that moves, then all objects back to front
    const list = [], shadows = [];
    R.under = [];                                         // squads and vehicles shown this frame (trees over them fade)
    for (const e of G.ents) if (!e.dead && (e.type === 'squad' || e.type === 'vehicle') && FOG.shown(G, e)) R.under.push(e);
    for (const t of G.map.trees) if (vis(t.x, t.y, 160)) { if (lit) shadows.push(() => treeShadow(c, t, k)); list.push({ d: t.x + t.y, f: () => drawTree(c, t, k) }); }
    if (R.wheat && isGL()) wheatRows(G, c, k, vis, list);
    for (const o of G.map.objects || []) if (vis(o.x, o.y, 160)) { if (lit) shadows.push(() => objectShadow(c, o, k)); list.push({ d: o.x + o.y, f: () => drawObject(c, o, k) }); }
    for (const h of G.map.houses) {
      if (h.pit) { if (!h.dead && vis(h.x, h.y, 120) && FOG.shownAt(G, h.x, h.y, h.owner)) { list.push({ d: h.x + h.y - 2.2, f: () => drawPit(G, c, h, k, false) }); list.push({ d: h.x + h.y + 1.6, f: () => drawPit(G, c, h, k, true) }); } continue; }
      if (!((!h.dead || houseArt(h)) && vis(h.x, h.y, 260))) continue;
      list.push({ d: h.x + h.y + (h.w + h.d) * .25, f: () => drawHouse(c, h, k) });
      if (houseArt(h)) { const [nx, ny] = toScreen(h.x + h.w / 2, h.y + h.d / 2); shadows.push(() => ArtKit.drawShadow(c, R.lib, h.art, houseState(h), nx, ny, k)); }
    }
    for (const cv of G.map.covers) if (cv.alive && vis((cv.ax + cv.bx) / 2, (cv.ay + cv.by) / 2, 100)) { shadows.push(() => coverShadow(c, cv, k)); if (!coverPieces(G, c, cv, k, list)) list.push({ d: (cv.ax + cv.bx + cv.ay + cv.by) / 2, f: () => drawCover(c, cv, k) }); }
    for (const w of G.wrecks || []) if (vis(w.x, w.y, 200)) list.push({ d: w.x + w.y, f: () => drawWreck(G, c, w, k) });
    for (const d of G.drops || []) if (vis(d.x, d.y, 120) && FOG.shownAt(G, d.x, d.y)) list.push({ d: d.x + d.y, f: () => drawDrop(G, c, d, k, ui) });
    for (const q of G.mines || []) if (q.alive && vis(q.x, q.y, 60) && (FOG.view.all || q.owner === FOG.view.slot || q.seen[FOG.view.slot])) list.push({ d: q.x + q.y - .8, f: () => drawMine(G, c, q, k) });
    if (R.opt.corpses) for (const cp of G.corpses || []) if (vis(cp.x, cp.y, 60) && FOG.shownAt(G, cp.x, cp.y)) list.push({ d: cp.x + cp.y - .5, f: () => drawCorpse(G, c, cp, k) });
    for (const e of G.ents) {
      if (e.dead) continue;
      if (!FOG.shown(G, e)) continue;
      if (e.type === 'building') {
        if (!vis(e.x, e.y, 300)) continue;
        list.push({ d: e.x + e.y + (e.w + e.d) * .2, f: () => drawBuilding(G, c, e, k, ui) });
        const art = baseArt(e); if (art) { const [nx, ny] = toScreen(e.x + e.w / 2, e.y + e.d / 2); shadows.push(() => ArtKit.drawShadow(c, R.lib, art, baseState(e), nx, ny, k)); }
        continue;
      }
      if (e.type === 'vehicle') { if (vis(e.x, e.y, 200)) { list.push({ d: e.x + e.y, f: () => drawVehicle(G, c, e, k) }); shadows.push(() => drawVehicleShadow(G, c, e, k)); } continue; }
      if (e.type === 'squad') {
        if (!vis(e.x, e.y, 120)) continue;
        drawSquadParts(G, e, k, list, shadows);
      }
    }
    if (lit) { LIGHT.shadows(c, R.opt.shadows ? shadows : []); LIGHT.scene(c); }
    c.fillStyle = '#20231c'; c.fillRect(0, 0, R.W, R.H);
    if (R.outer) drawFlat(c, k, R.outer, OUTER_S, OUTER_M);
    // ground: tilted tiles that follow the terrain, back to front (texture px at R.groundS px a metre)
    drawFlat(c, k, R.ground, R.groundS || 8);
    if (ui.heightView) { if (R.heightKey !== G.map.seed + ':' + G.map.w) buildHeightView(G); drawFlat(c, k, R.heightC, 4); }
    drawScorch(G, c, k, vis);
    drawCraters(G, c, k, vis);
    drawDebris(G, c, k, vis);
    drawSectorLines(G, c, k);
    drawPoints(G, c, k);
    drawSquadStates(G, c, k);
    if (lit) LIGHT.cast(c, SHADOW_BLUR * k * (R.dpr || 1)); else if (R.opt.shadows) for (const s of shadows) s();
    list.sort((a, b) => a.d - b.d);
    for (const o of list) o.f();
    drawWires(c, k);
    drawProjectiles(G, c, k);
    drawFx(G, c, k);
    drawSmoke(G, c, k);
    // fog
    if (!ui.noFog) {
      drawFlat(c, k, R.fogC, 1 / FOG.C);
    }
    if (lit) LIGHT.end(c, { x: R.cam.x, y: R.cam.y, across: R.W / (PXM * k), down: R.H / (PXM * k), t: performance.now() / 1000 });
    drawOverlay(G, c, k, ui);
    if (c.endFrame) c.endFrame();
  }

  /* a ground-plane image (S px a metre) with the iso transform, in one draw */
  function drawFlat(c, k, img, S, off) {
    const [ox, oy] = toScreen(-(off || 0), -(off || 0));
    c.setTransform(PXM * k / S, PXM * .5 * k / S, -PXM * k / S, PXM * .5 * k / S, ox, oy);
    c.drawImage(img, 0, 0);
    c.setTransform(1, 0, 0, 1, 0, 0);
  }

  /* ---------------- ground markers ---------------- */
  /* Territory: a line along the border just inside each held side, with a soft band of its colour behind it; the base
     sectors' edge is dashed black on top */
  function drawSectorLines(G, c, k) {
    const m = G.map, RGB = ['74,163,255', '255,90,74'];
    const path = P => { c.beginPath(); P.forEach(([x, y], i) => { const [sx, sy] = toScreen(x, y); i ? c.lineTo(sx, sy) : c.moveTo(sx, sy); }); };
    const seen = R.borders.filter(({ box: [x0, y0, x1, y1] }) => toScreen(x1, y0)[0] > -40 && toScreen(x0, y1)[0] < R.W + 40 && toScreen(x1, y1)[1] > -40 && toScreen(x0, y0)[1] < R.H + 40);
    c.lineJoin = 'round';
    for (const e of seen) {
      const own = [m.sectors[e.a].owner, m.sectors[e.b].owner]; if (own[0] === own[1]) continue;
      own.forEach((o, i) => {
        if (o < 0) return;
        c.strokeStyle = `rgba(${RGB[o]},.15)`; c.lineWidth = 26 * k; path(e.band[i]); c.stroke();
        c.strokeStyle = `rgba(${RGB[o]},.85)`; c.lineWidth = Math.max(1.2, 2.4 * k); path(e.line[i]); c.stroke();
      });
    }
    c.setLineDash([9 * k, 7 * k]); c.lineWidth = Math.max(1.2, 2.2 * k); c.strokeStyle = 'rgba(15,15,15,.75)';
    for (const e of seen) { if (m.sectors[e.a].base < 0 && m.sectors[e.b].base < 0) continue; path(e.pts); c.stroke(); }
    c.setLineDash([]); c.lineJoin = 'miter';
  }
  function drawPoints(G, c, k) {
    for (const p of G.map.points) {
      const [sx, sy] = toScreen(p.x, p.y); if (sx < -200 || sx > R.W + 200 || sy < -200 || sy > R.H + 200) continue;
      const rx = p.radius * 31.1 * k, ry = p.radius * 15.55 * k;
      const col = p.owner === 0 ? TEAM[0] : p.owner === 1 ? TEAM[1] : '#f2f2f2';
      c.lineWidth = 2.5 * k; c.strokeStyle = col; c.setLineDash([14 * k, 6 * k, 3 * k, 6 * k]);
      c.beginPath(); c.ellipse(sx, sy, rx, ry, 0, 0, U.TAU); c.stroke(); c.setLineDash([]);
      // capture progress
      if (p.owner < 0 && p.cap > 0 && p.capSide >= 0) { c.strokeStyle = TEAM[p.capSide]; c.lineWidth = 5 * k; c.beginPath(); c.ellipse(sx, sy, rx, ry, 0, -Math.PI / 2, -Math.PI / 2 + U.TAU * p.cap); c.stroke(); }
      else if (p.owner >= 0 && p.cap < 1) { c.strokeStyle = TEAM[p.owner]; c.lineWidth = 5 * k; c.beginPath(); c.ellipse(sx, sy, rx, ry, 0, -Math.PI / 2, -Math.PI / 2 + U.TAU * p.cap); c.stroke(); }
      // pole and type prop
      const [tx, ty] = toScreen(p.x, p.y, 5.5);
      c.strokeStyle = '#d8d8d8'; c.lineWidth = 2 * k; c.beginPath(); c.moveTo(sx, sy); c.lineTo(tx, ty); c.stroke();
      const flagH = p.owner >= 0 ? 5.4 : p.cap > 0 ? 1 + 4.4 * p.cap : 0;
      if (flagH > 0) { const fcol = p.owner >= 0 ? TEAM[p.owner] : TEAM[p.capSide]; const [fx, fy] = toScreen(p.x, p.y, flagH); c.fillStyle = fcol; c.fillRect(fx, fy, 16 * k, 10 * k); }
      if ((p.type === 'munitions' || p.type === 'fuel') && hasProp('stores_' + p.type)) {
        c.fillStyle = 'rgba(20,24,10,.26)'; c.beginPath(); c.ellipse(sx + 5 * k, sy + 8 * k, 27 * k, 13 * k, 0, 0, U.TAU); c.fill();
        drawProp(c, 'stores_' + p.type, sx, sy, k, 0);
      } else if (p.type === 'munitions' || p.type === 'fuel') {
        c.drawImage(R.sprites.crate, sx - 22 * k, sy - 14 * k, 24 * k, 22 * k); c.drawImage(R.sprites.crate, sx - 6 * k, sy - 6 * k, 24 * k, 22 * k);
        if (p.type === 'fuel') { c.fillStyle = '#3d5a2c'; for (let i = 0; i < 3; i++) { c.beginPath(); c.ellipse(sx + (12 + i * 9) * k, sy - 4 * k, 4 * k, 7 * k, 0, 0, U.TAU); c.fill(); } }
      }
    }
  }

  /* ---------------- scenery ---------------- */
  /* the pool of shade under a tree or an object: drawn with it, or with all the other shadows when light.js softens them */
  function treeShadow(c, t, k) {
    const [sx, sy] = toScreen(t.x, t.y), s = k * t.s * (t.kind === 'olive' ? .85 : 1);
    c.fillStyle = 'rgba(20,24,10,.26)'; c.beginPath(); c.ellipse(sx + 14 * s, sy + 5 * s, (t.kind === 'olive' ? 58 : 20) * s, (t.kind === 'olive' ? 26 : 9) * s, 0, 0, U.TAU); c.fill();
  }
  function objectShadow(c, o, k) {
    const [sx, sy] = toScreen(o.x, o.y), rr = MAP.objRadius(o), tall = o.kind === 'pole' || o.kind === 'haystack' || o.kind === 'shrine';
    c.fillStyle = 'rgba(20,24,10,.24)'; c.beginPath(); c.ellipse(sx + (tall ? 8 : 4) * k, sy + 2 * k, (rr * 22 + 6) * k, (rr * 11 + 3) * k, 0, 0, U.TAU); c.fill();
  }
  function drawTree(c, t, k) {
    const [sx, sy] = toScreen(t.x, t.y);
    const key = t.kind === 'olive' ? 'olive_' + (t.seed % 4) : 'cypress_' + (t.seed % 2);
    if (hasProp(key)) {
      if (!R.lit) treeShadow(c, t, k);
      // a crown with men under or behind it is drawn see-through, so they stay visible (as CoH3 fades foliage)
      const fade = t.kind === 'olive' && R.under && R.under.some(p => Math.abs(p.x - t.x) < 4 && Math.abs(p.y - t.y) < 4 && p.x + p.y < t.x + t.y + 1.5);
      if (fade) c.globalAlpha = .5;
      drawProp(c, key, sx, sy, k, 0, null, t.s * (t.kind === 'olive' ? .85 : 1));
      if (fade) c.globalAlpha = 1;
      return;
    }
    const sp = treeSprite(t.kind, t.seed), s = .55 * k * t.s;
    if (!R.lit) { c.fillStyle = 'rgba(20,24,10,.28)'; c.beginPath(); c.ellipse(sx + 10 * s, sy + 3 * s, (t.kind === 'olive' ? 50 : 16) * s, (t.kind === 'olive' ? 22 : 8) * s, 0, 0, U.TAU); c.fill(); }
    c.drawImage(sp.c, sx - sp.ax * s, sy - sp.ay * s, sp.c.width * s, sp.c.height * s);
  }
  /* Standing wheat: clumps on a jittered grid over each wheat field, drawn in depth order so men wade through it.
     None on roads, capture points, by houses or by cover; craters, wrecks, vehicles and men
     flatten it for the rest of the match. Looks only:
     the crop gives no cover and doesn't slow anyone. Left out on the plain 2D fallback, where it costs too much. */
  const WHEAT_STEP = 1.45;
  function buildWheat(G) {
    const m = G.map, r = U.rng(77), B = R.wheat = new Map(); R.wheatCr = R.wheatWr = 0;
    for (const f of m.fields) {
      if (f.kind !== 'wheat') continue;
      const xs = f.pts.map(p => p[0]), ys = f.pts.map(p => p[1]);
      for (let y = Math.min(...ys); y < Math.max(...ys); y += WHEAT_STEP) for (let x = Math.min(...xs); x < Math.max(...xs); x += WHEAT_STEP) {
        const t = { x: x + r() * .8, y: y + r() * .8, i: r() * 5 | 0, s: .85 + r() * .3 }, X = clampCell(m.w, t.x), Y = clampCell(m.h, t.y);
        if (!MAP.inPoly(f.pts, t.x, t.y) || MAP.polyEdgeDist(f.pts, t.x, t.y) < .7 || m.road[Y * m.w + X]) continue;
        if (m.points.some(p => Math.hypot(p.x - t.x, p.y - t.y) < p.radius + .6) || m.houses.some(h => Math.abs(h.x - t.x) < h.w / 2 + 1.5 && Math.abs(h.y - t.y) < h.d / 2 + 1.5)) continue;
        if (m.covers.some(v => U.segDist2(t.x, t.y, v.ax, v.ay, v.bx, v.by) < 2.6)) continue;   // walls and sandbags stay in plain sight
        const key = (t.y >> 2) * 4096 + (t.x >> 2); if (!B.has(key)) B.set(key, []); B.get(key).push(t);
      }
    }
    if (!B.size) R.wheat = null;
  }
  const clampCell = (n, v) => U.clamp(v | 0, 0, n - 1);
  function clearWheat(x, y, r) {
    for (let j = (y - r) >> 2; j <= (y + r) >> 2; j++) for (let i = (x - r) >> 2; i <= (x + r) >> 2; i++) { const key = j * 4096 + i, L = R.wheat.get(key); if (L && L.some(t => U.dist2(t.x, t.y, x, y) <= r * r)) R.wheat.set(key, L.filter(t => U.dist2(t.x, t.y, x, y) > r * r)); }
  }
  function wheatRows(G, c, k, vis, list) {
    const S = fxs().wheat, cr = G.map.craters;
    for (; R.wheatCr < cr.length; R.wheatCr++) clearWheat(cr[R.wheatCr].x, cr[R.wheatCr].y, cr[R.wheatCr].r * 1.25);
    for (const W = G.wrecks || []; R.wheatWr < W.length; R.wheatWr++) clearWheat(W[R.wheatWr].x, W[R.wheatWr].y, 4);
// only what this side can see tramples it, so tracks never give away a hidden enemy
    for (const e of R.under) if (e.type === 'vehicle') clearWheat(e.x, e.y, e.def.width * .6 + .3); else if (e.garrison == null) for (const q of e.models) if (q.alive) clearWheat(q.x, q.y, .8);
    for (const e of G.ents) if (!e.dead && e.type === 'building' && FOG.shown(G, e)) clearWheat(e.x, e.y, Math.max(e.w, e.d) * .6 + 1);
    for (const [key, L] of R.wheat) {
      if (!L.length || !vis((key % 4096) * 4 + 2, Math.floor(key / 4096) * 4 + 2, 130 * k + 20)) continue;
      for (const t of L) list.push({ d: t.x + t.y, f: () => { const [sx, sy] = toScreen(t.x, t.y), w = 72 * t.s * k, h = 40 * t.s * k; c.drawImage(S[t.i], sx - w / 2, sy - h * .85, w, h); } });
    }
  }
  /* telegraph wires: poles placed one after another along a road (up to WIRE_M apart) are joined by sagging lines */
  const WIRE_M = 34;
  function buildWires(G) {
    const P = (G.map.objects || []).filter(o => o.kind === 'pole'); R.wires = [];
    for (let i = 1; i < P.length; i++) if (Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y) <= WIRE_M) R.wires.push([P[i - 1], P[i]]);
  }
  function drawWires(c, k) {
    c.strokeStyle = 'rgba(28,26,22,.6)'; c.lineWidth = Math.max(.7, .9 * k);
    for (const [a, b] of R.wires || []) {
      const [ax, ay] = toScreen(a.x, a.y, 6.3), [bx, by] = toScreen(b.x, b.y, 6.3); if (Math.max(ax, bx) < 0 || Math.min(ax, bx) > R.W || Math.max(ay, by) < -10 || Math.min(ay, by) > R.H + 40) continue;
      // the crossarm lies across the pole's heading; keep each wire on its own side of the road
      const flip = Math.cos(a.rot - b.rot) < 0 ? -1 : 1;
      for (const o of [-.65, .65]) {
        const p = toScreen(a.x - Math.sin(a.rot) * o, a.y + Math.cos(a.rot) * o, 6.35), q = toScreen(b.x - Math.sin(b.rot) * o * flip, b.y + Math.cos(b.rot) * o * flip, 6.35);
        c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 1; i <= 8; i++) { const t = i / 8; c.lineTo(U.lerp(p[0], q[0], t), U.lerp(p[1], q[1], t) + 4 * t * (1 - t) * 26 * k); } c.stroke();
      }
    }
  }
  /* a farmyard or roadside object (map.js OBJECTS; art models/farmyard.py as 'obj_' + kind): a soft shadow the size of
     its footprint, then the sprite turned to its heading; without the art, a plain brown mound */
  function drawObject(c, o, k) {
    const [sx, sy] = toScreen(o.x, o.y), T = MAP.OBJECTS[o.kind], rr = MAP.objRadius(o);
    if (!R.lit) objectShadow(c, o, k);
    if (drawProp(c, 'obj_' + o.kind, sx, sy, k, o.rot)) return;
    if (!T || !T.block) return;
    c.fillStyle = '#7a6040'; c.beginPath(); c.ellipse(sx, sy - 8 * k, rr * 20 * k, rr * 10 * k + 6 * k, 0, 0, U.TAU); c.fill();
  }
  function box(c, x0, y0, x1, y1, z0, z1, top, left, right) {
    const P = (x, y, z) => toScreen(x, y, z);
    // faces seen from the camera: +x side (right) and +y side (left)
    const f = (pts, col) => { c.fillStyle = col; c.beginPath(); pts.forEach(([x, y, z], i) => { const [sx, sy] = P(x, y, z); i ? c.lineTo(sx, sy) : c.moveTo(sx, sy); }); c.closePath(); c.fill(); };
    f([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], right);
    f([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], left);
    if (top) f([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], top);
  }
  /* a fighting position: the far half before the men in it, the near half after (so its parapet hides their legs);
     drawn faint while it is dug, with the holder's flag on a short pole once someone is in it */
  function drawPit(G, c, h, k, front) {
    const [sx, sy] = toScreen(h.x, h.y), a = h.built < 1 ? .35 + h.built * .45 : 1;
    if (a < 1) c.globalAlpha = a;
    if (!drawProp(c, h.prop, sx, sy, k, h.face, front ? 'front' : null) && !front) {
      c.fillStyle = '#8f8366'; c.beginPath(); c.ellipse(sx, sy, h.w / 2 * 31 * k, h.w / 2 * 15.5 * k, 0, 0, U.TAU); c.fill();
      c.fillStyle = '#2c2822'; c.beginPath(); c.ellipse(sx, sy, h.w / 3 * 31 * k, h.w / 3 * 15.5 * k, 0, 0, U.TAU); c.fill();
    }
    c.globalAlpha = 1;
    if (front) pitMarks(G, c, h, k, sx, sy);
    if (front && h.occ != null && !h.gun) {
      const o = G.byId.get(h.occ);
      if (o && !o.dead && FOG.shown(G, o)) {
        const bx = h.x - Math.cos(h.face) * h.w * .42, by = h.y - Math.sin(h.face) * h.w * .42;
        const [px, py] = toScreen(bx, by, .6), [qx, qy] = toScreen(bx, by, 2.4);
        c.strokeStyle = '#ddd'; c.lineWidth = 1.5 * k; c.beginPath(); c.moveTo(px, py); c.lineTo(qx, qy); c.stroke();
        c.fillStyle = TEAM[o.owner]; c.fillRect(qx, qy, 11 * k, 7 * k);
      }
    }
  }
  /* what a field work is for, over it: a bunker's conversion (red cross, wrench, MG) and the work on one; health
     for a while after it is hit */
  function pitMarks(G, c, h, k, sx, sy) {
    if (h.built < 1) return;
    const [ex, ey] = toScreen(h.x, h.y, h.roofed ? 3.2 : 2.2), r = 7 * k;
    const job = { medical: ['medical', '#e9e6da'], repair: ['repair', '#cfe9ff'], mg: ['mg', '#e9e6da'] }[h.role];
    if (job) { const d = Math.max(16, 20 * k); c.drawImage(badgeImg(job[0], job[1]), ex - d / 2, ey - d / 2, d, d); }
    if (h.converting) { const f = h.converting.t / DATA.BUNKER[h.converting.role].time; c.strokeStyle = '#5aa6ff'; c.lineWidth = 3 * k; c.beginPath(); c.arc(ex, ey, r * 1.5, -Math.PI / 2, -Math.PI / 2 + U.TAU * f); c.stroke(); }
    if (h.hp < h.maxHp * .98 && (h.cache || h.bunker || h.gun) && G.t - (h.hitT || -99) < 8) {
      const f = Math.max(0, h.hp / h.maxHp), w = h.w * 9 * k, [bx, by] = toScreen(h.x, h.y, (h.roofed ? 3.2 : 2.2) + 1.2);
      c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(bx - w / 2 - 1, by - 1, w + 2, 5 * k + 2);
      c.fillStyle = HEALTH_COL(f); c.fillRect(bx - w / 2, by, w * f, 5 * k);
    }
  }
  /* Farmhouses: the artkit sprites (art/scenery/, tools/build_scenery.py) in three stages: intact, 'damaged' under 60%
     health (roof holed, a breach in the end wall; still garrisonable), 'ruined' once collapsed (its rubble outline is the
     cover). Without the art the painted stand-in further down shows (or, without the materials, the flat one below). */
  const houseArt = h => h.art && R.lib[h.art] ? h.art : null;
  const houseState = h => h.dead ? 'ruined' : h.hp / h.maxHp < .6 ? 'damaged' : 'normal';
  function drawHouseFlag(c, h, k, ridge) {
    // occupied: the occupier's flag on the ridge (enemy flags only once the house has been seen)
    if (h.occ == null || !R.G) return;
    const o = R.G.byId.get(h.occ);
    if (o && !o.dead && FOG.shown(R.G, o)) {
      const [px, py] = toScreen(h.x, h.y, ridge), [qx, qy] = toScreen(h.x, h.y, ridge + 3.2);
      c.strokeStyle = '#ddd'; c.lineWidth = 1.5 * k; c.beginPath(); c.moveTo(px, py); c.lineTo(qx, qy); c.stroke();
      c.fillStyle = TEAM[o.owner]; c.fillRect(qx, qy, 15 * k, 10 * k);
    }
  }
  function drawHouseFlat(c, h, k) {
    const x0 = h.x - h.w / 2, x1 = h.x + h.w / 2, y0 = h.y - h.d / 2, y1 = h.y + h.d / 2, H = 4.2;
    const wall = h.wall === 'stone' ? ['#a89c84', '#8d8270'] : ['#d9c9a4', '#b9a884'];
    const [sx, sy] = toScreen(h.x, h.y); c.fillStyle = 'rgba(20,18,10,.3)'; c.beginPath(); c.ellipse(sx + 18 * k, sy + 8 * k, (h.w + h.d) * 17 * k, (h.w + h.d) * 7 * k, 0, 0, U.TAU); c.fill();
    box(c, x0, y0, x1, y1, 0, H, null, wall[1], wall[0]);
    // windows and a door
    const win = (x, y, z, face) => { const P2 = face === 'x' ? [[x, y - .5, z], [x, y + .5, z], [x, y + .5, z + 1.1], [x, y - .5, z + 1.1]] : [[x - .5, y, z], [x + .5, y, z], [x + .5, y, z + 1.1], [x - .5, y, z + 1.1]]; c.beginPath(); P2.forEach(([a, b, zz], i) => { const [px, py] = toScreen(a, b, zz); i ? c.lineTo(px, py) : c.moveTo(px, py); }); c.closePath(); c.fill(); };
    c.fillStyle = '#3c3428';
    for (let y = y0 + 1.6; y < y1 - .8; y += 2.6) win(x1 + .01, y, 2.2, 'x');
    for (let x = x0 + 1.6; x < x1 - .8; x += 2.6) win(x, y1 + .01, 2.2, 'y');
    // battle damage: scorched walls below 60%, a broken roof below 30%
    const hf = h.hp / h.maxHp;
    if (hf < .6) { c.fillStyle = `rgba(30,24,18,${(.6 - hf) * .9})`; const P2 = [[x1 + .02, y0, 0], [x1 + .02, y1, 0], [x1 + .02, y1, H], [x1 + .02, y0, H]]; c.beginPath(); P2.forEach(([a, b, z], i) => { const [px, py] = toScreen(a, b, z); i ? c.lineTo(px, py) : c.moveTo(px, py); }); c.closePath(); c.fill(); const P3 = [[x0, y1 + .02, 0], [x1, y1 + .02, 0], [x1, y1 + .02, H], [x0, y1 + .02, H]]; c.beginPath(); P3.forEach(([a, b, z], i) => { const [px, py] = toScreen(a, b, z); i ? c.lineTo(px, py) : c.moveTo(px, py); }); c.closePath(); c.fill(); }
    // gable roof along the long side
    const roof = h.roof === 'slate' ? ['#6f6a66', '#57524e', '#807a75'] : ['#b5643c', '#934c2c', '#c87850'];
    if (hf < .3) { roof[0] = '#3a2c22'; roof[2] = '#4a382a'; }
    const along = h.w >= h.d, ridge = H + 2.2;
    const P = (x, y, z) => toScreen(x, y, z);
    const poly = (pts, col) => { c.fillStyle = col; c.beginPath(); pts.forEach(([x, y, z], i) => { const [a, b] = P(x, y, z); i ? c.lineTo(a, b) : c.moveTo(a, b); }); c.closePath(); c.fill(); };
    if (along) {
      poly([[x1 + .3, y0 - .3, H], [x1 + .3, y1 + .3, H], [x1 + .3, h.y, ridge]], wall[0]);
      poly([[x0 - .3, h.y, ridge], [x1 + .3, h.y, ridge], [x1 + .3, y1 + .3, H], [x0 - .3, y1 + .3, H]], roof[0]);
      poly([[x0 - .3, y0 - .3, H], [x1 + .3, y0 - .3, H], [x1 + .3, h.y, ridge], [x0 - .3, h.y, ridge]], roof[2]);
    } else {
      poly([[x0 - .3, y1 + .3, H], [x1 + .3, y1 + .3, H], [h.x, y1 + .3, ridge]], wall[1]);
      poly([[h.x, y0 - .3, ridge], [h.x, y1 + .3, ridge], [x1 + .3, y1 + .3, H], [x1 + .3, y0 - .3, H]], roof[2]);
      poly([[x0 - .3, y0 - .3, H], [h.x, y0 - .3, ridge], [h.x, y1 + .3, ridge], [x0 - .3, y1 + .3, H]], roof[0]);
    }
    drawHouseFlag(c, h, k, ridge);
  }
  /* ---- farmhouses, painted: stucco or stone walls with dressed quoins or a plinth, shuttered windows, a plank door,
     terracotta or slate roofs; scorching and roof holes as the house is ground down. Each house is painted once into
     its own face atlas (repainted when its damage stage changes) and drawn as flat faces through the iso map. */
  const HOUSE_H = 4.2, RIDGE = 2.2;
  function houseFaces(h) {
    const along = h.w >= h.d, L = along ? h.w : h.d, D = along ? h.d : h.w, sl = Math.hypot(D / 2 + .3, RIDGE);
    return { along, L, D, sl, faces: [{ w: h.d, h: HOUSE_H }, { w: h.w, h: HOUSE_H }, { w: D + .6, h: RIDGE }, { w: L + .6, h: sl }, { w: L + .6, h: sl }] };
  }
  function houseStage(h) { const hf = h.hp / h.maxHp; return hf >= .6 ? 0 : Math.min(7, 1 + Math.floor((.6 - hf) * 12)); }
  function paintHouse(h, art) {
    const F = art.F, A = art.A, g = A.c.getContext('2d'), M = FPM, r = U.rng(h.id * 31 + 7), hf = h.hp / h.maxHp;
    const stone = h.wall === 'stone', wallMat = stone ? 'wall_stone' : 'wall_stucco';
    const shutterTint = ['#6f7d5c', '#7d6650', '#8c8a78', '#5f6f6a'][h.id % 4];
    g.clearRect(0, 0, A.c.width, A.c.height);
    const scorch = (rc, amt, n) => {                 // charred blotches over a face
      if (amt <= 0 || !R.mats.charred) return;
      const t = canvas(rc.w, rc.h), tg = t.getContext('2d');
      for (let i = 0; i < n; i++) {
        const x = r() * rc.w, y = rc.h * (.2 + r() * .9), rr = (1.2 + r() * 2.2) * M, gr = tg.createRadialGradient(x, y, 0, x, y, rr);
        gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(.55, 'rgba(0,0,0,.7)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); tg.fillStyle = gr; tg.fillRect(0, 0, rc.w, rc.h);
      }
      tg.globalCompositeOperation = 'source-in'; tg.beginPath(); tg.rect(0, 0, rc.w, rc.h); matFill(tg, 'charred', M);
      g.globalAlpha = Math.min(.9, amt); g.drawImage(t, rc.x, rc.y); g.globalAlpha = 1;
    };
    const rect = (x, y, w, hh) => { g.beginPath(); g.rect(x, y, w, hh); };
    // one wall face: Lu metres long, windows every 2.6 m on the upper floor, a door on the long front
    const wall = (rc, Lu, shade, door) => {
      g.save(); g.translate(rc.x, rc.y); rect(0, 0, rc.w, rc.h); g.clip();
      g.beginPath(); g.rect(0, 0, rc.w, rc.h); if (!matFill(g, wallMat, M)) { g.fillStyle = stone ? '#a89c84' : '#d9c9a4'; g.fill(); }
      // stucco: a dressed-stone plinth; stone: dressed quoins up both corners
      if (stone) for (let z = 0, i = 0; z < HOUSE_H; z += .42, i++) for (const x0 of [0, Lu - (i % 2 ? .45 : .7)]) { rect(x0 * M, (HOUSE_H - z - .42) * M, (i % 2 ? .45 : .7) * M, .42 * M); matFill(g, 'stone_dressed', M, 0, (i % 3) * 7); g.strokeStyle = 'rgba(60,50,38,.35)'; g.lineWidth = 1; g.stroke(); }
      else { rect(0, (HOUSE_H - .45) * M, Lu * M, .45 * M); matFill(g, 'stone_dressed', M); g.fillStyle = 'rgba(40,32,22,.25)'; g.fillRect(0, (HOUSE_H - .47) * M, Lu * M, 2); }
      // windows: dark opening, stone sill, a shutter each side
      for (let u = 1.6; u < Lu - .8; u += 2.6) {
        const x = (u - .5) * M, y = (HOUSE_H - 3.3) * M, w = M, hh = 1.1 * M;
        g.fillStyle = hf < .6 ? '#1c1712' : '#2e281f'; g.fillRect(x, y, w, hh);
        g.fillStyle = 'rgba(150,140,120,.35)'; g.fillRect(x + w / 2 - 1, y, 2, hh); g.fillRect(x, y + hh * .45, w, 2);
        rect(x - 3, y + hh, w + 6, .14 * M); matFill(g, 'stone_dressed', M);
        for (const sx of [x - .5 * M, x + w]) {
          if (hf < .3 && r() < .5) continue;               // blown off
          rect(sx, y, .5 * M, hh); if (matFill(g, 'shutter', M)) { g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = shutterTint; g.fill(); g.restore(); } else { g.fillStyle = shutterTint; g.fill(); }
          g.strokeStyle = 'rgba(30,26,20,.5)'; g.lineWidth = 1; g.strokeRect(sx + .5, y + .5, .5 * M - 1, hh - 1);
        }
      }
      if (door) {
        const x = (Lu / 2 - .6) * M, y = (HOUSE_H - 2.1) * M;
        g.fillStyle = 'rgba(60,50,38,.6)'; g.fillRect(x - 3, y - 3, 1.2 * M + 6, 2.1 * M + 3);
        rect(x, y, 1.2 * M, 2.1 * M); if (!matFill(g, 'timber', M)) { g.fillStyle = '#5a4430'; g.fill(); }
        g.fillStyle = 'rgba(20,16,10,.5)'; g.fillRect(x + .6 * M - 1, y, 2, 2.1 * M);
      }
      // light: shade the face turned from the sun, darken under the eaves and at the foot
      if (shade) { g.fillStyle = `rgba(20,16,10,${shade})`; g.fillRect(0, 0, rc.w, rc.h); }
      let gr = g.createLinearGradient(0, 0, 0, .6 * M); gr.addColorStop(0, 'rgba(20,14,8,.35)'); gr.addColorStop(1, 'rgba(20,14,8,0)'); g.fillStyle = gr; g.fillRect(0, 0, rc.w, .6 * M);
      gr = g.createLinearGradient(0, rc.h - .7 * M, 0, rc.h); gr.addColorStop(0, 'rgba(30,24,14,0)'); gr.addColorStop(1, 'rgba(30,24,14,.3)'); g.fillStyle = gr; g.fillRect(0, rc.h - .7 * M, rc.w, .7 * M);
      g.restore();
      scorch(rc, (.6 - hf) * 2.8, 3 + Math.round(Lu / 3));
    };
    wall(A.r[0], h.d, 0, !F.along);
    wall(A.r[1], h.w, .2, F.along);
    // gable: the wall material in a triangle
    { const rc = A.r[2], W = rc.w, Hh = rc.h; g.save(); g.translate(rc.x, rc.y); g.beginPath(); g.moveTo(0, Hh); g.lineTo(W, Hh); g.lineTo(W / 2, 0); g.closePath();
      if (!matFill(g, wallMat, M)) { g.fillStyle = stone ? '#a89c84' : '#d9c9a4'; g.fill(); }
      g.fillStyle = `rgba(20,16,10,${F.along ? 0 : .2})`; g.fill();
      g.globalCompositeOperation = 'source-atop'; const gr = g.createLinearGradient(0, Hh - .5 * M, 0, Hh); gr.addColorStop(0, 'rgba(20,14,8,0)'); gr.addColorStop(1, 'rgba(20,14,8,.3)'); g.fillStyle = gr; g.fillRect(0, 0, W, Hh);
      g.restore(); }
    // roof slopes: terracotta (or slate) courses along the ridge, a ridge cap, a dark eave line
    const roof = (rc, shade) => {
      g.save(); g.translate(rc.x, rc.y); rect(0, 0, rc.w, rc.h); g.clip();
      g.beginPath(); g.rect(0, 0, rc.w, rc.h);
      if (matFill(g, 'roof_tile', M)) { if (h.roof === 'slate') { g.globalCompositeOperation = 'saturation'; g.fillStyle = '#808080'; g.fill(); g.globalCompositeOperation = 'multiply'; g.fillStyle = '#8e8e96'; g.fill(); g.globalCompositeOperation = 'source-over'; } }
      else { g.fillStyle = h.roof === 'slate' ? '#6f6a66' : '#b5643c'; g.fill(); }
      g.fillStyle = 'rgba(70,40,24,.55)'; g.fillRect(0, 0, rc.w, .22 * M); g.fillStyle = 'rgba(255,230,200,.12)'; g.fillRect(0, .22 * M, rc.w, 2);
      g.fillStyle = 'rgba(20,12,6,.55)'; g.fillRect(0, rc.h - 3, rc.w, 3);
      if (shade) { g.fillStyle = `rgba(20,14,8,${shade})`; g.fillRect(0, 0, rc.w, rc.h); }
      if (hf < .3) {                                       // holes: the rafters show through
        for (let i = 0, n = 1 + Math.floor((.3 - hf) * 10); i < n; i++) {
          const cx = (.15 + r() * .7) * rc.w, cy = (.25 + r() * .55) * rc.h, rx = (.9 + r() * 1.1) * M, ry = (.6 + r() * .8) * M;
          g.beginPath(); for (let j = 0; j < 9; j++) { const a = j / 9 * U.TAU, q = .7 + r() * .45; g.lineTo(cx + Math.cos(a) * rx * q, cy + Math.sin(a) * ry * q); } g.closePath();
          g.fillStyle = '#16110c'; g.fill(); g.save(); g.clip();
          for (let x = cx - rx; x < cx + rx; x += .6 * M) { g.beginPath(); g.rect(x, 0, .14 * M, rc.h); if (!matFill(g, 'timber', M)) { g.fillStyle = '#4a3828'; g.fill(); } }
          g.restore();
        }
      }
      g.restore();
      scorch(rc, hf < .6 ? (.6 - hf) * 1.4 : 0, 3);
    };
    roof(A.r[3], F.along ? .14 : 0);
    roof(A.r[4], F.along ? 0 : .14);
    A.c._gv = (A.c._gv | 0) + 1;
  }
  function paintedHouse(h) {
    const st = houseStage(h); let art = R.mem.get(h);
    if (!art || !art.A) { const F = houseFaces(h); art = { F, A: atlas(F.faces), st: -1 }; R.mem.set(h, art); }
    if (art.st !== st) { art.st = st; paintHouse(h, art); }
    return art;
  }
  function drawHouse(c, h, k) {
    const art = houseArt(h);
    if (art) {
      const [nx, ny] = toScreen(h.x + h.w / 2, h.y + h.d / 2);      // the footprint's near corner, where artkit anchors a still
      ArtKit.drawStatic(c, R.lib, art, houseState(h), nx, ny, k);
      if (!h.dead) drawHouseFlag(c, h, k, 6.4);
      return;
    }
    if (!R.mats.wall_stucco || !R.mats.roof_tile) return drawHouseFlat(c, h, k);
    const x0 = h.x - h.w / 2, x1 = h.x + h.w / 2, y0 = h.y - h.d / 2, y1 = h.y + h.d / 2, H = HOUSE_H, ridge = H + RIDGE;
    const [sx, sy] = toScreen(h.x, h.y); c.fillStyle = 'rgba(20,18,10,.3)'; c.beginPath(); c.ellipse(sx + 18 * k, sy + 8 * k, (h.w + h.d) * 17 * k, (h.w + h.d) * 7 * k, 0, 0, U.TAU); c.fill();
    const { F, A } = paintedHouse(h), down = [0, 0, -1], s = F.sl, rz = -RIDGE / s;
    drawFace(c, A, A.r[0], [x1, y0, H], [0, 1, 0], down);
    drawFace(c, A, A.r[1], [x0, y1, H], [1, 0, 0], down);
    if (F.along) {
      const dy = (h.d / 2 + .3) / s;
      drawFace(c, A, A.r[2], [x1 + .3, y0 - .3, ridge], [0, 1, 0], down);
      drawFace(c, A, A.r[3], [x0 - .3, h.y, ridge], [1, 0, 0], [0, dy, rz]);
      drawFace(c, A, A.r[4], [x0 - .3, h.y, ridge], [1, 0, 0], [0, -dy, rz]);
    } else {
      const dx = (h.w / 2 + .3) / s;
      drawFace(c, A, A.r[2], [x0 - .3, y1 + .3, ridge], [1, 0, 0], down);
      drawFace(c, A, A.r[4], [h.x, y0 - .3, ridge], [0, 1, 0], [dx, 0, rz]);
      drawFace(c, A, A.r[3], [h.x, y0 - .3, ridge], [0, 1, 0], [-dx, 0, rz]);
    }
    // occupied: the occupier's flag on the ridge (enemy flags only once the house has been seen)
    drawHouseFlag(c, h, k, ridge);
  }
  /* Cover drawn from prop art, a piece at a time, each piece sorted by its own depth so a man behind a long wall is
     hidden by the bit in front of him and not by the whole line. Returns false when there is no art for this kind. */
  function coverKey(G, cv) {
    if (cv.kind === 'wire') { const side = cv.owner >= 0 && G.players[cv.owner] ? G.players[cv.owner].side : 'us'; return 'wire_' + side; }
    return { sandbags: 'sandbags', wall: 'wall', hedge: 'hedge', tanktrap: 'tanktrap_0' }[cv.kind] || null;
  }
  /* the shadow a line of cover throws on the ground, to the lower right like every other: without it the line floats */
  const COVER_SHADE = { sandbags: [20, 7, 5], wall: [24, 9, 6], hedge: [40, 14, 9], tanktrap: [18, 6, 4] };   // width, offset right, offset down
  function coverShadow(c, cv, k) {
    const S = COVER_SHADE[cv.kind]; if (!S) return;
    const [ax, ay] = toScreen(cv.ax, cv.ay), [bx, by] = toScreen(cv.bx, cv.by), dx = S[1] * k, dy = S[2] * k;
    c.strokeStyle = `rgba(20,24,10,${cv.built < 1 ? .12 : .26})`; c.lineWidth = S[0] * k; c.lineCap = 'butt';
    c.beginPath(); c.moveTo(ax + dx, ay + dy); c.lineTo(bx + dx, by + dy); c.stroke();
  }
  function coverPieces(G, c, cv, k, list) {
    const key = coverKey(G, cv); if (!key || !hasProp(key)) return false;
    const L = Math.hypot(cv.bx - cv.ax, cv.by - cv.ay), ang = Math.atan2(cv.by - cv.ay, cv.bx - cv.ax);
    const alpha = cv.built < 1 ? .35 + cv.built * .4 : 1;
    if (cv.kind === 'tanktrap') {                         // free-standing hedgehogs, about one per 2 m
      const n = Math.max(1, Math.round(L / 2));
      for (let i = 0; i < n; i++) {
        const t = (i + .5) / n, x = cv.ax + (cv.bx - cv.ax) * t, y = cv.ay + (cv.by - cv.ay) * t, v = 'tanktrap_' + ((cv.id * 7 + i) % 3);
        list.push({ d: x + y, f: () => { const [sx, sy] = toScreen(x, y); if (alpha < 1) c.globalAlpha = alpha; drawProp(c, v, sx, sy, k, 0); c.globalAlpha = 1; } });
      }
      return true;
    }
    const P = R.props[key], perPiece = cv.php && MAP.PIECE_M[cv.kind] === P.len, n = perPiece ? cv.php.length : Math.max(1, Math.round(L / P.len));
    const fi = ((Math.round((ang * 180 / Math.PI) / P.span * P.headings) % P.headings) + P.headings) % P.headings;
    // the pieces are cut for a line running along the frame's +x from 'first' to 'last'; when the frame shown points
    // the other way along this line (the same picture turned 180 degrees), the ends swap
    const flip = Math.cos(ang - fi * P.span / P.headings * Math.PI / 180) < 0;
    for (let i = 0; i < n; i++) {
      const t = (i + .5) / n, x = cv.ax + (cv.bx - cv.ax) * t, y = cv.ay + (cv.by - cv.ay) * t;
      const end = n === 1 ? 'solo' : i === 0 ? 'first' : i === n - 1 ? 'last' : null;
      const e2 = end === 'first' && flip ? 'last' : end === 'last' && flip ? 'first' : end;
      const kk = (i * 5 + cv.id) % 3 === 1 && hasProp(key + '_b') ? key + '_b' : key;   // a second version of the piece here and there
      const hpf = cv.php ? (perPiece ? cv.php[i] : cv.php[Math.min(cv.php.length - 1, Math.floor(t * cv.php.length))]) / cv.maxHp : 1;
      list.push({ d: x + y, f: () => { const [sx, sy] = toScreen(x, y); if (alpha < 1) c.globalAlpha = alpha; drawWornProp(c, kk, sx, sy, k, ang, e2, hpf, cv.id * 13 + i, cv.kind); c.globalAlpha = 1; } });
    }
    return true;
  }
  /* A cover piece as it wears: above 70% as built; below that it slumps (drawn squashed toward the ground, down to
     about half height near zero), with spilled bits beside it, and below MAP.WORN (where it drops a cover step) it
     also leans and shows a torn dark top. */
  function drawWornProp(c, key, sx, sy, k, ang, end, f, seed, kind) {
    if (f >= .7) { drawProp(c, key, sx, sy, k, ang, end); return; }
    const sq = .5 + .5 * Math.max(0, f) / .7, r = U.rng(seed + 1);
    c.save(); c.translate(sx, sy);
    if (f < MAP.WORN) c.rotate((r() - .5) * .12);
    c.scale(1 + (1 - sq) * .25, sq);
    drawProp(c, key, 0, 0, k, ang, end);
    c.restore();
    spill(c, kind, sx, sy, k, r, f < MAP.WORN ? 4 : 2, .9);
  }
  /* loose bits on the ground: spilled sandbags, tumbled stones, torn brush, scraps of wire or steel */
  const DEBRIS_COL = { sandbags: ['#8b7b57', '#76694a', '#9a8a63'], wall: ['#a39784', '#8e8370', '#b5aa96'], rubble: ['#9d917e', '#7f7464', '#b0a590'],
    hedge: ['#4f5c2c', '#3f4a24', '#6a5a3a'], wire: ['#4b4740', '#5a4a32'], tanktrap: ['#3e3e3a', '#55534c'], wreck: ['#2f2d2a', '#45403a'] };
  function spill(c, kind, sx, sy, k, r, n, spread) {
    const sp = kind === 'sandbags' ? R.sprites.bag : kind === 'wall' || kind === 'rubble' ? (R.sprites.rubble || R.sprites.stone) : null;
    const cols = DEBRIS_COL[kind] || DEBRIS_COL.rubble;
    for (let i = 0; i < n; i++) {
      const ox = (r() - .5) * 46 * spread * k, oy = (r() - .2) * 16 * spread * k, s2 = k * (.35 + r() * .3);
      if (sp) { c.drawImage(sp, sx + ox - 12 * s2, sy + oy - 8 * s2, 24 * s2, 15 * s2); continue; }
      c.fillStyle = cols[i % cols.length];
      if (kind === 'wire' || kind === 'tanktrap') { c.strokeStyle = cols[i % cols.length]; c.lineWidth = (kind === 'wire' ? 1.1 : 2.6) * k; c.beginPath(); c.moveTo(sx + ox - 6 * k, sy + oy); c.lineTo(sx + ox + 6 * k, sy + oy - (r() - .5) * 6 * k); c.stroke(); }
      else { c.beginPath(); c.ellipse(sx + ox, sy + oy, (4 + r() * 4) * k, (2.2 + r() * 2) * k, r() * 3, 0, U.TAU); c.fill(); }
    }
  }
  /* what is left where a piece was knocked out (MAP.breakCover): a low heap of its material, flat on the ground */
  function drawDebris(G, c, k, vis) {
    for (const d of G.map.debris || []) {
      if (!vis(d.x, d.y, 60)) continue;
      const [sx, sy] = toScreen(d.x, d.y), r = U.rng(d.seed + 7);
      c.fillStyle = 'rgba(40,34,24,.28)'; c.beginPath(); c.ellipse(sx, sy, 22 * k, 10 * k, 0, 0, U.TAU); c.fill();
      spill(c, d.kind, sx, sy, k, r, d.kind === 'hedge' ? 7 : 6, 1.2);
    }
  }
  /* blast scorch: soot thrown out in rays, strong at first, fading to a faint mark over a minute and a half; burnt-out
     vehicles sit in a bigger, lasting one */
  function drawScorch(G, c, k, vis) {
    const S = fxs().soot, put = (x, y, r, a) => { c.globalAlpha = a; c.drawImage(pick(S, x, y), x - r, y - r, 2 * r, 2 * r); };
    onGround(c, k, () => {
      for (const s of G.map.scorch || []) if (vis(s.x, s.y, 120)) put(s.x, s.y, s.r * 1.5, .72 * Math.max(.3, 1 - (G.t - s.t) / 90));
      for (const w of G.wrecks || []) if (vis(w.x, w.y, 160)) put(w.x, w.y, 5.2, .85 * Math.min(1, .3 + (G.t - w.t) / 6));
      c.globalAlpha = 1;
    });
  }
  function drawCover(c, cv, k) {
    const L = Math.hypot(cv.bx - cv.ax, cv.by - cv.ay);
    const a = cv.built < 1 ? .35 + cv.built * .4 : 1;
    if (a < 1) c.globalAlpha = a;
    if (cv.kind === 'sandbags' || cv.kind === 'wall') {
      const sp = cv.kind === 'wall' ? R.sprites.stone : R.sprites.bag, step = cv.kind === 'wall' ? .9 : .65, rows = cv.kind === 'wall' ? 2 : 2;
      const n = Math.max(1, Math.round(L / step));
      for (let r = 0; r < rows; r++) for (let i = 0; i <= n; i++) {
        if (r && i === n) continue;
        const t = (i + (r ? .5 : 0)) / n, x = cv.ax + (cv.bx - cv.ax) * t, y = cv.ay + (cv.by - cv.ay) * t;
        const [sx, sy] = toScreen(x, y, r * .35 + .05), s = k * (cv.kind === 'wall' ? .85 : .8);
        c.drawImage(sp, sx - 12 * s, sy - 9 * s, 24 * s, (cv.kind === 'wall' ? 16 : 14) * s);
      }
    } else if (cv.kind === 'hedge') {
      const n = Math.max(1, Math.round(L / 1.1));
      for (let i = 0; i <= n; i++) { const t = i / n, [sx, sy] = toScreen(cv.ax + (cv.bx - cv.ax) * t, cv.ay + (cv.by - cv.ay) * t); c.drawImage(R.sprites.hedge, sx - 18 * k, sy - 26 * k, 36 * k, 30 * k); }
    } else if (cv.kind === 'tanktrap') {
      const n = Math.max(1, Math.round(L / 1.6));
      for (let i = 0; i <= n; i++) { const t = i / n, [sx, sy] = toScreen(cv.ax + (cv.bx - cv.ax) * t, cv.ay + (cv.by - cv.ay) * t); c.drawImage(R.sprites.trap, sx - 15 * k, sy - 24 * k, 30 * k, 30 * k); }
    } else if (cv.kind === 'wire') {
      c.strokeStyle = 'rgba(70,64,56,.9)'; c.lineWidth = 1.2 * k;
      const n = Math.max(2, Math.round(L / .5));
      c.beginPath();
      for (let i = 0; i <= n; i++) { const t = i / n, [sx, sy] = toScreen(cv.ax + (cv.bx - cv.ax) * t, cv.ay + (cv.by - cv.ay) * t, .45 + Math.sin(i * 2.1) * .25); i ? c.lineTo(sx, sy) : c.moveTo(sx, sy); }
      c.stroke();
      for (let i = 0; i <= n; i += 3) { const t = i / n, [sx, sy] = toScreen(cv.ax + (cv.bx - cv.ax) * t, cv.ay + (cv.by - cv.ay) * t), [tx, ty] = toScreen(cv.ax + (cv.bx - cv.ax) * t, cv.ay + (cv.by - cv.ay) * t, 1); c.strokeStyle = '#5a4a32'; c.lineWidth = 2 * k; c.beginPath(); c.moveTo(sx, sy); c.lineTo(tx, ty); c.stroke(); }
    } else if (cv.kind === 'rubble') {
      const hs = cv.house != null && R.G && R.G.map.houses[cv.house];
      if (hs && houseArt(hs)) { if (a < 1) c.globalAlpha = 1; return; }   // a collapsed farmhouse: its ruin sprite shows the rubble
      const n = Math.max(1, Math.round(L / .7)), r = U.rng(cv.id * 7 + 3);
      for (let i = 0; i <= n; i++) { const t = i / n, j = r() - .5, [sx, sy] = toScreen(cv.ax + (cv.bx - cv.ax) * t + j * .5, cv.ay + (cv.by - cv.ay) * t - j * .5, r() * .5); const s2 = k * (.7 + r() * .5); c.globalAlpha = .9; c.drawImage(R.sprites.rubble || R.sprites.stone, sx - 12 * s2, sy - 9 * s2, 24 * s2, 16 * s2); }
      c.globalAlpha = 1;
    } else if (cv.kind === 'wreck') { /* drawn with its wreck */ }
    if (a < 1) c.globalAlpha = 1;
  }

  /* ---------------- player buildings: stand-ins until the buildings are modelled ---------------- */
  /* player buildings' walls, painted: plank huts tinted to the side's colour; the HQ faced with field stone */
  function buildingWalls(c, b, side, x0, y0, x1, y1, H, wallCol) {
    if (!R.mats.planks) return false;
    let art = R.mem.get(b);
    const key = side + ':' + b.w + ':' + b.d + ':' + H;
    if (!art || art.key !== key) {
      const A = atlas([{ w: b.d, h: H }, { w: b.w, h: H }]), g = A.c.getContext('2d'), mat = b.def.retreat ? 'field_wall' : 'planks';
      [[A.r[0], wallCol[1], 0], [A.r[1], wallCol[0], .18]].forEach(([rc, col, shade]) => {
        g.save(); g.translate(rc.x, rc.y); g.beginPath(); g.rect(0, 0, rc.w, rc.h); matFill(g, mat, FPM);
        g.globalCompositeOperation = 'multiply'; g.fillStyle = col; g.fill(); g.globalCompositeOperation = 'source-over';
        g.globalAlpha = .55; g.fillStyle = col; g.fill(); g.globalAlpha = 1;          // keep the side colour readable
        if (shade) { g.fillStyle = `rgba(20,16,10,${shade})`; g.fill(); }
        const gr = g.createLinearGradient(0, rc.h - .6 * FPM, 0, rc.h); gr.addColorStop(0, 'rgba(20,14,8,0)'); gr.addColorStop(1, 'rgba(20,14,8,.3)'); g.fillStyle = gr; g.fillRect(0, 0, rc.w, rc.h);
        g.restore();
      });
      A.c._gv = 1; art = { key, A }; R.mem.set(b, art);
    }
    drawFace(c, art.A, art.A.r[0], [x1, y0, H], [0, 1, 0], [0, 0, -1]);
    drawFace(c, art.A, art.A.r[1], [x0, y1, H], [1, 0, 0], [0, 0, -1]);
    return true;
  }
  /* Base buildings: the artkit sprites (art/bases/, tools/build_bases.py), drawn from the footprint's near corner like the
     farmhouses, with the flag in the owner's colour. Stages: build33 / build66 while going up, damaged under half health.
     Without the art the canvas stand-in below shows. */
  const baseArt = b => R.lib['base_' + b.defId] ? 'base_' + b.defId : null;
  const baseState = b => b.built < .5 ? 'build33' : b.built < 1 ? 'build66' : b.hp < b.maxHp * .5 ? 'damaged' : 'normal';
  function drawBuilding(G, c, b, k, ui) {
    const art = baseArt(b);
    if (art) { const [nx, ny] = toScreen(b.x + b.w / 2, b.y + b.d / 2); ArtKit.drawStatic(c, R.lib, art, baseState(b), nx, ny, k, 0, b.owner); return; }
    const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, y0 = b.y - b.d / 2, y1 = b.y + b.d / 2, side = G.players[b.owner].side;
    const H = (b.def.retreat ? 3.2 : 4.6) * Math.max(.08, b.built);
    const [sx, sy] = toScreen(b.x, b.y);
    c.fillStyle = 'rgba(15,15,10,.3)'; c.beginPath(); c.ellipse(sx + 20 * k, sy + 8 * k, (b.w + b.d) * 17 * k, (b.w + b.d) * 7 * k, 0, 0, U.TAU); c.fill();
    if (b.built < 1) {
      // scaffold: posts and rails rising with progress
      c.strokeStyle = '#8b6e45'; c.lineWidth = 2 * k;
      for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) { const [a1, b1] = toScreen(x, y), [a2, b2] = toScreen(x, y, 5); c.beginPath(); c.moveTo(a1, b1); c.lineTo(a2, b2); c.stroke(); }
      box(c, x0 + .4, y0 + .4, x1 - .4, y1 - .4, 0, H, null, side === 'us' ? '#6d6a55' : '#6a6458', side === 'us' ? '#86826a' : '#827b6c');
      for (let z = 1.5; z < 5; z += 1.5) { c.beginPath(); [[x0, y1], [x1, y1], [x1, y0]].forEach(([x, y], i) => { const [a2, b2] = toScreen(x, y, z); i ? c.lineTo(a2, b2) : c.moveTo(a2, b2); }); c.stroke(); }
      return;
    }
    const wall = side === 'us' ? ['#7c7a5e', '#94916f'] : ['#77705f', '#90897a'];
    if (b.def.retreat) {
      // HQ: dug-in command post, low and armoured, sandbags and a radio mast (reference board 08, item 9)
      box(c, x0, y0, x1, y1, 0, H, side === 'us' ? '#6a6c52' : '#5f5a4a', wall[0], wall[1]); buildingWalls(c, b, side, x0, y0, x1, y1, H, wall);
      box(c, b.x - 2.5, b.y - 2, b.x + 1.5, b.y + 2, H, H + .9, side === 'us' ? '#58593f' : '#4f4b3c', wall[0], wall[1]);
      for (let x = x0 + .6; x <= x1; x += .65) { const [px, py] = toScreen(x, y1 + .5, .25); c.drawImage(R.sprites.bag, px - 10 * k, py - 7 * k, 20 * k, 12 * k); }
      for (let y = y0 + .6; y <= y1; y += .65) { const [px, py] = toScreen(x1 + .5, y, .25); c.drawImage(R.sprites.bag, px - 10 * k, py - 7 * k, 20 * k, 12 * k); }
      const [m0x, m0y] = toScreen(x0 + 2, y0 + 2, H), [m1x, m1y] = toScreen(x0 + 2, y0 + 2, H + 7);
      c.strokeStyle = '#333'; c.lineWidth = 2 * k; c.beginPath(); c.moveTo(m0x, m0y); c.lineTo(m1x, m1y); c.stroke();
      c.fillStyle = '#555'; c.beginPath(); c.ellipse(m1x, m1y + 6 * k, 9 * k, 5 * k, -.4, 0, U.TAU); c.fill();
    } else {
      if (!buildingWalls(c, b, side, x0, y0, x1, y1, H, wall)) box(c, x0, y0, x1, y1, 0, H, null, wall[0], wall[1]);
      const roof = side === 'us' ? ['#58603e', '#6b7449'] : ['#5b5145', '#6e6253'];
      // corrugated barrel roof
      const n = 8;
      for (let i = 0; i < n; i++) {
        const a0 = i / n * Math.PI, a1 = (i + 1) / n * Math.PI, rr = b.d / 2;
        const pts = [[x0, b.y - Math.cos(a0) * rr, H + Math.sin(a0) * 2.2], [x1, b.y - Math.cos(a0) * rr, H + Math.sin(a0) * 2.2], [x1, b.y - Math.cos(a1) * rr, H + Math.sin(a1) * 2.2], [x0, b.y - Math.cos(a1) * rr, H + Math.sin(a1) * 2.2]];
        c.fillStyle = i < n / 2 ? roof[0] : roof[1];
        c.beginPath(); pts.forEach(([x, y, z], j) => { const [a, bb] = toScreen(x, y, z); j ? c.lineTo(a, bb) : c.moveTo(a, bb); }); c.closePath(); c.fill();
      }
      // big door on the +y face
      c.fillStyle = '#2f2b22'; c.beginPath(); [[b.x - 2, y1 + .02, 0], [b.x + 2, y1 + .02, 0], [b.x + 2, y1 + .02, 3.4], [b.x - 2, y1 + .02, 3.4]].forEach(([x, y, z], i) => { const [a, bb] = toScreen(x, y, z); i ? c.lineTo(a, bb) : c.moveTo(a, bb); }); c.closePath(); c.fill();
    }
    // team colour pennant
    const [px, py] = toScreen(x1, y1, H + .2), [qx, qy] = toScreen(x1, y1, H + 4);
    c.strokeStyle = '#ddd'; c.lineWidth = 1.5 * k; c.beginPath(); c.moveTo(px, py); c.lineTo(qx, qy); c.stroke();
    c.fillStyle = TEAM[b.owner]; c.fillRect(qx, qy, 14 * k, 9 * k);
  }

  /* ---------------- units ---------------- */
  const FULL = new Set(['rifleman', 'leader', 'lmg', 'sapper', 'flamethrower', 'sniper', 'assault_trooper', 'rocket_gunner']);
  function memOf(obj) { let m = R.mem.get(obj); if (!m) R.mem.set(obj, m = {}); return m; }
  function drawSquadParts(G, sq, k, list, shadows) {
    const pitH = sq.garrison != null && G.map.houses[sq.garrison] && G.map.houses[sq.garrison].pit ? G.map.houses[sq.garrison] : null;
    if (sq.garrison != null && (!pitH || pitH.roofed)) return;   // inside a house or a bunker: it shows the flag, muzzle flashes show at the windows
    const sink = pitH ? -.45 : 0;               // in a fighting position the men stand in the dug pit
    const side = G.players[sq.owner].side, alive = sq.models.filter(m => m.alive);
    const deployed = sq.crew && sq.crew.state !== 'packed';
    const lay = deployed ? G.layout && G.layout.weapons[side + '_' + sq.def.crewWeapon] : null;
    // weapon sprite
    if (sq.crew) {
      const cw = sq.def.crewWeapon;
      if (deployed) {
        const key = (sq.weaponSide || side) + '_' + cw, deg = sq.crew.heading * 180 / Math.PI, fireAge = G.t - (sq.cwFireT || -9);
        const clip = fireAge < .5 && R.lib[key] && R.lib[key].m.clips.fire ? 'fire' : 'idle';
        const fr = clip === 'fire' ? Math.min(R.lib[key].m.clips.fire.frames - 1, Math.floor(fireAge * R.lib[key].m.clips.fire.fps)) : 0;
        const [sx, sy] = toScreen(sq.crew.x, sq.crew.y, sink);
        if (!pitH) shadows.push(() => ArtKit.drawUnitShadow(R.ctx, R.lib, key, { clip, frame: fr, heading: deg }, sx, sy, k));
        list.push({ d: sq.crew.x + sq.crew.y, f: () => ArtKit.drawUnit(R.ctx, R.lib, key, { clip, frame: fr, heading: deg }, sx, sy, k) });
      } else if (sq.def.towed && alive.length) {
        // limbered gun pushed by the first two men
        const a = alive[0], b2 = alive[1] || alive[0], mx = (a.x + b2.x) / 2, my = (a.y + b2.y) / 2, h = sq.heading;
        const gx = mx + Math.cos(h) * 2.4, gy = my + Math.sin(h) * 2.4, key = (sq.weaponSide || side) + '_' + cw + '_limbered', deg = h * 180 / Math.PI;
        const mem = memOf(sq); mem.gd = (mem.gd || 0) + Math.hypot(gx - (mem.gx || gx), gy - (mem.gy || gy)); mem.gx = gx; mem.gy = gy;
        const lib = R.lib[key], fr = lib ? ArtKit.frameOf(lib.m, sq.moving ? 'move' : 'idle', G.t, mem.gd * PXM * k, k) : 0;
        const [sx, sy] = toScreen(gx, gy);
        shadows.push(() => ArtKit.drawUnitShadow(R.ctx, R.lib, key, { clip: sq.moving ? 'move' : 'idle', frame: fr, heading: deg }, sx, sy, k));
        list.push({ d: gx + gy, f: () => ArtKit.drawUnit(R.ctx, R.lib, key, { clip: sq.moving ? 'move' : 'idle', frame: fr, heading: deg }, sx, sy, k) });
      }
    }
    alive.forEach((m, idx) => {
      let key = side + '_' + m.sprite, crewUnit = null, rel = 0;
      if (deployed) {
        const slot = SIM.crewSlot(G, sq, idx); crewUnit = slot.unit; rel = slot.rel;
        key = crewUnit ? crewUnit : side + '_rifleman';
      } else if (sq.crew && sq.def.towed && idx < 2) key = side + '_pusher';
      const hop = m.vaultT > 0 ? Math.sin(Math.PI * (1 - m.vaultT / .6)) * .7 : 0;   // the vault: a short hop
      const [sx, sy] = toScreen(m.x, m.y, hop + sink);
      const lib = R.lib[key]; if (!lib) return;
      const mem = memOf(m);
      const full = FULL.has(key.slice(3));
      let pose = null, s = null;
      const aim = deployed && crewUnit ? sq.crew.heading + rel * Math.PI / 180 : (m.since < 3 ? m.aim : m.heading);
      if (full) pose = underFire(G, sq, m, lib, mem, aim, k) || UnitKit.troopPose(lib, mem, { x: m.x * PXM * k, y: m.y * PXM * k, aim, t: G.t, since: sq.retreating ? 99 : m.since, inside: false, id: m.i + sq.id }, k);   // retreating men run facing home, not back-pedalling
      else {
        const moving = m.vx > .4, clips = lib.m.clips;
        mem.d = (mem.d || 0) + (moving && mem.lx != null ? Math.min(2, Math.hypot(m.x - mem.lx, m.y - mem.ly)) : 0); mem.lx = m.x; mem.ly = m.y;
        let clip = moving && clips.walk ? 'walk' : 'idle';
        if (deployed && m.since < .6 && clips.fire) clip = 'fire';
        const fr = clip === 'walk' ? ArtKit.frameOf(lib.m, 'walk', G.t, mem.d * PXM * k, k) : clip === 'fire' ? Math.min(clips.fire.frames - 1, Math.floor(m.since * clips.fire.fps)) : ArtKit.frameOf(lib.m, 'idle', G.t + m.i * .37, null, k);
        s = { clip, frame: fr, heading: (deployed ? aim : m.heading) * 180 / Math.PI };
      }
      if (!pitH) shadows.push(() => { if (pose) ArtKit.drawUnitShadow(R.ctx, R.lib, key, { clip: pose.lc, frame: pose.lf, heading: aimDeg(lib, pose.lh) }, sx, sy, k); else ArtKit.drawUnitShadow(R.ctx, R.lib, key, s, sx, sy, k); });
      list.push({ d: m.x + m.y, f: () => { if (pose) UnitKit.drawFig(R.ctx, lib, pose, sx, sy, k); else ArtKit.drawUnit(R.ctx, R.lib, key, s, sx, sy, k); } });
    });
  }
  /* Suppression shown on the men (CoH3): pinned men, and suppressed men who have stopped, drop flat and fire from the
     ground; suppressed men on the move walk hunched. Clips from models/prone.py: drop (played backwards to get up),
     prone, prone_fire, crouch. Returns a figure pose, or null for the normal trooper pose. */
  function underFire(G, sq, m, lib, mem, aim, k) {
    const c = lib.m.clips; if (!c.prone) return null;
    const dt = mem.pt != null ? U.clamp(G.t - mem.pt, 0, .25) : 0; mem.pt = G.t;
    const st = sq.retreating || sq.garrison != null ? 0 : sq.suppState, moving = m.vx > .4;
    const down = st === 2 || (st === 1 && !moving), dur = c.drop.frames / c.drop.fps;
    mem.down = U.clamp((mem.down || 0) + (down ? dt : -dt) / dur, 0, 1);
    const H = a => UnitKit.head(a, lib);
    if (mem.down > 0) {
      if (mem.down < 1 || mem.lyH == null) mem.lyH = aim;               // he turns only while standing or dropping
      const h = H(mem.lyH);
      if (mem.down < 1) { const f = Math.min(c.drop.frames - 1, Math.floor(mem.down * c.drop.frames)); return { lc: 'drop', lf: f, lh: h, uc: 'drop', uf: f, uh: h }; }
      const F = c.prone_fire, win = F.loop ? F.frames / F.fps + .08 : (F.frames - 1) / F.fps;
      if (m.since >= 0 && m.since < win) {
        mem.lyH = aim; const f = F.loop ? Math.floor(m.since * F.fps) % F.frames : Math.min(F.frames - 1, 1 + Math.floor(m.since * F.fps));
        return { lc: 'prone_fire', lf: f, lh: H(aim), uc: 'prone_fire', uf: f, uh: H(aim) };
      }
      const f = ArtKit.frameOf(lib.m, 'prone', G.t + m.i * .41, null, k);
      return { lc: 'prone', lf: f, lh: h, uc: 'prone', uf: f, uh: h };
    }
    mem.lyH = null;
    if (st === 1 && moving && c.crouch) {
      mem.cd = (mem.cd || 0) + (mem.cx != null ? Math.min(2, Math.hypot(m.x - mem.cx, m.y - mem.cy)) : 0); mem.cx = m.x; mem.cy = m.y;
      const f = ArtKit.frameOf(lib.m, 'crouch', G.t, mem.cd * PXM * k, k), h = H(m.heading);
      return { lc: 'crouch', lf: f, lh: h, uc: 'crouch', uf: f, uh: h };
    }
    mem.cx = null; return null;
  }
  const aimDeg = (lib, h) => lib.m.heading_world_deg[h];
  function vehClip(G, v) { const lib = R.lib[v.def.art]; if (!lib) return null; const fireAge = v.fireT; const firing = fireAge < .45 && lib.m.clips.fire; return { lib, firing, fireAge }; }
  function vehDraw(G, v, k, shadowOnly) {
    const info = vehClip(G, v); if (!info) return;
    const { lib, firing, fireAge } = info, key = v.def.art, mem = memOf(v);
    const moving = v.speed > .2;
    const lower = moving ? 'move' : 'idle', lf = moving ? ArtKit.frameOf(lib.m, 'move', G.t, v.dist * PXM * k, k) : 0;
    const uc = firing ? 'fire' : lower, uf = firing ? Math.min(lib.m.clips.fire.frames - 1, Math.floor(fireAge * lib.m.clips.fire.fps)) : lf;
    const s = { clip: firing && !lib.m.layers.L ? 'fire' : lower, frame: firing && !lib.m.layers.L ? uf : lf, heading: v.heading * 180 / Math.PI, upperClip: uc, upperFrame: uf, upperHeading: v.turret * 180 / Math.PI };
    const [sx, sy] = toScreen(v.x, v.y);
    if (shadowOnly) ArtKit.drawUnitShadow(R.ctx, R.lib, key, s, sx, sy, k);
    else ArtKit.drawUnit(R.ctx, R.lib, key, s, sx, sy, k);
  }
  function drawVehicle(G, c, v, k) { vehDraw(G, v, k, false); }
  function drawVehicleShadow(G, c, v, k) { vehDraw(G, v, k, true); }
  /* a burnt-out vehicle: its sprite burnt and broken (FXART.wreck, once a wreck), bits blown off it lying round, flames
     for the first half minute, then a thinning column of black smoke */
  function drawWreck(G, c, w, k) {
    const mem = memOf(w), [sx, sy] = toScreen(w.x, w.y), age = G.t - w.t, S = fxs();
    if (mem.spr === undefined) mem.spr = FXART.wreck(R.lib, w.art, w);
    spill(c, 'wreck', sx, sy + 8 * k, k, U.rng(((w.x * 31 + w.y * 57) | 0) + 9), 9, 3.2);
    if (mem.spr) c.drawImage(mem.spr.c, sx - mem.spr.ax * k, sy - mem.spr.ay * k, mem.spr.c.width * k, mem.spr.c.height * k);
    else if (R.lib[w.art]) {
      const s = { clip: 'idle', frame: 0, heading: w.heading * 180 / Math.PI, upperHeading: w.turret * 180 / Math.PI };
      ArtKit.drawUnit(c, R.lib, w.art, s, sx, sy, k); c.globalCompositeOperation = 'multiply'; ArtKit.drawUnit(c, R.lib, w.art, s, sx, sy, k); c.globalCompositeOperation = 'source-over';
    }
    if (age < 90) for (let i = 0; i < 9; i++) {
      const u = G.t * .22 + i / 9, tt = u % 1, id = Math.floor(u) * 9 + i, wob = Math.sin(id * 12.9) * 5, [px, py] = toScreen(w.x + tt * 2.6, w.y - tt * 1.2, 1.2 + tt * 7.5);
      puff(c, S.smoke[Math.abs(id * 7) % S.smoke.length], px + wob * k, py, (11 + tt * 34) * k, Math.sin(id) * .5, 1.1 * Math.min(1, tt * 8) * (1 - tt) * (1 - age / 90));
    }
    if (age < 35) for (let i = 0; i < 5; i++) {
      const u = G.t * (1.5 + i * .13) + i * .37, tt = u % 1, id = Math.floor(u) * 5 + i, [px, py] = toScreen(w.x, w.y, 1 + tt * 1.3), r = (19 - 9 * tt) * k * (1 - age / 60);
      puff(c, S.fire[Math.abs(id * 3) % S.fire.length], px + (i - 2) * 7 * k + Math.sin(id * 7.7) * 4 * k, py, r, Math.sin(id * 3) * .8, Math.min(1, tt * 6) * (1 - tt) * 1.3);
    }
  }
  /* smoke clouds: overlapping soft billows that drift a little and swell with the cloud */
  function drawSmoke(G, c, k) {
    const S = fxs().white;
    for (const sm of G.map.smokes || []) {
      if (sm.r < .3) continue;
      const r = U.rng((sm.t0 * 1000) | 0), age = G.t - sm.t0;
      const P = Array.from({ length: 16 }, (_, i) => { const a = r() * U.TAU, d = Math.sqrt(r()) * sm.r * .75; return { i, x: Math.cos(a) * d, y: Math.sin(a) * d, z: .5 + r() * 2.2, s: r(), w: r() * U.TAU }; }).sort((a, b) => a.x + a.y - b.x - b.y);
      for (const p of P) {
        const drift = age * .08, [sx, sy] = toScreen(sm.x + p.x + drift, sm.y + p.y - drift, p.z + age * .03);
        puff(c, S[p.i % S.length], sx, sy, (sm.r * .62 + p.s * sm.r * .3) * 22 * k, Math.sin(age * .12 + p.w) * .4, .3 + .35 * (sm.r / sm.R));
      }
    }
  }
  /* an abandoned team weapon (its own sprite, unmanned) or a dropped special weapon (a small marker) */
  function drawDrop(G, c, d, k, ui) {
    const [sx, sy] = toScreen(d.x, d.y), hov = ui && ui.hoverDrop === d.id;
    if (d.kind === 'team') {
      const key = d.side + '_' + DATA.SQUADS[d.defId].crewWeapon;
      if (R.lib[key]) { ArtKit.drawUnitShadow(c, R.lib, key, { clip: 'idle', frame: 0, heading: d.heading * 180 / Math.PI }, sx, sy, k); ArtKit.drawUnit(c, R.lib, key, { clip: 'idle', frame: 0, heading: d.heading * 180 / Math.PI }, sx, sy, k); }
    } else {
      c.save(); c.translate(sx, sy); c.rotate(-.5); c.fillStyle = '#2d2a24'; c.fillRect(-11 * k, -1.5 * k, 22 * k, 3 * k); c.fillStyle = '#6b4f2e'; c.fillRect(-11 * k, -1.5 * k, 7 * k, 3 * k); c.restore();
    }
    // a pale ring so it reads as something to pick up
    c.strokeStyle = hov ? 'rgba(255,230,120,.95)' : 'rgba(230,220,180,.55)'; c.lineWidth = (hov ? 2 : 1.2) * k; c.setLineDash([4 * k, 3 * k]);
    c.beginPath(); c.ellipse(sx, sy, (d.kind === 'team' ? 26 : 14) * k, (d.kind === 'team' ? 13 : 7) * k, 0, 0, U.TAU); c.stroke(); c.setLineDash([]);
  }
  /* A mine: game-drawn marker (no artkit model yet). Anti-personnel a small pronged can, anti-tank a wide flat plate.
     Our own are ringed in our colour; an enemy mine our sweepers found has a red warning ring. Faded until it is armed. */
  function drawMine(G, c, q, k) {
    const [sx, sy] = toScreen(q.x, q.y), at = DATA.MINES[q.defId].kind === 'at', own = q.owner === FOG.view.slot;
    c.globalAlpha = q.built < 1 ? .45 : 1;
    const r = (at ? 9 : 6) * k;
    c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(sx + 1.5 * k, sy + 1.5 * k, r * 1.1, r * .55, 0, 0, U.TAU); c.fill();
    c.fillStyle = at ? '#5b5a3a' : '#6a6a62'; c.beginPath(); c.ellipse(sx, sy, r, r * .5, 0, 0, U.TAU); c.fill();
    c.fillStyle = at ? '#77764d' : '#8a8a80'; c.beginPath(); c.ellipse(sx, sy - 1.2 * k, r * .72, r * .36, 0, 0, U.TAU); c.fill();
    if (at) { c.fillStyle = '#3c3b26'; c.beginPath(); c.ellipse(sx, sy - 1.6 * k, r * .25, r * .13, 0, 0, U.TAU); c.fill(); }
    else { c.strokeStyle = '#3a3a34'; c.lineWidth = 1.2 * k; c.beginPath(); for (const dx of [-1.4, 0, 1.4]) { c.moveTo(sx + dx * k, sy - 1.2 * k); c.lineTo(sx + dx * k, sy - 4 * k); } c.stroke(); }
    c.globalAlpha = 1;
    const col = own ? (G.players[q.owner].side === 'us' ? 'rgba(90,166,255,.8)' : 'rgba(255,106,90,.8)') : 'rgba(255,60,40,.95)';
    c.strokeStyle = col; c.lineWidth = (own ? 1.2 : 2) * k; if (own) c.setLineDash([3 * k, 3 * k]);
    c.beginPath(); c.ellipse(sx, sy, r * 1.9, r * .95, 0, 0, U.TAU); c.stroke(); c.setLineDash([]);
    if (!own) { c.fillStyle = 'rgba(255,60,40,.95)'; c.font = `700 ${Math.round(11 * Math.max(.7, k))}px Inter, system-ui`; c.textAlign = 'center'; c.fillText('!', sx, sy - r - 4 * k); c.textAlign = 'left'; }
  }
  function drawCorpse(G, c, cp, k) {
    const key = cp.side + '_' + cp.sprite, lib = R.lib[key];
    const [sx, sy] = toScreen(cp.x, cp.y), age = Math.max(0, G.t - cp.t0);
    if (!lib || !lib.m.clips.die) { c.fillStyle = 'rgba(40,40,30,.5)'; c.beginPath(); c.ellipse(sx, sy, 6 * k, 3 * k, 0, 0, U.TAU); c.fill(); return; }
    const die = lib.m.clips.die, fr = Math.min(die.frames - 1, Math.floor(age * die.fps));
    if (age > 40) c.globalAlpha = Math.max(0, 1 - (age - 40) / 20);
    ArtKit.drawUnit(c, R.lib, key, { clip: 'die', frame: fr, heading: cp.heading * 180 / Math.PI }, sx, sy, k);
    c.globalAlpha = 1;
  }

  /* ---------------- shots and explosions ---------------- */
  function drawProjectiles(G, c, k) {
    for (const p of G.projectiles) {
      const t = U.clamp((G.t - p.t0) / Math.max(.01, (p.land || p.t1) - p.t0), 0, 1);
      const x = U.lerp(p.ax, p.x, t), y = U.lerp(p.ay, p.y, t), z = p.arc ? Math.sin(t * Math.PI) * Math.hypot(p.x - p.ax, p.y - p.ay) * p.arc * .5 : 1.2;
      const [sx, sy] = toScreen(x, y, z);
      if (p.kind === 'grenade') { c.fillStyle = '#222'; c.beginPath(); c.arc(sx, sy, 2.5 * k, 0, U.TAU); c.fill(); }
      else if (p.kind === 'mortar') { c.fillStyle = '#111'; c.beginPath(); c.arc(sx, sy, 2.2 * k, 0, U.TAU); c.fill(); }
      else { c.strokeStyle = p.kind === 'rocket' ? 'rgba(255,190,90,.95)' : 'rgba(255,240,180,.95)'; c.lineWidth = 2.5 * k; const [bx, by] = toScreen(x - (p.x - p.ax) * .04, y - (p.y - p.ay) * .04, z); c.beginPath(); c.moveTo(bx, by); c.lineTo(sx, sy); c.stroke(); }
    }
  }
  function drawFx(G, c, k) {
    for (const f of G.fx) {
      const age = G.t - f.t;
      if (f.kind === 'muzzle') {
        if (!FOG.shownNow(G, f.x, f.y)) continue;
        const [sx, sy] = toScreen(f.x, f.y, f.big ? 1.6 : 1.1); c.globalCompositeOperation = 'lighter';
        c.fillStyle = `rgba(255,210,120,${.9 * (1 - age / .15)})`; if (f.big) puff(c, pick(fxs().flash, f.t * 50, f.x), sx, sy, 24 * k, f.t * 9 % 6, 1 - age / .15); else { c.beginPath(); c.arc(sx, sy, 3.5 * k, 0, U.TAU); c.fill(); } c.globalCompositeOperation = 'source-over';
      } else if (f.kind === 'tracer' || f.kind === 'flame') {
        const [ax, ay] = toScreen(f.ax, f.ay, 1.1), [bx, by] = toScreen(f.bx, f.by, .9);
        c.strokeStyle = f.kind === 'flame' || f.flame ? `rgba(255,140,40,${.8 * (1 - age / f.life)})` : `rgba(255,230,150,${.7 * (1 - age / f.life)})`;
        c.lineWidth = (f.kind === 'flame' ? 5 : 1.4) * k; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke();
      } else if (f.kind === 'boom') {
        if (!FOG.shownNow(G, f.x, f.y)) continue;
        drawBoom(c, f, age, k);
      } else if (f.kind === 'chunks') {
        if (!FOG.shownNow(G, f.x, f.y)) continue;
        drawChunks(c, f, age, k);
      } else if (f.kind === 'order') {
        const [sx, sy] = toScreen(f.x, f.y), t = age / f.life; c.strokeStyle = f.col; c.globalAlpha = 1 - t; c.lineWidth = 2;
        c.beginPath(); c.ellipse(sx, sy, (14 - t * 8) * k, (7 - t * 4) * k, 0, 0, U.TAU); c.stroke(); c.globalAlpha = 1;
      } else if (f.kind === 'dirt') {
        const [sx, sy] = toScreen(f.x, f.y), t = age / f.life; c.fillStyle = `rgba(120,100,70,${.6 * (1 - t)})`; c.beginPath(); c.arc(sx, sy - t * 8 * k, 3 * k, 0, U.TAU); c.fill();
      } else if (f.kind === 'pen' || f.kind === 'bounce' || f.kind === 'spark') {
        const [sx, sy] = toScreen(f.x, f.y, 1.5), t = age / f.life; c.globalCompositeOperation = 'lighter';
        c.fillStyle = f.kind === 'pen' ? `rgba(255,120,40,${1 - t})` : `rgba(255,255,200,${1 - t})`; c.beginPath(); c.arc(sx, sy, (f.kind === 'pen' ? 16 : 7) * k * (1 + t), 0, U.TAU); c.fill(); c.globalCompositeOperation = 'source-over';
      }
    }
  }

  /* An explosion, in layers, all from its seed so every frame draws the same blast: a hard star of light for a tenth of
     a second, ragged fire that breaks up by half a second, earth thrown up in jets that fall back (shells, mortars,
     grenades, mines), dust rolling out low along the ground, clods and sparks on arcs, and a leaning column of smoke
     that billows, thins and blows away. A vehicle or building going up (src 'wreck') has more fire and blacker smoke,
     and no earth; a house coming down is mostly dust. */
  function drawBoom(c, f, age, k) {
    const s = f.big || 1, life = f.life || 2.6, r = U.rng(f.seed || ((f.x * 1000 + f.y * 7) | 0) + 1), A = fxs(), wreck = f.src === 'wreck', house = f.src === 'house', earth = f.src && !wreck && !house;
    const [sx, sy] = toScreen(f.x, f.y), S = s * k, out = t => 1 - Math.pow(1 - t, 3), one = L => L[r() * L.length | 0];
    // dust along the ground
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * U.TAU + r() * .7, d = 26 + r() * 22, im = one(A.dust), rot = (r() - .5) * .8, sz = 11 + r() * 8, end = 1.1 + r() * .9, t = age / end; if (t >= 1) continue;
      const e = out(t); puff(c, im, sx + Math.cos(a) * d * e * S, sy + (Math.sin(a) * d * .5 * e - 4 - 5 * e) * S, (sz + 15 * e) * S, rot, .8 * (1 - t) * Math.min(1, t * 12));
    }
    // smoke: a column leaning with the wind, the oldest puffs highest
    const n = wreck ? 12 : 9;
    for (let i = 0; i < n; i++) {
      const q = 1 - i / n, im = one(house || (!wreck && i % 3 === 2) ? A.dust : A.smoke), x0 = (r() - .5) * 20, sz = 12 + r() * 9, rot = (r() - .5) * .9, dl = .08 + r() * .22, end = life * (.6 + r() * .4), rise = (18 + 66 * q) * (.8 + r() * .4) * (wreck ? 1.25 : 1);
      const t = (age - dl) / (end - dl); if (t <= 0 || t >= 1) continue;
      const e = out(t); puff(c, im, sx + (x0 + (8 + 26 * q) * t) * S, sy - (8 + rise * e) * S, (sz * 1.2 + 26 * e) * S, rot + t * .3, .85 * Math.min(1, t * 9) * (1 - t * t));
    }
    // earth in jets, up fast and falling back
    const jet = one(A.fountain), lean = (r() - .5) * .25;
    if (earth && age < .95) {
      const t = age / .95, up = Math.sin(Math.PI * Math.min(1, .16 + t * .72)), h = 104 * up * S, w = (46 + 34 * t) * S;
      c.save(); c.translate(sx, sy + 3 * S); c.rotate(lean); c.globalAlpha = Math.min(1, 1.6 * (1 - t)); c.drawImage(jet, -w / 2, -h, w, h); c.restore(); c.globalAlpha = 1;
    }
    // fire
    for (let i = 0; i < (wreck ? 9 : 6); i++) {
      const im = one(A.fire), a = r() * U.TAU, d = 4 + r() * 13, sz = 11 + r() * 10, dl = r() * .07, end = (.28 + r() * .32) * (wreck ? 1.7 : 1), rot = r() * U.TAU, t = (age - dl) / end; if (t <= 0 || t >= 1) continue;
      const e = out(t); puff(c, im, sx + Math.cos(a) * d * (.5 + e) * S, sy + (Math.sin(a) * d * .55 * (.5 + e) - 9 - 20 * t) * S, (sz * .6 + sz * e) * S, rot, 1.5 * (1 - t));
    }
    // light: the star, and a glow on the ground round it
    const star = one(A.flash), turn = r() * U.TAU;
    if (age < .3) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = 1 - age / .3; c.drawImage(A.glow[0], sx - 84 * S, sy - 42 * S, 168 * S, 84 * S); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; }
    if (age < .11) { const t = age / .11; puff(c, star, sx, sy - 9 * S, (40 + 26 * t) * S, turn, 1.3 * (1 - t * .8)); }
    // clods and sparks on arcs
    if (age < 1.3) for (let i = 0; i < 18; i++) {
      const a = r() * U.TAU, v = 34 + r() * 70, up = 60 + r() * 90, sz = 1.6 + r() * r() * 4.2, t = age, z = up * t - 85 * t * t; if (z < 0) continue;
      const x = sx + Math.cos(a) * v * t * S, y = sy + Math.sin(a) * v * t * .5 * S - z * S, w = sz * S;
      c.fillStyle = i % 4 === 0 && age < .45 ? `rgba(255,190,90,${1 - age / .45})` : `rgba(${46 + i},${36 + i * .8 | 0},25,${Math.min(1, 2 * (1 - age / 1.3))})`;
      c.save(); c.translate(x, y); c.rotate(age * (i - 9)); c.fillRect(-w / 2, -w / 2, w, w * .7); c.restore();
    }
  }
  /* bits of a cover piece knocked off by a blast or a track: tumbling chunks in the piece's colours, thrown away from
     the blast, that land and stay a moment */
  function drawChunks(c, f, age, k) {
    const r = U.rng(f.seed || 1), cols = DEBRIS_COL[f.mat] || DEBRIS_COL.rubble, t = Math.min(age, .7), fade = 1 - Math.max(0, age - .7) / Math.max(.1, (f.life || 1.2) - .7);
    const [sx, sy] = toScreen(f.x, f.y, .5);
    for (let i = 0; i < (f.n || 5); i++) {
      const a = (f.from || 0) + (r() - .5) * 2.2, v = 1.5 + r() * 3.5, up = 3 + r() * 5;
      const z = Math.max(0, up * t - 9 * t * t);
      const wx = Math.cos(a) * v * t, wy = Math.sin(a) * v * t;
      const px = sx + (wx - wy) * PXM * k, py = sy + (wx + wy) * PXM * .5 * k - z * VZ * k;
      c.fillStyle = cols[i % cols.length]; c.globalAlpha = Math.max(0, fade);
      const w = (3 + r() * 4) * k; c.save(); c.translate(px, py); c.rotate(age * (r() * 10 - 5)); c.fillRect(-w / 2, -w / 3, w, w * .66); c.restore();
    }
    c.globalAlpha = 1;
  }

  /* ---------------- overlay: rings, decorators, orders, ghosts ---------------- */
  function drawOverlay(G, c, k, ui) {
    if (ui.cinematic) return;   // the main-menu backdrop: just the battlefield
    const sel = ui.selected;
    // selection rings and order lines
    for (const e of G.ents) {
      if (e.dead || !FOG.shown(G, e)) continue;
      const isSel = sel.has(e.id), hov = ui.hover === e.id;
      if (!isSel && !hov) continue;
      c.strokeStyle = e.owner === 0 ? 'rgba(90,220,255,.95)' : 'rgba(255,110,90,.95)'; c.lineWidth = 1.6 * k;
      if (!isSel) c.setLineDash([3 * k, 3 * k]);
      if (e.type === 'squad') for (const m of e.models) { if (!m.alive) continue; const [sx, sy] = toScreen(m.x, m.y); c.beginPath(); c.ellipse(sx, sy, 13 * k, 6.5 * k, 0, 0, U.TAU); c.stroke(); }
      else if (e.type === 'vehicle') { const [sx, sy] = toScreen(e.x, e.y); c.beginPath(); c.ellipse(sx, sy, e.def.length * 18 * k, e.def.length * 9 * k, 0, 0, U.TAU); c.stroke(); }
      else if (e.type === 'building') { c.beginPath(); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], i) => { const [sx, sy] = toScreen(e.x + a * e.w / 2, e.y + b * e.d / 2); i ? c.lineTo(sx, sy) : c.moveTo(sx, sy); }); c.closePath(); c.stroke(); }
      c.setLineDash([]);
      if (isSel && e.owner === 0) {
        // path
        if (e.path && e.path.length) {
          c.strokeStyle = e.order && e.order.type === 'attackMove' ? 'rgba(255,120,90,.6)' : e.retreating ? 'rgba(255,220,120,.6)' : 'rgba(150,230,255,.55)'; c.setLineDash([5 * k, 5 * k]); c.lineWidth = 1.5 * k;
          c.beginPath(); let [sx, sy] = toScreen(e.x, e.y); c.moveTo(sx, sy); for (const p of e.path) { [sx, sy] = toScreen(p.x, p.y); c.lineTo(sx, sy); } c.stroke(); c.setLineDash([]);
          const end = e.path[e.path.length - 1], [ex, ey] = toScreen(end.x, end.y); c.fillStyle = 'rgba(150,230,255,.8)'; c.beginPath(); c.ellipse(ex, ey, 5 * k, 2.5 * k, 0, 0, U.TAU); c.fill();
        }
        // shift-queued waypoints: a fainter line on from the current destination, a dot at each stop
        if (e.type !== 'building' && e.queue && e.queue.length) {
          const from = e.path && e.path.length ? e.path[e.path.length - 1] : e;
          c.strokeStyle = 'rgba(184,240,255,.4)'; c.setLineDash([3 * k, 5 * k]); c.lineWidth = 1.3 * k;
          c.beginPath(); let [qx, qy] = toScreen(from.x, from.y); c.moveTo(qx, qy); for (const q of e.queue) { [qx, qy] = toScreen(q.x, q.y); c.lineTo(qx, qy); } c.stroke(); c.setLineDash([]);
          c.fillStyle = 'rgba(184,240,255,.7)'; for (const q of e.queue) { const [px, py] = toScreen(q.x, q.y); c.beginPath(); c.ellipse(px, py, 4 * k, 2 * k, 0, 0, U.TAU); c.fill(); }
        }
        if (e.type === 'building') { const [rx, ry] = toScreen(e.rally.x, e.rally.y), [tx, ty] = toScreen(e.rally.x, e.rally.y, 2.2); c.strokeStyle = '#ddd'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(rx, ry); c.lineTo(tx, ty); c.stroke(); c.fillStyle = '#5ad6ff'; c.fillRect(tx, ty, 11 * k, 7 * k); }
        // team weapon firing arc
        if (e.type === 'squad' && e.crew && e.crew.state !== 'packed') {
          const w = SIM.weaponOf(e); if (w && w.arc) {
            const half = w.arc / 2 * Math.PI / 180;
            c.strokeStyle = 'rgba(255,214,70,.85)'; c.lineWidth = 2 * k;
            for (const s of [-1, 1]) { const a = e.crew.heading + s * half, [ax, ay] = toScreen(e.crew.x, e.crew.y), [bx, by] = toScreen(e.crew.x + Math.cos(a) * w.rng[2], e.crew.y + Math.sin(a) * w.rng[2]); c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); }
          }
        }
        if (e.order && e.order.type === 'build' && e.buildAt) { const [bx, by] = toScreen(e.buildAt.x, e.buildAt.y); c.strokeStyle = 'rgba(120,255,140,.5)'; c.setLineDash([3, 4]); const [sx, sy] = toScreen(e.x, e.y); c.beginPath(); c.moveTo(sx, sy); c.lineTo(bx, by); c.stroke(); c.setLineDash([]); }
      }
    }
    // move cover preview dots
    if (ui.coverPreview) for (const d of ui.coverPreview) { const [sx, sy] = toScreen(d.x, d.y); const q = Math.max(.8, k); c.fillStyle = 'rgba(8,10,12,.85)'; c.beginPath(); c.ellipse(sx, sy, 8 * q, 4.4 * q, 0, 0, U.TAU); c.fill(); c.fillStyle = DATA.COVER[d.cover].colour; c.beginPath(); c.ellipse(sx, sy, 6 * q, 3 * q, 0, 0, U.TAU); c.fill(); }
    // placement ghosts
    if (ui.ghost) drawGhost(G, c, k, ui.ghost);
    // decorators
    for (const e of G.ents) {
      if (e.dead || !FOG.shown(G, e)) continue;
      drawDecorator(G, c, e, k, sel.has(e.id), ui);
    }
    // point icons
    for (const p of G.map.points) {
      const [sx, sy] = toScreen(p.x, p.y, 8.5); if (sx < -40 || sx > R.W + 40 || sy < -40 || sy > R.H + 40) continue;
      pointIcon(c, p, sx, sy, 1, ui.hoverPoint === p.id ? G : null);
    }
  }
  /* A capture point: a coin in its owner's colour with what it gives on it (the shells and the can are the ones beside
     your munitions and fuel), victory points bigger with a star. A ring round it fills while it is being taken. */
  function pointImg(type, owner, big, cut) {
    const q = big ? inkScale() : 3, key = 'point:' + type + owner + big + cut + q; if (R.sprites[key]) return R.sprites[key];
    const r = type === 'victory' ? 16 : 12.5, n = 40, c = canvas(n * q, n * q), g = c.getContext('2d'); g.scale(q, q); g.translate(n / 2, n / 2);
    g.fillStyle = 'rgba(8,10,12,.92)'; g.beginPath(); g.arc(0, 0, r + 2.4, 0, U.TAU); g.fill();
    g.fillStyle = owner < 0 ? '#e9e6da' : cut ? '#2a3034' : PLATE[owner]; g.beginPath(); g.arc(0, 0, r, 0, U.TAU); g.fill();
    if (owner >= 0) { g.strokeStyle = cut ? TEAM[owner] : 'rgba(255,255,255,.55)'; g.lineWidth = cut ? 2 : 1.3; if (cut) g.setLineDash([4, 3]); g.beginPath(); g.arc(0, 0, r - .8, 0, U.TAU); g.stroke(); g.setLineDash([]); }
    const name = type === 'munitions' ? 'mu' : type === 'fuel' ? 'fu' : type === 'victory' ? 'victory' : 'strategic', i = r * 1.36;
    g.imageSmoothingQuality = 'high'; g.drawImage(ICON.get(name, 40 * q, owner < 0 ? '#23292c' : cut ? '#aab0ae' : '#fff'), -i / 2, -i / 2, i, i);
    return R.sprites[key] = c;
  }
  function pointIcon(c, p, sx, sy, s, G) {
    const m = R.G && R.G.map, cut = !!(p.owner >= 0 && m && m.sectors[p.sector] && !m.sectors[p.sector].supplied), big = s >= 1;
    const img = pointImg(p.type, p.owner, big, cut), r = (p.type === 'victory' ? 16 : 12.5) * s;
    c.drawImage(img, sx - 20 * s, sy - 20 * s, 40 * s, 40 * s);
    // being taken (or taken back): the ring fills with the capturer's colour, or drains from the owner's
    const taking = p.owner < 0 && p.cap > 0 && p.capSide >= 0, losing = p.owner >= 0 && p.cap < 1;
    if (taking || losing) {
      c.lineWidth = 5 * s; c.strokeStyle = 'rgba(8,10,12,.92)'; c.beginPath(); c.arc(sx, sy, r + 3.4 * s, 0, U.TAU); c.stroke();
      c.lineWidth = 3.4 * s; c.strokeStyle = TEAM[taking ? p.capSide : p.owner]; c.beginPath(); c.arc(sx, sy, r + 3.4 * s, -Math.PI / 2, -Math.PI / 2 + U.TAU * U.clamp(p.cap, 0, 1)); c.stroke();
    }
    // a resource cache stands on it (it can't be taken while it does); held but cut off from supply: a broken link and the words
    if (p.locked && s > .7) c.drawImage(badgeImg('lock', '#e6c07a'), sx + r * .45, sy + r * .3, 18 * s, 18 * s);
    if (cut) {
      if (s > .7) c.drawImage(badgeImg('nolink', '#ff6a55'), sx - r * .45 - 18 * s, sy + r * .3, 18 * s, 18 * s);
      if (big) tag(c, 'NO INCOME', sx, sy + r + 7, '#ffb7ac');
    }
    if (G) {
      const ch = p.locked ? G.map.houses[p.cache] : null, kk = ch ? 1 + DATA.DEFENCES[ch.defId].bonus : 1, v0 = DATA.ECON.point[p.type], v = { mu: Math.round(v0.mu * kk * 10) / 10, fu: Math.round(v0.fu * kk * 10) / 10 };
      const pay = (v.mu ? '+' + v.mu + ' munitions ' : '') + (v.fu ? '+' + v.fu + ' fuel' : '') + (ch ? ' (cache: +50%, can\'t be captured)' : '');
      const txt = cut ? 'Cut off from supply: no income (' + pay.trim() + ' when connected)' + (p.type === 'victory' ? '  victory point still counts' : '') : pay + (p.type === 'victory' ? '  victory point' : '');
      c.font = '600 13px Inter, system-ui, sans-serif'; const w = c.measureText(txt).width;
      c.fillStyle = 'rgba(12,16,19,.92)'; c.fillRect(sx + r + 6, sy - 11, w + 14, 22); c.fillStyle = '#f4f1e6'; c.fillText(txt, sx + r + 13, sy + 4.5);
    }
  }
  function star(c, x, y, r) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * .45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } c.closePath(); c.fill(); }
  R.star = star; R.pointIcon = pointIcon;
  function drawDecorator(G, c, e, k, selected, ui) {
    let x, y, z;
    if (e.type === 'squad') { const al = e.models.filter(m => m.alive); if (!al.length) return; x = al.reduce((a, m) => a + m.x, 0) / al.length; y = al.reduce((a, m) => a + m.y, 0) / al.length; const h = e.garrison != null ? SIM.houseOf(G, e) : null; z = h && !h.pit ? 9.5 : h ? 4.2 : 3.4; }
    else if (e.type === 'vehicle') { x = e.x; y = e.y; z = 4.6; }
    else { x = e.x - e.w / 2; y = e.y - e.d / 2; z = 7.5; }
    let [sx, sy] = toScreen(x, y, z);
    if (sx < -40 || sx > R.W + 40 || sy < -60 || sy > R.H + 40) return;
    const s = U.clamp(.72 + k * .4, .8, 1), squad = e.type === 'squad', building = e.type === 'building', hov = ui.hover === e.id;
    const f = healthOf(e), raising = building && e.built < 1, own = e.owner === 0;
    sy -= 4 * s;
    const im = plate(e.def.glyph || 'infantry', e.owner, raising ? 'build' : selected ? 'sel' : 'n');
    c.drawImage(im, sx - im._w / 2 * s, sy - im._h / 2 * s, im._w * s, im._h * s);
    // health under the plate: men as blocks. A building at full health needs no bar
    const by = sy + (MH / 2 + 3.5) * s, bh = 4.5 * s; let ty = by + bh + 4;
    const n = squad ? e.models.filter(m => m.alive).length : 0;
    if (!building || f < .995 || selected) healthBar(c, sx, by, MW * s, bh, f, squad ? e.maxModels : 0, n, raising ? '#7fc4ff' : null); else ty = by;
    // veterancy on the top edge, control group on the top left corner
    if (e.vet) for (let i = 0; i < e.vet; i++) { const vx = sx + (i - (e.vet - 1) / 2) * 10.5 * s, vy = sy - (MH / 2 + 3) * s; c.fillStyle = 'rgba(8,10,12,.92)'; star(c, vx, vy, 7.2 * s); c.fillStyle = '#ffd34d'; star(c, vx, vy, 5 * s); }
    if (own && ui.groupOf) { const g = ui.groupOf(e.id); if (g) { const gx = sx - (MW / 2 + 3) * s, gy = sy - (MH / 2 + 2) * s; c.fillStyle = 'rgba(8,10,12,.95)'; c.fillRect(gx - 6.5, gy - 7, 13, 14); c.fillStyle = '#fff'; c.font = '800 12px Inter, system-ui, sans-serif'; c.textAlign = 'center'; c.fillText(g, gx, gy + 4.3); c.textAlign = 'left'; } }
    // one big badge on the right for what is happening to it, smaller ones under the bar for what it is doing
    const mem = memOf(e), st = squadState(e); if (mem.st !== st) { mem.st = st; mem.stT = G.t; }
    const words = hov || (selected && ui.selected.size <= 3) || (st && G.t - mem.stT < 3);
    const small = [], round = (name, fill, prog, word) => small.push([name, fill, prog, word]);
    if (squad) {
      const cov = COMBAT.squadCover(G, e);
      if (cov !== 'none') c.drawImage(coverImg(cov), sx - (MW / 2 + 11) * s, sy - 5 * s, 14.4 * s, 16.2 * s);
      if (st) { const r = 11 * s * (st === 'pinned' ? 1 + Math.sin(G.t * 7) * .1 : 1); c.drawImage(badgeImg(st, STATE[st].fill), sx + (MW / 2 + 3) * s - r, sy - (MH / 2 - 1) * s - r, r * 2, r * 2); }
      if (!e.retreating && !e.suppState && e.supp > .03) { suppMeter(c, e.supp, e.suppState, sx, by + bh + 2.5, MW * s); ty += 5; }
      if (e.crew && (e.crew.state === 'setting' || e.crew.state === 'tearing')) round('setup', '#ffd34d', 1 - e.crew.t / (SIM.weaponOf(e).setup || 2.5), e.crew.state === 'setting' ? 'SETTING UP' : 'PACKING UP');
      if (e.building) round(e.order.type === 'repair' ? 'repair' : 'build', '#cfe9ff', null, e.order.type === 'repair' ? 'REPAIRING' : 'BUILDING');
      if (e.camo) round('camo', '#a9dd8c', null, 'HIDDEN');
    } else if (e.type === 'vehicle' && e.crit) {
      if (e.crit.engine) round('engine', e.crit.engine === 2 ? '#ff5f4d' : '#ffb03a', null, e.crit.engine === 2 ? 'IMMOBILISED' : 'ENGINE DAMAGED');
      if (e.crit.gun) round('gunout', '#ff5f4d', null, 'GUN DESTROYED');
      if (e.crit.shockT > G.t) round('shock', '#ffd34d', null, 'CREW SHOCKED');
    }
    if (own && e.upgrading && e.upgrading.total) round('upgrade', '#8fd8ff', e.upgrading.t / e.upgrading.total, 'UPGRADING');
    if (own && e.converting) round('medical', '#e9e6da', e.converting.t / e.converting.total, 'CONVERTING');
    if (own && e.holdFire) round('holdFire', '#e9e6da', null, 'HOLD FIRE');
    if (small.length) {
      const d = 17 * s, x0 = sx - (small.length - 1) * (d + 2) / 2;
      small.forEach(([name, fill, prog], i) => {
        const cx = x0 + i * (d + 2), cy = ty + d / 2; c.drawImage(badgeImg(name, fill), cx - d / 2, cy - d / 2, d, d);
        if (prog != null) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, d / 2 - .6, -Math.PI / 2, -Math.PI / 2 + U.TAU * U.clamp(prog, 0, 1)); c.stroke(); }
      });
      ty += d + 2;
    }
    if (words) { if (st) { tag(c, STATE[st].label, sx, ty, STATE[st].col); ty += 16; } for (const q of small) { tag(c, q[3], sx, ty, '#e9e6da'); ty += 16; } }
  }
  /* ---- squad states: retreating, pinned, suppressed. One look for each, used on the field, the icon and the HUD ---- */
  const STATE = {
    retreat: { label: 'RETREATING', col: '#ffd66a', fill: '#ffd34d', ground: 'rgba(255,207,90,' },
    pinned: { label: 'PINNED', col: '#ff8a7a', fill: '#ff5240', ground: 'rgba(235,60,40,' },
    suppressed: { label: 'SUPPRESSED', col: '#ffc070', fill: '#ff9c33', ground: 'rgba(240,138,36,' },
  };
  const squadState = e => e.type !== 'squad' ? null : e.retreating ? 'retreat' : e.suppState === 2 ? 'pinned' : e.suppState === 1 ? 'suppressed' : null;
  R.squadState = squadState; R.STATE = STATE;
  /* the state's badge as an image for the HUD (roster tiles, unit card): the same symbols and colours as on the field */
  const badgeURLs = {};
  R.badgeURL = st => badgeURLs[st] || (badgeURLs[st] = (() => { const cv = canvas(66, 66), g = cv.getContext('2d'); g.fillStyle = '#080a0c'; g.beginPath(); g.arc(33, 33, 32, 0, 7); g.fill(); g.fillStyle = STATE[st].fill; g.beginPath(); g.arc(33, 33, 27, 0, 7); g.fill(); g.drawImage(ICON.get(st, 80, '#14181a'), 13, 13, 40, 40); return cv.toDataURL(); })());
  /* suppression meter: fills with the squad's suppression; ticks where it becomes suppressed and where it is pinned */
  function suppMeter(c, v, state, x, y, w = 28) {
    const h = 3, f = Math.min(1, v / DATA.SUPP.cap);
    c.fillStyle = 'rgba(10,10,8,.85)'; c.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2);
    c.fillStyle = state === 2 ? STATE.pinned.fill : state === 1 ? STATE.suppressed.fill : '#c9a865'; c.fillRect(x - w / 2, y, w * f, h);
    c.fillStyle = '#f3efe4'; for (const th of [DATA.SUPP.suppressed, DATA.SUPP.pinned]) c.fillRect(x - w / 2 + w * th / DATA.SUPP.cap - .5, y - 1, 1, h + 2);
  }
  /* on the ground under the men: a red patch while pinned (as in CoH, the ground round a pinned squad turns red), a
     softer orange one while suppressed; and for the viewing side's retreating squads the way home, in gold, selected
     or not, with chevrons pointing along it */
  function drawSquadStates(G, c, k) {
    for (const e of G.ents) {
      if (e.dead || e.type !== 'squad' || !FOG.shown(G, e)) continue;
      const st = squadState(e); if (!st) continue;
      if (st !== 'retreat') {
        const a = st === 'pinned' ? .42 + Math.sin(G.t * 7) * .1 : .3;
        c.fillStyle = STATE[st].ground + a + ')';
        for (const m of e.models) { if (!m.alive) continue; const [sx, sy] = toScreen(m.x, m.y); c.beginPath(); c.ellipse(sx, sy, 18 * k, 9 * k, 0, 0, U.TAU); c.fill(); }
        continue;
      }
      if (!(FOG.view.all || e.owner === FOG.view.slot) || !e.path || !e.path.length) continue;
      const pts = [[e.x, e.y], ...e.path.map(p => [p.x, p.y])].map(([x, y]) => toScreen(x, y));
      c.strokeStyle = 'rgba(255,207,90,.55)'; c.lineWidth = 2.2 * k; c.setLineDash([7 * k, 6 * k]); c.lineDashOffset = -G.t * 14 * k;
      c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); c.setLineDash([]); c.lineDashOffset = 0;
      // a chevron every ~6 m along the way
      c.strokeStyle = 'rgba(255,214,106,.9)'; c.lineWidth = 2 * k; let acc = 0;
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1], [bx, by] = pts[i], L = Math.hypot(bx - ax, by - ay); if (L < 1e-3) continue;
        const ux = (bx - ax) / L, uy = (by - ay) / L, step = 6 * 22 * k;
        for (let d = step - acc; d < L; d += step) {
          const px = ax + ux * d, py = ay + uy * d, q = 5 * k;
          c.beginPath(); c.moveTo(px - ux * q - uy * q, py - uy * q + ux * q); c.lineTo(px, py); c.lineTo(px - ux * q + uy * q, py - uy * q - ux * q); c.stroke();
        }
        acc = (acc + L) % step;
      }
    }
  }
  /* a small label under a marker */
  function tag(c, text, x, y, col) {
    c.font = '800 11px Inter, system-ui, sans-serif'; const tw = c.measureText(text).width;
    c.fillStyle = 'rgba(8,10,12,.88)'; c.fillRect(x - tw / 2 - 5, y, tw + 10, 15);
    c.fillStyle = col; c.textAlign = 'center'; c.fillText(text, x, y + 11.4); c.textAlign = 'left';
  }
  function drawGhost(G, c, k, g) {
    if (g.kind === 'building') {
      const def = DATA.BUILDINGS[g.id], ok = !g.err;
      c.fillStyle = ok ? 'rgba(90,220,140,.25)' : 'rgba(255,80,60,.25)'; c.strokeStyle = ok ? '#6f6' : '#f55'; c.lineWidth = 2;
      c.beginPath(); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], i) => { const [sx, sy] = toScreen(g.x + a * def.size[0] / 2, g.y + b * def.size[1] / 2); i ? c.lineTo(sx, sy) : c.moveTo(sx, sy); }); c.closePath(); c.fill(); c.stroke();
      // the finished building itself, see-through, so the player sees what goes where (the same sprite the game draws)
      if (R.lib['base_' + g.id]) { const [nx, ny] = toScreen(g.x + def.size[0] / 2, g.y + def.size[1] / 2); c.globalAlpha = ok ? .6 : .35; ArtKit.drawStatic(c, R.lib, 'base_' + g.id, 'normal', nx, ny, k, 0, 0); c.globalAlpha = 1; }
      if (g.err) { const [sx, sy] = toScreen(g.x, g.y, 2); c.fillStyle = '#fbb'; c.font = '600 13px Inter'; c.textAlign = 'center'; c.fillText(g.err, sx, sy); c.textAlign = 'left'; }
    } else if (g.kind === 'pit') {
      const ok = !g.err, [sx, sy] = toScreen(g.x, g.y);
      c.globalAlpha = .55; drawProp(c, g.art, sx, sy, k, g.face || 0); drawProp(c, g.art, sx, sy, k, g.face || 0, 'front'); c.globalAlpha = 1;
      c.strokeStyle = ok ? '#6f6' : '#f55'; c.lineWidth = 2; c.beginPath(); c.ellipse(sx, sy, g.r * 31 * k, g.r * 15.5 * k, 0, 0, U.TAU); c.stroke();
      if (g.err) { c.fillStyle = '#fbb'; c.font = '600 13px Inter'; c.textAlign = 'center'; c.fillText(g.err, sx, sy - 30 * k); c.textAlign = 'left'; }
    } else if (g.kind === 'line') {
      // sections that can't go there (through a house, on top of other cover) show red and are left out
      const secs = g.secs || [{ ax: g.x, ay: g.y, bx: g.x2, by: g.y2 }];
      c.lineWidth = 4 * k;
      for (const q of secs) { const [ax, ay] = toScreen(q.ax, q.ay), [bx, by] = toScreen(q.bx, q.by); c.strokeStyle = q.err ? 'rgba(255,90,80,.85)' : 'rgba(120,255,160,.85)'; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); }
      const bad = secs.find(q => q.err);
      if (bad) { const [sx, sy] = toScreen(g.x2, g.y2); c.fillStyle = '#fbb'; c.font = '600 13px Inter'; c.fillText(secs.every(q => q.err) ? bad.err : 'Red sections are left out', sx + 10, sy - 10); }
    } else if (g.kind === 'target') {
      const [sx, sy] = toScreen(g.x, g.y); c.strokeStyle = g.err ? '#f66' : '#ffcf4a'; c.lineWidth = 2;
      c.beginPath(); c.ellipse(sx, sy, (g.r || 4) * 31 * k, (g.r || 4) * 15.5 * k, 0, 0, U.TAU); c.stroke();
      if (g.err) { c.fillStyle = '#fbb'; c.font = '600 13px Inter'; c.fillText(g.err, sx + 10, sy - 10); }
    } else if (g.kind === 'label') {
      const [lx, ly] = toScreen(g.x, g.y, g.z || 2); c.font = '700 13px Inter, system-ui'; c.textAlign = 'center'; const tw = c.measureText(g.label).width; c.fillStyle = 'rgba(0,0,0,.7)'; c.fillRect(lx - tw / 2 - 6, ly - 13, tw + 12, 19); c.fillStyle = '#ffe9a8'; c.fillText(g.label, lx, ly + 1); c.textAlign = 'left';
    } else if (g.kind === 'house') {
      const h = g.h; c.strokeStyle = g.ok ? '#6f6' : '#f66'; c.lineWidth = 2; c.fillStyle = g.ok ? 'rgba(90,220,140,.18)' : 'rgba(255,80,60,.18)';
      c.beginPath(); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], i) => { const [sx, sy] = toScreen(h.x + a * (h.w / 2 + .4), h.y + b * (h.d / 2 + .4)); i ? c.lineTo(sx, sy) : c.moveTo(sx, sy); }); c.closePath(); c.fill(); c.stroke();
      const [lx, ly] = toScreen(h.x, h.y, 8.5); c.font = '700 13px Inter, system-ui'; c.textAlign = 'center'; c.fillStyle = 'rgba(0,0,0,.7)'; const tw = c.measureText(g.label).width; c.fillRect(lx - tw / 2 - 6, ly - 13, tw + 12, 19); c.fillStyle = g.ok ? '#bfffbf' : '#ffb3a8'; c.fillText(g.label, lx, ly + 1); c.textAlign = 'left';
    } else if (g.kind === 'face') {
      const [ax, ay] = toScreen(g.x, g.y), [bx, by] = toScreen(g.x + Math.cos(g.a) * 8, g.y + Math.sin(g.a) * 8);
      c.strokeStyle = '#ffd34d'; c.lineWidth = 3; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke();
    }
  }

  /* portrait for the unit panel: the unit's own sprite drawn into a small 2D canvas */
  function portrait(G, e, cv) {
    const g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height);
    const side = (G.players[e.owner] || {}).side || e.def.side;
    let key, s;
    if (e.type === 'vehicle') { key = e.def.art; s = { clip: 'idle', frame: 0, heading: 135, upperHeading: 135 }; }
    else if (e.type === 'squad') { key = side + '_' + (e.def.crewWeapon && e.crew && e.crew.state !== 'packed' ? e.def.crewWeapon : e.def.models[0]); s = { clip: 'idle', frame: 0, heading: 135 }; }
    else return false;
    const lib = R.lib[key]; if (!lib) return false;
    const L = lib.m.layers.L || lib.m.layers.F;
    const infantry = e.type === 'squad' && !(e.def.crewWeapon && e.crew && e.crew.state !== 'packed');
    const sc = infantry ? cv.height / 50 : Math.min(cv.width / L.frame[0], cv.height / L.frame[1]) * .95;
    ArtKit.drawUnit(g, R.lib, key, s, cv.width / 2, cv.height * (infantry ? .9 : .66), sc);
    return true;
  }

  /* a base building's sprite fitted into a canvas (HUD portrait, build buttons); false if its art isn't loaded */
  function buildingPortrait(id, owner, cv, state) {
    const key = 'base_' + id, o = R.lib[key]; if (!o) return false;
    const m = o.m.states[state || 'normal'] || o.m.states.normal, a = m.near_corner || m.origin;
    const g = cv.getContext('2d'), sc = Math.min(cv.width / m.size[0], cv.height / m.size[1]) * .96;
    const x = (cv.width - m.size[0] * sc) / 2 + a[0] * sc, y = (cv.height - m.size[1] * sc) / 2 + a[1] * sc;
    ArtKit.drawStatic(g, R.lib, key, state || 'normal', x, y, sc, 0, owner);
    return true;
  }
  R.buildingPortrait = buildingPortrait;

  /* Load-time GPU warm-up: draw every sprite page once, off screen, so each one is decoded and uploaded while the
     loading bar is up instead of the first time that unit appears in a fight (a big tank sheet is ~25 MB). */
  function warmList(lib) {
    const out = [];
    for (const key in lib) { const o = lib[key]; for (const k in o.img || {}) if (o.img[k]) out.push(o.img[k]); }
    for (const k in R.sprites) { const v = R.sprites[k], cv = v && (v.c || v); if (cv && cv.width) out.push(cv); }
    if (R.ground) out.push(R.ground);
    out.push(...FXART.list());
    for (const key in R.props || {}) { const r = R.props[key]; if (r.img) out.push(r.img); for (const e in r.ends || {}) if (r.ends[e].img) out.push(r.ends[e].img); if (r.front && r.front.img) out.push(r.front.img); }
    return out;
  }
  function warmStep(list, from, budgetBytes) {
    const c = R.ctx; let i = from, bytes = 0;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
    while (i < list.length && (bytes < budgetBytes || i === from)) { const b = list[i++]; c.drawImage(b, 0, 0, 1, 1, -8, -8, 1, 1); bytes += (b.width * b.height * 4) || 0; }
    if (c.endFrame) c.endFrame();
    return i;
  }
  const isGL = () => !!(R.ctx && R.ctx.endFrame);

  return Object.assign(R, { loadGround, loadMats, loadProps, drawProp, warmList, warmStep, isGL, buildGround, init, resize, frame, toScreen, toWorld, clampCam, updateFogCanvas, portrait, PXM });
})();
