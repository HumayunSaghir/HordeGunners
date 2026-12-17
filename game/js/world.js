// The world: dusk sky, the road that scrolls toward the camera, roadside wrecks and props, lights.
// Also the low-poly geometry builder (Geo) and the animated character material used by entities.
'use strict'
const T = THREE

// ---------- geometry builder: merges primitives into one vertex-coloured mesh ----------
const Geo = {
  _c: new T.Color(),
  _m: new T.Matrix4(), _q: new T.Quaternion(), _e: new T.Euler(), _v: new T.Vector3(), _s: new T.Vector3(),
  // A part: geometry g, colour, position, rotation (radians), scale, animation part id.
  // Part ids: 0 static, 1 left leg, 2 right leg, 3 arms.
  P(g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, part = 0, sx = 1, sy = 1, sz = 1) {
    return { g, color, x, y, z, rx, ry, rz, part, sx, sy, sz }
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
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), prt = new Float32Array(n)
    let o = 0
    geos.forEach((g, i) => {
      const p = parts[i], c = this._c.set(p.color), cnt = g.attributes.position.count
      pos.set(g.attributes.position.array, o * 3)
      nor.set(g.attributes.normal.array, o * 3)
      for (let k = 0; k < cnt; k++) { col[(o + k) * 3] = c.r; col[(o + k) * 3 + 1] = c.g; col[(o + k) * 3 + 2] = c.b; prt[o + k] = p.part }
      o += cnt
      g.dispose()
    })
    const out = new T.BufferGeometry()
    out.setAttribute('position', new T.BufferAttribute(pos, 3))
    out.setAttribute('normal', new T.BufferAttribute(nor, 3))
    out.setAttribute('color', new T.BufferAttribute(col, 3))
    out.setAttribute('aPart', new T.BufferAttribute(prt, 1))
    out.computeBoundingSphere()
    return out
  },
  box: (w, h, d) => new T.BoxGeometry(w, h, d),
  cyl: (rt, rb, h, s = 7) => new T.CylinderGeometry(rt, rb, h, s),
  ball: (r, w = 7, h = 5) => new T.SphereGeometry(r, w, h),
  dome: r => new T.SphereGeometry(r, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2),
}

// Lambert material whose legs and arms swing in the vertex shader, so a whole crowd animates with
// one draw call. Instanced: per-instance aAnim = (phase, speed, flash). Single: uniform uAnim.
// Hips are at y=0.9 and shoulders at y=1.5 in model units.
function animMaterial(instanced, extra) {
  const m = new T.MeshLambertMaterial(Object.assign({ vertexColors: true }, extra || {}))
  const uTime = { value: 0 }, uAnim = { value: new T.Vector3(0, 0, 0) }
  m.userData.uTime = uTime; m.userData.uAnim = uAnim
  m.customProgramCacheKey = () => instanced ? 'animI' : 'animS'
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = uTime; sh.uniforms.uAnim = uAnim
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute float aPart; uniform float uTime; varying float vFlash;
      ${instanced ? 'attribute vec3 aAnim;' : 'uniform vec3 uAnim;'}
      vec3 swingX(vec3 p, float py, float pz, float a) {
        float c = cos(a), s = sin(a); float y = p.y - py, z = p.z - pz;
        return vec3(p.x, y * c - z * s + py, y * s + z * c + pz);
      }`).replace('#include <begin_vertex>', `
      vec3 transformed = vec3(position);
      vec3 an = ${instanced ? 'aAnim' : 'uAnim'};
      float sw = sin(uTime * an.y + an.x);
      float amp = min(an.y * 0.11, 0.75);
      if (aPart > 0.5 && aPart < 1.5) transformed = swingX(transformed, 0.9, 0.0, sw * amp);
      else if (aPart > 1.5 && aPart < 2.5) transformed = swingX(transformed, 0.9, 0.0, -sw * amp);
      else if (aPart > 2.5) transformed = swingX(transformed, 1.5, 0.0, sin(uTime * an.y * 0.5 + an.x * 1.7) * 0.18);
      vFlash = an.z;`)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFlash;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(vFlash);')
  }
  return m
}

// ---------- the world ----------
const World = {
  ROAD: 6,          // road half-width
  LANE: 4.7,        // the squad's centre stays within ±LANE minus its own half-width
  SPAN: 170,        // props wrap around over this length
  roadTex: null, props: [], fires: [], scene: null, sun: null, fogColor: 0xc4674f,

  build(scene, q) {
    this.scene = scene
    scene.fog = new T.Fog(this.fogColor, 38, 150)
    scene.background = new T.Color(this.fogColor)
    this.buildSky(scene)
    // Lights: warm key light from behind the camera, purple-orange sky fill.
    const hemi = new T.HemisphereLight(0xffc09a, 0x4a2c4c, 2.0)
    scene.add(hemi)
    const dir = new T.DirectionalLight(0xffd6a8, 2.4)
    dir.position.set(-5, 12, 9)
    scene.add(dir)
    const rim = new T.DirectionalLight(0xff7a4a, 1.3)
    rim.position.set(3, 4, -12)
    scene.add(rim)

    // Ground and road.
    const ground = new T.Mesh(new T.PlaneGeometry(420, 420), new T.MeshLambertMaterial({ color: 0x5c3a33 }))
    ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.02, -80)
    scene.add(ground)
    this.roadTex = this.makeRoadTexture()
    const road = new T.Mesh(new T.PlaneGeometry(this.ROAD * 2, 200), new T.MeshLambertMaterial({ map: this.roadTex }))
    road.rotation.x = -Math.PI / 2; road.position.set(0, 0, -80)
    this.roadTex.repeat.set(1, 200 / 24)
    scene.add(road)
    // Gravel shoulders and kerbs.
    const shoulderTex = this.makeGravelTexture()
    for (const s of [-1, 1]) {
      const sh = new T.Mesh(new T.PlaneGeometry(5, 200), new T.MeshLambertMaterial({ map: shoulderTex, color: 0xb59a88 }))
      sh.rotation.x = -Math.PI / 2; sh.position.set(s * (this.ROAD + 2.5), 0.005, -80)
      scene.add(sh)
      const kerb = new T.Mesh(new T.BoxGeometry(0.35, 0.22, 200), new T.MeshLambertMaterial({ color: 0x9c8f88 }))
      kerb.position.set(s * (this.ROAD + 0.17), 0.11, -80)
      scene.add(kerb)
    }
    this.shoulderTex = shoulderTex
    this.buildProps(scene, q)
    this.buildSkyline(scene)
  },

  buildSky(scene) {
    const mat = new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false,
      uniforms: { sunDir: { value: new T.Vector3(-0.35, 0.09, -1).normalize() } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }',
      fragmentShader: `varying vec3 vDir; uniform vec3 sunDir;
        void main(){
          float h = vDir.y;
          vec3 zen = vec3(0.10,0.06,0.22), mid = vec3(0.42,0.17,0.36), hor = vec3(1.0,0.50,0.32), low = vec3(0.77,0.40,0.31);
          vec3 c = h > 0.0 ? mix(hor, mid, smoothstep(0.0, 0.22, h)) : low;
          c = h > 0.22 ? mix(mid, zen, smoothstep(0.22, 0.75, h)) : c;
          float d = max(dot(normalize(vDir), sunDir), 0.0);
          c += vec3(1.0,0.62,0.3) * pow(d, 12.0) * 0.55 + vec3(1.0,0.85,0.6) * pow(d, 900.0) * 2.5;
          gl_FragColor = vec4(c, 1.0);
        }`,
    })
    const sky = new T.Mesh(new T.SphereGeometry(500, 24, 14), mat)
    sky.frustumCulled = false; sky.renderOrder = -10
    scene.add(sky)
  },

  makeRoadTexture() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 512
    const g = c.getContext('2d')
    g.fillStyle = '#4a4049'; g.fillRect(0, 0, 256, 512)
    // Asphalt grain.
    for (let i = 0; i < 2600; i++) {
      const v = 55 + Math.random() * 40 | 0
      g.fillStyle = `rgba(${v + 10},${v},${v + 8},0.35)`; g.fillRect(Math.random() * 256, Math.random() * 512, 2, 2)
    }
    // Patches and cracks.
    for (let i = 0; i < 5; i++) { g.fillStyle = 'rgba(30,24,32,0.35)'; g.fillRect(Math.random() * 200, Math.random() * 480, 30 + Math.random() * 60, 20 + Math.random() * 50) }
    g.strokeStyle = 'rgba(20,16,22,0.7)'; g.lineWidth = 1.5
    for (let i = 0; i < 7; i++) {
      let x = Math.random() * 256, y = Math.random() * 512
      g.beginPath(); g.moveTo(x, y)
      for (let k = 0; k < 6; k++) { x += (Math.random() - 0.5) * 30; y += Math.random() * 25; g.lineTo(x, y) }
      g.stroke()
    }
    // Edge lines and the dashed centre line (faded paint).
    g.fillStyle = 'rgba(235,225,210,0.75)'; g.fillRect(10, 0, 6, 512); g.fillRect(240, 0, 6, 512)
    g.fillStyle = 'rgba(255,196,60,0.85)'
    for (let y = 0; y < 512; y += 128) g.fillRect(124, y + 20, 8, 70)
    // Lane dividers.
    g.fillStyle = 'rgba(235,225,210,0.35)'
    for (let y = 0; y < 512; y += 128) { g.fillRect(66, y + 84, 4, 40); g.fillRect(186, y + 84, 4, 40) }
    const t = new T.CanvasTexture(c)
    t.wrapS = T.ClampToEdgeWrapping; t.wrapT = T.RepeatWrapping
    t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4
    return t
  },
  makeGravelTexture() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128
    const g = c.getContext('2d')
    g.fillStyle = '#7a5e50'; g.fillRect(0, 0, 128, 128)
    for (let i = 0; i < 900; i++) { const v = 70 + Math.random() * 70 | 0; g.fillStyle = `rgb(${v + 20},${v},${v - 10})`; g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2) }
    const t = new T.CanvasTexture(c)
    t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(2, 40); t.colorSpace = T.SRGBColorSpace
    return t
  },

  // Roadside props are instanced and scroll toward the camera, wrapping around.
  buildProps(scene, q) {
    const P = Geo.P, B = Geo.box, C = Geo.cyl
    const car = Geo.merge([
      P(B(1.9, 0.62, 4.1), 0xe6e6e6, 0, 0.62, 0),
      P(B(1.7, 0.55, 2.0), 0x2a2630, 0, 1.18, -0.2),
      P(B(1.72, 0.06, 2.02), 0xcfcfcf, 0, 1.47, -0.2),
      P(C(0.36, 0.36, 0.3, 8), 0x1b1a1e, -0.92, 0.36, 1.3, 0, 0, Math.PI / 2),
      P(C(0.36, 0.36, 0.3, 8), 0x1b1a1e, 0.92, 0.36, 1.3, 0, 0, Math.PI / 2),
      P(C(0.36, 0.36, 0.3, 8), 0x1b1a1e, -0.92, 0.36, -1.3, 0, 0, Math.PI / 2),
      P(C(0.36, 0.36, 0.3, 8), 0x1b1a1e, 0.92, 0.36, -1.3, 0, 0, Math.PI / 2),
      P(B(1.6, 0.18, 0.1), 0x6b2a1c, 0, 0.6, 2.06),
      P(B(0.7, 0.3, 0.7), 0x7a3d22, 0.4, 0.95, 1.2),
    ])
    const barrier = Geo.merge([
      P(B(0.7, 0.35, 2.6), 0xa49d96, 0, 0.18, 0), P(B(0.35, 0.55, 2.6), 0xb2aca5, 0, 0.62, 0),
      P(B(0.37, 0.14, 0.5), 0xd8423a, 0, 0.7, -0.7), P(B(0.37, 0.14, 0.5), 0xd8423a, 0, 0.7, 0.7),
    ])
    const barrel = Geo.merge([
      P(C(0.36, 0.36, 0.95, 9), 0xb5452a, 0, 0.48, 0), P(C(0.37, 0.37, 0.07, 9), 0x6d2a1a, 0, 0.3, 0), P(C(0.37, 0.37, 0.07, 9), 0x6d2a1a, 0, 0.7, 0),
      P(C(0.3, 0.3, 0.04, 9), 0x221a1a, 0, 0.96, 0),
    ])
    const lamp = Geo.merge([
      P(C(0.07, 0.1, 6, 6), 0x34303a, 0, 3, 0), P(B(0.08, 0.08, 1.6), 0x34303a, 0, 5.9, 0.7, -0.15, 0, 0),
      P(B(0.35, 0.12, 0.5), 0x2a2630, 0, 5.85, 1.45), P(B(0.25, 0.04, 0.35), 0xffe7a0, 0, 5.78, 1.45),
    ])
    const tree = Geo.merge([
      P(C(0.12, 0.22, 3.4, 6), 0x3b2a26, 0, 1.7, 0),
      P(C(0.05, 0.09, 1.7, 5), 0x3b2a26, 0.45, 3.1, 0, 0, 0, -0.75), P(C(0.05, 0.09, 1.5, 5), 0x3b2a26, -0.4, 2.7, 0.1, 0.2, 0, 0.8),
      P(C(0.04, 0.07, 1.2, 5), 0x3b2a26, 0.1, 3.6, -0.35, -0.6, 0, 0.1),
    ])
    const tires = Geo.merge([
      P(new T.TorusGeometry(0.38, 0.16, 5, 9), 0x1c1b20, 0, 0.16, 0, Math.PI / 2), P(new T.TorusGeometry(0.38, 0.16, 5, 9), 0x24222a, 0.05, 0.46, 0.04, Math.PI / 2),
      P(new T.TorusGeometry(0.38, 0.16, 5, 9), 0x1c1b20, -0.04, 0.76, 0, Math.PI / 2),
    ])
    const bags = Geo.merge([
      P(Geo.ball(0.42, 7, 4), 0xa08a60, -0.55, 0.2, 0, 0, 0, 0, 0, 1, 0.5, 0.75), P(Geo.ball(0.42, 7, 4), 0x9a8458, 0.3, 0.2, 0, 0, 0, 0, 0, 1, 0.5, 0.75),
      P(Geo.ball(0.42, 7, 4), 0xa8926a, -0.15, 0.52, 0, 0, 0, 0, 0, 1, 0.5, 0.75),
    ])
    const sign = Geo.merge([
      P(C(0.05, 0.05, 2.4, 5), 0x6a6670, 0, 1.2, 0), P(B(1.1, 0.75, 0.06), 0xe8a020, 0, 2.3, 0, 0, 0, 0.12),
      P(B(0.7, 0.12, 0.07), 0x231d22, 0, 2.3, 0.01, 0, 0, 0.12),
    ])
    const mat = new T.MeshLambertMaterial({ vertexColors: true })
    const many = q === 0 ? 0.6 : 1
    const kinds = [
      { g: car, n: Math.round(10 * many), xr: [8.5, 13], s: [1, 1], colors: [0x8a3b2c, 0x3d5a6e, 0x6e6a5e, 0x9a7a3a, 0x4e3d5e, 0x2e4a3a], yaw: true, tilt: true },
      { g: barrier, n: Math.round(12 * many), xr: [6.8, 7.4], s: [1, 1], yaw: 0.25 },
      { g: barrel, n: Math.round(8 * many), xr: [7, 9], s: [1, 1.1], fire: 0.6 },
      { g: lamp, n: 8, xr: [7.2, 7.2], s: [1, 1], lamp: true },
      { g: tree, n: Math.round(14 * many), xr: [11, 26], s: [0.9, 1.6], yaw: true },
      { g: tires, n: Math.round(6 * many), xr: [7.2, 10], s: [1, 1], yaw: true },
      { g: bags, n: Math.round(8 * many), xr: [6.9, 8], s: [1, 1.2], yaw: 0.3 },
      { g: sign, n: 4, xr: [7.6, 8.5], s: [1, 1], yaw: 0.4 },
    ]
    const col = new T.Color()
    for (const k of kinds) {
      const im = new T.InstancedMesh(k.g, mat, k.n)
      im.instanceMatrix.setUsage(T.DynamicDrawUsage); im.frustumCulled = false
      scene.add(im)
      for (let i = 0; i < k.n; i++) {
        const side = i % 2 ? 1 : -1
        const p = {
          im, i, x: side * U.rand(k.xr[0], k.xr[1]), z: -this.SPAN + 20 + (i + Math.random() * 0.8) * this.SPAN / k.n,
          ry: k.lamp ? (side > 0 ? -Math.PI / 2 : Math.PI / 2) : k.yaw === true ? U.rand(0, Math.PI * 2) : (k.yaw ? U.rand(-k.yaw, k.yaw) : 0),
          rz: k.tilt && Math.random() < 0.25 ? Math.PI / 2 * (Math.random() < 0.5 ? 1 : -1) : 0,
          s: U.rand(k.s[0], k.s[1]), fire: k.fire && Math.random() < k.fire,
        }
        if (p.rz) p.ry = U.rand(-0.3, 0.3)
        if (k.colors) im.setColorAt(i, col.set(U.pick(k.colors)))
        this.props.push(p)
        if (p.fire) this.fires.push(p)
      }
      if (k.colors) im.instanceColor.needsUpdate = true
    }
    this._dummy = new T.Object3D()
    this.updateProps(0)
  },

  // Distant ruined skyline against the sunset (unfogged silhouettes).
  buildSkyline(scene) {
    const parts = []
    for (let i = 0; i < 46; i++) {
      const x = -190 + i * 8.5 + U.rand(-3, 3), w = U.rand(5, 11), h = U.rand(8, 34) * (Math.abs(x) < 25 ? 0.6 : 1)
      parts.push(Geo.P(Geo.box(w, h, 6), 0x3a2034, x, h / 2 - 1, -210 - U.rand(0, 30)))
      if (Math.random() < 0.3) parts.push(Geo.P(Geo.box(w * 0.4, h * 0.3, 5), 0x3a2034, x + U.rand(-2, 2), h + h * 0.1, -212, 0, 0, U.rand(-0.3, 0.3)))
    }
    const g = Geo.merge(parts)
    const m = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, fog: false }))
    scene.add(m)
    // A layer of nearer, hazier ruins.
    const parts2 = []
    for (let i = 0; i < 30; i++) {
      const x = -130 + i * 9 + U.rand(-3, 3); if (Math.abs(x) < 16) continue
      const w = U.rand(6, 12), h = U.rand(6, 20)
      parts2.push(Geo.P(Geo.box(w, h, 6), 0x5e2c3c, x, h / 2 - 1, -150 - U.rand(0, 15)))
    }
    scene.add(new T.Mesh(Geo.merge(parts2), new T.MeshBasicMaterial({ vertexColors: true, fog: false })))
  },

  updateProps(dz) {
    const d = this._dummy
    for (const p of this.props) {
      p.z += dz
      if (p.z > 22) p.z -= this.SPAN
      d.position.set(p.x, 0, p.z); d.rotation.set(0, p.ry, p.rz); d.scale.setScalar(p.s)
      if (p.rz) d.position.y = 0.95
      d.updateMatrix()
      p.im.setMatrixAt(p.i, d.matrix)
    }
    for (const p of this.props) p.im.instanceMatrix.needsUpdate = true
  },

  update(dt, speed) {
    const dz = speed * dt
    this.roadTex.offset.y += dz / 24
    this.shoulderTex.offset.y += dz / 5
    if (dz) this.updateProps(dz)
    // Burning barrels.
    for (const p of this.fires) if (p.z > -90 && Math.random() < dt * 22) FX.fire(p.x + U.rand(-0.15, 0.15), 0.95 * p.s, p.z + U.rand(-0.15, 0.15), 1)
  },
}
