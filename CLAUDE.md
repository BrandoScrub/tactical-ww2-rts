# Rules for every chat and every AI model working on this game

The same text is in `CLAUDE.md` and `AGENTS.md`; change both together.

## The project

A browser-based clone of Company of Heroes 3. Setting: central Italy, summer 1944. First playable: one map, US vs
German, skirmish vs AI, victory points. Make it play as close to CoH3 as possible: research how CoH3 (current version)
actually works before building a system, and say when a number is a stand-in. Don't reuse the old Hedgerow Command
mockup.

**Planning docs live in this repo, in `docs/plan/`** (they used to be claude.ai project docs; the repo is now the one
source). Read the ones that touch your task before working, and update them in the same PR as the change:

- `coh3-gap-analysis.md`: what matches CoH3, what's left, open questions. Update after each merged feature.
- `texture-requests.md`: the ChatGPT texture prompts, done and to-do lists, where to resume. Fix tile seams and colour
  matching before textures go in.
- `coh-autobattler-design.md`: AutoBattler decisions and progress. Update after each merged AutoBattler feature.
- `infantry-ai.md`: how infantry squads move and fight, what each lacks next to CoH3, the fixes done and next.
  `node game/test/infantry.js` measures it.
- `unit-ai-team-weapons.md`: how the AI uses each team weapon, what it lacks against CoH3, fixes done and next.
- `air-call-in-models.md` (aircraft and parachutes, kept for later). The PR #39/#40 units are item 31 of the gap
  analysis.
- `vehicle-ai.md`: how each vehicle moves and fights under the AI, measured, and what is left to fix
  (`game/test/vehicles_study.js`).
- `territory-ai.md`: how the AI picks which points to take and hold, measured against how CoH3 players spread over
  the map (`game/test/territory.js`).
- `assault-ai.md`: how the AI goes for the enemy HQ, defends its own base and spends munitions, measured
  (`game/test/finish.js`).
- `sound.md`: how the generated sound effects work, the rules they follow, what is missing (voices, music).

**Where things go**

- This repo, `main`: the game. Game code, game data, finished art exports (`art/`, `styles/ww2/`), game-specific models
  and build tools, tests, previews, planning docs.
- COH AutoBattler (side project): lives in `BrandoScrub/COH-AutoBattler` today; planned to move to an `autobattler`
  branch here (not created yet). Never merge it into `main` or `main` into it unless the owner asks. Port fixes between
  them as separate PRs.
- `BrandoScrub/Game-Engine-System-Design`: the art engine (artkit). Read its asset design instructions (README design
  logic, `DESIGN_METHOD.md`) before modelling anything. Engine bugs and improvements go there in their own PR, not as
  hidden workarounds here (a short-term workaround is fine if it's logged in the planning docs).

**Design decisions (don't change unless the owner asks)**

- Destroying the enemy HQ is a win, alongside victory points.
- A retreat can't be cancelled.
- Any point can be captured, connected or not. A cut-off point gives no munitions or fuel (it still counts as a VP), and
  the game must show this clearly.
- Battlegroups: copy CoH3's structure only. Don't build them until the owner has designed their own.

**Working with the owner**

- They mostly work from a phone: keep replies short, result first. They playtest properly on PC.
- "Merge" means merge the PR without asking again (after `ship.py` passes, as below).
- Balance changes also get AI-vs-AI runs (`node game/test/balance.js`) with the result reported.
- Say straight away if a texture they send won't work for its planned role, and why.

## Shipping a change: one check, then merge and publish

**Standing authorization from the owner (BrandoScrub):** Claude may, without asking first, push branches to this
repository, open pull requests, merge a pull request once `python3 tools/ship.py` prints `PASS` on it, and republish
`dist/` to the claude.ai artifact "Tactical WW2 RTS". Force-pushing, rewriting `main`'s history and deleting branches
still need the owner's say-so each time.

1. **The one check:** `python3 tools/ship.py` must print `PASS` (a few minutes). It runs every test the repo has, builds
   the game as it is published (`dist/`) and plays that build in a browser on PC and phone sizes. No other test is
   required before a merge; this overrides any other testing rule in this repo, its docs or project notes.
2. **Merge** the pull request.
3. **Publish:** run `python3 tools/build_web.py dist` on the new `main` and republish every file of `dist/` to the
   claude.ai artifact "Tactical WW2 RTS" (replace its files). That artifact is the game the user plays; nothing else
   updates it.

If `ship.py` fails, fix what it names and run it again. `python3 tools/ship.py --quick` skips the long AI soak for trying
things out, but a merge needs the full run. New art in a new folder under `art/` must be added to `tools/build_web.py`,
or the published game will not have it.

## How things are made

- **`artkit/` is the art engine, pinned.** Never edit it here. Change the engine in its own repository
  (BrandoScrub/Game-Engine-System-Design, which has its own rules), then `python3 tools/update_artkit.py <checkout>`.
- **Designing or reshaping a unit or building:** follow `artkit/DESIGN_METHOD.md`: a brief first (what it does, how it
  moves, is powered, built and serviced), references, mechanism before shell, scale from the table, big shapes first at
  play size, a grey blockout shown to the user before detail. Every part carries a one-line `why`. Vehicles and crew
  weapons are `artkit.machine.Machine`s.
- **Units are finished in a second pass.** The agreed blockouts stay as they are (`models/*_vehicles*.py`); markings,
  stowage, lamps, skirts and crew are added per vehicle in `models/finish.py` (helpers in `models/kit.py`), and the men's
  webbing and role marks in `models/infantry.py`. Prone, prone fire, drop and the hunched walk for men under fire are
  in `models/prone.py`; crew idles and actions in `models/roster.py`. Markings and the German camouflage tile are drawn by
  `tools/make_markings.py` (into `styles/ww2/decals/` and `styles/ww2/tiles/de_camo.jpg`). Look before exporting:
  `python3 tools/review_units.py <out> [key ...]` (vehicles) and `... <out> men` (infantry), close and at play size.
- **The units added on 2026-11-24** (Hellcat, dozer Sherman, Kettenkrad, 221, Marder III, Wirbelwind, Brummbär, Flak 30,
  Nebelwerfer) have their blockouts in `models/new_vehicles.py` and their finishing pass in `models/finish.py`, like the
  rest. A new unit starts the same way: a grey blockout there, shown to the owner, then roster, finish, export.
- **Aircraft and parachutes** (air call-ins; not in the game yet). Aircraft blockouts: `models/aircraft.py`; their finishing
  pass and paint: `models/air_finish.py` (`aircraft.finished(key)`). Parachute rigs, three stages each (opening, open,
  landed): `models/parachutes.py`. Their markings and paints: `python3 tools/make_markings.py air`. Look before exporting:
  `python3 tools/review_aircraft.py <out> [key ...]` (`--grey` for the blockouts). `tools/check.py` checks them all.
- **`data/units.json` and `models/` must agree.** A new unit gets a model, a line in `models/roster.py` and a data entry;
  `tools/build_art.py` refuses otherwise. A unit's heading count comes from its data entry.
- **Art is committed.** Unit art: `tools/build_art.py` into `art/` (previews: `tools/preview_units.py art docs/previews`;
  README unit table: `tools/list_units.py`). Props (field defences, walls, hedges, trees, rock: `models/defences.py`,
  `models/terrain.py`; field works: resource caches, the Concrete Bunker, howitzer gun pits in `models/fieldworks.py`; farmyard and roadside objects (carts, hay, wells, shrines, poles) in
  `models/farmyard.py`, placed by a map's `objects` list):
  `tools/build_props.py` into `art/props/`. Sandbags anywhere (walls, pits, base buildings) are the one
  bag in `models/defences.py` (`bag_run`, `bag_ring`). Farmhouses (`models/scenery.py`):
  `tools/build_scenery.py` into `art/scenery/`; a new house footprint in `game/src/map.js` needs a variant there and in
  `HOUSE_ART`. Base buildings (`models/bases.py`): `tools/build_bases.py` into `art/bases/` (stages build33, build66, normal,
  damaged; flag recoloured per player); design review: `tools/review_bases.py`.
- **Effects and ground marks are painted in code** (`game/src/fxart.js`: craters, soot, smoke, fire, wrecks, standing wheat,
  smoothed territory borders) as sprites of 256 px or less, and placed by `render.js`. No per-frame gradients: they split
  the WebGL batches.
- **Lighting is `game/src/light.js`** (soft shadows, sun and cloud, haze, colour grade; WebGL only, numbers in `LOOK`). Ground
  shadows go into the `shadows` list in `render.js`, not straight to the view. Rings, icons and text are drawn after the
  grade, so their colours stay exact. `game/test/light.py` checks it; judge the look with `?gl=force`, lighting on and off.
- **Symbols are drawn in `game/src/icons.js`**, all of them, in code: one symbol, one meaning, everywhere (field, buttons, prices,
  map). They and the HUD layout are our own designs: don't copy CoH3's icons or screens. Look at new ones with
  `python3 tools/icon_sheet.py <out.png>` and judge them at phone size; a new unit's `glyph` must exist there (`game/test/view.py` checks).
- **Maps are data.** `game/src/maps.js` holds each map as a definition (bases, points, roads and tracks, field polygons,
  houses, walls, hedges, trees, hills, craters), the same format the in-game map editor (`game/src/editor.js`, main menu >
  Map editor) loads, saves and exports as JSON. `MAP.create` builds the playable map from one; `MAP.check` reports what
  would break it and how fair the halves are. A map the owner sends from the editor goes into `maps.js` as it is, then
  gets tidied. `game/test/maps.js` must pass for every map.
- **Sounds are generated, not recorded.** Recipes in `game/src/synth.js`, playback in `game/src/sound.js`, which only
  listens to the simulation. A new weapon needs a line in `SYNTH.WEAPON` (`node game/test/sound.js` checks).
- **Game code lives in `game/`.** Numbers go in `game/src/data.js` with their source (CoH3 game data where a counterpart
  exists, `standIn` where not); `data/units.json` stays the art roster. Keep the PC and phone layouts both working.
