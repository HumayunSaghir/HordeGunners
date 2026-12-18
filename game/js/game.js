// Main loop, levels, squad, horde, boss, rewards, economy and the state machine.
// The squad holds a barricade line at z = 0 and slides left and right; the horde, rolling
// reward crates, gates and the boss all come down the street toward it.
// Simulation uses sub-steps of at most 1/60 s, so play is the same at 60, 120 and 144 Hz.
'use strict'

const ECON = {
  recruit: [0, 50, 160, 380, 750, 1300],         // cost to grow the squad from size i to i+1
  dmgCost: lv => Math.round(35 * Math.pow(1.36, lv)),
  rateCost: lv => Math.round(45 * Math.pow(1.42, lv)),
  weaponCost: [0, 120, 400, 900, 1700, 2800, 4200, 6500], // permanent starting weapon
  RATE_MAX: 15, DMG_MAX: 40,
  dmgMul: lv => 1 + 0.15 * lv,
  rateMul: lv => 1 + 0.1 * lv,
  clearBonus: n => 20 + 8 * n,
  bossBonus: n => 25 + 6 * n,
}
const REWARDS = {
  weapon: { label: 'WEAPON', color: '#ff9a2e' },
  rate: { label: 'RATE', color: '#ffd21f' },
  damage: { label: 'DMG', color: '#ff4a3a' },
  shooter: { label: '+1', color: '#22c8ff' },
  heal: { label: 'HEAL', color: '#46e06a' },
  grenade: { label: 'BOOM', color: '#ff6a2a' },
}
const BOSS_NAMES = ['Big Rot', 'Gutbuster', 'The Grinder', 'Slagjaw', 'Mother Mold', 'Ironhide', 'The Hollow King', 'Bonecrusher', 'Old Stitches', 'Rotfather']
const DAILY = [50, 80, 120, 160, 220, 300, 500]
// Milestones: [save tier field, stat, goals, reward per tier, label]
const MILESTONES = [
  { key: 'aKill', stat: 'kills', goals: [50, 250, 1000, 3000, 8000, 20000, 50000], reward: [40, 120, 300, 600, 1200, 2500, 5000], label: n => 'Defeat ' + U.fmt(n) + ' zombies' },
  { key: 'aCrate', stat: 'crates', goals: [5, 25, 80, 200, 500, 1200], reward: [40, 150, 350, 800, 1600, 3500], label: n => 'Open ' + U.fmt(n) + ' reward crates' },
  { key: 'aBoss', stat: 'bosses', goals: [1, 5, 15, 40, 100, 250], reward: [60, 200, 500, 1200, 2500, 6000], label: n => 'Defeat ' + n + (n > 1 ? ' bosses' : ' boss') },
  { key: 'aLevel', stat: 'best', goals: [3, 6, 10, 15, 25, 40, 60], reward: [60, 150, 350, 700, 1500, 3000, 6000], label: n => 'Reach level ' + n },
]
const MAX_SQUAD = 8, SQUAD_Z = 0, ROLL_SPEED = 2.9, BOSS_STOP = SQUAD_Z - 3.3
const SCRATCH_HIT = 14.5 / 24, SCRATCH_LEN = 43 / 24, THROW_RELEASE = 8 / 24

const Game = {
  state: 'loading', renderer: null, scene: null, cam: null, clock: 0, last: 0,
  quality: 1, basePR: 1, dynScale: 1, fpsAcc: 0, fpsN: 0, fpsGood: 0,
  L: null, t: 0, phase: 'waves', squadX: 0, squad: [], run: null, ev: 0, pending: [],
  worldPerPx: 0.02, camBase: { y: 7.8, z: 8.8, ty: 0.6, tz: -15 }, camK: 1, slow: 1, sepFlip: false, groanT: 3,
  bonusRecruit: 0, hintT: 0, menuT: 0, slowSecs: 0,

  // ---------------- boot ----------------
  async boot() {
    Save.load()
    const stage = U.$('#stage')
    Input.init(stage)
    Input.onPause = () => this.togglePause()
    LP.set(0.7, 'Connecting')
    await Portal.init()
    Input.setTouch(Input.touchUI)
    this.quality = Save.d.quality >= 0 ? Save.d.quality : 1
    LP.set(0.76, 'Building the street')
    await LP.frame()
    const canvas = U.$('#gl')
    try {
      this.renderer = new T.WebGLRenderer({ canvas, antialias: !Input.touchUI && this.quality >= 2, powerPreference: 'high-performance', stencil: false })
    } catch (e) {
      LP.fail('This game needs WebGL. Please update your browser or enable hardware acceleration.')
      return
    }
    const r = this.renderer
    r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05
    r.shadowMap.enabled = this.quality >= 1; r.shadowMap.type = T.PCFShadowMap
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true }, false)
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false }, false)
    const scene = this.scene = new T.Scene()
    this.cam = new T.PerspectiveCamera(50, 1, 0.3, 700)
    Chars.init()
    World.build(scene, this.quality, r)
    LP.set(0.84, 'Waking the horde')
    await LP.frame()
    Ents.build(scene, this.quality, Input.touchUI)
    Bullets.init(scene, Input.touchUI ? 420 : 760)
    FX.build(scene, this.quality, Input.touchUI)
    Grid.init()
    LP.set(0.9, 'Loading weapons')
    await LP.frame()
    UI.init()
    this.resize()
    window.addEventListener('resize', () => this.resize())
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200))
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'play') this.pause() })
    this.warmUp()
    LP.set(1, 'Ready')
    await LP.frame()
    this.toMenu(true)
    LP.done()
    Portal.loaded()
    setTimeout(() => Sound.preload(), 300) // music downloads after the menu is up
    this.last = performance.now()
    requestAnimationFrame(t => this.loop(t))
  },

  // Draws one frame with every kind of object so shaders compile before PLAY (no stutter later).
  warmUp() {
    const z = [Ents.spawnZombie(0, 0, -20, 1), Ents.spawnZombie(1, 1, -20, 1), Ents.spawnZombie(2, -1, -20, 1)]
    const c = Ents.makeCrate(2, -15, 'weapon', 5), b = Ents.makeCrate(-2, -15, 'grenade', 5)
    for (const k of Object.keys(REWARDS)) Ents.crateIcon(k)
    const g = Ents.makeGate(-25, { kind: 'mul', v: 2, label: '×2' }, { kind: 'add', v: 1, label: '+1' })
    Ents.makeBoss(-30, 10, 'x', 0)
    const s = [Ents.makeSoldier(0, false)]
    Bullets.spawn(0, 1, -5, 0, -40, 1, 1, 0, 0, 0); Bullets.spawn(0, 1, -5, 0, -20, 1, 1, 0, FLAME, 0)
    FX.explosion(0, 1, -10, 1); FX.marker(0, -5, 1); FX.blood(0, 1, -6, 3)
    Ents.renderZombies(); Ents.renderBoss(); Bullets.render(); FX.render(400)
    for (let w = 0; w < WEAPONS.length; w++) Ents.renderSquad(s, w, 0)
    for (const k in Ents.gunMesh) Ents.gunMesh[k].count = 1
    World.blood(0, -8, 1)
    this.renderer.compile(this.scene, this.cam)
    this.renderer.render(this.scene, this.cam)
    for (const k of z) if (k) Ents.removeZombie(k)
    Ents.removeCrate(c); Ents.removeCrate(b); Ents.removeGate(g); Ents.removeBoss()
    Bullets.clear(); FX.reset(); World.clearDecals()
  },

  // ---------------- layout ----------------
  resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight)
    const dpr = window.devicePixelRatio || 1
    const caps = Input.touchUI ? [1, 1.5, 2] : [0.85, 1.25, 2]
    this.basePR = Math.min(dpr, caps[this.quality])
    // Keep big screens affordable on integrated GPUs.
    const px = w * h * this.basePR * this.basePR, budget = Input.touchUI ? 1.6e6 : (this.quality === 2 ? 3.7e6 : 2.4e6)
    if (px > budget) this.basePR *= Math.sqrt(budget / px)
    this.renderer.setPixelRatio(this.basePR * this.dynScale)
    this.renderer.setSize(w, h, false)
    const aspect = w / h, cam = this.cam
    cam.aspect = aspect
    // Portrait: a steeper view that fills the tall screen with the street and the horde.
    // Landscape: a lower view with the street centred and the buildings around it.
    const portrait = aspect < 0.9
    this.camBase = portrait ? { y: 11.4, z: 9.4, ty: 0, tz: -13, fov: 60 } : { y: 8.6, z: 11.2, ty: 0.5, tz: -12, fov: 46 }
    cam.fov = this.camBase.fov
    const dist = Math.hypot(this.camBase.y, this.camBase.z), halfW = portrait ? 5.7 : 6.6
    const need = halfW / (Math.tan(cam.fov * Math.PI / 360) * aspect)
    this.camK = Math.max(1, need / dist)
    cam.updateProjectionMatrix()
    this.placeCamera(0)
    cam.updateMatrixWorld()
    // World units per dragged pixel at the squad's depth.
    const a = new T.Vector3(-5, 0, SQUAD_Z).project(cam), b = new T.Vector3(5, 0, SQUAD_Z).project(cam)
    const px10 = Math.abs(b.x - a.x) * 0.5 * w
    this.worldPerPx = px10 > 0 ? 10 / px10 * 1.15 : 0.02
    UI.resize(w, h)
  },
  placeCamera(dt) {
    const c = this.camBase, k = this.camK, cam = this.cam
    const boss = this.state !== 'menu' && Ents.boss && Ents.boss.alive ? 1 : 0
    this.camBoss = U.damp(this.camBoss || 0, boss, 1.2, dt || 1)
    const tx = this.squadX * 0.35, sh = FX.shake * 0.35
    const menu = this.state === 'menu' || this.state === 'loading'
    if (menu) {
      // Slow cinematic drift behind the squad, looking down the street at the horde.
      const a = this.clock * 0.12
      cam.position.set(Math.sin(a) * 1.6, 2.6 * k, SQUAD_Z + 6.2 * k)
      cam.lookAt(Math.sin(a) * 0.6, 1.9, SQUAD_Z - 10)
      return
    }
    const y = (c.y + this.camBoss * 1.6) * k, z = (c.z + this.camBoss * 1.4) * k
    cam.position.set(tx + (Math.random() - 0.5) * sh, y + (Math.random() - 0.5) * sh, SQUAD_Z + z)
    cam.lookAt(tx * 0.8, c.ty, SQUAD_Z + c.tz - this.camBoss * 2)
  },

  // ---------------- main loop ----------------
  loop(now) {
    requestAnimationFrame(t => this.loop(t))
    let dt = (now - this.last) / 1000
    this.last = now
    if (!(dt > 0)) return
    if (dt > 0.1) dt = 0.1
    this.clock += dt
    Chars.uTime.value = this.clock
    if (this.state === 'play') {
      const n = Math.ceil(dt / (1 / 60) - 1e-6), h = dt / n
      for (let i = 0; i < n; i++) this.step(h * this.slow)
      this.trackFps(dt)
    } else if (this.state === 'menu') this.ambient(dt)
    else if (this.state === 'dead' || this.state === 'results') this.aftermath(dt)
    this.draw(dt)
  },

  draw(dt) {
    if (this.lost) return
    this.placeCamera(dt)
    Ents.renderZombies()
    Ents.renderSquad(this.squad, this.run && this.state !== 'menu' ? this.run.wpn : Save.d.weaponLv, dt)
    Ents.renderBoss()
    for (const c of Ents.crates) Ents.addShadow(c.x, c.z, 1.9)
    Ents.flushShadows()
    Bullets.render()
    const h = this.renderer.getDrawingBufferSize(this._v2 || (this._v2 = new T.Vector2())).y
    FX.render(h / (2 * Math.tan(this.cam.fov * Math.PI / 360)))
    this.renderer.render(this.scene, this.cam)
    UI.draw(this)
  },

  // Dynamic resolution: lower the render scale when frames are slow, raise it again when they recover.
  trackFps(dt) {
    if (window.__fixedRes) return
    this.fpsAcc += dt; this.fpsN++
    if (this.fpsAcc < 1) return
    const avg = this.fpsAcc / this.fpsN
    this.fpsAcc = 0; this.fpsN = 0
    let s = this.dynScale
    // Auto quality: still slow at the lowest resolution → one quality step down.
    if (Save.d.quality < 0 && this.dynScale <= 0.56 && avg > 1 / 44 && this.quality > 0) {
      if (++this.slowSecs >= 4) { this.slowSecs = 0; this.applyQuality(this.quality - 1); return }
    } else this.slowSecs = 0
    if (avg > 1 / 47) { s = Math.max(0.55, s * 0.88); this.fpsGood = 0 }
    else if (avg < 1 / 57) { if (++this.fpsGood >= 3 && s < 1) { s = Math.min(1, s * 1.06); this.fpsGood = 0 } }
    else this.fpsGood = 0
    if (s !== this.dynScale) { this.dynScale = s; this.renderer.setPixelRatio(this.basePR * s); UI.resize(window.innerWidth, window.innerHeight) }
  },

  // Menu backdrop: the squad stands guard while a few zombies shamble in the distance.
  ambient(dt) {
    World.update(dt, this.clock)
    this.squadX = U.damp(this.squadX, 0, 3, dt)
    this.layoutSquad(dt)
    this.menuT -= dt
    if (this.menuT <= 0 && Ents.live.length < 9) { this.menuT = U.rand(1.2, 2.6); const z = Ents.spawnZombie(Math.random() < 0.2 ? 2 : 0, U.rand(-5, 5), -46, 1); if (z) z.speed = U.rand(0.7, 1.0) }
    for (let i = Ents.live.length - 1; i >= 0; i--) {
      const zb = Ents.live[i], t = ZTYPES[zb.type]
      zb.z += zb.speed * dt; zb.animT += dt * zb.speed / (t.nat * zb.scale)
      if (zb.z > -17) Ents.removeZombie(zb)
    }
    Ents.updateDying(dt)
    FX.update(dt)
  },
  // After the level ends (dead or results): the scene keeps breathing.
  aftermath(dt) {
    World.update(dt, this.clock)
    this.layoutSquad(dt)
    Ents.updateDying(dt)
    for (const zb of Ents.live) { zb.flash = 0; zb.animT += dt * 0.5 }
    if (Ents.boss && Ents.boss.dying > 0) this.updateBoss(dt)
    FX.update(dt * (this.state === 'dead' ? 0.4 : 1))
  },

  // ---------------- states ----------------
  toMenu(first) {
    this.state = 'menu'
    Portal.gameplay(false)
    Ents.clearAll(); Bullets.clear(); FX.reset(); World.clearDecals()
    Sound.flame(0); Sound.setMusic('menu')
    this.rebuildSquad(Save.d.squad, 0, 'idle')
    this.squadX = 0; this.menuT = 0
    for (let i = 0; i < 5; i++) { const z = Ents.spawnZombie(0, U.rand(-5, 5), U.rand(-44, -22), 1); if (z) z.speed = U.rand(0.7, 1.0) }
    UI.showMenu(first)
  },

  start(n) {
    Sound.unlock()
    n = n || Save.d.level
    Ents.clearAll(); Bullets.clear(); FX.reset(); World.clearDecals()
    this.L = this.makeLevel(n)
    this.t = 0; this.ev = 0; this.pending.length = 0; this.phase = 'waves'; this.slow = 1
    this.squadX = 0; this.groanT = 2
    this.run = { n, coins: 0, kills: 0, wpn: Save.d.weaponLv, rateMul: ECON.rateMul(Save.d.rateLv), dmgMul: ECON.dmgMul(Save.d.dmgLv), revived: false, won: false, doubled: false, bossKilled: false, crates: 0, combo: 0, comboT: 0, bestCombo: 0, lost: 0, startN: 0 }
    this.rebuildSquad(Save.d.squad, this.bonusRecruit, 'aim')
    this.run.startN = this.squad.length
    this.bonusRecruit = 0
    Input.reset(); Input.moved = 0
    Save.d.plays++; Save.write()
    this.state = 'play'
    UI.showHud(this.L)
    UI.banner('LEVEL ' + n, '#ffffff', 1.3)
    Sound.setMusic('play')
    Portal.gameplay(true)
    this.firstCrate = null; this.firstGate = null; this.hintT = 0
    if (!(Save.d.tut & 1)) UI.hint(Input.touchUI ? 'Drag to move' : 'Drag or use A / D to move', true)
  },

  togglePause() {
    if (this.state === 'play') this.pause()
    else if (this.state === 'paused' && UI.current === 'pause') this.resume()
  },
  pause() {
    if (this.state !== 'play') return
    this.state = 'paused'
    Sound.flame(0)
    Portal.gameplay(false)
    UI.showPause()
  },
  resume() {
    if (this.state !== 'paused') return
    this.state = 'play'
    this.last = performance.now()
    Input.reset()
    UI.showHud(this.L, true)
    Portal.gameplay(true)
  },
  quit() {
    // Coins from kills are kept when leaving a level early.
    if (this.run && !this.run.won) { Save.d.coins += this.run.coins; Save.d.kills += this.run.kills; Save.write() }
    this.levelEnded(); this.toMenu()
  },
  levelEnded() { Portal.levelsThisVisit++ },

  // ---------------- squad ----------------
  rebuildSquad(perm, temp, pose) {
    this.squad.length = 0
    for (let i = 0; i < perm; i++) this.squad.push(Ents.makeSoldier(i, false))
    for (let i = 0; i < temp; i++) this.squad.push(Ents.makeSoldier(perm + i, true))
    for (const s of this.squad) s.pose = pose || 'aim'
    this.layoutSquad(0, true)
  },
  addTemp(k) {
    let added = 0
    for (let i = 0; i < k; i++) {
      if (this.aliveCount() >= MAX_SQUAD) break
      const s = Ents.makeSoldier(this.squad.length, true)
      s.hp = s.max = 70 // temporary gunners are a little more fragile
      s.x = this.squadX; s.z = SQUAD_Z + 4
      this.squad.push(s); added++
      FX.heal(s.x, s.z)
    }
    this.layoutSquad(0)
    return added
  },
  aliveCount() { let n = 0; for (const s of this.squad) if (s.alive) n++; return n },
  // Formation: rows of three (four with ten gunners), front row on the line, the rest behind.
  layoutSquad(dt, snap) {
    const alive = this._alive || (this._alive = [])
    alive.length = 0
    for (const s of this.squad) if (s.alive) alive.push(s)
    const n = alive.length, per = n >= 10 ? 4 : 3
    this.squadHalf = (Math.min(n, per) - 1) / 2 * 1.15 + 0.5
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / per), inRow = Math.min(per, n - row * per), col = i - row * per
      const s = alive[i]
      s.ox = (col - (inRow - 1) / 2) * 1.15 + (row % 2 ? 0.2 : 0); s.oz = row * 1.25
      const tx = this.squadX + s.ox, tz = SQUAD_Z + s.oz
      if (snap) { s.x = tx; s.z = tz } else { s.x = U.damp(s.x, tx, 16, dt); s.z = U.damp(s.z, tz, 10, dt) }
      // Muzzle follows the gunner; the exact offset comes from the drawn gun (Ents.renderSquad).
      s.mx = s.x + s.mdx; s.my = s.mdy; s.mz = s.z + s.mdz
      s.recoil = Math.max(0, s.recoil - dt * 7)
      s.hurtT = Math.max(0, s.hurtT - dt)
      s.shootT += dt; s.animT += dt
    }
    // Fallen soldiers play their fall, then sink away.
    for (let i = this.squad.length - 1; i >= 0; i--) {
      const s = this.squad[i]
      if (s.alive) continue
      s.dieT += dt
      if (s.dieT > 2.6) this.squad.splice(i, 1)
    }
  },
  damageSoldier(s, d) {
    if (!s.alive) return
    s.hp -= d; s.hurtT = 0.3
    Sound.hurt()
    FX.shake = Math.max(FX.shake, 0.2)
    FX.blood(s.x, 1.4, s.z - 0.2, 4)
    UI.floatText('-' + Math.round(d), s.x, 2.4, s.z, '#ff5a4a', 0.9)
    UI.hurtFlash()
    if (s.hp <= 0) {
      s.hp = 0; s.alive = false; s.dieT = 0
      this.run.lost++
      Sound.fall()
      World.blood(s.x, s.z, 1.6)
      this.layoutSquad(0)
      if (!this.aliveCount()) this.lose()
    }
  },
  nearestSoldier(x, z) {
    let best = null, bd = 1e9
    for (const s of this.squad) if (s.alive) { const d = (s.x - x) ** 2 + (s.z - z) ** 2 * 0.5; if (d < bd) { bd = d; best = s } }
    return best
  },

  // ---------------- levels ----------------
  makeLevel(n) {
    const r = U.rng(n * 9301 + 49297), R = (a, b) => a + r() * (b - a)
    const dur = n === 1 ? 40 : Math.min(46 + n * 2.5, 66)
    const hpMul = Math.pow(1.155, n - 1)
    const count = n === 1 ? 16 : Math.round(30 * Math.pow(1.16, n - 1))
    const ev = []
    const runnerFrac = n >= 2 ? Math.min(0.34, 0.12 + 0.04 * (n - 2)) : 0
    const sprintFrac = n >= 4 ? Math.min(0.16, 0.05 + 0.015 * (n - 4)) : 0
    const start = n === 1 ? 2.5 : 1, end = dur - 6
    const waves = Math.max(5, Math.round((end - start) / 4.2))
    const w = []
    let wsum = 0
    for (let k = 0; k < waves; k++) { const v = 0.55 + 0.9 * k / (waves - 1) + (k % 3 === 2 ? 0.4 : 0); w.push(v); wsum += v }
    for (let k = 0; k < waves; k++) {
      const tk = start + k * (end - start) / waves
      const m = Math.max(1, Math.round(count * w[k] / wsum))
      const pat = n === 1 ? 'random' : ['line', 'clump', 'column', 'random', 'v'][Math.floor(r() * 5)]
      const cx = R(-3, 3)
      for (let j = 0; j < m; j++) {
        let x, dt = j * 0.16
        if (pat === 'line') x = m > 1 ? -4.4 + j * 8.8 / (m - 1) : cx
        else if (pat === 'clump') x = cx + R(-1.4, 1.4)
        else if (pat === 'column') { x = cx + R(-0.5, 0.5); dt = j * 0.45 }
        else if (pat === 'v') x = cx + (j % 2 ? 1 : -1) * Math.ceil(j / 2) * 0.8
        else x = R(-4.8, 4.8)
        const q = r()
        ev.push({ t: tk + dt, k: 'z', type: q < sprintFrac ? 3 : q < sprintFrac + runnerFrac ? 1 : 0, x: U.clamp(x, -5, 5) })
      }
    }
    const brutes = n >= 3 ? Math.round(1 + (n - 3) * 1.2) : 0
    for (let i = 0; i < brutes; i++) ev.push({ t: start + (end - start) * (0.25 + 0.7 * (i + R(0, 0.8)) / Math.max(1, brutes)), k: 'z', type: 2, x: R(-3.2, 3.2) })
    // Reward crates rolling down the sides of the street.
    const hits = () => Math.round((8 + 4.5 * n + n * n * 0.15) * R(0.85, 1.15))
    if (n === 1) {
      ev.push({ t: 0.2, k: 'crate', x: 1.6, z: -34, reward: 'weapon', hits: 5 })
      ev.push({ t: 12, k: 'crate', x: -3.2, z: -56, reward: 'shooter', hits: 10 })
      ev.push({ t: 24, k: 'crate', x: 3.2, z: -56, reward: 'rate', hits: 12 })
    } else {
      const pool = ['rate', 'damage', 'shooter', 'heal', 'grenade', 'rate', 'damage', 'weapon', 'grenade']
      let side = r() < 0.5 ? -1 : 1, i = 0
      for (let t = 0.5; t < dur - 10; t += R(7, 9.5), i++) {
        const reward = i === 0 ? 'weapon' : pool[Math.floor(r() * pool.length)]
        ev.push({ t, k: 'crate', x: side * R(2.8, 3.6), z: i === 0 ? -44 : -56, reward, hits: i === 0 ? Math.round(hits() * 0.6) : hits() })
        side = -side
      }
    }
    // Bonus gates.
    const gt = n === 1 ? [6, 20] : []
    if (n > 1) for (let t = 4 + R(0, 3); t < dur - 12; t += R(11, 15)) gt.push(t)
    gt.forEach(t => {
      const big = n >= 4 && r() < 0.4
      const mul = { kind: 'mul', v: big ? 3 : 2, label: big ? '×3' : '×2' }
      const addV = n >= 6 && r() < 0.35 ? 2 : 1
      const add = { kind: 'add', v: addV, label: '+' + addV }
      const swap = n === 1 ? false : r() < 0.5
      ev.push({ t, k: 'gate', left: swap ? add : mul, right: swap ? mul : add })
    })
    // Keep crates out of gates: a crate never rolls within 3.5 s of a gate.
    for (const c of ev) if (c.k === 'crate' && c.z <= -55) for (const t of gt) if (Math.abs(c.t - t) < 3.5) c.t = t + 3.5
    ev.sort((a, b) => a.t - b.t)
    return {
      n, dur, ev, hpMul, bossHp: Math.round(Math.min(110 * Math.pow(1.9, n - 1), 450 * Math.pow(1.26, n - 1))), spdMul: Math.min(1.3, 1 + 0.025 * (n - 1)),
      bossName: BOSS_NAMES[(n - 1) % BOSS_NAMES.length], minionT: n >= 2 ? Math.max(1.3, 3.6 - 0.12 * n) : 0,
      throwGap: Math.max(2.2, 5 - 0.2 * n),
    }
  },

  // ---------------- simulation ----------------
  step(h) {
    const L = this.L, run = this.run
    this.t += h
    World.update(h, this.clock)

    // Timeline.
    while (this.ev < L.ev.length && L.ev[this.ev].t <= this.t) {
      const e = L.ev[this.ev++]
      if (e.k === 'z') this.pending.push(e)
      else if (e.k === 'crate') { const c = Ents.makeCrate(e.x, e.z, e.reward, e.hits); if (!this.firstCrate) this.firstCrate = c }
      else if (e.k === 'gate') { const g = Ents.makeGate(-56, e.left, e.right); if (!this.firstGate) this.firstGate = g }
    }
    while (this.pending.length) {
      const e = this.pending[0]
      const zb = Ents.spawnZombie(e.type, e.x, -44 - Math.random() * 4, L.hpMul)
      if (!zb) break
      zb.speed *= L.spdMul
      this.pending.shift()
    }

    // Squad movement.
    const dx = Input.consume(h, this.worldPerPx)
    const lim = World.LANE - (this.squadHalf || 0.4)
    if (window.__bot) window.__bot(h) // automated tests only
    this.squadX = U.clamp(this.squadX + dx, -lim, lim)
    this.layoutSquad(h)

    // Shooting.
    const W = WEAPONS[run.wpn], interval = W.rate / run.rateMul
    let fired = 0
    for (const s of this.squad) {
      if (!s.alive) continue
      s.fireT -= h
      while (s.fireT <= 0) { Bullets.fire(s, run.wpn, run.dmgMul); s.fireT += interval; fired++ }
    }
    if (fired) Sound.shot(W.snd, fired, this.squadX)
    Sound.flame(W.flame && this.aliveCount() ? 1 : 0)

    this.updateZombies(h)
    Ents.updateDying(h)
    Grid.build(Ents.live)
    this.sepFlip = !this.sepFlip
    if (this.sepFlip) this.separate()
    Bullets.update(h, this)
    this.updateCrates(h)
    this.updateGates(h)
    if (this.phase === 'waves' && this.t >= L.dur && !this.pending.length) this.startBoss()
    if (Ents.boss) this.updateBoss(h)
    this.updateRocks(h)
    FX.update(h)
    this.tutorial(h)
    if (run.comboT > 0) { run.comboT -= h; if (run.comboT <= 0) { run.combo = 0; UI.combo(0) } }
    this.groanT -= h
    if (this.groanT <= 0) { this.groanT = U.rand(1.4, 3.2); if (Ents.live.length) Sound.groan(Math.random() < 0.5) }
  },

  updateZombies(h) {
    const live = Ents.live
    for (let i = live.length - 1; i >= 0; i--) {
      const zb = live[i], T0 = ZTYPES[zb.type]
      zb.flash = Math.max(0, zb.flash - h)
      if (zb.burn > 0) { zb.burn -= h; if (Math.random() < h * 10) FX.fire(zb.x, 1.2 * zb.scale, zb.z, 0.8) }
      if (zb.state === 'attack') {
        const s = zb.target
        if (!s || !s.alive) { zb.state = 'walk'; zb.target = null; continue }
        const dx = s.x - zb.x, dz = s.z - zb.z, d = Math.hypot(dx, dz) || 0.01
        zb.yaw = Math.atan2(dx, dz)
        // Stay at arm's length; follow if the gunner slides away.
        const want = zb.r + 0.5
        if (d > want) { const m = Math.min(d - want, zb.speed * h); zb.x += dx / d * m; zb.z += dz / d * m }
        zb.atkT += h * SCRATCH_LEN / T0.atk
        if (!zb.hitDone && zb.atkT >= SCRATCH_HIT) {
          zb.hitDone = true
          if (d < zb.r + 1.0) { this.damageSoldier(s, zb.dmg); Sound.attack() }
        }
        if (zb.atkT >= SCRATCH_LEN) { zb.atkT -= SCRATCH_LEN; zb.hitDone = false; if (d > zb.r + 1.4) zb.state = 'walk' }
        continue
      }
      // Walking: straight down the street, then homing in on the nearest gunner.
      const v = zb.speed
      let dirx = 0, dirz = 1
      const s = this.nearestSoldier(zb.x, zb.z)
      if (s && zb.z > -18) {
        const dx = s.x - zb.x, dz = s.z - zb.z, d = Math.hypot(dx, dz) || 0.01
        if (d < zb.r + 0.55) { zb.state = 'attack'; zb.target = s; zb.atkT = 0; zb.hitDone = false; continue }
        dirx = U.clamp(dx / d, -zb.steer / v, zb.steer / v); dirz = Math.sqrt(Math.max(0.05, 1 - dirx * dirx)) * Math.sign(dz || 1)
      } else if (s) dirx = U.clamp((s.x - zb.x) * 0.05, -0.2, 0.2)
      zb.vx = U.damp(zb.vx, dirx * v, 5, h)
      zb.x = U.clamp(zb.x + zb.vx * h, -5.6, 5.6)
      zb.z += dirz * v * h
      zb.yaw = U.damp(zb.yaw, Math.atan2(zb.vx, dirz * v), 8, h)
      zb.animT += h * v / (T0.nat * zb.scale)
      zb.groanT -= h
    }
  },
  // Keeps zombies from merging into one blob.
  separate() {
    for (let c = 0; c < Grid.N - 1; c++) {
      const a = Grid.cells[c], an = Grid.counts[c]
      if (!an) continue
      for (let i = 0; i < an; i++) {
        const p = a[i]
        for (let j = i + 1; j < an; j++) push(p, a[j])
        const b = Grid.cells[c + 1], bn = Grid.counts[c + 1]
        for (let j = 0; j < bn; j++) push(p, b[j])
      }
    }
    function push(p, q) {
      const dx = q.x - p.x, dz = q.z - p.z, rr = (p.r + q.r) * 0.8
      if (dx * dx + dz * dz >= rr * rr) return
      const d = Math.sqrt(dx * dx + dz * dz) || 0.01, o = (rr - d) * 0.3
      const nx = d > 0.02 ? dx / d : (Math.random() - 0.5), nz = d > 0.02 ? dz / d : 0
      // Attackers hold their ground; the ones behind flow around them.
      const pa = p.state === 'attack' ? 0.2 : 1, qa = q.state === 'attack' ? 0.2 : 1
      p.x -= nx * o * pa; q.x += nx * o * qa; p.z -= nz * o * 0.6 * pa; q.z += nz * o * 0.6 * qa
    }
  },

  hitZombie(zb, dmg, knock, w) {
    if (!zb.alive) return
    zb.hp -= dmg; zb.flash = w === FLAME ? Math.max(zb.flash, 0.02) : 0.06
    if (zb.state !== 'attack') zb.z -= knock * (zb.type === 2 ? 0.25 : 1)
    if (w === FLAME) zb.burn = 0.8
    zb.acc += dmg
    if (this.clock - zb.numT > 0.3 || zb.hp <= 0) { UI.dmgNum(zb.acc, zb.x, 2.0 * zb.scale, zb.z); zb.acc = 0; zb.numT = this.clock }
    if (w !== FLAME && Math.random() < 0.6) FX.blood(zb.x, 1.25 * zb.scale, zb.z + 0.3, 2)
    Sound.hit()
    if (zb.hp <= 0) this.killZombie(zb)
  },
  killZombie(zb, noCoin) {
    Ents.killZombieBody(zb)
    FX.burst(zb.x, zb.z, zb.type)
    World.blood(zb.x + U.rand(-0.3, 0.3), zb.z - 0.4, zb.type === 2 ? 2.4 : 1.5)
    Sound.kill()
    if (noCoin) return
    const run = this.run
    run.kills++; run.coins += zb.coin
    run.combo++; run.comboT = 1.6
    if (run.combo > run.bestCombo) run.bestCombo = run.combo
    UI.combo(run.combo)
    if (run.combo % 15 === 0) { const b = run.combo / 15 * 3; run.coins += b; UI.banner(run.combo + ' KILL STREAK! +' + b, '#ffd23a', 1); Sound.combo(run.combo) }
    if (zb.type === 2 || Math.random() < 0.25) UI.floatText('+' + zb.coin, zb.x, 2.4 * zb.scale, zb.z, '#ffd23a', 1, true)
    if (zb.type === 2) { FX.coins(zb.x, 1.5, zb.z, 6); Sound.coin() }
  },

  updateCrates(h) {
    for (let i = Ents.crates.length - 1; i >= 0; i--) {
      const c = Ents.crates[i]
      c.punch = Math.max(0, c.punch - h * 6); c.flash = Math.max(0, c.flash - h * 8)
      const sp = ROLL_SPEED * (c.barrel ? 1.1 : 1)
      c.z += sp * h; c.dist += sp * h
      if (c.z > SQUAD_Z - 1.4) c.fade = Math.min(1, c.fade + h * 4)
      Ents.placeCrate(c)
      if (c.fade >= 1) {
        // Rolled past the line without being opened: it smashes and the reward is lost.
        FX.planks(c.x, 0.6, c.z); Sound.crate()
        UI.floatText('MISSED', c.x, 1.6, c.z, '#c8c0d0', 0.9)
        Ents.removeCrate(c)
      }
    }
  },
  hitCrate(c, amt, x, z) {
    c.hits -= amt; c.punch = 1; c.flash = 1
    Sound.crate()
    if (Math.random() < 0.4) FX.spark(x === undefined ? c.x : x, 1, c.z + 0.7, 0xffe0a0)
    if (c.hits <= 0 && c.alive) this.openCrate(c)
  },
  openCrate(c) {
    const run = this.run, rw = c.reward
    Ents.removeCrate(c)
    run.crates++
    FX.pop(c.x, 1, c.z, parseInt(REWARDS[rw].color.slice(1), 16))
    if (rw !== 'grenade') FX.planks(c.x, 0.7, c.z)
    Sound.pickup()
    let text = ''
    if (rw === 'weapon') {
      if (run.wpn < FLAME) { run.wpn++; text = WEAPONS[run.wpn].name.toUpperCase() + '!'; Sound.rack(); for (const s of this.squad) s.fireT = 0.25 }
      else { run.dmgMul *= 1.25; text = 'DAMAGE +25%' }
    } else if (rw === 'rate') { run.rateMul *= 1.2; text = 'FIRE RATE +20%' }
    else if (rw === 'damage') { run.dmgMul *= 1.25; text = 'DAMAGE +25%' }
    else if (rw === 'shooter') { text = this.addTemp(1) ? '+1 GUNNER' : 'SQUAD FULL: HEALED'; if (text[0] === 'S') this.healAll() }
    else if (rw === 'heal') { this.healAll(); text = 'SQUAD HEALED' }
    else if (rw === 'grenade') { this.grenade(c.x, c.z, 5.5); text = 'BOOM!' }
    UI.banner(text, REWARDS[rw].color)
    if (this.firstCrate === c && !(Save.d.tut & 2)) { Save.d.tut |= 2; UI.hint(null) }
  },
  healAll() { for (const s of this.squad) if (s.alive) { s.hp = s.max; FX.heal(s.x, s.z) } },
  grenade(x, z, r) {
    FX.explosion(x, 0.8, z, 1.6); Sound.explode(true)
    World.blood(x, z, 3.5)
    for (let i = Ents.live.length - 1; i >= 0; i--) {
      const zb = Ents.live[i]
      if ((zb.x - x) ** 2 + (zb.z - z) ** 2 > r * r) continue
      if (zb.type === 2) this.hitZombie(zb, zb.max * 0.6, 2, 0)
      else this.killZombie(zb)
    }
    const b = Ents.boss
    if (b && b.alive && (b.z - z) ** 2 + (b.x - x) ** 2 < (r + 2) ** 2) this.hitBoss(b.max * 0.06, 0, b.x, 2, b.z)
  },

  updateGates(h) {
    for (let i = Ents.gates.length - 1; i >= 0; i--) {
      const g = Ents.gates[i]
      g.z += ROLL_SPEED * h; g.grp.position.z = g.z
      for (const hf of g.halves) {
        hf.flash = Math.max(0, (hf.flash || 0) - h * 5)
        if (!hf.used) hf.panel.material.opacity = 0.82 + hf.flash * 0.18
        hf.panel.scale.y = 1 + hf.flash * 0.05
      }
      // Passing over the squad: a "+N" half recruits gunners for this level.
      if (!g.passed && g.z > SQUAD_Z - 0.2) {
        g.passed = true
        for (const hf of g.halves) {
          if (this.squadX < hf.x0 || this.squadX > hf.x1) continue
          if (hf.opt.kind === 'add') {
            const k = this.addTemp(hf.opt.v)
            Sound.gate(); Sound.pickup()
            UI.banner(k ? '+' + k + (k > 1 ? ' GUNNERS' : ' GUNNER') : 'SQUAD FULL', '#16c98a')
          } else Sound.gate()
          hf.used = true; hf.panel.material.opacity = 0.3
        }
        if (this.firstGate === g && !(Save.d.tut & 4)) { Save.d.tut |= 4; UI.hint(null) }
      }
      if (g.z > SQUAD_Z + 3.5) Ents.removeGate(g)
    }
  },
  gateHit(hf, x, z) {
    hf.flash = 1
    if (Math.random() < 0.3) FX.gatePuff(x, 1.3, z)
  },

  // ---------------- boss ----------------
  startBoss() {
    this.phase = 'boss'
    const L = this.L
    // A bigger squad meets a tougher boss, so the fight always lasts.
    const hp = Math.round(L.bossHp * (0.55 + 0.15 * this.aliveCount()))
    const b = Ents.makeBoss(-42, hp, L.bossName, L.n)
    b.x = this.squadX * 0.5; b.throwT = 4; b.minionT = L.minionT
    UI.bossBar(true, 1, L.bossName)
    // Crates still far down the street would shield the boss: they burst open with their reward.
    for (const c of Ents.crates.slice()) if (c.z < -18) this.openCrate(c)
    UI.banner('BOSS: ' + L.bossName.toUpperCase(), '#ff4a3a', 1.8)
    Sound.roar(); Sound.setMusic('boss')
    FX.shake = 0.6
  },
  updateBoss(h) {
    const b = Ents.boss, L = this.L, n = L.n
    b.flash = Math.max(0, b.flash - h * 6)
    if (b.dying > 0) {
      b.dying += h
      if (b.dying > 2.4) b.y -= h * 1.4
      if (Math.random() < h * 10 && b.dying < 1.4) { FX.blood(b.x + U.rand(-1.5, 1.5), U.rand(1, 4), b.z, 6) }
      if (b.dying > 3.6) { Ents.removeBoss(); if (this.state === 'play') this.win() }
      return
    }
    b.yaw = U.damp(b.yaw, Math.atan2(this.squadX - b.x, SQUAD_Z - b.z) * 0.8, 3, h)
    const speed = Math.min(1.5, 0.9 + 0.05 * n)
    if (b.state === 'walk') {
      if (b.z < BOSS_STOP) { b.z = Math.min(BOSS_STOP, b.z + speed * h); b.animT += h * speed / (0.88 * b.scale) }
      else { b.state = 'smash'; b.actT = 0; b.hitDone = false }
      b.x = U.clamp(b.x + U.clamp(this.squadX - b.x, -1, 1) * 0.5 * h, -3.5, 3.5)
      b.throwT -= h
      if (b.throwT <= 0 && b.z < BOSS_STOP - 4) { b.state = 'throw'; b.actT = 0; b.released = false }
    } else if (b.state === 'throw') {
      b.actT += h
      if (!b.released && b.actT >= THROW_RELEASE) {
        b.released = true
        const tgt = this.randomSoldier()
        if (tgt) {
          const p = Ents.bossHand(this._hv || (this._hv = new T.Vector3()))
          Ents.throwRock(p.x, p.y, p.z, tgt.x + U.rand(-0.3, 0.3), tgt.z, 1.4)
          Sound.whoosh()
          if (!(Save.d.tut & 8)) { Save.d.tut |= 8; UI.hint('Move to dodge the rocks!', false, 3) }
        }
      }
      if (b.actT >= Chars.clipLen('throw')) { b.state = 'walk'; b.throwT = L.throwGap * U.rand(0.85, 1.15) }
    } else if (b.state === 'smash') {
      // At the line: heavy claw swipes.
      b.actT += h * 1.15
      if (!b.hitDone && b.actT >= SCRATCH_HIT) {
        b.hitDone = true
        FX.shake = 0.55; Sound.explode(false); Sound.attack()
        FX.debris(b.x, 0.3, b.z + 2, 8, [0x3a3236, 0x5a4a44], 5, 0.25)
        for (const s of this.squad) if (s.alive && Math.abs(s.x - b.x) < 2.8 && s.z - b.z < 5.5) this.damageSoldier(s, 30 + 2 * n)
      }
      if (b.actT >= SCRATCH_LEN) { b.actT = 0; b.hitDone = false }
    }
    // Minions keep coming during the fight.
    if (L.minionT) {
      b.minionT -= h
      if (b.minionT <= 0) { b.minionT = L.minionT; const zb = Ents.spawnZombie(Math.random() < 0.3 ? 1 : 0, U.rand(-4.6, 4.6), -50, L.hpMul); if (zb) zb.speed *= L.spdMul }
    }
    UI.bossBar(true, b.hp / b.max, b.name)
  },
  randomSoldier() {
    const a = this.squad.filter(s => s.alive)
    return a.length ? U.pick(a) : null
  },
  hitBoss(dmg, w, x, y, z) {
    const b = Ents.boss
    if (!b || !b.alive || b.dying > 0) return
    b.hp -= dmg; b.flash = 0.08
    b.acc = (b.acc || 0) + dmg
    if (this.clock - (b.numT || 0) > 0.25) { UI.dmgNum(b.acc, b.x + U.rand(-1.5, 1.5), 6 + U.rand(0, 1.2), b.z, true); b.acc = 0; b.numT = this.clock }
    if (w !== FLAME && Math.random() < 0.5) FX.blood(x, U.rand(2.5, 4.5), b.z + 1.4, 2)
    if (w === FLAME && Math.random() < 0.2) FX.fire(x, U.rand(2, 5), b.z + 1.4, 1.2)
    Sound.hit()
    if (b.hp <= 0) {
      b.hp = 0; b.dying = 0.001
      this.run.bossKilled = true
      Sound.roar(); Sound.explode(true)
      FX.coins(b.x, 4, b.z, 30); Sound.coin()
      World.blood(b.x, b.z + 1, 5)
      UI.bossBar(true, 0, b.name)
      UI.banner('BOSS DEFEATED!', '#ffd23a', 1.8)
      Portal.happy()
      for (let i = Ents.live.length - 1; i >= 0; i--) this.killZombie(Ents.live[i], true)
      this.pending.length = 0
      for (const r of Ents.rocks.slice()) Ents.removeRock(r)
      for (const s of this.squad) if (s.alive) s.pose = 'dance'
      this.slow = 0.5; setTimeout(() => { this.slow = 1 }, 700)
    }
  },
  updateRocks(h) {
    for (let i = Ents.rocks.length - 1; i >= 0; i--) {
      const r = Ents.rocks[i]
      r.t += h
      const p = Math.min(1, r.t / r.dur)
      r.m.position.set(U.lerp(r.x0, r.x1, p), U.lerp(r.y0, 0.6, p) + Math.sin(p * Math.PI) * 4, U.lerp(r.z0, r.z1, p))
      r.m.rotation.x += h * 8; r.m.rotation.z += h * 5
      if (p >= 1) {
        FX.explosion(r.x1, 0.6, r.z1, 0.9); Sound.explode(false)
        for (const s of this.squad) if (s.alive && (s.x - r.x1) ** 2 + (s.z - r.z1) ** 2 < 1.5 * 1.5) this.damageSoldier(s, 40)
        Ents.removeRock(r)
      }
    }
  },

  // ---------------- tutorial (first level) ----------------
  tutorial(h) {
    this.hintT += h
    if (!(Save.d.tut & 1) && Input.moved > 60 && this.hintT > 1.5) { Save.d.tut |= 1; UI.hint(null) }
    if ((Save.d.tut & 1) && !(Save.d.tut & 2) && this.firstCrate && this.firstCrate.alive && this.firstCrate.z > -30 && UI.hintText !== 'crate') UI.hint('Shoot the crate before it rolls past!', false, 0, 'crate')
    if ((Save.d.tut & 3) === 3 && !(Save.d.tut & 4) && this.firstGate && this.firstGate.alive && this.firstGate.z > -30 && UI.hintText !== 'gate') UI.hint('Fire through gates to multiply bullets', false, 0, 'gate')
  },

  // ---------------- end of level ----------------
  starsFor(run) {
    const alive = this.squad.filter(s => s.alive)
    const hp = alive.reduce((a, s) => a + s.hp / s.max, 0) / Math.max(1, alive.length)
    if (!run.lost && hp >= 0.6) return 3
    if (alive.length >= Math.ceil(run.startN / 2)) return 2
    return 1
  },
  win() {
    if (this.state !== 'play') return
    const run = this.run, n = run.n
    run.won = true
    Sound.flame(0); Sound.win()
    Bullets.clear()
    run.stars = this.starsFor(run)
    const bonus = ECON.clearBonus(n) + ECON.bossBonus(n) + (run.stars - 1) * Math.round(ECON.clearBonus(n) * 0.5)
    run.total = run.coins + bonus; run.bonus = bonus
    const d = Save.d
    d.coins += run.total; d.kills += run.kills; d.crates += run.crates; d.bosses++
    d.bestCombo = Math.max(d.bestCombo, run.bestCombo)
    d.level = n + 1; d.best = Math.max(d.best, n + 1)
    const st = d.stars.padEnd(n, '0')
    d.stars = st.slice(0, n - 1) + Math.max(+st[n - 1] || 0, run.stars) + st.slice(n)
    Save.write()
    this.levelEnded()
    this.state = 'results'
    Portal.gameplay(false)
    Sound.setMusic('menu')
    setTimeout(() => UI.showResults(run), 1400)
  },
  lose() {
    if (this.state !== 'play') return
    this.state = 'dead'
    this.slow = 1
    Sound.flame(0); Sound.lose()
    Portal.gameplay(false)
    setTimeout(() => {
      if (this.state !== 'dead') return
      if (Portal.rewardedAvailable && !this.run.revived) UI.showDead()
      else this.giveUp()
    }, 1500)
  },
  giveUp() {
    const run = this.run
    run.total = run.coins; run.bonus = 0; run.stars = 0
    Save.d.coins += run.total; Save.d.kills += run.kills; Save.d.crates += run.crates
    Save.write()
    this.levelEnded()
    this.state = 'results'
    Sound.setMusic('menu')
    Bullets.clear()
    UI.showResults(run)
  },
  async revive() {
    if (this.state !== 'dead' || this.run.revived) return
    const ok = await Portal.rewarded()
    if (!ok || this.state !== 'dead') { UI.toast('Ad not available right now'); UI.showDead(); return }
    this.run.revived = true
    this.rebuildSquad(Save.d.squad, 0, 'aim')
    for (const s of this.squad) { s.hp = s.max }
    this.layoutSquad(0, true)
    for (let i = Ents.live.length - 1; i >= 0; i--) if (Ents.live[i].z > -22) this.killZombie(Ents.live[i], true)
    for (const r of Ents.rocks.slice()) Ents.removeRock(r)
    if (Ents.boss) { const b = Ents.boss; b.z = Math.min(b.z, SQUAD_Z - 18); b.state = 'walk'; b.throwT = 3 }
    FX.explosion(this.squadX, 1, -6, 1.2)
    this.state = 'play'; this.slow = 1; this.last = performance.now()
    Input.reset()
    UI.showHud(this.L, true)
    UI.banner('REVIVED!', '#46e06a')
    Portal.gameplay(true)
  },
  async doubleCoins() {
    const run = this.run
    if (!run || run.doubled) return false
    const ok = await Portal.rewarded()
    if (!ok) { UI.toast('Ad not available right now'); return false }
    if (run.doubled) return false
    run.doubled = true
    Save.d.coins += run.total; Save.write()
    Sound.coin()
    return true
  },
  async freeRecruit() {
    if (this.bonusRecruit) return false
    const ok = await Portal.rewarded()
    if (!ok) { UI.toast('Ad not available right now'); return false }
    this.bonusRecruit = 1
    Sound.pickup()
    return true
  },
  async next() {
    UI.hideAll()
    await Portal.midgame()
    this.start(Save.d.level)
  },
  retry() { UI.hideAll(); this.start(this.run ? this.run.n : Save.d.level) },

  // ---------------- daily reward and milestones ----------------
  today() { return Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000) },
  dailyReady() { return Save.d.day !== this.today() },
  dailyDay() { const d = Save.d, t = this.today(); return d.day === t - 1 ? (d.streak % 7) + 1 : 1 },
  claimDaily() {
    if (!this.dailyReady()) return 0
    const day = this.dailyDay(), coins = DAILY[day - 1]
    Save.d.streak = day; Save.d.day = this.today(); Save.d.coins += coins; Save.write()
    Sound.coin(); Sound.pickup()
    return coins
  },
  milestone(m) {
    const tier = Save.d[m.key]
    if (tier >= m.goals.length) return { done: true, tier, goal: m.goals[m.goals.length - 1], have: Save.d[m.stat], reward: 0, ready: false, label: 'All done!' }
    const goal = m.goals[tier], have = Save.d[m.stat]
    return { done: false, tier, goal, have: Math.min(have, goal), reward: m.reward[tier], ready: have >= goal, label: m.label(goal) }
  },
  milestonesReady() { return MILESTONES.filter(m => this.milestone(m).ready).length },
  claimMilestone(i) {
    const m = MILESTONES[i], s = this.milestone(m)
    if (!s.ready) return 0
    Save.d[m.key]++; Save.d.coins += s.reward; Save.write()
    Sound.coin(); Sound.pickup()
    return s.reward
  },

  // ---------------- hangar purchases ----------------
  buy(kind) {
    const d = Save.d
    let cost = 0
    if (kind === 'recruit') { if (d.squad >= 6) return false; cost = ECON.recruit[d.squad] }
    else if (kind === 'dmg') { if (d.dmgLv >= ECON.DMG_MAX) return false; cost = ECON.dmgCost(d.dmgLv) }
    else if (kind === 'rate') { if (d.rateLv >= ECON.RATE_MAX) return false; cost = ECON.rateCost(d.rateLv) }
    else if (kind === 'weapon') { if (d.weaponLv >= FLAME) return false; cost = ECON.weaponCost[d.weaponLv + 1] }
    if (d.coins < cost) return false
    d.coins -= cost
    if (kind === 'recruit') d.squad++
    else if (kind === 'dmg') d.dmgLv++
    else if (kind === 'rate') d.rateLv++
    else if (kind === 'weapon') { d.weaponLv++; Sound.rack() }
    Save.write()
    Sound.pickup()
    if (this.state === 'menu') this.rebuildSquad(d.squad, 0, 'idle')
    return true
  },
  canAffordAny() {
    const d = Save.d
    return (d.squad < 6 && d.coins >= ECON.recruit[d.squad]) || (d.dmgLv < ECON.DMG_MAX && d.coins >= ECON.dmgCost(d.dmgLv)) ||
      (d.rateLv < ECON.RATE_MAX && d.coins >= ECON.rateCost(d.rateLv)) || (d.weaponLv < FLAME && d.coins >= ECON.weaponCost[d.weaponLv + 1])
  },
  setQuality(q) {
    Save.d.quality = q; Save.write()
    this.applyQuality(q < 0 ? 1 : q)
  },
  applyQuality(q) {
    this.quality = q
    this.dynScale = 1
    this.renderer.shadowMap.enabled = this.quality >= 1
    World.setQuality(this.quality)
    Ents.setQuality(this.quality)
    this.scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true })
    this.resize()
  },
}

window.addEventListener('load', () => { Game.boot().catch(e => { console.error(e); LP.fail('Something went wrong while loading. Please reload the page.') }) })
