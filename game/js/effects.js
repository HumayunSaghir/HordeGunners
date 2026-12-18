// Visual effects: additive glow particles (fire, sparks, muzzle flashes, explosions), soft smoke,
// tumbling debris chunks (instanced cubes), danger markers for boss rocks, and screen shake.
// Everything is pooled in fixed typed arrays: nothing is allocated per frame.
'use strict'
const PKEYS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'life', 'max', 's0', 's1', 'r0', 'g0', 'b0', 'r1', 'g1', 'b1', 'grav', 'drag', 'a0']
const DKEYS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'rx', 'ry', 'rz', 'wx', 'wy', 'life', 'max', 's', 'plate']
const AKEYS = ['position', 'tint', 'size']

const PT_VS = `attribute float size; attribute vec4 tint; varying vec4 vC; uniform float uScale;
void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
gl_PointSize = min(size * uScale / max(-mv.z, 0.5), 256.0); vC = tint; }`
const GLOW_FS = `varying vec4 vC; void main(){ vec2 c = gl_PointCoord - 0.5; float d = dot(c, c) * 4.0;
float a = max(1.0 - d, 0.0); a *= a; gl_FragColor = vec4(vC.rgb * a * vC.a, 1.0); }`
const SMOKE_FS = `varying vec4 vC; uniform sampler2D uCloud;
void main(){
  vec2 p=gl_PointCoord;
  float n=texture2D(uCloud,p).r;
  float edge=length(p-.5)*2.;
  float density=smoothstep(.0,.65,1.-edge+(n-.5)*.68)*(1.-smoothstep(.78,1.,edge));
  gl_FragColor=vec4(vC.rgb*(.62+n*.89),density*vC.a*(.26+.71*n));
}`

// Bake five scales of noise once. Each smoke particle needs just one texture sample.
function smokeTexture(){
  const random=U.rng(1583),size=128,field=new Float32Array(size*size)
  for(let n=4;n<=64;n*=2){
    const grid=Float32Array.from({length:n*n},random)
    const at=(x,y)=>grid[(y%n)*n+x%n]
    for(let j=0;j<size*size;j++){
      const u=(j%size)*n/size,v=Math.floor(j/size)*n/size
      const x=Math.floor(u),y=Math.floor(v)
      const a=U.lerp(at(x,y),at(x+1,y),u-x),b=U.lerp(at(x,y+1),at(x+1,y+1),u-x)
      field[j]+=(U.lerp(a,b,v-y)-.5)*Math.pow(4/n,.47)
    }
  }
  const pixels=Uint8Array.from(field,x=>255*U.clamp(.5+x*.78,0,1))
  const tex=new T.DataTexture(pixels,size,size,T.RedFormat)
  tex.minFilter=tex.magFilter=T.LinearFilter;tex.needsUpdate=true
  return tex
}

function makeParticles(cap, fs, blending) {
  const P = { cap, n: 0 }
  for (const k of PKEYS) P[k] = new Float32Array(cap)
  const geo = new T.BufferGeometry()
  P.pos = new Float32Array(cap * 3); P.tint = new Float32Array(cap * 4); P.size = new Float32Array(cap)
  geo.setAttribute('position', new T.BufferAttribute(P.pos, 3).setUsage(T.DynamicDrawUsage))
  geo.setAttribute('tint', new T.BufferAttribute(P.tint, 4).setUsage(T.DynamicDrawUsage))
  geo.setAttribute('size', new T.BufferAttribute(P.size, 1).setUsage(T.DynamicDrawUsage))
  geo.setDrawRange(0, 0)
  P.uScale = { value: 400 }
  P.mat = new T.ShaderMaterial({ uniforms: { uScale: P.uScale }, vertexShader: PT_VS, fragmentShader: fs, blending, transparent: true, depthWrite: false })
  P.points = new T.Points(geo, P.mat); P.points.frustumCulled = false; P.geo = geo
  return P
}

const FX = {
  shake: 0, glow: null, smoke: null, deb: null,
  build(scene, q, touch) {
    const lo = touch || q === 0
    this.glowCap = lo ? 700 : 1300
    this.glow = makeParticles(this.glowCap, GLOW_FS, T.AdditiveBlending)
    this.glow.points.renderOrder = 6
    this.smoke = makeParticles(lo ? 160 : 320, SMOKE_FS, T.NormalBlending)
    this.smoke.mat.uniforms.uCloud={value:smokeTexture()}
    this.smoke.points.renderOrder = 4
    scene.add(this.smoke.points); scene.add(this.glow.points)
    this.systems = [this.glow, this.smoke]
    this.flashLight=new T.PointLight(0xff913c,0,11,1.7)
    scene.add(this.flashLight)
    // Debris chunks.
    this.debCap = lo ? 160 : 320
    const D = this.deb = { n: 0 }
    for (const k of DKEYS) D[k] = new Float32Array(this.debCap)
    D.mesh = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshLambertMaterial({ color: 0xffffff }), this.debCap)
    D.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); D.mesh.frustumCulled = false; D.mesh.count = 0
    D.col = new Float32Array(this.debCap * 3)
    const c = new T.Color(1, 1, 1)
    for (let i = 0; i < this.debCap; i++) D.mesh.setColorAt(i, c)
    D.mesh.instanceColor.setUsage(T.DynamicDrawUsage)
    scene.add(D.mesh)
    this._d = new T.Object3D(); this._c = new T.Color()
    // Danger rings under incoming boss rocks.
    this.rings = []
    const rg = new T.RingGeometry(0.75, 1, 28); rg.rotateX(-Math.PI / 2)
    for (let i = 0; i < 8; i++) {
      const m = new T.Mesh(rg, new T.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.8, depthWrite: false, fog: false, blending: T.AdditiveBlending }))
      m.visible = false; m.renderOrder = 2; scene.add(m)
      const dot = new T.Mesh(new T.CircleGeometry(1, 28).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.25, depthWrite: false, fog: false }))
      dot.visible = false; dot.renderOrder = 2; scene.add(dot)
      this.rings.push({ m, dot, used: false, t: 0 })
    }
  },
  reset() { this.flashLight.intensity=0;this.glow.n = 0; this.smoke.n = 0; this.deb.n = 0; this.shake = 0; for (const r of this.rings) this.unmark(r) },

  // ---- emitters ----
  add(P, x, y, z, vx, vy, vz, life, s0, s1, c0, c1, grav, drag, a0) {
    const cap = P === this.glow ? this.glowCap : P.cap
    if (P.n >= cap) return
    const i = P.n++, k0 = this._c.setHex(c0)
    P.x[i] = x; P.y[i] = y; P.z[i] = z; P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz
    P.life[i] = P.max[i] = life; P.s0[i] = s0; P.s1[i] = s1; P.grav[i] = grav || 0; P.drag[i] = drag || 0; P.a0[i] = a0 === undefined ? 1 : a0
    P.r0[i] = k0.r; P.g0[i] = k0.g; P.b0[i] = k0.b
    const k1 = this._c.setHex(c1 === undefined ? c0 : c1)
    P.r1[i] = k1.r; P.g1[i] = k1.g; P.b1[i] = k1.b
  },
  debris(x, y, z, n, color, speed, size) {
    const D = this.deb
    for (let k = 0; k < n && D.n < this.debCap; k++) {
      const i = D.n++, a = Math.random() * 6.283, s = speed * U.rand(0.4, 1)
      D.plate[i]=0
      D.x[i] = x; D.y[i] = y; D.z[i] = z
      D.vx[i] = Math.cos(a) * s; D.vz[i] = Math.sin(a) * s - speed * 0.3; D.vy[i] = U.rand(2, 5.5) * (speed / 4)
      D.rx[i] = Math.random() * 6; D.ry[i] = Math.random() * 6; D.rz[i] = 0; D.wx[i] = U.rand(-12, 12); D.wy[i] = U.rand(-12, 12)
      D.life[i] = D.max[i] = U.rand(0.7, 1.3); D.s[i] = size * U.rand(0.6, 1.2)
      const c = this._c.setHex(Array.isArray(color) ? U.pick(color) : color)
      D.col[i * 3] = c.r; D.col[i * 3 + 1] = c.g; D.col[i * 3 + 2] = c.b
    }
  },
  // Muzzle flash sized by the gun: a hot core, a forward star and a wisp of smoke.
  muzzle(x, y, z, w) {
    const G = this.glow, k = WEAPONS[w].recoil + .49
    this.add(G, x, y, z - 0.05, 0, 0, -2, 0.05, 1.0 * k, 0.3, 0xfff6d0, 0xffa040)
    this.add(G, x, y, z - 0.3 * k, U.rand(-0.6, 0.6), U.rand(-0.3, 0.6), -9, 0.07, 0.5 * k, 0.1, 0xffd070, 0xff6020)
    if (Math.random() < (WEAPONS[w].pierce ? .24 : .16)) this.add(this.smoke, x, y, z - 0.3, U.rand(-0.3, 0.3), 0.6, -1, 0.6, 0.25 * k, 1.0 * k, 0x9a9090, 0x6a6266, 0, 2, 0.28)
  },
  // Spent brass flying out to the right of the gun.
  shell(x, y, z, n) {
    const D = this.deb
    for (let k = 0; k < n && D.n < this.debCap-24; k++) {
      const i = D.n++
      D.plate[i]=0
      D.x[i] = x; D.y[i] = y; D.z[i] = z
      D.vx[i] = U.rand(1.8, 3.2); D.vy[i] = U.rand(2.4, 3.6); D.vz[i] = U.rand(0.5, 1.5)
      D.rx[i] = Math.random() * 6; D.ry[i] = Math.random() * 6; D.rz[i] = 0; D.wx[i] = U.rand(-25, 25); D.wy[i] = U.rand(-25, 25)
      D.life[i] = D.max[i] = 0.9; D.s[i] = n > 1 ? 0.07 : 0.045
      const c = this._c.setHex(n > 1 ? 0xc0302a : 0xd8a840)
      D.col[i * 3] = c.r; D.col[i * 3 + 1] = c.g; D.col[i * 3 + 2] = c.b
    }
  },
  smokePuff(x, y, z) { this.add(this.smoke, x + U.rand(-0.2, 0.2), y, z + U.rand(-0.2, 0.2), U.rand(-0.2, 0.2), U.rand(1, 1.6), U.rand(-0.1, 0.2), U.rand(2.2, 3.2), 0.8, 3.2, 0x2a2026, 0x3a3036, 0, 0.2, 0.45) },
  // Bullet impact on a zombie: a small spray of dark green goo.
  blood(x, y, z, n) {
    for (let k = 0; k < (n || 3); k++) this.add(this.smoke, x, y, z, U.rand(-1.5, 1.5), U.rand(0.5, 2.5), U.rand(-2.5, 0.5), U.rand(0.25, 0.45), 0.18, 0.5, 0x5f7a1c, 0x222c0c, -9, 1, 0.9)
  },
  spark(x, y, z, color) {
    const G = this.glow
    for (let k = 0; k < 2; k++) this.add(G, x, y, z, U.rand(-4, 4), U.rand(0, 4), U.rand(-1, 4), 0.16, 0.28, 0.05, color || 0xfff0b0, 0xff8030, -6, 2)
  },
  fire(x, y, z, s) {
    this.add(this.glow, x, y, z, U.rand(-0.2, 0.2), U.rand(1.2, 2.2), U.rand(-0.2, 0.2), U.rand(0.35, 0.6), 0.7 * s, 0.1, 0xffd070, 0xff3010, 0.8, 0.5)
    if (Math.random() < 0.12) this.add(this.smoke, x, y + 0.6, z, U.rand(-0.2, 0.2), 1.3, 0, 1.6, 0.6, 2.2, 0x352630, 0x2a2026, 0, 0.3, 0.4)
  },
  // Zombie death: a burst of blood, more for big ones.
  burst(x, z, type, big) {
    const h = big ? 4 : type === 2 ? 1.8 : 1.3, n = big ? 26 : type === 2 ? 12 : 6
    for (let k = 0; k < n; k++) this.add(this.smoke, x + U.rand(-0.2, 0.2), h * U.rand(0.6, 1), z, U.rand(-2.5, 2.5) * (big ? 2 : 1), U.rand(1, 4), U.rand(-2.5, 1.5) * (big ? 2 : 1), U.rand(0.3, 0.6), big ? 0.5 : 0.25, big ? 1.4 : 0.7, 0x66831f, 0x222c0c, -10, 0.8, 0.9)
    if (big) this.debris(x, 2, z, 12, [0x2c3316, 0x46502a, 0x22261a], 6, 0.3)
  },
  breakSteel(x,z,blast){
    const D=this.deb,start=D.n
    this.debris(x,1.2,z,blast?24:10,[0x93221b,0xcd3420,0x78271c,0x363335],blast?8:3,.43)
    for(let i=start;i<D.n;i++){
      D.plate[i]=1
      D.x[i]+=Math.sign(D.vx[i])*U.rand(.8,1.86)
      D.z[i]+=U.rand(-2.7,2.7)
      D.y[i]=U.rand(.25,2.34)
      D.vz[i]+=blast?2.4:.9
      D.life[i]=U.rand(1.4,2.25)
    }
    for(let i=0;i<12;i++){
      const a=i*2.4,dx=Math.cos(a),dz=Math.sin(a)
      const v=blast?U.rand(9,22):3
      this.add(this.smoke,x+dx,.28,z+dz,v*dx,.5,v*dz,U.rand(.55,1.1),1.25,3.9,0xc1a68a,0x796d65,0,3,.71)
    }
    if(!blast)return
    this.shake=Math.max(this.shake,.41)
    this.flashLight.position.set(x,2,z)
    this.flashLight.intensity=165
    this.add(this.glow,x,1.3,z,0,0,0,.11,4.1,6.4,0xfff2cf,0xff9334)
    for(let i=0;i<15;i++){
      const a=i*2.4,dx=Math.cos(a),dz=Math.sin(a),v=U.rand(3,9)
      const px=x+dx*1.25,pz=z+dz*2.1
      this.add(this.glow,px,1,pz,dx*v,U.rand(3,9),dz*v,U.rand(.18,.46),2.2,3.5,0xffbd60,0xbb3007,-1,3,.87)
      this.add(this.smoke,px,.8,pz,dx*v*.37+.75,U.rand(1,4),dz*v*.37,U.rand(1.1,2.3),1.34,5.5,0x826952,0x433e3a,1.1,1,.77)
    }
    for(let i=0;i<42;i++){
      const a=U.rand(0,6.28),v=U.rand(4,16)
      this.add(this.glow,x,1,z,v*Math.cos(a),U.rand(1,12),v*Math.sin(a),U.rand(.23,.83),.21,.035,0xffeaa0,0xf8580e,-22,1.1)
    }
  },
  explosion(x, y, z, size) {
    const G = this.glow, n = Math.round(26 * size)
    this.add(G, x, y, z, 0, 0, 0, 0.2, 5 * size, 9 * size, 0xfff6d0, 0xff8a30)
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, e = U.rand(-0.2, 1), s = U.rand(3, 9) * size
      this.add(G, x, y, z, Math.cos(a) * s * (1 - Math.abs(e) * 0.5), Math.abs(e) * s, Math.sin(a) * s * (1 - Math.abs(e) * 0.5), U.rand(0.3, 0.7), U.rand(1, 2) * size, 0.2, 0xffd060, 0xff3010, -2, 2.5)
    }
    for (let k = 0; k < Math.round(8 * size); k++) this.add(this.smoke, x + U.rand(-1, 1) * size, y + U.rand(0, 1), z + U.rand(-1, 1) * size, U.rand(-1, 1), U.rand(1, 2.5), U.rand(-1, 1), U.rand(1, 1.8), 1.2 * size, 3.5 * size, 0x5a4040, 0x2a2228, 0, 0.8, 0.6)
    this.debris(x, y, z, Math.round(8 * size), [0x2a2224, 0x4a3a32, 0x6a5040], 6 * size, 0.2)
    this.shake = Math.max(this.shake, 0.45 * size)
  },
  pop(x, y, z, color) {
    const G = this.glow
    this.add(G, x, y, z, 0, 0, 0, 0.22, 3.2, 5.5, 0xffffff, color)
    for (let k = 0; k < 18; k++) {
      const a = k / 18 * 6.283
      this.add(G, x, y, z, Math.cos(a) * 6, U.rand(1, 5), Math.sin(a) * 6, 0.5, 0.5, 0.1, 0xffffff, color, -6, 2)
    }
  },
  gatePuff(x, y, z, color) { this.add(this.glow, x, y, z, 0, 0, -3, 0.12, 0.9, 0.2, color || 0x9fdcff, 0x2060ff) },
  coins(x, y, z, n) {
    for (let k = 0; k < n; k++) this.add(this.glow, x, y, z, U.rand(-3, 3), U.rand(3, 7), U.rand(-3, 3), 0.7, 0.45, 0.25, 0xffe060, 0xffa010, -14, 0.5)
  },
  heal(x, z) { for (let k = 0; k < 10; k++) this.add(this.glow, x + U.rand(-0.4, 0.4), U.rand(0.3, 1.5), z + U.rand(-0.4, 0.4), 0, U.rand(1.5, 3), 0, 0.7, 0.4, 0.1, 0x9aff8a, 0x20c040) },

  // ---- danger markers ----
  marker(x, z, r) {
    const m = this.rings.find(k => !k.used)
    if (!m) return null
    m.used = true; m.t = 0; m.r = r
    m.m.position.set(x, 0.04, z); m.dot.position.set(x, 0.035, z)
    m.m.visible = m.dot.visible = true
    return m
  },
  unmark(m) { if (m) { m.used = false; m.m.visible = m.dot.visible = false } },

  // ---- simulation and upload ----
  update(dt) {
    this.flashLight.intensity*=Math.exp(-dt*16)
    this.shake = Math.max(0, this.shake - dt * 1.8)
    for (const P of this.systems) {
      for (let i = P.n - 1; i >= 0; i--) {
        P.life[i] -= dt
        if (P.life[i] <= 0) { this.moveParticle(P, P.n - 1, i); P.n--; continue }
        const d = P.drag[i] ? Math.exp(-P.drag[i] * dt) : 1
        P.vx[i] *= d; P.vz[i] *= d; P.vy[i] = P.vy[i] * d + P.grav[i] * dt
        P.x[i] += P.vx[i] * dt; P.y[i] += P.vy[i] * dt; P.z[i] += P.vz[i] * dt
      }
    }
    const D = this.deb
    for (let i = D.n - 1; i >= 0; i--) {
      D.life[i] -= dt
      if (D.life[i] <= 0) { this.moveDebris(D.n - 1, i); D.n--; continue }
      D.vy[i] -= (D.plate[i]?17:22) * dt
      D.x[i] += D.vx[i] * dt; D.y[i] += D.vy[i] * dt; D.z[i] += D.vz[i] * dt
      if(D.plate[i] && Math.abs(D.x[i])>7.05)continue
      if (D.y[i] < D.s[i] * 0.5) { D.y[i] = D.s[i] * 0.5; D.vy[i] *= -0.35; D.vx[i] *= 0.6; D.vz[i] *= 0.6; D.wx[i] *= 0.6; D.wy[i] *= 0.6 }
      D.rx[i] += D.wx[i] * dt; D.ry[i] += D.wy[i] * dt
    }
    for (const r of this.rings) if (r.used) {
      r.t += dt
      const p = 1 + 0.12 * Math.sin(r.t * 16)
      r.m.scale.setScalar(r.r * p); r.dot.scale.setScalar(r.r * Math.min(1, r.t * 1.2))
    }
  },
  moveParticle(P, from, to) {
    if (from === to) return
    for (const k of PKEYS) P[k][to] = P[k][from]
  },
  moveDebris(from, to) {
    if (from === to) return
    const D = this.deb
    for (const k of DKEYS) D[k][to] = D[k][from]
    D.col[to * 3] = D.col[from * 3]; D.col[to * 3 + 1] = D.col[from * 3 + 1]; D.col[to * 3 + 2] = D.col[from * 3 + 2]
  },
  render(scale) {
    for (const P of this.systems) {
      P.uScale.value = scale
      for (let i = 0; i < P.n; i++) {
        const t = 1 - P.life[i] / P.max[i], f = P === this.glow ? (1 - t) : (t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8)
        P.pos[i * 3] = P.x[i]; P.pos[i * 3 + 1] = P.y[i]; P.pos[i * 3 + 2] = P.z[i]
        P.tint[i * 4] = P.r0[i] + (P.r1[i] - P.r0[i]) * t; P.tint[i * 4 + 1] = P.g0[i] + (P.g1[i] - P.g0[i]) * t; P.tint[i * 4 + 2] = P.b0[i] + (P.b1[i] - P.b0[i]) * t
        P.tint[i * 4 + 3] = f * P.a0[i]
        P.size[i] = P.s0[i] + (P.s1[i] - P.s0[i]) * t
      }
      const count = P.n
      P.geo.setDrawRange(0, count)
      if (count) for (const a of AKEYS) { const at = P.geo.attributes[a]; at.needsUpdate = true; at.clearUpdateRanges && at.clearUpdateRanges(); at.addUpdateRange && at.addUpdateRange(0, count * at.itemSize) }
    }
    const D = this.deb, d = this._d, ic = D.mesh.instanceColor.array
    for (let i = 0; i < D.n; i++) {
      const s = D.s[i] * Math.min(1, D.life[i] / 0.3)
      d.position.set(D.x[i], D.y[i], D.z[i]); d.rotation.set(D.rx[i], D.ry[i], 0); if(D.plate[i])d.scale.set(s*1.6,s*.087,s*.79);else d.scale.setScalar(s)
      d.updateMatrix(); D.mesh.setMatrixAt(i, d.matrix)
      ic[i * 3] = D.col[i * 3]; ic[i * 3 + 1] = D.col[i * 3 + 1]; ic[i * 3 + 2] = D.col[i * 3 + 2]
    }
    D.mesh.count = D.n
    if (D.n) { D.mesh.instanceMatrix.needsUpdate = true; D.mesh.instanceColor.needsUpdate = true }
  },
}
