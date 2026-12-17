# Horde Gunners: handoff

An original 3D squad shooter for CrazyGames. Plain JavaScript and Three.js r160, with no build step. It runs from `game/index.html`, even straight from the file.

## Folder map
- `game/`: the game itself. Scripts load in this order: util, input, audio, world, entities, weapons, effects, ui, portal, game.
  - `util.js`: helpers, saving (`Save`, `Store`)
  - `input.js`: drag, keys, pause key, blocks page scroll and zoom
  - `audio.js`: all sound effects and the music, synthesised with Web Audio
  - `world.js`: road, sky, scrolling props
  - `entities.js`: zombies (instanced), soldiers, crates, gates, boss, rocks
  - `weapons.js`: weapon stats, the bullet pool, collision grid
  - `effects.js`: particles (glow, smoke, debris), screen shake
  - `ui.js`: menus, HUD, the overlay with HP bars, crate labels and damage numbers
  - `portal.js`: everything CrazyGames SDK (events, ads, saving, mute)
  - `game.js`: game loop, level generator, rules, economy (`ECON`), boss
- `package.ps1`: builds `release/CrazyGames-Basic` (no ads) and `release/CrazyGames` (Full), plus zips
- `store/`: covers and preview videos
- `SUBMISSION.md`: form texts and an upload checklist
- `dev/`: tests and tools (need `npm install` once; they use installed Chrome)

## Tuning
- Difficulty per level: `makeLevel()` in `game.js` (count ×1.15, HP ×1.12, boss HP ×1.25)
- Prices and upgrade strength: `ECON` at the top of `game.js`
- Zombie stats: `ZTYPES` in `entities.js`. Weapon stats: `WEAPONS` in `weapons.js`

## Tests (run one at a time)
| Command | Checks |
|---|---|
| `node dev/smoke.cjs` | menu, 3 levels, pause, game over, hangar, settings, sound, hints, saving, blocked storage |
| `node dev/touch.cjs 390x844` | touch play and every button ≥ 44 px on a phone |
| `node dev/portal.cjs ok desktop` (also `noads`, `fail`, `adblock`, `disabled`) | SDK events, ads, mute, inside an iframe with a fake SDK |
| `node dev/perf.cjs desktop` / `phone` | frame rate with a large horde (phone: CPU slowed 2×) |
| `node dev/layout.cjs` | screenshots at 5 screen sizes into `dev/out/` |
| `node dev/hz.cjs 3` | same results at 30/60/120/144 Hz |
| `node dev/balance.cjs "1,0,0,0" 1 8 2` | how far a base squad gets |
| `node dev/progress.cjs 12 6` | a full run with upgrade buying |

Store art: `node dev/cover.cjs 1920x1080 store/cover-1920x1080.jpg left`, then `node dev/video.cjs 1920x1080 store/cover-1920x1080.jpg store/preview-landscape-1920x1080.mp4` (both use the real GPU and open a window). Check a video with `node dev/frames.cjs <video> dev/out/frames.jpg`.

Phone over Wi-Fi: `node dev/serve.cjs 8080` and open the printed address.

## Last results (18 Dec 2026)
- All tests pass, with no console errors.
- Perf: 60 fps with 150 zombies on desktop and 100 on the simulated phone.
- Balance: the base squad fails around levels 6–7, so upgrades are needed. A player who buys upgrades clears level 12 and beyond.

## Ideas for later
- More boss types and attack patterns
- More weapons beyond the flamethrower
- Daily challenge or endless mode
