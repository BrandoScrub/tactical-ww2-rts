"""The lighting (game/src/light.js) on PC and phone sizes, part of tools/ship.py. Software WebGL is forced, because the
other browser tests run on the plain 2D canvas there and never reach these shaders. Checks: it runs without GL errors and
changes the picture without making it much brighter or darker, with and without fog; it survives a resize and a lost GPU
context; the Settings switch works, is remembered, and Low graphics turns it off; and if the GPU refuses it the game
still draws. Give a folder to save pictures with it on and off."""
import asyncio, sys
from playwright.async_api import async_playwright
URL = 'http://localhost:8765/game/index.html?gl=force&seed=7'
VIEWS = [('PC', dict(viewport={'width': 1280, 'height': 720})),
         ('phone', dict(viewport={'width': 844, 'height': 390}, device_scale_factor=2, is_mobile=True, has_touch=True))]
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
# one frame, read back small: [lit, GL errors, mean brightness, the pixels]
FRAME = """() => { const gl = RENDER.ctx.gl; while (gl.getError()); RENDER.frame(G, HUD.ui, 1);
  const o = document.createElement('canvas'); o.width = 160; o.height = 90; const g = o.getContext('2d'); g.drawImage(document.querySelector('#view'), 0, 0, 160, 90);
  const d = g.getImageData(0, 0, 160, 90).data, px = []; let s = 0; for (let i = 0; i < d.length; i += 4) { const l = d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; px.push(l); s += l; }
  return [RENDER.lit, gl.getError(), s / px.length, px]; }"""


async def look(b, name, opts):
    bad, errs = [], []
    ctx = await b.new_context(**opts); pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    async def ready(): await pg.wait_for_function("!document.querySelector('#start').disabled", timeout=240000)
    async def frame(what, lit=True):
        f = await pg.evaluate(FRAME)
        if bool(f[0]) != lit: bad.append(f'{name}, {what}: lighting is {"on" if f[0] else "off"}')
        if f[1]: bad.append(f'{name}, {what}: GL error {f[1]}')
        if f[2] < 15: bad.append(f'{name}, {what}: the picture is black ({f[2]:.0f})')
        return f
    async def switch(js): await pg.evaluate("js => { const [id, k, v] = js, e = document.querySelector(id); e[k] = v; e.dispatchEvent(new Event('change')); }", js)
    await pg.goto(URL); await ready()
    await pg.evaluate("() => MAIN.start('us', 'skirmish', null)")
    await pg.wait_for_function("window.G && G.t > 0 && !MAIN.inMenu()")
    await pg.evaluate("() => { HUD.ui.paused = true; }")
    for fog in (True, False):
        await pg.evaluate("f => { HUD.ui.noFog = !f; }", fog)
        what = 'fog on' if fog else 'fog off'
        await switch(['#light', 'checked', True]); on = await frame(what)
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/light-{name}-{what.replace(" ", "-")}-lit.png')
        await switch(['#light', 'checked', False]); off = await frame(what + ', switched off', lit=False)
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/light-{name}-{what.replace(" ", "-")}-plain.png')
        diff = sum(abs(a - c) for a, c in zip(on[3], off[3])) / len(on[3])
        if diff < 1: bad.append(f'{name}, {what}: the lighting changes nothing ({diff:.2f})')
        if not .85 < on[2] / off[2] < 1.2: bad.append(f'{name}, {what}: brightness {off[2]:.0f} became {on[2]:.0f}')
    # remembered over a reload
    await pg.reload(); await ready()
    if await pg.evaluate("() => RENDER.opt.light || document.querySelector('#light').checked"): bad.append(f'{name}: the switch is forgotten on reload')
    await switch(['#light', 'checked', True])
    await pg.evaluate("() => MAIN.start('us', 'skirmish', null)")
    await pg.wait_for_function("window.G && G.t > 0 && !MAIN.inMenu()"); await pg.evaluate("() => { HUD.ui.paused = true; }")
    await switch(['#quality', 'value', 'low']); await frame('Low graphics', lit=False)
    await switch(['#quality', 'value', 'high']); await frame('back to High')
    v = opts['viewport']; await pg.set_viewport_size({'width': v['width'] - 120, 'height': v['height'] - 40}); await pg.wait_for_timeout(200); await frame('after a resize')
    await pg.evaluate("""() => new Promise(r => { const c = document.querySelector('#view'), x = RENDER.ctx.gl.getExtension('WEBGL_lose_context');
        c.addEventListener('webglcontextlost', () => setTimeout(() => x.restoreContext(), 100), { once: true }); c.addEventListener('webglcontextrestored', () => setTimeout(r, 50), { once: true }); x.loseContext(); })""")
    await frame('after a lost GPU context')
    # a GPU that refuses the picture buffer: the game draws as it did without the lighting
    await pg.evaluate("() => { const gl = RENDER.ctx.gl; gl.checkFramebufferStatus = () => 0; }")
    await pg.set_viewport_size(v); await pg.wait_for_timeout(200); await frame('refused by the GPU', lit=False)
    if errs: bad.append(f'{name}: page errors {errs[:3]}')
    await ctx.close(); return bad


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        bad = sum(await asyncio.gather(*(look(b, n, o) for n, o in VIEWS)), [])
        await b.close()
    print('\n'.join(bad) or 'light ok'); sys.exit(1 if bad else 0)
asyncio.run(main())
