# Patch notes

Every change to the game, newest version first, in the order it was merged. Numbers like #63 are the pull requests on
GitHub. The game's main menu shows the same notes (Patch notes); `python3 tools/patch_notes.py` copies this file into
`game/src/patchnotes.js`, and `tools/ship.py` fails if the two differ.

How to add to it: put one line per merged change under the newest version, in merge order, as
`- **#NN** what changed, in plain words`. Start a new `## <version> · <date> · <title>` heading for a new version; the owner names
versions (1.0, 1.01, ...), so keep adding to the newest one until they start the next.
Balance changes give the AI-vs-AI result they were measured with.

## 1.01 · 2026-12-21 to 2026-12-22 · Sound, looks and a smarter AI

Everything merged since the 1.0 balance patch.

- **#76** The battlefield is drawn at the screen's own sharpness (it was blurry on phones); every match rolls its own dice, so the AI no longer opens the same way each time; unit icons no longer cover the enemy score; the command buttons work in a second match without reloading the page.
- **#77** The game has sound: every weapon, shell bursts and whistles, armour hits, engines and tracks, alerts, selections and orders, and the countryside. N or the pause menu switches it off; volumes are in Settings. No unit voices or music yet.
- **#78** Ground effects: craters are dug into the ground and all differ; explosions throw up earth, fire and drifting smoke; territory borders are smooth lines; wrecks are burnt out, some with the turret blown off; wheat stands and gets trampled; telegraph poles have wires. Looks only, nothing plays differently.
- **#80** The AI goes for the kill: when it is clearly ahead it gathers its army and assaults your HQ, and it pulls back if the fight turns. It brings units home when you attack its base, buys machine-gun upgrades sooner, and spends spare munitions on grenades and mines. Fixed for both sides: an enemy HQ stayed hidden and couldn't be fired at even from right beside it, and units ordered to attack a building drove up to its wall instead of stopping in range. In 64 AI matches, 52 ended with an HQ destroyed (none before), and 6 were unfinished at 35 minutes (26 before); US 29 / Germany 35 (31 / 33 before).
- **#82** Vehicle AI notes: keeping farther from infantry, sticking with infantry and a fix for weaving were tried; none measured clearly better, so none are in. Docs and a test script only.
- **#83** Patch notes: #82 filed under this version. Docs only.
- **#79** AI difficulty: Easy, Standard, Hard and Expert, picked before a skirmish and remembered. Easy gets half the income and Standard 80%, and both react slower; Hard plays with no bonus or penalty (the default, and the AI there was before); Expert gets 40% more manpower and fuel, 20% more munitions and slightly tougher men. In 24 AI matches each against Hard: Easy won 0, Standard 0, Expert 23.
- **#81** US machine gun teams can swap their .30 cal for CoH3's M2HB .50 cal (60 munitions, near a base building): more damage and suppression. AI against AI, 64 matches of up to 35 minutes: US 26 / Germany 38, was 30 / 34.
- **#84** Patch notes: this version is now called 1.01 (it was briefly 1.1), with every change since 1.0 listed.
- **#85** Art pass on props: sandbags look like stacked bags everywhere, including on base buildings, where they looked like logs. Stone walls, hedges, trees, barbed wire, crates, fuel drums, carts, haystacks, woodpiles and shrines are redone; walls no longer look hollow at the ends; cover has ground shadows. Looks only, nothing plays differently.
- **#86** Lighting: warm sun with slow drifting cloud, a slight haze, a colour grade, and soft shadows under everything. Icons and rings keep their exact colours, and nothing plays differently. Settings has a Lighting switch; it is off on Low graphics, and turns itself off if the game runs slowly.
- **#87** New icons and screen layout, made to read at a glance on a phone. Units show whose they are by colour and shape, what they are by a clear symbol, and one health block for every man. The same symbol means the same thing everywhere; buttons have names, unaffordable prices turn red, and an arrow marks the side losing score. The unit panel disappears when nothing is selected. How to play has a key to the symbols. Units in fighting positions show their marker again.

## 1.0 · 2026-12-21 · Faction balance

Measured with `node game/test/balance.js`, AI against AI on Valle del Tevere: 48 matches of 20 minutes (seeds 101,
1101, 2101, 3101) and 48 of 35 minutes (those and 5101 to 8101). Before 1.0, with #61 to #65: US 14 / Germany 34 at 20
minutes. With all of 1.0, including the territory AI (#69): US 22 / Germany 26 at 20 minutes, US 20 / Germany 28 at 35
minutes. Single sets of 24 swing by several games on seed alone, so treat a few games either way as even.

- **#63** Both HQs slowly heal infantry within 25 m of their walls when out of combat (0.8 health a second; medical sources stay four times faster).
- **#65** Squads stand looser in a fight.
- **#62** Vehicles sent to one point don't park on top of each other.
- **#64** Gun crews retreat by how much danger they're in and whether they'd be wiped out before getting away, not only at a third of their men.
- **#66** AI anti-tank squads hold back in cover behind the line when no vehicle is in sight.
- **#60** Farmyard and roadside objects: haystacks, carts, wells, casks, shrines, telegraph poles and more round every farm.
- **#71** AI Scouts take the free points and leave contested ones to the line.
- **#67** New US M2A1 105 mm howitzer model.
- **#69** AI takes territory like a player: capturers spread one to a point, fuel and munitions before VPs early, quiet held points left, lost points won back, enemy points that cut others off preferred. Fuel a minute went from about 14 (US) and 20 (Germany) to about 25 each; the first fuel vehicle now comes at about 8 minutes instead of 13 to 15.
- **#72** AI squads walk into grenade range of a good target.
- **#70** Vehicle AI: tanks don't drive across the front of what they're shooting at.
- **#73** Infantry AI: cover-hugging paths tried and not shipped (no difference); steadier grenade-range test. Docs and a test only.
- **#68** German motorcycle moved from the HQ to the Infanterie Kompanie and up from 160 to 200 manpower, like the US jeep from the Barracks. From the HQ it was out in the first minute and killed a whole US Scout squad by minute 8 in most matches.
- **#68** US mortar uses the CoH3 81 mm M1's numbers (100 damage, 90 m reach), the same as the German GrW 34. It had a 60 mm stand-in that the German mortar outranged. The model is still the 60 mm M2.
- **#68** AI: a Kettenkrad, motorcycle or jeep no longer counts as armour. Seeing one set the US AI saving for bazookas and AT guns instead of machine guns and riflemen.
- **#68** AI: at most one mortar at a time (was two). Mortars took about 30% of all kills.
- **#68** AI: once its top building (Tank Depot, Panzer Kompanie) stands, it saves for that building's tanks, picked by its build plan, instead of any vehicle at random. In 24 matches of 35 minutes, Panzer IVs went from 3 to 15 and Panthers from 1 to 6.
- **#68** US AI builds its Motor Pool before the Weapon Support Center, so it reaches the Tank Depot: in 24 matches of 35 minutes, Shermans went from 2 to 8 and M10s from 4 to 10 (before #69 sped up fuel).
- **#68** US AI builds its jeep early (it captures, like the Kettenkrad): after #69 the Kettenkrad gave Germany 7 points to the US's 4 at minute 2, and Germany won 31 of 48. With it: 22 / 26.
- **#68** German AI builds Panthers as often as the US AI builds Pershings (both are tanks CoH3 keeps in battlegroups).
- **#74** Vehicle AI notes: why light vehicles weave between their point and their fight; a first fix was tried and dropped. Docs only.
- **#75** Vehicle AI notes: idle light vehicles are mostly guarding a point being taken (left as is); backing up instead of pivoting on attack-moves was tried and dropped because it shifted balance. Docs only.

## 0.4 · 2026-12-20 · CoH3 systems and unit AI

- **#41** Planning docs moved into the repo (docs/plan) and project rules into CLAUDE.md.
- **#43** Mines, minesweepers, snares and satchel charges.
- **#47** Map objects and built defences no longer stack or sit on roads.
- **#44** Hold fire switch and the tactical map (M or Tab).
- **#48** Half-track transports, the US Medical Station and CoH3 healing; free healing at the HQ removed.
- **#49** Men under fire go prone and crawl; team-weapon crews animate.
- **#51** Ammunition beside set-up team weapons.
- **#42** Team weapon AI: dodges shells, gets away from tanks, AT guns turn to flanking tanks, Flak 30 takes cover.
- **#45** Infantry AI: commits to spots, takes cover first under fire, spreads out, avoids MG lanes and tanks.
- **#46** CoH3 unit classes and weapon target types.
- **#53** AI builds its bunker, caches and howitzer.
- **#54** Economy checked against CoH3 3.0; AI fuel use and vehicle build times.
- **#55** Infantry AI: snipers hold still and relocate; AI squads dodge grenades.
- **#56** Vehicle AI: tanks angle their front plate to the threat.
- **#57** Infantry AI: paths go round ground the enemy can shoot.
- **#52** Valle del Tevere at CoH3 1v1 scale: 260 m and 19 points.
- **#58** Vehicle AI: hurt vehicles back into cover before turning for home.
- **#59** Vehicle AI: casemates turn onto targets; the Kettenkrad keeps out of fights.
- **#61** Infantry AI: squads leave mortar and artillery barrages.

## 0.3 · 2026-11-22 to 2026-11-25 · Units finished, maps, new units

- **#28** Units finished: markings, stowage, crew, German camouflage, infantry webbing and role marks.
- **#29** AI answers armour with anti-tank units and vehicles; half-dug positions can be finished.
- **#31** MGs pin, mortars range in, defences break apart piece by piece, bigger blasts.
- **#32** Squads leave a fighting position when no enemy is near (MGs still hold one by a point).
- **#33** Aircraft and parachute models for later air call-ins.
- **#34** Aircraft propellers drawn as blurred discs.
- **#35** New Valle del Tevere layout; maps are data; map editor in the main menu.
- **#37** Units fight from their best range by a safe way; the jeep can capture; weapon profile pass.
- **#38** Resource caches, bunkers, howitzer emplacements, heavy tanks and new units (Scouts, Stuart, Pershing, Stoßtruppen, Panther, Tiger).
- **#39** Grey blockouts for the nine units with no art.
- **#40** Nine new units in the game with their own art (Hellcat, dozer Sherman, Kettenkrad, 221, Marder III, Wirbelwind, Brummbär, Flak 30, Nebelwerfer).

## 0.2 · 2026-11-20 · Look, AI and rules

- **#9** Main menu modes: Sandbox (10,000 of everything) and Watch AI.
- **#8** Any point can be captured; cut-off points pay no income and say so.
- **#10** AI builds vehicles, mixes its army and uses MGs and mortars.
- **#11** Vehicles no longer get trapped in narrow gaps.
- **#12** 24 new and redone painted ground tiles; olive groves and craters use them.
- **#13** Farmhouse art in the game: six variants, damaged and ruined.
- **#16** Base building blockouts (review stage).
- **#14** Painted materials on houses, cover, crates, buildings and units.
- **#17** Field defences and terrain art; fighting positions; AI uses cover.
- **#18** Published game ships the farmhouse and prop art.
- **#20** One check before merging (tools/ship.py), then merge and publish.
- **#21** Watch AI: fog switch and a foldable speed bar.
- **#23** Standing permission to push, merge after ship.py passes, and publish.
- **#24** Base buildings in the game, with construction and damaged stages.
- **#25** Queued orders, point-capture clicks, health in unit icons, smarter MGs and mortars, vehicle repair.
- **#26** Unit classes, weapon types and squad-owned weapons.
- **#27** Readable retreat and suppression, building pictures in the HUD, land past the map edge.

## 0.1 · 2026-11-18 to 2026-11-19 · First playable

- **start** 70 American and German units, the pinned art engine and build tools; review sheets and model exports.
- **#1** Annotated Company of Heroes 3 HUD reference.
- **#2** HQ command card and Pioneer build boards.
- **#3** First playable browser build: skirmish against the AI; touch controls and a phone layout.
- **#4** Building placement fixes and a sweep of gameplay bugs.
- **#6** Controls, command response and pathing; smooth movement, main menu, squad fire lines, painted ground, retreat can't be called off.
- **#7** Farmhouse blockout; garrisons, breach and destructible houses; abandoned team weapons and vehicles can be recrewed; vehicle criticals; smoke; vaulting; terrain height; AI builder fixes.
