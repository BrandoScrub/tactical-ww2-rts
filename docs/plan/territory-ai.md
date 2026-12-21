# AI: taking and holding territory

How the AI decides which point each capturer goes to, measured, and what is left. Measure with
`node game/test/territory.js [games] [minutes] [seed]` (AI against AI, both sides; `--check` is the ship.py gate).

## How a competent CoH3 player takes the map (the target)

- Spread out from the first minute: one squad (or fast capper) per nearby point, not a blob on one point.
- Fuel and munitions first; the nearest victory point once there is a squad to spare (VPs only bleed on a difference).
- Take points joined to your territory, so they pay; a cut-off point earns nothing.
- Leave a quiet held point alone (it keeps itself); go back when it is being taken.
- Win back points lost in your own half; take the enemy point whose sector cuts others of theirs off.
- Don't walk a lone squad into a point the enemy is standing on.

## What the AI did (main at 1e594fa, 12 games of 16 min, `territory.js 12 16 11`)

- Every squad scored victory points highest, near or far, and nothing stopped several walking to the same one:
  the "already assigned" penalty only counted squads that re-picked in the same second.
- A squad on a point it had just taken kept it as its goal (held points kept 45% of their value, plus the stick
  bonus for the current goal), so the engineers sat on their first point for the whole match.
- Result: each side held 2.0 / 2.8 points (US / DE) at 4 minutes, 13.6 of 19 neutral; 5.3 still neutral at 16 min.

## The fix (`AI.pointGoals`, `AI.CAPTURE` in `game/src/ai.js`)

- Value per type (VP 3.2, fuel 2.4, munitions 2, standard 1.3), a VP at 60% at the start growing to full by 6 min.
- Held point: 10% of its value when quiet, 20% on the front line (next to a sector not ours), 110% when under
  threat (enemy within 30 m or it is being decapped); a quiet held point is never "stuck to".
- Neutral point not joined to our territory: half (VPs excepted). Enemy point: x1.15, x1.35 more in our half
  (win it back), +0.5 for each enemy point its loss would cut off.
- `want`: how many capturers a point needs (1; 2 for an enemy point; enemies seen there + 1). Every capturer on it or
  walking to it beyond that costs 45 score (squads spread out). Walking costs 0.5 a metre (was 0.35).
- Scouts (infantry-ai.md PR 7, `AI.SCOUT`) add their own bonus for free points on top, with a smaller walking cost.
  Since every capturer now avoids points the enemy stands on, `infantryai.js` no longer checks the "rule off" control.
- All stand-in numbers.

## Measured after (same 12 games)

| | main | after |
|---|---|---|
| points held at 4 min, US / DE | 2.0 / 3.4 | 4.0 / 8.5 |
| neutral at 4 min / 16 min | 13.6 / 5.3 | 6.5 / 4.8 |
| 6 points reached at min, US / DE | 13.9 / 9.6 | 7.9 / 1.5 |
| cut-off points held, US / DE | 0.31 / 0.56 | 0.09 / 0.22 |

`balance.js 24 20 101`: US won 8/24 → 13/24; points held avg US 3.7 → 6.8, DE 5.4 → 6.6; fuel income US 14.3 → 26.2,
DE 19.8 → 25.3 /min; first fuel vehicle US 15.2 → 10.5, DE 12.1 → 6.6 min.

## Open

- The German Kettenkrad (11.75 m/s, captures 1.5) now does what it is for: DE holds 7 points by minute 2, the US 4.
  The US gets its first fast capper (Scouts) later. A faction balance question, not a targeting one.
- Points flip a lot (US 98, DE 138 lost in 12 games, about half never retaken): the AI doesn't yet leave a squad to
  guard a point it expects to be attacked, or retake one before chasing the next.
- Flank munitions points (Valle 6 and 7) stay neutral about half of the late game: armies fight over the middle.
- No squad is kept back to escort a cut-off threat, and the AI doesn't plan a chain of points toward a VP.
