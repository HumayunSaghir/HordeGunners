// Weapons and bullets. Bullets live in flat typed arrays (no per-frame allocation), are drawn as one
// instanced tracer mesh, and are tested against
// zombies through a grid of z-buckets. Crossing a gate multiplies them.
'use strict'

// gun = model key (assets-guns.js), snd = recording key (assets-sfx.js). Real-world models, generic names.
// life = effective range / bullet speed: pistol 30 m, SMG 28, AK 34, M4 35, shotgun 17, sniper 50, MG 36, bullpup 39, auto 24, heavy 60.
const WEAPONS = [
  { name: 'Pistol', gun: 'pistol', snd: 'pistol', rate: 0.40, dmg: 1.0, n: 1, spread: 0.02, speed: 48, life: 0.625, pierce: 0, knock: 0.22, color: 0xffbf32, len: 2.15, recoil: 0.5, shell: 1 },
  { name: 'SMG', gun: 'smg', snd: 'smg', rate: 0.12, dmg: 0.55, n: 1, spread: 0.07, speed: 50, life: 0.560, pierce: 0, knock: 0.12, color: 0xffd060, len: 1.3, recoil: 0.35, shell: 1 },
  { name: 'AK-47', gun: 'ak47', snd: 'ak47', rate: 0.16, dmg: 1.3, n: 1, spread: 0.04, speed: 60, life: 0.567, pierce: 0, knock: 0.3, color: 0xffc070, len: 2.0, recoil: 0.7, shell: 1 },
  { name: 'M4 Carbine', gun: 'm4', snd: 'm4', rate: 0.11, dmg: 1.15, n: 1, spread: 0.03, speed: 64, life: 0.547, pierce: 0, knock: 0.26, color: 0xfff0b0, len: 2.0, recoil: 0.5, shell: 1 },
  { name: 'Pump Shotgun', gun: 'shotgun', snd: 'shotgun', rate: 0.62, dmg: 1.05, n: 6, spread: 0.36, speed: 44, life: 0.386, pierce: 0, knock: 0.6, color: 0xffb070, len: 1.0, recoil: 1.2, shell: 2 },
  { name: 'Sniper Rifle', gun: 'sniper', snd: 'sniper', rate: 0.7, dmg: 7, n: 1, spread: 0.004, speed: 110, life: 0.455, pierce: 4, knock: 0.7, color: 0x9ff6ff, len: 4.5, recoil: 1.4, shell: 1 },
  { name: 'Machine Gun', gun: 'lmg', snd: 'lmg', rate: 0.07, dmg: 0.95, n: 1, spread: 0.06, speed: 62, life: 0.581, pierce: 0, knock: 0.25, color: 0xffd070, len: 2.0, recoil: 0.4, shell: 1 },
  { name: 'Bullpup', gun: 'bullpup', snd: 'm4', pitch: 1.15, rate: .092, dmg: 1.48, n: 1, spread: .017, speed: 80, life: .49, pierce: 1, knock: .26, color: 0xffec94, len: 2.6, recoil: .48, shell: 1 },
  { name: 'Auto-12', gun: 'auto12', snd: 'shotgun', pitch: 1.18, rate: .32, dmg: 1.18, n: 6, spread: .26, speed: 60, life: .4, pierce: 1, knock: .45, color: 0xffac65, len: 1.4, recoil: .94, shell: 2 },
  { name: 'Heavy .50', gun: 'heavy', snd: 'sniper', pitch: .76, rate: .42, dmg: 12.5, n: 1, spread: .006, speed: 125, life: .48, pierce: 5, knock: .87, color: 0xb8faff, len: 5.1, recoil: 1.45, shell: 1 },
]
const LAST_WEAPON = WEAPONS.length - 1

// Zombies sorted into z-buckets once per step, so each bullet only tests its neighbours.
const Grid = {
  Z0: -100, BS: 1.5, N: 80, cells: [], counts: null,
  init() { for (let i = 0; i < this.N; i++) this.cells.push([]); this.counts = new Int32Array(this.N) },
  build(live) {
    this.counts.fill(0)
    for (const zb of live) {
      const c = Math.floor((zb.z - this.Z0) / this.BS)
      if (c < 0 || c >= this.N) continue
      this.cells[c][this.counts[c]++] = zb
    }
  },
  cell(z) { return Math.floor((z - this.Z0) / this.BS) },
}

const Bullets = {
  max: 600, n: 0,
  init(scene, max) {
    this.max = max
    const F = n => new Float32Array(n), I = n => new Int32Array(n)
    Object.assign(this, { x: F(max), y: F(max), z: F(max), vx: F(max), vz: F(max), life: F(max), age: F(max), dmg: F(max), w: I(max), pierce: I(max), gmask: I(max), hits: I(max * 4), hp: I(max), list: I(max), free: I(max) })
    for (let i = 0; i < max; i++) this.free[i] = max - 1 - i
    this.freeN = max; this.n = 0
    const geo = new T.BoxGeometry(1, 1, 1)
    this.mesh = new T.InstancedMesh(geo, new T.MeshBasicMaterial({ color: 0xffffff, blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false, toneMapped: false }), max)
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.count = 0
    const c = new T.Color(1, 1, 1)
    for (let i = 0; i < max; i++) this.mesh.setColorAt(i, c)
    this.mesh.instanceColor.setUsage(T.DynamicDrawUsage)
    this.mesh.renderOrder = 5
    scene.add(this.mesh)
    this.wcol = WEAPONS.map(w => new T.Color(w.color))
  },
  clear() {
    for (let i = 0; i < this.max; i++) this.free[i] = this.max - 1 - i
    this.freeN = this.max; this.n = 0; this.mesh.count = 0
  },
  spawn(x, y, z, vx, vz, life, dmg, pierce, w, gmask) {
    if (!this.freeN) return -1
    const i = this.free[--this.freeN]
    this.x[i] = x; this.y[i] = y; this.z[i] = z; this.vx[i] = vx; this.vz[i] = vz; this.life[i] = life; this.age[i] = 0
    this.dmg[i] = dmg; this.pierce[i] = pierce; this.w[i] = w; this.gmask[i] = gmask; this.hp[i] = 0
    this.hits[i * 4] = this.hits[i * 4 + 1] = this.hits[i * 4 + 2] = this.hits[i * 4 + 3] = -1
    this.list[this.n++] = i
    return i
  },
  kill(k) { // k = index into list
    const i = this.list[k]
    this.list[k] = this.list[--this.n]
    this.free[this.freeN++] = i
  },

  // Fires one volley from a soldier.
  fire(s, wi, dmgMul) {
    const W = WEAPONS[wi], mx = s.mx, mz = s.mz, my = s.my
    // Correct small lateral errors at short range, keeping lane choice manual.
    let aim = 0, nearest = 16
    for (const z of Ents.live) {
      const dz = mz - z.z, dx = z.x - mx
      if (dz > 0 && dz < nearest && Math.abs(dx) < (Game.run.raid ? .88 : 1.75)) {
        nearest = dz
        aim = U.clamp(Math.atan2(dx,dz), -.28, .28)
      }
    }
    // Aim the left flank at the actual target. Keep the inside flank fighting.
    if(Game.run.supply && !Game.run.railLock && Game.squadX < -3.2 && mx < -3.5)
      aim=Math.atan2(-5.84-mx,mz+4.77)
    for (let k = 0; k < W.n; k++) {
      const a = (Game.squadX>2.65 && Ents.crates.length ? 0 : aim) + (W.n > 1 ? (k / (W.n - 1) - 0.5) * W.spread + U.rand(-0.02, 0.02) : U.rand(-W.spread, W.spread))
      const sp = W.speed
      this.spawn(mx, my, mz, Math.sin(a) * sp, -Math.cos(a) * sp, W.life, W.dmg * dmgMul, W.pierce + (Game.run.raid || !Game.run.boost ? 0 : 1), wi, 0)
    }
    FX.muzzle(mx, my, mz, wi); if (W.shell) FX.shell(s.x - 0.25, my - 0.15, s.z - 0.4, W.shell)
    s.recoil = W.recoil; s.shootT = 0
  },

  update(dt, G) {
    const B = this
    for (let k = B.n - 1; k >= 0; k--) {
      const i = B.list[k]
      const x0 = B.x[i], z0 = B.z[i], x1 = x0 + B.vx[i] * dt, z1 = z0 + B.vz[i] * dt
      B.x[i] = x1; B.z[i] = z1; B.age[i] += dt
      if (B.age[i] >= B.life[i] || z1 < -90 || x1 < -12 || x1 > 12) { B.kill(k); continue }
      // Gates: bullets crossing a bonus gate are multiplied (once per gate).
      for (const g of Ents.gates) {
        if (!(z0 > g.z && z1 <= g.z)) continue
        const bit = 1 << g.id
        if (B.gmask[i] & bit) continue
        const t = (z0 - g.z) / (z0 - z1), gx = x0 + (x1 - x0) * t
        for (const h of g.halves) {
          if (gx < h.x0 || gx > h.x1 || h.opt.kind !== 'mul') continue
          B.gmask[i] |= bit
          G.gateHit(h, gx, g.z)
          this.multiply(i, h.opt.v)
        }
      }
      // Interpolate the crossing so fast rounds and piercing shots count exactly once.
      if(G.run.supply && !G.run.railLock && !G.run.bossKilled && z0>-4.77 && z1<=-4.77){
        const x=x0+(x1-x0)*(z0+4.77)/(z0-z1)
        if(x>=-6.85 && x<=-5.05){
          G.hitSupply(x)
          B.kill(k)
          continue
        }
      }
      // Crates block bullets.
      let dead = false
      for (const c of Ents.crates) {
        if (!c.alive || segHit(x0, z0, x1, z1, c.x, c.z, c.r) < 0) continue
        G.hitCrate(c, B.w[i] === 9 ? 5 : B.w[i] === 5 ? 3 : 1, x1, z1)
        dead = true; break
      }
      if (dead) { B.kill(k); continue }
      // Boss.
      const bs = Ents.boss
      if (bs && bs.alive && bs.dying <= 0 && segHit(x0, z0, x1, z1, bs.x, bs.z, bs.r) >= 0) {
        if (!this.seen(i, 999)) {
          G.hitBoss(B.dmg[i], B.w[i], x1, B.y[i], bs.z + 1.2)
          if (B.pierce[i] > 0) { B.pierce[i]--; this.remember(i, 999) } else { B.kill(k); continue }
        }
      }
      // Zombies (nearest along the path first; piercing bullets go on).
      const lo = Math.max(0, Grid.cell(Math.min(z0, z1) - 1)), hi = Math.min(Grid.N - 1, Grid.cell(Math.max(z0, z1) + 1))
      let guard = 0
      while (guard++ < 4) {
        let best = null, bt = 2
        for (let c = lo; c <= hi; c++) {
          const cell = Grid.cells[c], cn = Grid.counts[c]
          for (let j = 0; j < cn; j++) {
            const zb = cell[j]
            if (!zb.alive || this.seen(i, zb.id)) continue
            const t = segHit(x0, z0, x1, z1, zb.x, zb.z, zb.r)
            if (t >= 0 && t < bt) { bt = t; best = zb }
          }
        }
        if (!best) break
        G.hitZombie(best, B.dmg[i], WEAPONS[B.w[i]].knock, B.w[i])
        if (B.pierce[i] > 0) { B.pierce[i]--; this.remember(i, best.id) }
        else { dead = true; break }
      }
      if (dead) B.kill(k)
    }
  },
  seen(i, id) { const o = i * 4, h = this.hits; return h[o] === id || h[o + 1] === id || h[o + 2] === id || h[o + 3] === id },
  remember(i, id) { const o = i * 4, h = this.hits; h[o + 3] = h[o + 2]; h[o + 2] = h[o + 1]; h[o + 1] = h[o]; h[o] = id },

  // ×k: k-1 copies fan out from the original. When the pool is full the original carries the extra damage.
  multiply(i, k) {
    const B = this, sp = Math.hypot(B.vx[i], B.vz[i]), a0 = Math.atan2(B.vx[i], -B.vz[i])
    const step = k === 2 ? 0.09 : 0.07
    let made = 1
    for (let c = 1; c < k; c++) {
      const a = a0 + (c - (k - 1) / 2) * step * (k === 2 ? 1 : 1)
      const j = this.spawn(B.x[i], B.y[i], B.z[i], Math.sin(a) * sp, -Math.cos(a) * sp, B.life[i] - B.age[i], B.dmg[i], B.pierce[i], B.w[i], B.gmask[i])
      if (j >= 0) made++
    }
    if (k === 2) { const a = a0 - step * 0.5; B.vx[i] = Math.sin(a) * sp; B.vz[i] = -Math.cos(a) * sp }
    if (made < k) B.dmg[i] *= (k - made + 1)
  },

  render() {
    const B = this, e = B.mesh.instanceMatrix.array, col = B.mesh.instanceColor.array
    let m = 0
    for (let k = 0; k < B.n; k++) {
      const i = B.list[k], w = B.w[i]
      const W = WEAPONS[w], sp = Math.hypot(B.vx[i], B.vz[i]) || 1, dx = B.vx[i] / sp, dz = B.vz[i] / sp
      const len = Math.min(W.len, B.age[i] * sp + 0.05), th = w === 5 ? 0.085 : 0.065, o = m * 16
      e[o] = dz * th; e[o + 1] = 0; e[o + 2] = -dx * th; e[o + 3] = 0
      e[o + 4] = 0; e[o + 5] = th; e[o + 6] = 0; e[o + 7] = 0
      e[o + 8] = dx * len; e[o + 9] = 0; e[o + 10] = dz * len; e[o + 11] = 0
      e[o + 12] = B.x[i] - dx * len * 0.5; e[o + 13] = B.y[i]; e[o + 14] = B.z[i] - dz * len * 0.5; e[o + 15] = 1
      const c = B.gmask[i] || Game.run?.boost ? GATE_TINT : this.wcol[w]
      col[m * 3] = c.r; col[m * 3 + 1] = c.g; col[m * 3 + 2] = c.b
      m++
    }
    B.mesh.count = m
    if (m) { B.mesh.instanceMatrix.needsUpdate = true; B.mesh.instanceColor.needsUpdate = true }
  },
}
const GATE_TINT = new T.Color(0x9fdcff)

// Segment (x0,z0)-(x1,z1) against a circle: returns the segment parameter of the closest approach,
// or -1 when it misses.
function segHit(x0, z0, x1, z1, cx, cz, r) {
  const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz
  let t = l2 > 0 ? ((cx - x0) * dx + (cz - z0) * dz) / l2 : 0
  t = t < 0 ? 0 : t > 1 ? 1 : t
  const px = x0 + dx * t - cx, pz = z0 + dz * t - cz
  return px * px + pz * pz <= r * r ? t : -1
}
