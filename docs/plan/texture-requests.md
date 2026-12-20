# Texture requests — Tactical WW2 RTS (Italy 1944)

Raw image-model output goes in `styles/ww2/incoming/<name>.jpg`. `python3 tools/prepare_tiles.py` turns it into finished tiles: `styles/ww2/tiles/<name>.jpg` (1024 px, art materials), for ground `art/ground/<name>.jpg` (512 px, what the map painter loads), and for materials the game draws itself `art/materials/<name>.jpg` (256 px). The script fixes seams, trims to whole rows/courses/boards and matches colours; each texture's steps are listed in it. To redo a texture: replace the raw file and rerun. `prepare_tiles.py --game` only refreshes `art/materials/`.

## Status (2026-11-22): every requested texture done and in use (main at 22100b3)
PR #12 installed the tiles; PR #13, PR #14 and PR #17 (all merged) put them on everything:
- Farmhouses (PR #13): the artkit farmhouse sprites (`art/scenery/`) carry the wall, stone, roof, shutter, timber, rubble and charred materials, including roof_ridge, stone_rough and timber_charred. PR #14's game-drawn painted houses are only a fallback if those sprites are missing.
- Field defences and terrain (PR #17): modelled props painted from the tiles and exported by `tools/build_props.py` to `art/props/`: sandbag (sandbag walls, US fighting position), field_wall (dry-stone walls), hedge_foliage (hedgerows; olive and cypress leaves are graded versions of it), steel (tank traps, wire pickets; wire is steel darkened), timber (knife rests; bark is timber darkened), ground_dirt (earth banks and berms), stone_rough (German stone nest; limestone outcrop is it lightened), stone_dressed (wall coping). These draw ahead of PR #14's painted cover sprites, which stay as the fallback (and still draw rubble).
- Cover and props (PR #14): sandbag, field_wall, hedge_foliage, rubble (+ stone_dressed blocks), planks crates; player building walls from planks (HQ: field_wall), tinted to the side colour.
- Units (PR #14): all 70 rebuilt with us_hull, de_hull, steel, rubber, us_canvas, de_canvas and a new `wood` tile (made from timber, matched to the old procedural wood). Infantry cloth, leather, webbing and helmets take the grain of wool / leather / us_canvas / steel, colours kept. At unit size this barely shows.
- Units, finishing pass (PR #28): nothing new was requested from ChatGPT. `tools/make_markings.py` draws two things in code: the marking decals in `styles/ww2/decals/` (stars, crosses, numbers, glass, grilles, lamp lenses), and `styles/ww2/tiles/de_camo.jpg`, which is your `de_hull` tile with soft olive-green and red-brown bands sprayed over about a third of it. German armour and guns use `de_camo`; trucks and the motorcycle keep plain `de_hull`. If `de_hull` is ever replaced, rerun `make_markings.py` so the camouflage follows it.
- Ground (PR #7 and #12): dry grass family, roads, dirt, fields, green grass, wheat, olive grove soil, crater earth.

Unused: `styles/ww2/unused/ground_burnt.jpg` (brighten, add ash, fix edges before use). The farmhouse sprites were exported before the `wood` tile existed; a `build_scenery.py` rerun would pick it up if they use wood.

Possible future requests: a proper olive-leaf texture (silver-green, small leaves) and a cypress-foliage texture, instead of the graded hedge_foliage; a limestone texture for rock.

## Prompt for future textures
Attach **ground_dry_grass.jpg** in each ChatGPT chat. One chat per texture works, so several can run at once. Prompt = base rules + the texture line.

**Base rules:**
> Make a square, seamless, tileable texture for a video game, 1024x1024. Match the attached reference image's colour grading, lighting, contrast, level of detail and slightly painterly finish, but not its subject or colours. Straight orthographic view, no perspective, no horizon. Flat even light like a hazy noon sun: no shadows, no highlights, no vignette. Medium-sized detail spread evenly over the whole image: no fine pixel noise, no large blotches, no single feature that would show when the tile repeats. No text, no borders, no objects. Central Italy, summer 1944. Ground colours stay within this palette: limestone cream #C0B19E, dusty earth #9F7F5B, dry olive-ochre #907436, muted olive green #6E6E3A, ploughed brown #785230. Nothing more saturated than these; other materials keep the same muted, sun-faded look. Anything with rows, boards or courses must have them evenly spaced and running perfectly straight from edge to edge.
>
> The texture: <subject>. <brightness compared with the reference>. One tile covers <6 m ground / 3 m walls and roofs / 1 m close-up materials>.

If a result drifts: "redo it, straight top-down, flat lighting, more muted, match the reference."

## Lessons
- With the reference image, palette and tile size, results came out consistent; most needed only small colour nudges.
- ChatGPT still ignores exact hex values, usually drifting yellow. Expect to fix colour afterwards.
- Rows and courses rarely fit a whole number of times; the script crops to whole ones.
- Unit materials must be checked against the faction colours in `style.json`; drift blurs US vs German.
- Check how the game uses a texture before calling it wrong: the scorched grass was right for its job.
- At unit size (tiles are shrunk to 128 px) painted unit materials barely differ from the procedural ones. Textures pay off on big flat surfaces: ground, houses, cover.
- field_wall worked best laid straight on a battered wall face: modelling single stones and texturing them looked busier and worse at play size.
- A texture applied per plate starts from each plate's middle, so a camouflage tile put the same patch on every plate. Camouflage is now positioned from where the plate sits on the vehicle (`models/dress.py`), so it runs on across plates.
