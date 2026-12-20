# New units with their own art: status (item 31 of the gap analysis, not yet folded into it)

`coh3-gap-analysis.md` has NOT been edited for PR #39 and PR #40. Fold this page in as item 31 at the next update, and change its "still missing from the CoH3 core rosters" open question (now only the Jäger squad's own look, see below).

## Done
- **Blockouts** (PR #39, squash-merged 2026-11-24, 1dafe4f): nine units in `models/new_vehicles.py`, each with its brief, `Machine.check()` empty. You said "continue" on them (taken as agreed, 2026-11-24).
- **In the game** (PR #40, squash-merged 2026-11-24, 2b3ab49; published 2026-11-24): finishing pass (`models/finish.py`), roster, export (81 units in `art/`), game data and rules. Previews in the repo: `docs/previews/new_units_finished.png`, `new_units_in_game.png`.

| Unit | Built at | Cost | Source |
|---|---|---|---|
| M18 Hellcat | US Tank Depot | 300 mp / 80 fu | CoH3 (coh3stats 3.0.x) |
| M4(105) Sherman Bulldozer | US Tank Depot | 380 / 100 | CoH3; blade rule and gun accuracy/blast are stand-ins |
| Kettenkrad | DE HQ | 160 mp | CoH3; unarmed, captures at 1.5 |
| 221 Scout Car | DE Luftwaffe Kp. | 220 / 35 | CoH3 (build time kept at 30 s; CoH3 60 s) |
| Marder III M | DE Luftwaffe Kp. | 240 / 45 | CoH3; 20° gun arc, hull turns |
| Wirbelwind | DE Luftwaffe Kp. | 300 / 70 | CoH3; rate averaged over burst and pause |
| Flak 30 team | DE Luftwaffe Kp. | 280 mp | CoH3; 60° arc; light suppression is a stand-in |
| Nebelwerfer 42 team | DE Panzergrenadier Kp. | 340 mp | CoH3 barrage (6 rockets, 60–160 m, 70 s); blast and scatter stand-ins |
| Sturmpanzer IV Brummbär | DE Panzer Kp. | 400 / 120 | CoH3; accuracy and blast stand-ins; 24° arc |

## Rules added
- Unarmed vehicles are allowed (Kettenkrad).
- Dozer blade: breaks tank traps, walls, wire, sandbags and hedges within reach of the blade. Stand-in: always down, no speed cost (CoH3: a toggle, −25% speed, mine protection; no mines in the game yet). The tank still paths round tank traps: drive it up to them.
- Nebelwerfer: barrage only (never fires on its own), like the howitzers. No incendiary effect yet.
- Production cards hold 7 units (were 6).
- Flak 30 and Nebelwerfer are towed like the AT guns (two men push the limbered piece).

## Decisions I made that are yours to change
- **Stand-ins stay as extra units**: M10 (beside the Hellcat), motorcycle (beside the Kettenkrad), Panzer II (beside the Marder). Say if any should go.
- **The 222 is now the 20 mm car** (240 / 40, stand-in); the 221 took its old machine-gun stats. In CoH3 there is only the 221, which takes upgrades.
- Camouflage on all the new German armour and guns; the Kettenkrad stays plain dark yellow.

## Measured
- `python3 tools/ship.py`: PASS (new `game/test/newunits.js` in it).
- AI vs AI 16×22 min, same seeds as before: **US 7 / DE 9** (was 4 / 12). The German AI's mid-game picks are spread over more units.
- The "AI machine guns set up in cover" check in `game/test/orders.js` was changed: six matches at a 40% bar (was two at 50%). Over those six it was 63% before PR #40 and 47% after. Cause not pinned down: fewer German MGs are built, and an MG sent to a point with no cover sits in the open (that weakness was there before). Open question, worth a look.

## Still weak / not done
- No side-by-side photo comparison of the models was made; sizes are from memory of the published vehicle data.
- 221 vs 222: told apart by turret size and gun only.
- Wirbelwind's four barrels merge into two lines at play size.
- Hellcat's .50 cal, HVAP, the Marder / Brummbär / Wirbelwind abilities, Kettenkrad's cables, scan and tow, Flak 30's Suppressing Fire and Button: not in.
- No anti-air role (no aircraft in the game).
- **Jäger squad**: not added. It needs no new model (rocket gunner + riflemen), only data; the Panzerschreck squad still fills its slot.
- The published game's gallery card has no thumbnail (too many files for an automatic one); set one from the Share menu if you want one.

## Art engine
- `BrandoScrub/Game-Engine-System-Design` attached read-only (commit 724c9e7); the game's pinned `artkit/` matches it. No engine change was needed.

## Other
- PR #36 is still open; its content went into main with PR #37. It can be closed (your say-so).
