# Vehicle AI: how every vehicle moves and fights, and what to fix

Started 2026-12-20 (first measured on main at 11c9610, re-measured at 84b9826). One of three unit-AI reviews (infantry and team weapons have their own files).
Covers all 23 vehicles in `game/src/data.js`. Measured, not eyeballed: `node game/test/vehicles_study.js` (see the end).

## What's done

**PR (this file's first version): front plate to the threat.** A stopped AI medium or heavy tank with a turret turns its
hull to the most dangerous thing in sight that can go through it, while its turret keeps firing (`AI.angleArmour`). It
also does this while waiting at the repair spot. A short step back from a target in front of it is driven in reverse
instead of turning tail (`RANGE.backUp`, 25 m, stand-in). Light vehicles don't: their front plate stops little and
they live by speed (with it, 100 skirmishes each: Chaffee losses 31 → 39, Stuart 39 → 43). In `sim.js` a facing order is no longer dropped when the turret
fires; only hull-mounted guns (StuG, Marder, Brummbär) give way to aiming, so a player's right-drag facing is carried out
too. Player vehicles still never turn on their own (CoH3: angling is the player's job). `node game/test/vehicles.js`.

Result on main at 84b9826 (mines, snares, transports in), 368 skirmishes (16 per vehicle, 150 s), before → after:

- Anti-tank hits landing on the front plate: 57% → 61% overall. Sherman 36 → 44%, M10 60 → 84%, Hellcat 56 → 88%,
  Panzer IV 77 → 85%, Wirbelwind 53 → 67%.
- Time stopped with the rear to the main threat: Sherman 71% → 8%, Wirbelwind 46% → 4%, Panzer IV 13% → 1%,
  Hellcat 23% → 2%.
- Vehicles lost: 100 → 94. Enemy tanks killed 60 → 63, enemy anti-tank guns killed 38 → 29.
- Light tanks lose a little more to enemy tanks that now face them front-on: Chaffee 31 → 40 of 100 (with the enemy
  side's changes switched off it was 9 → 10 of 40, so it is the enemy tank, not the Chaffee).
- Re-run after rebasing on main at 1b3a4c7 (infantry AI, unit class rules): front-plate hits 55% → 60%, Sherman tail-on
  73% → 12%, Panzer IV 28% → 0%, dozer 62% → 17%; vehicles lost 91 → 97, all of it light vehicles (medium and heavy
  tanks 27 → 27). Treat ±6 over 368 runs as noise.
- Balance (`balance.js 24 20 301`): US wins 7 → 10 of 24; vehicles lost per game US 1.6 → 1.6, DE 5.4 → 5.5. Main had DE
  ahead 17-7.

Cause of the old behaviour: `stepVehicleMove` dropped `faceTo` whenever the vehicle had fired in the last 3 s, so any tank
in a fight kept the heading it arrived with. AI moves away from a target were driven forward, so it arrived tail-on.

**Second PR: back into cover before turning home.** A hurt AI vehicle falling back for repair reverses to the nearest
spot behind it (up to `FIX.hide`, 21 m) that no visible enemy gun or tank can see, then turns for home; with no such
spot close by it backs off 14 m as before. 736 skirmishes (32 per vehicle) on main at 7c87b91: vehicles that died on
the way to repair 104 → 94 of about 430 that broke off; all vehicles lost 192 → 185.

**Third PR: casemates and the Kettenkrad.**
- Casemates (StuG, Marder, Brummbär) on the move with a target in reach and sight but outside their gun arc stop and
  swing the hull onto it, and hold 4 s (`CASEMATE`, stand-in). 180 skirmishes (60 each) on main at b6f0d15: time with a
  target outside the arc Brummbär 55% → 31%, Marder 28% → 19%, StuG 15% → 13%; enemy tanks the Brummbär killed 0 → 8;
  losses 23 → 22.
- The unarmed Kettenkrad, with an armed enemy in sight and near its reach, drives 25 m away from it toward home and
  holds 5 s before going back to points (`UNARMED`, stand-in). 60 skirmishes: time with a threat in sight 61% → 36%,
  within 12 m of enemy infantry 15% → 0%, lost 17 → 15.
- All vehicles, 368 skirmishes: lost 84 → 86. Balance (`balance.js`, 48 games, seeds 301 and 401): US wins 25 → 21
  of 48; German points held 4.3 → 5.5 on average (the Kettenkrad now lives to take points). Mild German gain, logged for
  the faction balance work.

**Fourth PR: vehicles don't park on each other.** Two AI vehicles sent to the same point were given the same spot
(the point ± 4 m) and shoved each other for most of their time near the front. Now a vehicle's goal spot keeps 9 m from
our other vehicles and where they are heading, trying rings of 6, 10 and 14 m round the point, our side first
(`VSPREAD`, stand-in). 16 matches on main at b7414fb: time overlapping another vehicle Panzer IV 37% → 1%, StuG 14% →
2%, Chaffee 11% → 0%, 251 10% → 0%; vehicles lost 41 → 36. Balance, 48 games (seeds 301, 401): US wins 21 → 18 of 48
(within noise); German vehicles lost per game 3.9 → 3.2.

**Fifth PR: tanks don't drive across the target's front.** Medium and heavy tanks picked their fighting spot by range
alone, so a spot off to one side meant driving there side-on to the gun (Sherman: 37% of hits on a side). Now a spot
whose drive points more than 55 degrees off the target costs 0.12 per metre driven (`RANGE.sideCost`, stand-in), and the
reverse step goes by where the target is rather than where the hull points (`RANGE.backOff`, the rear arc). 48 skirmishes
each, main at 3d13350: Sherman front hits 49% → 62%, side 37% → 24%; Panther, Tiger and Panzer IV within a few points;
losses within noise (28 → 30 of 288). 12 full matches: losses 55 → 64, but mostly in light vehicles the change doesn't
touch (noise). Balance, 48 games (seeds 301, 401): US wins 17 → 18 of 48, vehicles lost per game unchanged.

Tried in the same runs and dropped: keeping vehicles out of snare and satchel reach (each enemy squad with a sticky bomb,
Panzerfaust or satchel counted as a danger zone of its throwing range + 3 m). Time within 12 m of enemy infantry fell
5.9% → 4.2% and enemy tanks killed rose 132 → 144, but vehicles lost rose 192 → 200 (staying 21 m off infantry pushed
them into anti-tank gun and tank reach); with the cover retreat as well, 202. Needs a smarter version (only for light
vehicles, or only while the snare is off cooldown as far as the AI could know).

**Tried and dropped** (on main at 11c9610, same 368 skirmishes, 88 vehicles lost before):

- Reversing all the way out of the threat's reach when falling back for repair (instead of 14 m then turning): 109
  lost. Reverse is 45% of top speed, so they sat under fire 2-3 times longer.
- Retreating light vehicles earlier (40% health instead of 25%): no fewer losses, fewer kills.
- Re-planning vehicle positions less often (every 4.5 s, bigger gain needed) to stop the zig-zag: 104 lost. The constant
  re-planning is how they step out of anti-tank reach; it needs to be smarter, not slower (see 4).
- (Main at 6f4ae91.) Keeping a fighting spot while it stays safe and in sight (`keepGain` 2 or 4): almost never fired, no
  change. The real cause of the weaving: between two looks by `engage` (every 3 s) it returns nothing, so the command
  loop's goal picker sends the vehicle back toward its point with an attackMove, then `engage` pulls it out again
  (16 skirmishes, 222: 77 engage moves, 61 goal-picker attackMoves). Holding the fight between looks when the vehicle
  scores 6 of 10 or better where it is: 256 skirmishes lost 77 → 67, but 12 full matches lost 85 → 93, orders a minute
  in matches unchanged, and 48 balance games US 15 → 16 of 48 with vehicles lost per game up 0.4. Dropped. Next try:
  let the goal picker leave alone a vehicle that has a target in reach, rather than engage claiming it.
- (Main at 1f6cfea.) Backing up instead of pivoting for any move or attack-move to a spot behind within 24 m (sim
  `autoRev`, now 16 m and plain moves only): pivot time for the slow turners fell about a fifth (Marder 17% → 14%, Tiger
  14% → 11%) and 320 skirmishes lost 54 → 47, but balance moved to the US: 34 → 45 of 72 games (seeds 301, 401, 501),
  with no clear reason (US vehicle losses went up, not down). With plain moves only (the attack-moves left as they are),
  balance was even (22 → 22 of 48) but pivoting didn't change: the AI's fight moves are already under 16 m. Dropped;
  worth another look when the balance thread can re-tune after it.
- (Main at 2ed89e3, next four.) Marking down any spot within 12 m of any visible infantry, not only the target: 256
  skirmishes lost 71 → 81, time near infantry 3.9% → 3.6%. Dropped. The vehicles don't blunder in: while parked near
  infantry they are nearly always firing from the 12 m floor in `rangePlan`, mostly at suppressed squads.
- Raising that floor to 16 m (Panzerfaust reach is 18 m, Sticky Bomb 15 m): time near infantry 3.9% → 0.7%, skirmishes
  lost 71 → 68 (noise), but 72 balance games (seeds 301, 401, 501): vehicles lost 577 → 593, US wins 34 → 31. No gain,
  dropped. 20 m: skirmish tank kills 27 → 18.
- Armed vehicles preferring points with one of our squads within 30 m (+25 score): combat time alone 66% → 65% in 16
  matches, 72 games vehicles lost 577 → 581, US wins 34 → 40. No gain, dropped.
- Weaving, second fix: the goal picker leaves alone an armed vehicle that has something it can hurt in reach and sight.
  New spots a minute 8.4 → 7.6 over 16 matches (StuG 6.3 → 4.8, M8 8.7 → 7.5). 120 balance games (301, 401, 501, 1601,
  2601): vehicles lost 949 → 952, US wins 58 → 66. The limit set before the last 48 games was 6 wins, so not merged;
  8 of 120 is within what seeds alone can do. The code is on branch `vehicle-ai-weave`.

## What CoH3 does that ours doesn't yet

Numbered by size of the gap. Numbers from `vehicles_study.js` on main at 84b9826, before the PR above (scen = the 368
skirmishes; match = 12 AI-vs-AI matches of 25 min).

1. **The AI never fields its tanks.** (After PR #54, 12 matches on 7c87b91: 4 StuGs and 1 M10, still no Panzer IV,
   Sherman or heavier. Left for the faction balance work.) In 12 full matches neither AI built a Sherman, Pz IV, Panther, Tiger, Pershing,
   M10, Hellcat, Brummbär or dozer; three StuGs in 12 matches. Every vehicle fight is light vehicles and the Marder.
   This is production (`spend` in `ai.js`), not movement, but it is why the AI's armour plays nothing like CoH3's,
   where a medium tank arrives around minutes 10-14. Biggest gap; suggest its own thread.
2. **Retreating shows the rear** (partly done: it now backs into cover first when there is some). A hurt vehicle reverses 14 m, then turns and drives home with its rear to whatever
   hurt it, and many that break off die before reaching repair (scen: dozer 8 of 16, Wirbelwind 7 of 16, Sherman 5 of
   16, Brummbär 5 of 14). In CoH3 players back a hurt tank out and pop smoke (several tanks have smoke dischargers).
   Proposal: vehicle smoke as an ability the AI uses when it breaks off; a reverse speed per vehicle from CoH3 data
   instead of 45% for all (not checked yet; 45% is a stand-in); then back out only while something that can hurt it is
   in reach.
3. **Moving tanks don't angle.** *(Partly done, fifth PR: no more driving across the target's front.)* Angling now works when stopped (medium and heavy); on the move the hull points where it drives, and the
   slow turners can't swing round in time (Tiger still 39% tail-on when stopped, Brummbär 25%). Proposal: when the next
   spot is to one side of the threat, choose the way there (forward or reverse) that keeps the threat in the front 55
   degrees, and pick spots that need no turn.
4. **Light vehicles zig-zag.** The 222, Panzer II, dozer, Stuart, 221, M8, motorcycle and jeep take 14-18 new spots a
   minute (heavies 6-8). Slowing re-planning down cost more vehicles. Proposal: re-plan on events (new threat seen,
   target dead, hit from a new side) and keep the current spot otherwise, unless it is now in anti-tank reach. Found
   since: much of it is a tug of war between `engage` and the goal picker. A fix that works waits on branch
   `vehicle-ai-weave` (see Tried and dropped).
5. **Light tanks and the dozer drive into infantry** (three tries dropped, see above; it is mostly parking at the 12 m floor on purpose). Dozer 15%, Kettenkrad 15%, Panzer II 12%, Stuart 11%, Sherman
   and Wirbelwind 10% of their life within 12 m of enemy infantry, which now carry snares and satchels. CoH3 AI kites
   infantry at the edge of its range. The 12 m floor in `rangePlan` is only used when choosing spots, not on the way.
6. **Tanks fight alone.** In full matches vehicles had no friendly squad within 30 m for much of their combat time
   (Kettenkrad 67%, Wirbelwind 67%, motorcycle 63%, jeep 59%, Panzer II 54%, 221 51%, Stuart 44%). CoH3's AI moves
   armour with infantry for spotting and against anti-tank infantry. Proposal: vehicles take goals that infantry are
   already going to, and hold behind the line. (Going where infantry are: tried, no effect, dropped.)
7. **Casemates can't bring the gun round** (done for the StuG, Marder and Brummbär in the third PR; MG arcs left). Brummbär 58% of combat time with a target in reach but outside its gun arc;
   Marder 40%, StuG 33%; the 221, 251, jeep, motorcycle and M3 (MGs with an arc) 19-37%. The hull only turns to aim when
   the vehicle has no path. Proposal: casemates stop to fire (CoH3's turn to target when stopped), and their AI picks
   spots ahead of them rather than to the side.
8. **Slow turners pivot a lot.** Marder 18%, Brummbär and Tiger 17%, Pershing 14%, StuG 13%, Panzer IV, Panther and
   dozer 10% of moving time is turning on the spot. Paths ignore heading. Proposal: a turning cost in vehicle paths,
   reverse to spots behind (already done for short player moves: `autoRev`), arcs instead of pivots.
   Backing up on attack-moves tried and dropped (it shifted balance; see Tried and dropped).
9. **Vehicles shoving each other** (done in the fourth PR). In full matches the Chaffee spent 38% of its life overlapping a friendly vehicle,
   the M8 19%, Stuart 14%, M3 13% (US vehicles queue by the Motor Pool and the half-tracks wait by squads). They are
   pushed apart instead of pathing round each other.
10. **Unarmed vehicles** (done in the third PR). The Kettenkrad has no gun but is in combat 66% of the time in skirmishes and within 12 m of
    infantry 15%: it drives to points through the fight. Proposal: it avoids anything armed and takes points away from
    the fight.
11. **Idle out of the fight.** Chaffee 28%, M8 21%, Stuart 17%, Kettenkrad 15% of their life in matches idle with no
    enemy within 60 m. (The half-tracks' 39-57% is mostly waiting for squads to carry, which is their job now.)
    Looked into (6 matches, Chaffee, M8, Stuart, 222, Panzer II): most of that time is parked on a neutral or enemy
    point (victory and fuel first) while our infantry come to take it, which is guarding the capture, and only a sixth on
    a point already ours. Left as it is.

Fine as it is: stuck time under 8% for every vehicle (the 3 s rescue nudge was hardly ever needed); road use 30-70% of
distance; player vehicles don't fall back or angle on their own (as in CoH3).

## Every vehicle

Scen numbers on main at 84b9826, before → after this PR. Lost: of 16. Hits: share of anti-tank hits on front/side/rear.
Tail: time stopped with the rear to the main threat. Pivot: share of moving time turning on the spot. Spots: new move
targets a minute. Near inf: share of life within 12 m of enemy infantry. Arc: share of combat time with a target outside
the gun arc. Fell back: died on the way / times it broke off.

| Vehicle | Lost | Hits F/S/R | Tail | Pivot | Spots | Near inf | Arc | Fell back | What it lacks most |
|---|---|---|---|---|---|---|---|---|---|
| Jeep | 6 → 6 | 75/13/13 | 1% | 1% | 14.0 | 1% | 29% | 1/2 | MG arc: drives past targets (7); alone (6) |
| M3 half-track | 6 → 6 | 94/6/0 | 0% | 4% | 7.8 | 7% | 19% | 0/2 | shoving by the Motor Pool (9) |
| M8 Greyhound | 4 → 5 | 59/19/22 → 65/18/18 | 36 → 22% | 1% | 14.3 | 5% | 0 | 2/10 | zig-zag (4), shoving (9), idle (11) |
| M5 Stuart | 6 → 10 | 56/28/17 → 57/32/11 | 27 → 15% | 2% | 15.3 | 11% | 0 | 1/5 | zig-zag (4), into infantry (5), alone (6) |
| M24 Chaffee | 1 → 6 | 37/39/24 → 33/40/28 | 32 → 62% | 3% | 13.6 | 4% | 0 | 1/14 | shoving (9), idle (11) |
| Sherman | 5 → 4 | 36/40/24 → 44/41/15 | 71 → 8% | 3% | 11.9 | 10% | 0 | 5/16 | dies falling back (2), side hits on the move (3); never built by AI (1) |
| Sherman dozer | 8 → 6 | 44/37/19 → 38/43/19 | 23 → 17% | 10% | 15.9 | 15% | 0 | 8/16 | dies falling back (2), into infantry (5); never built (1) |
| M10 | 3 → 3 | 60/27/13 → 84/13/3 | 14 → 2% | 4% | 5.8 | 1% | 0 | 3/10 | never built by AI (1) |
| M18 Hellcat | 2 → 3 | 56/20/24 → 88/7/5 | 23 → 2% | 3% | 4.1 | 2% | 0 | 2/15 | never built by AI (1) |
| M26 Pershing | 1 → 1 | 62/28/9 → 68/26/6 | 7 → 2% | 14% | 6.6 | 4% | 0 | 1/7 | pivots (8); never built (1) |
| Motorcycle | 5 → 5 | 39/39/22 → 50/32/18 | 10 → 11% | 1% | 14.3 | 1% | 27% | 1/5 | MG arc (7); breaks off often in matches (39 times in 12) |
| Kettenkrad | 2 → 3 | 65/6/29 → 69/13/19 | 12 → 8% | 0% | 10.6 | 15% | n/a | 0/3 | unarmed but drives through fights (10) |
| 221 scout car | 7 → 6 | 70/16/14 → 59/24/16 | 12% | 4% | 15.0 | 4% | 37% | 0/2 | MG arc (7), alone (6) |
| 222 armoured car | 8 → 3 | 58/21/21 → 63/31/6 | 12 → 6% | 3% | 17.7 | 7% | 0 | 0/0 | zig-zag (4) |
| 251 half-track | 1 → 1 | 87/13/0 → 77/9/14 | 1 → 28% | 4% | 5.4 | 6% | 34% | 1/14 | MG arc (7) |
| Marder III | 5 → 3 | 79/6/14 → 83/7/9 | 3% | 18% | 6.4 | 3% | 40% | 4/14 | casemate (7), pivots (8) |
| Panzer II | 7 → 7 | 50/32/18 → 49/33/17 | 41 → 21% | 7% | 16.0 | 12% | 0 | 2/6 | into infantry (5), zig-zag (4) |
| Wirbelwind | 7 → 4 | 53/24/22 → 67/21/12 | 46 → 4% | 4% | 10.7 | 10% | 0 | 7/16 | dies falling back (2), alone (6) |
| StuG III | 4 → 2 | 79/14/7 → 83/10/7 | 1 → 0% | 13% | 7.2 | 2% | 33% | 4/8 | casemate (7); 3 built in 12 matches (1) |
| Panzer IV | 3 → 4 | 77/12/12 → 85/9/6 | 13 → 1% | 10% | 6.1 | 5% | 0 | 1/10 | never built by AI (1) |
| Brummbär | 5 → 4 | 39/29/32 → 46/31/22 | 48 → 24% | 17% | 7.6 | 3% | 58% | 5/14 | casemate (7), pivots (8) |
| Panther | 3 → 1 | 70/19/10 → 57/25/18 | 10 → 16% | 10% | 6.9 | 9% | 0 | 3/8 | never built (1) |
| Tiger | 1 → 1 | 49/20/31 → 47/28/24 | 44 → 39% | 17% | 8.3 | 4% | 0 | 1/8 | turns 25°/s, too slow to angle in time (3, 8); never built (1) |

16 runs a vehicle are noisy: single rows move by several losses between runs (the Stuart went 39 → 39 over 100 runs).
Light vehicles and arc-gun vehicles (jeep, half-tracks, motorcycle, 221) are not angled; their changes are noise or the
enemy tank facing them. Read the totals, and the tail column of the medium and heavy tanks.

## How it was measured

`node game/test/vehicles_study.js scen 16 150` (about 4 min) and `... match 6 25` (about 2 min). It hooks the armour
check in `combat.js` to record which face each hit lands on. Per vehicle and half-second: in combat = something that can
hurt it sees it within 70 m; main threat = the enemy that does it most damage; tail and side times are measured while it
is stopped. Change seeds to check a result: 8 runs a vehicle are noisy, 16 are usable, the totals over all 23 are firmer.
