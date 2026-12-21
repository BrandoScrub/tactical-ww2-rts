"""Tactical map and hold fire through real input, PC and phone.
PC: M opens the map; a click on your squad's icon selects it, a right-click on a point's icon sends it to capture, a
right-click on ground moves it, a box drag selects; T switches hold fire on and off; a double-click looks there and
closes the map; M and Esc close it. Phone: the map button opens it, tap a squad then ground to move it, the hold-fire
switch beside the card, the close button. Prints 'tacmap ok' when every step holds."""
import asyncio, os, sys
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/game/index.html?seed=7'
SHOTS = '/tmp/shots'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']

SQUAD = "() => G.ents.find(e => e.owner === 0 && e.type === 'squad' && !e.dead)"


async def run(p, name, ctx_args):
    phone = name == 'phone'
    b = await p.chromium.launch(channel='chrome', args=ARGS)
    ctx = await b.new_context(**ctx_args)
    pg = await ctx.new_page()
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    bad = []
    def check(ok, what):
        print(name, 'ok  ' if ok else 'FAIL', what)
        if not ok: bad.append(f'{name}: {what}')
    await pg.goto(URL)
    await pg.wait_for_function("!document.querySelector('#start').disabled", timeout=120000)
    await pg.click('#mm-skirmish'); await pg.click('#start'); await pg.wait_for_timeout(800)
    await pg.evaluate("() => { HUD.ui.paused = true; HUD.ui.selected.clear(); }")
    # open
    if phone: await pg.tap('.mmbtns [data-a=tac]')
    else: await pg.mouse.move(700, 400); await pg.keyboard.press('m')
    await pg.wait_for_timeout(400)
    vis = await pg.evaluate("() => { const t = document.querySelector('.tacmap'); return !!(t && t.classList.contains('on') && t.querySelector('canvas').getBoundingClientRect().width > 150); }")
    check(vis, 'the tactical map opens')
    await pg.screenshot(path=f'{SHOTS}/tac-{name}-open.png')
    # select a squad by its icon
    pos = await pg.evaluate(f"() => {{ const e = ({SQUAD})(); return HUD.tacToClient(e.x, e.y).concat([e.id]); }}")
    if phone: await pg.touchscreen.tap(pos[0], pos[1])
    else: await pg.mouse.click(pos[0], pos[1])
    await pg.wait_for_timeout(300)
    sel = await pg.evaluate("() => [...HUD.ui.selected]")
    check(sel == [pos[2]], f'a click on the icon selects the squad ({sel})')
    # a point's icon: capture order
    pt = await pg.evaluate("() => { const hq = SIM.hqOf(G, 0), p = G.map.points.filter(q => q.owner !== 0).sort((a, b) => Math.hypot(a.x - hq.x, a.y - hq.y) - Math.hypot(b.x - hq.x, b.y - hq.y))[0]; return HUD.tacToClient(p.x, p.y).concat([p.x, p.y]); }")
    if phone: await pg.touchscreen.tap(pt[0], pt[1])
    else: await pg.mouse.click(pt[0], pt[1], button='right')
    await pg.wait_for_timeout(300)
    o = await pg.evaluate(f"() => {{ const e = G.byId.get({pos[2]}); return {{ type: e.order.type, x: e.order.x, y: e.order.y }}; }}")
    check(o['type'] == 'move' and abs(o['x'] - pt[2]) < 12 and abs(o['y'] - pt[3]) < 12, f'an order on a point icon sends it there ({o})')
    if phone:
        # the map covers the screen: close it, then hold fire from the switch beside the card
        await pg.tap('.tacx'); await pg.wait_for_timeout(300)
        check(not await pg.evaluate("() => HUD.ui.tac"), 'the close button closes the map')
    # hold fire from the switch beside the card (PC: T, with the map still open)
    if phone: await pg.tap('.slotcol [data-act=hold]')
    else: await pg.keyboard.press('t')
    await pg.wait_for_timeout(300)
    hf = await pg.evaluate(f"() => !!G.byId.get({pos[2]}).holdFire")
    armed = await pg.evaluate("() => { HUD.update(); const b = document.querySelector('.slotcol [data-act=hold]'); return !!(b && b.classList.contains('on')); }")
    check(hf and armed, f'hold fire switches on and its button lights ({hf}, {armed})')
    await pg.evaluate("() => HUD.drawTac()")
    await pg.wait_for_timeout(200)
    await pg.screenshot(path=f'{SHOTS}/tac-{name}-holdfire.png')
    if phone: await pg.tap('.slotcol [data-act=hold]')
    else: await pg.keyboard.press('t')
    await pg.wait_for_timeout(300)
    hf = await pg.evaluate(f"() => !!G.byId.get({pos[2]}).holdFire")
    check(not hf, 'pressed again, hold fire switches off')
    if not phone:
        # box select: two fresh squads by the HQ
        hq = await pg.evaluate("() => { const h = SIM.hqOf(G, 0); SIM.spawnSquad(G, G.players[0].side === 'us' ? 'us_riflemen' : 'de_grenadiers', 0, h.rally.x, h.rally.y); SIM.spawnSquad(G, G.players[0].side === 'us' ? 'us_riflemen' : 'de_grenadiers', 0, h.rally.x + 3, h.rally.y); HUD.drawTac(); return HUD.tacToClient(h.rally.x, h.rally.y); }")
        await pg.mouse.move(hq[0] - 60, hq[1] - 60); await pg.mouse.down(); await pg.mouse.move(hq[0] + 60, hq[1] + 60, steps=5); await pg.mouse.up()
        await pg.wait_for_timeout(300)
        n = await pg.evaluate("() => HUD.ui.selected.size")
        check(n >= 2, f'a box drag selects several units ({n})')
        await pg.screenshot(path=f'{SHOTS}/tac-{name}-box.png')
        # double-click on ground: look there, the map closes
        far = await pg.evaluate("() => HUD.tacToClient(G.map.w / 2, G.map.h / 2)")
        await pg.mouse.dblclick(far[0] + 3, far[1] + 30)
        await pg.wait_for_timeout(300)
        st = await pg.evaluate("() => ({ open: HUD.ui.tac, cx: RENDER.cam.x - G.map.w / 2, cy: RENDER.cam.y - G.map.h / 2 })")
        check(not st['open'] and abs(st['cx']) < 40 and abs(st['cy']) < 40, f'a double-click looks there and closes the map ({st})')
        await pg.keyboard.press('m'); await pg.wait_for_timeout(200); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(200)
        check(not await pg.evaluate("() => HUD.ui.tac"), 'Esc closes the map')
    check(not errs, 'no page errors: ' + '; '.join(errs[:3]))
    await b.close()
    return bad


async def main():
    os.makedirs(SHOTS, exist_ok=True)
    async with async_playwright() as p:
        bad = await run(p, 'pc', {'viewport': {'width': 1600, 'height': 900}})
        bad += await run(p, 'phone', {'viewport': {'width': 844, 'height': 390}, 'device_scale_factor': 2, 'is_mobile': True, 'has_touch': True})
    print('tacmap ok' if not bad else 'PROBLEMS: ' + ' | '.join(bad))
asyncio.run(main())
