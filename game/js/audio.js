// All sound is synthesised with Web Audio: no sound files are downloaded.
// Audio starts after the first user input (browser rule). The platform's mute setting wins over the
// game's own sound toggle; during ads the whole audio context is suspended.
'use strict'
const Sound = {
  ctx: null, master: null, sfxBus: null, musicBus: null, noise: null, comp: null,
  platformMute: false, adPaused: false, last: Object.create(null),
  flameGain: null, musicMode: 'menu', musicOn: false, _step: 0, _next: 0, _timer: 0,

  get muted() { return this.platformMute || !Save.d.sound },

  unlock() {
    if (!this.ctx) {
      try { this.create() } catch (e) { this.ctx = null; return }
    }
    if (this.ctx.state === 'suspended' && !this.adPaused) this.ctx.resume().catch(() => { })
    if (!this.musicOn) this.startMusic()
  },

  create() {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    const c = this.ctx = new AC()
    this.comp = c.createDynamicsCompressor()
    this.comp.threshold.value = -14; this.comp.knee.value = 10; this.comp.ratio.value = 4
    this.comp.attack.value = 0.003; this.comp.release.value = 0.18
    this.master = c.createGain(); this.master.connect(this.comp); this.comp.connect(c.destination)
    this.sfxBus = c.createGain(); this.sfxBus.connect(this.master)
    this.musicBus = c.createGain(); this.musicBus.connect(this.master)
    // One second of white noise shared by every noise-based sound.
    const n = c.sampleRate, buf = c.createBuffer(1, n, n), d = buf.getChannelData(0)
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1
    this.noise = buf
    // Continuous flamethrower roar, faded in while the squad uses the flamethrower.
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 9; lg.gain.value = 250
    lfo.connect(lg); lg.connect(bp.frequency); lfo.start()
    this.flameGain = c.createGain(); this.flameGain.gain.value = 0
    src.connect(bp); bp.connect(this.flameGain); this.flameGain.connect(this.sfxBus); src.start()
    this.apply()
  },

  // Applies mute and volume settings.
  apply() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.master.gain.setTargetAtTime(this.muted ? 0 : 1, t, 0.02)
    this.sfxBus.gain.setTargetAtTime(Save.d.sfx * 0.9, t, 0.02)
    this.musicBus.gain.setTargetAtTime(Save.d.music * 0.42, t, 0.05)
  },
  setPlatformMute(on) { this.platformMute = !!on; this.apply() },
  // Ads: stop every sound while the ad plays.
  adPause(on) {
    this.adPaused = on
    if (!this.ctx) return
    if (on) this.ctx.suspend().catch(() => { })
    else this.ctx.resume().catch(() => { })
  },

  // ---- building blocks ----
  ok(key, gap) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return false
    const t = this.ctx.currentTime
    if (gap && this.last[key] !== undefined && t - this.last[key] < gap) return false
    this.last[key] = t
    return true
  },
  noiseHit(t, dur, type, freq, q, gain, freqEnd, bus) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.noise
    f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur)
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur)
    s.connect(f); f.connect(g); g.connect(bus || this.sfxBus)
    s.start(t, Math.random() * 0.8, dur + 0.05)
  },
  tone(t, type, f0, f1, dur, gain, bus, attack) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain()
    o.type = type; o.frequency.setValueAtTime(f0, t)
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur)
    if (attack) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack) }
    else g.gain.setValueAtTime(gain, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g); g.connect(bus || this.sfxBus)
    o.start(t); o.stop(t + dur + 0.05)
  },

  // ---- game sounds ----
  // n = number of shooters firing together: louder, but never one sound per bullet.
  shot(w, n) {
    if (w === 4) return
    if (!this.ok('shot' + w, [0.07, 0.065, 0.08, 0.1][w])) return
    const t = this.ctx.currentTime, v = Math.min(1.5, 0.75 + 0.12 * (n || 1)), p = U.rand(0.92, 1.08)
    if (w === 0) { this.noiseHit(t, 0.09, 'bandpass', 2300 * p, 1.1, 0.34 * v); this.tone(t, 'square', 330 * p, 90, 0.06, 0.07 * v) }
    else if (w === 1) { this.noiseHit(t, 0.05, 'bandpass', 3200 * p, 1.2, 0.26 * v); this.tone(t, 'square', 420 * p, 140, 0.04, 0.05 * v) }
    else if (w === 2) { this.noiseHit(t, 0.16, 'lowpass', 2200 * p, 0.7, 0.42 * v, 500); this.tone(t, 'sine', 150 * p, 42, 0.12, 0.35 * v); this.noiseHit(t, 0.03, 'highpass', 4500, 0.7, 0.2 * v) }
    else if (w === 3) { this.noiseHit(t, 0.32, 'lowpass', 1500 * p, 0.7, 0.55 * v, 250); this.tone(t, 'sine', 115 * p, 34, 0.24, 0.5 * v) }
  },
  flame(level) {
    if (!this.flameGain) return
    this.flameGain.gain.setTargetAtTime(level * 0.32, this.ctx.currentTime, 0.06)
  },
  hit() { if (this.ok('hit', 0.035)) this.noiseHit(this.ctx.currentTime, 0.03, 'highpass', 3500, 0.8, 0.07) },
  crate() {
    if (!this.ok('crate', 0.05)) return
    const t = this.ctx.currentTime
    this.tone(t, 'triangle', U.rand(420, 520), 260, 0.06, 0.13); this.noiseHit(t, 0.03, 'bandpass', 1300, 2, 0.1)
  },
  kill() {
    if (!this.ok('kill', 0.045)) return
    const t = this.ctx.currentTime
    this.noiseHit(t, 0.14, 'lowpass', 800, 1, 0.26, 150); this.tone(t, 'sine', U.rand(180, 240), 55, 0.12, 0.18)
  },
  groan() {
    if (!this.ok('groan', 0.9)) return
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain()
    const lfo = c.createOscillator(), lg = c.createGain(), base = U.rand(75, 130), dur = U.rand(0.7, 1.3)
    o.type = 'sawtooth'; o.frequency.setValueAtTime(base, t); o.frequency.linearRampToValueAtTime(base * 0.75, t + dur)
    lfo.frequency.value = U.rand(4, 7); lg.gain.value = base * 0.06; lfo.connect(lg); lg.connect(o.frequency)
    f.type = 'bandpass'; f.frequency.setValueAtTime(U.rand(420, 650), t); f.Q.value = 3
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.13, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(f); f.connect(g); g.connect(this.sfxBus)
    o.start(t); lfo.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05)
  },
  explode(big) {
    if (!this.ok('boom', 0.08)) return
    const t = this.ctx.currentTime, s = big ? 1 : 0.6
    this.noiseHit(t, 0.9 * s + 0.2, 'lowpass', 1400, 0.8, 0.85 * s, 120)
    this.tone(t, 'sine', 90, 28, 0.7 * s, 0.8 * s)
  },
  coin() {
    if (!this.ok('coin', 0.06)) return
    const t = this.ctx.currentTime
    this.tone(t, 'sine', 1320, 0, 0.08, 0.07); this.tone(t + 0.055, 'sine', 1760, 0, 0.12, 0.07)
  },
  pickup() {
    if (!this.ok('pickup', 0.1)) return
    const t = this.ctx.currentTime
    ;[523, 659, 784, 1046].forEach((f, i) => this.tone(t + i * 0.065, 'triangle', f, 0, 0.18, 0.2))
    this.noiseHit(t, 0.12, 'bandpass', 2500, 1, 0.15)
  },
  gate() {
    if (!this.ok('gate', 0.25)) return
    const t = this.ctx.currentTime
    this.tone(t, 'sine', 600, 1400, 0.18, 0.12); this.tone(t + 0.05, 'triangle', 900, 1800, 0.16, 0.06)
  },
  hurt() {
    if (!this.ok('hurt', 0.14)) return
    const t = this.ctx.currentTime
    this.tone(t, 'square', 230, 110, 0.14, 0.12); this.noiseHit(t, 0.08, 'lowpass', 900, 1, 0.2)
  },
  fall() { if (this.ok('fall', 0.2)) { const t = this.ctx.currentTime; this.tone(t, 'sawtooth', 300, 70, 0.5, 0.14); this.noiseHit(t + 0.2, 0.2, 'lowpass', 500, 1, 0.3) } },
  whoosh() { if (this.ok('whoosh', 0.2)) this.noiseHit(this.ctx.currentTime, 0.5, 'bandpass', 300, 2, 0.22, 1600) },
  roar() {
    if (!this.ok('roar', 1)) return
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), o2 = c.createOscillator(), ws = c.createWaveShaper(), f = c.createBiquadFilter(), g = c.createGain()
    const curve = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 4) }
    ws.curve = curve
    o.type = 'sawtooth'; o.frequency.setValueAtTime(95, t); o.frequency.linearRampToValueAtTime(130, t + 0.3); o.frequency.exponentialRampToValueAtTime(45, t + 1.6)
    o2.type = 'square'; o2.frequency.setValueAtTime(63, t); o2.frequency.exponentialRampToValueAtTime(31, t + 1.6)
    f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(250, t + 1.6)
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.45, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.7)
    o.connect(ws); o2.connect(ws); ws.connect(f); f.connect(g); g.connect(this.sfxBus)
    o.start(t); o2.start(t); o.stop(t + 1.8); o2.stop(t + 1.8)
    this.noiseHit(t, 1.4, 'lowpass', 600, 1, 0.3, 150)
  },
  click() { if (this.ok('click', 0.03)) this.tone(this.ctx.currentTime, 'sine', 880, 660, 0.05, 0.1) },
  win() {
    if (!this.ok('win', 1)) return
    const t = this.ctx.currentTime
    ;[392, 523, 659, 784, 1046].forEach((f, i) => { this.tone(t + i * 0.1, 'triangle', f, 0, 0.35, 0.18); this.tone(t + i * 0.1, 'square', f / 2, 0, 0.2, 0.04) })
  },
  lose() {
    if (!this.ok('lose', 1)) return
    const t = this.ctx.currentTime
    ;[392, 330, 262, 196].forEach((f, i) => this.tone(t + i * 0.18, 'triangle', f, f * 0.97, 0.4, 0.18))
  },

  // ---- music: a small step sequencer with look-ahead scheduling ----
  setMusic(mode) { this.musicMode = mode },
  startMusic() {
    if (!this.ctx || this.musicOn) return
    this.musicOn = true; this._step = 0; this._next = this.ctx.currentTime + 0.1
    this._timer = setInterval(() => this.schedule(), 60)
  },
  schedule() {
    const c = this.ctx
    if (!c || c.state !== 'running') return
    const stepDur = 60 / (this.musicMode === 'boss' ? 128 : 112) / 4
    if (this._next < c.currentTime - 0.5) this._next = c.currentTime + 0.05 // resumed after a pause
    while (this._next < c.currentTime + 0.25) { this.playStep(this._step, this._next, stepDur); this._step++; this._next += stepDur }
  },
  playStep(i, t, sd) {
    if (this.muted) return
    const bus = this.musicBus, m = this.musicMode, s = i % 16, bar = (i >> 4) % 4
    const roots = [110, 87.31, 73.42, 82.41]               // A, F, D, E
    const chords = [[220, 261.6, 329.6], [174.6, 220, 261.6], [146.8, 174.6, 220], [164.8, 207.7, 246.9]]
    const r = roots[bar]
    if (s === 0) for (const f of chords[bar]) this.tone(t, 'triangle', f, 0, sd * 16, m === 'menu' ? 0.05 : 0.035, bus, 0.25)
    const bassPat = m === 'menu' ? [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0] : [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0]
    if (bassPat[s]) this.bass(t, r * (s === 14 && m !== 'menu' ? 2 : 1), sd * 1.6)
    if (m === 'menu') { if (s % 4 === 2) this.noiseHit(t, 0.03, 'highpass', 8000, 0.7, 0.025, 0, bus); return }
    if (s === 0 || s === 8 || (s === 10 && bar % 2) || (m === 'boss' && s === 6)) this.tone(t, 'sine', 140, 42, 0.16, 0.6, bus)
    if (s === 4 || s === 12) { this.noiseHit(t, 0.14, 'bandpass', 1800, 0.8, 0.22, 900, bus); this.tone(t, 'triangle', 190, 120, 0.08, 0.1, bus) }
    if (s % 2 === 0 || m === 'boss') this.noiseHit(t, s % 4 === 2 ? 0.06 : 0.025, 'highpass', 7500, 0.7, 0.045, 0, bus)
    if (m === 'boss' && s % 4 === 3) this.tone(t, 'square', r * 4, r * 4, 0.08, 0.025, bus)
  },
  bass(t, f, dur) {
    const c = this.ctx, o = c.createOscillator(), fl = c.createBiquadFilter(), g = c.createGain()
    o.type = 'sawtooth'; o.frequency.value = f
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(700, t); fl.frequency.exponentialRampToValueAtTime(160, t + dur); fl.Q.value = 4
    g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(fl); fl.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + dur + 0.05)
  },
}
