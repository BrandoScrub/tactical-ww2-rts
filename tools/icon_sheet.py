"""Contact sheet of every symbol in game/src/icons.js: big, and at the sizes the game shows them, on both sides' plates.

    python3 tools/icon_sheet.py <out.png>
"""
import asyncio, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = """<body style="margin:0;background:#4c4a33;font:600 11px system-ui;color:#fff"><div id="s" style="display:grid;grid-template-columns:repeat(9,1fr);gap:6px;padding:8px;width:1180px"></div><script>%s
for (const n in ICON.ART) { const d = document.createElement('div'); d.style.cssText = 'background:#14191c;padding:5px;border-radius:5px;display:flex;align-items:center;gap:5px;flex-wrap:wrap';
  d.innerHTML = `<img src="${ICON.url(n, 144)}" width=52 height=52>` + [ICON.C.own, ICON.C.foe].map(c => `<span style="background:${c};border-radius:4px;width:30px;height:24px;display:grid;place-items:center"><img src="${ICON.url(n, 72)}" width=20 height=20></span>`).join('') + `<img src="${ICON.url(n, 72)}" width=13 height=13><div style="width:100%%">${n}</div>`; s.append(d); }
</script>"""


async def main(out):
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 1200, 'height': 800}, device_scale_factor=2)
        await pg.set_content(PAGE % open(os.path.join(ROOT, 'game/src/icons.js')).read())
        await pg.screenshot(path=out, full_page=True); await b.close()
asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else 'icons.png'))
