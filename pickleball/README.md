# Holos Pickleball

A 3D ranked pickleball game that runs in the browser. Climb a sixteen-rung ladder with three shots (dink, drop, drive) and one power meter.

Run it: serve this folder with any static server (`python3 -m http.server`) and open `index.html`. There is no build step.

- `js/match.js` rules, shots, opponent AI. `js/physics.js` ball flight. `js/data.js` opponents, outfits, progression.
- `js/human.js`, `js/anim.js` characters and movement. `js/court.js` venues. `js/render.js` post-processing.
- `js/ui.js`, `css/style.css` menus and HUD. `js/save.js` progress.
- `tools/` rebuilds the character files in `assets/` from the MakeHuman sources.

Add `?demo=4` to watch two computer players at rung 4, `?q=0..2` to force a graphics level.

Characters, hair and clothing are built from MakeHuman community assets (CC0). Rendering uses three.js (MIT, licence in `vendor/three`). Paddle hits and bounces are cut from ["PickleBall.m4a" by fkunze](https://freesound.org/people/fkunze/sounds/547092/) (CC0, Freesound); other sounds are synthesised in `js/audio.js`.

The HOLOS logo in `assets/brand/` belongs to the Holos app.
