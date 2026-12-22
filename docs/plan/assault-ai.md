# AI: finishing the match

How the AI goes for the enemy base, defends its own, and spends munitions; measured, and what is left. Measure with
`node game/test/finish.js [games] [minutes] [seed]` (AI against AI, both sides; `--check` is the ship.py gate).

## What was wrong (main at 2ed89e3)

- The AI had no order to attack a base building.
- **The enemy HQ could not be seen.** A building counted as seen once the ground at its middle was explored, and its own
  walls hide that spot. Tanks sat 18 m from the HQ for minutes without being able to fire at it. This hit the player's
  units too. Now any wall seen is enough (`FOG.visible`).
- A unit ordered to attack a building drove right up to it: the line of sight was tested to its middle. Now it is tested
  to the wall facing the shooter, and units stop in range (`clearTo` in `combat.js`).

## The assault (`AI.ASSAULT` in `game/src/ai.js`)

- **When:** from 9 minutes, with at least two units that can hurt a building (tank gun, anti-tank gun or rockets), about
  as many points as the enemy, and 1.6 times its strength (easing to 1.15 between 15 and 30 minutes, so an even match
  still ends). Strength is population times health. The enemy's is only what this side has seen in the last 150 s.
- **How:** the army gathers 75 m of walking short of the HQ, goes in together, and guns shoot the HQ. Infantry cover
  them; with munitions to spare they throw grenades at the HQ. Mortars and rockets shell it. A gun breaks off when
  something close is hurting it. One line squad stays behind to hold points when there are five or more.
- **Called off** when it falls to 0.75 of the enemy's strength, loses 60% of what it went in with, or has had nothing
  that can hurt the HQ for 45 s. Next try 75 s later.
- **Defence:** an enemy within 50 m of a base building brings back the nearest units, 1.3 times its strength.
- All stand-in numbers.

## Spending munitions (`SPEND`)

- BAR and MG 42 light machine gun bought as soon as there is the price plus 25 (was: from 120 banked).
- From 150 banked: an idle line squad goes back to a base building for its gun, grenades go at any squad standing still,
  and twice as many mines are laid.

## Measured (`finish.js`, 64 matches of up to 35 min: seeds 101, 1101, 2101, 3101, 5101, 6101, 7101, 8101, 8 each)

| | main | after |
|---|---|---|
| ended by HQ destroyed | 0 | 52 |
| ended by victory points | 38 | 6 |
| unfinished at 35 min | 26 | 6 |
| median length, first / second 32 | 35.0 / 31.2 min | 20.7 / 21.2 min |
| won or ahead, US / DE | 31 / 33 | 29 / 35 |
| munitions banked at 20 min, US (first / second 32) | 165 / 241 | 94 / 130 |
| munitions banked at 20 min, DE (first / second 32) | 94 / 91 | 52 / 72 |

In the first 32 the earliest win was at 13 minutes.

## Open

- Victory points now decide few matches. If that is too few, raise `ASSAULT.ratio` or `from`.
- Population is still about 40 to 50 of 100 at 20 minutes. Manpower is spent as it comes in (bank about 145, less than
  one squad), so what limits the army is losses and upkeep, not saving.
- The AI doesn't repair its HQ between assaults, and doesn't shoot the enemy's other base buildings.
