// Characters and objects: the zombie horde, the squad and its guns, rolling reward crates,
// multiplier gates, the boss and its thrown debris. Characters are drawn through Chars crowds
// (one instanced, GPU-skinned draw call per model).
'use strict'

// Zombie types. hp is the level-1 value; it grows by about 12% per level.
// nat = the ground speed of the animation at scale 1, so feet do not slide.
const ZTYPES = [
  { name: 'Walker', hp: 4, speed: 1.75, dmg: 8, atk: 1.1, coin: 1, r: 0.48, scale: 1.18, sx: 1, anim: 'zwalk', nat: 0.88, steer: 1.4 },
  { name: 'Runner', hp: 2.4, speed: 3.5, dmg: 6, atk: 0.95, coin: 1, r: 0.44, scale: 1.1, sx: 1, anim: 'zrun', nat: 3.0, steer: 2.4 },
  { name: 'Brute', hp: 30, speed: 1.25, dmg: 22, atk: 1.5, coin: 5, r: 0.95, scale: 1.75, sx: 1.04, anim: 'zwalk', nat: 0.88, steer: 0.9 },
  { name: 'Sprinter', hp: 3.2, speed: 5.4, dmg: 7, atk: 0.85, coin: 2, r: 0.44, scale: 1.08, sx: 1, anim: 'zsprint', nat: 5.6, steer: 3.2 },
]
// Squad ring colours: a bright marker under each gunner.
const TEAM = [0x22c8ff, 0xff8a1a, 0xffd21f, 0xff4fb5, 0x8cff3a, 0xa77bff]
const TEMP_COLOR = 0xbfd6ee
const SOLDIER_SCALE = 1.16, GUN_SCALE = 1.45
const SKIN = [0xc99572, 0x8d5a3b, 0xb07a52, 0xe0b090, 0x6b4430, 0xd9a273]
const ZSKIN = [0x8f9a7a, 0x7d8a6e, 0xa3a28c, 0x8c8088, 0x6f806a, 0x9c917c, 0x7a8478]
const ZSHIRT = [0x4a5a6e, 0x6e3a30, 0x7a7466, 0x34404e, 0x5e4a6e, 0x9a968a, 0x3a4a3a, 0x7a5a3a, 0xa8a090, 0x2a2a30, 0x8a3a3a]
const ZPANTS = [0x2e3444, 0x3e3226, 0x2a2e38, 0x4a4438, 0x2e3a4e, 0x1e1e22, 0x5a5048]
const ZHAIR = [0x1e1814, 0x3a2a1e, 0x4a4440, 0x6a5a40, 0x141210, 0x7a7a74]

const Ents = {
  scene: null, zMax: 140, zombies: [], live: [], dying: [], squad: [], crates: [], gates: [], boss: null, rocks: [],
  shadow: null, shadowN: 0, fr: [0, 0, 0], _m: new T.Matrix4(), _m2: new T.Matrix4(), _q: new T.Quaternion(), _e: new T.Euler(), _v: new T.Vector3(), _s: new T.Vector3(),

  build(scene, q, touch) {
    this.scene = scene; this.q = q
    this.zMax = touch ? (q === 0 ? 60 : 90) : (q === 0 ? 100 : 140)
    const low = q === 0
    this.mat = Chars.material(low)
    this.dmat = Chars.depthMaterial()
    this.zc = ['zombieA', 'zombieB', 'zombieC','brute','stalker'].map(k => new Crowd(scene, k, this.zMax, this.mat, this.dmat))
    this.sc = new Crowd(scene, 'soldier', 12, this.mat, this.dmat)
    this.bc = new Crowd(scene, 'boss', 1, this.mat, this.dmat)
    for (let i = 0; i < this.zMax; i++) this.zombies.push({ alive: false, dying: 0, id: i, look: { c0: [0, 0, 0], c1: [0, 0, 0], c2: [0, 0, 0, 8], c3: [0, 0, 0], blood: 0, glow: 1, seed: 0 } })
    // Guns: one instanced mesh per model (the whole squad carries the same gun).
    const gunMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.55 })
    this.gunGeo = Object.assign({}, Chars.guns, { flame: this.flameGunGeo() })
    this.gunMesh = {}
    for (const k in this.gunGeo) {
      const im = new T.InstancedMesh(this.gunGeo[k], gunMat, 12)
      im.instanceMatrix.setUsage(T.DynamicDrawUsage); im.frustumCulled = false; im.count = 0; im.castShadow = q >= 1
      scene.add(im); this.gunMesh[k] = im
    }
    // Ring under each gunner: easy to find your own squad in a crowd.
    const rg = new T.RingGeometry(0.4, 0.5, 24); rg.rotateX(-Math.PI / 2)
    this.rings = new T.InstancedMesh(rg, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, fog: false }), 12)
    this.rings.frustumCulled = false; this.rings.renderOrder = 2; this.rings.count = 0
    for (let i = 0; i < 12; i++) this.rings.setColorAt(i, new T.Color(1, 1, 1))
    scene.add(this.rings)
    // Soft blob shadows when real shadows are off (Low quality).
    {
      const sc = document.createElement('canvas'); sc.width = sc.height = 64
      const sg = sc.getContext('2d'), gr = sg.createRadialGradient(32, 32, 2, 32, 32, 31)
      gr.addColorStop(0, 'rgba(14,6,12,0.7)'); gr.addColorStop(1, 'rgba(14,6,12,0)')
      sg.fillStyle = gr; sg.fillRect(0, 0, 64, 64)
      const sgeo = new T.PlaneGeometry(1, 1); sgeo.rotateX(-Math.PI / 2)
      this.shadow = new T.InstancedMesh(sgeo, new T.MeshBasicMaterial({ map: new T.CanvasTexture(sc), transparent: true, depthWrite: false }), this.zMax + 40)
      this.shadow.frustumCulled = false; this.shadow.renderOrder = 1; this.shadow.count = 0
      scene.add(this.shadow)
    }
    this.setQuality(q)
    this.crateGeo = this.makeCrateGeo(); this.barrelGeo = this.makeBarrelGeo()
    this.rockGeo = this.makeRockGeo()
    this.rockMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true })
    this.gateLabels = {}; this.crateIcons = {}
  },

  setQuality(q) {
    this.q = q
    this.shadow.visible = q === 0
    for (const k in this.gunMesh || {}) this.gunMesh[k].castShadow = q >= 1
  },

  // ---------- zombies ----------
  spawnZombie(type, x, z, hpMul) {
    const t = ZTYPES[type]
    let zb = null
    for (const c of this.zombies) if (!c.alive && !c.dying) { zb = c; break }
    if (!zb) return null
    zb.inSwing = false; zb.frame = -1; zb.limp = type === 0 && Math.random() < .48; zb.guard = false; zb.alive = true; zb.dying = 0; zb.type = type; zb.x = x; zb.z = z; zb.vx = 0; zb.vz = 0
    zb.hp = zb.max = t.hp * hpMul; zb.speed = t.speed * U.rand(0.9, 1.1); zb.r = t.r; zb.dmg = t.dmg; zb.coin = t.coin
    zb.flash = 0; zb.yaw = 0; zb.scale = t.scale * U.rand(0.94, 1.06); zb.sx = t.sx
    zb.acc = 0; zb.numT = 0; zb.steer = t.steer; zb.burn = 0
    zb.state = 'walk'; zb.animT = Math.random() * 3; zb.atkT = 0; zb.target = null; zb.hitDone = false; zb.y = 0; zb.groanT = U.rand(1, 6)
    // Model and look.
    zb.model = type === 2 ? 3 : type === 1 || type === 3 ? 1 : Math.random()<.5 ? 0 : 2
    const L = zb.look, setc = (a, hex) => { _lc.set(hex); a[0] = _lc.r; a[1] = _lc.g; a[2] = _lc.b }
    setc(L.c0, type === 2 ? 0x504638 : U.pick(ZSHIRT))
    setc(L.c1, U.pick(ZPANTS))
    setc(L.c2, type===2 ? 0xb1aa94 : U.pick(ZSKIN))
    L.c2[3] = 8 + (Math.random() < 0.5 ? 1 : 0) + (type === 2 || Math.random() < 0.25 ? 16 : 0)
    setc(L.c3, U.pick(ZHAIR))
    L.blood = Math.random(); L.glow = type === 3 ? 2.2 : type === 2 ? 1.6 : 1.1; L.seed = Math.random() * 20
    this.live.push(zb)
    return zb
  },
  removeZombie(zb) {
    zb.alive = false
    const i = this.live.indexOf(zb)
    if (i >= 0) { this.live[i] = this.live[this.live.length - 1]; this.live.pop() }
  },
  // Killed: plays the fall, stays a moment, then sinks away.
  killZombieBody(zb) {
    this.removeZombie(zb)
    zb.dying = 0.001; zb.animT = 0; zb.flash = 0
    this.dying.push(zb)
  },
  clearZombies() {
    for (const z of this.live) z.alive = false
    for (const z of this.dying) z.dying = 0
    this.live.length = 0; this.dying.length = 0
  },

  // Writes every zombie (alive and falling) into its crowd.
  renderZombies() {
    for (const c of this.zc) c.begin()
    const fr = this.fr
    for (const zb of this.live) {
      const t = ZTYPES[zb.type]
      if (zb.state === 'attack') {
        Chars.sample('zscratch', zb.atkT, fr)
        if (zb.atkT < .15 && zb.frame >= 0) {
          if (!zb.inSwing) zb.entryFrame = zb.frame
          fr[1] = fr[0]; fr[0] = zb.entryFrame; fr[2] = zb.atkT/.15
        }
        zb.inSwing = zb.atkT < .15
      }
      else Chars.sample(zb.guard ? 'zidle' : zb.limp ? 'limp' : t.anim, zb.animT, fr)
      if (zb.state !== 'attack') zb.inSwing = false
      zb.frame = fr[fr[2] > .5 ? 1 : 0]
      this.zc[zb.model].push(zb.x, zb.y, zb.z, zb.yaw, zb.scale, zb.sx, fr, zb.look, zb.flash > 0 ? Math.min(0.45, zb.flash * 7) : 0, zb.burn > 0 ? Math.min(1, zb.burn * 1.4) : 0)
      this.addShadow(zb.x, zb.z, zb.r * 2.2)
    }
    for (const zb of this.dying) {
      Chars.sample('death', zb.animT, fr)
      // Blend from the last visible pose so the casualty never pops upright.
      if (zb.frame >= 0 && zb.dying < .2) {
        fr[1] = fr[0]; fr[0] = zb.frame; fr[2] = zb.dying/.2
      }
      this.zc[zb.model].push(zb.x, zb.y, zb.z, zb.yaw, zb.scale, zb.sx, fr, zb.look, 0, zb.burn > 0 ? 1 : 0)
    }
    for (const c of this.zc) c.end()
  },
  updateDying(h) {
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const zb = this.dying[i]
      zb.dying += h
      zb.animT += h * (1.06 + .12*(zb.id%4))
      zb.z -= h * Math.max(0,1-zb.dying*3) * (zb.type === 2 ? .7 : 2.1)
      zb.burn = Math.max(0, zb.burn - h * 0.5)
      if (zb.dying > 2.1) zb.y -= h * 0.9
      if (zb.dying > 3.0) { zb.dying = 0; this.dying[i] = this.dying[this.dying.length - 1]; this.dying.pop() }
    }
  },
  addShadow(x, z, r) {
    if (this.q !== 0 || this.shadowN >= this.zMax + 40) return
    const sh = this.shadow.instanceMatrix.array, so = this.shadowN++ * 16
    sh[so] = r; sh[so + 1] = 0; sh[so + 2] = 0; sh[so + 3] = 0; sh[so + 4] = 0; sh[so + 5] = 1; sh[so + 6] = 0; sh[so + 7] = 0
    sh[so + 8] = 0; sh[so + 9] = 0; sh[so + 10] = r; sh[so + 11] = 0; sh[so + 12] = x; sh[so + 13] = 0.03; sh[so + 14] = z; sh[so + 15] = 1
  },
  flushShadows() { { this.shadow.count = this.shadowN; this.shadow.instanceMatrix.needsUpdate = true; this.shadowN = 0 } },

  // ---------- squad ----------
  makeSoldier(slot, temp) {
    const team = temp ? TEMP_COLOR : TEAM[slot % TEAM.length]
    const look = temp
      ? { c0: rgb(0x6a7480), c1: rgb(0x4e5660), c2: [...rgb(SKIN[(slot + 2) % SKIN.length]), 1 + 2 + 4], c3: rgb(0x6a7078), seed: slot * 3.1 }
      : { c0: rgb(0x5f6644), c1: rgb(0x535738), c2: [...rgb(SKIN[slot % SKIN.length]), 1 + 2 + 4], c3: rgb(0x5c6242), seed: slot * 3.1 }
    return {
      slot, temp: !!temp, color: team, look, hp: 100, max: 100, alive: true, x: 0, z: 0, ox: 0, oz: 0,
      fireT: Math.random() * 0.3, recoil: 0, mdx: 0.22, mdy: 1.62, mdz: -1.1, dieT: 0, hurtT: 0, shootT: 9, animT: Math.random() * 2, mx: 0, my: 1.6, mz: -1, pose: 'aim',
    }
  },
  removeSoldier() { },
  setGun() { },

  // Draws the squad: bodies, guns in their right hands (muzzle positions are stored for bullets), rings.
  renderSquad(squad, wpn, dt) {
    const W = WEAPONS[wpn], gk = W.gun, gm = this.gunMesh[gk], mz = this.gunGeo[gk].userData.muzzle || [0, 0.06, -0.9]
    for (const k in this.gunMesh) if (k !== gk) this.gunMesh[k].count = 0
    this.sc.begin()
    const fr = this.fr, M = this._m, ss = SOLDIER_SCALE, gs = GUN_SCALE * ss
    let gi = 0, ri = 0
    const ra = this.rings.instanceMatrix.array, col = this.rings.instanceColor.array
    for (const s of squad) {
      let key = 'aim', t = s.animT
      if (!s.alive) { key = 'death'; t = s.dieT * 1.2 }
      else if (s.hurtT > 0) { key = 'hit'; t = (0.3 - s.hurtT) * 1.4 }
      else if (s.pose !== 'aim') key = s.pose
      else if (s.striding) { key = 'strafe'; t = s.stride }
      else if (wpn === 0 && s.shootT < 0.35) { key = 'shoot'; t = s.shootT }
      Chars.sample(key, t, fr)
      const y = !s.alive && s.dieT > 1.4 ? -(s.dieT - 1.4) * 0.8 : 0
      const dance = s.alive && s.pose === 'dance'
      this.sc.push(s.x, y, s.z, dance ? 0 : Math.PI, ss, 1, fr, s.look, s.hurtT > 0.2 ? 0.3 : 0, 0)
      if (s.alive) this.addShadow(s.x, s.z, 1.0)
      if (!s.alive || dance) continue
      // Gun at the right hand. The model faces +z; the squad is turned to face -z, so x and z flip.
      Chars.boneMatrix('hand_r', fr[0], fr[1], fr[2], M)
      const e = M.elements, hx = s.x - e[12] * ss, hy = e[13] * ss + y, hz = s.z - e[14] * ss
      const aiming = key === 'aim' || key === 'strafe' || key === 'shoot' || key === 'hit'
      const pitch = aiming ? s.recoil * 0.19 : -1.1, yaw = aiming ? 0 : 0.4
      this._e.set(pitch, yaw, 0); this._q.setFromEuler(this._e)
      const back = s.recoil * 0.12
      this._v.set(hx, hy, hz + back); this._s.set(gs, gs, gs)
      this._m2.compose(this._v, this._q, this._s)
      this._m2.toArray(gm.instanceMatrix.array, gi * 16); gi++
      // Muzzle in world space, for bullets and flashes.
      const mv = this._v.set(mz[0], mz[1], mz[2]).applyMatrix4(this._m2)
      s.mx = mv.x; s.my = mv.y; s.mz = mv.z
      if (aiming && s.hurtT <= 0) { s.mdx = mv.x - s.x; s.mdy = mv.y; s.mdz = mv.z - s.z }
      // Ring.
      const o = ri * 16
      ra[o] = 1; ra[o + 1] = 0; ra[o + 2] = 0; ra[o + 3] = 0; ra[o + 4] = 0; ra[o + 5] = 1; ra[o + 6] = 0; ra[o + 7] = 0
      ra[o + 8] = 0; ra[o + 9] = 0; ra[o + 10] = 1; ra[o + 11] = 0; ra[o + 12] = s.x; ra[o + 13] = 0.04; ra[o + 14] = s.z; ra[o + 15] = 1
      _lc.set(s.color); col[ri * 3] = _lc.r; col[ri * 3 + 1] = _lc.g; col[ri * 3 + 2] = _lc.b
      ri++
    }
    this.sc.end()
    gm.count = gi; if (gi) gm.instanceMatrix.needsUpdate = true
    this.rings.count = ri; if (ri) { this.rings.instanceMatrix.needsUpdate = true; this.rings.instanceColor.needsUpdate = true }
  },
  // Flamethrower: nozzle tube, igniter, grips and a fuel bottle (real-world metres, barrel along -z).
  flameGunGeo() {
    const P = Geo.P, B = Geo.box, C = Geo.cyl, R = Math.PI / 2
    const g = Geo.merge([
      P(C(0.035, 0.045, 0.7, 10), 0x3a3a40, 0, 0.02, -0.3, R), P(C(0.055, 0.045, 0.1, 10), 0x6a6a70, 0, 0.02, -0.68, R),
      P(C(0.06, 0.06, 0.06, 10), 0xd05a1a, 0, 0.02, -0.62, R), P(B(0.04, 0.12, 0.05), 0x2a2a2a, 0, -0.06, 0),
      P(B(0.04, 0.1, 0.05), 0x2a2a2a, 0, -0.05, -0.32), P(C(0.05, 0.05, 0.3, 10), 0xc8401a, 0.07, -0.03, -0.12, R),
      P(B(0.06, 0.06, 0.25), 0x1a1a1a, 0, 0.06, 0.12),
    ])
    const idx = []; for (let i = 0; i < g.attributes.position.count; i++) idx.push(i)
    g.setIndex(idx)
    g.userData = { muzzle: [0, 0.02, -0.74] }
    return g
  },

  // ---------- crates: wooden crates (and explosive barrels) rolling toward the squad ----------
  makeCrateGeo() {
    const P = Geo.P, B = Geo.box, wood = 0xa06a3a, dark = 0x5e3c20, band = 0x3a3a40
    const parts = [P(B(1.24, 1.24, 1.24), wood, 0, 0, 0)]
    // Planks on each side face, metal corner caps.
    for (const [ax, s] of [['x', 1], ['x', -1], ['y', 1], ['y', -1], ['z', 1], ['z', -1]]) {
      for (let k = -1; k <= 1; k += 2) {
        const o = 0.635 * s
        if (ax === 'x') parts.push(P(B(0.03, 1.24, 0.14), dark, o, 0, k * 0.47))
        if (ax === 'y') parts.push(P(B(1.24, 0.03, 0.14), dark, 0, o, k * 0.47))
        if (ax === 'z') parts.push(P(B(0.14, 1.24, 0.03), dark, k * 0.47, 0, o))
      }
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) parts.push(P(B(0.22, 0.22, 0.22), band, x * 0.56, y * 0.56, z * 0.56))
    return Geo.merge(parts)
  },
  makeBarrelGeo() {
    // Lies on its side (axis along x) so it can roll.
    const P = Geo.P, C = Geo.cyl, R = Math.PI / 2
    return Geo.merge([
      P(C(0.6, 0.6, 1.35, 14), 0xc83a24, 0, 0, 0, 0, 0, R), P(C(0.62, 0.62, 0.1, 14), 0x6a1a10, -0.38, 0, 0, 0, 0, R), P(C(0.62, 0.62, 0.1, 14), 0x6a1a10, 0.38, 0, 0, 0, 0, R),
      P(C(0.61, 0.61, 0.3, 14), 0xffcf2a, 0, 0, 0, 0, 0, R), P(C(0.5, 0.5, 0.04, 14), 0x2a2224, 0.68, 0, 0, 0, 0, R), P(C(0.5, 0.5, 0.04, 14), 0x2a2224, -0.68, 0, 0, 0, 0, R),
    ])
  },
  crateIcon(reward) {
    if (this.crateIcons[reward]) return this.crateIcons[reward]
    const c = document.createElement('canvas'); c.width = c.height = 128
    const g = c.getContext('2d'), col = REWARDS[reward].color
    g.fillStyle = '#1a1018'; roundRect(g, 4, 4, 120, 120, 18); g.fill()
    g.lineWidth = 8; g.strokeStyle = col; roundRect(g, 8, 8, 112, 112, 16); g.stroke()
    g.drawImage(Icons.get(reward, 96), 16, 16, 96, 96)
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace
    return (this.crateIcons[reward] = new T.MeshBasicMaterial({ map: t, toneMapped: false }))
  },
  makeCrate(x, z, reward, hits) {
    const barrel = reward === 'grenade'
    const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, emissive: 0x000000 })
    const grp = new T.Group(), body = new T.Group(), m = new T.Mesh(barrel ? this.barrelGeo : this.crateGeo, mat)
    m.castShadow = this.q >= 1
    body.add(m)
    if (!barrel) {
      // Reward icon plates on the four faces that come round while it rolls.
      const ig = new T.PlaneGeometry(0.78, 0.78), im = this.crateIcon(reward)
      for (let k = 0; k < 4; k++) {
        const p = new T.Mesh(ig, im), a = k * Math.PI / 2
        p.position.set(0, Math.sin(a) * 0.656, Math.cos(a) * 0.656); p.rotation.x = -a
        body.add(p)
      }
    }
    grp.add(body)
    grp.position.set(x, 0.65, z)
    this.scene.add(grp)
    const c = { grp, body, m, mat, x, z, reward, hits, max: hits, alive: true, punch: 0, flash: 0, r: 0.85, dist: 0, barrel, fade: 0 }
    this.crates.push(c)
    return c
  },
  // Tumble: a cube rolling over its edges, a barrel rolling smoothly.
  placeCrate(c) {
    const s = 1 + c.punch * 0.12
    if (c.barrel) { c.body.rotation.x = c.dist / 0.6; c.grp.position.set(c.x, 0.6 + c.punch * 0.1, c.z) }
    else {
      const th = c.dist / 1.24 * (Math.PI / 2), f = th % (Math.PI / 2)
      c.body.rotation.x = th
      c.grp.position.set(c.x, 0.62 * (Math.cos(f) + Math.sin(f)) + c.punch * 0.12, c.z)
    }
    c.grp.scale.setScalar(s * (1 - c.fade))
    c.mat.emissive.setRGB(c.flash * 0.6, c.flash * 0.45, c.flash * 0.2)
  },
  removeCrate(c) {
    c.alive = false; this.scene.remove(c.grp); c.mat.dispose()
    const i = this.crates.indexOf(c); if (i >= 0) this.crates.splice(i, 1)
  },

  // ---------- gates: two holographic halves on a frame, moving toward the squad ----------
  gateLabel(text, color) {
    const key = text + color
    if (this.gateLabels[key]) return this.gateLabels[key]
    const c = document.createElement('canvas'); c.width = 256; c.height = 128
    const g = c.getContext('2d')
    const grd = g.createLinearGradient(0, 0, 0, 128)
    grd.addColorStop(0, color + 'aa'); grd.addColorStop(1, color + '44')
    g.fillStyle = grd; g.fillRect(0, 0, 256, 128)
    for (let y = 0; y < 128; y += 4) { g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(0, y, 256, 1) }
    g.strokeStyle = '#ffffffcc'; g.lineWidth = 2; g.strokeRect(5, 5, 246, 118)
    g.font = '900 78px "Arial Black", "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.lineWidth = 10; g.strokeStyle = 'rgba(10,20,50,0.75)'; g.strokeText(text, 128, 68)
    g.fillStyle = '#fff'; g.fillText(text, 128, 68)
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace
    return (this.gateLabels[key] = t)
  },
  makeGate(z, left, right) {
    const grp = new T.Group(); grp.position.z = z
    const halves = []
    for (const [side, opt] of [[-1, left], [1, right]]) {
      const color = opt.kind === 'mul' ? '#117896' : '#bb7926'
      const w = World.ROAD - 0.4, cx = side * (w / 2 + 0.2)
      const panel = new T.Mesh(new T.PlaneGeometry(w, 2.4), new T.MeshBasicMaterial({ map: this.gateLabel(opt.label, color), transparent: true, opacity: 0.9, depthWrite: false, side: T.DoubleSide, fog: false, toneMapped: false }))
      panel.position.set(cx, 1.7, 0); panel.renderOrder = 3
      grp.add(panel)
      halves.push({ x0: cx - w / 2, x1: cx + w / 2, opt, panel, used: false })
    }
    const postMat = new T.MeshStandardMaterial({ color: 0x2c2a38, roughness: 0.5, metalness: 0.6 })
    const lightMat = new T.MeshBasicMaterial({ color: 0x8fe3ff, toneMapped: false })
    for (const x of [-World.ROAD, 0, World.ROAD]) {
      const post = new T.Mesh(new T.BoxGeometry(0.3, 3.2, 0.3), postMat); post.position.set(x, 1.6, 0); post.castShadow = this.q >= 1; grp.add(post)
      const strip = new T.Mesh(new T.BoxGeometry(0.08, 2.8, 0.32), lightMat); strip.position.set(x, 1.6, 0); grp.add(strip)
      const base = new T.Mesh(new T.BoxGeometry(0.7, 0.25, 0.9), postMat); base.position.set(x, 0.12, 0); grp.add(base)
    }
    const top = new T.Mesh(new T.BoxGeometry(World.ROAD * 2 + 0.3, 0.18, 0.3), postMat); top.position.set(0, 3.2, 0); grp.add(top)
    this.scene.add(grp)
    const gate = { grp, z, halves, alive: true, id: (this._gateId = ((this._gateId || 0) + 1) % 30), passed: false }
    this.gates.push(gate)
    return gate
  },
  removeGate(g) {
    g.alive = false; this.scene.remove(g.grp)
    g.grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && !o.material.map) o.material.dispose() })
    const i = this.gates.indexOf(g); if (i >= 0) this.gates.splice(i, 1)
  },

  // ---------- boss: a giant zombie ----------
  makeBoss(z, hp, name, n) {
    const look = { c0: rgb([0x3a2626, 0x2a3a2a, 0x3a3046][n % 3]), c1: rgb(0x2a2228), c2: [...rgb([0x8a7a90, 0x7a8a6a, 0x9a8070][n % 3]), 8 + 16], c3: rgb(0x1a1414), blood: 0.8, glow: 3, seed: n * 1.7 }
    this.boss = { x: 0, z, y: 0, hp, max: hp, alive: true, name, scale: 3.7, sx: 1.08, r: 2.0, look, state: 'walk', animT: 0, actT: 0, throwT: 3, flash: 0, dying: 0, contactT: 0, released: false, yaw: 0 }
    return this.boss
  },
  removeBoss() { this.boss = null; this.bc.begin(); this.bc.end() },
  renderBoss() {
    const b = this.boss
    this.bc.begin()
    if (b) {
      const fr = this.fr
      if (b.dying > 0) Chars.sample('death', b.dying * 0.9, fr)
      else if (b.state === 'throw') Chars.sample('throw', b.actT, fr)
      else if (b.state === 'smash') Chars.sample('zscratch', b.actT, fr)
      else Chars.sample('zwalk', b.animT, fr)
      this.bc.push(b.x, b.y, b.z, b.yaw, b.scale, b.sx, fr, b.look, b.flash > 0 ? 0.3 : 0, 0)
      this.addShadow(b.x, b.z, 4.5)
    }
    this.bc.end()
  },
  // World position of the boss's right hand (for the thrown debris).
  bossHand(out) {
    const b = this.boss, fr = this.fr
    Chars.sample('throw', b.actT, fr)
    const e = Chars.boneMatrix('hand_r', fr[0], fr[1], fr[2], this._m).elements
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), x = e[12] * b.scale * b.sx, z = e[14] * b.scale
    out.set(b.x + c * x + s * z, e[13] * b.scale, b.z - s * x + c * z)
    return out
  },

  // ---------- thrown debris ----------
  makeRockGeo() {
    const g = new T.IcosahedronGeometry(0.75, 1), p = g.attributes.position, c = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const k = 0.8 + Math.sin(i * 12.9898) * 0.2; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.85, p.getZ(i) * k)
      const v = 0.35 + (Math.sin(i * 78.233) * 0.5 + 0.5) * 0.15; c[i * 3] = v * 1.1; c[i * 3 + 1] = v; c[i * 3 + 2] = v * 0.95
    }
    g.setAttribute('color', new T.BufferAttribute(c, 3)); g.computeVertexNormals()
    return g
  },
  throwRock(x0, y0, z0, x1, z1, dur) {
    const m = new T.Mesh(this.rockGeo, this.rockMat)
    m.position.set(x0, y0, z0); m.castShadow = this.q >= 1
    this.scene.add(m)
    const ring = FX.marker(x1, z1, 1.5)
    const r = { m, x0, y0, z0, x1, z1, t: 0, dur, ring, alive: true }
    this.rocks.push(r)
    return r
  },
  removeRock(r) {
    r.alive = false; this.scene.remove(r.m); FX.unmark(r.ring)
    const i = this.rocks.indexOf(r); if (i >= 0) this.rocks.splice(i, 1)
  },

  clearAll() {
    this.clearZombies()
    while (this.crates.length) this.removeCrate(this.crates[0])
    while (this.gates.length) this.removeGate(this.gates[0])
    while (this.rocks.length) this.removeRock(this.rocks[0])
    this.removeBoss()
  },
}
