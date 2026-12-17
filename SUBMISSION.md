# Horde Gunners: CrazyGames submission

Submit **before 20 Dec 2026**. CrazyGames pauses new submissions from 21 Dec to 10 Jan.

## Form fields

**Title:** Horde Gunners

**Short description** (one line):
Lead a squad of gunners down a zombie-filled road: shoot crates for upgrades, fire through gates to multiply bullets and smash the boss.

**Full description:**
Horde Gunners is a fast arcade squad shooter. Slide your squad across the road while it fires on its own. Zombies pour in, with quick runners and tough brutes, and every level ends with a giant boss that hurls debris you have to dodge.

Shoot reward crates until they burst. They upgrade your weapon (pistol → SMG → rifle → shotgun → flamethrower), raise your fire rate or damage, add a gunner, heal the squad or throw a grenade. Fire through glowing gates to double or triple your bullets, or walk through them to recruit extra gunners.

Earn coins every level and spend them in the hangar. Recruit permanent squad members, upgrade damage and fire rate, and unlock a stronger starting weapon. Levels get harder as you go, so smart upgrades matter.

Features:
- Endless levels, each ending in a boss fight
- 5 weapons, from pistol to flamethrower
- Squad of up to 10 gunners
- Permanent upgrades in the hangar
- Works on phones, tablets and desktop

**Controls:**
- Desktop: drag with the mouse, or use A/D or the arrow keys, to move the squad. Shooting is automatic. P or Esc pauses.
- Mobile: drag anywhere on the screen to move the squad.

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
- gameplayStart is sent only on PLAY, resume or revive. gameplayStop is sent on pause, game over, results and menu. Duplicates are never sent, and no events are sent during ads.
- happytime fires on level clear.
- Platform mute (muteAudio and its listener) overrides the in-game sound toggle.
- Progress is saved with the Data module, and the platform copy wins on load. localStorage is the fallback, and the game still works when storage is blocked.
- Midgame ads play only between levels, never before the first level. While an ad plays, the game is paused and muted and input is blocked.
- Rewarded ads are only in the Full build and pay out only when the ad finishes. Their buttons are hidden when ads are unavailable or an ad blocker is found, and they are purple and marked 🎬.
- Only the CrazyGames SDK is loaded from outside. Size about 0.8 MB.
