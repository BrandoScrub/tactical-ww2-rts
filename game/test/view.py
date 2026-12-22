"""Sharpness, score and match dice, on the published-size views (part of tools/ship.py): the battlefield is drawn at the
screen's own pixels while clicks still land where they should, the roster never covers the victory ticker, and two
matches in a row don't open with the same dice and both have their command card."""
import asyncio, sys
from playwright.async_api import async_playwright
URL = 'http://localhost:8765/game/index.html'
VIEWS = [('PC', dict(viewport={'width': 1600, 'height': 900}), 1),
         ('small PC', dict(viewport={'width': 1280, 'height': 720}), 1),
         ('phone', dict(viewport={'width': 844, 'height': 390}, device_scale_factor=3, is_mobile=True, has_touch=True), 2),
         ('small phone', dict(viewport={'width': 667, 'height': 375}, device_scale_factor=2, is_mobile=True, has_touch=True), 2)]
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None


async def main():
    bad = []
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        for name, opts, want in VIEWS:
            ctx = await b.new_context(**opts); pg = await ctx.new_page(); errs = []
            pg.on('pageerror', lambda e, errs=errs: errs.append(str(e)))
            await pg.goto(URL)
            await pg.wait_for_function("!document.querySelector('#start').disabled", timeout=240000)
            seeds = []
            for _ in range(2):
                await pg.evaluate("() => MAIN.start('us', 'skirmish', null)")
                await pg.wait_for_function("window.G && G.t > 0 && !MAIN.inMenu()"); seeds.append(await pg.evaluate("G.seed"))
                size = await pg.evaluate("() => { const c = document.querySelector('#view'), r = c.getBoundingClientRect(); return [c.width / innerWidth, r.width, r.height, innerWidth, innerHeight]; }")
                try: await pg.wait_for_function("document.querySelectorAll('.card .slot img[src]').length >= 6", timeout=8000)
                except Exception: bad.append(f'{name}: match {len(seeds)} has a blank command card')
                await pg.evaluate("() => { HUD.ui.paused = true; }")
            if seeds[0] == seeds[1]: bad.append(f'{name}: two matches with the same dice ({seeds[0]})')
            if abs(size[0] - want) > .02: bad.append(f'{name}: canvas has {size[0]:.2f} pixels per CSS pixel, not {want}')
            if abs(size[1] - size[3]) > 1 or abs(size[2] - size[4]) > 1: bad.append(f'{name}: canvas does not fill the window {size}')
            # 14 units and every building: the roster keeps clear of the ticker
            await pg.evaluate("""() => { const h = SIM.hqOf(G, 0); for (let i = 0; i < 13; i++) SIM.spawnSquad(G, 'us_riflemen', 0, h.x + 14 + i % 5 * 3, h.y - 14 + (i / 5 | 0) * 4); }""")
            await pg.wait_for_function("document.querySelectorAll('.r-units .ru').length >= 14")
            over = await pg.evaluate("() => { const t = document.querySelector('.ticker').getBoundingClientRect(), r = document.querySelector('.roster').getBoundingClientRect(), b = document.querySelector('.bottom').getBoundingClientRect(); return [t.right, r.left, r.bottom, b.top, r.right]; }")
            if over[1] < over[0]: bad.append(f'{name}: the roster covers the score ({over})')
            if over[2] > over[3]: bad.append(f'{name}: the roster reaches the unit panel ({over})')
            # a real tap or click on a squad selects it: the mouse and the picture agree
            at = await pg.evaluate("""() => { const s = G.ents.find(e => e.defId === 'us_engineers'); s.models.forEach((m, i) => { m.x = s.x + i * .6; m.y = s.y; }); RENDER.cam.x = s.x + 2; RENDER.cam.y = s.y + 2; HUD.ui.selected.clear();
              for (const e of G.ents) if (e !== s && e.owner === 0 && e.type === 'squad') { e.x += 40; for (const m of e.models) m.x += 40; }
              const m = s.models[1]; return [...RENDER.toScreen(m.x, m.y, .8), s.id]; }""")
            await pg.wait_for_timeout(300)
            await (pg.touchscreen.tap(at[0], at[1]) if opts.get('has_touch') else pg.mouse.click(at[0], at[1])); await pg.wait_for_timeout(300)
            sel = await pg.evaluate("() => [...HUD.ui.selected]")
            if sel != [at[2]]: bad.append(f'{name}: clicking the engineers selected {sel}')
            # every symbol the data asks for is drawn, button names fit, and nothing on the phone HUD is too small to read or tap
            odd = await pg.evaluate("""async (phone) => { const out = [], D = DATA, need = new Set();
              for (const T of [D.SQUADS, D.VEHICLES, D.BUILDINGS]) for (const k in T) need.add(T[k].glyph); for (const k in D.ABILITIES) need.add(D.ABILITIES[k].icon);
              for (const n of need) if (n && !ICON.has(n)) out.push('no symbol ' + n);
              const wait = () => new Promise(r => setTimeout(r, 250)), s = +getComputedStyle(document.documentElement).getPropertyValue('--s') || 1;
              for (const id of [SIM.hqOf(G, 0).id, G.ents.find(e => e.defId === 'us_engineers').id]) for (const page of ['main', 'build']) {
                HUD.ui.selected = new Set([id]); HUD.ui.page = page; await wait();
                for (const l of document.querySelectorAll('.slot:not(.empty) .lb')) if (l.scrollWidth > l.clientWidth + 1) out.push('name does not fit: ' + l.textContent);
                if (phone) for (const e of document.querySelectorAll('.slot:not(.empty) .lb, .slot .cost, .tab span, .toggle small, .chip, .res b, .res small, .tbar small')) if (e.offsetWidth && e.textContent && parseFloat(getComputedStyle(e).fontSize) < 8.5) out.push('small text: ' + e.className + ' ' + e.textContent);
                if (phone) for (const e of document.querySelectorAll('.slot, .tbar button, .mmbtns button, .sys button, .ru')) { const r = e.getBoundingClientRect(); if (Math.min(r.width, r.height) / s < 34) out.push('small button: ' + e.className + ' ' + r.width.toFixed(0) + 'x' + r.height.toFixed(0)); }
              } return [...new Set(out)]; }""", bool(opts.get('has_touch')))
            # four-figure stocks and a full army still clear the score
            gap = await pg.evaluate("async () => { const P = G.players[0]; Object.assign(P.res, { mp: 9999, mu: 999, fu: 999 }); P.pop = 100; await new Promise(r => setTimeout(r, 250)); const a = document.querySelector('.resbar').getBoundingClientRect(), b = document.querySelector('.ticker').getBoundingClientRect(); return b.left - a.right; }")
            if gap < 0: bad.append(f'{name}: the resources cover the score by {-gap:.0f} px')
            if odd: bad.append(f'{name}: {odd[:6]}')
            if SHOTS: await pg.screenshot(path=f"{SHOTS}/view-{name.replace(' ', '-')}.png")
            if errs: bad.append(f'{name}: page errors {errs[:3]}')
            await ctx.close()
        await b.close()
    print('\n'.join(bad) or 'view ok'); sys.exit(1 if bad else 0)
asyncio.run(main())
