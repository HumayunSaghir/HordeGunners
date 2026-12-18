// The world: a ruined city street at dusk that the squad holds. Everything here is static
// (the horde comes to the squad): asphalt and sidewalks, buildings with lit windows, wrecks,
// street lamps with light pools, sandbag positions, burning barrels and blood decals.
// Also Geo, the small builder that merges primitives into one vertex-coloured mesh.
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
  LANE: 4.7,        // the squad's centre stays within ±LANE minus its own half-width
  NEAR: 16, FAR: -130,
  fires: [], scene: null, fogColor: 0x537487, lights: [], decals: null, decalN: 0, pools: [],

  build(scene, q, renderer) {
    this.scene = scene; this.q = q
    scene.fog = new T.Fog(this.fogColor, 16, 76)
    scene.background = new T.Color(this.fogColor)
    this.buildSky(scene)
    // Lights: cold key, sky fill and a blue rim, with warm firelight along the curbs.
    const hemi = new T.HemisphereLight(0x92bfdc, 0x353e4a, q === 0 ? 1.9 : 1.35)
    scene.add(hemi)
    const key = this.key = new T.DirectionalLight(0xc0dbef, q === 0 ? 2.4 : 2.7)
    key.position.set(-14, 26, 18); key.target.position.set(0, 0, -22)
    scene.add(key); scene.add(key.target)
    Object.assign(key.shadow.camera, { left: -26, right: 26, top: 40, bottom: -36, near: 5, far: 90 })
    key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03
    key.shadow.camera.updateProjectionMatrix()
    this.setQuality(q)
    const rim = new T.DirectionalLight(0xb2edff, 3.4)
    rim.position.set(4, 6, -30)
    scene.add(rim)
    this.buildGround(scene)
    this.buildBuildings(scene)
    this.buildProps(scene)
    this.buildLamps(scene)
    this.buildSkyline(scene)
    this.storm(scene)
    this.buildDecals(scene)
  },

  storm(scene) {
    const pts = []
    for (let i = 0; i < 1800; i++) {
      const x = U.rand(-12,12), y = U.rand(0,14), z = U.rand(-43,10)
      pts.push(x,y,z, x,y,z)
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pts,3))
    const end = pts.filter((_,i) => i%3 === 0).map((_,i) => i%2)
    g.setAttribute('tail', new T.Float32BufferAttribute(end,1))
    this.rain = new T.LineSegments(g, new T.ShaderMaterial({
      uniforms: { time: { value: 0 } }, transparent: true, depthWrite: false,
      vertexShader: `uniform float time; attribute float tail; varying float fade;
        void main(){
          vec3 p=position;
          float y=mod(p.y-time*15.,14.);
          p.y=y+tail*.31;
          p.x+=p.y*.18;
          vec4 mv=modelViewMatrix*vec4(p,1.);
          fade=.22*smoothstep(1.,5.,-mv.z)*(1.-smoothstep(10.,40.,-mv.z))*(1.-tail*.85);
          gl_Position=projectionMatrix*mv;
        }`,
      fragmentShader: 'varying float fade; void main(){gl_FragColor=vec4(.68,.86,1.,fade);}'
    }))
    scene.add(this.rain)
    this.gunLight = new T.PointLight(0xffad50,0,5,1.6)
    scene.add(this.gunLight)
    this.flare = new T.PointLight(0xff3516, 32, 13, 1.5)
    this.flare.position.set(5.6,1.5,-6)
    scene.add(this.flare)
    this.fires.push({x:5.6,y:.1,z:-6,s:.8,smoke:true})
  },

  buildSky(scene) {
    const mat = new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false,
      uniforms: { sunDir: { value: new T.Vector3(0.18, 0.06, -1).normalize() } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }',
      fragmentShader: `varying vec3 vDir; uniform vec3 sunDir;
        void main(){
          float h = vDir.y;
          vec3 zen = vec3(.015,.032,.056), mid = vec3(.07,.15,.21), hor = vec3(.36,.51,.58), low = hor;
          vec3 c = h > 0.0 ? mix(hor, mid, smoothstep(0.0, 0.2, h)) : low;
          c = h > 0.2 ? mix(mid, zen, smoothstep(0.2, 0.7, h)) : c;
          float d = max(dot(normalize(vDir), sunDir), 0.0);
          c += vec3(.25,.31,.35) * pow(d, 95.0);
          gl_FragColor = vec4(c, 1.0);
        }`,
    })
    const sky = new T.Mesh(new T.SphereGeometry(500, 24, 14), mat)
    sky.frustumCulled = false; sky.renderOrder = -10
    scene.add(sky)
  },

  // ---------- ground: asphalt, sidewalks, kerbs ----------
  buildGround(scene) {
    const len = this.NEAR - this.FAR, mid = (this.NEAR + this.FAR) / 2
    const road = new T.Mesh(new T.PlaneGeometry(this.ROAD * 2, len), new T.MeshStandardMaterial({ map: this.roadTexture(), roughness: 0.76, metalness: 0.15 }))
    road.material.map.repeat.set(1, len / 30)
    road.rotation.x = -Math.PI / 2; road.position.set(0, 0, mid); road.receiveShadow = true
    scene.add(road)
    // Broken light trails on wet pavement. Sample the same grain as the road.
    road.material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        vec2 uv = vMapUv;
        float grain = texture2D(map, uv * vec2(1., 1.7)).g;
        float x = uv.x + clamp(grain - .04, -.05, .08) * .85;
        float edge = pow(abs(uv.x - .5) * 2., 2.);
        float wet = clamp(.2 + grain * 8., .2, 1.);
        float band = exp(-abs(x - .16) * 22.) + exp(-abs(x - .86) * 22.);
        totalEmissiveRadiance += wet * (vec3(.09,.18,.24) * (band + edge * .2)
          + vec3(.44,.077,.018) * edge * pow(.5+.5*sin(uv.y*12.+x*8.),5.));
      `)
    }
    const swTex = this.sidewalkTexture()
    for (const s of [-1, 1]) {
      const sw = new T.Mesh(new T.BoxGeometry(4.2, 0.18, len), new T.MeshStandardMaterial({ map: swTex, roughness: 0.95 }))
      sw.material.map.repeat.set(1, len / 4.2)
      sw.position.set(s * (this.ROAD + 2.1), 0.09, mid); sw.receiveShadow = true
      scene.add(sw)
      const kerb = new T.Mesh(new T.BoxGeometry(0.22, 0.2, len), new T.MeshStandardMaterial({ color: 0x8a8088, roughness: 0.9 }))
      kerb.position.set(s * (this.ROAD + 0.1), 0.1, mid); kerb.receiveShadow = true
      scene.add(kerb)
    }
    const ground = new T.Mesh(new T.PlaneGeometry(400, 400), new T.MeshLambertMaterial({ color: 0x2a1e26 }))
    ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.05, -80)
    scene.add(ground)
    // Crosswalk just ahead of the squad's line.
    const cw = document.createElement('canvas'); cw.width = 256; cw.height = 64
    const g = cw.getContext('2d'); g.clearRect(0, 0, 256, 64)
    for (let i = 0; i < 9; i++) { g.fillStyle = 'rgba(225,220,210,0.55)'; g.fillRect(6 + i * 28, 4, 16, 56) }
    for (let i = 0; i < 300; i++) { g.clearRect(Math.random() * 256, Math.random() * 64, 3, 2) }
    const ct = new T.CanvasTexture(cw); ct.colorSpace = T.SRGBColorSpace
    const cross = new T.Mesh(new T.PlaneGeometry(11.2, 3), new T.MeshStandardMaterial({ map: ct, transparent: true, roughness: 0.8, depthWrite: false }))
    cross.rotation.x = -Math.PI / 2; cross.position.set(0, 0.012, -4.5); cross.receiveShadow = true; cross.renderOrder = 1
    scene.add(cross)
  },
  roadTexture() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 1280
    const g = c.getContext('2d'), W = 512, H = 1280
    g.fillStyle = '#3a3540'; g.fillRect(0, 0, W, H)
    // Asphalt grain and tone variation.
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(${U.randi(20, 70)},${U.randi(18, 60)},${U.randi(24, 70)},0.12)`; const r = U.rand(30, 110); g.beginPath(); g.ellipse(Math.random() * W, Math.random() * H, r, r * U.rand(0.5, 1.5), 0, 0, 7); g.fill() }
    for (let i = 0; i < 16000; i++) { const v = U.randi(40, 110); g.fillStyle = `rgba(${v + 8},${v},${v + 10},0.28)`; g.fillRect(Math.random() * W, Math.random() * H, U.rand(1, 2.4), U.rand(1, 2.4)) }
    // Patches and oil stains.
    for (let i = 0; i < 7; i++) { g.fillStyle = 'rgba(28,24,30,0.45)'; g.fillRect(Math.random() * 420, Math.random() * 1200, U.rand(40, 120), U.rand(30, 90)) }
    for (let i = 0; i < 9; i++) { const x = Math.random() * W, y = Math.random() * H, r = U.rand(10, 34); const gr = g.createRadialGradient(x, y, 1, x, y, r); gr.addColorStop(0, 'rgba(10,8,12,0.55)'); gr.addColorStop(1, 'rgba(10,8,12,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2) }
    // Cracks.
    g.strokeStyle = 'rgba(14,12,16,0.75)'
    for (let i = 0; i < 16; i++) {
      let x = Math.random() * W, y = Math.random() * H
      g.lineWidth = U.rand(1, 2.5); g.beginPath(); g.moveTo(x, y)
      for (let k = 0; k < 9; k++) { x += U.rand(-22, 22); y += U.rand(4, 26); g.lineTo(x, y) }
      g.stroke()
    }
    // Manhole.
    for (const [x, y] of [[150, 400], [380, 1000]]) {
      g.fillStyle = '#26232a'; g.beginPath(); g.arc(x, y, 26, 0, 7); g.fill()
      g.strokeStyle = '#4a4550'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 24, 0, 7); g.stroke()
      g.lineWidth = 2; for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(x - 20, y + k * 7); g.lineTo(x + 20, y + k * 7); g.stroke() }
    }
    // Faded markings: double yellow centre line, dashed white lane lines, edge lines.
    const paint = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); for (let k = 0; k < w * h / 40; k++) g.clearRect && (g.fillStyle = 'rgba(58,53,64,0.6)', g.fillRect(x + Math.random() * w, y + Math.random() * h, 2, 2)) }
    paint('rgba(230,180,50,0.8)', 248, 0, 6, H); paint('rgba(230,180,50,0.8)', 260, 0, 6, H)
    for (let y = 0; y < H; y += 160) { paint('rgba(230,225,215,0.6)', 124, y + 30, 6, 80); paint('rgba(230,225,215,0.6)', 382, y + 30, 6, 80) }
    paint('rgba(230,225,215,0.7)', 10, 0, 6, H); paint('rgba(230,225,215,0.7)', 496, 0, 6, H)
    const t = new T.CanvasTexture(c)
    t.wrapS = T.ClampToEdgeWrapping; t.wrapT = T.RepeatWrapping
    t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8
    return t
  },
  sidewalkTexture() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256
    const g = c.getContext('2d')
    g.fillStyle = '#76707a'; g.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 4000; i++) { const v = U.randi(80, 140); g.fillStyle = `rgba(${v},${v - 6},${v + 4},0.25)`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2) }
    g.strokeStyle = 'rgba(40,36,44,0.8)'; g.lineWidth = 3
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(0, i * 64); g.lineTo(256, i * 64); g.stroke(); g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, 256); g.stroke() }
    for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(30,26,34,${U.rand(0.1, 0.3)})`; g.fillRect(U.randi(0, 3) * 64 + 2, U.randi(0, 3) * 64 + 2, 60, 60) }
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4
    return t
  },

  // ---------- buildings: one merged mesh with a facade atlas (windows, some lit) ----------
  facadeTextures() {
    const N = 8, S = 128, c = document.createElement('canvas'), e = document.createElement('canvas')
    c.width = c.height = e.width = e.height = N * S
    const g = c.getContext('2d'), ge = e.getContext('2d')
    g.fillStyle = '#b8aaa2'; g.fillRect(0, 0, N * S, N * S)
    ge.fillStyle = '#000'; ge.fillRect(0, 0, N * S, N * S)
    // Wall grain and stains.
    for (let i = 0; i < 9000; i++) { const v = U.randi(150, 205); g.fillStyle = `rgba(${v},${v - 12},${v - 18},0.25)`; g.fillRect(Math.random() * N * S, Math.random() * N * S, 3, 3) }
    for (let i = 0; i < 40; i++) { const x = Math.random() * N * S, y = Math.random() * N * S; const gr = g.createLinearGradient(x, y, x, y + 160); gr.addColorStop(0, 'rgba(40,30,30,0.25)'); gr.addColorStop(1, 'rgba(40,30,30,0)'); g.fillStyle = gr; g.fillRect(x, y, U.rand(10, 40), 160) }
    for (let row = 0; row < N; row++) for (let col = 0; col < N; col++) {
      const x = col * S, y = row * S
      // Floor band.
      g.fillStyle = 'rgba(70,58,58,0.35)'; g.fillRect(x, y + S - 10, S, 6)
      const wx = x + 30, wy = y + 26, ww = S - 60, wh = S - 52
      g.fillStyle = '#3d3434'; g.fillRect(wx - 5, wy - 5, ww + 10, wh + 12)
      const lit = Math.random() < 0.17, broken = !lit && Math.random() < 0.18
      const gr = g.createLinearGradient(wx, wy, wx + ww, wy + wh)
      if (lit) { gr.addColorStop(0, '#ffd890'); gr.addColorStop(1, '#e09040') }
      else { gr.addColorStop(0, broken ? '#141012' : '#3a4a5e'); gr.addColorStop(1, broken ? '#0a0808' : '#1c2230') }
      g.fillStyle = gr; g.fillRect(wx, wy, ww, wh)
      g.fillStyle = '#2a2222'; g.fillRect(wx + ww / 2 - 2, wy, 4, wh); g.fillRect(wx, wy + wh * 0.45, ww, 4)
      if (lit) {
        const eg = ge.createLinearGradient(wx, wy, wx, wy + wh); eg.addColorStop(0, '#ffcf7a'); eg.addColorStop(1, '#c86a20')
        ge.fillStyle = eg; ge.fillRect(wx, wy, ww, wh)
        ge.fillStyle = '#000'; ge.fillRect(wx + ww / 2 - 2, wy, 4, wh); ge.fillRect(wx, wy + wh * 0.45, ww, 4)
        if (Math.random() < 0.5) { ge.fillStyle = 'rgba(0,0,0,0.6)'; ge.fillRect(wx + U.rand(4, ww / 2), wy + 8, U.rand(10, 22), wh - 8) } // silhouette/curtain
      }
      if (broken) { g.strokeStyle = 'rgba(180,190,200,0.5)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(wx + 4, wy + 4); g.lineTo(wx + ww * 0.6, wy + wh * 0.5); g.lineTo(wx + ww * 0.3, wy + wh - 4); g.stroke() }
      g.fillStyle = '#8a7c76'; g.fillRect(wx - 8, wy + wh + 6, ww + 16, 6) // sill
    }
    const mk = cv => { const t = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t }
    return [mk(c), mk(e)]
  },
  buildBuildings(scene) {
    const [map, emap] = this.facadeTextures()
    const TW = 3.2 * 8, TH = 3.4 * 8 // world size of the whole atlas
    const walls = [], roofs = []
    const tints = [0xd8c8bc, 0xc0a090, 0xa89aa8, 0xd0b8a0, 0x9aa0a8, 0xb89080, 0xc8c0b0]
    for (const side of [-1, 1]) {
      let z = this.NEAR + 4
      while (z > this.FAR) {
        const w = wr(7, 15), gap = WR() < 0.25 ? wr(1.6, 3.2) : 0.1
        const d = wr(9, 14), near = side * wr(10.1, 10.6)
        const h = z < -70 ? wr(10, 30) : wr(8, 22)
        const cx = near + side * d / 2, cz = z - w / 2
        walls.push({ x: cx, z: cz, w: d, d: w, h, tint: wpick(tints), seed: WR() })
        // Roof: slab, parapet and clutter.
        roofs.push(Geo.P(Geo.box(d + 0.3, 0.4, w + 0.3), 0x4a3e44, cx, h + 0.2, cz))
        roofs.push(Geo.P(Geo.box(0.3, 0.7, w + 0.3), 0x5a4c52, near + side * 0.15, h + 0.55, cz))
        if (WR() < 0.6) roofs.push(Geo.P(Geo.box(wr(1.4, 2.4), wr(0.8, 1.4), wr(1.4, 2.4)), 0x6a6068, cx + wr(-2, 2), h + 0.9, cz + wr(-2, 2)))
        if (WR() < 0.3) roofs.push(Geo.P(Geo.cyl(1.2, 1.2, 2.4, 10), 0x5a3a30, cx + wr(-1, 2), h + 1.6, cz + wr(-2, 2)))
        // Ground floor: awning or roll-down shutter toward the street.
        if (h > 0 && WR() < 0.55) {
          const ac = wpick([0x7a2a2a, 0x2a5a6a, 0x6a5a2a, 0x3a3a5a, 0x5a2a4a])
          roofs.push(Geo.P(Geo.box(1.4, 0.12, w * 0.7), ac, near - side * 0.7, 3.3, cz, 0, 0, side * 0.22))
          roofs.push(Geo.P(Geo.box(0.12, 2.6, w * 0.6), 0x6a6670, near - side * 0.06, 1.3, cz))
          for (let k = 0; k < 6; k++) roofs.push(Geo.P(Geo.box(0.14, 0.05, w * 0.6), 0x4a464e, near - side * 0.1, 0.25 + k * 0.42, cz))
        }
        z -= w + gap
      }
    }
    // Facade boxes with UVs in world units so windows keep their size.
    const pos = [], nor = [], uv = [], col = [], idx = []
    const c = new T.Color()
    for (const b of walls) {
      c.set(b.tint)
      const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2, h = b.h
      const uo = b.seed * 7.31, vo = Math.floor(b.seed * 8) / 8
      const face = (ax, ay, az, bx, by, bz, cx2, cy, cz2, dx, dy, dz, nx, ny, nz, wlen) => {
        const i0 = pos.length / 3
        pos.push(ax, ay, az, bx, by, bz, cx2, cy, cz2, dx, dy, dz)
        for (let k = 0; k < 4; k++) { nor.push(nx, ny, nz); col.push(c.r, c.g, c.b) }
        uv.push(uo, vo, uo + wlen / TW, vo, uo + wlen / TW, vo + h / TH, uo, vo + h / TH)
        idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3)
      }
      face(x0, 0, z1, x1, 0, z1, x1, h, z1, x0, h, z1, 0, 0, 1, b.w)       // +z
      face(x1, 0, z0, x0, 0, z0, x0, h, z0, x1, h, z0, 0, 0, -1, b.w)      // -z
      face(x1, 0, z1, x1, 0, z0, x1, h, z0, x1, h, z1, 1, 0, 0, b.d)       // +x
      face(x0, 0, z0, x0, 0, z1, x0, h, z1, x0, h, z0, -1, 0, 0, b.d)      // -x
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3))
    g.setIndex(idx)
    const mat = new T.MeshStandardMaterial({ map, emissiveMap: emap, emissive: 0xffffff, emissiveIntensity: 1.25, vertexColors: true, roughness: 0.9 })
    const m = new T.Mesh(g, mat); m.receiveShadow = true; m.castShadow = this.q >= 2
    scene.add(m)
    const rm = new T.Mesh(Geo.merge(roofs), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }))
    rm.receiveShadow = true
    scene.add(rm)
  },

  // ---------- props: wrecks, barriers, sandbags, debris (one merged mesh) ----------
  car(color, burnt) {
    const P = Geo.P, B = Geo.box, C = Geo.cyl, body = burnt ? 0x2a2224 : color, glass = burnt ? 0x141012 : 0x2a3444
    return [
      P(B(1.9, 0.6, 4.3), body, 0, 0.62, 0), P(B(1.86, 0.3, 1.2), body, 0, 0.98, 1.35), P(B(1.86, 0.25, 1.0), body, 0, 0.95, -1.6),
      P(B(1.72, 0.6, 2.0), body, 0, 1.22, -0.15), P(B(1.6, 0.5, 0.06), glass, 0, 1.2, 0.86, -0.5), P(B(1.6, 0.45, 0.06), glass, 0, 1.2, -1.16, 0.45),
      P(B(0.06, 0.42, 1.7), glass, 0.87, 1.24, -0.15), P(B(0.06, 0.42, 1.7), glass, -0.87, 1.24, -0.15),
      ...[[-0.9, 1.35], [0.9, 1.35], [-0.9, -1.35], [0.9, -1.35]].map(([x, z]) => P(C(0.38, 0.38, 0.28, 10), burnt ? 0x141214 : 0x1a1a1e, x, 0.38, z, 0, 0, Math.PI / 2)),
      P(B(1.6, 0.16, 0.08), 0x8a8a90, 0, 0.5, 2.16), P(B(1.6, 0.16, 0.08), 0x8a8a90, 0, 0.5, -2.16),
      P(B(0.34, 0.14, 0.05), burnt ? 0x2a2020 : 0xffe8b0, -0.6, 0.72, 2.16), P(B(0.34, 0.14, 0.05), burnt ? 0x2a2020 : 0xffe8b0, 0.6, 0.72, 2.16),
      P(B(0.34, 0.12, 0.05), 0x9a1a14, -0.65, 0.75, -2.16), P(B(0.34, 0.12, 0.05), 0x9a1a14, 0.65, 0.75, -2.16),
    ]
  },
  bus() {
    const P = Geo.P, B = Geo.box, C = Geo.cyl, y = 0xc89a2a
    const parts = [P(B(2.6, 2.6, 11), y, 0, 1.75, 0), P(B(2.62, 0.2, 11.02), 0x2a2224, 0, 1.0, 0)]
    for (let i = 0; i < 7; i++) { parts.push(P(B(0.06, 0.9, 1.1), 0x1a2028, 1.31, 2.3, -4.2 + i * 1.4)); parts.push(P(B(0.06, 0.9, 1.1), 0x1a2028, -1.31, 2.3, -4.2 + i * 1.4)) }
    parts.push(P(B(2.3, 1.0, 0.06), 0x1a2028, 0, 2.3, 5.51))
    for (const [x, z] of [[-1.2, 3.6], [1.2, 3.6], [-1.2, -3.6], [1.2, -3.6]]) parts.push(P(C(0.55, 0.55, 0.35, 10), 0x141416, x, 0.55, z, 0, 0, Math.PI / 2))
    return parts
  },
  buildProps(scene) {
    const P = Geo.P, B = Geo.box, C = Geo.cyl
    const parts = []
    const add = (list, x, z, ry, s, rx, rz, y) => parts.push(...Geo.place(list, x, y || 0, z, ry || 0, s || 1, rx || 0, rz || 0))
    const carCols = [0x7a2a22, 0x2a4a5e, 0x5e5a50, 0x8a6a2a, 0x3e2e4e, 0x2e4a3a, 0x9a9a9a, 0x1e2a44]
    // Wrecks on both sidewalks and in the far lanes (the near road stays clear for the fight).
    const wrecks = [[-8.2, -14, 0.25], [8.4, -24, -0.4], [-7.6, -36, 2.9], [8, -48, 0.15], [-8.4, -60, -0.3], [7.8, -76, 3.1], [-3.2, -92, 0.9], [3.4, -100, -0.7]]
    for (const [x, z, r] of wrecks) {
      const burnt = WR() < 0.35
      if (WR() < 0.2) add(this.car(wpick(carCols), burnt), x, z, r, 1, 0, Math.PI / 2 * (x > 0 ? -1 : 1), 0.95)
      else add(this.car(wpick(carCols), burnt), x, z, r)
      if (burnt) this.fires.push({ x: x + wr(-0.4, 0.4), y: 1.2, z: z + wr(-0.6, 0.6), s: 1.3, smoke: true })
    }
    add(this.bus(), -1.6, -84, 1.15)
    // Concrete barriers and cones along the kerbs.
    const barrier = [P(B(0.7, 0.32, 2.4), 0xa8a098, 0, 0.16, 0), P(B(0.34, 0.6, 2.4), 0xb4aea6, 0, 0.6, 0), P(B(0.36, 0.14, 0.5), 0xc83a32, 0, 0.72, -0.7), P(B(0.36, 0.14, 0.5), 0xc83a32, 0, 0.72, 0.7)]
    const cone = [P(C(0.04, 0.22, 0.7, 8), 0xff6a1a, 0, 0.35, 0), P(C(0.17, 0.2, 0.12, 8), 0xf0f0f0, 0, 0.32, 0), P(B(0.5, 0.05, 0.5), 0x2a2224, 0, 0.025, 0)]
    for (let i = 0; i < 14; i++) { const s = i % 2 ? 1 : -1; add(barrier, s * wr(6.6, 7.0), -8 - i * 7.5 + wr(-2, 2), wr(-0.3, 0.3)) }
    for (let i = 0; i < 12; i++) { const s = WR() < 0.5 ? 1 : -1; add(cone, s * wr(5.4, 6.0), wr(-110, -6), 0, 1, WR() < 0.3 ? Math.PI / 2 : 0, 0, WR() < 0.3 ? 0.2 : 0) }
    // Sandbag positions flanking the squad.
    const bag = (x, y, z, r) => P(Geo.ball(0.42, 8, 5), wpick([0x9a8460, 0x8a7656, 0xa08a66]), x, y, z, 0, r, 0, 0, 1, 0.42, 0.62)
    for (const s of [-1, 1]) {
      const sb = []
      for (let row = 0; row < 3; row++) for (let k = 0; k < 7 - row; k++) sb.push(bag(k * 0.72 + row * 0.36 - 2.2, 0.18 + row * 0.32, 0, wr(-0.2, 0.2)))
      add(sb, s * 8.4, -1.5, Math.PI / 2 + s * 0.2)
      // Ammo crates and a stack of tyres behind the line.
      add([P(B(0.9, 0.5, 0.6), 0x4a5234, 0, 0.25, 0), P(B(0.92, 0.08, 0.62), 0x2a2e20, 0, 0.42, 0), P(B(0.9, 0.5, 0.6), 0x4a5234, 0.1, 0.75, 0.05, 0, 0.3)], s * 7.6, 2.4, wr(0, 1))
      add([P(new T.TorusGeometry(0.38, 0.16, 6, 12), 0x18171b, 0, 0.16, 0, Math.PI / 2), P(new T.TorusGeometry(0.38, 0.16, 6, 12), 0x1e1c22, 0.04, 0.46, 0.03, Math.PI / 2), P(new T.TorusGeometry(0.38, 0.16, 6, 12), 0x18171b, 0, 0.76, 0, Math.PI / 2)], s * 9.2, 4.5, 0)
    }
    // Rubble, trash bags, dumpsters along the street.
    const dump = [P(B(1.8, 1.2, 1.1), 0x2a4a3a, 0, 0.7, 0), P(B(1.86, 0.1, 1.16), 0x1e3428, 0, 1.32, 0, 0.1)]
    const trash = () => [P(Geo.ball(0.35, 7, 5), 0x1a1a1e, 0, 0.28, 0, 0, 0, 0, 0, 1, 0.8, 1), P(Geo.ball(0.3, 7, 5), 0x24242a, 0.4, 0.24, 0.2, 0, 0, 0, 0, 1, 0.8, 1), P(Geo.ball(0.28, 7, 5), 0x2a2a30, 0.15, 0.55, 0.1)]
    for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1; add(dump, s * 9.2, -18 - i * 16, Math.PI / 2 + wr(-0.2, 0.2)) }
    for (let i = 0; i < 14; i++) { const s = WR() < 0.5 ? 1 : -1; add(trash(), s * wr(7.2, 9.4), wr(-110, 8), wr(0, 6)) }
    for (let i = 0; i < 40; i++) { const s = WR() < 0.5 ? 1 : -1, r = wr(0.12, 0.45); parts.push(P(Geo.box(r, r * 0.6, r), wpick([0x6a6068, 0x5a5058, 0x7a7068, 0x4a4248]), s * wr(5.6, 9.6), r * 0.25, wr(-120, 10), wr(0, 1), wr(0, 3), wr(0, 1))) }
    // Burning barrels.
    const barrel = [P(C(0.36, 0.36, 0.95, 10), 0x8a3a22, 0, 0.48, 0), P(C(0.37, 0.37, 0.07, 10), 0x5a2414, 0, 0.3, 0), P(C(0.37, 0.37, 0.07, 10), 0x5a2414, 0, 0.7, 0), P(C(0.3, 0.3, 0.04, 10), 0x1a1210, 0, 0.96, 0)]
    for (const [x, z] of [[-7.2, -6], [7.4, -19], [-7.0, -31], [7.6, -44], [-7.4, -56], [6.9, 6]]) { add(barrel, x, z, 0); this.fires.push({ x, y: 1.0, z, s: 1, barrel: true }) }
    const m = new T.Mesh(Geo.merge(parts), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05 }))
    m.castShadow = this.q >= 1; m.receiveShadow = true
    scene.add(m)
    // Fire light: a couple of flickering point lights on Medium/High.
    if (this.q >= 1) {
      for (const f of this.fires.filter(f => f.barrel).slice(0, this.q >= 2 ? 3 : 2)) {
        const l = new T.PointLight(0xff7a2a, 9, 9, 1.6); l.position.set(f.x, 1.6, f.z); scene.add(l); this.lights.push({ l, base: 9, t: Math.random() * 9 })
      }
    }
  },

  // ---------- street lamps: emissive heads, glow sprites and light pools on the road ----------
  buildLamps(scene) {
    const P = Geo.P, B = Geo.box, C = Geo.cyl
    const parts = [], heads = []
    const poolTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 128
      const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 2, 64, 64, 63)
      gr.addColorStop(0, 'rgba(134,204,245,0.4)'); gr.addColorStop(0.5, 'rgba(100,172,220,0.14)'); gr.addColorStop(1, 'rgba(255,140,70,0)')
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128)
      return new T.CanvasTexture(c)
    })()
    const poolMat = new T.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: true })
    const poolGeo = new T.PlaneGeometry(1, 1); poolGeo.rotateX(-Math.PI / 2)
    const glowPos = []
    for (let i = 0; i < 9; i++) {
      const s = i % 2 ? 1 : -1, z = 4 - i * 14
      parts.push(...Geo.place([P(C(0.08, 0.12, 6.4, 8), 0x2c2830, 0, 3.2, 0), P(C(0.16, 0.2, 0.4, 8), 0x2c2830, 0, 0.2, 0), P(B(0.09, 0.09, 2.2), 0x2c2830, 0, 6.3, 1.05, -0.1)], s * 6.7, 0, z, s > 0 ? -Math.PI / 2 : Math.PI / 2))
      heads.push(P(B(0.5, 0.14, 0.75), 0x24202a, s * (6.7 - 2.0), 6.4, z))
      parts.push(P(B(0.42, 0.04, 0.6), 0xfff0c0, s * (6.7 - 2.0), 6.32, z))
      const broken = i === 3 || i === 6
      if (!broken) {
        const pool = new T.Mesh(poolGeo, poolMat); pool.position.set(s * 4.4, 0.02, z); pool.scale.set(9, 1, 9); pool.renderOrder = 1
        scene.add(pool)
        glowPos.push(s * (6.7 - 2.0), 6.2, z)
      }
    }
    const m = new T.Mesh(Geo.merge([...parts, ...heads]), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: 0x000000 }))
    m.castShadow = this.q >= 1
    scene.add(m)
    // Glow sprites at the lamp heads.
    const gg = new T.BufferGeometry(); gg.setAttribute('position', new T.Float32BufferAttribute(glowPos, 3))
    const gm = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { uScale: { value: 600 } },
      vertexShader: 'uniform float uScale; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = 2.45 * uScale / -mv.z; }',
      fragmentShader: 'void main(){ vec2 c = gl_PointCoord - 0.5; float d = dot(c,c)*4.0; float a = max(1.0-d,0.0); gl_FragColor = vec4(vec3(0.59,0.85,1.0) * a * a * 0.9, 1.0); }',
    })
    this.lampGlow = gm
    const pts = new T.Points(gg, gm); pts.frustumCulled = false; pts.renderOrder = 7
    scene.add(pts)
  },

  // Distant ruined skyline in the mist (unfogged silhouettes).
  buildSkyline(scene) {
    const parts = []
    for (let i = 0; i < 50; i++) {
      const x = -200 + i * 8.2 + U.rand(-3, 3), w = U.rand(5, 12), h = U.rand(10, 44) * (Math.abs(x) < 20 ? 0.55 : 1)
      parts.push(Geo.P(Geo.box(w, h, 6), 0x425e70, x, h / 2 - 1, -220 - U.rand(0, 30)))
      if (Math.random() < 0.3) parts.push(Geo.P(Geo.box(w * 0.4, h * 0.3, 5), 0x425e70, x + U.rand(-2, 2), h + h * 0.1, -222, 0, 0, U.rand(-0.3, 0.3)))
    }
    scene.add(new T.Mesh(Geo.merge(parts), new T.MeshBasicMaterial({ vertexColors: true, fog: false })))
    const parts2 = []
    for (let i = 0; i < 30; i++) {
      const x = -140 + i * 9.5 + U.rand(-3, 3); if (Math.abs(x) < 14) continue
      const w = U.rand(6, 14), h = U.rand(14, 34)
      parts2.push(Geo.P(Geo.box(w, h, 6), 0x425e70, x, h / 2 - 1, -160 - U.rand(0, 15)))
    }
    scene.add(new T.Mesh(Geo.merge(parts2), new T.MeshBasicMaterial({ vertexColors: true, fog: false })))
  },

  // ---------- blood decals on the road (ring buffer, fading) ----------
  buildDecals(scene) {
    const c = document.createElement('canvas'); c.width = c.height = 128
    const g = c.getContext('2d')
    for (let i = 0; i < 26; i++) {
      const r = i === 0 ? 34 : U.rand(4, 16), a = Math.random() * 6.28, d = i === 0 ? 0 : U.rand(18, 52)
      g.fillStyle = `rgba(${U.randi(70, 110)},6,8,${i === 0 ? 0.85 : 0.75})`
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
    this.key.intensity = 2.05 + (this.flash || 0)
    this.flash = Math.max(0, (this.flash || 0) - dt * 10)
    this.rain.material.uniforms.time.value += dt
    this.rain.geometry.setDrawRange(0, this.q ? 3600 : 1000)
    const menu = Game.state === 'menu'
    this.flare.position.set(menu ? 2.2 : 5.6, menu ? 2.3 : 1.5, menu ? -.85 : -6)
    this.flare.intensity = menu ? 5 + Math.sin(time*3) : 49 + 12*Math.sin(time*4) + 4*Math.sin(time*24)
    for (const f of this.fires) {
      if (Math.random() < dt * (f.barrel ? 20 : 12)) FX.fire(f.x + U.rand(-0.15, 0.15), f.y, f.z + U.rand(-0.15, 0.15), f.s)
      if (f.smoke && Math.random() < dt * 3) FX.smokePuff(f.x, f.y + 0.6, f.z)
    }
    for (const L of this.lights) { L.t += dt * 14; L.l.intensity = L.base * (0.8 + 0.12 * Math.sin(L.t) + 0.08 * Math.sin(L.t * 2.7 + 1)) }
  },
}
