# Horde Gunners: CrazyGames submission

Submit **before 20 Dec 2026**. CrazyGames pauses new submissions from 21 Dec to 10 Jan. The covers and videos in `store/` show the current version.

## Form fields

**Title:** Horde Gunners

**Short description** (one line):
Hold the bridge with your squad against hundreds of zombies: pick upgrades, call in air support and bring down giant bosses.

**Full description:**
Horde Gunners is a fast arcade squad shooter. Your gunners hold a bridge and fire on their own while hundreds of zombies charge toward them. Slide the squad across the road, shoot supply targets for better rifles and extra gunners, and blow open explosive containers that set off chain reactions through the horde.

No two runs play the same. Helicopters fly in with air support, armored lines march forward, bridge sections collapse, ambushes hit from the flanks and survivors wait to be rescued. Every 30 seconds you pick one of three field upgrades: piercing rounds, explosive ammo, headshots, an escort drone, a shield or double fire rate. Build a different strategy every time.

Each district ends with a giant boss that has armor plates to shoot off, several attack phases and a frenzy when wounded. Dodge its throws, break its armor and finish it in slow motion.

Five districts with their own weather and specialist zombies. Collect 20 rifles, rank them up through weapon mastery, unlock elite gunners and gold uniforms, earn medals and stars, and chase your best score in the weekly Survival mode and the daily raid.

Features:
- Hundreds of zombies on screen, with explosive chain reactions
- Random events and three-choice field upgrades in every sector
- Multi-phase bosses with breakable armor and slow-motion finishes
- 20 rifles with recorded gunfire, weapon mastery and elite gunners
- Campaign, daily raid and weekly Survival with a scoreboard
- Daily gift, missions, medals, stars and record kill streaks
- Works on phones, tablets and desktop

**Controls:**
- Desktop: drag with the mouse, or use A/D or the arrow keys, to move the squad. Shooting is automatic. Space activates Overdrive. 1, 2 or 3 picks a field upgrade. P or Esc pauses.
- Mobile: drag anywhere on the screen to move the squad. Tap Overdrive when charged, and tap a card to pick a field upgrade.

**Category:** Shooting
**Tags** (pick 5; these tag pages exist on CrazyGames): Zombie, Shooting, 3D, Horde Survival, Casual
**Orientation:** Both (the game adapts to portrait and landscape)
**Mobile friendly:** Yes (touch controls, tested at 360×640 and 390×844)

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
7. Open the portal's preview/QA tool, then play level 1, pause and resume, finish a level, and open the hangar.
8. Submit.

## Done already (SDK requirements)

- The SDK is initialised first. loadingStart/loadingStop are sent around the loading screen.
- gameplayStart is sent only on deployment, resume or revive. gameplayStop is sent on pause, game over, results and menu. Duplicates are never sent, and no events are sent during ads.
- happytime fires on level clear.
- Platform mute (muteAudio and its listener) overrides the in-game sound toggle.
- Progress is saved with the Data module, and the platform copy wins on load. localStorage is the fallback, and the game still works when storage is blocked.
- Midgame ads play only between levels, never before the first level. While an ad plays, the game is paused and muted and input is blocked.
- Rewarded ads are only in the Full build and pay out only when the ad finishes. Their buttons are hidden when ads are unavailable or an ad blocker is found, and they are marked 🎬.
- Only the CrazyGames SDK is loaded from outside. Music loads after the menu appears.
- The infected models and animations are adapted from CC0 Mint models and Quaternius animations. See game/CREDITS.txt for adaptations and other third-party licenses.
