# COH AutoBattler: design notes

Side project. Repo `BrandoScrub/COH-AutoBattler`, copied from `tactical-ww2-rts` main on 2026-11-20 (ab5af1b, includes PR #8: capture any point, cut-off points pay no income). Separate from the RTS from here on.

## What the user has decided (2026-11-20)
- **Format:** a single 1v1 match, in the style of Clash Royale. The player places units; the units then act on their own.
- **Player control is macro.** The player manages the overall battle, not individual squads. Each unit follows a logic the player sets. Examples given:
  - attack and focus on decapturing points
  - hunt enemy units and go for eliminations (with benefits depending on what the hunting party consists of)
  - build defences and protect borders
  - set up infrastructure to help supply lines
- **Economy:** Company of Heroes resources (manpower, munitions, fuel from held points).
- **Getting units:** the CoH build menu with tech tiers, to be added to later.
- **Veterancy upgrade paths:** troops have different paths that improve their veterancy and unlock abilities, passives and other benefits. The player picks them as the match goes on.
- **Map:** the current open map.
- **Unit combat AI must pick its own best matchup.** Troops choose cover and position from many factors, including but not limited to: distance, weapon type, infantry type (elite or normal), where cover is, whether green or yellow cover is better, garrisoning buildings, and anything else that improves the matchup. A unit's target picture is a main target plus an assessment of the value of the forces near it.

## Built so far (main at a06ce54)
**PR #1 (merged 2026-11-20): standing orders replace hand control.**
- Four orders (stand-ins, no CoH3 counterpart), set per unit; the unit AI in `game/src/ai.js` carries them out for both armies:
  - Capture: points the army does not hold, enemy-held first.
  - Hunt: all hunters share one target (the visible enemy nearest the party); none in sight, they push on the last sighting, then enemy points, then the enemy HQ.
  - Defend: own border points; infantry take houses within 20 m, team weapons set up facing the enemy, builders lay one sandbag line per point.
  - Supply: points that would pay income (connected), fuel and munitions first, nearest home first.
- Controls: unit card = four orders, Retreat, upgrades. Building card = train units, the order new units start on, and (HQ) base buildings, which are placed automatically by the HQ. No input moves a unit.
- Units still retreat, use grenades and smoke, breach, recrew and target armour on their own (inherited from the RTS AI).
- Tests: `node game/test/roles.js` (each order shows in behaviour) added to the required checks in CLAUDE.md.

**PR #2 (merged 2026-11-20, via PR #1's branch): AI fixes ported from RTS PR #10.**
- The enemy AI fields 1–2 fighting vehicles before tier 3/4, builds a mix instead of the cheapest unit, and its MGs and mortars set up when enemies come into range and hold while they're in reach. Mortars shell garrisons and heavy cover. Base buildings keep a clear strip.
- Fix found here (also merged into the RTS as its PR #11): a vehicle backing out of a jam goes to open ground joined to the battlefield (an M8 got trapped between defenders' sandbags and a house).
- `node game/test/aistats.js` reports builds and team-weapon use. Browser tests not run (local server blocked).

## Not built yet
- Cover and matchup logic (the big one): choosing position by distance, weapon type, elite vs line infantry, green vs yellow cover, garrisons, and the value of forces near the target.
- Veterancy upgrade paths.
- Hunting-party benefits by composition.
- Supply infrastructure (CoH3 resource caches are not in the RTS either).
- Choosing where a unit deploys (units still walk out of the building that trained them).
- The enemy AI deals its units orders at random weights; it does not plan with them.
