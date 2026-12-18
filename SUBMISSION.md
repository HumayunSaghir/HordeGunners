# Horde Gunners: CrazyGames submission

Review build. The existing store media shows the earlier version. Hold all cover and trailer work until gameplay approval.

## Form fields

**Title:** Horde Gunners

**Short description** (one line):
Hold the street with your squad against the zombie horde: shoot rolling crates for real-world guns, fire through gates to multiply bullets and take down the giant boss.

**Full description:**
Horde Gunners is a fast arcade squad shooter. Your soldiers hold a barricade line in a ruined city street and fire on their own. Slide them left and right while the horde shambles, runs and sprints toward you. Watch the edges of the screen for flanking runners. Charge Overdrive through time and kills, then trigger four seconds of rapid fire. Every level ends with a giant boss that hurls debris you have to dodge.

Reward crates roll down the street toward you: shoot them open before they roll past. They upgrade your gun (pistol → SMG → AK-47 → M4 carbine → pump shotgun → sniper rifle → machine gun → flamethrower), raise your fire rate or damage, add a gunner or heal the squad. Red barrels explode and blow the horde apart. Fire through glowing gates to double or triple your bullets, or let a +1 gate reach you to recruit extra gunners.

Try the daily raid with two riflemen and 45 seconds on the clock. Chain kills for a personal best and earn 75 coins for your first survival each day.

Earn coins and up to 3 stars every level, chain kill streaks for bonus coins, claim a daily gift and complete missions. Spend coins on permanent gunners, damage, fire rate and a stronger starting weapon. Levels get harder as you go, so smart upgrades matter.

Features:
- Endless levels, each ending in a boss fight
- 8 weapons with real gun sounds, from pistol to flamethrower
- Squad of up to 8 gunners
- Daily gift, missions, stars and kill streaks
- Permanent upgrades in the hangar
- Works on phones, tablets and desktop

**Controls:**
- Desktop: drag with the mouse, or use A/D or the arrow keys, to move the squad. Shooting is automatic. Space activates Overdrive. P or Esc pauses.
- Mobile: drag anywhere on the screen to move the squad. Tap Overdrive when charged.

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

Launch media is pending review. Leave the existing files in `store/` out of this build.

To rebuild the folders, run in PowerShell inside the project folder:
`powershell -ExecutionPolicy Bypass -File .\package.ps1`

## Checklist

1. Run `package.ps1` and make sure it prints both builds with no errors.
2. Optional: test on your phone. Run `node dev/serve.cjs 8080 release/CrazyGames-Basic`, then open the printed address on a phone on the same Wi-Fi.
3. Go to the CrazyGames Developer Portal → Submit game.
4. Fill in the title, descriptions, controls, category, tags and orientation from above.
5. Upload the folder `release/CrazyGames-Basic` as the game files.
6. Wait for approval of updated launch media before uploading covers or videos.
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
- Only the CrazyGames SDK is loaded from outside. Size about 4.2 MB in total; the music (1.6 MB of it) loads after the menu appears.
- All third-party models, sounds and music are CC0 (public domain); see `game/CREDITS.txt` and the in-game Credits screen.
