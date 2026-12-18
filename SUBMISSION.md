# Horde Gunners: CrazyGames submission

Submit the **Basic** build first. An earlier note said new submissions pause from 21 Dec to 10 Jan; check the date in the Developer Portal.

## Form fields

**Title:** Horde Gunners

**Short description** (one line):
Hold the bridge with your squad against hundreds of zombies, grab bigger guns and take down giant bosses.

**Full description:**
Hundreds of zombies are coming across the bridge, and your squad is the only thing in their way. Slide left and right, let your soldiers open fire, and hold the line.

Shoot the blue supply targets to win better guns and more soldiers. Break open the red containers to set off explosions that rip through the crowd. Every half minute or so you pick one of three upgrades: exploding bullets, faster fire, a drone that fights beside you and more.

Every level can surprise you. A helicopter may fly in with rockets, armored zombies may march at you, part of the bridge may collapse, or a lost soldier may need rescuing. At the end of each level a giant boss is waiting. Dodge its throws, shoot off its armor and finish it in slow motion.

Features:
- Hundreds of zombies on screen at once
- 5 places to defend, each with its own weather, special zombies and boss
- 20 guns to unlock, from the AR-01 to the AR-20 Apex
- Permanent upgrades for your squad, damage and fire rate
- Extra modes to unlock: Missions, Daily battle and Survival
- Daily gifts, goals, medals and stars
- Plays on computer, phone and tablet

**Controls:**
- Computer: drag with the mouse, or use A/D or the left and right arrow keys, to move. Your soldiers shoot on their own. Space uses Boost. 1, 2 or 3 picks an upgrade. P pauses.
- Phone and tablet: drag anywhere to move. Tap Boost when it is full. Tap a card to pick an upgrade.

**Category:** Shooting
**Tags** (pick 5; these tag pages exist on CrazyGames): Zombie, Shooting, 3D, Horde Survival, Casual
**Orientation:** Both (the game adapts to portrait and landscape)
**Mobile friendly:** Yes (touch controls, tested from 360×640 phones to 1280×800 tablets)

## Files to upload

The upload form does not accept zip files. **Upload the unpacked folder.**

| What | Where |
|---|---|
| Game build (Basic Launch, no ads) | `release/CrazyGames-Basic/` (the whole folder) |
| Game build (Full Launch, rewarded ads) | `release/CrazyGames/` (only if CrazyGames asks for the Full build later) |

| Landscape cover 1920×1080 | `store/cover-1920x1080.jpg` |
| Portrait cover 800×1200 | `store/cover-800x1200.jpg` |
| Square cover 800×800 | `store/cover-800x800.jpg` |
| Landscape preview video | `store/preview-landscape-1920x1080.mp4` (18 s, no sound) |
| Portrait preview video | `store/preview-portrait-1080x1620.mp4` (18 s, no sound) |

To rebuild the folders, run in PowerShell inside the project folder:
`powershell -ExecutionPolicy Bypass -File .\package.ps1`

## Checklist

1. Run `package.ps1` and make sure it prints both builds with no errors.
2. Optional: test on your phone. Run `node dev/serve.cjs 8080 release/CrazyGames-Basic`, then open the printed address on a phone on the same Wi-Fi.
3. Go to the CrazyGames Developer Portal → Submit game.
4. Fill in the title, descriptions, controls, category, tags and orientation from above.
5. Upload the folder `release/CrazyGames-Basic` as the game files.
6. Upload the three covers and the two videos.
7. Open the portal's preview/QA tool, then play level 1, pause and resume, finish a level, and open Upgrades.
8. Submit.

## Done already (SDK requirements)

- The SDK is initialised first. loadingStart/loadingStop are sent around the loading screen.
- gameplayStart is sent only when a level starts, on resume or on revive. gameplayStop is sent on pause, game over, results and menu. Duplicates are never sent, and no events are sent during ads.
- happytime fires on level clear.
- Platform mute (muteAudio and its listener) overrides the in-game sound toggle.
- Progress is saved with the Data module, and the platform copy wins on load. localStorage is the fallback, and the game still works when storage is blocked.
- Midgame ads play only between levels, never before the first level. While an ad plays, the game is paused and muted and input is blocked.
- Rewarded ads are only in the Full build and pay out only when the ad finishes. Their buttons carry a video icon and are hidden when ads are unavailable or an ad blocker is found. The revive offer appears at most once every 3 minutes, and its two buttons look the same.
- Checked on 19 Dec 2026 with the real CrazyGames SDK in its local test mode: rewarded and midgame ads start, finish and pay once; the Basic build requests none.
- No red blood: zombies leave dark green goo, for the PEGI 12 rule.
- Only the CrazyGames SDK is loaded from outside. The first music track loads with the game; the others load after the menu appears.
- The zombie models and animations are adapted from CC0 Mint models and Quaternius animations. See game/CREDITS.txt for adaptations and other third-party licenses.
