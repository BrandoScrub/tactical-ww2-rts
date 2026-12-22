/* Every symbol in the game, in one place, drawn in code: unit types, orders, abilities, resources and states. The rule
   is one symbol, one meaning, everywhere: the munitions shells on a capture point are the shells beside your munitions
   and on a button's price; the retreat arrow on a button is the badge on a retreating squad. All are this game's own
   drawings: bold filled silhouettes made to be told apart at about 16 px on a phone, not at desk size.

   A symbol is drawn in a box from -12 to 12 (keep it inside +-10.5) in one colour; `cut` punches holes in it, so it is
   always drawn on a canvas of its own, never straight onto a picture. A few carry a second colour (`tint`) where the
   colour itself says something. ICON.get(name, px, colour) gives a cached canvas, ICON.url the same as an image address.
   See them all: tools/icon_sheet.py, or How to play in the game (HUD.legend). */
const ICON = (() => {
  const C = { ink: '#f4f1e6', own: '#2f7fd6', foe: '#c93a2b', none: '#5b5f5e', mp: '#f0cd80', mu: '#ff9166', fu: '#a5dd6c', pop: '#a9d2ff',
    good: '#6fd06a', warn: '#ffc64a', bad: '#ff5f4d', move: '#7fdcff', plate: '#14191c' };
  let g, col;                                          // the canvas and colour being drawn with
  const poly = (...p) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) i ? g.lineTo(p[i], p[i + 1]) : g.moveTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
  const box = (x, y, w, h, r = 0) => { g.beginPath(); if (r) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); g.fill(); };
  const dot = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const oval = (x, y, a, b, t = 0) => { g.beginPath(); g.ellipse(x, y, a, b, t, 0, 7); g.fill(); };
  const line = (w, ...p) => { g.lineWidth = w; g.beginPath(); for (let i = 0; i < p.length; i += 2) i ? g.lineTo(p[i], p[i + 1]) : g.moveTo(p[i], p[i + 1]); g.stroke(); };
  const ring = (x, y, r, w, a = 0, b = Math.PI * 2) => { g.lineWidth = w; g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); };
  const cut = f => { g.globalCompositeOperation = 'destination-out'; f(); g.globalCompositeOperation = 'source-over'; };
  const tint = (c, f) => { g.fillStyle = g.strokeStyle = c; f(); g.fillStyle = g.strokeStyle = col; };
  const at = (x, y, s, rot, f) => { g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s); f(); g.restore(); };
  const star = (x, y, r) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * .45 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); g.fill(); };
  const burst = (x, y, r, n = 8) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n, q = i % 2 ? r * .5 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); g.fill(); };
  const arrow = (x0, y0, x1, y1, w, h) => {            // a shaft and a solid head at (x1, y1)
    const a = Math.atan2(y1 - y0, x1 - x0), c = Math.cos(a), s = Math.sin(a), bx = x1 - c * h, by = y1 - s * h;
    line(w, x0, y0, bx, by); poly(x1, y1, bx - s * h * .75, by + c * h * .75, bx + s * h * .75, by - c * h * .75);
  };

  /* parts used by several symbols */
  const man = (x, y, s) => at(x, y, s, 0, () => {      // head and shoulders under a helmet
    g.beginPath(); g.arc(0, -3, 5.6, Math.PI, 0); g.lineTo(7.4, -1.6); g.lineTo(-7.4, -1.6); g.closePath(); g.fill();
    box(-3.6, -.6, 7.2, 3.6, 1.6); g.beginPath(); g.moveTo(-9, 10); g.quadraticCurveTo(-8.5, 4.4, -3, 4.2); g.lineTo(3, 4.2); g.quadraticCurveTo(8.5, 4.4, 9, 10); g.closePath(); g.fill();
  });
  const rifle = () => { poly(-10.8, -1, -4, -2, -4, 1.6, -6.5, 2.2, -10.8, 5); box(-4, -2, 9.4, 3.4); box(5, -1.4, 6.6, 2); box(-2.6, 1.2, 2.2, 3); };
  const wheel = (x, y, r) => { cut(() => dot(x, y, r + 1)); dot(x, y, r); cut(() => dot(x, y, r * .36)); };
  const tracks = (x, y, w, h) => { box(x, y, w, h, h / 2); cut(() => { const n = Math.round(w / 4.6); for (let i = 0; i < n; i++) dot(x + h / 2 + i * (w - h) / (n - 1), y + h / 2, h * .22); }); };
  const shell = (x, y, w, h) => { g.beginPath(); g.moveTo(x - w / 2, y + h / 2); g.lineTo(x - w / 2, y - h * .12); g.quadraticCurveTo(x - w / 2, y - h * .4, x, y - h / 2); g.quadraticCurveTo(x + w / 2, y - h * .4, x + w / 2, y - h * .12); g.lineTo(x + w / 2, y + h / 2); g.closePath(); g.fill(); cut(() => g.fillRect(x - w, y + h * .24, w * 2, 1.1)); };
  const bomb = (x, y, s, r) => at(x, y, s, r, () => { oval(0, -1.5, 3, 4.6); box(-1, 2, 2, 3); poly(-3, 7, -3, 5, 0, 3.4, 3, 5, 3, 7); });
  const wrench = () => { line(4, -5.2, 5.2, 3, -3); dot(5, -5, 5); cut(() => at(5, -5, 1, Math.PI / 4, () => g.fillRect(-1.9, -7, 3.8, 7.4))); dot(-6, 6, 3.4); cut(() => dot(-6, 6, 1.3)); };
  const bags = (y, n, w) => { for (let i = 0; i < n; i++) box((i - n / 2) * w + .4, y, w - .8, 4.6, 2.2); };
  const flameShape = () => { g.beginPath(); g.moveTo(1, -10.5); g.bezierCurveTo(3, -5, 8.5, -2, 8, 4); g.bezierCurveTo(7.6, 8.4, 4, 10.5, 0, 10.5); g.bezierCurveTo(-4.4, 10.5, -8, 8, -8, 3.6); g.bezierCurveTo(-8, .4, -6, -1.4, -5, -4); g.bezierCurveTo(-3.6, -2.6, -3, -1.6, -2.6, 0); g.bezierCurveTo(-.4, -3, .8, -6, 1, -10.5); g.fill(); };
  const cross = (r, w) => { box(-w / 2, -r, w, r * 2, .8); box(-r, -w / 2, r * 2, w, .8); };
  const shieldShape = () => { g.beginPath(); g.moveTo(0, -10); g.lineTo(8.6, -7); g.lineTo(8.6, 0); g.quadraticCurveTo(8, 6.6, 0, 10.4); g.quadraticCurveTo(-8, 6.6, -8.6, 0); g.lineTo(-8.6, -7); g.closePath(); g.fill(); };
  const truck = () => { box(-10, -3, 13, 7, 1); poly(3, -1, 7.5, -1, 10, 2, 10, 4, 3, 4); wheel(-6, 5, 2.8); wheel(6, 5, 2.8); };

  const ART = {
    /* ---- unit types ---- */
    infantry: () => man(0, 0, 1),
    rifle: () => { at(0, .5, 1.02, -.72, rifle); },
    elite: () => { at(0, 3.6, .98, -.42, rifle); star(-3.4, -5.6, 5); },
    wrench: () => wrench(),
    mg: () => { box(-10.5, -5, 8, 5, .8); box(-3, -4.6, 8, 3.6); box(4, -3.9, 7, 2.2); cut(() => { for (let i = 0; i < 3; i++) dot(-.6 + i * 2.2, -2.8, .65); }); line(2, -1.6, -1, -6.6, 9); line(2, -1.6, -1, 3.8, 9); box(-8.6, .6, 4.4, 4.6, .6); },
    mortar: () => { line(5, -5, 6.6, 1.6, -4); line(1.9, .4, -1.6, 7, 8.4); oval(-5.4, 8.2, 5, 1.9); bomb(5.8, -6.4, .78, .6); },
    rocket: () => { at(0, 0, 1, -.62, () => { box(-10.5, -2, 13, 4, .8); box(-10.5, -3.2, 2.2, 6.4); poly(3.4, -3.4, 7, -3.4, 11, 0, 7, 3.4, 3.4, 3.4); box(-5, 2, 1.9, 4); box(-1, 2, 1.9, 3); }); },
    sniper: () => { ring(0, 0, 7, 2.2); for (let i = 0; i < 4; i++) at(0, 0, 1, i * Math.PI / 2, () => box(-1.1, -10.8, 2.2, 7.4)); dot(0, 0, 1.6); },
    atgun: () => { box(-3, -4.4, 14, 2.4); box(9.4, -5.2, 1.8, 4); poly(-3.4, -9, -.4, -9, 1.2, 3.2, -2.4, 3.2); line(2.2, -2, 2, -10.4, 7.4); wheel(-1.6, 4.4, 4.6); },
    flak: () => { line(2.4, -1.6, 1, 6.6, -10); line(2.4, 1.8, 2, 10, -8); poly(-7, -3.4, -.6, -4.4, 1.6, 3, -5, 3.6); box(-8, 4.4, 14, 2.4, 1); line(2, -5, 6, -8.6, 10); line(2, 3, 6, 6.6, 10); },
    nebel: () => { at(1.4, -2.6, 1, -.5, () => { for (const y of [-4.6, 0, 4.6]) { box(-7.6, y - 1.9, 13.4, 3.8, 1); } cut(() => { for (const y of [-4.6, 0, 4.6]) dot(3.8, y, 1); }); }); wheel(-1.4, 6.2, 3.8); line(2, -2, 5, -10, 9); },
    howitzer: () => { at(-1.4, .4, 1, -.72, () => { box(-3.6, -2.4, 9, 4.8, .8); box(4, -1.5, 8.4, 3); }); wheel(-2.4, 4.2, 5.2); line(2.4, -4, 5, -10.4, 9.4); line(2.4, 0, 6, 7, 9.4); },
    bike: () => { wheel(-6.4, 4.4, 4.2); wheel(6.4, 4.4, 4.2); poly(-7, .4, -1, -2.6, 5, -2.2, 3, 2.6, -4, 2.6); line(1.8, 6.4, 4, 3.6, -5.6, 1.4, -5.6); box(-6.4, -4, 5.4, 2, 1); },
    jeep: () => { poly(-10, -1.4, -2, -1.4, 0, -1, 9.6, -.2, 10.4, 4.6, -10, 4.6); line(1.8, .8, -1, -1, -7, -6, -7, -8.6, -1.6); wheel(-6, 5, 3.4); wheel(6, 5, 3.4); },
    halftrack: () => { poly(-10.6, -5.4, 1, -5.4, 1.6, -3, 5, -2.4, 10.6, 0, 10.6, 3.6, -10.6, 3.6); cut(() => box(1.8, -1.2, 2.2, 1.6)); cut(() => box(-11, 1.4, 14, 9)); tracks(-10.6, 2.4, 12.6, 6); wheel(7, 5, 3.4); },
    armoredcar: () => { poly(-10.4, 0, -7, -2.6, 6.6, -2.6, 10.4, 1, 9.4, 4, -9.4, 4); box(-4, -7.4, 7, 4.2, 1); box(2.6, -6.4, 7.8, 1.8); wheel(-6.6, 5, 3.2); wheel(6.4, 5, 3.2); },
    lighttank: () => { poly(-8.4, 1.6, -6.4, -1.6, 6, -1.6, 8.8, 1.6); box(-4, -6.2, 7.4, 4, 1); box(3, -5.2, 5.6, 1.8); tracks(-9, 2.2, 18, 5.6); },
    tank: () => { poly(-10.4, .8, -8, -2.4, 7.4, -2.4, 10.4, .8); poly(-6, -2.8, -5, -8.2, 2.4, -8.2, 4.4, -5, 4.4, -2.8); box(4, -6.8, 7, 2.3); tracks(-10.8, 1.6, 21.6, 7.2); },
    heavytank: () => { poly(-10.6, -.4, -10, -3.4, 8, -3.4, 10.8, -.4); box(-8, -10, 11.4, 6, 1); box(3, -8.6, 8.2, 3); box(9.2, -9.4, 2, 4.6); tracks(-11, .4, 22, 9); },
    td: () => { poly(-10.4, 1, -7.6, -5.4, 1.6, -5.4, 7, -1.4, 10.4, 1); box(1, -4.4, 10.4, 2.1); box(9.8, -5.1, 1.7, 3.5); tracks(-10.4, 1.8, 20.8, 6.4); },
    flaktank: () => { poly(-9.4, 1, -7, -1.8, 7, -1.8, 9.4, 1); poly(-6, -2.2, -4, -5.4, 3, -5.4, 5, -2.2); line(2, 0, -4.6, 7.6, -10.4); line(2, -3.4, -4.6, 4, -10.4); tracks(-10, 1.8, 20, 6.4); },
    house: () => { box(-9, -10.4, 2, 20.8); poly(-7, -10, 5, -6.8, -7, -3.4); poly(-4.6, 1.6, 3, -3, 10.6, 1.6, 10.6, 10.4, -4.6, 10.4); cut(() => box(1.2, 5, 3.6, 6)); },      // headquarters: a building under a flag
    medic: () => cross(9, 6.4),
    shield: () => shieldShape(),

    /* ---- resources and score: the same on the top bar, prices, points and map ---- */
    mp: () => man(0, 0, 1.05),
    mu: () => { shell(-6.8, 1, 5, 16); shell(0, -.4, 5, 19); shell(6.8, 1, 5, 16); },
    fu: () => { g.beginPath(); g.moveTo(-8, -6); g.lineTo(-4.6, -9.4); g.lineTo(8, -9.4); g.lineTo(8, 10); g.lineTo(-8, 10); g.closePath(); g.fill(); cut(() => { box(-1.4, -7.4, 6.6, 1.9); line(1.9, -4.4, -.8, 4.6, 6.6); line(1.9, 4.6, -.8, -4.4, 6.6); }); box(-9.4, -10.4, 4.4, 2.6); },
    pop: () => { at(5.6, -1, .72, 0, () => man(0, 0, 1)); cut(() => at(-3.2, .8, 1.02, 0, () => man(0, 0, 1))); at(-3.2, 1, .86, 0, () => man(0, 0, 1)); },
    victory: () => star(0, .8, 11.4),
    strategic: () => { box(-7.4, -10, 2.6, 20.4, 1); poly(-4.8, -9.6, 9.4, -9.6, 5.4, -4.6, 9.4, .4, -4.8, .4); },
    time: () => { ring(0, 0, 8.6, 2.4); line(2.2, 0, -5, 0, 0, 4, 2.4); },

    /* ---- orders ---- */
    attackMove: () => { arrow(-9.6, 9.6, 1.4, -1.4, 4, 8); tint(C.bad, () => { ring(4.6, -4.6, 4.2, 1.9); for (let i = 0; i < 4; i++) at(4.6, -4.6, 1, i * Math.PI / 2, () => box(-.95, -6.2, 1.9, 3.6)); }); },
    stop: () => { g.beginPath(); for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + i * Math.PI / 4; g.lineTo(Math.cos(a) * 10.4, Math.sin(a) * 10.4); } g.closePath(); g.fill(); cut(() => box(-4.2, -4.2, 8.4, 8.4, .8)); },
    retreat: () => { for (const x of [-9.6, -.4]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 7, -8.6); g.lineTo(x + 10.4, -8.6); g.lineTo(x + 5, 0); g.lineTo(x + 10.4, 8.6); g.lineTo(x + 7, 8.6); g.closePath(); g.fill(); } },
    reverse: () => { at(2, -2.6, .78, 0, ART.tank); tint(C.move, () => arrow(9, 8.2, -10, 8.2, 2.8, 6)); },
    back: () => { g.lineWidth = 3.6; g.beginPath(); g.moveTo(-3, -5); g.lineTo(4, -5); g.arc(4, 1, 6, -Math.PI / 2, Math.PI / 2); g.lineTo(-6, 7); g.stroke(); poly(-10.4, -5, -3, -10.4, -3, .4); },
    rally: () => { box(-6.4, -10, 2.4, 18); poly(-4, -9.6, 8.6, -5.6, -4, -1.4); oval(-5.2, 8.6, 5, 1.8); },
    build: () => { at(0, 0, 1, .72, () => { box(-1.6, -4, 3.2, 14.6, 1); box(-7, -9, 11, 5.4, 1); poly(4, -9, 8, -6.2, 4, -3.6); }); },
    repair: () => wrench(),
    setup: () => { g.beginPath(); g.moveTo(-7, 9); g.arc(-7, 9, 18, -1.36, -.2); g.closePath(); g.globalAlpha = .5; g.fill(); g.globalAlpha = 1; line(2.2, -3.6, -8.4, -7, 9, 10.4, 5.4); dot(-7, 8, 3.2); },
    holdFire: () => { at(0, .4, .84, 0, rifle); tint(C.bad, () => { ring(0, 0, 9.4, 2.4); line(2.4, -6.6, 6.6, 6.6, -6.6); }); },
    unload: () => { poly(-10.4, -1, -4, -7, 2.4, -1, 2.4, 9, -10.4, 9); cut(() => box(-6, 3, 4, 6)); tint(C.move, () => arrow(-1, 4, 10.6, 4, 3, 6)); },
    unloadv: () => { at(-1.4, 3.6, .84, 0, ART.halftrack); tint(C.move, () => arrow(0, -3, 0, -10.6, 2.8, 5.4)); },
    board: () => { at(-1.4, 3.6, .84, 0, ART.halftrack); tint(C.move, () => arrow(0, -10.6, 0, -2.4, 2.8, 5.4)); },
    reinforce: () => { man(-2.6, 0, .92); tint(C.good, () => at(6.8, -4.8, .52, 0, () => cross(8.6, 5.2))); },
    upgrade: () => { poly(0, -10, 8.4, -1.6, 3.4, -1.6, 3.4, 3, -3.4, 3, -3.4, -1.6, -8.4, -1.6); box(-3.4, 4.8, 6.8, 2.2); box(-3.4, 8.2, 6.8, 2.2); },
    lock: () => { ring(0, -3.6, 4.6, 2.6, Math.PI, 0); box(-5.9, -4, 2.6, 4); box(3.3, -4, 2.6, 4); box(-7.6, -1.4, 15.2, 11, 1.6); cut(() => { dot(0, 3, 1.7); box(-.8, 3, 1.6, 3.6); }); },
    done: () => line(4.2, -8.4, .6, -2.6, 6.8, 8.6, -6.6),

    /* ---- abilities ---- */
    grenade: () => { oval(-1, 3, 6.6, 7.4); cut(() => { line(1.2, -8, .8, 6, .8); line(1.2, -8, 5, 6, 5); line(1.2, -3.2, -5, -3.2, 11); line(1.2, 1.2, -5, 1.2, 11); }); box(-3.4, -8, 4.8, 4.2, .8); line(2, 1, -7.4, 6, -5.6, 7.4, 1); tint(C.warn, () => ring(6.4, -8.4, 2.1, 1.5)); },
    barrage: () => { bomb(-6.4, -4.8, .82, Math.PI); bomb(0, -1.8, .82, Math.PI); bomb(6.4, -4.8, .82, Math.PI); tint(C.warn, () => { poly(-10.4, 10, -7.6, 5.4, -5, 8, 0, 4.4, 5, 8, 7.6, 5.4, 10.4, 10); }); },
    smoke: () => { dot(-5.6, 2.6, 4.8); dot(0, -3.6, 6); dot(6, 1.4, 4.6); box(-6, 1.4, 12, 6, 2.6); },
    breach: () => { box(-10, -10, 11, 20.4, .6); cut(() => box(-7.4, -7.4, 5.8, 17.8)); tint(C.warn, () => burst(4.4, 1, 7, 8)); },
    sticky: () => { at(-3.4, 3.4, 1, .78, () => { dot(0, 0, 5.6); box(-1.3, 4, 2.6, 7, .8); }); tint(C.warn, () => { burst(6, -5.8, 5, 7); }); },
    faust: () => { at(0, 0, 1, -.72, () => { box(-11, -1.2, 13, 2.4); poly(1.4, -1.2, 3.4, -4, 7, -4, 11.6, 0, 7, 4, 3.4, 4, 1.4, 1.2); }); tint(C.warn, () => { poly(-10.6, 10.6, -9.6, 5, -5, 9.4); }); },
    satchel: () => { box(-9, -3.4, 18, 13, 1.8); cut(() => { line(1.4, -9, 1.6, 9, 1.6); }); ring(0, -3.4, 5.4, 2, Math.PI, 0); tint(C.warn, () => { burst(6.6, -7, 4, 6); }); box(-2, 0, 4, 4.4, .8); },
    mine_ap: () => { box(-7, 0, 14, 8.6, 2); cut(() => line(1.3, -7, 3, 7, 3)); line(1.8, 0, 0, 0, -8.6); line(1.8, -.8, -1, -5.4, -7.6); line(1.8, .8, -1, 5.4, -7.6); man(7.6, -4.6, 0); },
    mine_at: () => { oval(0, 4, 10.6, 5); box(-10.6, -.4, 21.2, 4.4); cut(() => oval(0, -1, 11.4, 5.4)); oval(0, -1.4, 10.2, 4.6); cut(() => oval(0, -1.6, 4, 1.8)); },
    sweeper: () => { line(2.4, -8.6, -9.6, 2.4, 5); g.lineWidth = 2.6; g.beginPath(); g.ellipse(4.4, 7, 5.6, 2.8, 0, 0, 7); g.stroke(); box(-10.4, -10.4, 4.4, 4, 1); tint(C.move, () => { ring(3.4, 4.4, 7, 1.8, -1.5, -.1); ring(3.4, 4.4, 10.4, 1.8, -1.36, -.3); }); },
    flame: () => { tint(C.mu, flameShape); tint(C.warn, () => at(.2, 4.6, .52, 0, flameShape)); },
    lmg: () => { at(0, -1, 1, -.12, () => { poly(-10.6, -2, -5, -2.4, -5, 1.4, -10.6, 3.4); box(-5, -2.6, 8, 4); box(3, -1.8, 8, 1.9); line(1.7, 6, 0, 3.6, 6.6); line(1.7, 6, 0, 8.6, 6.6); poly(-2.4, 1.4, 1, 1.4, 2, 6, -1.4, 6); }); },
    tacmap: () => { poly(-10.4, -7, -3.6, -9.4, -3.6, 7, -10.4, 9.4); poly(-2.8, -9.4, 2.8, -7, 2.8, 9.4, -2.8, 7); poly(3.6, -7, 10.4, -9.4, 10.4, 7, 3.6, 9.4); cut(() => { dot(-6.6, 2.6, 1.9); line(1.7, 5, -3.6, 8.8, .2); line(1.7, 8.8, -3.6, 5, .2); }); },

    /* ---- things to build ---- */
    sandbags: () => { bags(-7.4, 1, 7); bags(-2.4, 2, 7); bags(2.6, 3, 7); },
    wire: () => { line(2.4, -9, -8, -9, 9); line(2.4, 9, -8, 9, 9); g.lineWidth = 1.8; for (const y of [-3.6, 3.6]) { g.beginPath(); g.moveTo(-10, y); g.lineTo(10, y); g.stroke(); for (const x of [-4.6, 0, 4.6]) { line(1.5, x - 1.7, y - 2.4, x + 1.7, y + 2.4); line(1.5, x + 1.7, y - 2.4, x - 1.7, y + 2.4); } } },
    tanktrap: () => { line(3.4, -8.6, 8.6, 7, -8.6); line(3.4, 8.6, 8.6, -7, -8.6); line(3.4, -10, 2, 10, 2); },
    position: () => { man(0, -3.8, .74); bags(2, 2, 9.6); bags(6.4, 2, 10.2); },
    cache: () => { box(-10.4, 0, 10, 10, .8); box(.6, 0, 10, 10, .8); box(-5, -10.4, 10, 9.4, .8); cut(() => { line(1.2, -9, 1.6, -2, 8.6); line(1.2, 2, 1.6, 9.2, 8.6); line(1.2, -3.6, -9, 3.6, -2.4); }); },
    bunker: () => { poly(-10.6, 9.4, -8.6, -3.4, -5.4, -7, 5.4, -7, 8.6, -3.4, 10.6, 9.4); cut(() => box(-6.4, -1.8, 12.8, 3.2)); },
    mgbunker: () => { poly(-10.6, 9.6, -9, 1, -6, -2, 4, -2, 7, 1, 8.6, 9.6); cut(() => box(-6, 2, 11, 2.8)); line(2.6, -1, 1, 10.4, -6.6); line(4, -2, 1.6, 3.4, -1.6); },
    repairbunker: () => { poly(-10.6, 9.6, -9, 1.6, -6, -1.4, 6, -1.4, 9, 1.6, 10.6, 9.6); cut(() => box(-6, 3, 12, 2.6)); at(0, -5.8, .5, 0, wrench); },
    medbunker: () => { poly(-10.6, 9.6, -9, 1.6, -6, -1.4, 6, -1.4, 9, 1.6, 10.6, 9.6); cut(() => box(-6, 3, 12, 2.6)); tint(C.good, () => at(0, -6.2, .5, 0, () => cross(9, 6))); },
    medical: () => { tint(C.good, () => cross(9.6, 6.6)); },

    /* ---- states and alerts ---- */
    suppressed: () => { line(3.6, -7, -6, 0, 1, 7, -6); line(3.6, -7, 7.6, 7, 7.6); },
    pinned: () => { line(3.4, -7, -9, 0, -2.4, 7, -9); line(3.4, -7, -2.4, 0, 4.2, 7, -2.4); line(3.4, -8, 8.8, 8, 8.8); },
    camo: () => { g.beginPath(); g.moveTo(-9, 9); g.bezierCurveTo(-10, -4, -2, -10, 10, -9.6); g.bezierCurveTo(10.4, 2, 4, 10, -6, 7); g.closePath(); g.fill(); cut(() => line(1.6, -8, 8.4, 5, -4.6)); },
    engine: () => { at(0, 0, 1, 0, () => { for (let i = 0; i < 8; i++) at(0, 0, 1, i * Math.PI / 4, () => box(-2.1, -10.4, 4.2, 5)); dot(0, 0, 7.4); cut(() => dot(0, 0, 3)); }); },
    gunout: () => { at(0, 0, 1, -.5, () => { box(-10.4, -2.6, 8.8, 5.2, .8); poly(-1, -1.7, 2, -1.7, .6, 0, 2.4, 1.7, -1, 1.7); at(2.4, -1.4, 1, .5, () => box(1, -1.6, 7.6, 3.2)); }); },
    shock: () => { poly(2.6, -10.6, -7.4, 1.4, -1.4, 1.4, -3, 10.6, 7.4, -2.4, 1.2, -2.4); },
    attack: () => { box(-2, -10, 4, 13, 1.6); dot(0, 7.6, 2.7); },
    lost: () => { box(-8.4, -10, 2.4, 20.4); poly(-6, -9.6, 9, -9.6, 5, -4.6, 9, .4, -6, .4); cut(() => { line(2, -2.4, -8, 4, -1.4); line(2, 4, -8, -2.4, -1.4); }); },
    down: () => poly(-7.4, -4, 7.4, -4, 0, 6),
    height: () => { poly(-10.6, 8.6, -3.4, -6.4, 1, 1.6, 4, -2.4, 10.6, 8.6); },
    nolink: () => { ring(-5, 0, 4.2, 2.6, .7, 5.6); ring(5, 0, 4.2, 2.6, 3.84, 8.74); line(2, -1.6, -8, 1.6, 8); },

    /* ---- buttons round the edge ---- */
    menu: () => { for (const y of [-7, -1.4, 4.2]) box(-9, y, 18, 3, 1.4); },
    pause: () => { box(-7, -8.6, 5, 17.2, 1); box(2, -8.6, 5, 17.2, 1); },
    play: () => poly(-6, -9, 9.4, 0, -6, 9),
    full: () => { for (let i = 0; i < 4; i++) at(0, 0, 1, i * Math.PI / 2, () => line(2.8, -9, -3.4, -9, -9, -3.4, -9)); },
    select: () => { g.setLineDash([4, 2.8]); g.lineWidth = 2.2; g.strokeRect(-9, -8, 18, 16); g.setLineDash([]); poly(-3, -4, 5.4, .6, 1.4, 1.6, .2, 5.6); },
    add: () => { man(-3.4, 1, .82); box(4, -6.4, 7, 2.3); box(6.35, -8.75, 2.3, 7); },
    queue: () => { dot(-8.4, 7, 2.4); dot(-1.6, 0, 2.4); dot(5, -5.6, 0); line(1.8, -8.4, 7, -1.6, 0, 6, -5); poly(10.6, -9.4, 9, -.8, 2.4, -6.8); },
    clear: () => { line(3.4, -7, -7, 7, 7); line(3.4, 7, -7, -7, 7); },
    allinf: () => { man(-5, 2, .66); man(5, 2, .66); man(0, -3.6, .01); },
    allveh: () => at(0, 0, .96, 0, ART.tank),
  };

  const cache = {};
  function get(name, px = 48, colour = C.ink) {
    const key = name + ':' + px + colour; if (cache[key]) return cache[key];
    const c = document.createElement('canvas'); c.width = c.height = px;
    const g0 = g, col0 = col; g = c.getContext('2d'); col = colour;
    g.scale(px / 24, px / 24); g.translate(12, 12); g.fillStyle = g.strokeStyle = col; g.lineJoin = 'round'; g.lineCap = 'butt';
    (ART[name] || ART.infantry)(); g = g0; col = col0;
    return cache[key] = c;
  }
  const urls = {};
  function url(name, px = 72, colour = C.ink) { const k = name + px + colour; return urls[k] || (urls[k] = get(name, px, colour).toDataURL()); }
  /* the symbol as an inline picture, for prices and lines of text */
  const img = (name, colour, cls = 'ic') => `<img class="${cls}" src="${url(name, 72, colour)}" alt="">`;
  return { C, ART, get, url, img, has: n => !!ART[n] };
})();
if (typeof module !== 'undefined') module.exports = ICON;
