/* Game data: factions, buildings, squads, vehicles, weapons.

   Numbers come from Company of Heroes 3 game data as listed on coh3stats.com (patch 3.0.1) wherever our art has a
   CoH3 counterpart. Units marked `standIn` have no CoH3 counterpart in that slot; their numbers are estimates sized
   to the slot they fill. Distances are metres, times seconds, rates per minute unless named otherwise.

   Weapon profile arrays are [near, mid, far] at the distances in `rng`. Accuracy is multiplied by the target's
   target size (infantry 1, team weapons 1.33 to 1.45, vehicles 10 to 20), so the same rule serves rifles and tank guns.
   Suppression is per second of fire, as a fraction of a squad's full scale (pinned at 0.65). */

/* Unit classes and weapon types: see docs/plan/unit-classes.md for the design and where each rule comes from.
   Every squad has `cls` (infantry class) and every vehicle has `cls` (weight class); team weapons and emplacements get
   their own target class from their role (`targetClass`). Every weapon has a `type`; WEAPON_TYPES says which target
   classes it can engage and how well. CoH3 does this with each weapon's target-type table and each unit's own armour,
   target size and modifiers; the class rows below hold the modifiers that whole groups share. `kind` stays the low-level
   rule the combat code uses for how a shot travels (small arms roll a hit, shells explode, AT rolls penetration). */
const DATA = (() => {
  const W = {
    /* ---- small arms ---- */
    garand:   { name: 'M1 Garand', type: 'rifle', dmg: 12, acc: [.68, .615, .35], rng: [7, 25, 35], rpm: [28.2, 20.6, 16.5], pen: [1.5, 1, 1], supp: .006, moveAcc: .75, kind: 'small' },
    thompson: { name: 'Thompson', type: 'smg', dmg: 3, acc: [.56, .55, .37], rng: [7, 25, 35], rpm: [149, 93, 66], pen: [1, 1, 1], supp: .004, moveAcc: .85, kind: 'small' },
    bar:      { name: 'M1918 BAR', type: 'lmg', dmg: 5.25, acc: [.6, .46, .42], rng: [7, 17, 35], rpm: [159, 139, 123], pen: [1.75, 1.5, 1.33], supp: .04, moveAcc: .75, kind: 'small' },
    greaseGun:{ name: 'M3 Grease Gun', type: 'smg', dmg: 4, acc: [.456, .265, .17], rng: [7, 15, 35], rpm: [220, 114, 30], pen: [1, 1, 1], supp: .004, moveAcc: .8, kind: 'small' },
    carbine:  { name: 'M1 Carbine', type: 'rifle', dmg: 10, acc: [.8, .6, .3], rng: [7, 20, 35], rpm: [33.2, 20.7, 15.1], pen: [1.5, 1, 1], supp: .004, moveAcc: .75, kind: 'small' },
    kar98:    { name: 'Kar98k', type: 'rifle', dmg: 14, acc: [.75, .69, .68], rng: [7, 25, 35], rpm: [17.6, 13.7, 13], pen: [1.5, 1, 1], supp: .006, moveAcc: .5, kind: 'small' },
    mp40:     { name: 'MP40', type: 'smg', dmg: 4, acc: [.495, .385, .15], rng: [7, 25, 35], rpm: [212, 165, 40], pen: [1, 1, 1], supp: .004, moveAcc: .8, kind: 'small' },
    mp44:     { name: 'StG 44', type: 'assault', dmg: 5, acc: [.75, .65, .3], rng: [7, 25, 35], rpm: [149, 122, 58], pen: [1, 1, 1], supp: .006, moveAcc: .75, kind: 'small' },
    mg42lmg:  { name: 'MG 42 LMG', type: 'lmg', dmg: 5, acc: [.55, .45, .38], rng: [7, 20, 35], rpm: [300, 250, 200], pen: [1.75, 1.5, 1.33], supp: .05, moveAcc: .5, kind: 'small' },
    springfield: { name: 'M1903 Springfield', type: 'sniper', dmg: 110, acc: [2, 2, 2], rng: [0, 25, 50], rpm: [7.25, 7.25, 7.25], pen: [1, 1, 1], supp: 0, aim: 1.625, noVehicles: true, kind: 'sniper' },
    g43:      { name: 'G43 scoped', type: 'sniper', dmg: 110, acc: [2, 2, 2], rng: [0, 25, 50], rpm: [7.05, 7.05, 7.05], pen: [1, 1, 1], supp: 0, aim: 1.625, noVehicles: true, kind: 'sniper' },
    garandScout: { name: 'M1 Garand (scout)', type: 'rifle', dmg: 12, acc: [.813, .775, .65], rng: [7, 25, 35], rpm: [20.63, 17.05, 16.6], pen: [1.5, 1, 1], supp: .006, moveAcc: .75, kind: 'small' },
    g43rifle: { name: 'G43', type: 'rifle', dmg: 13, acc: [.77, .74, .704], rng: [7, 25, 35], rpm: [36.36, 36.36, 36.36], pen: [1.5, 1, 1], supp: .006, moveAcc: .5, kind: 'small' },
    mg42stoss:{ name: 'MG 42 LMG', type: 'lmg', dmg: 3.5, acc: [.528, .517, .484], rng: [7, 20, 35], rpm: [534.72, 534.72, 430.45], pen: [1.75, 1.5, 1.33], supp: .05, moveAcc: .5, kind: 'small' },
    flamer:   { name: 'Flamethrower', type: 'flamer', dmg: 2, acc: [1, 1, 1], rng: [0, 10, 20], rpm: [142, 142, 142], pen: [2.5, 2.5, 2.5], supp: .05, ignoresCover: true, kind: 'flame' },
    /* ---- machine guns ---- */
    m1919:    { name: '.30 cal M1919', type: 'hmg', dmg: 5, acc: [.748, .518, .396], rng: [10, 30, 45], rpm: [574, 402, 297], pen: [2.5, 2.25, 1.75], supp: .143, suppFar: .074, suppRadius: 15, setup: 3.5, teardown: 3, arc: 95, kind: 'mg' },
    /* the M1919 team's M2HB conversion (coh3stats 3.0.x, hmg_50cal_us). In CoH3 its rounds always go through light vehicles
       at 35% damage; here they roll penetration like every other gun */
    m2hbTeam: { name: 'M2HB .50 cal', type: 'hmg', dmg: 8, acc: [.6, .45, .374], rng: [10, 30, 45], rpm: [574, 402, 297], pen: [7.5, 5, 2.5], supp: .239, suppFar: .124, suppRadius: 15, setup: 3.5, teardown: 3, arc: 95, kind: 'mg', standIn: 'no special rule against light vehicles' },
    mg42:     { name: 'MG 42', type: 'hmg', dmg: 4, acc: [.702, .506, .283], rng: [10, 25, 45], rpm: [890, 741, 630], pen: [2.25, 1.75, 1.6], supp: .171, suppFar: .121, suppRadius: 17.5, setup: 3.5, teardown: 3.16, arc: 110, kind: 'mg' },
    mg42bunker: { name: 'MG 42 (bunker)', type: 'hmg', dmg: 4, acc: [.702, .506, .283], rng: [10, 25, 45], rpm: [890, 741, 630], pen: [2.25, 1.75, 1.6], supp: .171, suppFar: .121, suppRadius: 17.5, setup: .1, teardown: .1, arc: 90, kind: 'mg', standIn: 'the MG 42 team profile; CoH3 lists the bunker gun as forward-arc only' },
    coax30:   { name: '.30 cal coaxial', type: 'vehicle_mg', dmg: 4, acc: [.7, .5, .45], rng: [7, 20, 35], rpm: [271, 235, 201], pen: [1, 1, 1], supp: .03, kind: 'small' },
    hull30:   { name: '.30 cal hull MG', type: 'vehicle_mg', dmg: 4, acc: [.7, .5, .45], rng: [7, 20, 35], rpm: [278, 257, 227], pen: [1, 1, 1], supp: .03, arc: 60, kind: 'small' },
    mg34hull: { name: 'MG 34 hull', type: 'vehicle_mg', dmg: 3, acc: [.35, .25, .10], rng: [7, 20, 35], rpm: [522, 450, 394], pen: [1, 1, 1], supp: .03, arc: 60, kind: 'small' },
    mg34coax: { name: 'MG 34 coaxial', type: 'vehicle_mg', dmg: 3, acc: [.6, .5, .4], rng: [7, 20, 35], rpm: [522, 450, 394], pen: [1, 1, 1], supp: .03, kind: 'small' },
    m8coax:   { name: '.30 cal coaxial', type: 'vehicle_mg', dmg: 4, acc: [.59, .46, .24], rng: [7, 20, 35], rpm: [271, 235, 201], pen: [1, 1, 1], supp: .03, kind: 'small' },
    m2hb:     { name: 'M2HB .50 cal', type: 'vehicle_mg', dmg: 9, acc: [.55, .45, .35], rng: [7, 20, 35], rpm: [209, 209, 209], pen: [4, 3, 2], supp: .05, kind: 'small' },
    jeep30:   { name: '.30 cal', type: 'vehicle_mg', dmg: 4.5, acc: [.54, .435, .396], rng: [7, 20, 35], rpm: [362, 279, 254], pen: [2.25, 2.15, 2], supp: .04, kind: 'small' },
    mg42ht:   { name: 'MG 42', type: 'vehicle_mg', dmg: 5, acc: [.51, .36, .31], rng: [7, 20, 35], rpm: [431, 414, 414], pen: [1, 1, 1], supp: .05, kind: 'small' },
    mg34car:  { name: 'MG 34', type: 'vehicle_mg', dmg: 3.6, acc: [.66, .55, .4], accNote: 'standIn 2026-11-24: falls off with range like every other MG (was .63/.66/.70, which made the scout car better than Grenadiers at 35 m)', rng: [7, 20, 35], rpm: [590, 520, 480], pen: [2, 1.75, 1.5], supp: .05, kind: 'small' },
    mg34bike: { name: 'MG 34', type: 'vehicle_mg', dmg: 3.6, acc: [.5, .4, .3], rng: [7, 20, 30], rpm: [500, 450, 400], pen: [2, 1.75, 1.5], supp: .04, arc: 70, kind: 'small', standIn: true },
    /* ---- anti-tank ---- */
    bazooka:  { name: 'M1A1 Bazooka', type: 'launcher', dmg: 60, acc: [.067, .05, .0363], rng: [10, 22.5, 35], rpm: [12.65, 12.31, 11.76], pen: [200, 125, 110], kind: 'at' },
    schreck:  { name: 'RPzB 54 Panzerschreck', type: 'launcher', dmg: 160, acc: [.067, .05, .0363], rng: [10, 22.5, 35], rpm: [11.3, 9.9, 9.5], pen: [300, 180, 130], kind: 'at' },
    gun57:    { name: '57 mm M1', type: 'at_gun', dmg: 160, acc: [.067, .05, .0463], rng: [15, 35, 60], rpm: [12, 12, 11.7], pen: [300, 150, 120], arc: 66, setup: 2.5, teardown: 1.75, kind: 'at', aoe: 1 },
    pak40:    { name: '7.5 cm Pak 40', type: 'at_gun', dmg: 160, acc: [.075, .05, .0463], rng: [15, 35, 60], rpm: [11.43, 11.43, 11.16], pen: [380, 260, 130], arc: 66, setup: 2.5, teardown: 1.75, kind: 'at', aoe: 1 },
    /* ---- vehicle guns ---- */
    sherman75:{ name: '75 mm M3', type: 'tank_gun', dmg: 120, acc: [.075, .0475, .04], rng: [15, 27.5, 40], rpm: [10, 10, 10], pen: [135, 123, 110], kind: 'cannon', aoe: 3.2, turret: true, aoeNote: 'standIn 2026-11-24: bigger HE burst (was 2.5) so the Sherman is the anti-infantry tank and the Panzer IV the anti-armour one' },
    pz4_75:   { name: '7.5 cm KwK 40', type: 'tank_gun', dmg: 120, acc: [.075, .0475, .045], rng: [15, 27.5, 40], rpm: [12, 12, 12], pen: [200, 170, 140], kind: 'cannon', aoe: 2.5, turret: true },
    stug75:   { name: '7.5 cm StuK 40', type: 'tank_gun', dmg: 120, acc: [.1, .05, .04], rng: [15, 27.5, 40], rpm: [13.33, 13.33, 13.33], pen: [250, 200, 180], kind: 'cannon', aoe: 2.5, arc: 24 },
    m8_37:    { name: '37 mm M6', type: 'tank_gun', dmg: 80, acc: [.075, .0475, .035], rng: [10, 25, 40], rpm: [13.15, 13.15, 13.15], pen: [55, 45, 40], kind: 'cannon', aoe: 1.5, turret: true },
    chaffee75:{ name: '75 mm M6', type: 'tank_gun', dmg: 120, acc: [.1, .05, .04], rng: [15, 27.5, 40], rpm: [12.63, 12.63, 12.63], pen: [120, 108, 95], kind: 'cannon', aoe: 1.8, turret: true, aoeNote: 'standIn 2026-11-24: smaller burst (was 2.5) so the Chaffee hunts light vehicles and the Sherman is the infantry killer' },
    m10_76:   { name: '3-inch M7', type: 'tank_gun', dmg: 160, acc: [.075, .05, .045], rng: [15, 30, 50], rpm: [10, 10, 10], pen: [200, 180, 160], kind: 'cannon', aoe: 1.5, turret: true, standIn: true },
    stuart37: { name: '37 mm M6', type: 'tank_gun', dmg: 80, acc: [.075, .0475, .035], rng: [10, 25, 40], rpm: [14, 14, 14], pen: [70, 60, 50], kind: 'cannon', aoe: 1.5, turret: true, standIn: true },
    m26_90:   { name: '90 mm M3', type: 'tank_gun', dmg: 160, acc: [.1, .05, .04], rng: [15, 27.5, 45], rpm: [11.5, 11.5, 11.5], pen: [290, 250, 210], kind: 'cannon', aoe: 2.2, turret: true, standIn: true },
    panther75:{ name: '7.5 cm KwK 42', type: 'tank_gun', dmg: 160, acc: [.1, .05, .04], rng: [0, 20, 40], rpm: [13.71, 13.71, 13.71], pen: [300, 250, 220], kind: 'cannon', aoe: 1.5, turret: true },
    tiger88:  { name: '8.8 cm KwK 36', type: 'tank_gun', dmg: 240, acc: [.075, .0475, .035], rng: [0, 22.5, 45], rpm: [9.23, 9.23, 9.23], pen: [300, 250, 220], kind: 'cannon', aoe: 3, turret: true, aoeNote: 'standIn: CoH3 lists scatter, not a blast radius; the 88 HE round sized between the Sherman and the Panzer IV' },
    /* CoH3 numbers (coh3stats.com, patch 3.0.x) for the units added with their own art on 2026-11-24. Burst weapons are
       given their rate over a whole burst-and-pause cycle (`duty`). Blast radii are stand-ins: CoH3 lists scatter. */
    hellcat76:{ name: '76 mm M1A2', type: 'tank_gun', dmg: 160, acc: [.1, .055, .045], rng: [10, 30, 45], rpm: [9.23, 9.23, 9.23], pen: [310, 250, 220], kind: 'cannon', aoe: 1.5, turret: true },
    dozer105: { name: '105 mm M4 howitzer', type: 'tank_gun', dmg: 120, acc: [.075, .05, .04], rng: [0, 17.5, 35], rpm: [8.89, 8.89, 8.89], pen: [35, 35, 35], kind: 'cannon', aoe: 4, turret: true, standIn: 'accuracy and blast radius (CoH3 lists neither)' },
    marder76: { name: '7.5 cm Pak 40/3', type: 'tank_gun', dmg: 160, acc: [.1, .055, .04], rng: [10, 30, 50], rpm: [10.91, 10.91, 10.91], pen: [300, 250, 220], kind: 'cannon', aoe: 1, arc: 20 },
    wirbel20: { name: '2 cm Flakvierling 38', type: 'autocannon', dmg: 5, acc: [.55, .5, .4255], rng: [10, 20, 40], rpm: [320, 290, 220], pen: [16, 14, 12], supp: .02, kind: 'small', turret: true, duty: 'CoH3 469/446/402 rpm in 3-3.75 s bursts with 1.75-2.5 s pauses', standIn: 'suppression' },
    brumm150: { name: '15 cm StuH 43', type: 'tank_gun', dmg: 160, acc: [.1, .06, .04], rng: [3, 19, 35], rpm: [8.14, 8.14, 8.14], pen: [80, 80, 80], kind: 'cannon', aoe: 5, arc: 24, standIn: 'accuracy and blast radius (CoH3 lists neither)' },
    flak30gun:{ name: '2 cm Flak 30', type: 'autocannon', dmg: 16, acc: [.61, .51, .36], rng: [0, 25, 50], rpm: [80, 80, 80], pen: [30, 26, 22], supp: .03, arc: 60, setup: 2.25, teardown: 1.75, kind: 'mg', duty: 'CoH3 131.75 rpm in 2.25 s bursts with 1.44 s pauses', standIn: 'suppression (CoH3: only with its Suppressing Fire ability)' },
    nebel150: { name: '15 cm Nebelwerfer', type: 'mortar', dmg: 80, pen: [35, 35, 35], rng: [60, 110, 160], rpm: [28.24, 28.24, 28.24], minRange: 60, flight: 4.5, setup: 2.4, teardown: 1.9, kind: 'indirect', aoe: 4, scatter: [7, 11, 15], noAuto: true, standIn: 'blast radius and scatter (CoH3 lists scatter areas up to 105 x 20 m)' },
    pz2_20:   { name: '2 cm KwK 30', type: 'autocannon', dmg: 18, acc: [.06, .045, .035], rng: [10, 25, 40], rpm: [60, 60, 60], pen: [45, 35, 28], kind: 'cannon', aoe: .8, turret: true, standIn: true },
    /* ---- indirect ---- */
    mortar81: { name: '81 mm mortar', type: 'mortar', dmg: 100, pen: [20, 20, 20], rng: [25, 40, 90], rpm: [5.58, 5.58, 5.58], minRange: 25, setup: 2.4, teardown: 1.9, flight: 3.125, kind: 'indirect', aoe: 3, scatter: [3, 6, 13] },
    mortar60: { name: '60 mm M2 mortar', type: 'mortar', dmg: 80, pen: [15, 15, 15], rng: [20, 35, 80], rpm: [7, 7, 7], minRange: 20, setup: 2.4, teardown: 1.9, flight: 2.8, kind: 'indirect', aoe: 2.6, scatter: [3, 6, 12], standIn: true },
    /* 105 mm field howitzers in emplacements: barrage only (CoH3: "Must barrage to attack"). noAuto: never picks its own
       targets. Damage and range are stand-ins sized to a 200 m map (CoH3 lists a 110 m auto-fire range for the US gun). */
    how105us: { name: '105 mm M2A1', type: 'howitzer', dmg: 160, pen: [40, 40, 40], rng: [30, 90, 150], rpm: [6, 6, 6], minRange: 30, flight: 4.5, kind: 'indirect', aoe: 4.5, scatter: [6, 10, 16], noAuto: true, standIn: 'damage, blast, scatter, range' },
    how105de: { name: '10.5 cm leFH 18', type: 'howitzer', dmg: 160, pen: [40, 40, 40], rng: [30, 90, 150], rpm: [6, 6, 6], minRange: 30, flight: 4.5, kind: 'indirect', aoe: 4.5, scatter: [6, 10, 16], noAuto: true, standIn: 'damage, blast, scatter, range' },
    grw34:    { name: '8 cm GrW 34', type: 'mortar', dmg: 100, pen: [20, 20, 20], rng: [25, 40, 90], rpm: [5.58, 5.58, 5.58], minRange: 25, setup: 2.4, teardown: 1.9, flight: 3.125, kind: 'indirect', aoe: 3, scatter: [3, 6, 13] },
  };

  /* Class rules. Numbers marked standIn are this game's estimates; the rest follow CoH3 or the series (see the doc).
     suppTaken: suppression received. pickUp: may pick up dropped weapons. crush: cover kinds a vehicle flattens by
     driving over it (a `soft` vehicle, thin-skinned, only crushes wire whatever its class). critMin: smallest hit that can cause a critical; critK: chance multiplier for criticals.
     explTaken: blast damage received (shells, grenades, mines). */
  const CLASSES = {
    infantry: {
      light:  { name: 'Light infantry', about: 'Support troops: builders and scouts. Lightly equipped.', suppTaken: 1, explTaken: 1, pickUp: true },
      medium: { name: 'Line infantry', about: 'Mainline rifle and anti-tank squads.', suppTaken: 1, explTaken: 1, pickUp: true },
      elite:  { name: 'Elite infantry', about: 'Veteran or specialist troops. Harder to pin down.', suppTaken: .8, explTaken: 1, pickUp: true, standIn: 'suppTaken' },
    },
    /* derived from the unit, not set in its data: crewWeapon squads are `team`, emplaced ones `emplacement` */
    target: {
      team:        { name: 'Team weapon', about: 'A crew serving a gun. Shrugs off half the suppression; the crew can\'t pick up other weapons.', suppTaken: .5, explTaken: 1, pickUp: false },
      emplacement: { name: 'Emplacement', about: 'A fixed gun in a pit or bunker. Can\'t be suppressed; small arms barely mark it.', suppTaken: 0, explTaken: 1, pickUp: false },
    },
    vehicle: {
      ultralight: { name: 'Ultra-light vehicle', about: 'Unarmoured: jeeps, motorcycles. All small arms hurt them.', crush: ['wire'], critMin: 12, critK: 1 },
      light:      { name: 'Light vehicle', about: 'Lightly armoured: half-tracks, scout and armoured cars, light tanks. Machine guns hurt them.', crush: ['wire', 'sandbags', 'hedge'], critMin: 12, critK: 1 },
      medium:     { name: 'Medium vehicle', about: 'Medium tanks, assault guns and tank destroyers. Small arms can\'t hurt them.', crush: ['wire', 'sandbags', 'hedge'], critMin: 30, critK: 1 },
      heavy:      { name: 'Heavy vehicle', about: 'Heavy tanks. Fewer criticals.', crush: ['wire', 'sandbags', 'hedge'], critMin: 30, critK: .75, standIn: 'critK' },
    },
  };

  /* Weapon types (CoH3 target-type tables, grouped). vehicles: the heaviest vehicle class the weapon engages on its own
     (null: none); within that it still needs a real chance to go through (pen / front armour >= minPen) to bother.
     infantry: false if it never picks infantry by itself. vs: multipliers by target class: acc, dmg, supp. */
  const SMALL_VS = { emplacement: { dmg: .25 } };   // standIn: small arms barely mark a gun pit or bunker
  const WEAPON_TYPES = {
    rifle:      { name: 'Rifle', vehicles: 'light', infantry: true, vs: SMALL_VS },
    smg:        { name: 'Submachine gun', vehicles: 'light', infantry: true, vs: SMALL_VS },
    assault:    { name: 'Assault rifle', vehicles: 'light', infantry: true, vs: SMALL_VS },
    lmg:        { name: 'Light machine gun', vehicles: 'light', infantry: true, vs: SMALL_VS },
    sniper:     { name: 'Sniper rifle', vehicles: null, infantry: true, vs: SMALL_VS },
    flamer:     { name: 'Flamethrower', vehicles: 'light', infantry: true },
    hmg:        { name: 'Heavy machine gun', vehicles: 'light', infantry: true, vs: SMALL_VS },
    vehicle_mg: { name: 'Vehicle machine gun', vehicles: 'light', infantry: true, vs: SMALL_VS },
    autocannon: { name: 'Autocannon', vehicles: 'medium', infantry: true, vs: SMALL_VS },
    launcher:   { name: 'Rocket launcher', vehicles: 'heavy', infantry: false, vs: { infantry: { acc: .2 } } },
    at_gun:     { name: 'Anti-tank gun', vehicles: 'heavy', infantry: false, vs: { infantry: { acc: .3 } } },
    tank_gun:   { name: 'Tank gun', vehicles: 'heavy', infantry: true },
    mortar:     { name: 'Mortar', vehicles: 'heavy', infantry: true },
    howitzer:   { name: 'Howitzer', vehicles: 'heavy', infantry: true },
  };
  const VEHICLE_ORDER = ['ultralight', 'light', 'medium', 'heavy'];
  const MIN_PEN = .1;   // standIn: a small-arms weapon ignores a vehicle it would go through less than one shot in ten
  /* the target class of a unit: infantry light / medium / elite, team, emplacement, or a vehicle class */
  function targetClass(e) {
    const d = e.def || e;
    if (e.type === 'vehicle' || d.armor) return d.cls;
    if (d.emplaced) return 'emplacement';
    if (d.crewWeapon) return 'team';
    return d.cls;
  }
  function classRules(e) {
    const c = targetClass(e);
    if (e.type === 'vehicle' || (e.def || e).armor) return CLASSES.vehicle[c] || {};
    return CLASSES.target[c] || CLASSES.infantry[c] || {};
  }
  /* a weapon type's modifier against a target ('acc', 'dmg' or 'supp'); `infantry` in vs covers every infantry class */
  function typeVs(w, e, key) {
    const T = WEAPON_TYPES[w.type], vs = T && T.vs; if (!vs) return 1;
    const c = targetClass(e), row = vs[c] || (!(e.type === 'vehicle' || (e.def || e).armor) && c !== 'emplacement' ? vs.infantry : null);
    return row && row[key] != null ? row[key] : 1;
  }
  /* may this weapon engage this vehicle on its own: its type reaches that class and it can realistically go through */
  function reachesVehicle(w, v, pen) {
    const T = WEAPON_TYPES[w.type]; if (!T || !T.vehicles || w.noVehicles) return false;
    if (VEHICLE_ORDER.indexOf(v.def.cls) > VEHICLE_ORDER.indexOf(T.vehicles)) return false;
    if (w.kind !== 'small' && w.kind !== 'mg' && w.kind !== 'flame') return true;
    return (pen != null ? pen : w.pen[0]) / (v.def.armor[0] || 1) >= MIN_PEN;
  }

  /* Squads. models: one entry per soldier, in the order they die last-first (the leader is first). `sprite` keys are
     art keys without the side prefix. Crew weapons name their deployed weapon sprite and crew layout key. */
  /* Hazard Removal Package (CoH3, US Engineers and Pioneers; coh3stats.com): 30 mu, 10 s. Mine detection out to 35 m,
     the Defuse Mine ability (range 2) and +4 health a second on repairs. Defusing takes `defuse` s (stand-in). */
  const SWEEPER = { id: 'sweeper', name: 'Hazard Removal Package', cost: { mu: 30 }, time: 10, sweeper: { detect: 35, defuse: 4, repair: 4, auto: 12 }, standIn: 'defuse time; auto: how far an idle sweeper walks to defuse a mine it found' };

  const SQUADS = {
    us_engineers: { name: 'Engineer Squad', side: 'us', cls: 'light', role: 'Support Infantry / Repair / Defense Builder', glyph: 'wrench',
      cost: { mp: 180 }, pop: 4, time: 25, upkeep: 4, reinforce: 24, hp: 100, speed: 3.6, sight: 35, capture: 1,
      models: ['sapper', 'sapper', 'sapper', 'sapper'], weapons: ['greaseGun', 'greaseGun', 'greaseGun', 'greaseGun'],
      vet: [600, 1800, 3600], builder: true, repair: 8,
      upgrades: [{ id: 'flame', name: 'M2 Flamethrower', cost: { mu: 50 }, time: 20, swap: { index: 1, sprite: 'flamethrower', weapon: 'flamer' } }, SWEEPER],
      mines: ['us_m1', 'us_m6'], abilities: ['satchel'] },
    us_scouts: { name: 'Scout Squad', side: 'us', cls: 'light', role: 'Recon Infantry / Fast capture', glyph: 'rifle',
      cost: { mp: 160 }, pop: 4, time: 30, upkeep: 3, reinforce: 28, hp: 85, speed: 3.6, sight: 45, capture: 1.5,
      models: ['leader', 'rifleman', 'rifleman'], weapons: ['garandScout', 'garandScout', 'garandScout'],
      vet: [600, 1800, 3600], vetBonus: [{ rAcc: .9 }, { acc: 1.1 }, { hp: 20, acc: 1.1 }],
      abilities: ['smokeGrenade'] },
    us_riflemen: { name: 'Riflemen Squad', side: 'us', cls: 'medium', role: 'Mainline Infantry / Anti-infantry', glyph: 'rifle',
      cost: { mp: 270 }, pop: 8, time: 20, upkeep: 12, reinforce: 30, hp: 95, speed: 3.6, sight: 35, capture: 1.25,
      models: ['leader', 'rifleman', 'rifleman', 'rifleman', 'rifleman', 'rifleman'], weapons: ['thompson', 'garand', 'garand', 'garand', 'garand', 'garand'],
      vet: [900, 2700, 5400], vetBonus: [{ rAcc: .9 }, { acc: 1.25, rof: 1.1 }, { hp: 15, rAcc: .8, rof: 1.25 }],
      // standIn 2026-11-24: Garand more accurate close (CoH3 .68 / .615 near / mid) so Riflemen win a close fight with Grenadiers and lose a long one
      weaponStats: { garand: { acc: [.8, .64, .35] } },
      upgrades: [{ id: 'bar', name: 'M1918 BAR', cost: { mu: 60 }, time: 30, swap: { index: 1, sprite: 'lmg', weapon: 'bar' } }],
      abilities: ['fragGrenade', 'breach', 'smokeGrenade', 'stickyBomb'] },
    us_mortar: { name: 'M2 Mortar Team', side: 'us', cls: 'light', role: 'Team Weapon / Light Artillery', glyph: 'mortar', standIn: 'CoH3 fields the 81 mm M1 (its numbers are used since patch 1.0); our art is the 60 mm M2',
      cost: { mp: 240 }, pop: 7, time: 25, upkeep: 7.2, reinforce: 28, hp: 80, speed: 3.6, sight: 35, targetSize: 1.33,
      models: ['tube_carrier', 'baseplate_carrier', 'rifleman', 'rifleman'], weapons: ['mortar81', null, 'carbine', 'carbine'],   // patch 1.0: CoH3's 81 mm M1 numbers (the 60 mm stand-in was outranged by the GrW 34)
      crewWeapon: 'mortar', vet: [400, 1200, 2400], abilities: ['barrage', 'smokeBarrage'] },
    us_hmg: { name: 'M1919 Machine Gun Team', side: 'us', cls: 'light', role: 'Team Weapon / Suppression', glyph: 'mg',
      cost: { mp: 240 }, pop: 7, time: 25, upkeep: 7, reinforce: 28, hp: 90, speed: 3.6, sight: 35, targetSize: 1.45,
      models: ['mg_carrier', 'tripod_carrier', 'rifleman', 'rifleman'], weapons: ['m1919', null, 'carbine', 'carbine'],
      crewWeapon: 'tripod_mg', setupRAcc: .8, vet: [700, 2100, 4200],
      // CoH3: 60 mu, 30 s. `gun` replaces the crew weapon; the M1919 art stays (standIn)
      upgrades: [{ id: 'm2hb', name: 'M2HB .50 cal Conversion', cost: { mu: 60 }, time: 30, gun: 'm2hbTeam', about: 'Swaps the .30 cal for the heavier .50: more damage and suppression.' }] },
    us_bazooka: { name: 'Bazooka Squad', side: 'us', cls: 'medium', role: 'Support Infantry / Anti-vehicle', glyph: 'rocket',
      cost: { mp: 250 }, pop: 7, time: 25, upkeep: 8.5, reinforce: 28, hp: 95, speed: 3.6, sight: 35,
      models: ['rocket_gunner', 'rifleman', 'rifleman', 'rifleman'], weapons: ['bazooka', 'carbine', 'carbine', 'carbine'],
      vet: [1000, 3000, 6000] },
    us_sniper: { name: 'Sniper', side: 'us', cls: 'elite', role: 'Infantry / Long-range anti-infantry', glyph: 'sniper',
      cost: { mp: 320 }, pop: 8, time: 30, upkeep: 14, reinforce: 160, hp: 100, speed: 3.6, sight: 42.5, targetSize: 1.33, capture: 1.33,
      models: ['sniper'], weapons: ['springfield'], vet: [900, 2700, 5400], camoInCover: true },
    us_at_gun: { name: 'M1 Anti-tank Gun Team', side: 'us', cls: 'light', role: 'Team Weapon / Anti-vehicle', glyph: 'atgun',
      cost: { mp: 270 }, pop: 8, time: 45, upkeep: 8, reinforce: 29, hp: 90, speed: 3.6, sight: 35, targetSize: 1.33,
      models: ['pusher', 'pusher', 'rifleman', 'rifleman'], weapons: ['gun57', null, 'carbine', 'carbine'],
      crewWeapon: 'anti_tank_gun', towed: true, vet: [1100, 3300, 6600] },

    de_pioneers: { name: 'Pioneer Squad', side: 'de', cls: 'light', role: 'Support Infantry / Repair / Defense Builder', glyph: 'wrench',
      cost: { mp: 125 }, pop: 4, time: 18, upkeep: 4.2, reinforce: 22, hp: 95, speed: 3.6, sight: 42, capture: 1,
      models: ['sapper', 'sapper', 'sapper'], weapons: ['mp40', 'mp40', 'mp40'],
      vet: [500, 1500, 3000], builder: true, repair: 8,
      upgrades: [{ id: 'flame', name: 'Flammenwerfer 35', cost: { mu: 50 }, time: 30, swap: { index: 1, sprite: 'flamethrower', weapon: 'flamer' } }, SWEEPER],
      mines: ['de_schu', 'de_teller'], abilities: [] },
    de_grenadiers: { name: 'Grenadier Squad', side: 'de', cls: 'medium', role: 'Mainline Infantry / Long-range anti-infantry', glyph: 'rifle',
      cost: { mp: 250 }, pop: 7, time: 20.4, upkeep: 10.5, reinforce: 25, hp: 80, speed: 3.6, sight: 35, capture: 1.25,
      models: ['leader', 'rifleman', 'rifleman', 'rifleman', 'rifleman', 'rifleman'], weapons: ['mp40', 'kar98', 'kar98', 'kar98', 'kar98', 'kar98'],
      vet: [750, 2250, 4500], vetBonus: [{ rAcc: .9 }, { acc: 1.25 }, { hp: 20, acc: 1.15 }],
      upgrades: [{ id: 'lmg', name: 'MG 42 Light Machine Gun', cost: { mu: 60 }, time: 30, swap: { index: 1, sprite: 'lmg', weapon: 'mg42lmg' } }],
      abilities: ['stickGrenade', 'breach', 'smokeGrenade', 'panzerfaust'] },
    de_hmg: { name: 'MG 42 Machine Gun Team', side: 'de', cls: 'light', role: 'Team Weapon / Suppression', glyph: 'mg',
      cost: { mp: 240 }, pop: 7, time: 20, upkeep: 7, reinforce: 28, hp: 90, speed: 3.6, sight: 35, targetSize: 1.45,
      models: ['mg_carrier', 'tripod_carrier', 'rifleman', 'rifleman'], weapons: ['mg42', null, 'mp40', 'mp40'],
      crewWeapon: 'tripod_mg', setupRAcc: .8, vet: [700, 2100, 4200] },
    de_mortar: { name: 'GrW 34 Mortar Team', side: 'de', cls: 'light', role: 'Team Weapon / Light Artillery', glyph: 'mortar',
      cost: { mp: 240 }, pop: 7, time: 25, upkeep: 7.2, reinforce: 28, hp: 80, speed: 3.6, sight: 35, targetSize: 1.33,
      models: ['tube_carrier', 'baseplate_carrier', 'rifleman', 'rifleman'], weapons: ['grw34', null, 'mp40', 'mp40'],
      crewWeapon: 'mortar', vet: [400, 1200, 2400], abilities: ['barrage', 'smokeBarrage'] },
    de_sniper: { name: 'Sniper', side: 'de', cls: 'elite', role: 'Infantry / Long-range anti-infantry', glyph: 'sniper',
      cost: { mp: 320 }, pop: 8, time: 30, upkeep: 14, reinforce: 160, hp: 100, speed: 3.6, sight: 42.5, targetSize: 1.33, capture: 1.33,
      models: ['sniper'], weapons: ['g43'], vet: [1200, 3600, 7200], camoInCover: true },
    de_schreck: { name: 'Panzerschreck Squad', side: 'de', cls: 'medium', role: 'Support Infantry / Anti-vehicle', glyph: 'rocket', standIn: 'fills the Jäger slot of the Luftwaffe Kompanie',
      cost: { mp: 260 }, pop: 7, time: 25, upkeep: 8.5, reinforce: 28, hp: 90, speed: 3.6, sight: 35,
      models: ['rocket_gunner', 'rifleman', 'rifleman', 'rifleman'], weapons: ['schreck', 'kar98', 'kar98', 'kar98'],
      vet: [1000, 3000, 6000] },
    de_panzergrenadiers: { name: 'Panzergrenadier Squad', side: 'de', cls: 'elite', role: 'Advanced Infantry / Anti-infantry', glyph: 'elite',
      cost: { mp: 340 }, pop: 8, time: 30, upkeep: 12, reinforce: 32.4, hp: 115, speed: 3.6, sight: 35, capture: 1.5,
      models: ['assault_trooper', 'assault_trooper', 'assault_trooper', 'assault_trooper', 'assault_trooper'], weapons: ['mp44', 'mp44', 'mp44', 'mp44', 'mp44'],
      vet: [1000, 3000, 6000], vetBonus: [{ rAcc: .85 }, { rAcc: .85, rof: 1.25 }, { hp: 15, acc: 1.3 }], abilities: ['bundledGrenade', 'breach'] },
    de_stoss: { name: 'Stoßtruppen Squad', side: 'de', cls: 'elite', role: 'Elite Infantry / Anti-infantry', glyph: 'elite',
      cost: { mp: 380 }, pop: 9, time: 30, upkeep: 13.5, reinforce: 44.1, hp: 120, speed: 3.6, sight: 35, capture: 1, dmgTaken: .85,
      models: ['assault_trooper', 'assault_trooper', 'assault_trooper', 'lmg'], weapons: ['g43rifle', 'g43rifle', 'g43rifle', 'mg42stoss'],
      vet: [1200, 3600, 7200], vetBonus: [{ rof: 1.25 }, { acc: 1.2, rAcc: .8 }, { hp: 20, acc: 1.25 }], abilities: ['stickGrenade', 'smokeGrenade'] },
    de_flak30: { name: 'Flak 30 Anti-aircraft Gun Team', side: 'de', cls: 'light', role: 'Team Weapon / Anti-infantry / Anti-light vehicle', glyph: 'flak',
      cost: { mp: 280 }, pop: 6, time: 40, upkeep: 6, reinforce: 28, hp: 100, speed: 3.6, sight: 35, targetSize: 1.33,
      models: ['pusher', 'pusher', 'rifleman', 'rifleman', 'rifleman'], weapons: ['flak30gun', null, 'kar98', 'kar98', 'kar98'],
      crewWeapon: 'anti_aircraft_gun', towed: true, vet: [1000, 3000, 6000] },
    de_nebel: { name: 'Nebelwerfer 42 Rocket Launcher Team', side: 'de', cls: 'light', role: 'Team Weapon / Rocket Artillery (barrage only)', glyph: 'nebel',
      cost: { mp: 340 }, pop: 9, time: 45, upkeep: 9, reinforce: 28, hp: 80, speed: 3.6, sight: 35, targetSize: 1.33,
      models: ['pusher', 'pusher', 'rifleman', 'rifleman'], weapons: ['nebel150', null, 'mp40', 'mp40'],
      crewWeapon: 'rocket_launcher', towed: true, vet: [1300, 3900, 7800], abilities: ['nebelBarrage'] },
    de_at_gun: { name: 'Pak 40 Anti-tank Gun Team', side: 'de', cls: 'light', role: 'Team Weapon / Anti-vehicle', glyph: 'atgun',
      cost: { mp: 280 }, pop: 8, time: 45, upkeep: 8, reinforce: 29, hp: 90, speed: 3.6, sight: 35, targetSize: 1.33,
      models: ['pusher', 'pusher', 'rifleman', 'rifleman'], weapons: ['pak40', null, 'mp40', 'mp40'],
      crewWeapon: 'anti_tank_gun', towed: true, vet: [1100, 3300, 6600] },

    /* Emplacements (CoH3: built by engineers, fixed, the structure takes the damage). `emplaced`: never moves or
       retreats; it sits in its gun pit (DEFENCES ..._howitzer) and hits on it go to the pit's health. Crews come from
       the gun art's crew layout. */
    us_howitzer: { name: 'M2A1 Howitzer Emplacement', side: 'us', cls: 'light', role: 'Emplacement / Artillery (barrage only)', glyph: 'howitzer', emplaced: true, standIn: 'CoH3 unlocks it through a battlegroup; here the Motor Pool unlocks it',
      cost: { mp: 320, fu: 60 }, pop: 6, time: 40, upkeep: 6, reinforce: 0, hp: 80, speed: 0, sight: 35, targetSize: 1,
      models: ['at_gunner', 'at_loader', 'at_commander'], weapons: ['how105us', null, null],
      crewWeapon: 'howitzer', vet: [2400, 4800, 9600], abilities: ['howBarrage'] },
    de_howitzer: { name: 'leFH 18 Howitzer Emplacement', side: 'de', cls: 'light', role: 'Emplacement / Artillery (barrage only)', glyph: 'howitzer', emplaced: true, standIn: 'CoH3 unlocks it through a battlegroup; here the Panzergrenadier Kompanie unlocks it',
      cost: { mp: 320, fu: 60 }, pop: 6, time: 40, upkeep: 6, reinforce: 0, hp: 80, speed: 0, sight: 35, targetSize: 1,
      models: ['at_gunner', 'at_loader', 'at_commander'], weapons: ['how105de', null, null],
      crewWeapon: 'howitzer', vet: [2400, 4800, 9600], abilities: ['howBarrage'] },
    de_bunker_mg: { name: 'MG 42 Bunker', side: 'de', cls: 'light', role: 'Emplacement / Suppression', glyph: 'mg', emplaced: true, bunkerGun: true,
      cost: { mu: 60 }, pop: 0, time: 0, upkeep: 0, reinforce: 0, hp: 80, speed: 0, sight: 35, targetSize: 1,
      models: ['mg_gunner', 'loader_box'], weapons: ['mg42bunker', null],
      crewWeapon: 'tripod_mg', vet: [700, 2100, 4200] },
  };

  /* Each squad owns its guns. The keys in a squad's `weapons` and upgrade swaps are base profiles from W; below, every
     squad gets its own copy of each one as W['<squad>:<weapon>'] (with `base` and `squad` set), so one squad's Kar98k
     or MP40 can be tuned without touching another's. Put per-squad changes in the squad's `weaponStats`, e.g.
     weaponStats: { kar98: { acc: [.8, .7, .6] } }. Nothing is changed yet: every copy matches its base. */
  for (const [id, sq] of Object.entries(SQUADS)) {
    const own = k => {
      if (!k) return k;
      const key = id + ':' + k;
      if (!W[key]) W[key] = { ...W[k], ...((sq.weaponStats || {})[k] || {}), base: k, squad: id };
      return key;
    };
    sq.weapons = sq.weapons.map(own);
    for (const u of sq.upgrades || []) { if (u.swap && u.swap.weapon) u.swap.weapon = own(u.swap.weapon); if (u.gun) u.gun = own(u.gun); }
  }

  /* Build times and the halftrack price follow CoH3 3.0 (patch notes, Dec 2026; coh3stats 3.0.7): light, medium and
     heavy vehicles take 60 s (Chaffee and Marder 45 s; jeep, motorcycle and Kettenkrad unchanged); halftracks 240 mp
     35 fu. Stuart, Panzer II, 222, Pershing, Panther and Tiger aren't CoH3 core units: they take the same 60 s. */
  /* Vehicles. armor = [front, side, rear]. `soft`: unarmoured or thin-skinned (critical threshold, can't crush cover). `turret` vehicles aim their main gun on their own. */
  const VEHICLES = {
    us_jeep: { name: '1/4-ton 4x4 Truck', side: 'us', cls: 'ultralight', art: 'us_scout', role: 'Light Vehicle / Recon', glyph: 'jeep',
      cost: { mp: 220 }, pop: 4, time: 30, upkeep: 4, hp: 200, armor: [4.5, 4.25, 2.75], targetSize: 10.6, speed: 9.75, accel: 8.75, rot: 70, sight: 37.5, capture: 1.5,   // capture: owner's decision 2026-11-24 (CoH3's jeep can't); same rate as the motorcycle, standIn
      weapons: ['jeep30'], vet: [600, 1800, 3600], length: 3.4, width: 1.6, soft: true },
    us_halftrack: { name: 'M3 Armored Personnel Carrier', side: 'us', cls: 'light', art: 'us_half_track', role: 'Light Vehicle / Transport', glyph: 'halftrack',
      cost: { mp: 240, fu: 35 }, pop: 6, time: 60, upkeep: 9, hp: 300, armor: [7.5, 7, 5], targetSize: 16, speed: 7.2, accel: 2.5, rot: 60, sight: 35,
      weapons: ['m2hb'], vet: [1200, 3600, 7200], length: 6.2, width: 2.2, reinforces: true, soft: true, transport: 2, conversions: ['medical'] },
    us_m8: { name: 'M8 Greyhound Armored Car', side: 'us', cls: 'light', art: 'us_armoured_car', role: 'Light Vehicle / Anti-infantry', glyph: 'armoredcar',
      cost: { mp: 260, fu: 50 }, pop: 8, time: 60, upkeep: 12, hp: 360, armor: [40, 30, 20], targetSize: 18, speed: 6.75, accel: 4.5, rot: 60, sight: 35,
      weapons: ['m8_37', 'm8coax'], vet: [1100, 3300, 6600], length: 5, width: 2.5 },
    us_chaffee: { name: 'M24 Chaffee Light Tank', side: 'us', cls: 'light', art: 'us_light_tank_m24', role: 'Light Tank / Anti-light-vehicle', glyph: 'lighttank',
      cost: { mp: 270, fu: 60 }, pop: 9, time: 45, upkeep: 13.5, hp: 480, armor: [50, 37.5, 25], targetSize: 18, speed: 6.9, accel: 5, rot: 60, sight: 35,
      weapons: ['chaffee75', 'coax30', 'hull30'], vet: [1100, 3300, 6600], length: 5.5, width: 3 },
    us_stuart: { name: 'M5A1 Stuart Light Tank', side: 'us', cls: 'light', art: 'us_light_tank', role: 'Light Tank / Raider', glyph: 'lighttank', standIn: 'not in the CoH3 US roster: a fast early light tank for the Motor Pool',
      cost: { mp: 260, fu: 50 }, pop: 8, time: 60, upkeep: 12, hp: 400, armor: [60, 40, 25], targetSize: 17, speed: 7.8, accel: 5, rot: 65, sight: 35,
      weapons: ['stuart37', 'coax30', 'hull30'], vet: [1000, 3000, 6000], length: 4.8, width: 2.4 },
    us_sherman: { name: 'M4A3 Sherman Medium Tank', side: 'us', cls: 'medium', art: 'us_medium_tank', role: 'Medium Tank / Anti-infantry / Anti-vehicle', glyph: 'tank',
      cost: { mp: 340, fu: 90 }, pop: 12, time: 60, upkeep: 18, hp: 720, armor: [195, 100, 80], targetSize: 20, speed: 5.5, accel: 2.3, rot: 45, sight: 35,
      weapons: ['sherman75', 'coax30', 'hull30'], vet: [1800, 5400, 10800], length: 6, width: 3 },
    us_m10: { name: 'M10 Tank Destroyer', side: 'us', cls: 'medium', art: 'us_tank_destroyer', role: 'Tank Destroyer / Anti-vehicle', glyph: 'td', standIn: 'not in the CoH3 US roster; kept beside the Hellcat as the slower, longer-ranged tank destroyer',
      cost: { mp: 300, fu: 85 }, pop: 10, time: 60, upkeep: 15, hp: 560, armor: [100, 60, 40], targetSize: 19, speed: 5.5, accel: 2.5, rot: 40, sight: 35,
      weapons: ['m10_76'], vet: [1400, 4200, 8400], length: 6.8, width: 3 },
    us_hellcat: { name: 'M18 Hellcat Tank Destroyer', side: 'us', cls: 'medium', art: 'us_fast_tank_destroyer', role: 'Tank Destroyer / Anti-vehicle', glyph: 'td',
      cost: { mp: 300, fu: 80 }, pop: 10, time: 60, upkeep: 15, hp: 600, armor: [100, 75, 50], targetSize: 20, speed: 6.6, accel: 3.5, rot: 48, sight: 35,
      weapons: ['hellcat76'], vet: [1800, 5400, 10800], length: 6.6, width: 2.9 },
    /* `dozer`: the blade breaks tank traps, walls, wire, sandbags and hedges within its reach (CoH3: a toggle that also
       slows it by 25% and protects against mines; here it is always down and costs no speed: stand-in). */
    us_dozer: { name: 'M4(105) Sherman Bulldozer', side: 'us', cls: 'medium', art: 'us_dozer_tank', role: 'Medium Tank / Anti-infantry / Breaching', glyph: 'tank', dozer: true,
      cost: { mp: 380, fu: 100 }, pop: 12, time: 60, upkeep: 18, hp: 840, armor: [270, 110, 80], targetSize: 22, speed: 5.2, accel: 2.3, rot: 45, sight: 35,
      weapons: ['dozer105', 'coax30', 'hull30'], vet: [1800, 5400, 10800], length: 6.4, width: 3.2 },
    us_pershing: { name: 'M26 Pershing Heavy Tank', side: 'us', cls: 'heavy', art: 'us_heavy_tank', role: 'Heavy Tank / Anti-vehicle', glyph: 'heavytank', standIn: 'not in the CoH3 US roster: the US answer to the Panther and Tiger; numbers sized between them',
      cost: { mp: 500, fu: 160 }, pop: 18, time: 60, upkeep: 26, hp: 1000, armor: [300, 160, 80], targetSize: 23, speed: 4.6, accel: 1.7, rot: 36, sight: 35,
      weapons: ['m26_90', 'coax30', 'hull30'], vet: [2400, 7200, 14400], length: 7, width: 3.5 },

    de_bike: { name: 'Motorcycle and Sidecar', side: 'de', cls: 'ultralight', art: 'de_scout', role: 'Ultra-light Vehicle / Recon', glyph: 'bike', standIn: 'not in the CoH3 Wehrmacht roster; kept beside the Kettenkrad as the armed scout. Patch 1.0: from the Infanterie Kompanie at 200 mp, like the US jeep from the Barracks (from the HQ at 160 it killed a US Scout squad a match by minute 8)',
      cost: { mp: 200 }, pop: 2, time: 20, upkeep: 2, hp: 180, armor: [4, 3, 3], targetSize: 9, speed: 11.75, accel: 8.5, rot: 85, sight: 40, capture: 1.5,
      weapons: ['mg34bike'], vet: [500, 1500, 3000], length: 2.4, width: 1.6, soft: true },
    de_kettenkrad: { name: 'Kettenkrad Recon Vehicle', side: 'de', cls: 'ultralight', art: 'de_tracked_scout', role: 'Ultra-light Vehicle / Fast capture (unarmed)', glyph: 'bike',
      cost: { mp: 160 }, pop: 2, time: 20, upkeep: 2, hp: 180, armor: [4, 3, 3], targetSize: 9, speed: 11.75, accel: 8.5, rot: 85, sight: 40, capture: 1.5,
      weapons: [], vet: [500, 1500, 3000], length: 3, width: 1.1, soft: true },
    de_221: { name: '221 Scout Car', side: 'de', cls: 'light', art: 'de_scout_car', role: 'Light Vehicle / Anti-infantry', glyph: 'armoredcar',
      cost: { mp: 220, fu: 35 }, pop: 5, time: 60, upkeep: 7.5, hp: 240, armor: [12, 12, 10], targetSize: 16, speed: 8.4, accel: 6, rot: 66, sight: 45,
      weapons: ['mg34car'], vet: [900, 2700, 5400], length: 4.8, width: 2, soft: true },
    de_222: { name: 'Sd.Kfz. 222 Scout Car', side: 'de', cls: 'light', art: 'de_armoured_car', role: 'Light Vehicle / Anti-infantry / Anti-light vehicle', glyph: 'armoredcar', standIn: 'not a separate unit in CoH3 (the 221 takes upgrades); here a 221 with the 20 mm gun, cost and gun are stand-ins',
      cost: { mp: 240, fu: 40 }, pop: 6, time: 60, upkeep: 8.5, hp: 240, armor: [12, 12, 10], targetSize: 16, speed: 8.4, accel: 6, rot: 66, sight: 45,
      weapons: ['pz2_20', 'mg34coax'], vet: [900, 2700, 5400], length: 4.8, width: 2, soft: true },
    de_marder: { name: 'Marder III M Tank Destroyer', side: 'de', cls: 'light', art: 'de_tank_destroyer', role: 'Tank Destroyer / Anti-vehicle', glyph: 'td',
      cost: { mp: 240, fu: 45 }, pop: 7, time: 45, upkeep: 10.5, hp: 360, armor: [50, 25, 10], targetSize: 18, speed: 4.8, accel: 2.25, rot: 28, sight: 35,
      weapons: ['marder76'], vet: [1300, 3900, 7800], length: 5, width: 2.2 },
    de_wirbelwind: { name: 'Wirbelwind Flakpanzer', side: 'de', cls: 'medium', art: 'de_anti_aircraft_tank', role: 'Medium Vehicle / Anti-infantry', glyph: 'flaktank',
      cost: { mp: 300, fu: 70 }, pop: 10, time: 60, upkeep: 15, hp: 600, armor: [90, 75, 40], targetSize: 20, speed: 5.75, accel: 2.3, rot: 45, sight: 35,
      weapons: ['wirbel20'], vet: [1500, 4500, 9000], length: 5.9, width: 2.9 },
    de_brummbaer: { name: 'Sturmpanzer IV Brummbär', side: 'de', cls: 'medium', art: 'de_assault_tank', role: 'Assault Gun / Anti-infantry / Anti-structure', glyph: 'td',
      cost: { mp: 400, fu: 120 }, pop: 14, time: 60, upkeep: 21, hp: 840, armor: [300, 150, 75], targetSize: 24, speed: 4.25, accel: 1.9, rot: 28, sight: 35,
      weapons: ['brumm150'], vet: [2000, 6000, 12000], length: 5.9, width: 2.9 },
    de_pz2: { name: 'Panzer II Light Tank', side: 'de', cls: 'light', art: 'de_light_tank', role: 'Light Tank / Anti-infantry', glyph: 'lighttank', standIn: 'not in the CoH3 Wehrmacht core roster; kept as a light tank',
      cost: { mp: 240, fu: 45 }, pop: 7, time: 60, upkeep: 10, hp: 400, armor: [45, 35, 25], targetSize: 17, speed: 6.5, accel: 4, rot: 55, sight: 35,
      weapons: ['pz2_20', 'mg34coax'], vet: [1000, 3000, 6000], length: 4.8, width: 2.3 },
    de_251: { name: '251 Medium Carrier', side: 'de', cls: 'light', art: 'de_half_track', role: 'Light Vehicle / Transport', glyph: 'halftrack',
      cost: { mp: 240, fu: 35 }, pop: 6, time: 60, upkeep: 9, hp: 320, armor: [9.5, 9.5, 6], targetSize: 16, speed: 7.2, accel: 3, rot: 60, sight: 35,
      weapons: ['mg42ht'], vet: [900, 2700, 5400], length: 5.8, width: 2.1, reinforces: true, soft: true, transport: 2, conversions: ['medical'] },
    de_stug: { name: 'StuG III G Assault Gun', side: 'de', cls: 'medium', art: 'de_assault_gun', role: 'Assault Gun / Anti-vehicle', glyph: 'td',
      cost: { mp: 300, fu: 80 }, pop: 10, time: 60, upkeep: 15, hp: 600, armor: [225, 135, 80], targetSize: 18, speed: 5, accel: 2.25, rot: 40, sight: 35,
      weapons: ['stug75'], vet: [1300, 3900, 7800], length: 6.8, width: 2.9 },
    de_pz4: { name: 'Panzer IV Medium Tank', side: 'de', cls: 'medium', art: 'de_medium_tank', role: 'Medium Tank / Anti-infantry / Anti-vehicle', glyph: 'tank',
      cost: { mp: 360, fu: 100 }, pop: 13, time: 60, upkeep: 19.5, hp: 720, armor: [170, 95, 70], targetSize: 20, speed: 5.25, accel: 2, rot: 42, sight: 35,
      weapons: ['pz4_75', 'mg34coax', 'mg34coax'], vet: [1800, 5400, 10800], length: 7, width: 3 },
    // CoH3 3.0.1: built from the Panzer Kompanie once a battlegroup unlocks it; here the Panzer Kompanie makes it
    de_panther: { name: 'Panther Heavy Tank', side: 'de', cls: 'heavy', art: 'de_heavy_tank', role: 'Heavy Tank / Anti-vehicle', glyph: 'heavytank',
      cost: { mp: 450, fu: 125 }, pop: 16, time: 60, upkeep: 24, hp: 900, armor: [330, 140, 80], targetSize: 23, speed: 5.2, accel: 1.8, rot: 44, sight: 35,
      weapons: ['panther75', 'mg34coax'], vet: [2000, 6000, 12000], vetBonus: [{ acc: 1.05 }, { acc: 1.25, rof: 1.15 }, { rof: 1.15, hp: 0 }], length: 7.5, width: 3.4 },
    de_tiger: { name: 'Tiger Heavy Tank', side: 'de', cls: 'heavy', art: 'de_heavy_tank_tiger', role: 'Heavy Tank / Anti-infantry / Anti-vehicle', glyph: 'heavytank', standIn: 'a battlegroup call-in in CoH3; here the Panzer Kompanie makes it',
      cost: { mp: 720, fu: 200 }, pop: 24, time: 60, upkeep: 36, hp: 1200, armor: [380, 210, 80], targetSize: 26, speed: 3.8, accel: 1.5, rot: 25, sight: 35,
      weapons: ['tiger88', 'mg34coax', 'mg34hull'], vet: [4470, 13410, 26820], length: 7.2, width: 3.6 },
  };

  /* Buildings. `req`: buildings that must stand first (any one of a list in an inner array). `produce`: unit ids.
     Size in metres (footprint w x d). CoH3 places them from the HQ (Wehrmacht) or by engineers (US); here both
     factions place from the engineers' build page and the HQ card shows each tier, as the reference boards do. */
  const BUILDINGS = {
    us_hq: { name: 'Headquarters', side: 'us', hp: 3000, size: [14, 10], glyph: 'house', produce: ['us_engineers', 'us_scouts'], reinforce: true, retreat: true },
    us_barracks: { name: 'Barracks', side: 'us', hp: 1500, size: [12, 9], glyph: 'infantry', cost: { mp: 120, fu: 15 }, time: 15, produce: ['us_riflemen', 'us_mortar', 'us_jeep'], reinforce: true, tab: 1 },
    us_wsc: { name: 'Weapon Support Center', side: 'us', hp: 1500, size: [12, 9], glyph: 'mg', cost: { mp: 100, fu: 15 }, time: 15, produce: ['us_hmg', 'us_bazooka', 'us_sniper', 'us_halftrack'], reinforce: true, tab: 2 },
    us_motorpool: { name: 'Motor Pool', side: 'us', hp: 2000, size: [14, 11], glyph: 'halftrack', cost: { mp: 200, fu: 40 }, time: 40, req: [['us_barracks', 'us_wsc']], produce: ['us_m8', 'us_at_gun', 'us_chaffee', 'us_stuart'], tab: 3 },
    /* Medical Station (CoH3 triage_center_us, coh3-data 2026): ordered from the HQ like the others, 100 mp 15 fu, 15 s,
       1200 health, inside your territory. Heals infantry within 35 m (0.4 a tick = 3.2 health a second) and reinforces
       within 20 m. CoH3's Medics upgrade (80 mu: two medics carry the fallen back) isn't in: there are no casualties
       to collect here. The footprint is a stand-in. `support`: not a tier, no tab; any number may stand. */
    us_medical: { name: 'Medical Station', side: 'us', hp: 1200, size: [10, 7], glyph: 'medic', cost: { mp: 100, fu: 15 }, time: 15, produce: [], reinforce: true, support: true,
      heal: { rate: 3.2, reach: 35 }, about: 'Heals your infantry within 35 m when they are out of combat, and reinforces them nearby.', standIn: 'footprint' },
    us_depot: { name: 'Tank Depot', side: 'us', hp: 2000, size: [16, 12], glyph: 'tank', cost: { mp: 300, fu: 140 }, time: 80, req: ['us_motorpool'], produce: ['us_sherman', 'us_dozer', 'us_hellcat', 'us_m10', 'us_pershing'], tab: 4 },

    de_hq: { name: 'Headquarters', side: 'de', hp: 3000, size: [14, 10], glyph: 'house', produce: ['de_pioneers', 'de_kettenkrad'], reinforce: true, retreat: true, upgrades: ['medical'] },
    de_infanterie: { name: 'Infanterie Kompanie', side: 'de', hp: 1500, size: [12, 9], glyph: 'infantry', cost: { mp: 100, fu: 15 }, time: 15, produce: ['de_grenadiers', 'de_hmg', 'de_mortar', 'de_sniper', 'de_bike'], reinforce: true, tab: 1 },
    de_luftwaffe: { name: 'Luftwaffe Kompanie', side: 'de', hp: 1500, size: [12, 9], glyph: 'shield', cost: { mp: 150, fu: 50 }, time: 40, req: ['de_infanterie'], produce: ['de_schreck', 'de_flak30', 'de_221', 'de_222', 'de_marder', 'de_pz2', 'de_wirbelwind'], reinforce: true, tab: 2 },
    de_pzgren: { name: 'Panzergrenadier Kompanie', side: 'de', hp: 2000, size: [14, 10], glyph: 'halftrack', cost: { mp: 150, fu: 40 }, time: 40, req: ['de_infanterie'], produce: ['de_panzergrenadiers', 'de_251', 'de_at_gun', 'de_nebel', 'de_stug'], reinforce: true, tab: 3 },
    de_panzer: { name: 'Panzer Kompanie', side: 'de', hp: 2000, size: [16, 12], glyph: 'tank', cost: { mp: 300, fu: 135 }, time: 55, req: [['de_luftwaffe', 'de_pzgren']], produce: ['de_stoss', 'de_pz4', 'de_brummbaer', 'de_panther', 'de_tiger'], tab: 4 },
  };

  /* Field defences any builder can lay. Free: build time only (CoH3: sandbags 6 s, wire 3 s, tank trap 9 s per piece). */
  const DEFENCES = {
    sandbags: { name: 'Sandbag Wall', time: 6, hp: 220, cover: 'heavy', len: 4, blocksVehicles: false, blocksInfantry: false, crushable: 'heavy' },
    wire:     { name: 'Barbed Wire', time: 3, hp: 120, cover: null, len: 4, blocksInfantry: true, crushable: 'any' },
    tanktrap: { name: 'Tank Trap', time: 9, hp: 750, cover: 'heavy', len: 2, blocksVehicles: true, blocksInfantry: false, crushable: null },
    /* Garrisonable fighting positions (coh3stats.com, Nov 2026): US Engineers' Fighting Position 100 mp, 15 s; German
       Pioneers' Fighting Nest 50 mp, 20 s. Either holds one infantry squad or an HMG team in heavy cover, and is
       neutral when empty (any side can take it). Health is a stand-in: CoH3's value isn't published. */
    us_position: { name: 'Fighting Position', side: 'us', point: true, cost: { mp: 100 }, time: 15, hp: 600, size: 3.6, art: 'position_us', standIn: 'health' },
    de_position: { name: 'Fighting Nest', side: 'de', point: true, cost: { mp: 50 }, time: 20, hp: 500, size: 3.6, art: 'position_de', standIn: 'health' },
    /* Resource Cache (CoH3, US Engineers and Wehrmacht Pioneers; cohdex.com): 200 mp, 20 s, 600 health. Built over a
       point its side holds; that point pays half as much again munitions and fuel, and can't be captured while it
       stands (the enemy has to destroy it first). */
    us_cache: { name: 'Resource Cache', side: 'us', point: true, cache: true, cost: { mp: 200 }, time: 20, hp: 600, size: 3, art: 'cache_us', bonus: .5 },
    de_cache: { name: 'Resource Cache', side: 'de', point: true, cache: true, cost: { mp: 200 }, time: 20, hp: 600, size: 3, art: 'cache_de', bonus: .5 },
    /* Concrete Bunker (CoH3, Wehrmacht Pioneers; coh3stats / cohdex): 175 mp, 35 s, 720 health; one squad or an HMG
       team; garrisoned men fire 25% more accurately and 30% faster (Fortified Combat Position). Upgrades in BUNKER. */
    de_bunker: { name: 'Concrete Bunker', side: 'de', point: true, bunker: true, roofed: true, cost: { mp: 175 }, time: 35, hp: 720, size: 4.4, art: 'bunker_de', fortified: { acc: 1.25, rof: 1.3 } },
    /* Howitzer emplacements: the gun pit is the structure (its health is the emplacement's), the gun and crew sit in it.
       US M2A1: 320 mp, 60 fu, 40 s (coh3stats, Engineer Squad). The German leFH 18 is given the same. Health is a
       stand-in (CoH3 doesn't publish it). `req`: a base building that must stand first (stand-in for the battlegroup). */
    us_howitzer_pit: { name: 'M2A1 Howitzer Emplacement', side: 'us', point: true, emplacement: 'us_howitzer', cost: { mp: 320, fu: 60 }, time: 40, hp: 900, size: 6.4, art: 'gunpit_us', req: 'us_motorpool', standIn: 'health; the Motor Pool requirement' },
    de_howitzer_pit: { name: 'leFH 18 Howitzer Emplacement', side: 'de', point: true, emplacement: 'de_howitzer', cost: { mp: 320, fu: 60 }, time: 40, hp: 900, size: 6.4, art: 'gunpit_de', req: 'de_pzgren', standIn: 'health; the Panzergrenadier Kompanie requirement' },
  };

  /* Concrete Bunker upgrades (CoH3; cohdex.com). Each ends its use as a garrison. Here a Pioneer squad fits them on site
     (CoH3 orders them from the bunker itself). Heal rate and reach are stand-ins; the repair rate is CoH3's. */
  const BUNKER = {
    mg:      { name: 'MG 42 Bunker', cost: { mu: 60 }, time: 15, about: 'A machine gun fires from the front slit; no garrison.', crew: 'de_bunker_mg' },
    repair:  { name: 'Repair Bunker', cost: { mu: 70 }, time: 15, about: 'Repairs vehicles, emplacements and itself near it (+6 health a second, out of combat); no garrison.', rate: 6, reach: 15 },
    medical: { name: 'Medical Bunker', cost: { mu: 70 }, time: 15, about: 'Heals infantry near it and reinforces them there; no garrison.', rate: 4, reach: 15, standIn: 'heal rate and reach' },
  };

  const ABILITIES = {
    fragGrenade: { name: 'Mk 2 Frag Grenade', cost: { mu: 25 }, range: 20, cooldown: 30, dmg: 160, aoe: 4, fuse: 1.25, target: 'ground', icon: 'grenade' },
    stickGrenade: { name: 'Stick Grenade', cost: { mu: 30 }, range: 23, cooldown: 30, dmg: 160, aoe: 4, fuse: 1.5, target: 'ground', icon: 'grenade' },
    bundledGrenade: { name: 'Bundled Grenade', cost: { mu: 35 }, range: 20, minRange: 5, cooldown: 30, dmg: 160, aoe: 5, fuse: 1.5, target: 'ground', icon: 'grenade' },
    breach: { name: 'Breach', cost: { mu: 30 }, range: 0, cooldown: 30, target: 'house', icon: 'breach', standIn: 'CoH3 Breach: grenades through the door force the garrison out; cost and damage are estimates' },
    smokeGrenade: { name: 'Smoke Grenade', cost: { mu: 15 }, range: 25, cooldown: 40, dmg: 0, aoe: 0, fuse: 1, target: 'ground', icon: 'smoke', smoke: { radius: 6, life: 22 }, standIn: 'smoke screen for line infantry; cost and size are estimates' },
    smokeBarrage: { name: 'Smoke Barrage', cost: { mu: 15 }, range: 90, minRange: 25, cooldown: 45, shots: 3, target: 'ground', icon: 'smoke', smoke: { radius: 7.5, life: 28 }, standIn: 'mortar smoke rounds; cost and size are estimates' },
    nebelBarrage: { name: 'Rocket Barrage', cost: {}, range: 160, minRange: 60, cooldown: 70, shots: 6, gap: 2.1, target: 'ground', icon: 'barrage', note: 'CoH3: 6 rockets, 60-160 m, 70 s; the incendiary effect is not in yet' },
    howBarrage: { name: '105 mm Barrage', cost: {}, range: 150, minRange: 30, cooldown: 90, shots: 6, gap: 2.6, target: 'ground', icon: 'barrage', standIn: 'shells, recharge and range: CoH3 gives the zeroed-in barrage, not these numbers' },
    /* Anti-tank snares (CoH3, coh3stats.com). Thrown or fired at one vehicle: 120 damage that always penetrates, Crew
       Shock, and Engine Damage on a vehicle at half health or less. Riflemen's Sticky Bomb needs the Grenade Package in
       CoH3; here it comes with the squad, like their frag grenade. */
    stickyBomb: { name: 'Sticky Bomb', cost: { mu: 25 }, range: 15, cooldown: 30, dmg: 120, fuse: 1.25, windup: .875, target: 'vehicle', snare: true, icon: 'sticky' },
    panzerfaust: { name: 'Panzerfaust', cost: { mu: 30 }, range: 18, cooldown: 30, dmg: 120, fuse: 0, windup: 1, target: 'vehicle', snare: true, rocket: true, icon: 'faust' },
    /* Satchel Charge (CoH3, US Engineers): 45 mu, range 10, 30 s, 1 s wind-up, 3 s fuse, 600 damage, half against
       heavy cover. Thrown at the ground; strong against stationary targets and structures. Blast radius is a stand-in. */
    satchel: { name: 'Satchel Charge', cost: { mu: 45 }, range: 10, cooldown: 30, dmg: 600, aoe: 4, fuse: 3, windup: 1, target: 'ground', satchel: true, icon: 'satchel', standIn: 'blast radius 4 m' },
    barrage: { name: 'High-Explosive Barrage', cost: {}, range: 90, minRange: 25, cooldown: 20, shots: 6, target: 'ground', icon: 'barrage' },
  };

  /* Mines (CoH3 engineers and Pioneers; coh3stats.com): build time and cost are CoH3's, damage is not published.
     Hidden from the enemy until a squad with a Hazard Removal Package comes within its detection range.
     ap: set off by enemy infantry or vehicles (hurts and suppresses men; engine damage to a vehicle).
     at: set off by enemy vehicles only (heavy damage and heavy engine damage; an already damaged engine is wrecked). */
  const MINES = {
    us_m1:     { name: 'M1 Mine', side: 'us', kind: 'ap', cost: { mu: 30 }, time: 10, dmg: 100, aoe: 3.5, vehDmg: 40, trigger: 1.3, standIn: 'damage, blast, trigger distance' },
    us_m6:     { name: 'M6 Heavy Anti-tank Mine', side: 'us', kind: 'at', cost: { mu: 50 }, time: 10, dmg: 40, aoe: 2.5, vehDmg: 200, trigger: .6, standIn: 'damage, blast, trigger distance' },
    de_schu:   { name: 'Schu-mine 42', side: 'de', kind: 'ap', cost: { mu: 30 }, time: 10, dmg: 100, aoe: 3.5, vehDmg: 40, trigger: 1.3, standIn: 'damage, blast, trigger distance' },
    de_teller: { name: 'Teller Mine', side: 'de', kind: 'at', cost: { mu: 50 }, time: 10, dmg: 40, aoe: 2.5, vehDmg: 200, trigger: .6, standIn: 'damage, blast, trigger distance' },
  };

  /* Healing (CoH3, coh3-data 2026). Infantry heal only near a medical source, out of combat (4 s since last hit;
     stand-in, as the Medical Bunker). CoH3 auras heal 0.4 a tick at 8 ticks a second = 3.2 health a second.
       US: the Medical Station (BUILDINGS.us_medical) and the M3's Medical Conversion.
       Wehrmacht: the HQ's Medical Station upgrade (medical_station_hq_ger: 200 mp, 25 s; healing_aura_hq_ger, 35 m),
       the 251's Medical Conversion, and the Pioneers' Medical Bunker (BUNKER.medical).
     Half-track conversions (medical_halftrack_us 50 mu, medical_halftrack_ger 60 mu, 30 s each; healing_aura_halftrack_*
     15 m): heals when the half-track stands still; it keeps carrying and reinforcing (CoH3's medical half-tracks do).
     Here a conversion is fitted anywhere, out of combat and standing still. */
  const HEAL = {
    quiet: 4,
    /* Every HQ heals slowly (owner's decision 2026-12-21; not CoH3, where only medical sources heal): a squad that
       retreats gets back on its feet in about two minutes. The medical sources heal four times as fast and can stand
       near the front (a Medical Station anywhere in your territory, a medical half-track wherever it drives). */
    hq: { rate: .8, reach: 25, standIn: 'rate and reach' },
    hqUpgrades: {
      medical: { name: 'Medical Station', cost: { mp: 200 }, time: 25, rate: 3.2, reach: 35, about: 'The HQ heals your infantry within 35 m when they are out of combat.' },
    },
    conversions: {
      medical: { name: 'Medical Conversion', cost: { us: { mu: 50 }, de: { mu: 60 } }, time: 30, rate: 3.2, reach: 15, about: 'Heals infantry within 15 m while it stands still; still carries and reinforces.' },
    },
  };

  /* Transports (CoH3 halftrack_us / halftrack_ger, coh3-data 2026): two squad slots, a squad climbs in within 10 m,
     unloading takes 1 s, and when the vehicle is destroyed half of the men inside die (percent_unload_on_death 0.5).
     Passengers can't fire (enable_trigger_attack_in_hold False) and are reinforced from the vehicle. Team weapons and
     emplacements can't board (CoH3 tows them; towing isn't in). Reinforce reach 20 m (reinforce_radius). */
  const TRANSPORT = { load: 10, unload: 1, deathLoss: .5, reinforceReach: 20 };

  const FACTIONS = {
    us: { name: 'US Forces', hq: 'us_hq', builder: 'us_engineers', buildings: ['us_barracks', 'us_wsc', 'us_motorpool', 'us_depot'], support: ['us_medical'], colour: '#5aa6ff' },
    de: { name: 'Wehrmacht', hq: 'de_hq', builder: 'de_pioneers', buildings: ['de_infanterie', 'de_luftwaffe', 'de_pzgren', 'de_panzer'], support: [], colour: '#ff6a5a' },
  };

  /* Cover: CoH3 lowers accuracy and damage against covered targets; suppression is shrugged off faster in cover.
     Heavy-cover damage penalty 40% (Relic, 2026 notes); the rest follow the series' long-standing values. */
  const COVER = {
    none:     { acc: 1, dmg: 1, supp: 1, recover: 1, colour: '#bfbfbf' },
    light:    { acc: .75, dmg: 1, supp: .5, recover: 2.5, colour: '#f2c94c' },
    heavy:    { acc: .5, dmg: .6, supp: .25, recover: 5, colour: '#5bd16a' },
    garrison: { acc: .5, dmg: .6, supp: .25, recover: 5, colour: '#5bd16a' },
    negative: { acc: 1.25, dmg: 1.25, supp: 1.5, recover: .5, colour: '#e05050' },
  };

  /* Match economy (per minute). Starting stock and base income as seen on the reference boards (fuel +6 base, which is
     CoH3 3.0's: the 3.0 patch raised base fuel from 3 to 6 and cut fuel points to +4 / +6 / +8). CoH3 1v1 maps total
     about fuel +32, munitions +80 and manpower +32 from points (coh3stats maps table, 3.0.7), so a player holding half
     gets 16 fuel, 40 munitions and 16 manpower a minute from points. Valle del Tevere's values below give 16 fuel and
     about 26 munitions a side; they are sized to this map's points, not CoH3's per-point numbers (CoH3 points pay one
     resource each). */
  const ECON = {
    start: { mp: 390, mu: 25, fu: 15 }, sandboxStart: { mp: 10000, mu: 10000, fu: 10000 } /* standIn: test mode purse */, baseIncome: { mp: 275, mu: 0, fu: 6 }, popCap: 100,
    point: { standard: { mu: 4, fu: 2 }, munitions: { mu: 10, fu: 0 }, fuel: { mu: 0, fu: 8 }, victory: { mu: 3, fu: 1 } },
    captureTime: 20, vpStart: 500, vpDrainPerDiff: .2,
  };

  /* AI difficulty, as in CoH3 (Easy, Standard, Hard, Expert). `inc` multiplies the AI's income (after upkeep), `rAcc` its
     men's received accuracy and `rSupp` the suppression they take: the values the author of CoH3's Advanced AI mod lists
     for the unmodded game (Steam Workshop 2942790265, read 2026-12-21; not from the game's files). Hard has no bonus or
     penalty and is the AI every balance number in docs/ was measured with. The rest is how sharp it plays, stand-ins:
     `think` seconds between its decisions, `dodge` the chance it runs from a grenade, `barrage` the chance it leaves
     ground being shelled. All four see through the same fog as the player. */
  const AI_LEVELS = {
    easy: { name: 'Easy', inc: { mp: .5, mu: .5, fu: .5 }, rAcc: 1, rSupp: 1, think: 3, dodge: .2, barrage: .3, note: 'Half your income, slow to react.' },
    standard: { name: 'Standard', inc: { mp: .8, mu: .8, fu: .8 }, rAcc: 1, rSupp: 1, think: 1.5, dodge: .5, barrage: .7, note: '80% of your income, a little slower to react.' },
    hard: { name: 'Hard', inc: { mp: 1, mu: 1, fu: 1 }, rAcc: 1, rSupp: 1, think: 1, dodge: .75, barrage: 1, note: 'Plays by the same rules as you, no bonuses.' },
    expert: { name: 'Expert', inc: { mp: 1.4, mu: 1.2, fu: 1.4 }, rAcc: .95, rSupp: .9, think: 1, dodge: .9, barrage: 1, note: '40% more manpower and fuel, and slightly tougher men.' },
  };

  /* Suppression thresholds as in the CoH series (suppressed .2, pinned .6 to .65). It only recovers once the squad has
     not been shot at for recoverDelay seconds (series rule; the delay itself is a stand-in). */
  const SUPP = { suppressed: .2, pinned: .65, recover: .07, recoverDelay: 1.5, cap: 1, standIn: 'recover, recoverDelay' };

  return { AI_LEVELS, CLASSES, WEAPON_TYPES, VEHICLE_ORDER, MIN_PEN, targetClass, classRules, typeVs, reachesVehicle, W, SQUADS, VEHICLES, BUILDINGS, DEFENCES, BUNKER, ABILITIES, MINES, SWEEPER, FACTIONS, COVER, ECON, SUPP, HEAL, TRANSPORT };
})();
if (typeof module !== 'undefined') module.exports = DATA;
