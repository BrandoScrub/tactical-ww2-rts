# Sound

Added 2026-12-21. `node game/test/sound.js` checks the sounds, `game/test/sound.py` checks them in a browser (both in
`tools/ship.py`).

## How it works
- **No audio files.** `game/src/synth.js` makes every effect from maths in about a second, a few milliseconds at a time
  while the main menu is up. Nothing to download or license. Automatic weapons are built at their real cyclic rates
  (MG 42 1,200 rounds a minute, .30 cal 500), so each gun is recognisable.
- **`game/src/sound.js` only listens.** After each simulation step it reads `G.fx` (a shot carries its weapon `w` and
  unit `src`; some blasts carry `snd`), `G.projectiles` and the player's alerts. It never changes the match, so tests and
  AI-vs-AI runs are unaffected.
- **One burst stands for the rounds inside it:** the simulation fires single rounds, faster than is worth playing.
- **A new weapon** needs a line in `SYNTH.WEAPON` (`game/test/sound.js` fails without it).

## What is heard
- Rifles, automatic weapons, 20 mm, tank and AT guns by calibre, mortars, rockets, Nebelwerfer, flamethrower; blasts in
  three sizes, penetrations, bounces, ricochets, collapsing buildings, dying vehicles.
- Shells from above whistle for their last 1.3 seconds.
- Engines and tracks for the five loudest vehicles in view, rising with speed.
- Alerts, selections and orders; retreat is an officer's whistle. Wind, cicadas, birds, far-off guns.
- Off-screen sounds fade and dull. The menu and the tactical pause hush the battle.

## Rules (our decisions)
- **Fog keeps its secrets:** an unseen enemy's small arms are silent. Its heavy guns and shell bursts are a dull thump
  with no direction.
- Levels, distances and the mix are stand-ins. Relic says only that CoH3 uses Wwise with recorded content, about 70
  voiced unit types and an orchestral score; its mix isn't published.
- Settings: on/off (N, or the pause menu) and volumes for battle, alerts and orders, countryside.

## Missing next to CoH3
- **Unit voices.** Selecting and ordering plays kit and engine sounds instead. Needs recordings (US and German lines).
- **Music.**
- Footsteps, building work, burning wrecks, reloads.
- Nobody has tuned the mix by ear on a real phone and PC speakers yet.
