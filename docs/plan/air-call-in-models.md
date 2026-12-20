# Air call-in models: aircraft, blimp, parachutes

Status 2026-11-22: modelled, finished and merged into `BrandoScrub/tactical-ww2-rts` main (PR #33, then the propeller discs PR). **Kept for later use; not in the game yet**: nothing is exported to `art/` and no ability uses them. Listed as item 28 in `coh3-gap-analysis.md`.

## What exists
- `models/aircraft.py` (blockouts) + `models/air_finish.py` (paint, markings, guns, windows, propeller discs): `aircraft.finished(key)`.
  - US: `p47` P-47D (strafing, rocket tubes), `b25` B-25J (carpet bombing), `c47` C-47 (paradrop, supply drop; open jump door on the left), `k_ship` K-class Navy blimp (recon loiter).
  - German: `bf109` Bf 109 G-6, `ju87` Ju 87 D Stuka (bomb, wing guns), `ju52` Ju 52 (paradrop, supply drop).
- `models/parachutes.py`: US T-5, German RZ 20, US crate drop (red canopy), German canister drop. Each in three stages: `opening`, `open`, `landed`. `jumper=False` leaves the stand-in man out.
- Markings and paints: `python3 tools/make_markings.py air` (star-and-bar, cabin windows, airship lettering, propeller discs; tiles `de_air`, `de_air_corr`, `us_chute`). New flat colours are in `styles/ww2/style.json`.
- Review: `python3 tools/review_aircraft.py <out> [key ...]` (`--grey` for blockouts). Previews: `docs/previews/aircraft_*.png`.
- `tools/check.py` (part of `ship.py`) checks every one: 7 blockouts, 7 finished, 12 parachute rigs.

## Decisions (2026-11-22)
- **Scale: real size, fine for now.** P-47 about 270 px across at unit scale, blimp about 1700 px long. Revisit at export.
- **Propellers: blurred discs.** Done: `air_finish.spin()`; `aircraft.finished(key, spinning=False)` keeps the blades.
- **German recon aircraft / airship: left for now.** No German airship existed in 1944.
- German aircraft wear Mediterranean sand with olive blotches over pale blue, matching German armour's colour family. The fin swastika is left off.
- US personnel canopy is camouflage green, German is pale, to tell the sides apart (both armies used both). US supply canopy is red (the real colour code for ammunition).

## Engine workaround to move to the engine repo
artkit has no partial transparency: a texel is solid or a hole. The propeller haze is therefore drawn as fine solid radial streaks (`tools/make_markings.py`, `prop_disc`) that the renderer's smoothing averages. A real translucent material should be added to `Game-Engine-System-Design` as an option, in its own PR. (That repo was read-only in this chat.)

## Corrected in review (were wrong in the first blockouts)
Bf 109 G tailplane struts removed (E only); Ju 87 D given its small chin oil cooler and under-wing radiators (the deep chin was the B); P-47 rear fuselage deepened and rocket tubes made three tubes; B-25 tailplane flattened; Ju 52 made slab-sided with engines and gear in beside the fuselage; parachutes rebuilt (they were smooth balloons on twelve thick ropes).

## Still open before they can go in the game
- **The man under the canopy** is a stand-in. In game the squad's own men should hang there, which needs a descent pose in the unit art (US: arms up on the risers; German: tipped forward).
- **Sources.** Overall sizes and the corrected features were checked online. Shapes between are from general knowledge, not traced from drawings. RZ 20 line length and Ju 52 engine/gear spacing are estimates.
- No shadows, banking or dive poses yet; exporter and game code for fly-overs not started. Battlegroups stay deferred until designed.
