// Main loop, levels, squad, boss, rewards, economy and the state machine.
// Simulation uses sub-steps of at most 1/60 s, so play is the same at 60, 120 and 144 Hz.
'use strict'

const ECON = {
  recruit: [0, 50, 160, 380, 750, 1300],         // cost to grow the squad from size i to i+1
  dmgCost: lv => Math.round(35 * Math.pow(1.36, lv)),
  rateCost: lv => Math.round(45 * Math.pow(1.42, lv)),
  weaponCost: [0, 120, 450, 1000, 2000],          // permanent starting weapon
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
const MAX_SQUAD = 10, SQUAD_Z = 0

const Game = {
  state: 'loading', renderer: null, scene: null, cam: null, clock: 0, last: 0,
  quality: 1, basePR: 1, dynScale: 1, fpsAcc: 0, fpsN: 0, fpsGood: 0,
  L: null, t: 0, phase: 'waves', speed: 0, squadX: 0, squad: [], run: null, ev: 0, pending: [],
  worldPerPx: 0.02, camBase: { y: 7.8, z: 8.8, ty: 0.6, tz: -15 }, camK: 1, slow: 1, sepFlip: false, groanT: 3,
  bonusRecruit: 0, hintT: 0,

  // ---------------- boot ----------------
  async boot() {
    Save.load()
    const stage = U.$('#stage')
    Input.init(stage)
    Input.onPause = () => this.togglePause()
    LP.set(0.72, 'Connecting')
    await Portal.init()
    Input.setTouch(Input.touchUI)
    this.quality = Save.d.quality >= 0 ? Save.d.quality : (Input.touchUI ? 1 : 2)
    LP.set(0.78, 'Building the world')
    await LP.frame()
    const canvas = U.$('#gl')
    try {
      this.renderer = new T.WebGLRenderer({ canvas, antialias: !Input.touchUI && this.quality >= 2, powerPreference: 'high-performance', stencil: false })
    } catch (e) {
      LP.fail('This game needs WebGL. Please update your browser or enable hardware acceleration.')
      return
    }
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true }, false)
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false }, false)
    const scene = this.scene = new T.Scene()
    this.cam = new T.PerspectiveCamera(50, 1, 0.3, 700)
    World.build(scene, this.quality)
    Ents.build(scene, this.quality, Input.touchUI)
    Bullets.init(scene, Input.touchUI ? 420 : 760)
    FX.build(scene, this.quality, Input.touchUI)
    Grid.init()
    LP.set(0.88, 'Waking the horde')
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
    this.last = performance.now()
    requestAnimationFrame(t => this.loop(t))
  },

  // Draws one frame with every kind of object so shaders compile before PLAY (no stutter later).
  warmUp() {
    const z = [Ents.spawnZombie(0, 0, -20, 1), Ents.spawnZombie(1, 1, -20, 1), Ents.spawnZombie(2, -1, -20, 1)]
    const c = Ents.makeCrate(2, -15, 'weapon', 5), b = Ents.makeCrate(-2, -15, 'grenade', 5)
    const g = Ents.makeGate(-25, { kind: 'mul', v: 2, label: '×2' }, { kind: 'add', v: 1, label: '+1' })
    const boss = Ents.makeBoss(-30, 10, 'x')
    const s = Ents.makeSoldier(0, false)
    Bullets.spawn(0, 1, -5, 0, -40, 1, 1, 0, 0, 0); Bullets.spawn(0, 1, -5, 0, -20, 1, 1, 0, 4, 0)
    FX.explosion(0, 1, -10, 1); FX.marker(0, -5, 1)
    Ents.renderZombies(0); Bullets.render(); FX.render(400)
    this.renderer.compile(this.scene, this.cam)
    this.renderer.render(this.scene, this.cam)
    for (const k of z) if (k) Ents.removeZombie(k)
    Ents.removeCrate(c); Ents.removeCrate(b); Ents.removeGate(g); Ents.removeBoss(); Ents.removeSoldier(s)
    Bullets.clear(); FX.reset()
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
    // Portrait: a steeper view that fills the tall screen with the road and the horde.
    // Landscape: a lower view with the road centred and scenery around it.
    const portrait = aspect < 0.9
    this.camBase = portrait ? { y: 12.2, z: 8.2, ty: 0, tz: -12.5, fov: 62 } : { y: 9.6, z: 10.6, ty: 0, tz: -12, fov: 48 }
    cam.fov = this.camBase.fov
    const dist = Math.hypot(this.camBase.y, this.camBase.z), halfW = 6.4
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
    const tx = this.squadX * 0.35
    const sh = FX.shake * 0.35
    const menu = this.state === 'menu' || this.state === 'loading'
    const y = menu ? 2.9 * k : (c.y + boss * 1.0) * k, z = menu ? 6.6 * k : (c.z + boss * 1.2) * k
    cam.position.set(tx + (Math.random() - 0.5) * sh, y + (Math.random() - 0.5) * sh, SQUAD_Z + z)
    cam.lookAt(tx * 0.8, menu ? 2.1 : c.ty, SQUAD_Z + (menu ? -8 : c.tz))
  },

  // ---------------- main loop ----------------
  loop(now) {
    requestAnimationFrame(t => this.loop(t))
    let dt = (now - this.last) / 1000
    this.last = now
    if (!(dt > 0)) return
    if (dt > 0.1) dt = 0.1
    this.clock += dt
    if (this.state === 'play') {
      const n = Math.ceil(dt / (1 / 60) - 1e-6), h = dt / n
      for (let i = 0; i < n; i++) this.step(h * this.slow)
      this.trackFps(dt)
    } else if (this.state === 'menu') this.ambient(dt)
    else if (this.state === 'dead') { FX.update(dt * 0.3); this.layoutSquad(dt) }
    this.draw(dt)
  },

  draw(dt) {
    if (this.lost) return
    this.placeCamera(dt)
    Ents.renderZombies(this.clock)
    for (const s of this.squad) {
      s.mat.userData.uTime.value = this.clock
      Ents.addShadow(s.x, s.z, 1.1)
    }
    for (const c of Ents.crates) Ents.addShadow(c.x, c.z, 2.2)
    if (Ents.boss) Ents.addShadow(Ents.boss.x, Ents.boss.z, 5)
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
    if (avg > 1 / 47) { s = Math.max(0.55, s * 0.88); this.fpsGood = 0 }
    else if (avg < 1 / 57) { if (++this.fpsGood >= 3 && s < 1) { s = Math.min(1, s * 1.06); this.fpsGood = 0 } }
    else this.fpsGood = 0
    if (s !== this.dynScale) { this.dynScale = s; this.renderer.setPixelRatio(this.basePR * s); UI.resize(window.innerWidth, window.innerHeight) }
  },

  // Menu backdrop: the squad stands guard while the road drifts by.
  ambient(dt) {
    World.update(dt, 0.9)
    this.squadX = U.damp(this.squadX, 0, 3, dt)
    this.layoutSquad(dt, true)
    FX.update(dt)
  },

  // ---------------- states ----------------
  toMenu(first) {
    this.state = 'menu'
    Portal.gameplay(false)
    Ents.clearAll(); Bullets.clear(); FX.reset()
    Sound.flame(0); Sound.setMusic('menu')
    this.rebuildSquad(Save.d.squad, 0, Save.d.weaponLv)
    this.squadX = 0
    UI.showMenu()
  },

  start(n) {
    Sound.unlock()
    n = n || Save.d.level
    Ents.clearAll(); Bullets.clear(); FX.reset()
    this.L = this.makeLevel(n)
    this.t = 0; this.ev = 0; this.pending.length = 0; this.phase = 'waves'; this.speed = 2.4; this.slow = 1
    this.squadX = 0; this.groanT = 2
    this.run = { n, coins: 0, kills: 0, wpn: Save.d.weaponLv, rateMul: ECON.rateMul(Save.d.rateLv), dmgMul: ECON.dmgMul(Save.d.dmgLv), revived: false, won: false, doubled: false, bossKilled: false, crates: 0 }
    this.rebuildSquad(Save.d.squad, this.bonusRecruit, this.run.wpn)
    this.bonusRecruit = 0
    Input.reset(); Input.moved = 0
    Save.d.plays++; Save.write()
    this.state = 'play'
    UI.showHud(this.L)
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
  rebuildSquad(perm, temp, wpn) {
    for (const s of this.squad) Ents.removeSoldier(s)
    this.squad.length = 0
    for (let i = 0; i < perm; i++) this.squad.push(Ents.makeSoldier(i, false))
    for (let i = 0; i < temp; i++) this.squad.push(Ents.makeSoldier(perm + i, true))
    for (const s of this.squad) Ents.setGun(s, wpn)
    this.layoutSquad(0, true, true)
  },
  addTemp(k) {
    let added = 0
    for (let i = 0; i < k; i++) {
      if (this.aliveCount() >= MAX_SQUAD) break
      const s = Ents.makeSoldier(this.squad.length, true)
      s.hp = s.max = 70 // temporary gunners are a little more fragile
      Ents.setGun(s, this.run.wpn)
      s.x = this.squadX; s.z = SQUAD_Z + 2
      this.squad.push(s); added++
      FX.heal(s.x, s.z)
    }
    this.layoutSquad(0)
    return added
  },
  aliveCount() { let n = 0; for (const s of this.squad) if (s.alive) n++; return n },
  // Formation: rows of three (four with ten gunners), front row first.
  layoutSquad(dt, idle, snap) {
    const alive = this._alive || (this._alive = [])
    alive.length = 0
    for (const s of this.squad) if (s.alive) alive.push(s)
    const n = alive.length, per = n >= 10 ? 4 : 3
    this.squadHalf = (Math.min(n, per) - 1) / 2 * 1.1 + 0.5
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / per), inRow = Math.min(per, n - row * per), col = i - row * per
      const s = alive[i]
      s.ox = (col - (inRow - 1) / 2) * 1.1 + (row % 2 ? 0.15 : 0); s.oz = -row * 1.1
      const tx = this.squadX + s.ox, tz = SQUAD_Z + s.oz
      if (snap) { s.x = tx; s.z = tz } else { s.x = U.damp(s.x, tx, 16, dt); s.z = U.damp(s.z, tz, 10, dt) }
      s.recoil = Math.max(0, s.recoil - dt * 1.2)
      s.grp.position.set(s.x, 0, s.z)
      s.gun.position.z = -0.42 + s.recoil
      s.hurtT = Math.max(0, s.hurtT - dt)
      s.mat.userData.uAnim.value.set(i * 0.3, idle ? 0 : 7.5, s.hurtT > 0 ? 0.6 : 0)
    }
    // Fallen soldiers tip over and fade out.
    for (let i = this.squad.length - 1; i >= 0; i--) {
      const s = this.squad[i]
      if (s.alive) continue
      s.fallT += dt
      s.grp.rotation.x = Math.min(1.5, s.fallT * 4)
      s.grp.position.z += dt * 2.4
      s.ring.visible = false
      if (s.fallT > 1.4) { Ents.removeSoldier(s); this.squad.splice(i, 1) }
    }
  },
  damageSoldier(s, d) {
    if (!s.alive) return
    s.hp -= d; s.hurtT = 0.15
    Sound.hurt()
    FX.shake = Math.max(FX.shake, 0.2)
    UI.floatText('-' + Math.round(d), s.x, 2.2, s.z, '#ff5a4a', 0.9)
    if (s.hp <= 0) {
      s.hp = 0; s.alive = false; s.fallT = 0
      Sound.fall()
      FX.debris(s.x, 1, s.z, 6, [s.color, 0x8a7a56], 3, 0.16)
      this.layoutSquad(0)
      if (!this.aliveCount()) this.lose()
    }
  },
  nearestSoldier(x) {
    let best = null, bd = 1e9
    for (const s of this.squad) if (s.alive) { const d = Math.abs(s.x - x); if (d < bd) { bd = d; best = s } }
    return best
  },

  // ---------------- levels ----------------
  makeLevel(n) {
    const r = U.rng(n * 9301 + 49297), R = (a, b) => a + r() * (b - a)
    const dur = n === 1 ? 44 : Math.min(48 + n * 2.5, 68)
    const hpMul = Math.pow(1.12, n - 1)
    const count = n === 1 ? 14 : Math.round(22 * Math.pow(1.15, n - 1))
    const ev = []
    const runnerFrac = n >= 2 ? Math.min(0.3, 0.08 + 0.03 * (n - 2)) : 0
    const start = n === 1 ? 4.5 : 2.5, end = dur - 3
    const waves = Math.max(5, Math.round((end - start) / 4.2))
    const w = [], wsum = { v: 0 }
    for (let k = 0; k < waves; k++) { const v = 0.55 + 0.9 * k / (waves - 1) + (k % 3 === 2 ? 0.35 : 0); w.push(v); wsum.v += v }
    for (let k = 0; k < waves; k++) {
      const tk = start + k * (end - start) / waves
      const m = Math.max(1, Math.round(count * w[k] / wsum.v))
      const pat = n === 1 ? 'random' : ['line', 'clump', 'column', 'random', 'v'][Math.floor(r() * 5)]
      const cx = R(-3, 3)
      for (let j = 0; j < m; j++) {
        let x, dt = j * 0.14
        if (pat === 'line') x = m > 1 ? -4 + j * 8 / (m - 1) : cx
        else if (pat === 'clump') x = cx + R(-1.3, 1.3)
        else if (pat === 'column') { x = cx + R(-0.4, 0.4); dt = j * 0.4 }
        else if (pat === 'v') x = cx + (j % 2 ? 1 : -1) * Math.ceil(j / 2) * 0.7
        else x = R(-4.4, 4.4)
        ev.push({ t: tk + dt, k: 'z', type: r() < runnerFrac ? 1 : 0, x: U.clamp(x, -4.6, 4.6) })
      }
    }
    const brutes = n >= 3 ? Math.round(1 + (n - 3) * 1.2) : 0
    for (let i = 0; i < brutes; i++) ev.push({ t: start + (end - start) * (0.25 + 0.7 * (i + R(0, 0.8)) / Math.max(1, brutes)), k: 'z', type: 2, x: R(-3.2, 3.2) })
    // Reward crates along the sides of the road.
    const hits = () => Math.round((8 + 4.5 * n + n * n * 0.15) * R(0.85, 1.15))
    if (n === 1) {
      ev.push({ t: 0.6, k: 'crate', x: 1.4, z: -30, reward: 'weapon', hits: 5 })
      ev.push({ t: 17, k: 'crate', x: -3.2, z: -55, reward: 'shooter', hits: 10 })
      ev.push({ t: 30, k: 'crate', x: 3.2, z: -55, reward: 'rate', hits: 12 })
    } else {
      const pool = ['rate', 'damage', 'shooter', 'heal', 'grenade', 'rate', 'damage', 'weapon']
      let side = r() < 0.5 ? -1 : 1, i = 0
      for (let t = 1.5; t < dur - 12; t += R(7.5, 10), i++) {
        const reward = i === 0 ? 'weapon' : pool[Math.floor(r() * pool.length)]
        ev.push({ t, k: 'crate', x: side * R(2.9, 3.5), z: i === 0 ? -42 : -55, reward, hits: i === 0 ? Math.round(hits() * 0.6) : hits() })
        side = -side
      }
    }
    // Bonus gates.
    const gt = n === 1 ? [10, 26] : []
    if (n > 1) for (let t = 7 + R(0, 3); t < dur - 22; t += R(12, 16)) gt.push(t) // gates must pass before the boss stops the road
    gt.forEach((t, i) => {
      const big = n >= 4 && r() < 0.4
      const mul = { kind: 'mul', v: big ? 3 : 2, label: big ? '×3' : '×2' }
      const addV = n >= 6 && r() < 0.35 ? 2 : 1
      const add = { kind: 'add', v: addV, label: '+' + addV }
      const swap = n === 1 ? false : r() < 0.5
      ev.push({ t, k: 'gate', left: swap ? add : mul, right: swap ? mul : add })
    })
    // Keep crates out of gates: a crate never arrives within 3.5 s of a gate.
    for (const c of ev) if (c.k === 'crate' && c.z <= -55) for (const t of gt) if (Math.abs(c.t - t) < 3.5) c.t = t + 3.5
    ev.sort((a, b) => a.t - b.t)
    return {
      n, dur, ev, hpMul, bossHp: n === 1 ? 45 : Math.round(60 * Math.pow(1.25, n - 1)), spdMul: Math.min(1.3, 1 + 0.025 * (n - 1)),
      bossName: BOSS_NAMES[(n - 1) % BOSS_NAMES.length], minionT: n >= 2 ? Math.max(1.3, 3.6 - 0.12 * n) : 0,
      throwGap: Math.max(1.7, 4.6 - 0.2 * n),
    }
  },

  // ---------------- simulation ----------------
  step(h) {
    const L = this.L, run = this.run
    this.t += h
    // Road speed: the squad halts for the boss.
    const target = this.phase === 'waves' ? 2.4 : 0
    this.speed = U.damp(this.speed, target, 1.5, h)
    const dz = this.speed * h
    World.update(h, this.speed); FX.scroll(dz)

    // Timeline.
    while (this.ev < L.ev.length && L.ev[this.ev].t <= this.t) {
      const e = L.ev[this.ev++]
      if (e.k === 'z') this.pending.push(e)
      else if (e.k === 'crate') { const c = Ents.makeCrate(e.x, e.z, e.reward, e.hits); if (!this.firstCrate) this.firstCrate = c }
      else if (e.k === 'gate') { const g = Ents.makeGate(-55, e.left, e.right); if (!this.firstGate) this.firstGate = g }
    }
    while (this.pending.length) {
      const e = this.pending[0]
      const zb = Ents.spawnZombie(e.type, e.x, -64 - Math.random() * 3, L.hpMul)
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
    if (fired) Sound.shot(run.wpn, fired)
    Sound.flame(run.wpn === 4 && this.aliveCount() ? 1 : 0)

    this.updateZombies(h, dz)
    Grid.build(Ents.live)
    this.sepFlip = !this.sepFlip
    if (this.sepFlip) this.separate()
    Bullets.update(h, this)
    this.updateCrates(h, dz)
    this.updateGates(h, dz)
    if (this.phase === 'waves' && this.t >= L.dur && !this.pending.length) this.startBoss()
    if (Ents.boss) this.updateBoss(h)
    this.updateRocks(h)
    FX.update(h)
    this.tutorial(h)
    this.groanT -= h
    if (this.groanT <= 0) { this.groanT = U.rand(1.6, 3.5); if (Ents.live.length) Sound.groan() }
  },

  updateZombies(h, dz) {
    const live = Ents.live
    for (let i = live.length - 1; i >= 0; i--) {
      const zb = live[i]
      zb.flash = Math.max(0, zb.flash - h)
      zb.z += (zb.speed + this.speed) * h
      if (zb.burn > 0) { zb.burn -= h; if (Math.random() < h * 10) FX.fire(zb.x, 1.2 * zb.scale, zb.z, 0.8) }
      // Close to the squad, zombies turn toward the nearest gunner.
      if (zb.z > -14) {
        const s = this.nearestSoldier(zb.x)
        if (s) {
          const want = U.clamp((s.x - zb.x) * 2, -zb.steer, zb.steer)
          zb.vx = U.damp(zb.vx, want, 4, h)
        }
      } else zb.vx = U.damp(zb.vx, 0, 2, h)
      zb.x = U.clamp(zb.x + zb.vx * h, -5.4, 5.4)
      zb.yaw = Math.atan2(zb.vx, zb.speed + 1) * 0.8
      // Contact: the zombie strikes a gunner and is spent.
      let hit = null
      for (const s of this.squad) {
        if (!s.alive) continue
        if (Math.abs(zb.z - s.z) < 0.45 + zb.r && Math.abs(zb.x - s.x) < zb.r + 0.3) { hit = s; break }
      }
      if (hit) { this.damageSoldier(hit, zb.dmg); FX.burst(zb.x, zb.z, zb.type); Ents.removeZombie(zb); continue }
      if (zb.z > SQUAD_Z + 3.2) {
        const s = this.nearestSoldier(zb.x)
        if (s) this.damageSoldier(s, zb.dmg * 0.5)
        Ents.removeZombie(zb)
      }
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
      const dx = q.x - p.x, dz = q.z - p.z, rr = (p.r + q.r) * 0.85
      if (dx * dx + dz * dz >= rr * rr) return
      const d = Math.sqrt(dx * dx + dz * dz) || 0.01, o = (rr - d) * 0.25
      const nx = d > 0.02 ? dx / d : (Math.random() - 0.5), nz = d > 0.02 ? dz / d : 0
      p.x -= nx * o; q.x += nx * o; p.z -= nz * o * 0.5; q.z += nz * o * 0.5
    }
  },

  hitZombie(zb, dmg, knock, w) {
    if (!zb.alive) return
    zb.hp -= dmg; zb.flash = w === 4 ? Math.max(zb.flash, 0.02) : 0.06
    zb.z -= knock * (zb.type === 2 ? 0.25 : 1)
    if (w === 4) zb.burn = 0.8
    zb.acc += dmg
    if (this.clock - zb.numT > 0.3 || zb.hp <= 0) { UI.dmgNum(zb.acc, zb.x, 2.2 * zb.scale, zb.z); zb.acc = 0; zb.numT = this.clock }
    if (w !== 4 && Math.random() < 0.5) FX.spark(zb.x, 1.3 * zb.scale, zb.z + 0.3)
    Sound.hit()
    if (zb.hp <= 0) this.killZombie(zb)
  },
  killZombie(zb, noCoin) {
    Ents.removeZombie(zb)
    FX.burst(zb.x, zb.z, zb.type)
    Sound.kill()
    if (noCoin) return
    this.run.kills++; this.run.coins += zb.coin
    if (zb.type === 2 || Math.random() < 0.25) UI.floatText('+' + zb.coin, zb.x, 2.6 * zb.scale, zb.z, '#ffd23a', 1, true)
    if (zb.type === 2) { FX.coins(zb.x, 1.5, zb.z, 6); Sound.coin() }
  },

  updateCrates(h, dz) {
    for (let i = Ents.crates.length - 1; i >= 0; i--) {
      const c = Ents.crates[i]
      c.z += dz
      c.punch = Math.max(0, c.punch - h * 6); c.flash = Math.max(0, c.flash - h * 8)
      const s = 1 + c.punch * 0.12
      c.m.position.set(c.x, 0, c.z); c.m.scale.set(s, 1 + c.punch * 0.18, s)
      c.mat.emissive.setRGB(c.flash * 0.6, c.flash * 0.45, c.flash * 0.2)
      if (c.z > SQUAD_Z + 3) Ents.removeCrate(c)
    }
  },
  hitCrate(c, amt) {
    c.hits -= amt; c.punch = 1; c.flash = 1
    Sound.crate()
    if (Math.random() < 0.4) FX.spark(c.x, 1, c.z + 0.7, 0xffe0a0)
    if (c.hits <= 0 && c.alive) this.openCrate(c)
  },
  openCrate(c) {
    const run = this.run, rw = c.reward
    Ents.removeCrate(c)
    run.crates++
    FX.pop(c.x, 1, c.z, parseInt(REWARDS[rw].color.slice(1), 16))
    FX.debris(c.x, 0.8, c.z, 10, rw === 'grenade' ? [0xd8402a, 0xffcf2a, 0x7a1e14] : [0xb07a42, 0x6e4626, 0x2c2a30], 5, 0.22)
    Sound.pickup()
    let text = ''
    if (rw === 'weapon') {
      if (run.wpn < 4) { run.wpn++; for (const s of this.squad) Ents.setGun(s, run.wpn); text = WEAPONS[run.wpn].name.toUpperCase() + '!' }
      else { run.dmgMul *= 1.25; text = 'DAMAGE +25%' }
    } else if (rw === 'rate') { run.rateMul *= 1.2; text = 'FIRE RATE +20%' }
    else if (rw === 'damage') { run.dmgMul *= 1.25; text = 'DAMAGE +25%' }
    else if (rw === 'shooter') { text = this.addTemp(1) ? '+1 GUNNER' : 'SQUAD FULL: HEALED'; if (text[0] === 'S') this.healAll() }
    else if (rw === 'heal') { this.healAll(); text = 'SQUAD HEALED' }
    else if (rw === 'grenade') { this.grenade(this.squadX, -8, 7.5); text = 'GRENADE!' }
    UI.banner(text, REWARDS[rw].color)
    if (this.firstCrate === c && !(Save.d.tut & 2)) { Save.d.tut |= 2; UI.hint(null) }
  },
  healAll() { for (const s of this.squad) if (s.alive) { s.hp = s.max; FX.heal(s.x, s.z) } },
  grenade(x, z, r) {
    FX.explosion(x, 0.8, z, 1.6); Sound.explode(true)
    for (let i = Ents.live.length - 1; i >= 0; i--) {
      const zb = Ents.live[i]
      if ((zb.x - x) ** 2 + (zb.z - z) ** 2 > r * r) continue
      if (zb.type === 2) this.hitZombie(zb, zb.max * 0.6, 2, 0)
      else this.killZombie(zb)
    }
    const b = Ents.boss
    if (b && b.alive && (b.z - z) ** 2 < (r + 2) ** 2) this.hitBoss(b.max * 0.06, 0, b.x, 2, b.z)
  },

  updateGates(h, dz) {
    for (let i = Ents.gates.length - 1; i >= 0; i--) {
      const g = Ents.gates[i]
      g.z += dz; g.grp.position.z = g.z
      for (const hf of g.halves) {
        hf.flash = Math.max(0, (hf.flash || 0) - h * 5)
        hf.panel.material.opacity = 0.82 + hf.flash * 0.18
        hf.panel.scale.y = 1 + hf.flash * 0.04
      }
      // Walking through a "+N" gate recruits gunners for this level.
      if (!g.passed && g.z > SQUAD_Z - 0.2) {
        g.passed = true
        for (const hf of g.halves) {
          if (this.squadX < hf.x0 || this.squadX > hf.x1) continue
          if (hf.opt.kind === 'add') {
            const k = this.addTemp(hf.opt.v)
            Sound.gate(); Sound.pickup()
            UI.banner(k ? '+' + k + (k > 1 ? ' GUNNERS' : ' GUNNER') : 'SQUAD FULL', '#16c98a')
          } else Sound.gate()
          hf.panel.material.opacity = 0.3
        }
        if (this.firstGate === g && !(Save.d.tut & 4)) { Save.d.tut |= 4; UI.hint(null) }
      }
      if (g.z > SQUAD_Z + 1.2) Ents.removeGate(g)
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
    const b = Ents.makeBoss(-44, L.bossHp, L.bossName)
    b.x = this.squadX * 0.5; b.throwT = 3.5; b.minionT = L.minionT
    UI.bossBar(true, 1, L.bossName)
    // Crates still far down the road would shield the boss: they burst open with their reward.
    for (const c of Ents.crates.slice()) if (c.z < -18) this.openCrate(c)
    UI.banner('BOSS: ' + L.bossName.toUpperCase(), '#ff4a3a', 1.6)
    Sound.roar(); Sound.setMusic('boss')
    FX.shake = 0.6
  },
  updateBoss(h) {
    const b = Ents.boss, L = this.L, n = L.n
    b.flash = Math.max(0, b.flash - h * 6)
    if (b.dying > 0) {
      b.dying += h
      b.grp.rotation.x = -Math.min(1.45, b.dying * 1.6)
      b.grp.position.y = -Math.max(0, b.dying - 0.8) * 2
      b.mat.userData.uAnim.value.set(0, 0, Math.max(0, 1 - b.dying))
      if (Math.random() < h * 12 && b.dying < 1.2) FX.explosion(b.x + U.rand(-2, 2), U.rand(1, 5), b.z + U.rand(-1, 1), 0.6)
      if (b.dying > 1.8) { Ents.removeBoss(); this.win() }
      return
    }
    // Walk toward the squad and drift toward its side of the road.
    const speed = Math.min(1.5, 0.85 + 0.05 * n)
    if (b.z < SQUAD_Z - 3.4) b.z += speed * h * (b.windT > 0 ? 0.3 : 1)
    b.x = U.clamp(b.x + U.clamp(this.squadX - b.x, -1, 1) * 0.6 * h, -3.5, 3.5)
    b.grp.position.set(b.x, 0, b.z)
    b.mat.userData.uAnim.value.set(0, b.windT > 0 ? 0.5 : 3.2, b.flash * 0.8)
    b.mat.userData.uTime.value = this.clock
    // Throw rocks the squad can dodge.
    b.throwT -= h
    if (b.windT > 0) {
      b.windT -= h
      b.arm.rotation.x = U.lerp(b.arm.rotation.x, 2.7, h * 10)
      if (b.windT <= 0) {
        const tgt = this.randomSoldier()
        if (tgt) {
          const hand = b.grp.position
          Ents.throwRock(hand.x + 2.4, 6.5, hand.z + 0.5, tgt.x + U.rand(-0.3, 0.3), tgt.z, 1.35)
          Sound.whoosh()
          if (!(Save.d.tut & 8)) { Save.d.tut |= 8; UI.hint('Move to dodge the rocks!', false, 3) }
        }
        b.throwT = L.throwGap * U.rand(0.85, 1.15)
      }
    } else {
      b.arm.rotation.x = U.lerp(b.arm.rotation.x, -0.6 + Math.sin(this.clock * 3) * 0.3, h * 6)
      if (b.throwT <= 0 && b.z < SQUAD_Z - 5) b.windT = 0.65
    }
    // Minions keep coming during the fight.
    if (L.minionT) {
      b.minionT -= h
      if (b.minionT <= 0) { b.minionT = L.minionT; Ents.spawnZombie(Math.random() < 0.3 ? 1 : 0, U.rand(-4.4, 4.4), -60, L.hpMul) }
    }
    // Reaching the squad: heavy blows.
    if (b.z >= SQUAD_Z - 3.6) {
      b.contactT -= h
      if (b.contactT <= 0) {
        b.contactT = 0.6
        FX.shake = 0.5; Sound.explode(false)
        for (const s of this.squad) if (s.alive && Math.abs(s.x - b.x) < 2.6) this.damageSoldier(s, 34)
      }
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
    if (this.clock - (b.numT || 0) > 0.25) { UI.dmgNum(b.acc, b.x + U.rand(-1.5, 1.5), 7.5 + U.rand(0, 1.5), b.z, true); b.acc = 0; b.numT = this.clock }
    if (w !== 4 && Math.random() < 0.5) FX.spark(x, U.rand(2, 5), b.z + 1.6)
    if (w === 4 && Math.random() < 0.2) FX.fire(x, U.rand(2, 5), b.z + 1.4, 1.2)
    Sound.hit()
    if (b.hp <= 0) {
      b.hp = 0; b.dying = 0.001
      this.run.bossKilled = true
      Sound.roar(); Sound.explode(true)
      FX.explosion(b.x, 3, b.z, 1.8); FX.coins(b.x, 4, b.z, 30); Sound.coin()
      UI.bossBar(true, 0, b.name)
      UI.banner('BOSS DEFEATED!', '#ffd23a', 1.6)
      Portal.happy()
      for (let i = Ents.live.length - 1; i >= 0; i--) this.killZombie(Ents.live[i], true)
      this.pending.length = 0
      for (const r of Ents.rocks.slice()) Ents.removeRock(r)
    }
  },
  updateRocks(h) {
    for (let i = Ents.rocks.length - 1; i >= 0; i--) {
      const r = Ents.rocks[i]
      r.t += h
      const p = Math.min(1, r.t / r.dur)
      r.m.position.set(U.lerp(r.x0, r.x1, p), U.lerp(r.y0, 0.6, p) + Math.sin(p * Math.PI) * 5, U.lerp(r.z0, r.z1, p))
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
    if ((Save.d.tut & 1) && !(Save.d.tut & 2) && this.firstCrate && this.firstCrate.alive && this.firstCrate.z > -40 && UI.hintText !== 'crate') UI.hint('Shoot the crate to get its reward', false, 0, 'crate')
    if ((Save.d.tut & 3) === 3 && !(Save.d.tut & 4) && this.firstGate && this.firstGate.alive && this.firstGate.z > -42 && UI.hintText !== 'gate') UI.hint('Fire through gates to multiply bullets', false, 0, 'gate')
  },

  // ---------------- end of level ----------------
  win() {
    if (this.state !== 'play') return
    const run = this.run, n = run.n
    run.won = true
    Sound.flame(0); Sound.win()
    Bullets.clear()
    const bonus = ECON.clearBonus(n) + ECON.bossBonus(n)
    run.total = run.coins + bonus; run.bonus = bonus
    Save.d.coins += run.total; Save.d.kills += run.kills
    Save.d.level = n + 1; Save.d.best = Math.max(Save.d.best, n + 1)
    Save.write()
    this.levelEnded()
    this.state = 'results'
    Portal.gameplay(false)
    Sound.setMusic('menu')
    setTimeout(() => UI.showResults(run), 500)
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
    }, 1300)
  },
  giveUp() {
    const run = this.run
    run.total = run.coins; run.bonus = 0
    Save.d.coins += run.total; Save.d.kills += run.kills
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
    this.rebuildSquad(Save.d.squad, 0, this.run.wpn)
    for (const s of this.squad) { s.hp = s.max; s.x = this.squadX }
    this.layoutSquad(0, false, true)
    for (let i = Ents.live.length - 1; i >= 0; i--) if (Ents.live[i].z > -22) this.killZombie(Ents.live[i], true)
    for (const r of Ents.rocks.slice()) Ents.removeRock(r)
    if (Ents.boss) { Ents.boss.z = Math.min(Ents.boss.z, SQUAD_Z - 16); Ents.boss.throwT = 3 }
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

  // ---------------- hangar purchases ----------------
  buy(kind) {
    const d = Save.d
    let cost = 0
    if (kind === 'recruit') { if (d.squad >= 6) return false; cost = ECON.recruit[d.squad] }
    else if (kind === 'dmg') { if (d.dmgLv >= ECON.DMG_MAX) return false; cost = ECON.dmgCost(d.dmgLv) }
    else if (kind === 'rate') { if (d.rateLv >= ECON.RATE_MAX) return false; cost = ECON.rateCost(d.rateLv) }
    else if (kind === 'weapon') { if (d.weaponLv >= 4) return false; cost = ECON.weaponCost[d.weaponLv + 1] }
    if (d.coins < cost) return false
    d.coins -= cost
    if (kind === 'recruit') d.squad++
    else if (kind === 'dmg') d.dmgLv++
    else if (kind === 'rate') d.rateLv++
    else if (kind === 'weapon') d.weaponLv++
    Save.write()
    Sound.pickup()
    if (this.state === 'menu') this.rebuildSquad(d.squad, 0, d.weaponLv)
    return true
  },
  canAffordAny() {
    const d = Save.d
    return (d.squad < 6 && d.coins >= ECON.recruit[d.squad]) || (d.dmgLv < ECON.DMG_MAX && d.coins >= ECON.dmgCost(d.dmgLv)) ||
      (d.rateLv < ECON.RATE_MAX && d.coins >= ECON.rateCost(d.rateLv)) || (d.weaponLv < 4 && d.coins >= ECON.weaponCost[d.weaponLv + 1])
  },
  setQuality(q) {
    Save.d.quality = q; Save.write()
    this.quality = q < 0 ? (Input.touchUI ? 1 : 2) : q
    this.dynScale = 1
    this.resize()
  },
}

window.addEventListener('load', () => { Game.boot().catch(e => { console.error(e); LP.fail('Something went wrong while loading. Please reload the page.') }) })
