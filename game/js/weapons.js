// Weapons and bullets. Bullets live in flat typed arrays (no per-frame allocation), are drawn as one
// instanced tracer mesh, and are tested against
// zombies through a grid of z-buckets. Crossing a gate multiplies them.
'use strict'

// Name, mesh, seconds per round, damage, cone half-angle, muzzle speed, penetration, pitch.
const WEAPONS = [
  ['AR-01', 'ar01', .153, .87, .046, 53, 0, 1.08],
  ['AR-02', 'ar02', .133, .94, .039, 57, 0, .96],
  ['AK-47', 'ak47', .140, 1.30, .040, 60, 0, 1],
  ['M4 Carbine','m4',.110,1.15,.030,64,0,1],
  ['Kite BP','ar05',.096,1.12,.036,61,0,1.13],
  ['AR-6 Forge','ar06',.130,1.66,.025,68,0,.89],
  ['AR-7 Viper','ar07',.087,1.20,.038,63,0,1.09],
  ['Lynx BP','ar08',.098,1.46,.024,69,0,1.03],
  ['AR-9 Wolf','ar09',.112,1.80,.030,72,0,.92],
  ['Talon BP','ar10',.080,1.38,.035,67,0,1.16],
  ['AR-11 Hawk','ar11',.095,1.76,.018,78,0,1.04],
  ['AR-12 Ram','ar12',.118,2.37,.022,80,0,.86],
  ['Kite S','ar13',.088,1.83,.021,74,1,.91],
  ['AK-47 R','ar14',.104,2.30,.027,78,1,.95],
  ['M4 Strike','ar15',.079,1.87,.020,84,1,1.14],
  ['Wolf S','ar16',.099,2.51,.022,81,1,.87],
  ['Talon XR','ar17',.072,1.96,.027,80,1,1.12],
  ['Hawk S','ar18',.089,2.61,.014,90,1,.93],
  ['Ram XR','ar19',.106,3.32,.018,89,2,.84],
  ['AR-20 Apex','ar20',.074,2.54,.016,94,2,1.05]
].map(([name,gun,rate,dmg,spread,speed,pierce,pitch],i)=>({
  name,gun,rate,dmg,spread,speed,pierce,pitch,n:1,shell:1,
  // Five recorded families: light starters, assault rifles (two voices), rapid-fire and heavy marksman rifles.
  snd:i<2?'smg':rate<.085?'lmg':dmg>=2.3?'dmr':[2,5,8].includes(i)?'ak47':'m4',
  // Four-round patterns average one interval so the listed sustained DPS is preserved.
  cycle:rate<.09?[.86,.94,1,1.2]:dmg>=1.6?[1.12,.92,1.04,.92]:spread<.031?[.8,1.2,.8,1.2]:[1,1,1,1],
  tone:Math.round(115+speed*.95-dmg*19+i%4*9),
  life:(30+i*.5)/speed,knock:.10+dmg*.055,recoil:.22+dmg*.17+rate*1.1,
  // Higher tiers fire thicker, longer, hotter tracers so every upgrade is visible.
  th:.07+i*.0045+(pierce?.012:0),len:1.9+speed*.009+i*.025
}))
for (const w of WEAPONS) w.color = {smg:0xffe9a0,m4:0xffc451,ak47:0xffa13a,lmg:0xff8f3a,dmr:0xbdeeff}[w.snd]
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
      const dz = mz - z.z
      if(dz<=0||dz>=nearest)continue
      const dx = z.x - mx
      if (Math.abs(dx) < (Game.run.raid ? .88 : Game.run.assist)) {
        nearest = dz
        aim = U.clamp(Math.atan2(dx,dz), -.18, .18)
      }
    }
    // Aim the left flank at the actual target. Keep the inside flank fighting.
    if(Game.run.supply && !Game.run.railLock && Game.squadX < -3.2 && mx < -3.5)
      aim=Math.atan2(-5.84-mx,mz+4.77)
    const a = (Game.squadX>2.65 && Ents.crates.length ? 0 : aim) + U.rand(-W.spread,W.spread)*(Game.run.spread||1)
    this.spawn(mx,my,mz,Math.sin(a)*W.speed,-Math.cos(a)*W.speed,W.life,W.dmg*dmgMul*(1+.025*(Game.run.ranks?.[wi]||0)),
      Math.min(3,W.pierce + (Game.run.pierce||0) + (Game.run.raid || !Game.run.boost ? 0 : 1)),wi,0)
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
        // The labelled wall is the front plane, not the centre of a collision sphere.
        if(!c.alive || c.fade || z1>c.z || z0<c.z-5.88)continue
        const t=U.clamp((z0-c.z)/(z0-z1),0,1)
        const x=x0+(x1-x0)*t
        if(Math.abs(x-c.x)>c.r && Math.abs(x1-c.x)>c.r)continue
        G.hitCrate(c,1,x,z0+(z1-z0)*t)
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
            if (!zb.alive || Math.abs(zb.x-x1)>zb.r+Math.abs(x1-x0) || this.seen(i, zb.id)) continue
            const t = segHit(x0, z0, x1, z1, zb.x, zb.z, zb.r)
            if (t >= 0 && t < bt) { bt = t; best = zb }
          }
        }
        if (!best) break
        const dmg=Ops.bullet(G.run,best,x0+(x1-x0)*bt,B.dmg[i])
        const lateral=U.clamp((best.x-x0-(x1-x0)*bt)/best.r+B.vx[i]*.02,-1,1)
        G.hitZombie(best, dmg, WEAPONS[B.w[i]].knock, B.w[i], lateral)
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
      const len = Math.min(W.len, B.age[i] * sp + 0.05), th = W.th, o = m * 16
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
