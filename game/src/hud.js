/* HUD and controls. The layout is this game's own, the same on PC and phone (only sizes and a few parts differ):
     top-left      what you can spend: resources with income, then the alert feed under them
     top-centre    the score: points left, who holds each victory point, who is bleeding
     top-right     menu, pause; your army as tiles under them
     bottom-left   the minimap with its map buttons beside it (phone: the selection tools above it)
     bottom-right  your buildings as tabs, then the selected unit and its command buttons. Nothing selected, no panel:
                   the field gets the room.
   Every symbol comes from icons.js, so the same thing looks the same everywhere. The command card binds keys by slot
   position (QWER / ASDF / ZXCV), so every unit uses the same finger for the same slot. */
const HUD = (() => {
  const KEYS = ['Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F', 'Z', 'X', 'C', 'V'];
  const D = DATA;
  const ui = { selected: new Set(), hover: null, hoverPoint: null, mode: null, page: 'main', ghost: null, coverPreview: null, paused: false, noFog: false, fogSide: 0, lastClick: 0 };
  let G, el = {}, canvasEl, iconCache = {}, cardSlots = [], lastPanelKey = '', tip = null, armedSlot = -1;

  const $ = s => document.querySelector(s);
  /* write a node's HTML only when it changed: rebuilding unchanged HUD parts ten times a second costs layout and image work on phones */
  function put(node, html) { if (node._h !== html) { node.innerHTML = html; node._h = html; } }
  function h(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  // unit class line for cards and tooltips: "Elite infantry" / "Medium vehicle"
  /* where the unit fights best (AI.bestRange): close under 13 m, mid to 26 m, long beyond */
  const rangeLine = id => {
    const b = typeof AI !== 'undefined' && AI.bestRange ? AI.bestRange(id) : null; if (!b) return '';
    if (b.vs === 'indirect') return `<div class="range">Best range: ${b.what}</div>`;
    const band = b.d < 13 ? 'close' : b.d < 26 ? 'mid' : 'long';
    return `<div class="range">Best range vs ${b.vs}: ${band} (about ${Math.round(b.d)} m)</div>`;
  };
  const clsLine = def => { const c = def.cls && D.classRules({ def }); return c && c.name ? `<div class="cls" title="${c.about}">${c.name}</div>` : ''; };
  const fmt = v => Math.floor(v).toString();
  /* a price: each resource's own symbol and number; what you are short of turns red */
  const costStr = c => ['mp', 'mu', 'fu'].filter(k => c[k]).map(k => `<span class="c-${k}${G && c[k] > G.players[0].res[k] ? ' short' : ''}">${ICON.img(k, ICON.C[k])}${c[k]}</span>`).join('');
  /* what a button or tab is called when there is room for one word */
  const SHORT = {
    us_engineers: 'Engineer', us_scouts: 'Scouts', us_riflemen: 'Rifles', us_mortar: 'Mortar', us_hmg: 'MG', us_bazooka: 'Bazooka', us_sniper: 'Sniper', us_at_gun: 'AT gun',
    de_pioneers: 'Pioneer', de_grenadiers: 'Grenadier', de_hmg: 'MG 42', de_mortar: 'Mortar', de_sniper: 'Sniper', de_schreck: 'Schreck', de_panzergrenadiers: 'PzGren', de_stoss: 'Stoßtr.', de_flak30: 'Flak 30', de_nebel: 'Rockets', de_at_gun: 'Pak 40',
    us_jeep: 'Jeep', us_halftrack: 'Halftrack', us_m8: 'M8 car', us_chaffee: 'Chaffee', us_stuart: 'Stuart', us_sherman: 'Sherman', us_m10: 'M10 TD', us_hellcat: 'Hellcat', us_dozer: 'Dozer', us_pershing: 'Pershing',
    de_bike: 'Bike', de_kettenkrad: 'Kettenkr.', de_221: '221 car', de_222: '222 car', de_marder: 'Marder', de_wirbelwind: 'Wirbel.', de_brummbaer: 'Brummbär', de_pz2: 'Panzer II', de_251: 'Halftrack', de_stug: 'StuG III', de_pz4: 'Panzer IV', de_panther: 'Panther', de_tiger: 'Tiger',
    us_hq: 'HQ', us_barracks: 'Infantry', us_wsc: 'Support', us_motorpool: 'Motors', us_medical: 'Medics', us_depot: 'Tanks', de_hq: 'HQ', de_infanterie: 'Infantry', de_luftwaffe: 'Luftwaffe', de_pzgren: 'PzGren', de_panzer: 'Panzer',
  };
  const WORD = { 'Attack move': 'Attack', 'Exit building': 'Exit', 'Set rally point': 'Rally', 'Set up facing': 'Set up', 'Re-face': 'Turn', 'Construct': 'Build', 'Medical Station': 'Medics', 'Medical Conversion': 'Medics', 'Sandbag Wall': 'Sandbags', 'Barbed Wire': 'Wire', 'Tank Trap': 'Tank trap',
    'Fighting Position': 'Dugout', 'Fighting Nest': 'Dugout', 'Resource Cache': 'Cache', 'Concrete Bunker': 'Bunker', 'M2A1 Howitzer Emplacement': 'Howitzer', 'leFH 18 Howitzer Emplacement': 'Howitzer', 'MG 42 Bunker': '+ MG', 'Medical Bunker': '+ Medics', 'Repair Bunker': '+ Repair',
    'Mk 2 Frag Grenade': 'Grenade', 'Stick Grenade': 'Grenade', 'Bundled Grenade': 'Bundle', 'Smoke Grenade': 'Smoke', 'Smoke Barrage': 'Smoke', 'Rocket Barrage': 'Barrage', '105 mm Barrage': 'Barrage', 'High-Explosive Barrage': 'Barrage', 'Sticky Bomb': 'Sticky', 'Panzerfaust': 'Faust', 'Satchel Charge': 'Satchel',
    'M1 Mine': 'Mine', 'Schu-mine 42': 'Mine', 'M6 Heavy Anti-tank Mine': 'AT mine', 'Teller Mine': 'AT mine', 'M2 Flamethrower': 'Flamer', 'Flammenwerfer 35': 'Flamer', 'M1918 BAR': 'BAR', 'M2HB .50 cal Conversion': '.50 cal', 'MG 42 Light Machine Gun': 'LMG 42', 'Hazard Removal Package': 'Sweeper' };
  const wordFor = s => SHORT[s.id] || WORD[s.label] || s.label;

  /* ---------------- pictures for buttons (symbols: icons.js) ---------------- */
  const ico = name => ICON.url(name, 96, name === 'retreat' ? '#ffd34d' : ICON.C.ink);
  function unitIcon(id) {
    const key = 'u:' + id; if (iconCache[key]) return iconCache[key];
    const def = D.SQUADS[id] || D.VEHICLES[id]; const c = document.createElement('canvas'); c.width = 112; c.height = 112;
    const fake = D.SQUADS[id] ? { type: 'squad', def, owner: G.players.findIndex(P => P.side === def.side), crew: null } : { type: 'vehicle', def, owner: G.players.findIndex(P => P.side === def.side) };
    if (!RENDER.portrait(G, fake, c)) return '';
    return iconCache[key] = c.toDataURL();
  }
  function buildingIcon(id) {
    const key = 'b:' + id; if (iconCache[key]) return iconCache[key];
    const def = D.BUILDINGS[id], side = def.side, c = document.createElement('canvas'); c.width = 112; c.height = 112; const g = c.getContext('2d');
    // the building's own sprite; a plain symbol until its art is there
    const owner = Math.max(0, G.players.findIndex(P => P.side === side));
    if (!RENDER.buildingPortrait(id, owner, c)) g.drawImage(ICON.get(def.glyph, 96), 12, 12, 88, 88);
    return iconCache[key] = c.toDataURL();
  }

  /* ---------------- build the DOM ---------------- */
  /* every order the player gives goes through here; watching an AI match, nothing is ordered */
  function issue(...a) { if (G.spectate) return; SND.order(a[0], a[1], a[2]); return SIM.issue(...a); }
  function init(game, canvas) {
    G = game; canvasEl = canvas; armedSlot = -1;
    for (const [v, n, c] of [['--lock', 'lock', '#e6dfc8'], ['--done', 'done', ICON.C.good]]) document.documentElement.style.setProperty(v, `url(${ICON.url(n, 72, c)})`);
    const root = $('#hud'); root.innerHTML = '';
    el.tac = el.tacc = null; ui.tac = false;   // the tactical map is built the first time it opens
    el.res = h('div', 'resbar', [['mp', 'Manpower: infantry, vehicles, buildings and replacing losses. Income a minute under it.'], ['mu', 'Munitions: grenades, barrages, mines, weapon upgrades. From munitions points.'], ['fu', 'Fuel: vehicles and the buildings that make them. From fuel points.'], ['pop', 'Army size: used / the most you can field.']]
      .map(([k, t]) => `<div class="res ${k}" title="${t}">${ICON.img(k, ICON.C[k])}<b></b><small></small></div>`).join(''));
    el.ticker = h('div', 'ticker', `<div class="vp vp0"><b></b><u></u><i><s></s></i></div><div class="stars"></div><div class="vp vp1"><i><s></s></i><u></u><b></b></div><div class="clock"></div>`);
    el.alerts = h('div', 'alerts');
    el.sys = h('div', 'sys', `<button data-a="pause" title="Tactical pause (Space): orders still work">${ICON.img('pause')}</button><button data-a="menu" title="Menu (F10)">${ICON.img('menu')}</button>`);
    el.roster = h('div', 'roster', '<div class="r-units"></div>');
    el.mm = h('div', 'mmwrap', `<div class="mmframe"><canvas width="472" height="472"></canvas></div>
      <div class="mmbtns"><button data-a="tac" title="Tactical map (M)">${ICON.img('tacmap')}</button><button data-a="seli" title="Select all infantry">${ICON.img('allinf')}</button><button data-a="selv" title="Select all vehicles">${ICON.img('allveh')}</button><button data-a="height" title="Height view (H)">${ICON.img('height')}</button></div>`);
    el.bg = h('div', 'bgstrip', `<div class="bgtile" title="Battlegroups: the structure is in place (choose one of three, two branches, pick-one pairs). Content arrives when the battlegroups are designed."><span>BATTLE<br>GROUP</span></div><div class="dial" title="Command points: earned from veterancy experience; spend them on battlegroup abilities once battlegroups exist."><b>0</b><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" /></svg></div>`);
    el.bottom = h('div', 'bottom', `
      <div class="tabs"></div>
      <div class="panel"><canvas class="portrait" width="176" height="176"></canvas><div class="pbody"></div></div>
      <div class="slotcol"></div>
      <div class="card"></div>`);
    el.tip = h('div', 'tip');
    el.banner = h('div', 'banner');
    root.append(el.res, el.ticker, el.alerts, el.sys, el.roster, el.mm, el.bg, el.bottom, el.tip, el.banner);
    el.spec = null;
    if (G.spectate) {
      // watching the AI: both armies' purses and a speed switch under the score ticker
      // fog button: off, then each side's view in turn; the − button folds the bar down to the speed in use
      el.spec = h('div', 'specbar', `<div class="sp0"></div><div class="spd">${[1, 2, 4, 8].map(x => `<button data-x="${x}">${x}x</button>`).join('')}</div><button class="fogb"></button><div class="sp1"></div><button class="minb"></button>`);
      let folded = false; try { folded = localStorage.getItem('ww2rts.specMin') === '1'; } catch (err) { }
      el.spec.classList.toggle('min', folded);
      el.spec.addEventListener('click', ev => {
        const b = ev.target.closest('button'); if (!b) return;
        // folded, the one speed button left showing steps through the speeds
        if (b.dataset.x) { const xs = [1, 2, 4, 8]; MAIN.setSpeed(el.spec.classList.contains('min') ? xs[(xs.indexOf(MAIN.speed()) + 1) % xs.length] : +b.dataset.x); }
        else if (b.classList.contains('fogb')) {
          if (ui.noFog) { ui.noFog = false; ui.fogSide = 0; } else if (!ui.fogSide) ui.fogSide = 1; else { ui.noFog = true; ui.fogSide = 0; }
        } else if (b.classList.contains('minb')) {
          const on = el.spec.classList.toggle('min'); try { localStorage.setItem('ww2rts.specMin', on ? '1' : '0'); } catch (err) { }
        }
        update(); drawMinimap();
      });
      root.append(el.spec);
    }
    el.mmc = el.mm.querySelector('canvas');
    el.card = el.bottom.querySelector('.card');
    cardSlots.length = 0; lastPanelKey = '';   // a second match draws into its own buttons, not the first match's (its card stayed blank)
    for (let i = 0; i < 12; i++) {
      const b = h('button', 'slot', `<img alt=""><span class="lb"></span><span class="k">${KEYS[i]}</span><span class="cd"></span><span class="cost"></span>`);
      b.addEventListener('click', () => pressSlot(i));
      b.addEventListener('mouseenter', () => { if (!ui.touch) showTip(i, b); }); b.addEventListener('mouseleave', () => { if (!ui.touch) hideTip(); });
      b.addEventListener('pointerdown', ev => { if (ev.pointerType !== 'touch') return; clearTimeout(b._lp); b._lpDone = false; b._lp = setTimeout(() => { b._lpDone = true; showTip(i, b); }, 450); });
      b.addEventListener('pointerup', ev => { if (ev.pointerType !== 'touch') return; clearTimeout(b._lp); if (b._lpDone) setTimeout(hideTip, 1600); });
      b.addEventListener('click', ev => { if (b._lpDone) { ev.stopImmediatePropagation(); b._lpDone = false; } }, true);
      el.card.appendChild(b); cardSlots.push(b);
    }
    root.querySelectorAll('.mmbtns button, .sys button').forEach(b => b.addEventListener('click', () => mmButton(b.dataset.a)));
    el.ticker.addEventListener('click', ev => { const t = ev.target.closest('[data-x]'); if (t) { RENDER.cam.x = +t.dataset.x; RENDER.cam.y = +t.dataset.y; } });
    el.bottom.querySelector('.tabs').addEventListener('click', ev => { const t = ev.target.closest('[data-b]'); if (t) selectBuildingType(t.dataset.b); });
    el.roster.addEventListener('click', ev => { const t = ev.target.closest('[data-id]'); if (!t) return; const id = +t.dataset.id; if (ev.shiftKey) ui.selected.add(id); else { ui.selected = new Set([id]); } ui.page = 'main'; if (ev.detail === 2) centreOn(G.byId.get(id)); });
    el.alerts.addEventListener('click', ev => { const t = ev.target.closest('[data-x]'); if (t) { RENDER.cam.x = +t.dataset.x; RENDER.cam.y = +t.dataset.y; } });
    el.bottom.querySelector('.slotcol').addEventListener('click', ev => { const t = ev.target.closest('[data-act]'); if (t) slotColAct(t.dataset.act); });
    el.bottom.querySelector('.panel').addEventListener('click', ev => { const t = ev.target.closest('[data-q]'); if (t) { const b = primary(); if (b && b.type === 'building') issue(G, [b.id], { type: 'cancel', index: +t.dataset.q }); } });
    bindInput(); bindTouch();
  }
  const glyphIcon = gl => ICON.url(gl, 96);

  /* ---------------- selection helpers ---------------- */
  const selEnts = () => [...ui.selected].map(id => G.byId.get(id)).filter(e => e && !e.dead);
  function primary() { const s = selEnts(); return s[0] || null; }
  function centreOn(e) { if (!e) return; RENDER.cam.x = e.x; RENDER.cam.y = e.y; }
  function centreOnGroup(ids) { const es = ids.map(id => G.byId.get(id)).filter(e => e && !e.dead); if (!es.length) return; RENDER.cam.x = es.reduce((a, e) => a + e.x, 0) / es.length; RENDER.cam.y = es.reduce((a, e) => a + e.y, 0) / es.length; }
  function groupOf(id) { const g = G.players[0].groups; for (const k in g) if (g[k].includes(id)) return k; return null; }
  ui.groupOf = groupOf;
  function selectBuildingType(defId) { const b = G.ents.filter(e => e.type === 'building' && e.owner === 0 && e.defId === defId && !e.dead); if (!b.length) return; ui.selected = new Set([b[0].id]); ui.page = 'main'; }

  /* ---------------- command card ---------------- */
  /* Hold fire (CoH3): a switch for every unit, in the toggle column beside the card (T, the key the HQ's reinforce
     toggle uses; the card's own slots are full on some squads). On, the unit fires only at what it is told to attack, so
     it stays hidden (camouflage lasts) and doesn't give itself away; an attack-move switches it off. */
  const holdUnits = () => G.spectate ? [] : selEnts().filter(s => s.owner === 0 && s.type !== 'building');
  function holdToggle() {
    const units = holdUnits(); if (!units.length) return '';
    const on = units.every(s => s.holdFire);
    return `<button class="toggle hold ${on ? 'on' : ''}" data-act="hold" title="Hold fire${on ? ': on. Click to fire at will again' : ': the unit stops firing on its own; it still fires at a target you order it to attack. Keeps camouflaged units hidden. An attack-move switches it off'} (T)">${ICON.img('holdFire')}<small>${on ? 'Holding' : 'Hold fire'}</small><span class="k">T</span></button>`;
  }
  function cardFor() {
    const sel = G.spectate ? [] : selEnts().filter(e => e.owner === 0), out = new Array(12).fill(null);
    if (!sel.length) return out;
    const e = sel[0], P = G.players[0];
    if (e.type === 'building') {
      if (e.built < 1) return out;
      const keys = [0, 1, 2, 3, 4, 5, 6];
      e.def.produce.forEach((u, i) => {
        const def = SIM.unitDef(u), why = SIM.prodBlock(G, e, u);
        out[keys[i]] = { id: u, img: unitIcon(u), label: def.name, tip: `<b>${def.name}</b><div class="role">${def.role}</div>${clsLine(def)}${rangeLine(u)}${def.standIn ? '<div class="note">Stand-in: ' + def.standIn + '</div>' : ''}<div>${costStr(def.cost)} &middot; ${def.pop} pop &middot; ${def.time}s</div>`, cost: def.cost, disabled: !!why, why, act: () => issue(G, [e.id], { type: 'produce', unit: u }) };
      });
      if (e.def.produce.length) out[7] = { img: ico('rally'), label: 'Set rally point', tip: '<b>Set rally point</b><div>New units walk here after they are produced.</div>', act: () => { ui.mode = { type: 'rally', id: e.id }; } };
      // the HQ card holds one place-building button per tier (reference board 08, item 6): both armies order their base
      // buildings here and they raise themselves (CoH3); engineers and pioneers don't build them
      // support buildings (the US Medical Station) and the HQ's own upgrades (the Wehrmacht's Medical Station)
      if (e.def.retreat) (P.F.support || []).forEach((bid, i) => {
        const def = D.BUILDINGS[bid], why = SIM.buildReqMissing(G, 0, bid) || (!SIM.canAfford(P, def.cost) ? 'Not enough resources' : null);
        out[4 + i] = { id: bid, img: buildingIcon(bid), label: def.name, tip: `<b>${def.name}</b><div>${def.about || ''}</div><div>${costStr(def.cost)} &middot; ${def.time}s build</div><div class="note">Ordered from the HQ; it builds itself. Place it inside your territory.</div>`, cost: def.cost, disabled: !!why, why, act: () => startPlace(bid, e.id) };
      });
      (e.def.upgrades || []).forEach((id, i) => {
        const U2 = D.HEAL.hqUpgrades[id], done = e.upgrades && e.upgrades.has(id), why = SIM.buildingUpgradeBlock(G, e, id);
        out[5 + i] = { img: ico('medical'), label: U2.name, tip: `<b>${U2.name}</b><div>${U2.about}</div><div>${costStr(U2.cost)} &middot; ${U2.time}s</div>${e.upgrading && e.upgrading.id === id ? `<div>Researching: ${Math.round(e.upgrading.t / e.upgrading.total * 100)}%</div>` : ''}`, cost: U2.cost, disabled: !!why, why: done ? 'Done' : why, done, act: () => issue(G, [e.id], { type: 'upgrade', id }) };
      });
      if (e.def.retreat) P.F.buildings.forEach((bid, i) => {
        const def = D.BUILDINGS[bid], why = SIM.buildReqMissing(G, 0, bid) || (!SIM.canAfford(P, def.cost) ? 'Not enough resources' : null);
        if (why === 'Already built') return;
        out[8 + i] = { id: bid, img: buildingIcon(bid), label: def.name, tip: `<b>${def.name}</b><div>Produces: ${def.produce.map(u => SIM.unitDef(u).name).join(', ')}</div><div>${costStr(def.cost)} &middot; ${def.time}s build</div><div class="note">Ordered from the HQ; it builds itself.</div>`, cost: def.cost, disabled: !!why, why, act: () => startPlace(bid, e.id) };
      });
      return out;
    }
    if (ui.page === 'build' && e.type === 'squad' && e.def.builder) {
      const defs = ['sandbags', 'wire', 'tanktrap'];
      defs.forEach((d, i) => { const def = D.DEFENCES[d]; out[i] = { img: ico(d), label: def.name, tip: `<b>${def.name}</b><div>Free: ${def.time}s a section. Drag to lay a line.</div><div>${def.cover ? def.cover[0].toUpperCase() + def.cover.slice(1) + ' cover. ' : ''}${def.blocksInfantry ? 'Stops infantry; vehicles crush it. ' : ''}${def.blocksVehicles ? 'Stops vehicles; heavy tanks break it. ' : ''}</div>`, act: () => { ui.mode = { type: 'line', what: d, ids: selEnts().filter(s => s.def.builder).map(s => s.id) }; } }; });
      { const pid = P.side + '_position', def = D.DEFENCES[pid], why = !SIM.canAfford(P, def.cost) ? 'Not enough resources' : null;
        out[3] = { img: ico('position'), label: def.name, tip: `<b>${def.name}</b><div>Holds one infantry squad or a machine-gun team in heavy cover; an HMG inside fires over the front. Empty, either side can take it.</div><div>${costStr(def.cost)} &middot; ${def.time}s build</div>`, cost: def.cost, disabled: !!why, why, act: () => { ui.mode = { type: 'pit', what: pid, ids: selEnts().filter(s => s.def.builder).map(s => s.id) }; if (ui.touch) { mouse.x = RENDER.W / 2; mouse.y = RENDER.H * .42; mouse.inCanvas = true; flash('Tap where to dig it'); } } }; }
      const bIds = selEnts().filter(s => s.def.builder).map(s => s.id);
      const pitBtn = (slot, id, icon, about) => {
        const def = D.DEFENCES[id]; if (!def) return;
        const why = def.req && !P.built.has(def.req) ? 'Requires ' + D.BUILDINGS[def.req].name : !SIM.canAfford(P, def.cost) ? 'Not enough resources' : null;
        out[slot] = { img: ico(icon), label: def.name, tip: `<b>${def.name}</b><div>${about}</div><div>${costStr(def.cost)} &middot; ${def.time}s build${def.standIn ? '' : ''}</div>${def.standIn ? '<div class="note">Stand-in: ' + def.standIn + '</div>' : ''}`, cost: def.cost, disabled: !!why, why,
          act: () => { ui.mode = { type: 'pit', what: id, ids: bIds }; if (ui.touch) { mouse.x = RENDER.W / 2; mouse.y = RENDER.H * .42; mouse.inCanvas = true; flash(def.cache ? 'Tap a point you hold' : 'Tap where to build it'); } } };
      };
      pitBtn(4, P.side + '_cache', 'cache', 'Built on a point you hold: that point pays half as much again munitions and fuel, and it can\'t be captured until the cache is destroyed.');
      pitBtn(5, P.side + '_howitzer_pit', 'howitzer', 'A 105 mm howitzer in a gun pit. It fires only when you order a barrage (long range, 6 shells). Hits on the gun wear the pit down.');
      if (D.DEFENCES[P.side + '_bunker']) {
        pitBtn(6, P.side + '_bunker', 'bunker', 'Concrete bunker for one squad or an HMG team: heavy cover, and the men inside fire 25% more accurately and 30% faster. Empty, either side can take it. Pioneers can convert it (next buttons).');
        [['mg', 'mgbunker', 7], ['medical', 'medbunker', 8], ['repair', 'repairbunker', 9]].forEach(([role, icon, slot]) => {
          const B = D.BUNKER[role], why = !SIM.canAfford(P, B.cost) ? 'Not enough munitions' : !G.map.houses.some(h => h.bunker && !h.dead && h.owner === 0 && h.built >= 1 && !h.role) ? 'Build a Concrete Bunker first' : null;
          out[slot] = { img: ico(icon), label: B.name, tip: `<b>Convert to ${B.name}</b><div>${B.about}</div><div>${costStr(B.cost)} &middot; ${B.time}s work &middot; click one of your bunkers</div><div class="note">CoH3 orders this from the bunker; here the Pioneers fit it.</div>`, cost: B.cost, disabled: !!why, why,
            act: () => { ui.mode = { type: 'convert', role, ids: bIds }; flash(ui.touch ? 'Tap one of your bunkers' : 'Click one of your Concrete Bunkers'); } };
        });
      }
      out[11] = { img: ico('back'), label: 'Back', tip: '<b>Back</b><div>Return to orders.</div>', act: () => { ui.page = 'main'; } };
      return out;
    }
    if (e.type === 'squad' && e.def.emplaced) {
      out[1] = { img: ico('stop'), label: 'Stop', tip: '<b>Stop</b>', act: () => issue(G, sel.map(s => s.id), { type: 'stop' }) };
      let a = 4;
      for (const ab of e.def.abilities || []) {
        const A = D.ABILITIES[ab], cd = Math.max(0, (e.cooldowns[ab] || 0) - G.t), why = cd > 0 ? 'Recharging' : null;
        out[a++] = { img: ico(A.icon), label: A.name, tip: `<b>${A.name}</b><div>${A.shots} shells &middot; range ${A.minRange}-${A.range} m &middot; ${A.cooldown}s recharge &middot; free</div><div>Click the ground to shell. The gun fires at nothing on its own.</div>`, cd, disabled: !!why, why, act: () => { ui.mode = { type: 'ability', id: ab, ids: sel.filter(s => (s.def.abilities || []).includes(ab)).map(s => s.id) }; } };
      }
      if (!e.def.bunkerGun) out[6] = { img: ico('setup'), label: 'Re-face', tip: '<b>Re-face</b><div>Turn the gun in its pit.</div>', act: () => { ui.mode = { type: 'face', ids: sel.filter(s => s.crew).map(s => s.id) }; } };
      return out;
    }
    // orders row
    out[0] = { img: ico('attackMove'), label: 'Attack move', tip: '<b>Attack move</b><div>Move, engaging enemies on the way.</div>', act: () => { ui.mode = { type: 'attackMove' }; } };
    out[1] = { img: ico('stop'), label: 'Stop', tip: '<b>Stop</b>', act: () => issue(G, sel.map(s => s.id), { type: 'stop' }) };
    if (e.type === 'vehicle') out[2] = { img: ico('reverse'), label: 'Reverse', tip: '<b>Reverse</b><div>Back away keeping the front armour on the enemy.</div>', act: () => { ui.mode = { type: 'reverse' }; } };
    out[3] = { img: ico('retreat'), label: 'Retreat', tip: '<b>Retreat</b><div>Fall back to the headquarters. Retreating squads take less fire and recover from suppression.</div>', act: () => issue(G, sel.map(s => s.id), { type: 'retreat' }) };
    if (e.type === 'vehicle' && e.def.transport) {
      const tr = sel.filter(s => s.type === 'vehicle' && s.cargo && s.cargo.length), n = (e.cargo || []).length;
      out[6] = { img: ico('unloadv'), label: 'Unload', tip: `<b>Unload</b><div>Everyone out behind the vehicle (${D.TRANSPORT.unload}s). Holds ${e.def.transport} squads; right-click it with infantry to board. Shift queues it after the move.</div><div>${n ? n + ' aboard: ' + e.cargo.map(c => c.def.name).join(', ') : 'Empty'}</div>`, disabled: !tr.length, why: 'Nobody aboard', act: () => issue(G, tr.map(s => s.id), { type: 'unload' }, ui.queue || false) };
    }
    if (e.type === 'vehicle') (e.def.conversions || []).forEach((id, i) => {
      const C = D.HEAL.conversions[id], why = SIM.conversionBlock(G, e, id), done = e.conversion === id;
      out[8 + i] = { img: ico('medical'), label: C.name, tip: `<b>${C.name}</b><div>${C.about}</div><div>${costStr(C.cost[P.side] || C.cost)} &middot; ${C.time}s</div>${e.converting ? `<div>Converting: ${Math.round(e.converting.t / e.converting.total * 100)}%</div>` : ''}`, cost: C.cost[P.side] || C.cost, disabled: !!why, why, done, act: () => issue(G, [e.id], { type: 'upgrade', id }) };
    });
    if (e.type === 'squad' && e.garrison != null) out[2] = { img: ico('unload'), label: 'Exit building', tip: '<b>Exit building</b><div>Leave the house. Any move order also brings the squad out.</div>', act: () => issue(G, sel.filter(s => s.garrison != null).map(s => s.id), { type: 'unload' }) };
    if (e.type === 'squad') {
      let a = 4;
      for (const ab of e.def.abilities || []) {
        const A = D.ABILITIES[ab], cd = Math.max(0, (e.cooldowns[ab] || 0) - G.t), why = cd > 0 ? 'Recharging' : !SIM.canAfford(P, A.cost) ? 'Not enough munitions' : ((ab === 'barrage' || ab === 'smokeBarrage') && !e.crew) ? 'No mortar' : null;
        const extra = A.snare ? `<div>Click an enemy vehicle. ${A.dmg} damage through any armour, shocks the crew, and damages the engine of a vehicle at half health or less.</div>` : A.satchel ? `<div>Thrown, goes off ${A.fuse}s later: ${A.dmg} damage around it. Best against guns, buildings, bunkers and vehicles that sit still.</div>` : '';
        out[a++] = { img: ico(A.icon), label: A.name, tip: ab === 'breach' ? `<b>${A.name}</b><div>${costStr(A.cost)} &middot; click a building the enemy holds &middot; ${A.cooldown}s recharge</div><div>Grenades through the door throw the garrison out hurt and suppressed; your squad takes the building.</div>` : `<b>${A.name}</b><div>${costStr(A.cost)} &middot; range ${A.range} m &middot; ${A.cooldown}s recharge</div>${extra}`, cost: A.cost, cd, disabled: !!why, why, act: () => { ui.mode = { type: 'ability', id: ab, ids: sel.filter(s => (s.def.abilities || []).includes(ab)).map(s => s.id) }; } };
      }
      // mines (CoH3: on the engineers' build menu; here beside their abilities so both armies have room)
      (e.def.mines || []).forEach((id, i) => {
        const M = D.MINES[id], why = !SIM.canAfford(P, M.cost) ? 'Not enough munitions' : null, ids = sel.filter(s => (s.def.mines || []).includes(id)).map(s => s.id);
        out[5 + i] = { img: ico(M.kind === 'at' ? 'mine_at' : 'mine_ap'), label: M.name, tip: `<b>${M.name}</b><div>${costStr(M.cost)} &middot; ${M.time}s to lay &middot; Shift to lay several</div><div>${M.kind === 'at' ? 'Set off only by vehicles: heavy damage and engine damage (a damaged engine is wrecked).' : 'Set off by infantry or vehicles: hurts and suppresses men, damages engines.'} Hidden from the enemy until a minesweeper finds it.</div><div class="note">Stand-in: ${M.standIn}</div>`, cost: M.cost, disabled: !!why, why,
          act: () => { ui.mode = { type: 'mine', what: id, ids }; if (ui.touch) { mouse.x = RENDER.W / 2; mouse.y = RENDER.H * .42; mouse.inCanvas = true; flash('Tap where to lay it'); } } };
      });
      if (e.crew) out[6] = { img: ico('setup'), label: e.crew.state === 'packed' ? 'Set up facing' : 'Re-face', tip: '<b>Set up facing</b><div>Click a direction. The weapon only fires inside its arc.</div>', act: () => { ui.mode = { type: 'face', ids: sel.filter(s => s.crew).map(s => s.id) }; } };
      let u = 8;
      for (const up of e.def.upgrades || []) {
        const done = e.upgrades.has(up.id), busy = e.upgrading, why = done ? 'Fitted' : busy ? 'Upgrading' : !SIM.canAfford(P, up.cost) ? 'Not enough munitions' : !SIM.nearReinforcePoint(G, e) ? 'Must be near a base building' : null;
        out[u++] = { img: ico(up.sweeper ? 'sweeper' : up.swap && up.swap.sprite === 'flamethrower' ? 'flame' : 'lmg'), label: up.name, tip: `<b>${up.name}</b><div>${costStr(up.cost)} &middot; ${up.time}s</div>${up.sweeper ? `<div>Minesweeper: finds enemy mines within ${up.sweeper.detect} m. Right-click a mine it found to defuse it (${up.sweeper.defuse}s). Repairs +${up.sweeper.repair} health a second.</div>` : ''}${up.about ? `<div>${up.about}</div>` : ''}`, cost: up.cost, disabled: !!why, why, done, act: () => issue(G, [e.id], { type: 'upgrade', id: up.id }) };
      }
      if (e.def.builder) {
        out[10] = { img: ico('repair'), label: 'Repair', tip: '<b>Repair</b><div>Right-click a damaged vehicle or building of yours.</div>', act: () => { ui.mode = { type: 'repair', ids: sel.filter(s => s.def.builder).map(s => s.id) }; } };
        out[11] = { img: ico('build'), label: 'Construct', tip: '<b>Construct</b><div>Field defences and fighting positions. Base buildings are ordered from the HQ.</div>', act: () => { ui.page = 'build'; } };
      }
    }
    return out;
  }
  function pressSlot(i) { const s = cardFor()[i]; if (!s || s.disabled) { if (s && s.why) { flash(s.why); SND.ui('alError'); } return; } s.act(); armedSlot = ui.mode ? i : -1; }
  function startPlace(bid, hqId) {
    ui.mode = { type: 'place', what: bid, hq: hqId };
    if (ui.touch) { mouse.x = RENDER.W / 2; mouse.y = RENDER.H * .42; mouse.inCanvas = true; flash('Tap or drag to place it. Green fits, red shows why not.'); }
  }
  function slotColAct(a) {
    const P = G.players[0];
    if (a === 'reinforce') { P.autoReinforce = !P.autoReinforce; flash('Automatic reinforcement ' + (P.autoReinforce ? 'on' : 'off')); }
    if (a === 'hold') {
      const units = holdUnits(); if (!units.length) return;
      const on = !units.every(s => s.holdFire);
      issue(G, units.map(s => s.id), { type: 'holdFire', on }); flash(on ? 'Hold fire: firing only when ordered' : 'Hold fire off: firing at will'); lastPanelKey = ''; updatePanel();
    }
  }
  function flash(text) { el.banner.textContent = text; el.banner.classList.add('on'); clearTimeout(flash.t); flash.t = setTimeout(() => el.banner.classList.remove('on'), 1600); }
  function showTip(i, b) { const s = cardFor()[i]; if (!s) return; tip = i; el.tip.innerHTML = s.tip + (s.why && s.disabled ? `<div class="why">${s.why}</div>` : '') + `<span class="hk">${KEYS[i]}</span>`; el.tip.classList.add('on'); }
  function hideTip() { tip = null; el.tip.classList.remove('on'); }

  /* ---------------- update (10x a second) ---------------- */
  function update() {
    // a selected squad that crewed a gun: the new gun team joins the selection (and replaces the squad if it is gone)
    if (G.became) for (const id of [...ui.selected]) { const nid = G.became[id]; if (nid != null) { ui.selected.add(nid); if (!G.byId.get(id)) ui.selected.delete(id); delete G.became[id]; } }
    const P = G.players[0], E = G.players[1];
    // ticker
    // who is bleeding, and how fast: the side holding fewer victory points loses score for each it is behind
    const vpS = D.ECON.vpStart, vps = G.map.points.filter(p => p.type === 'victory'), lead = vps.filter(p => p.owner === 0).length - vps.filter(p => p.owner === 1).length;
    [[P, '.vp0', -lead], [E, '.vp1', lead]].forEach(([Q, cls, behind]) => {
      const n = el.ticker.querySelector(cls), low = Q.vp < vpS * .2;
      n.querySelector('b').textContent = Math.ceil(Math.max(0, Q.vp)); n.querySelector('s').style.width = (Q.vp / vpS * 100) + '%';
      n.classList.toggle('drain', behind > 0); n.classList.toggle('low', low);
      put(n.querySelector('u'), behind > 0 ? ICON.img('down', ICON.C.bad).repeat(Math.min(3, behind)) : '');
      n.title = behind > 0 ? 'Losing score: ' + behind + ' victory point' + (behind > 1 ? 's' : '') + ' behind' : 'Not losing score';
    });
    put(el.ticker.querySelector('.stars'), vps.map(p => { const by = p.owner < 0 && p.cap > 0 && p.capSide >= 0 ? p.capSide : p.owner >= 0 && p.cap < 1 ? p.owner : -1; return `<span class="star o${p.owner}" data-x="${p.x}" data-y="${p.y}"${by >= 0 ? ` style="--ring:conic-gradient(${RENDER.TEAM[by]} ${Math.round(p.cap * 50) * 2}%, #0a0d0f 0)"` : ''}>${ICON.img('victory', p.owner < 0 ? '#23292c' : '#fff')}</span>`; }).join(''));
    el.ticker.querySelector('.clock').textContent = U.fmtTime(G.t);
    { const pb = el.sys.querySelector('[data-a=pause]'); put(pb, ICON.img(ui.paused ? 'play' : 'pause')); pb.classList.toggle('on', !!ui.paused); }
    if (el.spec) {
      const line = Q => `<b style="color:${Q.F.colour}">${Q.F.name}</b> ${fmt(Q.res.mp)} mp &middot; ${fmt(Q.res.mu)} mu &middot; ${fmt(Q.res.fu)} fu &middot; pop ${Q.pop}/${Q.popCap}`;
      put(el.spec.querySelector('.sp0'), line(P)); put(el.spec.querySelector('.sp1'), line(E));
      el.spec.querySelectorAll('[data-x]').forEach(b => b.classList.toggle('on', +b.dataset.x === MAIN.speed()));
      const fb = el.spec.querySelector('.fogb'), fs = G.players[ui.fogSide || 0];
      put(fb, ui.noFog ? 'Fog off' : 'Fog: ' + (fs.side === 'us' ? 'US' : 'DE')); fb.classList.toggle('on', !ui.noFog);
      const mn = el.spec.classList.contains('min'); put(el.spec.querySelector('.minb'), mn ? '+' : '&minus;');
      el.spec.querySelector('.minb').title = mn ? 'Show the bar' : 'Fold the bar';
    }
    // resources
    const rs = el.res.querySelectorAll('.res');
    [['mp', 'mp'], ['mu', 'mu'], ['fu', 'fu']].forEach(([k], i) => { rs[i].querySelector('b').textContent = P.res[k] >= 1e4 ? Math.floor(P.res[k] / 1000) + 'k' : fmt(P.res[k]); const inc = P.income[k]; rs[i].querySelector('small').textContent = inc > .05 ? '+' + Math.round(inc) : ''; });
    rs[3].querySelector('b').textContent = P.pop + '/' + P.popCap; rs[3].classList.toggle('capped', P.pop >= P.popCap); put(rs[3].querySelector('small'), P.pop >= P.popCap ? 'full' : 'army');
    // tabs: your buildings. Lit when standing, filling while it goes up, a count and a bar while it makes something;
    // dashed: not built yet (order it from the HQ)
    const tabs = el.bottom.querySelector('.tabs'), sel = primary();
    const mine = G.ents.filter(b => b.type === 'building' && b.owner === 0 && !b.dead), types = [...new Set([P.F.hq, ...P.F.buildings, ...mine.map(b => b.defId)])].filter(t => D.BUILDINGS[t]);
    put(tabs, types.map(t => {
      const bs = mine.filter(b => b.defId === t), b = bs.find(q => q.queue && q.queue.length) || bs[0], q = b && b.built >= 1 && b.queue && b.queue[0];
      const f = !b ? 0 : b.built < 1 ? b.built : q ? q.t / q.total : 0;
      return `<div class="tab ${b ? 'own' : ''} ${b && b.built < 1 ? 'raising' : ''} ${sel && sel.defId === t ? 'on' : ''}" data-b="${t}" title="${D.BUILDINGS[t].name}${b ? '' : ': not built (order it from the HQ)'}"><img src="${glyphIcon(D.BUILDINGS[t].glyph)}" alt=""><span>${SHORT[t] || D.BUILDINGS[t].name}</span>${q ? `<em>${b.queue.length}</em>` : ''}${f ? `<i style="width:${Math.round(f * 100)}%"></i>` : ''}</div>`;
    }).join(''));
    document.body.classList.toggle('nosel', !sel); document.body.classList.toggle('unitsel', !!sel && sel.type !== 'building');
    updateAlerts(); updateRoster(); updatePanel(); updateCard();
    // command points dial (veterancy XP feeds it; nothing to spend yet)
    const xp = G.ents.filter(e => e.owner === 0 && e.type !== 'building').reduce((a, e) => a + (e.xp || 0), 0) + (P.xpBank || 0);
    const cp = Math.floor(xp / 1200), frac = (xp % 1200) / 1200;
    el.bg.querySelector('.dial b').textContent = cp; el.bg.querySelector('.dial circle').style.strokeDashoffset = (107 * (1 - frac)).toFixed(1);
  }
  function updateAlerts() {
    const P = G.players[0], now = G.t;
    // the same news twice in a row is one line with a count
    const list = [];
    for (const a of P.alerts) { if (now - a.t >= 9) continue; const l = list.find(q => q.text === a.text); if (l) { l.n++; l.x = a.x; l.y = a.y; } else list.push({ ...a, n: 1 }); }
    put(el.alerts, list.slice(ui.touch || document.body.classList.contains('mobile') ? -3 : -5).map(a => { const [name, tone] = ALERT[a.kind] || ['attack', 'info']; return `<div class="al ${tone}" data-x="${a.x}" data-y="${a.y}"><i>${ICON.img(name, '#14181a')}</i><span>${a.text}</span>${a.n > 1 ? `<b>&times;${a.n}</b>` : ''}</div>`; }).join(''));
  }
  /* alert kinds: symbol and tone (bad: act now; good: news; info: for the record) */
  const ALERT = { attack: ['attack', 'bad'], lost: ['lost', 'bad'], pinned: ['pinned', 'bad'], retreat: ['retreat', 'warn'], captured: ['strategic', 'good'], built: ['house', 'good'], ready: ['infantry', 'good'], vet: ['victory', 'good'], upgrade: ['upgrade', 'good'], garrison: ['house', 'info'], deflect: ['shield', 'info'], error: ['clear', 'warn'] };
  /* health as on the field: a block a man for squads, one bar for the rest */
  const pips = e => {
    const f = U.clamp(RENDER.healthOf(e), 0, 1), col = e.type === 'building' && e.built < 1 ? '#7fc4ff' : RENDER.HEALTH_COL(f);
    if (e.type !== 'squad') return `<span class="pips one"><i style="width:${Math.round(f * 100)}%;background:${col}"></i></span>`;
    const n = e.models.filter(m => m.alive).length, full = f * e.maxModels;
    return `<span class="pips">${Array.from({ length: e.maxModels }, (_, i) => i < n ? `<i style="background:linear-gradient(0deg,${col} ${Math.round(U.clamp(full - i, .25, 1) * 10) * 10}%,${col}55 0)"></i>` : '<i></i>').join('')}</span>`;
  };
  function updateRoster() {
    const units = G.ents.filter(e => e.owner === 0 && !e.dead && e.type !== 'building');
    units.sort((a, b) => (a.type === 'vehicle' ? 0 : 1) - (b.type === 'vehicle' ? 0 : 1) || a.id - b.id);
    const html = units.map(e => {
      const ss = RENDER.squadState(e), hit = G.t - e.lastHit < 4, crit = e.crit && (e.crit.engine || e.crit.gun);
      const st = ss ? `<em title="${RENDER.STATE[ss].label.toLowerCase()}"><img src="${RENDER.badgeURL(ss)}" alt=""></em>` : crit ? `<em class="sq ${e.crit.gun || e.crit.engine === 2 ? 'bad' : 'warn'}">${ICON.img(e.crit.gun ? 'gunout' : 'engine', '#14181a')}</em>` : hit ? `<em class="sq bad">${ICON.img('attack', '#14181a')}</em>` : '';
      return `<div class="ru ${ui.selected.has(e.id) ? 'sel' : ''} ${hit ? 'hit' : ''}" data-id="${e.id}" title="${e.def.name}"><img src="${glyphIcon(e.def.glyph)}" alt="">${pips(e)}${e.vet ? `<u>${ICON.img('victory', '#ffd34d').repeat(e.vet)}</u>` : ''}${groupOf(e.id) ? `<span class="grp">${groupOf(e.id)}</span>` : ''}${st}</div>`;
    }).join('');
    if (html !== el.roster._u) { el.roster.querySelector('.r-units').innerHTML = html; el.roster._u = html; }
  }
  function updatePanel() {
    const body = el.bottom.querySelector('.pbody'), pc = el.bottom.querySelector('.portrait'), sc = el.bottom.querySelector('.slotcol');
    const sel = selEnts();
    if (!sel.length) { put(body, '<div class="empty">Nothing selected</div>'); pc.getContext('2d').clearRect(0, 0, pc.width, pc.height); put(sc, ''); lastPanelKey = ''; return; }
    if (sel.length > 1) {
      const key = 'multi:' + sel.map(e => e.id).join(',');
      put(body, `<div class="phead"><h3>${sel.length} selected</h3><div class="role">Buttons: ${sel[0].def.name}</div></div><div class="multi">${sel.slice(0, 16).map(e => `<div class="mt o${e.owner}" title="${e.def.name}"><img src="${glyphIcon(e.def.glyph || 'house')}" alt="">${pips(e)}</div>`).join('')}</div>`);
      // the portrait shows the first unit of the selection (an empty frame looked broken)
      if (key !== lastPanelKey) { const f = sel[0]; if (f.type === 'building') drawBuildingPortrait(pc, f); else RENDER.portrait(G, f, pc); lastPanelKey = key; }
      put(sc, holdToggle()); return;
    }
    const e = sel[0], P = G.players[e.owner] || { F: { name: 'Abandoned' } }, own = e.owner === 0;
    const key = e.id + ':' + (e.crew ? e.crew.state : '') + ':' + (e.type === 'building' ? e.built >= 1 : '');
    if (key !== lastPanelKey) { if (e.type === 'building') drawBuildingPortrait(pc, e); else RENDER.portrait(G, e, pc); lastPanelKey = key; }
    const who = own ? '' : `<span class="who" style="background:${RENDER.PLATE[e.owner] || '#5d605c'}">${e.owner < 0 ? 'Abandoned' : 'Enemy'}</span>`;
    const chip = (name, text, tone, title) => `<span class="chip ${tone || ''}"${title ? ` title="${title}"` : ''}>${ICON.img(name, tone === 'bad' || tone === 'warn' || tone === 'good' ? '#14181a' : ICON.C.ink)}${text}</span>`;
    const hpBar = (f, text, squad) => `<div class="hp">${squad ? pips(e) : `<span class="pips one"><i style="width:${Math.round(U.clamp(f, 0, 1) * 100)}%;background:${e.type === 'building' && e.built < 1 ? '#7fc4ff' : RENDER.HEALTH_COL(f)}"></i></span>`}<b>${text}</b></div>`;
    if (e.type === 'building') {
      const hp = Math.max(0, e.hp / e.maxHp), heals = e.def.heal || (e.upgrades && e.upgrades.has('medical')), chips = [];
      if (e.def.reinforce) chips.push(chip('reinforce', 'Reinforces', '', 'Squads near it replace their losses'));
      if (heals) chips.push(chip('medic', 'Heals ' + (e.def.heal || D.HEAL.hqUpgrades.medical).reach + ' m', '', 'Heals infantry near it, out of combat'));
      if (e.upgrading) chips.push(chip('upgrade', D.HEAL.hqUpgrades[e.upgrading.id].name + ' ' + Math.round(e.upgrading.t / e.upgrading.total * 100) + '%'));
      put(body, `<div class="phead">${who}<h3>${e.def.name}</h3><div class="role">${e.built < 1 ? 'Going up' : e.def.produce.length ? e.def.produce.map(u => SHORT[u] || SIM.unitDef(u).name).join(', ') : ''}</div></div>` +
        (e.built < 1 ? hpBar(e.built, Math.round(e.built * 100) + '%') : hpBar(hp, Math.ceil(e.hp))) +
        (chips.length ? `<div class="chips">${chips.join('')}</div>` : '') +
        (own && e.queue.length ? `<div class="queue">${e.queue.map((q, i) => `<div class="qi" data-q="${i}" title="Click to cancel"><img src="${unitIcon(q.unit)}" alt=""><u>${ICON.img('clear', '#fff')}</u><i style="width:${i ? 0 : Math.round(q.t / q.total * 100)}%"></i>${i ? '' : `<b>${Math.max(0, Math.ceil(q.total - q.t))}s</b>`}</div>`).join('')}</div>` : !e.def.produce.length && e.def.about ? `<div class="desc">${e.def.about}</div>` : ''));
      put(sc, own && e.def.retreat ? `<button class="toggle ${P.autoReinforce ? 'on' : ''}" data-act="reinforce" title="Automatic reinforcement: squads that have lost men refill near base buildings and pay manpower for each man. Toggle off to keep the manpower.">${ICON.img('reinforce')}<small>${P.autoReinforce ? 'Auto' : 'Off'}</small><span class="k">T</span></button>` : '');
      return;
    }
    const th = e.def.vet || [1000, 3000, 6000], next = th[Math.min(2, e.vet)], prev = e.vet ? th[e.vet - 1] : 0;
    const xpf = e.vet >= 3 ? 1 : (e.xp - prev) / (next - prev), squad = e.type === 'squad', hpf = RENDER.healthOf(e);
    const cov = squad ? COMBAT.squadCover(G, e) : null, ss = RENDER.squadState(e), chips = [];
    // what is happening to it first, then where it stands
    if (ss) chips.push(chip(ss, { retreat: 'Retreating', pinned: 'Pinned', suppressed: 'Suppressed' }[ss], ss === 'pinned' ? 'bad' : 'warn', { retreat: 'Running home; it takes no orders', pinned: 'Flat on the ground: only a retreat order works', suppressed: 'Slower and less accurate' }[ss]));
    if (e.owner < 0) chips.push(chip('infantry', ui.touch ? 'Tap with infantry to crew it' : 'Right-click with infantry to crew it', 'warn'));
    if (e.crit) { if (e.crit.engine) chips.push(chip('engine', e.crit.engine === 2 ? 'Immobilised' : 'Engine damaged', e.crit.engine === 2 ? 'bad' : 'warn')); if (e.crit.gun) chips.push(chip('gunout', 'Gun destroyed', 'bad')); if (e.crit.shockT > G.t) chips.push(chip('shock', 'Crew shocked', 'warn')); }
    if (own && e.holdFire) chips.push(chip('holdFire', 'Hold fire', '', 'Fires only at targets you order it to attack'));
    if (e.upgrading) chips.push(chip('upgrade', 'Upgrading ' + Math.round(e.upgrading.t / e.upgrading.total * 100) + '%'));
    if (e.converting) chips.push(chip('upgrade', 'Converting ' + Math.round(e.converting.t / e.converting.total * 100) + '%'));
    if (squad && e.building) chips.push(chip('build', 'Building'));
    if (squad && e.crew) chips.push(chip('setup', ({ packed: 'Packed up', setting: 'Setting up', deployed: 'Set up', tearing: 'Packing up' })[e.crew.state], '', 'A packed-up weapon cannot fire'));
    if (squad && e.garrison != null) chips.push(chip('house', 'In a building'));
    if (!squad && e.order.type === 'reverse') chips.push(chip('reverse', 'Reversing'));
    if (cov) chips.push(`<span class="chip cov" style="--c:${D.COVER[cov].colour}">${ICON.img('shield', D.COVER[cov].colour)}${{ none: 'No cover', light: 'Light cover', heavy: 'Heavy cover', garrison: 'Heavy cover', negative: 'Exposed' }[cov]}</span>`);
    { const hgt = MAP.hAt(G.map, e.x, e.y); if (hgt >= 1.5) chips.push(chip('height', hgt.toFixed(0) + ' m up', '', 'High ground: sees further; from 2.5 m above a target it fires over the target\'s cover')); }
    if (!squad && e.def.transport) chips.push(chip('infantry', (e.cargo || []).length + '/' + e.def.transport + ' aboard', '', (e.cargo || []).map(c => c.def.name).join(', ')));
    if (e.conversion === 'medical') chips.push(chip('medic', 'Heals when stopped'));
    const weapons = squad ? [...new Set(e.models.filter(m => m.alive && m.weapon).map(m => D.W[m.weapon].name).concat(e.def.crewWeapon ? [SIM.weaponOf(e).name] : []))] : e.def.weapons.map(w => D.W[w].name);
    const men = squad ? e.models.filter(m => m.alive).length : 0;
    put(body, `<div class="phead">${who}<h3>${e.def.name}</h3><div class="role">${e.def.role}</div>` +
      `<div class="vet" title="Veterancy: ${Math.floor(e.xp)} / ${e.vet >= 3 ? th[2] : next} experience"><span class="vs">${[0, 1, 2].map(i => ICON.img('victory', i < e.vet ? '#ffd34d' : '#4a5257')).join('')}</span><span class="xpbar"><i style="width:${Math.round(U.clamp(xpf, 0, 1) * 100)}%"></i></span></div></div>` +
      hpBar(hpf, squad ? `${men}/${e.maxModels}` : Math.round(Math.max(0, hpf) * 100) + '%', squad) +
      (squad && !e.retreating && e.supp > .03 ? `<div class="supp" title="Suppression: past the first mark the squad is suppressed (slower, less accurate), past the second it is pinned (only a retreat order works). It wears off out of fire, faster in cover.">${ICON.img('suppressed', '#ffb35c')}<b><i style="width:${Math.round(Math.min(1, e.supp / D.SUPP.cap) * 100)}%;background:${e.suppState === 2 ? RENDER.STATE.pinned.fill : e.suppState === 1 ? RENDER.STATE.suppressed.fill : '#c9a865'}"></i><u style="left:${D.SUPP.suppressed / D.SUPP.cap * 100}%"></u><u style="left:${D.SUPP.pinned / D.SUPP.cap * 100}%"></u></b></div>` : '') +
      `<div class="chips">${chips.join('')}</div>` +
      `<div class="more">${rangeLine(e.defId)}<div>${weapons.join(' &middot; ')}</div>${squad ? '' : `<div>Armour ${e.def.armor.join(' / ')} (front / side / rear)</div>`}</div>`);
    put(sc, (own ? holdToggle() : '') + (e.upgrades && e.upgrades.size ? [...e.upgrades].map(u => { const q = (e.def.upgrades || []).find(x => x.id === u) || {}; return `<div class="eq" title="Fitted: ${q.name || u}">${ICON.img(u === 'flame' ? 'flame' : q.sweeper ? 'sweeper' : u === 'm2hb' ? 'mg' : 'lmg')}</div>`; }).join('') : ''));
  }
  function drawBuildingPortrait(cv, b) {
    const g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height);
    if (RENDER.buildingPortrait(b.defId, b.owner, cv, b.built < 1 ? (b.built < .5 ? 'build33' : 'build66') : b.hp < b.maxHp * .5 ? 'damaged' : 'normal')) return;
    const im = new Image(); im.onload = () => g.drawImage(im, 0, 0, cv.width, cv.height); im.src = buildingIcon(b.defId);
  }
  function updateCard() {
    const slots = cardFor();
    slots.forEach((s, i) => {
      const b = cardSlots[i];
      const poor = !!(s && s.disabled && /^Not enough/.test(s.why || '')), cool = !!(s && s.cd > 0);
      b.classList.toggle('empty', !s); b.classList.toggle('dis', !!(s && s.disabled)); b.classList.toggle('done', !!(s && s.done));
      b.classList.toggle('poor', poor); b.classList.toggle('lock', !!(s && s.disabled && !poor && !cool && !s.done)); b.classList.toggle('pic', !!(s && s.id));
      b.classList.toggle('armed', !!(s && ui.mode && armedSlot === i));
      const img = b.querySelector('img');
      if (!s) { img.removeAttribute('src'); b.querySelector('.cd').textContent = ''; b.querySelector('.lb').textContent = ''; put(b.querySelector('.cost'), ''); return; }
      if (img.getAttribute('src') !== s.img) img.src = s.img;
      b.querySelector('.lb').textContent = wordFor(s);
      b.querySelector('.cd').textContent = cool ? Math.ceil(s.cd) : '';
      const price = s.cost && !s.done ? costStr(s.cost) : '', pc = b.querySelector('.cost');
      put(pc, price); pc.classList.toggle('two', ['mp', 'mu', 'fu'].filter(q => (s.cost || {})[q]).length > 1); b.classList.toggle('priced', !!price);
    });
    if (tip != null) { const s = slots[tip]; if (!s) hideTip(); }
  }

  /* ---------------- minimap and tactical map (both the map turned 45 degrees to match the camera) ---------------- */
  /* a diamond: the map turned 45 degrees like the camera, not squashed. `cv` is the canvas being drawn or read: the
     minimap, or the tactical map's big canvas */
  let cv = null;
  function mmQ() { return cv.width / (2 * G.map.w) * .98; }
  function mmToScreen(x, y) { const q = mmQ(), mx = x - G.map.w / 2, my = y - G.map.h / 2; return [cv.width / 2 + (mx - my) * q, cv.height / 2 + (mx + my) * q]; }
  function mmToWorld(px, py) { const q = mmQ(), a = (px - cv.width / 2) / q, b = (py - cv.height / 2) / q; return [(a + b) / 2 + G.map.w / 2, (b - a) / 2 + G.map.h / 2]; }
  /* draw a grid canvas (one pixel a cell of `cell` m) onto the turned map: the turn is affine, so one drawImage does it */
  function drawGrid(g, img, cell) {
    const q = mmQ(), m = G.map; g.save();
    g.setTransform(q * cell, q * cell, -q * cell, q * cell, cv.width / 2 + (-m.w / 2 + m.h / 2) * q, cv.height / 2 + (-m.w / 2 - m.h / 2) * q);
    g.imageSmoothingEnabled = true; g.drawImage(img, 0, 0); g.restore();
  }
  function drawMinimap() { cv = el.mmc; paintMap(el.mmc, false); }
  /* the terrain under both maps, drawn once per canvas size: k scales marks drawn for the 236 px minimap */
  function mapBase(c, k) {
    if (c._base && c._base.width === c.width && c._base.height === c.height) return c._base;
    const m = G.map, b = document.createElement('canvas'); b.width = c.width; b.height = c.height; const bg = b.getContext('2d');
    bg.fillStyle = '#4a4a38';
    const pts = [[0, 0], [m.w, 0], [m.w, m.h], [0, m.h]].map(([x, y]) => mmToScreen(x, y));
    bg.beginPath(); pts.forEach(([x, y], i) => i ? bg.lineTo(x, y) : bg.moveTo(x, y)); bg.closePath(); bg.fill();
    // height: lighter on the rises, a contour every 1.5 m
    if (m.hgt) for (let y = 0; y < m.h; y += 2) for (let x = 0; x < m.w; x += 2) {
      const h = MAP.hAt(m, x + 1, y + 1); if (h < .8) continue;
      const [a, bb] = mmToScreen(x + 1, y + 1), edge = Math.floor(MAP.hAt(m, x + 3, y + 1) / 1.5) !== Math.floor(h / 1.5) || Math.floor(MAP.hAt(m, x + 1, y + 3) / 1.5) !== Math.floor(h / 1.5);
      bg.fillStyle = edge ? 'rgba(30,26,16,.35)' : `rgba(230,215,160,${Math.min(.35, h * .055)})`; bg.fillRect(a - 1.3 * k, bb - 1.3 * k, 2.6 * k, 2.6 * k);
    }
    for (const rd of m.roads) { bg.strokeStyle = rd.kind === 'track' ? '#8f7a5a' : '#a89878'; bg.lineWidth = (rd.kind === 'track' ? 1.3 : 2) * k; bg.beginPath(); rd.pts.forEach(([x, y], i) => { const [a, bb] = mmToScreen(x, y); i ? bg.lineTo(a, bb) : bg.moveTo(a, bb); }); bg.stroke(); }
    bg.fillStyle = '#2f3a22'; for (const t of m.trees) { const [a, bb] = mmToScreen(t.x, t.y); bg.fillRect(a - k, bb - k, 2.5 * k, 2.5 * k); }
    bg.fillStyle = '#c9b89a';
    for (const hh of m.houses) {
      if (hh.pit) continue;
      // the big map draws each house's real footprint; the minimap a dot
      if (k > 1.5 && hh.w) { const P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => mmToScreen(hh.x + sx * hh.w / 2, hh.y + sy * hh.d / 2)); bg.beginPath(); P.forEach(([x, y], i) => i ? bg.lineTo(x, y) : bg.moveTo(x, y)); bg.closePath(); bg.fill(); }
      else { const [a, bb] = mmToScreen(hh.x, hh.y); bg.fillRect(a - 2.5 * k, bb - 2.5 * k, 5 * k, 5 * k); }
    }
    return c._base = b;
  }
  /* territory tint and fog as one small grid image each, laid over the turned map */
  function overlayGrids(g, P) {
    const m = G.map, step = 4, tw = Math.ceil(m.w / step), th = Math.ceil(m.h / step);
    const T = overlayGrids.t || (overlayGrids.t = document.createElement('canvas')); if (T.width !== tw) { T.width = tw; T.height = th; }
    const tg = T.getContext('2d'), ti = tg.createImageData(tw, th);
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
      const S = MAP.sectorAt(m, x * step + 2, y * step + 2); if (S.owner < 0) continue;
      const o = (y * tw + x) * 4, col = S.owner === 0 ? [74, 163, 255] : [255, 90, 74];
      ti.data[o] = col[0]; ti.data[o + 1] = col[1]; ti.data[o + 2] = col[2]; ti.data[o + 3] = S.supplied ? 82 : 36;
    }
    tg.putImageData(ti, 0, 0); drawGrid(g, T, step);
    if (ui.noFog) return;
    const gw = m.w / FOG.C, gh = m.h / FOG.C;
    const F = overlayGrids.f || (overlayGrids.f = document.createElement('canvas')); if (F.width !== gw) { F.width = gw; F.height = gh; }
    const fg = F.getContext('2d'), fi = fg.createImageData(gw, gh);
    for (let i = 0; i < P.vis.length; i++) if (P.vis[i] !== 2) { fi.data[i * 4] = 10; fi.data[i * 4 + 1] = 12; fi.data[i * 4 + 2] = 16; fi.data[i * 4 + 3] = P.vis[i] ? 100 : 150; }
    fg.putImageData(fi, 0, 0); drawGrid(g, F, FOG.C);
  }
  function paintMap(c, big) {
    const g = c.getContext('2d'), m = G.map, k = c.width / 236, z = big ? c._z || 1 : 2;   // z: icon px to canvas px (smaller on a small map)
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
    g.drawImage(mapBase(c, k), 0, 0);
    const P = G.players[ui.fogSide || 0];
    overlayGrids(g, P);
    // points (always shown, even in fog)
    for (const p of m.points) { const [a, b] = mmToScreen(p.x, p.y); RENDER.pointIcon(g, p, a, b, big ? 1.1 * z : p.type === 'victory' ? 1.05 : .92, null); }
    // units: dots on the minimap; on the tactical map each unit's own icon in its side's colour
    for (const e of G.ents) {
      if (e.dead || !FOG.shown(G, e)) continue;
      const [a, b] = mmToScreen(e.x, e.y), sel = ui.selected.has(e.id);
      const col = e.owner === 0 ? '#5ab4ff' : e.owner < 0 ? '#bbb' : '#ff5a4a';
      if (big) { tacIcon(g, e, a, b, col, sel, z); continue; }
      mmDot(g, e, a, b, sel);
    }
    // alerts
    for (const al of P.alerts) if (G.t - al.t < 4 && (al.kind === 'attack' || al.kind === 'lost')) { const [a, b] = mmToScreen(al.x, al.y); g.strokeStyle = '#fff'; g.lineWidth = 2; const s = (big ? 16 : 7) * z + (G.t * 6 % 4) * z; g.strokeStyle = '#ffd34d'; g.lineWidth = 2 * z; g.beginPath(); g.arc(a, b, s, 0, 7); g.stroke(); }
    // where selected units are going, queued stops included (reference board: order path on the minimap)
    g.setLineDash(big ? [5 * z, 4 * z] : [4, 4]); g.lineWidth = big ? 1.6 * z : 2.4;
    for (const e of selEnts()) {
      if (e.owner !== 0 || e.type === 'building') continue;
      const stops = []; if (e.path && e.path.length) stops.push(e.path[e.path.length - 1]); for (const q of e.queue || []) if (q.x != null) stops.push(q);
      if (!stops.length) continue;
      g.strokeStyle = 'rgba(200,240,255,.85)'; g.beginPath(); let [a, b] = mmToScreen(e.x, e.y); g.moveTo(a, b);
      for (const q of stops) { [a, b] = mmToScreen(q.x, q.y); g.lineTo(a, b); } g.stroke();
      const r = big ? 3 * z : 3; g.fillStyle = '#e8f8ff'; for (const q of stops) { [a, b] = mmToScreen(q.x, q.y); g.fillRect(a - r, b - r, r * 2, r * 2); }
    }
    g.setLineDash([]);
    // camera footprint: the whole screen, as the ground the camera shows (the HUD floats over the view, it doesn't crop it)
    const corners = [[0, 0], [RENDER.W, 0], [RENDER.W, RENDER.H], [0, RENDER.H]].map(([x, y]) => RENDER.toWorld(x, y)).map(([x, y]) => mmToScreen(x, y));
    g.save();
    if (!big) { const w = c.width, h = c.height; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w, h / 2); g.lineTo(w / 2, h); g.lineTo(0, h / 2); g.closePath(); g.clip(); }
    g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 3 * z; g.beginPath(); corners.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 1.4 * z; g.stroke();
    g.restore();
  }

  /* ---------------- tactical map (CoH3: M) ----------------
     The whole battlefield on one screen while the battle runs on: territory and supply, points, fog, every unit you can
     see as its icon, where selected units are headed, and the camera. Orders work on it as on the field: left-click or
     drag selects your units, right-click moves (an enemy: attack; a point's icon: capture), Shift queues, attack-move
     and reverse from the card aim on it, a double-click on the ground takes the camera there and closes the map.
     Touch: tap your unit to select it, tap ground, an enemy or a point to order; double-tap ground to look there. */
  const TAC_R = 11;   // marker size on the tactical map, px
  const HOLD = '#ffb0a8';
  /* the field's marker, smaller: plate, symbol, a dot for its state */
  function tacIcon(g, e, a, b, col, sel, z) {
    const w = 26 * z, hh = 19 * z;
    g.save(); g.translate(a, b); g.lineJoin = 'round';
    RENDER.platePath(g, e.owner, w, hh); g.strokeStyle = sel ? '#fff' : 'rgba(8,10,12,.92)'; g.lineWidth = (sel ? 5 : 3) * z; g.stroke(); g.fillStyle = RENDER.PLATE[e.owner] || '#5d605c'; g.fill();
    g.drawImage(ICON.get(e.def.glyph || 'infantry', 72), -8.5 * z, -8.5 * z, 17 * z, 17 * z);
    const f = U.clamp(RENDER.healthOf(e), 0, 1); if (f < .98) { g.fillStyle = 'rgba(8,10,12,.92)'; g.fillRect(-w / 2 - z, hh / 2, w + 2 * z, 5 * z); g.fillStyle = RENDER.HEALTH_COL(f); g.fillRect(-w / 2, hh / 2 + z, w * f, 3 * z); }
    const ss = RENDER.squadState(e); if (ss || e.owner === 0 && e.holdFire) { g.fillStyle = 'rgba(8,10,12,.92)'; g.beginPath(); g.arc(w / 2, -hh / 2, 6 * z, 0, 7); g.fill(); g.fillStyle = ss ? RENDER.STATE[ss].fill : HOLD; g.beginPath(); g.arc(w / 2, -hh / 2, 4.6 * z, 0, 7); g.fill(); }
    g.restore();
  }
  /* minimap marks: shape says what (building square, vehicle big, squad small) and whose (yours round-cornered and
     light, the enemy's a diamond), so both read on their own colour of ground */
  function mmDot(g, e, a, b, sel) {
    const own = e.owner === 0, r = e.type === 'building' ? 7 : e.type === 'vehicle' ? 8 : 6.4;
    g.lineWidth = 3; g.strokeStyle = 'rgba(8,10,12,.95)'; g.fillStyle = e.owner < 0 ? '#c4c4bc' : own ? (sel ? '#ffffff' : '#a6d6ff') : '#ff4632';
    g.beginPath();
    if (e.type === 'building') g.rect(a - r, b - r, r * 2, r * 2); else if (own || e.owner < 0) g.arc(a, b, r, 0, 7); else { g.moveTo(a, b - r * 1.3); g.lineTo(a + r * 1.3, b); g.lineTo(a, b + r * 1.3); g.lineTo(a - r * 1.3, b); g.closePath(); }
    g.stroke(); g.fill();
  }
  function tacSize() {
    if (!el.tacc) return;
    const W = window.innerWidth, H = window.innerHeight, phone = document.body.classList.contains('mobile'), side = Math.max(200, phone ? Math.min(W - 180, H - 12) : Math.min(W - 16, H - 56));
    const dpr = Math.min(2, window.devicePixelRatio || 1), px = Math.round(side * dpr);
    el.tacc.style.width = el.tacc.style.height = side + 'px';
    el.tacc._dpr = dpr; el.tacc._z = dpr * U.clamp(side / 760, .62, 1); if (el.tacc.width !== px) el.tacc.width = el.tacc.height = px;
  }
  function drawTac() {
    if (!ui.tac || !el.tacc) return;
    const keep = cv; cv = el.tacc;
    const g = el.tacc.getContext('2d');
    paintMap(el.tacc, true);
    // the box being dragged
    const d = tac.drag; if (d && d.moved) { g.strokeStyle = '#78dcff'; g.lineWidth = 1.5; g.fillStyle = 'rgba(120,220,255,.08)'; g.fillRect(d.x0, d.y0, d.x1 - d.x0, d.y1 - d.y0); g.strokeRect(d.x0, d.y0, d.x1 - d.x0, d.y1 - d.y0); }
    cv = keep;
  }
  const tac = { drag: null, lastTap: 0 };
  function toggleTac(on) {
    ui.tac = on == null ? !ui.tac : !!on;
    if (ui.tac && !el.tac) buildTac();
    if (!el.tac) return;
    el.tac.classList.toggle('on', ui.tac);
    const b = el.mm.querySelector('[data-a=tac]'); if (b) b.classList.toggle('on', ui.tac);
    if (ui.tac) { tacSize(); drawTac(); } else tac.drag = null;
  }
  function tacPos(e) { const r = el.tacc.getBoundingClientRect(), s = el.tacc.width / r.width; return [(e.clientX - r.left) * s, (e.clientY - r.top) * s]; }
  /* the unit icon under a tactical-map position (canvas px): own units first */
  function tacEntAt(px, py, mineOnly) {
    const keep = cv; cv = el.tacc;
    const z = el.tacc._dpr || 1; let best = null, bd = ((TAC_R + (ui.touch ? 10 : 3)) * z) ** 2;
    for (const e of G.ents) {
      if (e.dead || !FOG.shown(G, e) || (mineOnly && e.owner !== 0)) continue;
      const [a, b] = mmToScreen(e.x, e.y), q = (a - px) ** 2 + (b - py) ** 2 - (e.owner === 0 ? 20 * z * z : 0);
      if (q < bd) { bd = q; best = e; }
    }
    cv = keep; return best;
  }
  function tacPointAt(px, py) {
    const keep = cv; cv = el.tacc; let best = null, bd = ((ui.touch ? 26 : 18) * (el.tacc._dpr || 1)) ** 2;
    for (const p of G.map.points) { const [a, b] = mmToScreen(p.x, p.y), q = (a - px) ** 2 + (b - py) ** 2; if (q < bd) { bd = q; best = p; } }
    cv = keep; return best;
  }
  /* where a world spot shows on the tactical map, in page px (for tests) */
  function tacToClient(x, y) { const keep = cv; cv = el.tacc; const [a, b] = mmToScreen(x, y); cv = keep; const r = el.tacc.getBoundingClientRect(), s = r.width / el.tacc.width; return [r.left + a * s, r.top + b * s]; }
  function tacWorld(px, py) { const keep = cv; cv = el.tacc; const w = mmToWorld(px, py); cv = keep; return w; }
  /* an order from the tactical map: the same choices as a right-click on the field, for what a map can show */
  function tacOrder(px, py, Q) {
    const units = selEnts().filter(s => s.owner === 0 && s.type !== 'building').map(s => s.id);
    const [wx, wy] = tacWorld(px, py);
    const m = ui.mode;
    if (m && (m.type === 'attackMove' || m.type === 'reverse')) { const ids = m.ids || units; if (ids.length) { issue(G, ids, { type: m.type, x: wx, y: wy }, Q); marker(wx, wy, m.type === 'attackMove' ? '#ff6a5a' : '#ffd36a'); pinnedNote(ids); } if (!Q) ui.mode = null; return true; }
    const bsel = selEnts().filter(s => s.owner === 0 && s.type === 'building');
    if (!units.length) { if (bsel.length) { issue(G, bsel.map(s => s.id), { type: 'rally', x: wx, y: wy }); flash('Rally point set'); return true; } return false; }
    const foe = tacEntAt(px, py, false);
    if (foe && foe.owner === 1) { issue(G, units, { type: 'attack', target: foe.id }, Q); marker(foe.x, foe.y, '#ff6a5a'); return true; }
    const p = tacPointAt(px, py);
    if (p) { issue(G, units, { type: 'move', x: p.x, y: p.y, point: p.id }, Q); marker(p.x, p.y, '#ffe27a'); pinnedNote(units); flash(p.owner === 0 ? 'Holding the point' : 'Capturing the point'); return true; }
    issue(G, units, { type: 'move', x: wx, y: wy }, Q); marker(wx, wy, Q ? '#b8f0ff' : '#7fe0ff'); pinnedNote(units); return true;
  }
  function tacLook(px, py) { const [wx, wy] = tacWorld(px, py); RENDER.cam.x = U.clamp(wx, 0, G.map.w); RENDER.cam.y = U.clamp(wy, 0, G.map.h); RENDER.clampCam(G); toggleTac(false); }
  function tacSelect(px, py, add) {
    const t = tacEntAt(px, py, true);
    if (t) { if (add) { if (ui.selected.has(t.id)) ui.selected.delete(t.id); else ui.selected.add(t.id); } else ui.selected = new Set([t.id]); ui.page = 'main'; return true; }
    return false;
  }
  function buildTac() {
    el.tac = h('div', 'tacmap', `<div class="tachead"><b>Tactical map</b><span class="tachelp desk">Left-click / drag: select &middot; Right-click: move, attack, capture &middot; Shift: queue &middot; Double-click: look there &middot; M: close</span><span class="tachelp touch">Tap your unit, then tap where to go &middot; double-tap to look there</span><button class="tacx" title="Close (M)">&#10005;</button></div><canvas></canvas>`);
    el.tacc = el.tac.querySelector('canvas');
    $('#hud').appendChild(el.tac);
    el.tac.querySelector('.tacx').addEventListener('click', () => toggleTac(false));
    const c = el.tacc;
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.style.touchAction = 'none';
    c.addEventListener('pointerdown', e => {
      e.preventDefault();
      const [px, py] = tacPos(e);
      if (e.pointerType === 'touch') { ui.touch = true; tac.touch = { px, py, t: performance.now() }; return; }
      if (e.button === 0) tac.drag = { x0: px, y0: py, x1: px, y1: py, moved: false, shift: e.shiftKey };
      if (e.button === 2) tacOrder(px, py, e.shiftKey);
    });
    c.addEventListener('pointermove', e => {
      if (!tac.drag || e.pointerType === 'touch') return;
      const [px, py] = tacPos(e); tac.drag.x1 = px; tac.drag.y1 = py;
      if (Math.hypot(px - tac.drag.x0, py - tac.drag.y0) > 6) tac.drag.moved = true;
    });
    c.addEventListener('pointerup', e => {
      const [px, py] = tacPos(e), now = performance.now();
      if (e.pointerType === 'touch') {
        const t0 = tac.touch; tac.touch = null; if (!t0 || Math.hypot(px - t0.px, py - t0.py) > 14 * (el.tacc._dpr || 1)) return;
        const dbl = now - tac.lastTap < 320 && Math.hypot(px - tac.lastX, py - tac.lastY) < 30; tac.lastTap = now; tac.lastX = px; tac.lastY = py;
        if (dbl && !tacEntAt(px, py, false)) { tacLook(px, py); return; }
        if (ui.mode && (ui.mode.type === 'attackMove' || ui.mode.type === 'reverse')) { tacOrder(px, py, !!ui.queue); return; }
        // your own unit: select it (Add on the toolbar adds); anything else with units selected: an order
        if (tacSelect(px, py, !!ui.multi)) return;
        tacOrder(px, py, !!ui.queue);
        return;
      }
      const d = tac.drag; tac.drag = null; if (!d || e.button !== 0) return;
      if (d.moved) {
        const keep = cv; cv = el.tacc;
        const x0 = Math.min(d.x0, px), x1 = Math.max(d.x0, px), y0 = Math.min(d.y0, py), y1 = Math.max(d.y0, py);
        const got = G.ents.filter(en => !en.dead && en.owner === 0 && en.type !== 'building' && (() => { const [a, b] = mmToScreen(en.x, en.y); return a >= x0 && a <= x1 && b >= y0 && b <= y1; })());
        cv = keep;
        if (!d.shift) ui.selected.clear(); got.forEach(g => ui.selected.add(g.id)); ui.page = 'main'; return;
      }
      if (ui.mode && (ui.mode.type === 'attackMove' || ui.mode.type === 'reverse')) { tacOrder(px, py, e.shiftKey); return; }
      const dbl = now - tac.lastTap < 320 && Math.hypot(px - tac.lastX, py - tac.lastY) < 12; tac.lastTap = now; tac.lastX = px; tac.lastY = py;
      if (tacSelect(px, py, e.shiftKey)) return;
      if (dbl) { tacLook(px, py); return; }
      if (!e.shiftKey) ui.selected.clear();
    });
    c.addEventListener('wheel', e => e.preventDefault(), { passive: false });
    if (!tac.resizeBound) { tac.resizeBound = true; window.addEventListener('resize', () => { if (ui.tac) { tacSize(); drawTac(); } }); }
  }
  /* event position on the minimap in canvas pixels, whatever size the HUD is drawn at */
  function mmEventWorld(e) { cv = el.mmc; const r = el.mmc.getBoundingClientRect(); return mmToWorld((e.clientX - r.left) * el.mmc.width / r.width, (e.clientY - r.top) * el.mmc.height / r.height); }
  function toggleHeight() { ui.heightView = !ui.heightView; flash(ui.heightView ? 'Height view: green low, red high, a line every metre (H to hide)' : 'Height view off'); const b = el.mm.querySelector('[data-a=height]'); if (b) b.classList.toggle('on', ui.heightView); }
  function mmButton(a) {
    if (a === 'selv') ui.selected = new Set(G.ents.filter(e => e.owner === 0 && e.type === 'vehicle' && !e.dead).map(e => e.id));
    else if (a === 'seli') ui.selected = new Set(G.ents.filter(e => e.owner === 0 && e.type === 'squad' && !e.dead).map(e => e.id));
    else if (a === 'pause') togglePause();
    else if (a === 'height') toggleHeight();
    else if (a === 'tac') { toggleTac(); return; }
    else if (a === 'menu') MAIN.menu(true);
    ui.page = 'main';
  }
  function togglePause() { ui.paused = !ui.paused; flash(ui.paused ? 'Tactical pause: give orders, Space to resume' : 'Resumed'); }

  /* ---------------- input ---------------- */
  const mouse = { x: -1, y: -1, down: false, drag: null, rdown: null, inCanvas: false, moved: false };
  /* the house under the cursor: test the ground point and the points behind the walls and roof as drawn */
  function houseAtScreen(sx, sy) {
    // houses are drawn whatever the fog (they are part of the map), so they can be picked through it; a fighting
    // position only once it has been seen. Tested from the ground up to the house's own roof line, so ground behind a
    // low cottage is still ground
    for (let z = 0; z <= 8; z += .5) { const [wx, wy] = RENDER.toWorld(sx, sy + z * 24 * RENDER.cam.k); const h = MAP.houseAt(G.map, wx, wy, .4); if (h && z <= houseTop(h) && (!h.pit || FOG.shownAt(G, h.x, h.y))) return h; }
    return null;
  }
  /* how tall a house is drawn (m): from its sprite (the sprite's top sits origin-y px above the footprint's back corner,
     24 px a metre), else the painted house's ridge; a fighting position is a low parapet */
  function houseTop(h) {
    if (h.pit) return 1.2;
    const L = h.art && RENDER.lib && RENDER.lib[h.art], st = L && L.m && L.m.states && L.m.states.normal;
    return st && st.origin ? st.origin[1] / 24 + .3 : 6.4;
  }
  /* an abandoned gun or dropped weapon under the cursor */
  function dropAt(sx, sy) {
    let best = null, bd = (ui.touch ? 40 : 26) ** 2;
    for (const d of G.drops || []) { if (!FOG.shownAt(G, d.x, d.y)) continue; const [x, y] = RENDER.toScreen(d.x, d.y, .5); const q = (x - sx) ** 2 + (y - sy) ** 2; if (q < bd) { bd = q; best = d; } }
    return best;
  }
  /* a mine under the cursor that the player can see (ours, or an enemy one a sweeper found) */
  function mineAtScreen(sx, sy) {
    let best = null, bd = (ui.touch ? 34 : 20) ** 2;
    for (const q of G.mines || []) { if (!q.alive || !(q.owner === 0 || q.seen[0])) continue; const [x, y] = RENDER.toScreen(q.x, q.y); const d = (x - sx) ** 2 + (y - sy) ** 2; if (d < bd) { bd = d; best = q; } }
    return best;
  }
  function entAt(sx, sy) {
    let best = null, bd = ui.touch ? 46 * 46 : 30 * 30;
    for (const e of G.ents) {
      if (e.dead) continue;
      if (!FOG.shown(G, e)) continue;
      if (e.type === 'squad') { for (const m of e.models) { if (!m.alive) continue; const [x, y] = RENDER.toScreen(m.x, m.y, .8); const d = (x - sx) ** 2 + (y - sy) ** 2; if (d < bd * .5) { bd = d * 2; best = e; } } if (e.crew && e.crew.state !== 'packed') { const [x, y] = RENDER.toScreen(e.crew.x, e.crew.y, .5); const d = (x - sx) ** 2 + (y - sy) ** 2; if (d < bd) { bd = d; best = e; } } }
      else if (e.type === 'vehicle') { const [x, y] = RENDER.toScreen(e.x, e.y, 1); const d = (x - sx) ** 2 + (y - sy) ** 2, r = e.def.length * 12 * RENDER.cam.k; if (d < Math.max(bd, r * r)) { bd = d; best = e; } }
      else { const [wx, wy] = RENDER.toWorld(sx, sy); if (Math.abs(wx - e.x) < e.w / 2 + 1 && Math.abs(wy - e.y) < e.d / 2 + 1) { best = e; bd = 0; } }
    }
    // a click on a garrisoned house picks the squad inside (yours, or an enemy you can see)
    if (!best) { const h = houseAtScreen(sx, sy), o = h && h.occ != null ? G.byId.get(h.occ) : null; if (o && !o.dead && FOG.shown(G, o)) best = o; }
    return best;
  }
  function pointAt(sx, sy) { const [wx, wy] = RENDER.toWorld(sx, sy); for (const p of G.map.points) { const [x, y] = RENDER.toScreen(p.x, p.y, 8.5); if ((x - sx) ** 2 + (y - sy) ** 2 < 15 * 15 || U.dist2(wx, wy, p.x, p.y) < 2.5 * 2.5) return p; } return null; }
  /* the floating point icon itself (not the ground): clicking it sends the selection to take the point */
  function pointIconAt(sx, sy) { const r = ui.touch ? 26 : 17; for (const p of G.map.points) { const [x, y] = RENDER.toScreen(p.x, p.y, 8.5); if ((x - sx) ** 2 + (y - sy) ** 2 < r * r) return p; } return null; }
  function overHud(t) { return t !== canvasEl; }
  let pageBound = false;
  function bindInput() {
    el.mmc.addEventListener('contextmenu', e => e.preventDefault());
    bindMinimapMouse();
    if (pageBound) return;
    canvasEl.addEventListener('contextmenu', e => e.preventDefault());
    canvasEl.addEventListener('mousedown', e => {
      mouse.x = e.clientX; mouse.y = e.clientY;
      if (e.button === 0) { mouse.down = true; mouse.drag = { x: e.clientX, y: e.clientY, shift: e.shiftKey }; if (ui.mode && ui.mode.type === 'line') { const [wx, wy] = RENDER.toWorld(e.clientX, e.clientY); ui.mode.start = { x: wx, y: wy }; } }
      if (e.button === 2) mouse.rdown = { x: e.clientX, y: e.clientY, t: performance.now() };
      if (e.button === 1) { mouse.pan = { x: e.clientX, y: e.clientY, cx: RENDER.cam.x, cy: RENDER.cam.y }; e.preventDefault(); }
    });
    window.addEventListener('mousemove', e => {
      mouse.x = e.clientX; mouse.y = e.clientY; mouse.inCanvas = !overHud(e.target); mouse.inWindow = true; mouse.moved = true;
      if (mouse.pan) { const k = RENDER.cam.k, dx = (e.clientX - mouse.pan.x) / (22 * k), dy = (e.clientY - mouse.pan.y) / (11 * k); RENDER.cam.x = mouse.pan.cx - (dx + dy) / 2; RENDER.cam.y = mouse.pan.cy - (dy - dx) / 2; RENDER.clampCam(G); }
    });
    window.addEventListener('mouseup', e => {
      if (e.button === 1) mouse.pan = null;
      if (e.button === 0 && mouse.down) { mouse.down = false; if (!overHud(e.target) || mouse.drag && Math.hypot(e.clientX - mouse.drag.x, e.clientY - mouse.drag.y) > 6) leftUp(e); mouse.drag = null; }
      if (e.button === 2 && mouse.rdown) { if (!overHud(e.target)) rightUp(e); mouse.rdown = null; }
    });
    canvasEl.addEventListener('wheel', e => { e.preventDefault(); const before = RENDER.toWorld(e.clientX, e.clientY); RENDER.cam.k *= e.deltaY < 0 ? 1.1 : 1 / 1.1; RENDER.clampCam(G); const after = RENDER.toWorld(e.clientX, e.clientY); RENDER.cam.x += before[0] - after[0]; RENDER.cam.y += before[1] - after[1]; }, { passive: false });
    window.addEventListener('mouseup', () => { mouse.mmDrag = false; });
    window.addEventListener('keydown', keyDown);
    document.addEventListener('mouseleave', () => { mouse.inCanvas = false; mouse.inWindow = false; });
    window.addEventListener('keyup', e => { keys.delete(e.key); });
    // alt-tab with an arrow key held used to leave the camera scrolling forever: drop held keys and drags on blur
    window.addEventListener('blur', () => { keys.clear(); mouse.pan = null; mouse.inWindow = false; });
  }
  function bindMinimapMouse() {
    el.mmc.addEventListener('mousedown', e => {
      const [wx, wy] = mmEventWorld(e);
      if (e.button === 0) { RENDER.cam.x = wx; RENDER.cam.y = wy; mouse.mmDrag = true; }
      if (e.button === 2) { const ids = selEnts().filter(s => s.owner === 0).map(s => s.id); if (ids.length) issue(G, ids, { type: 'move', x: wx, y: wy }, e.shiftKey); }
    });
    el.mmc.addEventListener('mousemove', e => { if (mouse.mmDrag && e.buttons & 1) { const [wx, wy] = mmEventWorld(e); RENDER.cam.x = wx; RENDER.cam.y = wy; } });
  }
  const keys = new Set();
  function keyDown(e) {
    if (MAIN.inMenu()) { if (e.key === 'Escape') MAIN.menu(false); return; }
    const k = e.key;
    keys.add(k);
    if ((k === 'm' || k === 'M' || k === 'Tab') && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); if (!e.repeat) toggleTac(); return; }
    if (k === 'Escape' && ui.tac && !ui.mode) { toggleTac(false); return; }
    if (k === 'Escape') { if (ui.mode) ui.mode = null; else if (ui.page !== 'main') ui.page = 'main'; else ui.selected.clear(); ui.ghost = null; return; }
    if (k === ' ') { togglePause(); e.preventDefault(); return; }
    if (k === 'F10') { MAIN.menu(true); e.preventDefault(); return; }
    if ((k === 'n' || k === 'N') && !e.ctrlKey && !e.metaKey) { if (!e.repeat) flash(MAIN.toggleSound() ? 'Sound on' : 'Sound off (N turns it back on)'); return; }
    if (k === 'Home') { centreOn(SIM.hqOf(G, 0)); return; }
    if ((k === 'h' || k === 'H') && !e.ctrlKey && !e.metaKey) { toggleHeight(); return; }
    // number row by physical key, so Shift+1 is still 1 (on most layouts Shift+1 types '!')
    const digit = /^Digit[0-9]$/.test(e.code || '') ? e.code[5] : /^[0-9]$/.test(k) ? k : null;
    if (digit) {
      const P = G.players[0], g = digit;
      if (e.repeat) return;
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); for (const q in P.groups) P.groups[q] = P.groups[q].filter(id => !ui.selected.has(id)); P.groups[g] = [...ui.selected].filter(id => { const x = G.byId.get(id); return x && x.owner === 0; }); flash('Group ' + g + ' set'); }
      else {
        const ids = (P.groups[g] || []).filter(id => G.byId.get(id));
        if (ids.length) {
          if (e.shiftKey) ids.forEach(id => ui.selected.add(id));   // Shift+number: add the group to the selection
          else { if (performance.now() - (keyDown.last || 0) < 350 && keyDown.lastK === g) centreOnGroup(ids); ui.selected = new Set(ids); }
          ui.page = 'main';
        }
        keyDown.last = performance.now(); keyDown.lastK = g;
      }
      return;
    }
    if ((k === 'a' || k === 'A') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ui.selected = new Set(G.ents.filter(x => x.owner === 0 && !x.dead && x.type !== 'building').map(x => x.id)); ui.page = 'main'; return; }
    if ((k === 't' || k === 'T') && !e.ctrlKey && !e.metaKey) { const p = primary(); if (p && p.type === 'building' && p.def.retreat) { slotColAct('reinforce'); return; } if (holdUnits().length) { if (!e.repeat) slotColAct('hold'); return; } }
    const idx = KEYS.indexOf(k.toUpperCase());
    // a held key used to repeat the order (five tanks queued from one press of a production key)
    if (idx >= 0 && !e.ctrlKey && !e.metaKey) { e.preventDefault(); if (!e.repeat) pressSlot(idx); return; }
    if (k === '+' || k === '=') { RENDER.cam.k *= 1.1; RENDER.clampCam(G); } if (k === '-') { RENDER.cam.k /= 1.1; RENDER.clampCam(G); }
    if (k === 'F12' && e.shiftKey) ui.noFog = !ui.noFog;
  }
  function leftUp(e) {
    const m = ui.mode, [wx, wy] = RENDER.toWorld(e.clientX, e.clientY);
    if (m) {
      const ids = m.ids || selEnts().filter(s => s.owner === 0).map(s => s.id);
      if (m.type === 'attackMove' || m.type === 'reverse') { issue(G, ids, { type: m.type, x: wx, y: wy }, e.shiftKey); marker(wx, wy, m.type === 'attackMove' ? '#ff6a5a' : '#ffd36a'); pinnedNote(ids); if (!e.shiftKey) ui.mode = null; return; }
      if (m.type === 'ability' && D.ABILITIES[m.id].target === 'vehicle') {
        const v = entAt(e.clientX, e.clientY), ok = v && v.type === 'vehicle' && v.owner === 1;
        if (!ok) { flash('Click an enemy vehicle'); return; }
        // the selected squad that can use it nearest the vehicle, with it ready
        const ent = ids.map(id => G.byId.get(id)).filter(s => s && (s.cooldowns[m.id] || 0) <= G.t).sort((a, b) => U.dist2(a.x, a.y, v.x, v.y) - U.dist2(b.x, b.y, v.x, v.y))[0];
        if (ent) issue(G, [ent.id], { type: 'ability', id: m.id, x: v.x, y: v.y, target: v.id }, e.shiftKey); ui.mode = null; return;
      }
      if (m.type === 'ability') { const ent = G.byId.get(ids[0]), hb = m.id === 'breach' ? houseAtScreen(e.clientX, e.clientY) : null; if (ent) issue(G, [ent.id], { type: 'ability', id: m.id, x: hb ? hb.x : wx, y: hb ? hb.y : wy }, e.shiftKey); ui.mode = null; return; }
      if (m.type === 'mine') { if (!m.ids.some(id => G.byId.get(id))) { ui.mode = null; return; } const why = SIM.canMine(G, 0, m.what, wx, wy); if (why) { flash(why); return; } issue(G, m.ids.slice(0, 1), { type: 'build', what: m.what, x: wx, y: wy }, e.shiftKey); if (!e.shiftKey) ui.mode = null; return; }
      if (m.type === 'rally') { issue(G, [m.id], { type: 'rally', x: wx, y: wy }); ui.mode = null; return; }
      if (m.type === 'place') {
        const err = SIM.canPlace(G, 0, m.what, wx, wy) || SIM.buildReqMissing(G, 0, m.what) || (!SIM.canAfford(G.players[0], DATA.BUILDINGS[m.what].cost) ? 'Not enough resources' : null);
        if (err) { flash(err); return; }
        const hq = G.byId.get(m.hq) || SIM.hqOf(G, 0); if (!hq || hq.dead) { flash('No headquarters'); ui.mode = null; return; }
        issue(G, [hq.id], { type: 'construct', what: m.what, x: wx, y: wy }); ui.mode = null; ui.page = 'main'; flash(DATA.BUILDINGS[m.what].name + ' ordered: it builds itself'); return;
      }
      if (m.type === 'pit') { if (!m.ids.some(id => G.byId.get(id))) { ui.mode = null; return; } const why = SIM.canPit(G, 0, m.what, wx, wy); if (why) { flash(why); return; } issue(G, m.ids.slice(0, 1), { type: 'build', what: m.what, x: wx, y: wy }, e.shiftKey); if (!e.shiftKey) { ui.mode = null; ui.page = 'main'; } return; }
      if (m.type === 'line') { const s = m.start || { x: wx, y: wy }; if (!m.ids.some(id => G.byId.get(id))) { ui.mode = null; return; } const far = Math.hypot(wx - s.x, wy - s.y) > 1.5; issue(G, m.ids.slice(0, 1), { type: 'build', what: m.what, x: s.x, y: s.y, x2: far ? wx : null, y2: far ? wy : null }, e.shiftKey); if (!e.shiftKey) { ui.mode = null; ui.page = 'main'; } else m.start = null; return; }
      if (m.type === 'face') { const ents = m.ids.map(id => G.byId.get(id)).filter(Boolean); for (const s of ents) issue(G, [s.id], { type: 'setup', heading: Math.atan2(wy - s.y, wx - s.x) }); ui.mode = null; return; }
      if (m.type === 'repair') { const t = entAt(e.clientX, e.clientY), hw = !t || t.type === 'squad' ? houseAtScreen(e.clientX, e.clientY) : null; if (t && t.owner === 0 && t.type !== 'squad') issue(G, m.ids, { type: 'repair', target: t.id }, e.shiftKey); else if (hw && hw.pit && hw.owner === 0) issue(G, m.ids, { type: 'repair', house: hw.id }, e.shiftKey); ui.mode = null; return; }
      if (m.type === 'convert') { const hb = houseAtScreen(e.clientX, e.clientY); if (!hb || !hb.bunker || hb.owner !== 0) { flash('Click one of your Concrete Bunkers'); return; } issue(G, m.ids.slice(0, 1), { type: 'convert', house: hb.id, role: m.role }, e.shiftKey); ui.mode = null; ui.page = 'main'; return; }
    }
    // box or click select
    const d = mouse.drag;
    if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) {
      const x0 = Math.min(d.x, e.clientX), x1 = Math.max(d.x, e.clientX), y0 = Math.min(d.y, e.clientY), y1 = Math.max(d.y, e.clientY);
      const inBox = (x, y) => { const [sx, sy] = RENDER.toScreen(x, y); return sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1; };
      const got = G.ents.filter(en => !en.dead && en.owner === 0 && en.type !== 'building' && (en.type === 'squad' ? en.models.some(md => md.alive && inBox(md.x, md.y)) || (en.crew && en.crew.state !== 'packed' && inBox(en.crew.x, en.crew.y)) : inBox(en.x, en.y)));
      if (!d.shift) ui.selected.clear(); got.forEach(g => ui.selected.add(g.id)); ui.page = 'main'; return;
    }
    const t = entAt(e.clientX, e.clientY), now = performance.now();
    if (t) {
      if (now - ui.lastClick < 320 && ui.lastId === t.id && t.owner === 0) {
        // double click: every unit of that kind on screen
        const same = G.ents.filter(o => !o.dead && o.owner === 0 && o.defId === t.defId && (() => { const [sx, sy] = RENDER.toScreen(o.x, o.y); return sx > 0 && sx < RENDER.W && sy > 0 && sy < RENDER.H; })());
        ui.selected = new Set(same.map(o => o.id));
      } else if (e.shiftKey && t.owner === 0) { if (ui.selected.has(t.id)) ui.selected.delete(t.id); else ui.selected.add(t.id); }
      else ui.selected = new Set([t.id]);
      ui.lastClick = now; ui.lastId = t.id; ui.page = 'main';
    } else if (!e.shiftKey) ui.selected.clear();
  }
  function rightUp(e) {
    if (ui.mode) { ui.mode = null; ui.ghost = null; return; }
    const sel = selEnts().filter(s => s.owner === 0); if (!sel.length) return;
    const [wx, wy] = RENDER.toWorld(e.clientX, e.clientY), r = mouse.rdown, dragged = r && Math.hypot(e.clientX - r.x, e.clientY - r.y) > 12;
    if (sel[0].type === 'building') { issue(G, sel.map(s => s.id), { type: 'rally', x: wx, y: wy }); return; }
    const units = sel.filter(s => s.type !== 'building').map(s => s.id), Q = !!e.shiftKey;
    // a point's icon: go and take it (squads spread inside the circle)
    const pi = !dragged ? pointIconAt(e.clientX, e.clientY) : null;
    if (pi) { issue(G, units, { type: 'move', x: pi.x, y: pi.y, point: pi.id }, Q); marker(pi.x, pi.y, '#ffe27a'); pinnedNote(units); if (!ui.touch) flash(pi.owner === 0 ? 'Holding the point' : 'Capturing the point'); return; }
    const t = !dragged && entAt(e.clientX, e.clientY);
    // an abandoned vehicle: the nearest infantry squad climbs in; anything else fires on it
    if (t && t.owner < 0 && t.type === 'vehicle') {
      const inf = sel.filter(s => SIM.canPickUp(s) && s.models.filter(m => m.alive).length >= 2).sort((a, b) => U.dist2(a.x, a.y, t.x, t.y) - U.dist2(b.x, b.y, t.x, t.y));
      if (inf.length) { issue(G, [inf[0].id], { type: 'recrew', target: t.id }, Q); marker(t.x, t.y, '#ffe27a'); return; }
      issue(G, units, { type: 'attack', target: t.id }, Q); marker(wx, wy, '#ff6a5a'); return;
    }
    if (t && t.owner === 1) { issue(G, units, { type: 'attack', target: t.id }, Q); marker(wx, wy, '#ff6a5a'); return; }
    // our own half-track: the nearest infantry squads climb in, as many as it has room for (builders repair it instead
    // when only builders are selected and it is damaged)
    if (t && t.owner === 0 && t.type === 'vehicle' && t.def.transport && !(t.hp < t.maxHp && sel.every(s => s.def && s.def.builder))) {
      const inf = sel.filter(s => SIM.canBoard(s, t)).sort((a, b) => U.dist2(a.x, a.y, t.x, t.y) - U.dist2(b.x, b.y, t.x, t.y)).slice(0, t.def.transport - (t.cargo || []).length);
      if (inf.length) { issue(G, inf.map(s => s.id), { type: 'board', target: t.id }, Q); marker(t.x, t.y, '#7fe0ff'); if (!ui.touch) flash(inf.length > 1 ? 'Boarding' : inf[0].def.name + ' boarding'); return; }
      const why = sel.find(s => s.type === 'squad') ? SIM.boardBlock(sel.find(s => s.type === 'squad'), t) : null;
      if (why) { flash(why); return; }
    }
    if (t && t.owner === 0 && t.type !== 'squad' && t.hp < t.maxHp && !(t.type === 'building' && t.built < 1)) {
      const builders = sel.filter(s => s.def && s.def.builder).map(s => s.id);
      if (builders.length) { issue(G, builders, { type: 'repair', target: t.id }, Q); return; }
    }
    // a mine our sweepers found: the nearest selected squad with a minesweeper defuses it
    const mn = !dragged && !t ? mineAtScreen(e.clientX, e.clientY) : null;
    if (mn && mn.owner === 1) {
      const sw = sel.filter(s => SIM.hasSweeper(s) && !s.retreating).sort((a, b) => U.dist2(a.x, a.y, mn.x, mn.y) - U.dist2(b.x, b.y, mn.x, mn.y));
      if (sw.length) { issue(G, [sw[0].id], { type: 'defuse', mine: mn.id }, Q); marker(mn.x, mn.y, '#7fe0ff'); return; }
      flash('Mine: a squad with the Hazard Removal Package can defuse it');
    }
    // right-click an abandoned gun or a dropped weapon: the nearest squad that can use it goes for it
    const dd = !dragged && !t ? dropAt(e.clientX, e.clientY) : null;
    if (dd) {
      const can = sel.filter(s => SIM.canPickUp(s)).sort((a, b) => U.dist2(a.x, a.y, dd.x, dd.y) - U.dist2(b.x, b.y, dd.x, dd.y));
      if (can.length) { issue(G, [can[0].id], { type: 'pickup', drop: dd.id }, Q); marker(dd.x, dd.y, '#ffe27a'); return; }
    }
    // right-click a house: the nearest selected infantry squad goes in (one squad per house); the rest move up beside it
    const hh = !dragged && !t ? houseAtScreen(e.clientX, e.clientY) : null;
    // an enemy cache, bunker or gun pit: fire on it (an empty bunker is no one's and can be taken instead)
    if (hh && hh.pit && hh.built >= 1 && hh.owner === 1 && (hh.cache || hh.gun || hh.role)) { issue(G, units, { type: 'attack', house: hh.id }, Q); marker(hh.x, hh.y, '#ff6a5a'); return; }
    // one of our own field works that took damage: builders patch it up
    if (hh && hh.pit && hh.built >= 1 && hh.owner === 0 && hh.hp < hh.maxHp && (hh.noGarrison || hh.role || hh.occ != null)) {
      const builders = sel.filter(s => s.def && s.def.builder).map(s => s.id);
      if (builders.length) { issue(G, builders, { type: 'repair', house: hh.id }, Q); marker(hh.x, hh.y, '#7fe0ff'); return; }
    }
    if (hh && (hh.noGarrison || hh.role)) { flash(hh.cache ? 'A resource cache holds no troops' : 'Nobody can garrison that'); return; }
    // an unfinished position of ours: selected builders go and finish it
    if (hh && hh.pit && hh.built < 1 && hh.owner === 0) {
      const builders = sel.filter(s => s.def && s.def.builder && !s.retreating).sort((a, b) => U.dist2(a.x, a.y, hh.x, hh.y) - U.dist2(b.x, b.y, hh.x, hh.y));
      if (builders.length) { issue(G, [builders[0].id], { type: 'build', what: hh.defId, x: hh.x, y: hh.y }, Q); marker(hh.x, hh.y, '#ffe27a'); }
      else flash('Not finished yet: send engineers to finish it');
      return;
    }
    if (hh && (hh.occ == null || (G.byId.get(hh.occ) || {}).owner === 0)) {
      const inf = sel.filter(s => s.type === 'squad' && !s.retreating).sort((a, b) => U.dist2(a.x, a.y, hh.x, hh.y) - U.dist2(b.x, b.y, hh.x, hh.y));
      if (inf.length) {
        if (hh.occ == null || hh.occ === inf[0].id) issue(G, [inf[0].id], { type: 'garrison', house: hh.id }, Q); else flash('That building is already occupied');
        const rest = units.filter(id => id !== inf[0].id); if (rest.length) issue(G, rest, { type: 'move', x: hh.x + (hh.x < G.map.w / 2 ? 6 : -6), y: hh.y }, Q);
        marker(hh.x, hh.y, '#7fe0ff'); return;
      }
    }
    if (dragged) {
      // right-drag: move there and face the drag direction (team weapons set up that way)
      const [sx, sy] = RENDER.toWorld(r.x, r.y), face = Math.atan2(wy - sy, wx - sx);
      issue(G, units, { type: 'move', x: sx, y: sy, face }, Q); marker(sx, sy, '#7fe0ff'); pinnedNote(units); return;
    }
    issue(G, units, { type: 'move', x: wx, y: wy }, Q); marker(wx, wy, Q ? '#b8f0ff' : '#7fe0ff'); pinnedNote(units);
  }
  function marker(x, y, col) { G.fx.push({ kind: 'order', x, y, t: G.t, life: .8, col }); }
  /* pinned squads only take a retreat order: say so instead of silently ignoring the click */
  function pinnedNote(ids) {
    const sq = ids.map(id => G.byId.get(id)).filter(x => x && x.type === 'squad');
    if (sq.length && sq.some(x => SIM.isPinned(x))) flash(sq.every(x => SIM.isPinned(x)) ? 'Pinned down: only a retreat order works' : 'Some squads are pinned down and stay put');
  }

  /* ---------------- touch: tap to select or order, drag to pan, pinch to zoom, long-press to attack-move ---------------- */
  const touch = { pts: new Map(), start: null, moved: false, pinch: null, lastTap: 0 };
  function fake(x, y, shift) { return { clientX: x, clientY: y, shiftKey: !!shift, target: canvasEl }; }
  function tapAt(x, y) {
    const m = ui.mode;
    if (m) {
      if (m.type === 'line' && !m.start) { const [wx, wy] = RENDER.toWorld(x, y); m.start = { x: wx, y: wy }; flash('Tap where the line ends'); return; }
      mouse.drag = null; leftUp(fake(x, y, ui.queue)); return;
    }
    const t = entAt(x, y), mine = selEnts().filter(s => s.owner === 0);
    // a point's icon with units selected: take it
    if (mine.length && mine[0].type !== 'building' && pointIconAt(x, y)) { rightUp(fake(x, y, ui.queue)); return; }
    if (t && t.owner === 0 && t.type === 'vehicle' && t.def.transport && mine.some(s => SIM.canBoard(s, t)) && !ui.multi) { rightUp(fake(x, y, ui.queue)); return; }
    if (t && t.owner === 0 && !(mine.length && mine.some(s => s.def && s.def.builder) && t.type !== 'squad' && t.hp < t.maxHp && !(t.built < 1) && !ui.multi)) { mouse.drag = null; leftUp(fake(x, y, ui.multi)); return; }
    if (mine.length && mine[0].type !== 'building' || mine.length && mine[0].type === 'building' && !t) { rightUp(fake(x, y, ui.queue)); return; }
    mouse.drag = null; leftUp(fake(x, y));
  }
  function longPressAt(x, y) {
    const ids = selEnts().filter(s => s.owner === 0 && s.type !== 'building').map(s => s.id); if (!ids.length) return;
    const [wx, wy] = RENDER.toWorld(x, y); issue(G, ids, { type: 'attackMove', x: wx, y: wy }, !!ui.queue); marker(wx, wy, '#ff6a5a'); flash(ui.queue ? 'Attack move (queued)' : 'Attack move'); pinnedNote(ids);
  }
  function bindTouch() {
    bindTouchHud();
    if (pageBound) return;
    pageBound = true;
    canvasEl.style.touchAction = 'none';
    canvasEl.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch') return;
      e.preventDefault(); ui.touch = true;
      touch.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ui.mode) { mouse.x = e.clientX; mouse.y = e.clientY; mouse.inCanvas = true; }
      if (touch.pts.size === 1) {
        touch.start = { x: e.clientX, y: e.clientY, t: performance.now(), cx: RENDER.cam.x, cy: RENDER.cam.y }; touch.moved = false;
        clearTimeout(touch.lp); touch.lp = setTimeout(() => { if (!touch.moved && touch.pts.size === 1) { touch.longed = true; longPressAt(touch.start.x, touch.start.y); } }, 550); touch.longed = false;
        if (ui.boxMode) { mouse.down = true; mouse.drag = { x: e.clientX, y: e.clientY, shift: ui.multi }; mouse.x = e.clientX; mouse.y = e.clientY; }
      } else if (touch.pts.size === 2) {
        clearTimeout(touch.lp); mouse.down = false; mouse.drag = null;
        const [a, b] = [...touch.pts.values()];
        touch.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: RENDER.cam.k, mid: RENDER.toWorld((a.x + b.x) / 2, (a.y + b.y) / 2) };
        touch.moved = true;
      }
    });
    canvasEl.addEventListener('pointermove', e => {
      if (e.pointerType !== 'touch' || !touch.pts.has(e.pointerId)) return;
      touch.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touch.pts.size >= 2 && touch.pinch) {
        const [a, b] = [...touch.pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        RENDER.cam.k = touch.pinch.k * d / Math.max(10, touch.pinch.d); RENDER.clampCam(G);
        const now = RENDER.toWorld((a.x + b.x) / 2, (a.y + b.y) / 2);
        RENDER.cam.x += touch.pinch.mid[0] - now[0]; RENDER.cam.y += touch.pinch.mid[1] - now[1];
        return;
      }
      const s = touch.start; if (!s) return;
      if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) { touch.moved = true; clearTimeout(touch.lp); }
      if (!touch.moved) return;
      if (ui.boxMode) { mouse.x = e.clientX; mouse.y = e.clientY; return; }
      if (ui.mode && (ui.mode.type === 'place' || ui.mode.type === 'pit' || ui.mode.type === 'mine' || ui.mode.type === 'line' && ui.mode.start)) { mouse.x = e.clientX; mouse.y = e.clientY; mouse.inCanvas = true; return; }   // drag the outline, not the camera
      const k = RENDER.cam.k, dx = (e.clientX - s.x) / (22 * k), dy = (e.clientY - s.y) / (11 * k);
      RENDER.cam.x = s.cx - (dx + dy) / 2; RENDER.cam.y = s.cy - (dy - dx) / 2; RENDER.clampCam(G);
    });
    const end = e => {
      if (e.pointerType !== 'touch' || !touch.pts.has(e.pointerId)) return;
      touch.pts.delete(e.pointerId); clearTimeout(touch.lp);
      if (touch.pts.size) { const [p] = [...touch.pts.values()]; touch.start = { x: p.x, y: p.y, t: 0, cx: RENDER.cam.x, cy: RENDER.cam.y }; touch.pinch = null; return; }
      touch.pinch = null;
      if (ui.boxMode && mouse.drag) { if (touch.moved) leftUp(fake(e.clientX, e.clientY, ui.multi)); mouse.down = false; mouse.drag = null; if (touch.moved) { ui.boxMode = false; syncToolbar(); return; } }
      if (e.type === 'pointerup' && ui.mode && (ui.mode.type === 'place' || ui.mode.type === 'pit' || ui.mode.type === 'mine') && touch.moved) { tapAt(mouse.x, mouse.y); touch.start = null; return; }   // drag-to-place: lift to build
      if (e.type === 'pointerup' && ui.mode && ui.mode.type === 'line' && ui.mode.start && touch.moved) { tapAt(mouse.x, mouse.y); touch.start = null; return; }
      if (e.type === 'pointerup' && !touch.moved && !touch.longed && touch.start) tapAt(touch.start.x, touch.start.y);
      touch.start = null;
    };
    canvasEl.addEventListener('pointerup', end); canvasEl.addEventListener('pointercancel', end);
  }
  function bindTouchHud() {
    // minimap: tap moves the camera, tap with units selected after a tap on the camera does not order (use the field)
    el.mmc.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') return; e.preventDefault(); ui.touch = true; const [wx, wy] = mmEventWorld(e); RENDER.cam.x = wx; RENDER.cam.y = wy; el.mmc._drag = true; });
    el.mmc.addEventListener('pointermove', e => { if (e.pointerType !== 'touch' || !el.mmc._drag) return; const [wx, wy] = mmEventWorld(e); RENDER.cam.x = wx; RENDER.cam.y = wy; });
    el.mmc.addEventListener('pointerup', () => { el.mmc._drag = false; });
    el.mmc.style.touchAction = 'none';
    // touch toolbar
    el.tbar = h('div', 'tbar', [['box', 'select', 'Box', 'Box select: drag on the field'], ['multi', 'add', 'Add', 'Add to selection'], ['queue', 'queue', 'Queue', 'Queue orders: each order waits for the one before it'], ['clear', 'clear', 'Clear', 'Deselect'], ['hq', 'house', 'HQ', 'Jump to HQ'], ['full', 'full', 'Full', 'Full screen']]
      .map(([t, i, w, about]) => `<button data-t="${t}" title="${about}">${ICON.img(i)}<small>${w}</small></button>`).join(''));
    $('#hud').appendChild(el.tbar);
    el.tbar.addEventListener('click', ev => {
      const b = ev.target.closest('[data-t]'); if (!b) return;
      const t = b.dataset.t;
      if (t === 'box') ui.boxMode = !ui.boxMode;
      else if (t === 'multi') ui.multi = !ui.multi;
      else if (t === 'queue') { ui.queue = !ui.queue; flash(ui.queue ? 'Queue on: orders wait their turn' : 'Queue off'); }
      else if (t === 'clear') { ui.selected.clear(); ui.mode = null; ui.page = 'main'; }
      else if (t === 'hq') centreOn(SIM.hqOf(G, 0));
      else if (t === 'full') { try { const d = document.documentElement; if (document.fullscreenElement) document.exitFullscreen(); else (d.requestFullscreen || d.webkitRequestFullscreen).call(d).catch(() => flash('Full screen is not allowed here')); } catch (x) { flash('Full screen is not allowed here'); } }
      syncToolbar();
    });
    syncToolbar();
  }
  function syncToolbar() { if (!el.tbar) return; el.tbar.querySelector('[data-t=box]').classList.toggle('on', !!ui.boxMode); el.tbar.querySelector('[data-t=multi]').classList.toggle('on', !!ui.multi); el.tbar.querySelector('[data-t=queue]').classList.toggle('on', !!ui.queue); }

  /* per-frame input work: edge pan, arrow keys, hover, ghosts, cover preview */
  let lastSig = '';
  function tick(dt) {
    const sig = [...ui.selected].join(',') + '|' + (ui.mode ? ui.mode.type : '') + '|' + ui.page;
    if (sig !== lastSig) { lastSig = sig; update(); }
    const c = RENDER.cam, sp = 60 / c.k * dt;
    let dx = 0, dy = 0;
    if (keys.has('ArrowLeft')) dx -= 1; if (keys.has('ArrowRight')) dx += 1; if (keys.has('ArrowUp')) dy -= 1; if (keys.has('ArrowDown')) dy += 1;
    const edge = 6;
    if (!ui.touch && !ui.tac && mouse.moved && mouse.inWindow && !MAIN.inMenu() && document.hasFocus()) { if (mouse.x < edge) dx -= 1; if (mouse.x > RENDER.W - edge) dx += 1; if (mouse.y < edge) dy -= 1; if (mouse.y > RENDER.H - edge) dy += 1; }
    if (dx || dy) { c.x += (dx + dy) * sp * .5; c.y += (dy - dx) * sp * .5; }
    RENDER.clampCam(G);
    const t = mouse.inCanvas ? entAt(mouse.x, mouse.y) : null; ui.hover = t ? t.id : null;
    const p = mouse.inCanvas ? pointAt(mouse.x, mouse.y) : null; ui.hoverPoint = p ? p.id : null;
    const [wx, wy] = RENDER.toWorld(mouse.x, mouse.y), m = ui.mode;
    ui.ghost = null;
    if (m) {
      if (m.type === 'place') ui.ghost = { kind: 'building', id: m.what, x: wx, y: wy, err: SIM.canPlace(G, 0, m.what, wx, wy) };
      else if (m.type === 'pit') { const foe = SIM.hqOf(G, 1), cp = D.DEFENCES[m.what].cache ? SIM.cachePoint(G, wx, wy) : null, gx = cp ? cp.x : wx, gy = cp ? cp.y : wy; ui.ghost = { kind: 'pit', x: gx, y: gy, r: D.DEFENCES[m.what].size / 2, art: D.DEFENCES[m.what].art, face: foe ? Math.atan2(foe.y - gy, foe.x - gx) : 0, err: SIM.canPit(G, 0, m.what, wx, wy) }; }
      else if (m.type === 'line') ui.ghost = m.start ? { kind: 'line', x: m.start.x, y: m.start.y, x2: wx, y2: wy, secs: Math.hypot(wx - m.start.x, wy - m.start.y) > 1.5 ? SIM.lineSections(G, m.what, m.start.x, m.start.y, wx, wy) : null } : { kind: 'target', x: wx, y: wy, r: 1.5 };
      else if (m.type === 'ability' && m.id === 'breach') { const hb = mouse.inCanvas ? houseAtScreen(mouse.x, mouse.y) : null, o = hb && hb.occ != null ? G.byId.get(hb.occ) : null; ui.ghost = hb ? { kind: 'house', h: hb, ok: !!(o && o.owner === 1), label: o && o.owner === 1 ? 'Breach' : 'No enemy inside' } : { kind: 'target', x: wx, y: wy, r: 1.5, err: 'Pick a building the enemy holds' }; }
      else if (m.type === 'mine') ui.ghost = { kind: 'target', x: wx, y: wy, r: D.MINES[m.what].kind === 'at' ? 1.2 : .9, err: SIM.canMine(G, 0, m.what, wx, wy) };
      else if (m.type === 'ability' && D.ABILITIES[m.id].target === 'vehicle') { const v = t && t.type === 'vehicle' && t.owner === 1 ? t : null; ui.ghost = v ? { kind: 'target', x: v.x, y: v.y, r: v.def.length / 2 + 1 } : { kind: 'target', x: wx, y: wy, r: 1.5, err: 'Pick an enemy vehicle' }; }
      else if (m.type === 'ability') { const A = D.ABILITIES[m.id], e = G.byId.get(m.ids[0]); const d = e ? Math.hypot(wx - e.x, wy - e.y) : 0; ui.ghost = { kind: 'target', x: wx, y: wy, r: A.smoke ? A.smoke.radius : m.id === 'barrage' ? 6 : 4, err: A.minRange && d < A.minRange ? 'Too close' : null }; }
      else if (m.type === 'face') { const e = G.byId.get(m.ids[0]); if (e) ui.ghost = { kind: 'face', x: e.x, y: e.y, a: Math.atan2(wy - e.y, wx - e.x) }; }
    }
    if (mouse.rdown && Math.hypot(mouse.x - mouse.rdown.x, mouse.y - mouse.rdown.y) > 12) { const [sx, sy] = RENDER.toWorld(mouse.rdown.x, mouse.rdown.y); ui.ghost = { kind: 'face', x: sx, y: sy, a: Math.atan2(wy - sy, wx - sx) }; }
    const pico = mouse.inCanvas && !m && !ui.touch ? pointIconAt(mouse.x, mouse.y) : null;
    const hd = mouse.inCanvas && !m && !t && !pico ? dropAt(mouse.x, mouse.y) : null; ui.hoverDrop = hd ? hd.id : null;
    const hm = mouse.inCanvas && !m && !t && !pico && !hd ? mineAtScreen(mouse.x, mouse.y) : null;
    if (hd && selEnts().some(s => s.owner === 0 && SIM.canPickUp(s))) ui.ghost = { kind: 'label', x: hd.x, y: hd.y, z: 3, label: hd.kind === 'team' ? (hd.side !== G.players[0].side ? 'Capture ' : 'Recrew ') + D.SQUADS[hd.defId].name.replace(' Team', '') : 'Pick up ' + D.W[hd.weapon].name };
    else if (hm && hm.owner === 1 && selEnts().some(s => s.owner === 0 && SIM.hasSweeper(s))) ui.ghost = { kind: 'label', x: hm.x, y: hm.y, z: 2, label: 'Defuse ' + D.MINES[hm.defId].name };
    else if (pico && selEnts().some(s => s.owner === 0 && s.type !== 'building')) ui.ghost = { kind: 'label', x: pico.x, y: pico.y, z: 12, label: pico.owner === 0 ? 'Hold point' : 'Capture point' };
    else if (!m && !t && mouse.inCanvas && selEnts().some(s => s.owner === 0 && s.type === 'squad')) {
      const hb = houseAtScreen(mouse.x, mouse.y);
      if (hb) { const o = hb.occ != null ? G.byId.get(hb.occ) : null; ui.ghost = { kind: 'house', h: hb, ok: !o || o.owner === 0, label: !o ? 'Garrison' : o.owner === 0 ? 'Occupied' : 'Enemy inside' }; }
    }
    // cover preview dots where the selection would stand (white none, yellow light, green heavy, red negative)
    ui.coverPreview = null;
    const sel = selEnts().filter(s => s.owner === 0 && s.type === 'squad');
    if (sel.length === 1 && mouse.inCanvas && !m && !t && !(ui.ghost && (ui.ghost.kind === 'house' || ui.ghost.kind === 'label'))) {
      const s = sel[0];
      let face = SIM.threatDir(G, s, wx, wy); if (face == null) face = Math.atan2(wy - s.y, wx - s.x);
      const out = SIM.standPlan(G, s, wx, wy, face).map(p2 => ({ x: p2.x, y: p2.y, cover: p2.cover === 'garrison' ? 'heavy' : p2.cover }));
      ui.coverPreview = out;
    }
    // cursor
    canvasEl.style.cursor = m ? 'crosshair' : t && t.owner === 1 ? 'crosshair' : pico && ui.selected.size ? 'pointer' : 'default';
  }

  /* selection rectangle: a DOM box over the canvas */
  function drawSelectBox() {
    const box = el.selbox || (el.selbox = document.body.appendChild(h('div', 'selbox')));
    const d = mouse.drag;
    if (!d || !mouse.down || ui.mode || Math.hypot(mouse.x - d.x, mouse.y - d.y) < 6) { box.style.display = 'none'; return; }
    Object.assign(box.style, { display: 'block', left: Math.min(d.x, mouse.x) + 'px', top: Math.min(d.y, mouse.y) + 'px', width: Math.abs(mouse.x - d.x) + 'px', height: Math.abs(mouse.y - d.y) + 'px' });
  }

  /* the key to the symbols, for How to play: drawn from the same code as the game's, so it can't go out of date */
  function legend() {
    const row = (pic, text) => `<div class="lg">${pic}<span>${text}</span></div>`;
    const pl = (n, side) => `<i class="lgp s${side}">${ICON.img(n)}</i>`, bd = (n, c) => `<i class="lgb" style="background:${c}">${ICON.img(n, '#14181a')}</i>`, S = RENDER.STATE;
    const part = (title, rows) => `<h4>${title}</h4><div class="lgs">${rows.join('')}</div>`;
    return part('Units: blue with square ends is yours, red with pointed ends is the enemy', [['wrench', 'Engineers'], ['rifle', 'Riflemen'], ['elite', 'Elite infantry'], ['mg', 'Machine gun'], ['mortar', 'Mortar'], ['rocket', 'Anti-tank squad'], ['sniper', 'Sniper'], ['atgun', 'Anti-tank gun'], ['halftrack', 'Half-track'], ['armoredcar', 'Armoured car'], ['lighttank', 'Light tank'], ['tank', 'Medium tank'], ['heavytank', 'Heavy tank'], ['td', 'Tank destroyer']].map(([n, t], i) => row(pl(n, i % 2), t)))
      + part('Under the unit: one block a man; green, amber, then red', [row('<i class="lgh"><b></b><b></b><b></b><b class="x"></b><b class="x"></b></i>', '3 of 5 men left')])
      + part('What is happening to it', [row(bd('suppressed', S.suppressed.fill), 'Suppressed: slow, less accurate'), row(bd('pinned', S.pinned.fill), 'Pinned: can only retreat'), row(bd('retreat', S.retreat.fill), 'Retreating to base'), row(bd('engine', '#ffb03a'), 'Engine damaged (red: can\'t move)'), row(bd('gunout', '#ff5f4d'), 'Main gun destroyed'), row(bd('setup', '#ffd34d'), 'Weapon setting up'), row(bd('holdFire', '#e9e6da'), 'Holding fire'), row(ICON.img('shield', D.COVER.heavy.colour), 'Heavy cover (half yellow: light; broken red: exposed)')])
      + part('Points and resources', [row(ICON.img('victory', '#ffd34d'), 'Victory point: hold more than the enemy and their score drains'), row(ICON.img('mu', ICON.C.mu), 'Munitions: grenades, barrages, upgrades'), row(ICON.img('fu', ICON.C.fu), 'Fuel: vehicles'), row(ICON.img('mp', ICON.C.mp), 'Manpower: men, vehicles, buildings'), row(ICON.img('strategic'), 'Territory point'), row(bd('nolink', '#ff6a55'), 'Cut off: no income until connected')]);
  }

  return { init, legend, update, tick, drawMinimap, drawTac, toggleTac, tacToClient, drawSelectBox, ui, flash, keys };
})();
