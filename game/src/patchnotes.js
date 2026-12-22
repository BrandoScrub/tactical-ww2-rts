/* Generated from docs/patch-notes.md by tools/patch_notes.py: edit that file, not this one. */
const PATCH_NOTES = [
 {
  "v": "1.01",
  "date": "2026-12-21 to 2026-12-22",
  "title": "Sound, looks and a smarter AI",
  "about": "Everything merged since the 1.0 balance patch.",
  "items": [
   {
    "tag": "#76",
    "text": "The battlefield is drawn at the screen's own sharpness (it was blurry on phones); every match rolls its own dice, so the AI no longer opens the same way each time; unit icons no longer cover the enemy score; the command buttons work in a second match without reloading the page."
   },
   {
    "tag": "#77",
    "text": "The game has sound: every weapon, shell bursts and whistles, armour hits, engines and tracks, alerts, selections and orders, and the countryside. N or the pause menu switches it off; volumes are in Settings. No unit voices or music yet."
   },
   {
    "tag": "#78",
    "text": "Ground effects: craters are dug into the ground and all differ; explosions throw up earth, fire and drifting smoke; territory borders are smooth lines; wrecks are burnt out, some with the turret blown off; wheat stands and gets trampled; telegraph poles have wires. Looks only, nothing plays differently."
   },
   {
    "tag": "#80",
    "text": "The AI goes for the kill: when it is clearly ahead it gathers its army and assaults your HQ, and it pulls back if the fight turns. It brings units home when you attack its base, buys machine-gun upgrades sooner, and spends spare munitions on grenades and mines. Fixed for both sides: an enemy HQ stayed hidden and couldn't be fired at even from right beside it, and units ordered to attack a building drove up to its wall instead of stopping in range. In 64 AI matches, 52 ended with an HQ destroyed (none before), and 6 were unfinished at 35 minutes (26 before); US 29 / Germany 35 (31 / 33 before)."
   },
   {
    "tag": "#82",
    "text": "Vehicle AI notes: keeping farther from infantry, sticking with infantry and a fix for weaving were tried; none measured clearly better, so none are in. Docs and a test script only."
   },
   {
    "tag": "#83",
    "text": "Patch notes: #82 filed under this version. Docs only."
   },
   {
    "tag": "#79",
    "text": "AI difficulty: Easy, Standard, Hard and Expert, picked before a skirmish and remembered. Easy gets half the income and Standard 80%, and both react slower; Hard plays with no bonus or penalty (the default, and the AI there was before); Expert gets 40% more manpower and fuel, 20% more munitions and slightly tougher men. In 24 AI matches each against Hard: Easy won 0, Standard 0, Expert 23."
   },
   {
    "tag": "#81",
    "text": "US machine gun teams can swap their .30 cal for CoH3's M2HB .50 cal (60 munitions, near a base building): more damage and suppression. AI against AI, 64 matches of up to 35 minutes: US 26 / Germany 38, was 30 / 34."
   },
   {
    "tag": "#84",
    "text": "Patch notes: this version is now called 1.01 (it was briefly 1.1), with every change since 1.0 listed."
   },
   {
    "tag": "#85",
    "text": "Art pass on props: sandbags look like stacked bags everywhere, including on base buildings, where they looked like logs. Stone walls, hedges, trees, barbed wire, crates, fuel drums, carts, haystacks, woodpiles and shrines are redone; walls no longer look hollow at the ends; cover has ground shadows. Looks only, nothing plays differently."
   },
   {
    "tag": "#86",
    "text": "Lighting: warm sun with slow drifting cloud, a slight haze, a colour grade, and soft shadows under everything. Icons and rings keep their exact colours, and nothing plays differently. Settings has a Lighting switch; it is off on Low graphics, and turns itself off if the game runs slowly."
   },
   {
    "tag": "#87",
    "text": "New icons and screen layout, made to read at a glance on a phone. Units show whose they are by colour and shape, what they are by a clear symbol, and one health block for every man. The same symbol means the same thing everywhere; buttons have names, unaffordable prices turn red, and an arrow marks the side losing score. The unit panel disappears when nothing is selected. How to play has a key to the symbols. Units in fighting positions show their marker again."
   }
  ]
 },
 {
  "v": "1.0",
  "date": "2026-12-21",
  "title": "Faction balance",
  "about": "Measured with `node game/test/balance.js`, AI against AI on Valle del Tevere: 48 matches of 20 minutes (seeds 101, 1101, 2101, 3101) and 48 of 35 minutes (those and 5101 to 8101). Before 1.0, with #61 to #65: US 14 / Germany 34 at 20 minutes. With all of 1.0, including the territory AI (#69): US 22 / Germany 26 at 20 minutes, US 20 / Germany 28 at 35 minutes. Single sets of 24 swing by several games on seed alone, so treat a few games either way as even.",
  "items": [
   {
    "tag": "#63",
    "text": "Both HQs slowly heal infantry within 25 m of their walls when out of combat (0.8 health a second; medical sources stay four times faster)."
   },
   {
    "tag": "#65",
    "text": "Squads stand looser in a fight."
   },
   {
    "tag": "#62",
    "text": "Vehicles sent to one point don't park on top of each other."
   },
   {
    "tag": "#64",
    "text": "Gun crews retreat by how much danger they're in and whether they'd be wiped out before getting away, not only at a third of their men."
   },
   {
    "tag": "#66",
    "text": "AI anti-tank squads hold back in cover behind the line when no vehicle is in sight."
   },
   {
    "tag": "#60",
    "text": "Farmyard and roadside objects: haystacks, carts, wells, casks, shrines, telegraph poles and more round every farm."
   },
   {
    "tag": "#71",
    "text": "AI Scouts take the free points and leave contested ones to the line."
   },
   {
    "tag": "#67",
    "text": "New US M2A1 105 mm howitzer model."
   },
   {
    "tag": "#69",
    "text": "AI takes territory like a player: capturers spread one to a point, fuel and munitions before VPs early, quiet held points left, lost points won back, enemy points that cut others off preferred. Fuel a minute went from about 14 (US) and 20 (Germany) to about 25 each; the first fuel vehicle now comes at about 8 minutes instead of 13 to 15."
   },
   {
    "tag": "#72",
    "text": "AI squads walk into grenade range of a good target."
   },
   {
    "tag": "#70",
    "text": "Vehicle AI: tanks don't drive across the front of what they're shooting at."
   },
   {
    "tag": "#73",
    "text": "Infantry AI: cover-hugging paths tried and not shipped (no difference); steadier grenade-range test. Docs and a test only."
   },
   {
    "tag": "#68",
    "text": "German motorcycle moved from the HQ to the Infanterie Kompanie and up from 160 to 200 manpower, like the US jeep from the Barracks. From the HQ it was out in the first minute and killed a whole US Scout squad by minute 8 in most matches."
   },
   {
    "tag": "#68",
    "text": "US mortar uses the CoH3 81 mm M1's numbers (100 damage, 90 m reach), the same as the German GrW 34. It had a 60 mm stand-in that the German mortar outranged. The model is still the 60 mm M2."
   },
   {
    "tag": "#68",
    "text": "AI: a Kettenkrad, motorcycle or jeep no longer counts as armour. Seeing one set the US AI saving for bazookas and AT guns instead of machine guns and riflemen."
   },
   {
    "tag": "#68",
    "text": "AI: at most one mortar at a time (was two). Mortars took about 30% of all kills."
   },
   {
    "tag": "#68",
    "text": "AI: once its top building (Tank Depot, Panzer Kompanie) stands, it saves for that building's tanks, picked by its build plan, instead of any vehicle at random. In 24 matches of 35 minutes, Panzer IVs went from 3 to 15 and Panthers from 1 to 6."
   },
   {
    "tag": "#68",
    "text": "US AI builds its Motor Pool before the Weapon Support Center, so it reaches the Tank Depot: in 24 matches of 35 minutes, Shermans went from 2 to 8 and M10s from 4 to 10 (before #69 sped up fuel)."
   },
   {
    "tag": "#68",
    "text": "US AI builds its jeep early (it captures, like the Kettenkrad): after #69 the Kettenkrad gave Germany 7 points to the US's 4 at minute 2, and Germany won 31 of 48. With it: 22 / 26."
   },
   {
    "tag": "#68",
    "text": "German AI builds Panthers as often as the US AI builds Pershings (both are tanks CoH3 keeps in battlegroups)."
   },
   {
    "tag": "#74",
    "text": "Vehicle AI notes: why light vehicles weave between their point and their fight; a first fix was tried and dropped. Docs only."
   },
   {
    "tag": "#75",
    "text": "Vehicle AI notes: idle light vehicles are mostly guarding a point being taken (left as is); backing up instead of pivoting on attack-moves was tried and dropped because it shifted balance. Docs only."
   }
  ]
 },
 {
  "v": "0.4",
  "date": "2026-12-20",
  "title": "CoH3 systems and unit AI",
  "about": "",
  "items": [
   {
    "tag": "#41",
    "text": "Planning docs moved into the repo (docs/plan) and project rules into CLAUDE.md."
   },
   {
    "tag": "#43",
    "text": "Mines, minesweepers, snares and satchel charges."
   },
   {
    "tag": "#47",
    "text": "Map objects and built defences no longer stack or sit on roads."
   },
   {
    "tag": "#44",
    "text": "Hold fire switch and the tactical map (M or Tab)."
   },
   {
    "tag": "#48",
    "text": "Half-track transports, the US Medical Station and CoH3 healing; free healing at the HQ removed."
   },
   {
    "tag": "#49",
    "text": "Men under fire go prone and crawl; team-weapon crews animate."
   },
   {
    "tag": "#51",
    "text": "Ammunition beside set-up team weapons."
   },
   {
    "tag": "#42",
    "text": "Team weapon AI: dodges shells, gets away from tanks, AT guns turn to flanking tanks, Flak 30 takes cover."
   },
   {
    "tag": "#45",
    "text": "Infantry AI: commits to spots, takes cover first under fire, spreads out, avoids MG lanes and tanks."
   },
   {
    "tag": "#46",
    "text": "CoH3 unit classes and weapon target types."
   },
   {
    "tag": "#53",
    "text": "AI builds its bunker, caches and howitzer."
   },
   {
    "tag": "#54",
    "text": "Economy checked against CoH3 3.0; AI fuel use and vehicle build times."
   },
   {
    "tag": "#55",
    "text": "Infantry AI: snipers hold still and relocate; AI squads dodge grenades."
   },
   {
    "tag": "#56",
    "text": "Vehicle AI: tanks angle their front plate to the threat."
   },
   {
    "tag": "#57",
    "text": "Infantry AI: paths go round ground the enemy can shoot."
   },
   {
    "tag": "#52",
    "text": "Valle del Tevere at CoH3 1v1 scale: 260 m and 19 points."
   },
   {
    "tag": "#58",
    "text": "Vehicle AI: hurt vehicles back into cover before turning for home."
   },
   {
    "tag": "#59",
    "text": "Vehicle AI: casemates turn onto targets; the Kettenkrad keeps out of fights."
   },
   {
    "tag": "#61",
    "text": "Infantry AI: squads leave mortar and artillery barrages."
   }
  ]
 },
 {
  "v": "0.3",
  "date": "2026-11-22 to 2026-11-25",
  "title": "Units finished, maps, new units",
  "about": "",
  "items": [
   {
    "tag": "#28",
    "text": "Units finished: markings, stowage, crew, German camouflage, infantry webbing and role marks."
   },
   {
    "tag": "#29",
    "text": "AI answers armour with anti-tank units and vehicles; half-dug positions can be finished."
   },
   {
    "tag": "#31",
    "text": "MGs pin, mortars range in, defences break apart piece by piece, bigger blasts."
   },
   {
    "tag": "#32",
    "text": "Squads leave a fighting position when no enemy is near (MGs still hold one by a point)."
   },
   {
    "tag": "#33",
    "text": "Aircraft and parachute models for later air call-ins."
   },
   {
    "tag": "#34",
    "text": "Aircraft propellers drawn as blurred discs."
   },
   {
    "tag": "#35",
    "text": "New Valle del Tevere layout; maps are data; map editor in the main menu."
   },
   {
    "tag": "#37",
    "text": "Units fight from their best range by a safe way; the jeep can capture; weapon profile pass."
   },
   {
    "tag": "#38",
    "text": "Resource caches, bunkers, howitzer emplacements, heavy tanks and new units (Scouts, Stuart, Pershing, Stoßtruppen, Panther, Tiger)."
   },
   {
    "tag": "#39",
    "text": "Grey blockouts for the nine units with no art."
   },
   {
    "tag": "#40",
    "text": "Nine new units in the game with their own art (Hellcat, dozer Sherman, Kettenkrad, 221, Marder III, Wirbelwind, Brummbär, Flak 30, Nebelwerfer)."
   }
  ]
 },
 {
  "v": "0.2",
  "date": "2026-11-20",
  "title": "Look, AI and rules",
  "about": "",
  "items": [
   {
    "tag": "#9",
    "text": "Main menu modes: Sandbox (10,000 of everything) and Watch AI."
   },
   {
    "tag": "#8",
    "text": "Any point can be captured; cut-off points pay no income and say so."
   },
   {
    "tag": "#10",
    "text": "AI builds vehicles, mixes its army and uses MGs and mortars."
   },
   {
    "tag": "#11",
    "text": "Vehicles no longer get trapped in narrow gaps."
   },
   {
    "tag": "#12",
    "text": "24 new and redone painted ground tiles; olive groves and craters use them."
   },
   {
    "tag": "#13",
    "text": "Farmhouse art in the game: six variants, damaged and ruined."
   },
   {
    "tag": "#16",
    "text": "Base building blockouts (review stage)."
   },
   {
    "tag": "#14",
    "text": "Painted materials on houses, cover, crates, buildings and units."
   },
   {
    "tag": "#17",
    "text": "Field defences and terrain art; fighting positions; AI uses cover."
   },
   {
    "tag": "#18",
    "text": "Published game ships the farmhouse and prop art."
   },
   {
    "tag": "#20",
    "text": "One check before merging (tools/ship.py), then merge and publish."
   },
   {
    "tag": "#21",
    "text": "Watch AI: fog switch and a foldable speed bar."
   },
   {
    "tag": "#23",
    "text": "Standing permission to push, merge after ship.py passes, and publish."
   },
   {
    "tag": "#24",
    "text": "Base buildings in the game, with construction and damaged stages."
   },
   {
    "tag": "#25",
    "text": "Queued orders, point-capture clicks, health in unit icons, smarter MGs and mortars, vehicle repair."
   },
   {
    "tag": "#26",
    "text": "Unit classes, weapon types and squad-owned weapons."
   },
   {
    "tag": "#27",
    "text": "Readable retreat and suppression, building pictures in the HUD, land past the map edge."
   }
  ]
 },
 {
  "v": "0.1",
  "date": "2026-11-18 to 2026-11-19",
  "title": "First playable",
  "about": "",
  "items": [
   {
    "tag": "start",
    "text": "70 American and German units, the pinned art engine and build tools; review sheets and model exports."
   },
   {
    "tag": "#1",
    "text": "Annotated Company of Heroes 3 HUD reference."
   },
   {
    "tag": "#2",
    "text": "HQ command card and Pioneer build boards."
   },
   {
    "tag": "#3",
    "text": "First playable browser build: skirmish against the AI; touch controls and a phone layout."
   },
   {
    "tag": "#4",
    "text": "Building placement fixes and a sweep of gameplay bugs."
   },
   {
    "tag": "#6",
    "text": "Controls, command response and pathing; smooth movement, main menu, squad fire lines, painted ground, retreat can't be called off."
   },
   {
    "tag": "#7",
    "text": "Farmhouse blockout; garrisons, breach and destructible houses; abandoned team weapons and vehicles can be recrewed; vehicle criticals; smoke; vaulting; terrain height; AI builder fixes."
   }
  ]
 }
];
if (typeof module !== 'undefined') module.exports = PATCH_NOTES;
