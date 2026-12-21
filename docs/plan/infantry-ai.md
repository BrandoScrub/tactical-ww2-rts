# Infantry AI: how squads move and fight

Review of every infantry squad (not team weapons or vehicles; other threads cover those), started 2026-12-20.
How each one paths, uses cover, sets up and fights in AI-vs-AI matches, what it lacks next to CoH3, and the fixes.

## How it was measured

`node game/test/infantry.js [games] [minutes] [seed] [out.json]` runs AI-vs-AI matches and samples every infantry
squad five times a second. `SCEN=1` places every infantry squad of both sides by its HQ at the start (in normal matches
the Panzergrenadiers, Stoßtruppen and the US sniper almost never get built); `RICH=1` tops up resources. It prints one
row per measure, one column per squad type. "Under fire" means hit in the last 3 s; cover is judged per man against
the nearest visible enemy, the way the game rolls it.

Baseline (main at 11c9610): 16 normal matches of 20 min (seeds 101 and 501), 12 rich matches of 16 min, 20 scenario
matches of 10 min.

## What every squad gets wrong (main, before PR 1)

| | Riflemen | Engineers | Scouts | Bazooka | US sniper | Grenadiers | Pioneers | Panzergren. | Stoßtruppen | Panzerschreck | DE sniper |
|---|---|---|---|---|---|---|---|---|---|---|---|
| under fire in the open % | 63–79 | 72–84 | 70–73 | 70–84 | 48–95 | 54–61 | 64–67 | 45–65 | 61–62 | 64–76 | 65–88 |
| under fire while walking % | 51–55 | 47–73 | 50–61 | 46–54 | 68–79 | 32–45 | 46–54 | 40–43 | 23–48 | 50–59 | 53–87 |
| about-turns a minute | 2.0–3.7 | 1.0–3.4 | 2.9–3.7 | 1.3–1.8 | 2.5–3.6 | 2.0–3.0 | 0.7–1.1 | 2.5–5.0 | 3.3–4.2 | 2.8–4.1 | 1.1–3.8 |
| in a set-up MG lane, s/min | 0.6–3.5 | 0.3–1.5 | 1.1–3.3 | 0.5–3.3 | 0.5–1.5 | 0.2–1.6 | 0–0.4 | 0.1–1.4 | 0–0.5 | 0–1.8 | 0–0.7 |
| by a tank with no AT weapon, s/min | 2.6–4.1 | 1.6–2.3 | 2.4–8.4 | – | 0–0.9 | 0–3.3 | 0–1.4 | 0 | 0–0.1 | – | 0–2.0 |
| another squad within 8 m % | 21–41 | 10–33 | 14–34 | 19–41 | 22–40 | 17–40 | 9–25 | 23–36 | 21–24 | 20–41 | 13–33 |
| firing distance / best range, m | 24 / 9 | 25 / 7–14 | 24 / – | 23 / – | 38–40 / 49 | 24–26 / 34 | 23–26 / 7–14 | 25–27 / 24 | 22–28 / – | 27 / – | 37–41 / 49 |

Ranges are over the three kinds of run. "About-turn": a new move order more than 90° off the last one within 6 s.

**All squads**

- **Orders fight each other.** Three AI rules move a squad: best fighting range (`engage`, every 3 s), "caught in the
  open, take cover" and the point picker. They undid each other: range sends the squad to a spot in the open, cover
  pulls it to a wall, range moves it off the wall 3 s later. 11–16 orders and 2–5 about-turns a minute, and half the
  time under fire is spent walking. The point picker also re-sent squads to a new random spot by the same point about
  every 12 s while they walked.
- **Pathing ignores danger.** `MAP.findPath` is A* on the 1 m grid with a small road bonus; it knows nothing of cover,
  enemy sight or machine-gun lanes. Only `engage` avoids MG lanes, so walks to a point ran through them (US Riflemen
  3.3 s/min in a set-up lane). 20–35% of time in contact is spent on roads.
- **Cover is scarce where they stand.** When a squad stood shot at in the open, there was no cover within 10 m in
  57% of that time. The AI can't fix that alone: Valle del Tevere has little cover inside the capture circles, and a
  squad taking a point must stay in the circle.
- **Squads stack.** 20–40% of the time another squad of ours is within 8 m; men stand 2–3.5 mates within 4 m of each
  other, so a grenade (4–5 m) or a mortar shell catches several.
- **No answer to tanks.** Squads with no anti-tank weapon stood within 22 m of tanks they can't scratch.
- **Grenades:** thrown only at heavy cover or team weapons (0.1–0.25 a minute), never at a stacked squad; nobody
  moves out of an incoming grenade or barrage. CoH3 players dodge grenades all game, and CoH2/CoH3 CPU opponents are
  known to as well (community knowledge, no official source found).
- **High ground** is almost never used (1–14% of shots from 2.5 m higher); squads don't look for it.
- **Range:** close-range squads don't close by cover: Riflemen (best ~9 m) fight at ~24 m, the Grenadiers' game.

**Per squad**

- **Riflemen:** worst MG-lane walkers and the most stacked. Fight outside their best range. Breach and frag rare.
- **Engineers / Pioneers:** kept digging when shot at: up to 36% (Engineers) and 30% (Pioneers) of their men were lost
  while building. 40–60% of their losses come while walking between jobs.
- **Scouts:** treated as Riflemen; the most time beside enemy tanks (up to 8 s/min) and the most often stuck
  (0.2–0.5 times a minute). No recon behaviour (scouting ahead, spotting for mortars).
- **Bazooka / Panzerschreck:** with no vehicle in sight they stand in the open not firing (2–4 s/min); against
  vehicles they fire from ~30 m, the edge of their 35 m reach, good.
- **Snipers (both):** walk 60–67% of their life and 70–87% of their time under fire is spent walking. One hit makes
  them retreat (the "lost a third of its men" rule rounds to one man), 1–2 retreats a minute. CoH3 snipers sit still,
  camouflaged, at 40+ m and relocate after a few shots.
- **Grenadiers:** the best-behaved: fight near their range, most breaches. Still stack and walk in the open.
- **Panzergrenadiers / Stoßtruppen:** most about-turns (up to 5 a minute); seldom built by the AI at all.

## Fixes

### PR 1: movement core (2026-12-20)

`game/src/ai.js`, numbers in `MOVE` (all stand-ins):

- **Commit:** a squad sent to a fighting or cover spot gets there and stays 5 s before `engage` or the cover rule
  move it again. A squad that arrives and is shot in the open may still take nearby cover.
- **Under fire:** heavy cover scores 5 (was 3), light 2.5 (1.5), and cover right by the squad is among the spots
  `engage` weighs. A squad already at or inside its best range also pays 0.12 a metre walked (was 0.05); one that has
  to close to fight (Riflemen against Grenadiers) doesn't, or it never closes.
- **Spread:** spots within 7 m of another of our squads, or where one is heading, score 2 less; point destinations
  are re-rolled up to 6 times to keep 7 m apart.
- **Points:** a squad keeps the point it is walking to unless another scores 15 better, and isn't re-sent while it
  walks; a point whose straight way in crosses a set-up enemy MG lane scores 60 less.
- **Tanks:** a squad with no anti-tank weapon and no snare ready, within 22 m of a tank it can't hurt, falls back to
  32 m, to cover if there is some. A squad with a sticky bomb or Panzerfaust ready stays and throws it.
- **Builders:** shot at while building (not in heavy cover, enemy within 45 m), they leave for cover; a half-dug
  position is finished later (`fortify`).

Results, main (8b0e0c9, with mines and snares) → PR 1, same seeds (6 normal matches × 18 min / 6 scenario × 10 min):

| | normal | scenario |
|---|---|---|
| about-turns a minute (Riflemen / Grenadiers) | 2.34 → 0.82 / 1.91 → 0.92 | 2.38 → 0.70 / 3.30 → 1.13 |
| orders a minute (Riflemen / Grenadiers) | 14.7 → 6.2 / 10.2 → 6.5 | 16.8 → 5.8 / 12.4 → 6.0 |
| by a tank with no AT, s/min (Riflemen / Engineers) | 5.0 → 1.1 / 2.0 → 0.5 | 1.4 → 0.2 / 1.0 → 0.8 |
| in an MG lane, s/min (Riflemen / Scouts) | 4.0 → 3.3 / 3.5 → 2.3 | 0.1 → 0.0 / 0.3 → 0.3 |
| under fire while walking % (Riflemen / Scouts) | 55 → 42 / 60 → 42 | 49 → 44 / 50 → 43 |
| under fire in the open % (Riflemen / Scouts) | 75 → 64 / 71 → 62 | 80 → 75 / 70 → 61 |
| another squad within 8 m % (Riflemen / Grenadiers) | 25 → 13 / 12 → 17 | 38 → 22 / 30 → 17 |
| men lost while building % (Engineers / Pioneers) | 9 → 0 / 10 → 5 | 1 → 0 / 40 → 0 |

Squads still spend most of their time under fire in the open: when one stood shot at in the open, there was no
cover within 10 m 57% of the time (above). That needs danger-aware paths and, likely, more cover by the points (a map
question).

`node game/test/balance.js 16 20`, seeds 101 / 501 / 901, US wins: main 8 / 7 / 2 (17 of 48), PR 1 7 / 6 / 4 (17 of
48). With the walking cost on for every squad under fire it was 12 of 48 (US squads stopped closing to their range);
with no under-fire weighting at all, 16. The seeds alone swing the US from 2 to 8 wins in 16 on main.
Rechecked on main 5b8aa0d (transports, hold fire, prone, ammunition), seeds 101 / 501: main 5 / 11 (16 of 32),
PR 1 6 / 7 (13 of 32). That run also hit a crash in the mines code (a tank knocked out by a mine is abandoned
before the hit is counted against its owner); main fixed the same thing in PR #42.

### PR 2: snipers, grenades (2026-12-20)

`game/src/ai.js`, numbers in `SNIPE`, `DODGE`, `GREN` (stand-ins):

- **Snipers** watch a point from cover 26 m behind it instead of walking onto it; with an enemy in sight within 50 m
  they stay still (camouflaged in cover); shot at, they move up to 14 m to other cover away from the shooter and hold
  it 8 s. A one-man squad retreats below half health, not at the first hit.
- **Grenade dodge (AI squads):** once an enemy grenade or satchel has lain 0.4 s within its blast + 1.5 m of a man, the
  squad runs 8 m straight away from it, 3 times in 4 (an AI that dodges every grenade is no fun). Checked every step,
  not once a second, since the fuse is 1.25–3 s.
- **Grenades at bunched men:** the AI also throws at a stopped squad with 3+ men within one blast, aimed at the man
  with the most mates round him (it threw only at heavy cover and team weapons).

Results, main fe3b8fe → PR 2, 6 scenario matches × 10 min (every squad on the field):

| | US sniper | DE sniper |
|---|---|---|
| walking % of life | 69 → 43 | 52 → 32 |
| under fire while walking % | 84 → 57 | 52 → 30 |
| retreats a minute | 1.91 → 0.91 | 0.22 → 0.11 |
| men lost a minute | 0.50 → 0.34 | 0.02 → 0.02 |

`node game/test/infantryai.js` (in ship.py): 12 stick grenades among a Riflemen squad, men lost 10 with dodging,
15 without (dodged 10 of 12); a sniper at 80% health keeps shooting, at 30% retreats. Grenades thrown stay rare
(0.1–0.2 a minute): fights happen at 22–25 m, past grenade range (20–23 m); closing to throw is a later step.
`balance.js 16 20`, seeds 101 / 501, US wins: main 9 / 7 (16 of 32), PR 2 7 / 7 (14 of 32); German sniper kills
1.0–1.1 → 1.6–1.8 a game (it is built 0.1–0.3 times a game).

### PR 3: danger-aware paths (2026-12-20)

- `AI.threatLayer`: each second an AI side marks on a 2 m grid the ground its visible enemies can shoot, with a sight
  line from them: a set-up MG's arc and reach cost 4 a metre, other squads' reach (up to 35 m) 1, vehicles that shoot
  infantry 1.5, at most 8 a cell (`THREAT`, stand-ins).
- `MAP.findPath(..., cost)`: A* adds that to every metre walked; the straight-line shortcut and the string-pull no
  longer cut back through danger the path went round. `SIM.setPath` uses it for AI infantry only (CoH3 squads go
  where the player sends them).
- A squad whose path now crosses a lane it isn't in (the gun set up after the path was found) finds its way again.

`node game/test/infantryai.js`: across 12 set-up MG lanes, metres walked inside the lane 488 → 133 (−73%), paths
674 → 1046 m (+55%). In whole matches the time-in-lane and under-fire numbers barely move (they are mostly squads
standing at points, not walking). `balance.js 16 20`, seeds 101 / 501 / 901, US wins: main 5 / 9 / 10 (24 of 48),
PR 3 13 / 7 / 5 (25 of 48); men lost a game US 70.0 → 62.8, DE 50.0 → 52.4.

### PR 4: leaving barrages; closing by cover tried (2026-12-20)

- `AI.leaveBarrage` (`BARRAGE`, stand-ins): an AI squad that isn't walking, with an enemy mortar, rocket or howitzer
  shell due within 1.1 s and landing within 9 m, moves about 13 m away (to cover away from the shell if there is
  some) and keeps off that rule for 10 s. CoH3 squads don't do this on their own either, but a CoH3 player always does,
  so the AI does it in their place. Team weapons keep their own rule (`teamSafety`).
- `node game/test/infantryai.js`: a 6-shell mortar barrage on a Riflemen squad, 12 times: men lost 44 staying, 2
  leaving. In matches `infantry.js` counts 0.1–0.4 barrage exits a minute per squad type.
- Closing cover to cover (item 3 below) was built and tried: 24 Riflemen-vs-Grenadiers duels gave the same kills,
  losses and firing distance on and off (108 / 12, 18.4 vs 17.9 m), because `engage` already walks Riflemen to their
  best range by cover spots once they're not under fire. Not shipped.
- `balance.js 16 20`, seeds 101 / 501 / 901, US wins: main 13 / 7 / 4 (24 of 48), PR 4 9 / 8 / 6 (23 of 48); men lost a
  game US 64.5 → 63.1, DE 49.8 → 50.4. No shift.

### PR 5: looser squads in a fight (2026-12-21)

- `SIM.STAND.fight` (stand-in, 2.6 m): a squad that stops with an enemy in sight within 42 m stands with its men 2.6 m
  apart across the line instead of 1.7 m. At 1.7 m a 4 m grenade in the middle of a five-man line reached every man.
  It is the squad's standing plan, so player squads (and the move preview dots) get it too; CoH3 squads also stand
  looser in a fight than on the march. The cover pairing is unchanged (a man still takes cover within 2.8 m of his place).
- `node game/test/infantryai.js`: a grenade thrown into the middle of a stopped Riflemen squad, 24 throws: men lost
  37 → 26 (2.2 m: 29, 3 m: 20).
- `balance.js 16 20`, seeds 101 / 501 / 901 on the 260 m Valle, US wins: main 4 / 3 / 3 (10 of 48), PR 5 8 / 4 / 6
  (18 of 48); men lost a game US 67.8 → 68.6, DE 41.5 → 45.2. US Riflemen fight closer, so they gain most.

### PR 6: AT squads hold back (2026-12-21)

- `ATHOLD` (stand-ins): with no enemy vehicle in sight an AI Bazooka or Panzerschreck squad goes to cover 14 m behind
  its point toward home (within 8 m), like the snipers' overwatch, and isn't counted as one of the point's takers. Only
  while the side has 2+ other fighting squads; otherwise it takes points like a rifle squad (the first try had no
  such limit and the US AI, which builds many Bazookas, lost a few more games). A vehicle in sight within 60 m still
  sends it in (the anti-tank rule runs first).
- `infantry.js` SCEN=1, 6 × 12 min, Bazooka / Panzerschreck: under fire 16 → 12 % / 7 → 4 %, men lost a minute
  2.08 → 1.43 / 0.33 → 0.28, capturing 7 → 2 % / 17 → 2 %, xp a minute 83 → 54 / 35 → 28 (fewer fights with
  infantry).
- `balance.js 16 20`, seeds 101 / 501 / 901 / 1301 / 1701, US wins: main 7 / 4 / 2 / 6 / 2 (21 of 80), PR 6
  4 / 3 / 5 / 6 / 1 (19 of 80); men lost a game US 65.3 → 67.7, DE 43.2 → 42.1. Within the seed noise.

### PR 7: Scouts take the free points (2026-12-21)

- `SCOUT` (stand-ins): the AI's Scout squad (capture 1.5, sight 45 m, long-range rifles) was used as a weak rifle squad.
  In the goal picker it now gets +30 for a point nobody holds, −45 for a point with a seen enemy within 30 m, and a
  smaller distance cost (.2 a metre instead of .35), so it runs to the free points further out and leaves contested
  ones to the line. Its rifles already keep it at 34 m in a fight (`bestRange`). Not done: spotting for mortars, and
  CoH3's other Scout abilities.
- `node game/test/infantryai.js`: an enemy squad seen on the point the Scouts were heading for sends them to another
  point in 4 of 4 games (with the rule off, 4 of 4 kept going).
- `infantry.js` 8 × 18 min, seed 101, Scouts: capturing 18 → 21 % of the time, retreats a minute 0.52 → 0.35, under
  fire 14 → 12 %, men lost a minute 1.05 → 1.04.
- `balance.js 16 20`, seeds 101 / 501 / 901, US wins: main 5 / 3 / 7 (15 of 48), PR 7 6 / 4 / 8 (18 of 48); men lost a
  game US 64.2 → 64.1, DE 37.2 → 40.5.

### PR 8: closing to grenade range (2026-12-21)

- `GREN.close` (stand-ins): a squad with a grenade ready and munitions, not suppressed, with a good target (in heavy
  cover, a team weapon other than an MG, or 3+ men bunched) up to 12 m beyond throwing range walks in to range − 3 m,
  to cover there if there is some, and holds that for 6 s; it throws on arrival. Not into a set-up MG lane, and only
  when its fire at that range is at least 0.8 of the target's back.
- `node game/test/infantryai.js`: Grenadiers 33 m from Grenadiers behind 12 walls, 60 s: 53 killed closing, 40
  holding. After the territory goals (#69) landed: 24 walls, 80 against 72 (the test now checks only that closing kills
  more; the 12-wall margin had shrunk to 48 / 40). Scratch duels at 24 walls: Grenadiers vs Grenadiers killed 90 / lost 21 (closing) against 74 / 33;
  Grenadiers vs Riflemen 45 / 45 against 20 / 23 (a bloodier, even trade); Riflemen vs Grenadiers unchanged (they
  close anyway, best range 9 m).
- `infantry.js` 8 × 18 min, seed 101: grenades a minute, Grenadiers 0.25 → 0.30; firing into heavy cover, Riflemen
  12 → 8 %; men lost a minute Riflemen 1.11 → 0.94, Grenadiers 0.98 → 0.85.
- `balance.js 16 20`, seeds 101 / 501 / 901, US wins: main 5 / 2 / 8 (15 of 48), PR 8 3 / 3 / 7 (13 of 48); men lost a
  game US 65.4 → 64.0, DE 36.5 → 38.6. Within the seed noise.

### Next (PR 2 and later)

1. ~~Danger-aware paths~~: PR 3. Cover-hugging tried 2026-12-21, not shipped: `threatLayer` charged ground behind
   cover from each enemy 0.3 (heavy) / 0.6 (light) of the cost. Over 40 paths past a seen Grenadier squad, metres
   walked exposed inside its reach were 176 with it and 177 without: the danger cost already sends paths round the
   enemy's reach, so there is little exposed ground left for cover to shorten. Matches (8 × 18 min) showed no change
   beyond the noise.
2. ~~Snipers~~ and ~~grenade dodge~~: PR 2; ~~leaving barrages~~: PR 4; ~~closing to grenade range~~: PR 8.
3. Tried in PR 4, no measurable gain (see there). Still worth a look with flanking: Riflemen and Panzergrenadiers advance cover to cover toward their best
   range when the target is in the open, or flank a target in heavy cover (lowers "firing into heavy cover").
4. ~~Wider men spacing in a fight~~: PR 5.
5. ~~AT squads hold back~~: PR 6.
6. ~~Scouts~~: PR 7 (free points first). Still open: spotting for mortars.
7. **High ground:** tried 2026-12-21, not shipped. `engage` scored a spot 2.5 m+ above a target in cover as worth that
   cover (3 heavy, 1.5 light; shots from there go over the wall) and searched all round the target for one. In 24
   duels at the Valle's 49 covers with a rise within 30 m, Riflemen (best range 9 m) never took the rise, and
   Grenadiers (34 m) fired from it 2 % of the time: kills 35 vs 33, losses 12 vs 11. In matches "firing from high
   ground" stayed at 0–6 %. The Valle's rises are too few and too far from the cover to matter.

What is left on this list: flanking a target in heavy cover (item 3) and Scouts spotting for mortars (item 6).

Open question for the owner: should **player** squads get any of this (cover on arrival already matches CoH3)? CoH3
leaves it to the player, so for now it is AI-only, plus the player's attack-move through `AI.assist`.
