# Unit AI: team weapons

How the AI moves, places and uses every crew weapon, what each one lacks against CoH3, and what has been fixed. Part of
the unit AI review (2026-12-20); infantry and vehicles have their own `unit-ai-*.md`. Measured with
`node game/test/teamai.js [games] [minutes]` (per unit type; not in `ship.py`), plus `aistats.js`, `cover.js` and
`balance.js`. "CoH3" below means how good CoH3 players use these units (and the CoH3 AI where it does the same); it is
practice, not game data.

## How it works now (`game/src/ai.js`)

- **Goal picking**: every unit, team weapons included, picks a point by value, distance and crowding. A team weapon
  then goes to a spot by that point. MGs (and, since PR 1 below, the Flak 30) use `mgPlan`: cover spots, free houses
  and fighting positions near the point, scored on how much of the enemy's walking route in they see. Mortars and AT
  guns go 8 m behind the point, facing the enemy HQ.
- **Contact**: a packed MG ducks into cover within 9 m and sets up; other guns set up where they stand. A set-up MG
  with enemies in reach is never moved by the goal picker.
- **Mortars** auto-fire, barrage set-up MGs, then team weapons, then dug-in squads, and walk up to range on those.
- **AT guns** set up facing any vehicle within 60 m.
- **Retreat**: at a third of the men left, or a 30% roll each second while pinned (same as infantry).
- **Field works**: one howitzer, the MG 42 bunker and caches are in `fieldWorks`.

## Observed (16 AI-vs-AI matches, 20 min, before the fixes)

| Unit | Per game | Set up | Cover when set up | Nothing in reach | Wiped | Crew killed most by |
|---|---|---|---|---|---|---|
| MG 42 | 3.1 | 59% | 50% (37% heavy) | 79% | 47% (78% while packed) | mortars 170, infantry 87, vehicles 67 |
| M1919 | 0.5 | 60% | 60% (51% heavy) | 77% | 0% | mortars 13 |
| GrW 34 | 1.9 | 77% | 11% | 43% | 50% | mortars 49, vehicles 45, infantry 42 |
| M2 mortar | 1.8 | 72% | 11% | 49% | 28% | infantry 43, vehicles 41, mortars 36 |
| Pak 40 | 0.9 | 64% | 20% light | 73% | 50% | infantry 23, mortars 17 |
| 57 mm M1 | 0.7 | 63% | 27% | 66% | 36% | infantry 24, team weapons 12 |
| Flak 30 | 0.3 | 67% | 18% | 89% | 20% | vehicles 7 |
| Nebelwerfer, howitzers, MG 42 bunker | never built in 22 matches | | | | | |

Other numbers: an MG with shells landing within 8 m stayed put 30% of the time and lost on average 1.4 men in the next
20 s. AT guns had a vehicle in reach 12-22% of the time they were set up, fired during under half of it, and 9-10% of
their set-up time the only enemy in reach was outside the arc. MGs set up in the open with cover within 10 m 21-29% of
the time. Reaction time from first sight to first burst for a set-up MG is ~0.1 s, from packed ~5.4 s (setup 3.5 s +
walk into cover): fine.

## What each lacks against CoH3, and fixes

Status: ✅ fixed (PR named), 🔜 next, ❓ needs the owner.

### All team weapons
- ✅ **Stay under mortar and artillery fire** (PR 1). CoH3 players pick the gun up after the first shell or two and
  shift it. Now: a shell landing within 9 m of a set-up gun (the AI sees the impact, not the shot) makes it pack and move
  14 m sideways to the next cover, not forward; the shelled spot is avoided for 45 s. Crew lost to artillery: MG 42
  170 → 98, mortars 85 → 34 (16 matches).
- ✅ **No reaction to tanks they can't hurt** (PR 1). A mortar or MG sat until a tank drove over it. Now: an enemy armoured
  vehicle within 30 m that it can't fight (its own damage under half of what the vehicle does to it) sends it 20 m
  away from the tank, towards home. Mortars wiped: DE 50% → 19%, US 28% → 5%.
- 🔜 **No infantry screen**. Guns stand with no friendly squad within 15 m 70-80% of their set-up time; crews die to
  infantry walking up. CoH3: a gun is never left alone. Tried in PR 2: a held point with a set-up gun and no squad of
  ours within 15 m of it scored +30 for line squads. The screened share didn't move (MG 42 21% → 19%) and the MG 42 was
  wiped more (39% → 54%, together with the MG change below), so it was taken out. The goal picker runs too rarely for
  squads already holding somewhere; a squad needs to be sent to the gun directly.
- 🔜 **Relocations doubled** with dodging (0.6 → 1.5 a set-up minute for MGs) and MG pins fell (7.1 → 5.8 a match). Worth
  tuning: dodge only on the second shell, or only when the shells are walking in (ranging).
- ✅ **Retreat rule was the infantry one** (PR 3). The owner's rule (2026-12-21): gun crews weigh the danger they're in
  and how likely they are to be wiped before they can get out. `crewDoomed`: incoming damage a second from every enemy
  in sight and in its own reach (suppressed half, pinned a tenth; heavy cover or a building ×0.55, light ×0.8; recent
  shells near it +12) against the time to pack the gun and walk out of the furthest such enemy's reach at retreat speed.
  It retreats when its men would last under 1.4 × that, once it is being hit, unless it is winning: most of the fire
  comes from one enemy it faces (an AT gun: any vehicle) that it kills first (an MG's damage counts double against a
  squad not yet pinned). The third-of-the-men rule stays as well. Stand-in numbers. 16 matches against main: wiped
  MG 42 39% → 22%, GrW 34 30% → 5%, M2 mortar 46% → 31%, Pak 40 57% → 0%, 57 mm 46% → 14%; MG 42 kills 19.1 → 15.4 a
  match, mortars about the same; fewer guns bought (fewer replacements). Balance over 36 matches: US 13 wins against
  15 on main.

### Machine guns
- ✅ **Two MGs by one point took the same sandbags** and the second set up in the open beside it (PR 1): a spot another
  of our team weapons holds or walks to (6 m) is skipped, and two open fallback spots to the sides were added.
- ✅ **US built ~0.5 MGs a match** (DE 3.1): the Weapon Support Center comes second and its mid-game list favoured
  bazookas (PR 1: US mid-game MG weight 1.2 → 2). Now ~1.1 a match; US MG kills 1.8 → 3.0 a match.
- 🔜 **Too far back**: 77-79% of set-up time nothing is in reach (nearest enemy on average 49-58 m, range 45 m). CoH3
  MGs hold the contested point, not the safe one. Tried in PR 2: held points scored up to +30 the nearer the enemy HQ
  they are, and -30 for each other MG of ours already there. Time with nothing in reach didn't change (75% → 74%); MG 42
  pins fell (6.8 → 4.6). Taken out. A set-up MG rarely re-picks its point, so this needs to act when it moves, not in
  the goal picker.
- 🔜 **Cover share is still ~50%** for the MG 42 (was 63% before the stair-house change of PR #27, see the gap
  analysis). Half of the set-ups in the open are contact set-ups where no cover was within 9 m.

### Mortars
- ✅ Dodging shells and fleeing tanks (above).
- 🔜 **Walk up to range alone**: "move up behind it to range" walks the mortar towards the enemy with nothing in front.
  CoH3 mortars stay behind the line. Tried in PR 2: only move up to a spot with a squad or vehicle of ours nearer the
  target and no enemy within 30 m. No clear change in mortars wiped (16 matches, noisy) and US mortar kills fell
  (15.1 → 8.4 a match), so it was taken out.

### Anti-tank guns
- ✅ **Didn't turn to a vehicle outside the arc** (PR 1): a set-up gun now turns to the nearest vehicle in sight and
  reach (it only pivoted after 1.5 s with nothing at all to shoot). Time firing while a vehicle is in reach: Pak 40
  48% → 71%, 57 mm 40% → 57%.
- 🔜 **Placement ignores the vehicle routes**: 8 m behind the point facing the enemy HQ, mostly in the open. Tried in PR 1:
  the MG plan on the enemy's vehicle route (findPath for vehicles), mid range, close to the point. Cover went up but
  vehicles in reach fell (22% → 9-12%) and kills fell, so it was taken out. AI vehicles don't drive the HQ-to-point
  route; a better input is where enemy vehicles were last seen.
- 🔜 **Lost to infantry** (screen, above).

### Flak 30
- ✅ **Set up in the open 82% of the time** (PR 1): uses the MG plan now (in cover 68%, firing 15% → 31%).
- 🔜 Retreats often (8 a unit in 4 units, small sample): look at once it is built more.

### Nebelwerfer, howitzers, MG 42 bunker (and caches)
- ✅ **Never built** (PR 2). Field works asked for their cost plus a spare (howitzer 380 mp, bunker 295 mp) but `spend()`
  runs first each second and spent it all. Now `worksDue` keeps the next work's price back from unit buying for 60 s
  when it is due (then not for 90 s, so it never stalls the army), and while saved it is built at its bare price. In 12
  matches: German bunker 8 (was 0), converted to an MG 42 bunker 1, caches 7 (was 0); a US howitzer showed up in the
  balance run.
- 🔜 **Howitzers still rare**: they need 60 fuel after minute 8, which goes to vehicles. **Nebelwerfer never built**: low
  weight (0.7), competes with the StuG and Panzergrenadiers.

## PRs

- **PR 1** (this review): shell dodging, fleeing tanks, AT guns turning, MG spot sharing, Flak 30 placement, US MG weight;
  `game/test/teamai.js`. Balance (12 × 20 min, seeds 101+): US 7 / DE 5, same as main. Kills a match: DE MG 22.8 → 14.7,
  DE mortar 13.6 → 18.8, US MG 3.3 → 4.4, US mortar 19.1 → 11.8; men lost DE 61 → 54, US 67 → 66.
- **PR 2**: field works reserve (bunker, caches, howitzer now built). Tried and dropped: MGs to the front point, infantry
  screens, mortars moving up only behind infantry (numbers above). Balance (12 × 20 min, seeds 101+), merged with main
  after PR #45: US 8 / DE 4 against main's US 7 / DE 5 (before #45 it was US 5 / DE 7 against 3 / 9: these runs swing by
  2-3 wins between main versions, so read them as no clear shift).
- **PR 3**: gun crews retreat by danger (above).
