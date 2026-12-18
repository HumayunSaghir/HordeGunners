// CrazyGames SDK v3 wrapper. Without the SDK (opening index.html from disk, or any other host) the
// game runs standalone: no events, no ads, and rewarded buttons are hidden.
//
// Rules followed here:
// - sdk.init() first; loadingStart when loading begins, loadingStop when the menu is ready.
// - gameplayStart only when the player presses PLAY, resumes or revives; gameplayStop on pause,
//   game over, results and menu. Never the same event twice in a row; no event while an ad plays.
// - happytime on big moments (level cleared, boss killed).
// - muteAudio setting (and its change listener) wins over the game's own sound toggle.
// - Progress uses the Data module, with localStorage as the fallback; the platform copy wins on load.
// - Touch controls follow sdk.user.systemInfo.device.type.
// - Ads (full build only): midgame only between levels, never before the first level of a visit;
//   rewarded only for bonuses. While an ad plays the game is paused, input is blocked and audio is
//   muted once the ad starts. A reward is granted only when the ad finished, once per ad.
//   Rewarded buttons are hidden when ads are unavailable (no-ads build, ad blocker, adsDisabled).
'use strict'
const Portal = {
  sdk: null, on: false, playing: false, inAd: false, adsOK: false, loading: false, levelsThisVisit: 0,
  noAdsBuild: !!window.GAME_NO_ADS,

  async init() {
    const CG = window.CrazyGames && window.CrazyGames.SDK
    if (CG) {
      try {
        await CG.init()
        if (CG.environment !== 'disabled') { this.sdk = CG; this.on = true }
      } catch (e) { this.sdk = null; this.on = false }
    }
    if (!this.on) return
    const sdk = this.sdk
    this.call(() => sdk.game.loadingStart()); this.loading = true
    // Platform mute setting.
    try {
      Sound.setPlatformMute(!!(sdk.game.settings && sdk.game.settings.muteAudio))
      sdk.game.addSettingsChangeListener(s => { Sound.setPlatformMute(!!(s && s.muteAudio)); if (typeof UI !== 'undefined') UI.syncSound() })
    } catch (e) { }
    // Touch layout from the platform's device type.
    try {
      const t = sdk.user.systemInfo.device.type
      if (t) Input.setTouch(t !== 'desktop')
    } catch (e) { }
    // Saved progress: the platform copy wins.
    try {
      const s = sdk.data.getItem(SAVE_KEY)
      if (s) { Save.adopt(JSON.parse(s)); Store.set(SAVE_KEY, Save.json()) }
      else sdk.data.setItem(SAVE_KEY, Save.json())
    } catch (e) { }
    // Ads.
    this.adsOK = !this.noAdsBuild
    if (this.adsOK) {
      try { if (await sdk.ad.hasAdblock()) this.adsOK = false } catch (e) { this.adsOK = false }
    }
  },
  call(f) { try { f() } catch (e) { } },
  persist(json) { if (this.on) this.call(() => this.sdk.data.setItem(SAVE_KEY, json)) },
  loaded() { if (this.on && this.loading) { this.loading = false; this.call(() => this.sdk.game.loadingStop()) } },
  gameplay(start) {
    if (!this.on || this.inAd || this.playing === start) return
    this.playing = start
    this.call(() => start ? this.sdk.game.gameplayStart() : this.sdk.game.gameplayStop())
  },
  happy() { if (this.on && !this.inAd) this.call(() => this.sdk.game.happytime()) },

  get rewardedAvailable() { return this.on && this.adsOK && !this.noAdsBuild },

  // Out-of-lives ads may not appear on every defeat: at most one offer every three minutes.
  nextRevive: 0,
  reviveOffer() {
    if (!this.rewardedAvailable || performance.now() < this.nextRevive) return false
    this.nextRevive = performance.now() + 180000
    return true
  },

  // Midgame ad at a natural break. Never before the first level of a visit.
  midgame() {
    if (!this.rewardedAvailable || this.levelsThisVisit < 1) return Promise.resolve(false)
    return this.ad('midgame')
  },
  // Resolves true only if the rewarded ad played to the end.
  rewarded() {
    if (!this.rewardedAvailable) return Promise.resolve(false)
    return this.ad('rewarded')
  },
  ad(type) {
    return new Promise(resolve => {
      this.gameplay(false)
      this.inAd = true; this.block(true); Input.enabled = false; Input.reset()
      let done = false
      const finish = ok => {
        if (done) return
        done = true
        this.inAd = false; this.block(false); Input.enabled = true
        Sound.adPause(false)
        resolve(ok)
      }
      try {
        this.sdk.ad.requestAd(type, {
          adStarted: () => Sound.adPause(true),
          adFinished: () => finish(true),
          adError: err => {
            const code = err && (err.code || err)
            if (code === 'adsDisabled' || code === 'adblock') { this.adsOK = false; if (typeof UI !== 'undefined') UI.refreshAds() }
            finish(false)
          },
        })
      } catch (e) { finish(false) }
    })
  },
  // Transparent layer that swallows clicks and taps while an ad plays.
  block(on) {
    let el = document.getElementById('adShield')
    if (!el) { el = document.createElement('div'); el.id = 'adShield'; document.body.appendChild(el) }
    el.style.display = on ? 'block' : 'none'
  },
}
