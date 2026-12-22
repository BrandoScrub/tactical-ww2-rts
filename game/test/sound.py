"""Sound in the browser, PC and phone: starts on the first click, a fight is heard, the pause hushes it, N and the
settings switch it off and on, and the choice is kept. Prints 'sound ok'. With a folder as the second argument it also
records 25 s of the fight there (sound-<name>.webm), to listen to."""
import asyncio, base64, os, sys
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/game/index.html'
REC = sys.argv[2] if len(sys.argv) > 2 else None
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
METER = """() => { const { ctx, bus } = SND.graph(), a = ctx.createAnalyser(); a.fftSize = 2048; bus.master.connect(a); const b = new Float32Array(2048);
  window.METER = { peak: 0, sum: 0, n: 0 }; setInterval(() => { a.getFloatTimeDomainData(b); let s = 0; for (const v of b) { METER.peak = Math.max(METER.peak, Math.abs(v)); s += v * v; } METER.sum += s / b.length; METER.n++; }, 40); }"""
READ = "() => { const m = METER, r = { peak: m.peak, rms: Math.sqrt(m.sum / Math.max(1, m.n)) }; m.peak = m.sum = m.n = 0; return r; }"
# both armies meet in the middle: everything on screen, so what is checked is the sound and not the AI's plans
FIGHT = """() => { const c = [G.map.w / 2, G.map.h / 2], sp = (id, o, dx, dy) => (DATA.SQUADS[id] ? SIM.spawnSquad : SIM.spawnVehicle)(G, id, o, c[0] + dx, c[1] + dy);
  const a = [sp('us_riflemen', 0, -12, 8), sp('us_hmg', 0, -14, 12), sp('us_sherman', 0, -16, 4), sp('us_mortar', 0, -30, 26)], b = [sp('de_grenadiers', 1, 12, -8), sp('de_hmg', 1, 14, -4), sp('de_pz4', 1, 16, -12)];
  RENDER.cam.x = c[0]; RENDER.cam.y = c[1]; RENDER.cam.k = .8; HUD.ui.selected = new Set([a[2].id]);
  SIM.issue(G, a.slice(0, 3).map(e => e.id), { type: 'attackMove', x: c[0], y: c[1] }); SIM.issue(G, b.map(e => e.id), { type: 'attackMove', x: c[0], y: c[1] }); }"""


async def run(p, name, ctx_args):
    b = await p.chromium.launch(channel='chrome', args=ARGS); ctx = await b.new_context(**ctx_args); pg = await ctx.new_page()
    errs, bad = [], []; pg.on('pageerror', lambda e: errs.append(str(e)))
    def check(ok, what):
        if not ok: bad.append(f'{name}: {what}')
    await pg.goto(URL); await pg.wait_for_function("!document.querySelector('#start').disabled", timeout=240000)
    check(await pg.evaluate("SND.state().ctx") is None, 'silent until the first click')
    await pg.click('#mm-skirmish'); await pg.wait_for_function("SND.state().ctx === 'running'", timeout=10000)
    await pg.wait_for_function("SND.state().ready === Object.keys(SYNTH.LIST).length", timeout=60000)
    await pg.click('#start'); await pg.wait_for_function("window.G && G.t > .2", timeout=60000)
    await pg.evaluate(METER); await pg.evaluate(FIGHT)
    if REC: await pg.evaluate("""() => { const { ctx, bus } = SND.graph(), d = ctx.createMediaStreamDestination(); bus.master.connect(d); window.REC = new MediaRecorder(d.stream, { audioBitsPerSecond: 160000 }); window.CH = []; REC.ondataavailable = e => CH.push(e.data); REC.start(); }""")
    await pg.wait_for_timeout(25000 if REC else 12000)
    if REC:
        data = await pg.evaluate("""() => new Promise(r => { REC.onstop = () => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(new Blob(CH)); }; REC.stop(); })""")
        open(os.path.join(REC, f'sound-{name}.webm'), 'wb').write(base64.b64decode(data))
    fight = await pg.evaluate(READ); played = await pg.evaluate("SND.stats"); st = await pg.evaluate("SND.state()")
    print(name, 'fight', fight, st, played)
    check(any(k in played for k in ('garand', 'kar98')), 'rifles heard'); check('mg42' in played or 'cal30' in played, 'machine guns heard'); check('gun75' in played, 'tank guns heard')
    check(st['engines'] > 0, 'engines heard'); check(fight['rms'] > .01, 'the fight is audible'); check(fight['peak'] <= 1.0, f'no clipping ({fight["peak"]:.2f})')
    await pg.evaluate("() => { HUD.ui.paused = true; }"); await pg.wait_for_timeout(1500); await pg.evaluate(READ); await pg.wait_for_timeout(700)
    hush = await pg.evaluate(READ); print(name, 'paused', hush); check(hush['rms'] < fight['rms'] * .5, 'the pause hushes the battle')
    await pg.evaluate("() => { HUD.ui.paused = false; }")
    await pg.keyboard.press('n'); await pg.wait_for_timeout(1500); await pg.evaluate(READ); await pg.wait_for_timeout(600)
    off = await pg.evaluate(READ); check(off['peak'] < .001, f'N switches it off ({off})'); check(await pg.evaluate("JSON.parse(localStorage.getItem('tw2-settings')).sound") is False, 'the choice is kept')
    await pg.evaluate("() => MAIN.menu(true)"); await pg.click('#p-sound'); check((await pg.inner_text('#p-sound')) == 'Sound: on', 'the pause menu switches it on')
    await pg.click('#p-settings'); await pg.wait_for_timeout(200)
    await pg.evaluate("() => { const r = document.querySelector('#volbattle'); r.value = 30; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); }")
    check(abs(await pg.evaluate("SND.cfg.battle") - .3) < .001, 'the battle slider works')
    await pg.screenshot(path=f'{os.environ.get("SHOTS", "/tmp")}/sound-{name}.png')
    if errs: bad.append(f'{name}: page errors {errs[:3]}')
    await b.close(); return bad


async def main():
    async with async_playwright() as p:
        bad = await run(p, 'pc', {'viewport': {'width': 1400, 'height': 850}})
        bad += await run(p, 'phone', {'viewport': {'width': 844, 'height': 390}, 'has_touch': True, 'is_mobile': True})
    print('PROBLEMS: ' + '; '.join(bad) if bad else 'sound ok'); sys.exit(1 if bad else 0)
asyncio.run(main())
