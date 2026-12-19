[![make.fun](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/7SteveJohn/stormglass-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/7SteveJohn/stormglass-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

# Stormglass

**Stormglass** is a storm run in a brass biplane. Dusk, rain, and a flooded
art-deco city: thread eight lightning-lit gates weaving between the towers
to bank storm charge, then put her down slow and straight on the rooftop
strip before the storm light dies. Towers, the flood, a stall at the wrong
moment, and the clock all end the flight.

## Play

Open `game/index.html` in a desktop browser, or run `node serve.ts` and
visit http://localhost:8080. Fully offline — every tower, wing and raindrop
is hand-drawn Canvas 2D, every sound is synthesized with WebAudio (engine,
rain, thunder, gate bells). No images, no fonts, no libraries, no network.

- **W / S** throttle · **arrow keys or mouse** pitch and bank ·
  **A / D** rudder · **Space** air brake
- **C** chase / cockpit view (lit brass gauges: altitude, speed, heading)
- **P** pause · **M** mute · **H** help · **R** restart
- HUD shows altitude (ft), speed (kt), heading, gate pips, storm charge,
  hull, time left and score, with a guidance arrow to the next gate.
- Eight gates, full charge, one rooftop landing. A scripted pilot flies
  the whole sortie in the test suite (`npm test`), so the mission is
  provably winnable — and the losing paths are tested too.

## Layout

- `game/` — the static game: `index.html`, `style.css`, and `src/`
  (`world.js` city + gates, `flight.js` physics + mission rules,
  `render.js` pseudo-3D chase/cockpit renderer, `audio.js` WebAudio
  synthesis, `main.js` input + loop)
- `screenshots/` — four real renders: chase, cockpit, title, landed
- `main.ts` — Node 22 entry that mirrors the game to `/output` and writes
  `dossier.json` via the vendored library in `vendor/`
- `capture.mjs` — screenshot + keyboard drive test over CDP
  (`node capture.mjs shots|drive`)
- `test/` — flight-model tests, including the full winning sortie

MIT licensed.
