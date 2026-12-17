// Characters and objects: zombies (instanced, one draw call per type), the squad, reward crates,
// multiplier gates, the boss and its thrown rocks, plus blob shadows.
'use strict'

// Zombie types. hp is the level-1 value; it grows by about 12% per level.
const ZTYPES = [
  { name: 'Walker', hp: 4, speed: 1.45, dmg: 22, coin: 1, r: 0.5, scale: 1.2, steer: 1.5 },
  { name: 'Runner', hp: 2, speed: 3.7, dmg: 14, coin: 1, r: 0.44, scale: 1.1, steer: 2.6 },
  { name: 'Brute', hp: 26, speed: 0.95, dmg: 55, coin: 5, r: 1.0, scale: 1.95, steer: 0.9 },
]
// Squad colours: bright gear that never looks like a zombie.
const TEAM = [0x22c8ff, 0xff8a1a, 0xffd21f, 0xff4fb5, 0x8cff3a, 0xa77bff]
const TEMP_COLOR = 0x8fb0d0
const SOLDIER_SCALE = 1.25
const SKIN = [0xe2b48c, 0x8d5a3b, 0xc68e5e, 0xf0c8a0, 0x6b4430, 0xd9a273]

const Ents = {
  scene: null, zMesh: [], zMax: 140, zombies: [], live: [], squad: [], crates: [], gates: [], boss: null, rocks: [],
  shadow: null, shadowN: 0, bossName: '',

  build(scene, q, touch) {
    this.scene = scene
    this.zMax = touch ? (q === 0 ? 70 : 100) : (q === 0 ? 110 : 150)
    const mat = animMaterial(true)
    this.zMat = mat
    const geos = [this.walkerGeo(), this.runnerGeo(), this.bruteGeo()]
    this.zMesh = geos.map(g => {
      g.setAttribute('aAnim', new T.InstancedBufferAttribute(new Float32Array(this.zMax * 3), 3).setUsage(T.DynamicDrawUsage))
      const im = new T.InstancedMesh(g, mat, this.zMax)
      im.instanceMatrix.setUsage(T.DynamicDrawUsage); im.frustumCulled = false; im.count = 0
      const c = new T.Color(1, 1, 1)
      for (let i = 0; i < this.zMax; i++) im.setColorAt(i, c)
      scene.add(im)
      return im
    })
    for (let i = 0; i < this.zMax; i++) this.zombies.push({ alive: false, id: i })
    // Soft round shadows under everything that walks.
    const sc = document.createElement('canvas'); sc.width = sc.height = 64
    const sg = sc.getContext('2d'), gr = sg.createRadialGradient(32, 32, 2, 32, 32, 31)
    gr.addColorStop(0, 'rgba(20,8,16,0.75)'); gr.addColorStop(1, 'rgba(20,8,16,0)')
    sg.fillStyle = gr; sg.fillRect(0, 0, 64, 64)
    const st = new T.CanvasTexture(sc)
    const sgeo = new T.PlaneGeometry(1, 1); sgeo.rotateX(-Math.PI / 2)
    this.shadow = new T.InstancedMesh(sgeo, new T.MeshBasicMaterial({ map: st, transparent: true, depthWrite: false, fog: false }), this.zMax + 40)
    this.shadow.frustumCulled = false; this.shadow.renderOrder = 1; this.shadow.count = 0
    scene.add(this.shadow)
    this.soldierGeos = []
    this.gunGeos = [0, 1, 2, 3, 4].map(i => this.gunGeo(i))
    this.crateGeo = this.makeCrateGeo(); this.barrelGeo = this.makeBarrelGeo()
    this.rockGeo = new T.IcosahedronGeometry(0.75, 0)
    this.rockMat = new T.MeshLambertMaterial({ color: 0x6e5a52, flatShading: true })
    this.gateLabels = {}
  },

  // ---------- zombie models (face +z, toward the squad) ----------
  walkerGeo() {
    const P = Geo.P, B = Geo.box, skin = 0x86b05a, shirt = 0x4b6688, pants = 0x5a4632
    return Geo.merge([
      P(B(0.22, 0.86, 0.24), pants, -0.14, 0.45, 0, 0, 0, 0, 1), P(B(0.24, 0.1, 0.32), 0x2a2224, -0.14, 0.05, 0.04, 0, 0, 0, 1),
      P(B(0.22, 0.86, 0.24), pants, 0.14, 0.45, 0, 0, 0, 0, 2), P(B(0.24, 0.1, 0.32), 0x2a2224, 0.14, 0.05, 0.04, 0, 0, 0, 2),
      P(B(0.6, 0.72, 0.34), shirt, 0, 1.25, 0.05, 0.18), P(B(0.62, 0.12, 0.36), 0x3a2a22, 0, 0.93, 0.0, 0.18),
      P(B(0.2, 0.25, 0.36), 0x354a66, 0.18, 1.1, 0.1, 0.18), P(B(0.4, 0.4, 0.38), skin, 0, 1.82, 0.16, 0.2, 0.1, 0.12),
      P(B(0.08, 0.06, 0.04), 0xfff06a, -0.09, 1.86, 0.36, 0.2), P(B(0.08, 0.06, 0.04), 0xfff06a, 0.09, 1.86, 0.36, 0.2),
      P(B(0.2, 0.08, 0.04), 0x2a1012, 0, 1.7, 0.35, 0.2),
      P(B(0.15, 0.15, 0.62), skin, -0.38, 1.47, 0.34, -0.08, 0, 0, 3), P(B(0.15, 0.15, 0.62), skin, 0.38, 1.47, 0.34, -0.16, 0, 0, 3),
      P(B(0.17, 0.2, 0.2), shirt, -0.38, 1.47, 0.08, 0, 0, 0, 3), P(B(0.17, 0.2, 0.2), shirt, 0.38, 1.47, 0.08, 0, 0, 0, 3),
    ])
  },
  runnerGeo() {
    const P = Geo.P, B = Geo.box, skin = 0xa9c0a4, hood = 0xc23d36, pants = 0x2d3440
    return Geo.merge([
      P(B(0.18, 0.88, 0.2), pants, -0.12, 0.45, 0, 0, 0, 0, 1), P(B(0.2, 0.09, 0.3), 0xe8e0d0, -0.12, 0.05, 0.04, 0, 0, 0, 1),
      P(B(0.18, 0.88, 0.2), pants, 0.12, 0.45, 0, 0, 0, 0, 2), P(B(0.2, 0.09, 0.3), 0xe8e0d0, 0.12, 0.05, 0.04, 0, 0, 0, 2),
      P(B(0.48, 0.66, 0.3), hood, 0, 1.22, 0.16, 0.5), P(B(0.42, 0.22, 0.2), 0x9a2c28, 0, 1.5, -0.08, 0.5),
      P(B(0.32, 0.34, 0.32), skin, 0, 1.6, 0.42, 0.55), P(B(0.36, 0.2, 0.36), hood, 0, 1.75, 0.36, 0.55),
      P(B(0.07, 0.05, 0.04), 0xff5a3a, -0.07, 1.62, 0.6, 0.55), P(B(0.07, 0.05, 0.04), 0xff5a3a, 0.07, 1.62, 0.6, 0.55),
      P(B(0.12, 0.56, 0.13), skin, -0.32, 1.2, 0.2, -0.6, 0, 0.1, 3), P(B(0.12, 0.56, 0.13), skin, 0.32, 1.2, 0.2, 0.6, 0, -0.1, 3),
    ])
  },
  bruteGeo() {
    const P = Geo.P, B = Geo.box, skin = 0x5f7d38, vest = 0xd0702a, pants = 0x3c3330
    return Geo.merge([
      P(B(0.3, 0.86, 0.32), pants, -0.2, 0.45, 0, 0, 0, 0, 1), P(B(0.34, 0.12, 0.42), 0x1e1a1c, -0.2, 0.06, 0.05, 0, 0, 0, 1),
      P(B(0.3, 0.86, 0.32), pants, 0.2, 0.45, 0, 0, 0, 0, 2), P(B(0.34, 0.12, 0.42), 0x1e1a1c, 0.2, 0.06, 0.05, 0, 0, 0, 2),
      P(B(0.95, 0.82, 0.58), skin, 0, 1.3, 0.06, 0.22), P(B(0.98, 0.5, 0.6), vest, 0, 1.18, 0.06, 0.22),
      P(B(0.3, 0.18, 0.62), 0x8a4a1a, 0.25, 1.45, 0.08, 0.22),
      P(B(0.34, 0.32, 0.34), skin, 0, 1.86, 0.3, 0.3), P(B(0.08, 0.06, 0.04), 0xffe14a, -0.08, 1.88, 0.48, 0.3), P(B(0.08, 0.06, 0.04), 0xffe14a, 0.08, 1.88, 0.48, 0.3),
      P(B(0.26, 0.26, 0.9), skin, -0.64, 1.3, 0.3, 0.55, 0, 0.15, 3), P(B(0.26, 0.26, 0.9), skin, 0.64, 1.3, 0.3, 0.55, 0, -0.15, 3),
      P(B(0.34, 0.3, 0.34), 0x4a6a2a, -0.68, 0.95, 0.66, 0, 0, 0, 3), P(B(0.34, 0.3, 0.34), 0x4a6a2a, 0.68, 0.95, 0.66, 0, 0, 0, 3),
      P(B(0.4, 0.34, 0.38), skin, -0.62, 1.62, 0.02, 0, 0, 0, 3), P(B(0.4, 0.34, 0.38), skin, 0.62, 1.62, 0.02, 0, 0, 0, 3),
    ])
  },
  bossGeo() {
    const P = Geo.P, B = Geo.box, skin = 0x8b7a9c, dark = 0x2c2430, glow = 0xffa03a
    return Geo.merge([
      P(B(0.34, 0.86, 0.36), dark, -0.24, 0.45, 0, 0, 0, 0, 1), P(B(0.38, 0.12, 0.48), 0x161216, -0.24, 0.06, 0.06, 0, 0, 0, 1),
      P(B(0.34, 0.86, 0.36), dark, 0.24, 0.45, 0, 0, 0, 0, 2), P(B(0.38, 0.12, 0.48), 0x161216, 0.24, 0.06, 0.06, 0, 0, 0, 2),
      P(B(1.15, 0.95, 0.7), skin, 0, 1.38, 0.05, 0.2), P(B(1.18, 0.3, 0.72), 0x4a3050, 0, 0.98, 0.04, 0.2),
      P(B(0.22, 0.16, 0.1), glow, -0.3, 1.5, 0.45, 0.2), P(B(0.16, 0.14, 0.1), glow, 0.32, 1.26, 0.45, 0.2), P(B(0.12, 0.12, 0.1), glow, 0.05, 1.7, 0.42, 0.2),
      P(B(0.44, 0.4, 0.42), skin, 0, 2.0, 0.28, 0.25), P(B(0.12, 0.08, 0.04), 0xff3a2a, -0.1, 2.04, 0.5, 0.25), P(B(0.12, 0.08, 0.04), 0xff3a2a, 0.1, 2.04, 0.5, 0.25),
      P(B(0.3, 0.1, 0.06), 0x1a0a0e, 0, 1.88, 0.5, 0.25),
      P(B(0.22, 0.3, 0.3), 0x5a4a6a, -0.38, 2.28, 0.1, 0, 0, 0.4), P(B(0.22, 0.3, 0.3), 0x5a4a6a, 0.38, 2.28, 0.1, 0, 0, -0.4),
      P(B(0.5, 0.42, 0.46), skin, -0.78, 1.7, 0.02), P(B(0.3, 0.3, 1.0), skin, -0.82, 1.4, 0.4, 0.6, 0, 0, 3), P(B(0.4, 0.38, 0.4), 0x6a5a7c, -0.84, 1.0, 0.8, 0, 0, 0, 3),
      P(B(0.5, 0.42, 0.46), skin, 0.78, 1.7, 0.02),
    ])
  },
  bossArmGeo() {
    const P = Geo.P, B = Geo.box, skin = 0x8b7a9c
    return Geo.merge([P(B(0.3, 1.0, 0.3), skin, 0, -0.5, 0), P(B(0.42, 0.4, 0.42), 0x6a5a7c, 0, -1.05, 0)])
  },

  // ---------- soldiers (face -z, toward the horde; the camera sees their backs) ----------
  soldierGeo(team, skin) {
    const P = Geo.P, B = Geo.box, uni = 0x8a7a56, boots = 0x2a2420
    return Geo.merge([
      P(B(0.2, 0.8, 0.22), uni, -0.12, 0.45, 0, 0, 0, 0, 1), P(B(0.22, 0.14, 0.32), boots, -0.12, 0.07, -0.03, 0, 0, 0, 1),
      P(B(0.2, 0.8, 0.22), uni, 0.12, 0.45, 0, 0, 0, 0, 2), P(B(0.22, 0.14, 0.32), boots, 0.12, 0.07, -0.03, 0, 0, 0, 2),
      P(B(0.5, 0.62, 0.3), uni, 0, 1.2, 0), P(B(0.54, 0.44, 0.34), team, 0, 1.26, 0),
      P(B(0.4, 0.46, 0.24), 0x3d3a2c, 0, 1.24, 0.27), P(B(0.42, 0.12, 0.26), team, 0, 1.44, 0.28),
      P(B(0.56, 0.1, 0.34), 0x2e2a22, 0, 0.96, 0),
      P(Geo.ball(0.19, 8, 6), skin, 0, 1.66, 0), P(Geo.dome(0.24), team, 0, 1.7, 0.01, 0, 0, 0, 0, 1, 0.9, 1),
      P(B(0.5, 0.05, 0.5), team, 0, 1.71, 0.01, 0, Math.PI / 4, 0, 0, 0.62, 1, 0.62),
      P(B(0.14, 0.14, 0.46), uni, -0.26, 1.3, -0.16, 0.25, -0.35), P(B(0.14, 0.14, 0.46), uni, 0.26, 1.3, -0.16, 0.25, 0.35),
    ])
  },
  // Guns point toward -z. The flamethrower adds a fuel tank on the back.
  gunGeo(w) {
    const P = Geo.P, B = Geo.box, C = Geo.cyl, metal = 0x2b2b33, acc = 0x5a5a66
    const parts = {
      0: [P(B(0.08, 0.16, 0.3), metal, 0, 0, 0), P(B(0.07, 0.16, 0.08), acc, 0, -0.1, 0.1, 0.3)],
      1: [P(B(0.1, 0.14, 0.55), metal, 0, 0, -0.05), P(B(0.07, 0.22, 0.08), acc, 0, -0.14, -0.05), P(C(0.035, 0.035, 0.25, 6), metal, 0, 0.02, -0.42, Math.PI / 2)],
      2: [P(B(0.09, 0.14, 0.9), 0x4a3a2a, 0, 0, 0), P(C(0.03, 0.03, 0.45, 6), metal, 0, 0.03, -0.62, Math.PI / 2), P(C(0.05, 0.05, 0.3, 6), 0x1a1a20, 0, 0.13, -0.1, Math.PI / 2), P(B(0.06, 0.2, 0.08), metal, 0, -0.13, -0.05)],
      3: [P(B(0.12, 0.16, 0.7), 0x5a3a24, 0, 0, 0.05), P(C(0.045, 0.045, 0.6, 6), metal, -0.035, 0.03, -0.5, Math.PI / 2), P(C(0.045, 0.045, 0.6, 6), metal, 0.035, 0.03, -0.5, Math.PI / 2)],
      4: [P(C(0.07, 0.09, 0.8, 7), 0x3a3a44, 0, 0, -0.3, Math.PI / 2), P(C(0.1, 0.07, 0.14, 7), 0xff7a1a, 0, 0, -0.74, Math.PI / 2), P(B(0.08, 0.2, 0.1), acc, 0, -0.14, 0),
        P(C(0.085, 0.085, 0.4, 8), 0xe04a1a, -0.12, 0.02, 0.74), P(C(0.085, 0.085, 0.4, 8), 0xe04a1a, 0.08, 0.02, 0.74), P(B(0.28, 0.05, 0.05), 0x222228, -0.02, 0.2, 0.74)],
    }
    return Geo.merge(parts[w])
  },

  makeCrateGeo() {
    const P = Geo.P, B = Geo.box, wood = 0xb07a42, dark = 0x6e4626, band = 0x2c2a30
    return Geo.merge([
      P(B(1.3, 1.3, 1.3), wood, 0, 0.65, 0),
      P(B(1.34, 0.16, 1.34), dark, 0, 0.12, 0), P(B(1.34, 0.16, 1.34), dark, 0, 1.18, 0), P(B(1.34, 0.12, 1.34), dark, 0, 0.65, 0),
      P(B(0.14, 1.34, 0.14), band, -0.6, 0.65, 0.6), P(B(0.14, 1.34, 0.14), band, 0.6, 0.65, 0.6), P(B(0.14, 1.34, 0.14), band, -0.6, 0.65, -0.6), P(B(0.14, 1.34, 0.14), band, 0.6, 0.65, -0.6),
      P(B(1.0, 0.1, 0.05), dark, 0, 0.65, 0.67, 0, 0, 0.78), P(B(1.0, 0.1, 0.05), dark, 0, 0.65, 0.67, 0, 0, -0.78),
    ])
  },
  makeBarrelGeo() {
    const P = Geo.P, C = Geo.cyl
    return Geo.merge([
      P(C(0.6, 0.6, 1.35, 10), 0xd8402a, 0, 0.68, 0), P(C(0.62, 0.62, 0.1, 10), 0x7a1e14, 0, 0.3, 0), P(C(0.62, 0.62, 0.1, 10), 0x7a1e14, 0, 1.06, 0),
      P(C(0.61, 0.61, 0.32, 10), 0xffcf2a, 0, 0.68, 0), P(C(0.5, 0.5, 0.04, 10), 0x2a2224, 0, 1.36, 0),
    ])
  },

  // ---------- zombies ----------
  spawnZombie(type, x, z, hpMul) {
    const t = ZTYPES[type]
    let zb = null
    for (const c of this.zombies) if (!c.alive) { zb = c; break }
    if (!zb) return null
    zb.alive = true; zb.type = type; zb.x = x; zb.z = z; zb.vx = 0
    zb.hp = zb.max = t.hp * hpMul; zb.speed = t.speed * U.rand(0.88, 1.12); zb.r = t.r; zb.dmg = t.dmg; zb.coin = t.coin
    zb.phase = Math.random() * 6.28; zb.flash = 0; zb.kz = 0; zb.yaw = 0; zb.scale = t.scale * U.rand(0.95, 1.05)
    zb.acc = 0; zb.numT = 0; zb.hitT = -9; zb.steer = t.steer; zb.burn = 0
    this.live.push(zb)
    return zb
  },
  removeZombie(zb) {
    zb.alive = false
    const i = this.live.indexOf(zb)
    if (i >= 0) { this.live[i] = this.live[this.live.length - 1]; this.live.pop() }
  },
  clearZombies() { for (const z of this.live) z.alive = false; this.live.length = 0 },

  // Writes every live zombie into its type's instanced mesh.
  renderZombies(time) {
    const cnt = [0, 0, 0]
    const sh = this.shadow.instanceMatrix.array
    let sn = 0
    for (const zb of this.live) {
      const im = this.zMesh[zb.type], i = cnt[zb.type]++, e = im.instanceMatrix.array, o = i * 16
      const s = zb.scale, c = Math.cos(zb.yaw) * s, sn2 = Math.sin(zb.yaw) * s
      e[o] = c; e[o + 1] = 0; e[o + 2] = -sn2; e[o + 3] = 0
      e[o + 4] = 0; e[o + 5] = s; e[o + 6] = 0; e[o + 7] = 0
      e[o + 8] = sn2; e[o + 9] = 0; e[o + 10] = c; e[o + 11] = 0
      e[o + 12] = zb.x; e[o + 13] = 0; e[o + 14] = zb.z; e[o + 15] = 1
      const a = im.geometry.attributes.aAnim.array
      a[i * 3] = zb.phase; a[i * 3 + 1] = zb.speed * (zb.type === 1 ? 3.2 : 4.2); a[i * 3 + 2] = zb.flash > 0.03 ? 0.75 : zb.flash > 0 ? 0.4 : (zb.burn > 0 ? 0.18 : 0)
      const r = zb.r * 2.2, so = sn * 16
      sh[so] = r; sh[so + 1] = 0; sh[so + 2] = 0; sh[so + 3] = 0; sh[so + 4] = 0; sh[so + 5] = 1; sh[so + 6] = 0; sh[so + 7] = 0
      sh[so + 8] = 0; sh[so + 9] = 0; sh[so + 10] = r; sh[so + 11] = 0; sh[so + 12] = zb.x; sh[so + 13] = 0.02; sh[so + 14] = zb.z; sh[so + 15] = 1
      sn++
    }
    for (let k = 0; k < 3; k++) {
      const im = this.zMesh[k]; im.count = cnt[k]
      if (cnt[k]) { im.instanceMatrix.needsUpdate = true; im.geometry.attributes.aAnim.needsUpdate = true }
    }
    this.zMat.userData.uTime.value = time
    this.shadowN = sn
  },
  addShadow(x, z, r) {
    if (this.shadowN >= this.zMax + 40) return
    const sh = this.shadow.instanceMatrix.array, so = this.shadowN++ * 16
    sh[so] = r; sh[so + 1] = 0; sh[so + 2] = 0; sh[so + 3] = 0; sh[so + 4] = 0; sh[so + 5] = 1; sh[so + 6] = 0; sh[so + 7] = 0
    sh[so + 8] = 0; sh[so + 9] = 0; sh[so + 10] = r; sh[so + 11] = 0; sh[so + 12] = x; sh[so + 13] = 0.02; sh[so + 14] = z; sh[so + 15] = 1
  },
  flushShadows() { this.shadow.count = this.shadowN; this.shadow.instanceMatrix.needsUpdate = true },

  // ---------- squad ----------
  makeSoldier(slot, temp) {
    const team = temp ? TEMP_COLOR : TEAM[slot % TEAM.length], skin = SKIN[slot % SKIN.length]
    const key = team + ':' + skin
    let g = this.soldierGeos[key]
    if (!g) g = this.soldierGeos[key] = this.soldierGeo(team, skin)
    const mat = animMaterial(false)
    const grp = new T.Group(), body = new T.Mesh(g, mat)
    const gun = new T.Mesh(this.gunGeos[0], new T.MeshLambertMaterial({ vertexColors: true }))
    gun.position.set(0.02, 1.3, -0.42)
    grp.add(body); grp.add(gun)
    // Team-coloured ring on the ground: easy to find your own squad in a crowd.
    const ring = new T.Mesh(new T.RingGeometry(0.38, 0.48, 20), new T.MeshBasicMaterial({ color: team, transparent: true, opacity: 0.85, depthWrite: false, fog: false }))
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.renderOrder = 2
    grp.add(ring)
    grp.scale.setScalar(SOLDIER_SCALE)
    this.scene.add(grp)
    return {
      grp, body, gun, mat, ring, slot, temp: !!temp, color: team, hp: 100, max: 100, alive: true, x: 0, z: 0, ox: 0, oz: 0,
      fireT: Math.random() * 0.3, recoil: 0, fallT: 0, hurtT: 0, weapon: -1,
    }
  },
  removeSoldier(s) {
    this.scene.remove(s.grp)
    s.mat.dispose(); s.gun.material.dispose(); s.ring.geometry.dispose(); s.ring.material.dispose()
  },
  setGun(s, w) { if (s.weapon !== w) { s.weapon = w; s.gun.geometry = this.gunGeos[w] } },

  // ---------- crates ----------
  makeCrate(x, z, reward, hits) {
    const barrel = reward === 'grenade'
    const mat = new T.MeshLambertMaterial({ vertexColors: true, emissive: 0x000000 })
    const m = new T.Mesh(barrel ? this.barrelGeo : this.crateGeo, mat)
    m.position.set(x, 0, z); m.rotation.y = U.rand(-0.25, 0.25)
    this.scene.add(m)
    const c = { m, mat, x, z, reward, hits, max: hits, alive: true, punch: 0, flash: 0, r: 0.85 }
    this.crates.push(c)
    return c
  },
  removeCrate(c) {
    c.alive = false; this.scene.remove(c.m); c.mat.dispose()
    const i = this.crates.indexOf(c); if (i >= 0) this.crates.splice(i, 1)
  },

  // ---------- gates: two halves across the road, each with its own bonus ----------
  gateLabel(text, color) {
    const key = text + color
    if (this.gateLabels[key]) return this.gateLabels[key]
    const c = document.createElement('canvas'); c.width = 256; c.height = 128
    const g = c.getContext('2d')
    const grd = g.createLinearGradient(0, 0, 0, 128)
    grd.addColorStop(0, color + 'cc'); grd.addColorStop(1, color + '66')
    g.fillStyle = grd; g.fillRect(0, 0, 256, 128)
    g.strokeStyle = '#ffffffcc'; g.lineWidth = 6; g.strokeRect(5, 5, 246, 118)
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
      const color = opt.kind === 'mul' ? '#2f86ff' : '#16c98a'
      const w = World.ROAD - 0.4, cx = side * (w / 2 + 0.2)
      const panel = new T.Mesh(new T.PlaneGeometry(w, 2.4), new T.MeshBasicMaterial({ map: this.gateLabel(opt.label, color), transparent: true, opacity: 0.9, depthWrite: false, side: T.DoubleSide, fog: false }))
      panel.position.set(cx, 1.6, 0); panel.renderOrder = 3
      grp.add(panel)
      halves.push({ x0: cx - w / 2, x1: cx + w / 2, opt, panel, used: false })
    }
    const postMat = new T.MeshLambertMaterial({ color: 0x2c2a38, emissive: 0x1a2a6a })
    for (const x of [-World.ROAD, 0, World.ROAD]) {
      const post = new T.Mesh(new T.BoxGeometry(0.32, 3.1, 0.32), postMat); post.position.set(x, 1.55, 0); grp.add(post)
      const cap = new T.Mesh(new T.BoxGeometry(0.5, 0.2, 0.5), new T.MeshBasicMaterial({ color: 0x8fe3ff, fog: false })); cap.position.set(x, 3.15, 0); grp.add(cap)
    }
    this.scene.add(grp)
    const gate = { grp, z, halves, alive: true, id: (this._gateId = ((this._gateId || 0) + 1) % 30), passed: false }
    this.gates.push(gate)
    return gate
  },
  removeGate(g) {
    g.alive = false; this.scene.remove(g.grp)
    g.grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose() })
    const i = this.gates.indexOf(g); if (i >= 0) this.gates.splice(i, 1)
  },

  // ---------- boss ----------
  makeBoss(z, hp, name) {
    if (!this.bossBody) { this.bossBody = this.bossGeo(); this.bossArm = this.bossArmGeo() }
    const mat = animMaterial(false)
    const grp = new T.Group(), body = new T.Mesh(this.bossBody, mat)
    const arm = new T.Group(), armMesh = new T.Mesh(this.bossArm, mat)
    arm.position.set(0.82, 1.75, 0.02); arm.add(armMesh)
    grp.add(body); grp.add(arm)
    const scale = 3.1
    grp.scale.setScalar(scale); grp.position.set(0, 0, z)
    this.scene.add(grp)
    this.boss = { grp, mat, arm, x: 0, z, hp, max: hp, alive: true, name, scale, throwT: 3, windT: 0, flash: 0, dying: 0, r: 1.5, enterT: 0, contactT: 0, aimX: 0 }
    return this.boss
  },
  removeBoss() {
    if (!this.boss) return
    this.scene.remove(this.boss.grp); this.boss.mat.dispose(); this.boss = null
  },

  // ---------- thrown rocks ----------
  throwRock(x0, y0, z0, x1, z1, dur) {
    const m = new T.Mesh(this.rockGeo, this.rockMat)
    m.position.set(x0, y0, z0)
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
