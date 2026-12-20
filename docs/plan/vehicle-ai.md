# Vehicle AI: how every vehicle moves and fights, and what to fix

Started 2026-12-20 (main at 11c9610). One of three unit-AI reviews (infantry and team weapons have their own files).
Covers all 23 vehicles in `game/src/data.js`. Measured, not eyeballed: `node game/test/vehicles_study.js` (see the end).

## What's done

**PR (this file's first version): front plate to the threat.** A stopped AI vehicle with a turret (or no gun) turns its
hull to the most dangerous thing in sight that can go through it, while its turret keeps firing (`AI.angleArmour`). It
also does this while waiting at the repair spot. A short step back from a target in front of it is driven in reverse
instead of turning tail (`RANGE.backUp`, 25 m, stand-in). In `sim.js` a facing order is no longer dropped when the turret
fires; only hull-mounted guns (StuG, Marder, Brummbär) give way to aiming, so a player's right-drag facing is carried out
too. Player vehicles still never turn on their own (CoH3: angling is the player's job). `node game/test/vehicles.js`.

Result, 368 skirmishes (16 per vehicle, 150 s), before → after:

- Anti-tank hits landing on the front plate: 59% → 65% overall. Sherman 36 → 47%, Chaffee 39 → 62%, dozer 37 → 55%,
  Hellcat 70 → 96%, Pz IV 75 → 88%.
- Time stopped with the rear to the main threat: Sherman 70% → 9%, dozer 76% → 5%, Chaffee 37% → 2%, Pz IV 16% → 1%.
- Vehicles lost: 88 → 81. Enemy tanks killed 68 → 70.
- Balance (`balance.js`, 24 games of 20 min each side): US wins 7 → 9 of 24, vehicles lost per game unchanged
  (US 2.0 → 1.9, DE 4.8 → 4.9). Within noise; no balance change.

Cause of the old behaviour: `stepVehicleMove` dropped `faceTo` whenever the vehicle had fired in the last 3 s, so any tank
in a fight kept the heading it arrived with. AI moves away from a target were driven forward, so it arrived tail-on.

**Tried and dropped** (each made things worse; numbers from the same 368 skirmishes):

- Reversing all the way out of the threat's reach when falling back for repair (instead of 14 m then turning): vehicles
  lost 88 → 109. Reverse is 45% of top speed, so they sat under fire 2-3 times longer.
- Retreating light vehicles earlier (40% health instead of 25%): no fewer losses, fewer kills.
- Re-planning vehicle positions less often (every 4.5 s, bigger gain needed) to stop the zig-zag: losses 88 → 104. The
  constant re-planning is how they step out of anti-tank reach; it needs to be smarter, not slower (see 4).

## What CoH3 does that ours doesn't yet

Numbered by size of the gap. Numbers are from `vehicles_study.js` on main before the PR above (scen = the 368
skirmishes; match = 12 AI-vs-AI matches of 25 min).

1. **The AI never fields its tanks.** In 12 full matches neither AI built a Sherman, Pz IV, Panther, Tiger, Pershing,
   M10, Hellcat, Brummbär or dozer; one StuG in 12 matches. Every vehicle fight is light vehicles and the Marder.
   This is production (`spend` in `ai.js`), not movement, but it is why the AI's armour plays nothing like CoH3's,
   where a medium tank arrives around minutes 10-14. Biggest gap; suggest its own thread.
2. **Retreating shows the rear.** A hurt vehicle reverses 14 m, then turns and drives home with its rear to whatever
   hurt it, and 20-40% of vehicles that break off die before reaching repair (scen: Chaffee 6 of 14, M8 6 of 14, dozer
   5 of 15). In CoH3 players back a hurt tank out and pop smoke (several tanks have smoke dischargers). Proposal: vehicle
   smoke as an ability the AI uses when it breaks off; a reverse speed per vehicle from CoH3 data instead of 45% for all
   (not checked yet; 45% is a stand-in); then back out only while something that can hurt it is in reach.
3. **Moving tanks don't angle.** Angling now works when stopped; on the move the hull points where it drives.
   Light tanks move 80%+ of the time in a fight. Proposal: when the next spot is to one side of the threat, choose the
   way there (forward or reverse) that keeps the threat in the front 55 degrees, and pick spots that need no turn.
4. **Light vehicles zig-zag.** The M8, Stuart, 222, 221 and Chaffee take 15-20 new spots a minute (Sherman 12, heavies
   6-8). Slowing re-planning down cost more vehicles. Proposal: re-plan on events (new threat seen, target dead, hit
   from a new side) and keep the current spot otherwise, unless it is now in anti-tank reach.
5. **Light tanks drive into infantry.** Pz II 20%, Wirbelwind 19%, Stuart 18%, 221 16% of their life within 12 m of
   enemy infantry. Unpunished today because there are no snares or satchels yet (gap analysis item 10); once there are,
   they will die to them. CoH3 AI kites infantry at the edge of its range. The 12 m floor in `rangePlan` is only used
   when choosing spots, not on the way there.
6. **Tanks fight alone.** In full matches vehicles had no friendly squad within 30 m for 32-72% of their combat time
   (Stuart 72%, Kettenkrad 65%, Chaffee 62%, jeep 58%). CoH3's AI moves armour with infantry for spotting and against
   anti-tank infantry. Proposal: vehicles take goals that infantry are already going to, and hold behind the line.
7. **Casemates can't bring the gun round.** Brummbär 58% of combat time with a target in reach but outside its gun arc;
   StuG 32%, Marder 28%, the 221, jeep and half-tracks (MGs with an arc) 29-46%. The hull only turns to aim when the
   vehicle has no path. Proposal: casemates stop to fire (CoH3's turn to target when stopped), and their AI picks spots
   ahead of them rather than to the side.
8. **Slow turners pivot a lot.** Tiger 19%, Marder 17%, Brummbär 16%, StuG 13%, dozer 12%, Pz IV and Pershing 11% of
   moving time is turning on the spot. Paths ignore heading. Proposal: a turning cost in vehicle paths, reverse to spots
   behind (already done for short player moves: `autoRev`), arcs instead of pivots.
9. **Unarmed and transport vehicles.** The Kettenkrad has no gun but is in combat 80% of the time in skirmishes and
   within 12 m of infantry 12%: it drives to points through the fight. Half-tracks don't carry squads yet (item 12).
   Proposal: the Kettenkrad avoids anything armed and takes points away from the fight.
10. **Idle out of the fight.** Kettenkrad 27%, Stuart 19%, Pz II 19% of their life idle with no enemy within 60 m.
11. **Vehicles shoving each other.** Brummbär 9%, Pz IV 8% of their life overlapping a friendly vehicle in skirmishes;
    Stuart 9%, 222 8%, M8 7% in matches. They are pushed apart instead of pathing round each other.

Fine as it is: stuck time under 7% for every vehicle (nobody needed the 3 s rescue nudge more than once in 368 runs);
road use 30-70% of distance; player vehicles don't fall back or angle on their own (as in CoH3).

## Every vehicle

Scen numbers, before → after this PR. Lost: of 16. Hits: share of anti-tank hits on front/side/rear. Tail: time stopped
with the rear to the main threat. Pivot: share of moving time turning on the spot. Spots: new move targets a minute.
Near inf: share of life within 12 m of enemy infantry. Arc: share of combat time with a target outside the gun arc.
Fell back: died on the way / times it broke off.

| Vehicle | Lost | Hits F/S/R | Tail | Pivot | Spots | Near inf | Arc | Fell back | What it lacks most |
|---|---|---|---|---|---|---|---|---|---|
| Jeep | 4 → 3 | 60/25/15 → 65/25/10 | 12 → 22% | 5% | 10.7 | 1% | 37% | 1/7 | MG arc: drives past targets; flees late (2, 7) |
| M3 half-track | 6 → 6 | 78/14/8 | 0% | 2% | 10.2 | 5% | 35% | 3/9 | not a transport yet (9); MG arc (7) |
| M8 Greyhound | 7 → 6 | 74/7/19 → 75/9/15 | 23 → 17% | 1% | 16.4 | 6% | 0 | 6/14 | dies falling back (2); zig-zag (4) |
| M5 Stuart | 7 → 8 | 52/31/17 → 63/29/9 | 32 → 13% | 2% | 19.5 | 18% | 0 | 2/5 | zig-zag (4), into infantry (5), alone (6) |
| M24 Chaffee | 7 → 3 | 39/34/26 → 62/28/9 | 37 → 2% | 2% | 15.1 | 8% | 0 | 6/14 | dies falling back (2), alone (6) |
| Sherman | 3 → 4 | 36/37/26 → 47/42/11 | 70 → 9% | 3% | 12.1 | 7% | 0 | 3/17 | side hits on the move (3); never built by AI (1) |
| Sherman dozer | 5 → 7 | 37/34/29 → 55/29/16 | 76 → 5% | 12% | 12.5 | 12% | 0 | 5/15 | dies falling back (2), pivots (8); never built (1) |
| M10 | 3 → 4 | 76/20/5 → 86/11/3 | 5 → 2% | 5% | 5.0 | 5% | 0 | 3/14 | never built by AI (1) |
| M18 Hellcat | 3 → 1 | 70/8/22 → 96/2/2 | 23 → 1% | 2% | 4.3 | 1% | 0 | 2/15 | never built by AI (1) |
| M26 Pershing | 1 → 1 | 85/13/3 → 82/15/3 | 0 → 1% | 11% | 6.8 | 6% | 0 | 1/8 | pivots (8); never built (1) |
| Motorcycle | 4 → 2 | 65/30/5 → 57/29/14 | 6 → 4% | 3% | 11.1 | 2% | 29% | 1/9 | MG arc (7); breaks off very often in matches (47 times in 12) |
| Kettenkrad | 1 → 2 | 58/26/16 → 65/18/18 | 16 → 10% | 1% | 8.6 | 12% | n/a | 0/7 | unarmed but drives through fights (9), idle (10) |
| 221 scout car | 6 → 5 | 63/29/8 → 65/27/8 | 1% | 4% | 16.9 | 16% | 32% | 0/2 | into infantry (5), MG arc (7) |
| 222 armoured car | 5 → 4 | 59/28/13 → 65/29/6 | 25 → 5% | 3% | 19.9 | 7% | 0 | 0/0 | zig-zag (4) |
| 251 half-track | 3 → 3 | 60/32/8 → 48/21/30 | 7 → 30% | 6% | 7.0 | 2% | 46% | 2/14 | not a transport (9); MG arc (7) |
| Marder III | 5 → 3 | 79/11/11 → 86/8/6 | 1% | 17% | 6.1 | 2% | 28% | 3/13 | casemate (7), pivots (8) |
| Panzer II | 7 → 6 | 51/33/16 → 58/40/2 | 40 → 14% | 9% | 14.4 | 20% | 0 | 4/9 | into infantry (5), zig-zag (4) |
| Wirbelwind | 5 → 7 | 55/28/17 → 58/27/15 | 34 → 11% | 10% | 14.3 | 19% | 0 | 4/11 | into infantry (5) |
| StuG III | 0 → 2 | 75/21/4 → 76/21/3 | 0 → 1% | 13% | 7.5 | 4% | 32% | 0/6 | casemate (7); built once in 12 matches (1) |
| Panzer IV | 3 → 1 | 75/14/11 → 88/8/4 | 16 → 1% | 11% | 5.7 | 3% | 0 | 3/14 | never built by AI (1) |
| Brummbär | 2 → 1 | 45/32/23 → 43/25/32 | 16 → 20% | 16% | 8.1 | 3% | 58% | 2/16 | casemate (7), pivots (8) |
| Panther | 1 → 2 | 74/23/3 → 71/23/7 | 1 → 5% | 10% | 6.4 | 10% | 0 | 1/8 | never built (1) |
| Tiger | 0 → 0 | 40/33/27 → 45/34/21 | 33 → 30% | 19% | 7.8 | 6% | 0 | 0/6 | turns 25°/s, too slow to angle in time (3, 8); never built (1) |

The half-tracks, jeep, motorcycle and 221 have arc-mounted MGs, so `angleArmour` leaves them to aim their hull; the 251's
and jeep's tail numbers moved with the noise of 16 runs, not with a change to them.

## How it was measured

`node game/test/vehicles_study.js scen 16 150` (about 4 min) and `... match 6 25` (about 2 min). It hooks the armour
check in `combat.js` to record which face each hit lands on. Per vehicle and half-second: in combat = something that can
hurt it sees it within 70 m; main threat = the enemy that does it most damage; tail and side times are measured while it
is stopped. Change seeds to check a result: 8 runs a vehicle are noisy, 16 are usable, the totals over all 23 are firmer.
