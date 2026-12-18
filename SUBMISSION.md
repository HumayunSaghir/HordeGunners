# Horde Gunners: CrazyGames submission

Review build. The existing store media shows the earlier version. Hold all cover and trailer work until gameplay approval.

## Form fields

**Title:** Horde Gunners

**Short description** (one line):
Defend a suspension bridge against a zombie horde. Shoot the blue targets to earn guns and supplies, shoot open explosive containers and dodge a giant’s attacks.

**Full description:**
Horde Gunners is a fast arcade squad shooter. Lead an auto-firing squad from a flooded city through a container port, a snowy pass, a refinery and a neon skyline. Slide them left and right while the horde shambles, runs and sprints toward you. Watch for lunging runners, armored Breakers, ice spitters, explosive carriers and Shifters that dodge across lanes. Each district has its own boss. Watch the landing circles for rebounds, ice volleys and delayed eruptions. Charge Overdrive through time and kills, then trigger rapid fire. Clear every zombie on the bridge to draw out the giant boss, then dodge the debris it throws.

Land 20 shots on the blue target to unlock the AK-47 from the starting rifle. Keep shooting targets for reinforcements, fire rate upgrades and healing. Shoot the numbered red containers on the right to unleash a blast or upgrade your weapons.

Replay sectors from the Route screen to improve your stars. Clear all five sectors in a tour with at least ten stars in total to unlock your next permanent rifle. A rotating daily campaign mission pays 150 coins.

Pick an attachment and formation in Upgrades. Watch the road for danger zones, choose a field upgrade as the horde thins, and line up your rifles with the boss’s gold armor targets.

Play Endless Survival with four riflemen. Race for the five best scores on your save, unlock weekly uniforms and earn 300 coins per completed weekly mission. Finish a run from the pause screen or fight to the last gunner.

Try the daily raid with two riflemen and 45 seconds on the clock. Chain kills for a personal best and earn 75 coins for your first survival each day.

Earn coins and up to 3 stars every level, chain kill streaks for bonus coins, claim a daily gift and complete missions. Spend coins on permanent gunners, damage, fire rate and a stronger starting weapon. Levels get harder as you go, so smart upgrades matter.

Features:
- Endless levels, each ending in a boss fight
- 20 automatic rifles with recorded gunfire, from the AR-01 to the AR-20 Apex
- Start with 8 gunners and grow to 13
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
- Only the CrazyGames SDK is loaded from outside. Music loads after the menu appears.
- The infected models and animations are adapted from CC0 Mint models and Quaternius animations. See game/CREDITS.txt for adaptations and other third-party licenses.
