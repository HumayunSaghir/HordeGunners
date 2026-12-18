// Shared mesh helpers, daylight bridge lighting and ground decals.
'use strict'
const T = THREE

// ---------- geometry builder: merges primitives into one vertex-coloured mesh ----------
const Geo = {
  _c: new T.Color(),
  _m: new T.Matrix4(), _q: new T.Quaternion(), _e: new T.Euler(), _v: new T.Vector3(), _s: new T.Vector3(),
  P(g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, part = 0, sx = 1, sy = 1, sz = 1) {
    return { g, color, x, y, z, rx, ry, rz, part, sx, sy, sz }
  },
  // Places a part list (built around the origin) at x,z with a yaw, for static scenery.
  place(parts, x, y, z, ry, s = 1, rx = 0, rz = 0) {
    const m = new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(s, s, s))
    return parts.map(p => {
      const local = new T.Matrix4().compose(new T.Vector3(p.x, p.y, p.z), new T.Quaternion().setFromEuler(new T.Euler(p.rx, p.ry, p.rz)), new T.Vector3(p.sx, p.sy, p.sz))
      const w = new T.Matrix4().multiplyMatrices(m, local), pos = new T.Vector3(), q = new T.Quaternion(), sc = new T.Vector3()
      w.decompose(pos, q, sc)
      const e = new T.Euler().setFromQuaternion(q)
      return { g: p.g, color: p.color, x: pos.x, y: pos.y, z: pos.z, rx: e.x, ry: e.y, rz: e.z, part: p.part, sx: sc.x, sy: sc.y, sz: sc.z }
    })
  },
  merge(parts) {
    let n = 0
    const geos = parts.map(p => {
      const g = p.g.index ? p.g.toNonIndexed() : p.g.clone()
      this._e.set(p.rx, p.ry, p.rz); this._q.setFromEuler(this._e)
      this._m.compose(this._v.set(p.x, p.y, p.z), this._q, this._s.set(p.sx, p.sy, p.sz))
      g.applyMatrix4(this._m)
      n += g.attributes.position.count
      return g
    })
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3)
    let o = 0
    geos.forEach((g, i) => {
      const p = parts[i], c = this._c.set(p.color), cnt = g.attributes.position.count
      pos.set(g.attributes.position.array, o * 3)
      nor.set(g.attributes.normal.array, o * 3)
      for (let k = 0; k < cnt; k++) { col[(o + k) * 3] = c.r; col[(o + k) * 3 + 1] = c.g; col[(o + k) * 3 + 2] = c.b }
      o += cnt
      g.dispose()
    })
    const out = new T.BufferGeometry()
    out.setAttribute('position', new T.BufferAttribute(pos, 3))
    out.setAttribute('normal', new T.BufferAttribute(nor, 3))
    out.setAttribute('color', new T.BufferAttribute(col, 3))
    out.computeBoundingSphere()
    return out
  },
  box: (w, h, d) => new T.BoxGeometry(w, h, d),
  cyl: (rt, rb, h, s = 8) => new T.CylinderGeometry(rt, rb, h, s),
  ball: (r, w = 8, h = 6) => new T.SphereGeometry(r, w, h),
  dome: r => new T.SphereGeometry(r, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2),
}

// Seeded random for the street layout (same street every run).
const WR = U.rng(20261218)
const wr = (a, b) => a + WR() * (b - a)
const wpick = a => a[Math.floor(WR() * a.length)]

const World = {
  ROAD: 6,          // road half-width
  LANE: 6.55,        // the squad's centre stays within ±LANE minus its own half-width
  NEAR: 16, FAR: -130,
  fires: [], scene: null, fogColor: 0x537487, lights: [], decals: null, decalN: 0, pools: [],

  build(scene, q, renderer) {
    this.scene = scene; this.q = q
    Bridge.build(scene)
    const key = this.key = new T.DirectionalLight(0xffecd5,2.05)
    key.position.set(-32, 31, 1); key.target.position.set(0, 0, -22)
    scene.add(key); scene.add(key.target)
    Object.assign(key.shadow.camera, { left: -26, right: 26, top: 40, bottom: -36, near: 5, far: 90 })
    key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03
    key.shadow.camera.updateProjectionMatrix()
    this.setQuality(q)
    this.gunLight = new T.PointLight(0xffad50,0,5,1.6)
    scene.add(this.gunLight)
    this.buildDecals(scene)
  },

  // ---------- blood decals on the road (ring buffer, fading) ----------
  buildDecals(scene) {
    const c = document.createElement('canvas'); c.width = c.height = 128
    const g = c.getContext('2d')
    for (let i = 0; i < 26; i++) {
      const r = i === 0 ? 34 : U.rand(4, 16), a = Math.random() * 6.28, d = i === 0 ? 0 : U.rand(18, 52)
      g.fillStyle = `rgba(${U.randi(38, 56)},${U.randi(52, 70)},14,${i === 0 ? 0.8 : 0.7})`
      g.beginPath(); g.ellipse(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, r, r * U.rand(0.6, 1), a, 0, 7); g.fill()
    }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace
    const cap = this.decalCap = this.q === 0 ? 40 : 90
    const geo = new T.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2)
    const m = this.decals = new T.InstancedMesh(geo, new T.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0.9 }), cap)
    m.count = 0; m.frustumCulled = false; m.renderOrder = 1; m.receiveShadow = true
    this.decalT = new Float32Array(cap)
    scene.add(m)
  },
  blood(x, z, s) {
    const i = this.decalN % this.decalCap, d = this._d || (this._d = new T.Object3D())
    d.position.set(x, 0.015 + (i % 7) * 0.0012, z); d.rotation.set(0, Math.random() * 6.28, 0); d.scale.set(s, 1, s * U.rand(0.7, 1.2)); d.updateMatrix()
    this.decals.setMatrixAt(i, d.matrix); this.decals.instanceMatrix.needsUpdate = true
    this.decalN++; this.decals.count = Math.min(this.decalN, this.decalCap)
  },
  clearDecals() { this.decalN = 0; this.decals.count = 0 },

  // Shadows: off on Low, 1024 on Medium, 2048 on High.
  setQuality(q) {
    this.q = q
    const key = this.key, s = q >= 2 ? 2048 : 1024
    key.castShadow = q >= 1
    if (key.shadow.mapSize.x !== s) { key.shadow.mapSize.set(s, s); if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null } }
  },
  muzzle(x, recoil, boost) {
    if (!this.q) return
    this.gunLight.position.set(x,1.55,-1.6)
    this.gunLight.color.setHex(boost ? 0x64dfff : 0xffaf63)
    this.gunLight.intensity = 4+recoil*6
  },
  update(dt, time) {
    this.gunLight.intensity *= Math.exp(-dt*27)
    this.key.intensity = 2.6 + (this.flash || 0)
    this.flash = Math.max(0, (this.flash || 0) - dt * 10)
    Districts.update(time)
    Bridge.belt.offset.y=(time*2.8/3.2)%1
  },
}
