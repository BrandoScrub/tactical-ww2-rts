# Unit classes and weapon types: what they change

Added 2026-12-20 (gap analysis 14c, 14d). The rules live in `game/src/data.js` (`CLASSES`, `WEAPON_TYPES`, `targetClass`,
`classRules`, `typeVs`, `reachesVehicle`); `node game/test/classes.js` checks each rule below.

## How CoH3 does it, and how this game copies it

CoH3 has no "infantry armour classes" (CoH1 had them). Each unit carries its own health, armour, target size and
modifiers, and each weapon carries a **target-type table**: which kinds of target it may engage and accuracy, damage,
penetration and suppression multipliers against each kind. Most of the differences between units come from those two
things plus per-unit numbers (veterancy, received accuracy).

This game keeps per-unit numbers where CoH3 has them (target size, armour, health, `dmgTaken`, veterancy) and groups the
shared rules by class, so a new unit gets sensible behaviour from its class and only needs its own numbers. A rule
marked *stand-in* is this game's estimate, not a CoH3 value.

## Target classes

Every unit has one target class. Infantry and vehicles take theirs from `cls` in their data; two more come from the
unit's role, because CoH3 treats them as their own target types.

| Class | Who | Suppression taken | Picks up weapons | Other |
|---|---|---|---|---|
| Light infantry | Engineers, Pioneers, Scouts | full | yes | |
| Line infantry | Riflemen, Grenadiers, Bazooka, Panzerschreck | full | yes | |
| Elite infantry | Panzergrenadiers, Stoßtruppen, snipers | 0.8 (*stand-in*) | yes | Stoßtruppen keep their own 15% damage reduction (CoH3) |
| Team weapon | MG, mortar, AT gun, Flak 30, Nebelwerfer crews | 0.5 | no | was a hard-coded rule; now the class |
| Emplacement | howitzer pits, MG 42 bunker | none (CoH3 emplacements can't be suppressed) | no | small arms do a quarter damage |
| Ultra-light vehicle | jeep, motorcycle, Kettenkrad | immune | | crushes wire; criticals from 12 damage up |
| Light vehicle | half-tracks, 221/222, M8, Chaffee, Stuart, Panzer II, Marder | immune | | crushes wire, sandbags, hedges (thin-skinned `soft` ones only wire); criticals from 12 damage up |
| Medium vehicle | Sherman, dozer, M10, Hellcat, Panzer IV, StuG, Brummbär, Wirbelwind | immune | | crushes wire, sandbags, hedges; criticals from 30 |
| Heavy vehicle | Panther, Tiger, Pershing | immune | | as medium; 25% fewer criticals (*stand-in*) |

Notes:
- **Crush:** unchanged in play, now read from the class: ultra-light vehicles and thin-skinned (`soft`) ones crush wire
  only, the rest also sandbags and hedges. I tried making light vehicles crush wire only; it cut the time AI machine guns
  spend in cover (orders.js check, 40% to 37%), so it stays as it was. The Sherman Bulldozer's blade still breaks tank
  traps and walls.
- **Criticals:** before, only `soft` vehicles took criticals from 12-damage hits; now every light vehicle does, so armoured
  cars and light tanks lose engines and guns to machine guns and autocannons more often, as in CoH3.
- Blast damage taken (`explTaken`) is 1 for every class today; it is there for later tuning.

## Weapon types

`WEAPON_TYPES` replaces the scattered `kind` checks for *what a weapon takes on*. `kind` still says how a shot travels.

| Type | Engages vehicles up to | Picks infantry itself | Against a class |
|---|---|---|---|
| Rifle, SMG, assault rifle, LMG | light, if it can go through | yes | emplacement: damage x0.25 |
| HMG, vehicle MG | light, if it can go through | yes | emplacement: damage x0.25 |
| Autocannon | medium, if it can go through (*stand-in*: no 20 mm fire at heavy tanks) | yes | emplacement: damage x0.25 |
| Sniper rifle | none | yes | emplacement: damage x0.25 |
| Flamethrower | light, if it can go through | yes | full damage to emplacements; ignores cover |
| Rocket launcher | heavy | no (only an ordered shot at a crew) | infantry: accuracy x0.2 |
| AT gun | heavy | no (only an ordered shot at a crew) | infantry: accuracy x0.3 |
| Tank gun, mortar, howitzer | heavy | yes | |

"If it can go through": a small-arms weapon (`kind` small, mg or flame) only takes on a vehicle when its near
penetration is at least a tenth of the vehicle's front armour (*stand-in* threshold). That keeps rifles shooting at jeeps,
half-tracks and scout cars (as before) and lets a .50 cal or Flak 30 take on an M8, while nobody empties a rifle at a
Sherman.

Before this change, "light enough for small arms" was "front armour under 25". Differences now:
- Rifles, SMGs and the machine guns take on exactly the vehicles they did before.
- The .50 cal (M3 half-track) also engages the M8 (pen 4 vs 40).
- The Wirbelwind's 2 cm guns take on light vehicles and the lighter tank destroyers; the Flak 30 also medium tanks
  (pen 30 vs 170 to 225). Neither fires at heavy tanks, and the 222 and Panzer II 2 cm guns no longer do either.
- The bazooka / Panzerschreck and AT-gun accuracy penalty against infantry (`infAcc` in the data) was never used; it is
  now the type rule and applies when they are ordered onto a crew.

## Not done here (other threads or later)

- Mines and snares (PR #43) already treat vehicles and infantry apart; they can read `classRules` if they need weight
  classes (e.g. a Teller mine that only a medium or heavy vehicle sets off).
- Transports (PR #48): infantry ride in half-tracks, team weapons and emplacements don't. That matches the target classes; it reads the unit's role directly.
- Battlegroup abilities that only hit some classes: wait for the owner's battlegroup design.
- A class-based received-accuracy or blast modifier: not added, because CoH3 keeps those per unit.

## Balance check

`node game/test/balance.js` (8 games, 20 min) before and after: see the PR. Numbers go in the gap analysis.
