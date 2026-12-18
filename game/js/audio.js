// Sound: real gunshot recordings per weapon (CC0, The Free Firearm Sound Library), three music
// tracks (see credits) that cross-fade between menu, battle and boss, and synthesised effects.
// Audio starts after the first user input (browser rule). The platform's mute setting wins over the
// game's own toggle; during ads the whole audio context is suspended.
'use strict'
const Sound = {
  ctx: null, master: null, sfxBus: null, musicBus: null, noise: null, comp: null,
  platformMute: false, adPaused: false, last: Object.create(null),
  musicMode: 'menu', musicOn: false, shots: {}, voices: Object.create(null),
  tracks: {}, cur: null, curKey: '',

  get muted() { return this.platformMute || !Save.d.sound },

  unlock() {
    if (!this.ctx) {
      try { this.create() } catch (e) { this.ctx = null; return }
    }
    this.sync()
    if (this.ctx && !this.musicOn) { this.musicOn = true; this.playMusic() }
  },

  // Builds the audio graph and decodes the music before any input, so the first tap is heard at once.
  // Where the browser allows sound without a tap, the menu music simply starts.
  prepare() { this.unlock() },

  create() {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    const c = this.ctx = new AC()
    this.comp = c.createDynamicsCompressor()
    this.comp.threshold.value = -12; this.comp.knee.value = 8; this.comp.ratio.value = 5
    this.comp.attack.value = 0.002; this.comp.release.value = 0.16
    this.master = c.createGain(); this.master.connect(this.comp); this.comp.connect(c.destination)
    this.sfxBus = c.createGain(); this.sfxBus.connect(this.master)
    this.musicBus = c.createGain(); this.musicBus.connect(this.master)
    // Short room reverb for gunshots and explosions (a street between buildings).
    this.verb = c.createConvolver(); this.verb.buffer = this.impulse(.86, 3.1)
    this.verbSend = c.createGain(); this.verbSend.gain.value = 0.22
    this.verbSend.connect(this.verb); this.verb.connect(this.sfxBus)
    const n = c.sampleRate, buf = c.createBuffer(1, n, n), d = buf.getChannelData(0)
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1
    this.noise = buf
    // Stereo bridge ambience. Wind excites the cables at two slightly detuned pitches.
    // Each channel has an independent gust period and shares the game's audio controls.
    this.bridgeBed=c.createGain()
    this.bridgeBed.connect(this.sfxBus)
    for(const side of [-1,1]){
      const src=c.createBufferSource(),wind=c.createBiquadFilter(),gust=c.createOscillator()
      const depth=c.createGain(),level=c.createGain(),resonance=c.createBiquadFilter()
      src.buffer=buf;src.loop=true
      wind.type='lowpass';wind.frequency.value=495;wind.Q.value=.8
      gust.frequency.value=side===1?.093:.061
      depth.gain.value=315;gust.connect(depth);depth.connect(wind.frequency)
      resonance.type='bandpass';resonance.frequency.value=side===1?148:146;resonance.Q.value=29
      level.gain.value=.092
      src.connect(wind);wind.connect(level)
      src.connect(resonance);resonance.connect(level)
      const pan=c.createStereoPanner?c.createStereoPanner():c.createGain()
      if(pan.pan)pan.pan.value=side*.8
      level.connect(pan);pan.connect(this.bridgeBed)
      gust.start();src.start(0,side===1?.42:0)
    }
    this.apply()
    this.loadShots()
    this.loadMusic()
  },
  impulse(sec, decay) {
    const c = this.ctx, n = Math.floor(c.sampleRate * sec), b = c.createBuffer(2, n, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay) * (i < 400 ? i / 400 : 1) }
    return b
  },
  // Decodes the embedded MP3s; trims the encoder's leading silence so shots are instant.
  decode(b64, cb) {
    const bin = atob(b64), u = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i)
    const done = buf => {
      const d = buf.getChannelData(0)
      let s = 0; while (s < d.length && s < 8000 && Math.abs(d[s]) < 0.004) s++
      cb(buf, s / buf.sampleRate)
    }
    try {
      const p = this.ctx.decodeAudioData(u.buffer, done, () => { })
      if (p && p.catch) p.catch(() => { })
    } catch (e) { }
  },
  loadShots() {
    const S = window.ASSET_SFX
    if (!S) return
    for (const k in S) { this.shots[k] = []; for (const b of S[k]) this.decode(b, (buf, off) => this.shots[k].push({ buf, off })) }
  },
  // Music scripts load after the game code. The track needed first is requested during the loading
  // screen, the others once the menu is up. Works from file:// too.
  wanted: Object.create(null),
  preload(keys = ['menu', 'battle', 'boss']) {
    window.onMusicLoaded = k => this.musicReady(k)
    for (const k of keys) {
      if (this.wanted[k]) continue
      this.wanted[k] = true
      const s = document.createElement('script'); s.src = 'js/music-' + k + '.js'; s.async = true
      s.onerror = () => { }
      document.head.appendChild(s)
    }
  },
  loadMusic() {
    for (const k of ['menu', 'battle', 'boss']) if (window.ASSET_MUSIC && window.ASSET_MUSIC[k]) this.musicReady(k)
  },
  musicReady(k) {
    const M = window.ASSET_MUSIC && window.ASSET_MUSIC[k]
    if (!M || this.tracks[k] || !this.ctx) return
    this.tracks[k] = 'loading'
    this.decode(M.data, (buf, off) => { this.tracks[k] = { buf, off, loop: M.loop }; M.data = null; if (this.musicOn) this.playMusic() })
  },

  // Applies mute and volume settings.
  apply() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.master.gain.setTargetAtTime(this.muted ? 0 : 1, t, 0.02)
    this.sfxBus.gain.setTargetAtTime(Save.d.sfx * 0.85, t, 0.02)
    this.musicBus.gain.setTargetAtTime(Save.d.music * 0.6 * (this.duck ? 0.45 : 1), t, 0.08)
  },
  setPlatformMute(on) { this.platformMute = !!on; this.apply() },
  setDuck(on) { this.duck = on; this.apply() },
  adPause(on) {
    this.adPaused = on
    this.sync()
  },
  // Silent while an ad plays or the page is in the background (other app, other tab, locked phone).
  away: false,
  background(on) { this.away = on; this.sync() },
  sync() {
    if (!this.ctx) return
    if (this.adPaused || this.away) this.ctx.suspend().catch(() => { })
    else if (this.ctx.state !== 'running') this.ctx.resume().catch(() => { })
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
    s.loop=true; s.start(t, Math.random() * 0.8, dur + 0.05)
    return g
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
  sample(entry, t, gain, rate, pan, verb) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain()
    s.buffer = entry.buf; s.playbackRate.value = rate
    g.gain.value = gain
    let out = g
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p }
    s.connect(g); out.connect(this.sfxBus)
    if (verb) { const v = c.createGain(); v.gain.value = verb; out.connect(v); v.connect(this.verbSend) }
    s.start(t, entry.off)
    return s
  },

  // ---- gunshots: the recorded sound of each gun ----
  // key = weapon sound key, n = gunners firing in this step, x = squad position for panning.
  shot(key, n, x, pitch=1, tone=180) {
    const list = this.shots[key]
    const gap = .05
    if (!this.ok('shot' + key, gap)) return
    const t = this.ctx.currentTime, v = Math.min(1.35, 0.62 + 0.16 * Math.sqrt(n || 1))
    // Keep a few voices per gun: a squad of rifles is a wall of fire, not a mess.
    const active = this.voices[key] || 0
    if (list && list.length && active < 7) {
      const e = list[Math.floor(Math.random() * list.length)]
      const rate = pitch * U.rand(.975,1.025)
      const src = this.sample(e, t, v * 0.61, rate, x ? U.clamp(x / 9, -0.5, 0.5) : 0, pitch<.95?.42:.30)
      this.voices[key] = active + 1
      src.onended = () => { this.voices[key]-- }
      // Body, delayed bolt action and a short open-air reflection.
      const heavy=pitch<.95
      if(this.ok('report',heavy?.13:.085)){
        this.tone(t,'sine',tone,heavy?38:68,heavy?.22:.106,v*(heavy?.39:.22))
        this.noiseHit(t+.024*pitch,heavy?.058:.035,'highpass',tone*20,.9,heavy?.094:.062,2200)
        if(heavy)this.tone(t+.018,'triangle',tone*.66,52,.12,.09*v)
        else if(pitch>1.08)this.tone(t+.03,'triangle',tone*4,230,.042,.058*v)
        this.noiseHit(t+.104,.27,'bandpass',1180,.76,.085,395,this.verbSend)
      }
    } else if (!list || !list.length) {
      // Fallback while the recordings decode.
      this.noiseHit(t, 0.09, 'bandpass', 2300, 1.1, 0.3 * v); this.tone(t, 'square', 300, 90, 0.06, 0.06 * v)
    }
  },
  plate(){
    if(!this.ok('plate',.11))return
    const t=this.ctx.currentTime
    this.noiseHit(t,.12,'highpass',2500,1.1,.19,1200)
    this.tone(t,'triangle',1120,455,.17,.095)
    this.tone(t+.045,'sine',634,240,.19,.07)
  },
  // Bullet hitting flesh: a short wet thump.
  hit() {
    if (!this.ok('hit', 0.04)) return
    const t = this.ctx.currentTime
    this.noiseHit(t, 0.05, 'lowpass', U.rand(1400, 2200), 1.4, 0.11, 300); this.tone(t, 'sine', U.rand(160, 220), 70, 0.05, 0.06)
  },
  rail(progress) {
    if(!this.ok('rail',.065))return
    const t=this.ctx.currentTime,f=510*Math.pow(2,progress)
    this.noiseHit(t,.042,'bandpass',3500,1.6,.19,1400)
    this.tone(t,'sine',f,f*.97,.18,.11)
    this.tone(t,'sine',f*2.68,f*2.6,.073,.04)
  },
  crate() {
    if (!this.ok('crate', 0.05)) return
    const t = this.ctx.currentTime
    this.tone(t, 'triangle', U.rand(300, 380), 170, 0.07, 0.14); this.noiseHit(t, 0.05, 'bandpass', 900, 2.5, 0.14)
  },
  kill() {
    if (!this.ok('kill', 0.05)) return
    const t = this.ctx.currentTime
    this.noiseHit(t, 0.22, 'lowpass', 1100, 1.2, 0.3, 140); this.tone(t, 'sine', U.rand(130, 170), 45, 0.18, 0.22)
    this.noiseHit(t + 0.03, 0.08, 'bandpass', 2600, 3, 0.08)
  },
  // Zombie moan: a voiced source through two vowel formants.
  heartbeat() {
    if (!this.ok('pulse', .45)) return
    const t = this.ctx.currentTime
    this.tone(t,'sine',105,41,.18,.31)
    this.tone(t+.17,'sine',87,38,.2,.22)
  },
  signal(side) {
    if (!this.ok('signal', .8)) return
    const t = this.ctx.currentTime
    const pan = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null
    if (pan) { pan.pan.value = side*.8; pan.connect(this.sfxBus) }
    this.noiseHit(t,1.1,'lowpass',440,1,.25,65,pan)
    for (const d of [0,.36]) this.tone(t+d,'triangle',295,220,.32,.15,pan)
  },
  stomp(weight) {
    if (!this.ok('stomp', .38)) return
    const t=this.ctx.currentTime
    this.noiseHit(t,.26,'lowpass',590,1,.52*weight,90)
    this.tone(t,'sine',97,30,.4,.48*weight)
  },
  groan(far, pan = 0) {
    if (!this.ok('groan', 0.7)) return
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain()
    const base = U.rand(56, 87), dur = U.rand(0.9, 1.7)
    o.type = 'sawtooth'; o.frequency.setValueAtTime(base, t); o.frequency.linearRampToValueAtTime(base * U.rand(0.65, 0.85), t + dur)
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = U.rand(5, 9); lg.gain.value = base * 0.08; lfo.connect(lg); lg.connect(o.frequency)
    const f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(), mix = c.createGain()
    f1.type = 'bandpass'; f1.frequency.setValueAtTime(U.rand(500, 700), t); f1.frequency.linearRampToValueAtTime(U.rand(350, 450), t + dur); f1.Q.value = 6
    f2.type = 'bandpass'; f2.frequency.setValueAtTime(U.rand(900, 1200), t); f2.Q.value = 8
    const breath=c.createBufferSource()
    breath.buffer=this.noise; breath.loop=true
    breath.connect(f1); breath.connect(f2); breath.start(t); breath.stop(t+dur)
    o.connect(f1); o.connect(f2); f1.connect(mix); f2.connect(mix)
    const v = far ? 0.12 : 0.22
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    mix.connect(g)
    let out = g
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p }
    out.connect(this.sfxBus); const vs = c.createGain(); vs.gain.value = 0.5; out.connect(vs); vs.connect(this.verbSend)
    o.start(t); lfo.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05)
  },
  attack() { if (this.ok('attack', 0.15)) { const t = this.ctx.currentTime; this.noiseHit(t, 0.12, 'bandpass', 1500, 1.5, 0.18, 600); this.tone(t, 'sawtooth', 160, 90, 0.15, 0.06) } },
  explode(big) {
    if (!this.ok('boom', 0.08)) return
    const t = this.ctx.currentTime, s = big ? 1 : 0.6
    const g = this.noiseHit(t, 1.1 * s + 0.2, 'lowpass', 1600, 0.8, 0.95 * s, 90)
    const v = this.ctx.createGain(); v.gain.value = 0.6; g.connect(v); v.connect(this.verbSend)
    this.tone(t, 'sine', 80, 24, 0.9 * s, 0.9 * s)
    this.noiseHit(t, 0.05, 'highpass', 3000, 0.7, 0.4 * s)
    if(big)for(const dt of [.065,.21,.48,.73]){
      this.noiseHit(t+dt,.17,'bandpass',U.rand(1200,3100),3,.24*(1-dt),610)
      this.tone(t+dt,'triangle',U.rand(350,740),120,.27,.117*(1-dt))
    }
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
  // Weapon upgrade: a gun being racked.
  rack() {
    if (!this.ok('rack', 0.2)) return
    const t = this.ctx.currentTime
    this.noiseHit(t, 0.06, 'bandpass', 2200, 4, 0.35); this.tone(t, 'square', 900, 500, 0.03, 0.06)
    this.noiseHit(t + 0.16, 0.07, 'bandpass', 1700, 4, 0.4); this.tone(t + 0.16, 'square', 700, 400, 0.04, 0.07)
  },
  gate() {
    if (!this.ok('gate', 0.25)) return
    const t = this.ctx.currentTime
    this.tone(t, 'sine', 600, 1400, 0.18, 0.12); this.tone(t + 0.05, 'triangle', 900, 1800, 0.16, 0.06)
  },
  hurt() {
    if (!this.ok('hurt', 0.14)) return
    const t = this.ctx.currentTime
    this.tone(t, 'sawtooth', 210, 120, 0.16, 0.08); this.noiseHit(t, 0.1, 'lowpass', 900, 1, 0.24)
  },
  fall() { if (this.ok('fall', 0.2)) { const t = this.ctx.currentTime; this.tone(t, 'sawtooth', 260, 70, 0.5, 0.1); this.noiseHit(t + 0.25, 0.25, 'lowpass', 400, 1, 0.35) } },
  // Helicopter pass: chopping low noise that pans from right to left.
  rotor(dur) {
    if (!this.ok('rotor', 1)) return
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), chop = c.createGain(), g = c.createGain()
    const lfo = c.createOscillator(), depth = c.createGain()
    s.buffer = this.noise; s.loop = true
    f.type = 'lowpass'; f.frequency.value = 520; f.Q.value = 1.2
    lfo.type = 'square'; lfo.frequency.value = 15; depth.gain.value = .5; chop.gain.value = .5
    lfo.connect(depth); depth.connect(chop.gain)
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(.5, t + dur * .3)
    g.gain.setValueAtTime(.5, t + dur * .6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    s.connect(f); f.connect(chop); chop.connect(g)
    let out = g
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.setValueAtTime(.85, t); p.pan.linearRampToValueAtTime(-.85, t + dur); g.connect(p); out = p }
    out.connect(this.sfxBus)
    s.start(t); lfo.start(t); s.stop(t + dur + .1); lfo.stop(t + dur + .1)
  },
  whoosh() { if (this.ok('whoosh', 0.2)) this.noiseHit(this.ctx.currentTime, 0.6, 'bandpass', 250, 2, 0.28, 1500) },
  roar() {
    if (!this.ok('roar', 1)) return
    // A distant warning horn under the boss entrance.
    for(const f of [73.42,110.4,147.7])this.tone(this.ctx.currentTime,'triangle',f,f*.968,3.6,.14,this.verbSend,.42)
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), o2 = c.createOscillator(), ws = c.createWaveShaper(), f = c.createBiquadFilter(), g = c.createGain()
    const curve = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 4) }
    ws.curve = curve
    o.type = 'sawtooth'; o.frequency.setValueAtTime(85, t); o.frequency.linearRampToValueAtTime(120, t + 0.3); o.frequency.exponentialRampToValueAtTime(40, t + 1.8)
    o2.type = 'triangle'; o2.frequency.setValueAtTime(57, t); o2.frequency.exponentialRampToValueAtTime(28, t + 1.8)
    f.type = 'lowpass'; f.frequency.setValueAtTime(1000, t); f.frequency.exponentialRampToValueAtTime(220, t + 1.8)
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.9)
    o.connect(ws); o2.connect(ws); ws.connect(f); f.connect(g); g.connect(this.sfxBus)
    const v = c.createGain(); v.gain.value = 0.7; g.connect(v); v.connect(this.verbSend)
    o.start(t); o2.start(t); o.stop(t + 2); o2.stop(t + 2)
    this.noiseHit(t,1.6,'lowpass',860,1.7,.52,122)
    this.noiseHit(t+.14,1.23,'bandpass',1470,2.3,.31,358)
    this.noiseHit(t+.37,1.8,'bandpass',660,1.8,.44,210,this.verbSend)
    this.tone(t,'sine',94,33,1.1,.31)
    this.groan(false,0)
  },
  click() { if (this.ok('click', 0.03)) { const t = this.ctx.currentTime; this.tone(t, 'sine', 1200, 700, 0.04, 0.09); this.noiseHit(t, 0.015, 'highpass', 4000, 1, 0.05) } },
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
  star(i) { if (this.ctx && !this.muted) { const t = this.ctx.currentTime; this.tone(t, 'triangle', [784, 988, 1175][i] || 1175, 0, 0.3, 0.2); this.tone(t, 'sine', ([784, 988, 1175][i] || 1175) * 2, 0, 0.2, 0.06) } },
  tick() { if (this.ok('tick', 0.03)) this.tone(this.ctx.currentTime, 'square', 1800, 0, 0.02, 0.03) },
  combo(n) { if (this.ok('combo', 0.1)) { const t = this.ctx.currentTime, f = 500 + Math.min(n, 30) * 30; this.tone(t, 'triangle', f, f * 1.5, 0.12, 0.12) } },

  // ---- music ----
  setMusic(mode) {
    this.musicMode = mode
    if(this.bridgeBed)this.bridgeBed.gain.setTargetAtTime(mode==='boss'?.42:mode==='menu'?.68:1,this.ctx.currentTime,.4)
    if (this.musicOn) this.playMusic()
  },
  playMusic() {
    if (!this.ctx) return
    const key = this.musicMode === 'boss' ? 'boss' : this.musicMode === 'play' ? 'battle' : 'menu'
    const tr = this.tracks[key]
    if (!tr || tr === 'loading' || this.curKey === key) return
    const c = this.ctx, t = c.currentTime
    const fade=!this.cur?.2:key==='boss'?.38:1.1, level=key==='menu'?1.5:1 // the menu track is mastered quieter
    if (this.cur) { const old = this.cur; old.g.gain.cancelScheduledValues(t); old.g.gain.setValueAtTime(old.g.gain.value, t); old.g.gain.linearRampToValueAtTime(0, t + fade); old.s.stop(t + fade+.1) }
    const s = c.createBufferSource(), g = c.createGain()
    s.buffer = tr.buf; s.loop = true; s.loopStart = tr.off; s.loopEnd = tr.off + tr.loop
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + fade)
    s.connect(g); g.connect(this.musicBus)
    s.start(t, tr.off)
    this.cur = { s, g }; this.curKey = key
  },
}
