// Animated characters built from the baked CC0 models (Quaternius, see credits).
// Every crowd is one instanced mesh: the skinning runs on the GPU, reading per-frame bone
// matrices from a half-float texture, so a hundred zombies cost about one draw call.
// Clothing, skin, camo, blood and glowing eyes are painted in the shader from a body-part code.
'use strict'

const Chars = {
  ready: false, nb: 0, fps: 24, clips: null, boneTex: null, anim: null, bind: {}, geos: {}, guns: {}, mats: [],
  uBones: { value: null }, uTime: { value: 0 },

  init() {
    const A = window.ASSET_CHARS
    this.nb = A.bones.length; this.fps = A.fps; this.clips = A.clips; this.bones = A.bones
    const half = new Uint16Array(b64buf(A.anim))
    const tex = new T.DataTexture(half, this.nb * 3, A.totalFrames, T.RGBAFormat, T.HalfFloatType)
    tex.minFilter = tex.magFilter = T.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true
    this.boneTex = tex; this.uBones.value = tex
    // CPU copy for attachments (guns in hands, rocks from the boss's hand).
    const f = this.anim = new Float32Array(half.length)
    for (let i = 0; i < half.length; i++) f[i] = T.DataUtils.fromHalfFloat(half[i])
    for (const k in A.bind) this.bind[k] = new T.Matrix4().fromArray(A.bind[k])
    for (const k in A.meshes) this.geos[k] = this.buildGeo(A.meshes[k])
    const G = window.ASSET_GUNS
    for (const k in G) this.guns[k] = this.buildGun(G[k])
    this.ready = true
  },

  buildGeo(m) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(b64buf(m.pos)), 3))
    g.setAttribute('normal', new T.BufferAttribute(new Int8Array(b64buf(m.nrm)), 3, true))
    g.setAttribute('aBone', new T.BufferAttribute(new Uint8Array(b64buf(m.si)), 4))
    g.setAttribute('aW', new T.BufferAttribute(new Uint8Array(b64buf(m.sw)), 4, true))
    g.setAttribute('aPart', new T.BufferAttribute(new Uint8Array(b64buf(m.part)), 1))
    g.setIndex(new T.BufferAttribute(m.idx32 ? new Uint32Array(b64buf(m.idx)) : new Uint16Array(b64buf(m.idx)), 1))
    g.boundingSphere = new T.Sphere(new T.Vector3(0, 0.9, 0), 1.6)
    return g
  },
  buildGun(m) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(b64buf(m.pos)), 3))
    g.setAttribute('normal', new T.BufferAttribute(new Int8Array(b64buf(m.nrm)), 3, true))
    g.setAttribute('color', new T.BufferAttribute(new Uint8Array(b64buf(m.col)), 3, true))
    g.setIndex(new T.BufferAttribute(new Uint16Array(b64buf(m.idx)), 1))
    g.computeBoundingSphere()
    g.userData = { muzzle: m.muzzle, len: m.len }
    return g
  },

  // Frame lookup: writes [frameA, frameB, blend] for a clip at time t (seconds).
  sample(key, t, out, o) {
    const c = this.clips[key]
    let x = t * this.fps, a, b
    if (c.loop) { x %= c.frames; if (x < 0) x += c.frames; a = Math.floor(x); b = a + 1 >= c.frames ? 0 : a + 1 }
    else { x = x < 0 ? 0 : x > c.frames - 1 ? c.frames - 1 : x; a = Math.floor(x); b = a + 1 > c.frames - 1 ? c.frames - 1 : a + 1 }
    o = o || 0
    out[o] = c.start + a; out[o + 1] = c.start + b; out[o + 2] = x - a
  },
  clipLen(key) { const c = this.clips[key]; return c.loop ? c.frames / this.fps : (c.frames - 1) / this.fps },

  // Model-space matrix of a bone (by name) at a sampled frame, into out (Matrix4).
  boneMatrix(name, fa, fb, k, out) {
    const bi = this.bones.indexOf(name), A = this.anim, e = out.elements
    const oa = (fa * this.nb + bi) * 12, ob = (fb * this.nb + bi) * 12, j = 1 - k
    // rows → column-major
    e[0] = A[oa] * j + A[ob] * k; e[4] = A[oa + 1] * j + A[ob + 1] * k; e[8] = A[oa + 2] * j + A[ob + 2] * k; e[12] = A[oa + 3] * j + A[ob + 3] * k
    e[1] = A[oa + 4] * j + A[ob + 4] * k; e[5] = A[oa + 5] * j + A[ob + 5] * k; e[9] = A[oa + 6] * j + A[ob + 6] * k; e[13] = A[oa + 7] * j + A[ob + 7] * k
    e[2] = A[oa + 8] * j + A[ob + 8] * k; e[6] = A[oa + 9] * j + A[ob + 9] * k; e[10] = A[oa + 10] * j + A[ob + 10] * k; e[14] = A[oa + 11] * j + A[ob + 11] * k
    e[3] = 0; e[7] = 0; e[11] = 0; e[15] = 1
    return out.multiply(this.bind[name])
  },

  // Shared material code. kind: 'body' (instanced skinned crowd).
  material(low) {
    const m = low ? new T.MeshLambertMaterial() : new T.MeshStandardMaterial({ roughness: 0.82, metalness: 0.0 })
    const uBones = this.uBones, uTime = this.uTime
    m.customProgramCacheKey = () => 'crowd' + (low ? 'L' : 'S')
    m.onBeforeCompile = sh => {
      sh.uniforms.uBones = uBones; sh.uniforms.uTime = uTime
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        ${SKIN_VERT}
        attribute float aPart; attribute vec3 iC0; attribute vec3 iC1; attribute vec4 iC2; attribute vec4 iC3; attribute vec4 iFx;
        varying float vPart; varying vec3 vBind; varying vec3 vC0; varying vec3 vC1; varying vec4 vC2; varying vec4 vC3; varying vec4 vFx;`)
        .replace('#include <beginnormal_vertex>', `
        mat4 SK = pose();
        vec3 objectNormal = normalize(mat3(SK) * normal);
        vPart = aPart; vBind = position; vC0 = iC0; vC1 = iC1; vC2 = iC2; vC3 = iC3; vFx = iFx;`)
        .replace('#include <begin_vertex>', 'vec3 transformed = (SK * vec4(position, 1.0)).xyz; transformed.z -= iC3.a * smoothstep(.88,1.78,position.y)*.42;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        uniform float uTime;
        varying float vPart; varying vec3 vBind; varying vec3 vC0; varying vec3 vC1; varying vec4 vC2; varying vec4 vC3; varying vec4 vFx;
        ${PAINT_FRAG}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 emi = vec3(0.0);
        diffuseColor.rgb = paint(emi);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += emi;`)
    }
    this.mats.push(m)
    return m
  },
  // Depth material for shadow maps, skinned the same way.
  depthMaterial() {
    const m = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
    const uBones = this.uBones
    m.customProgramCacheKey = () => 'crowdDepth'
    m.onBeforeCompile = sh => {
      sh.uniforms.uBones = uBones
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + SKIN_VERT)
        .replace('#include <begin_vertex>', `mat4 SK = pose();
        vec3 transformed = (SK * vec4(position, 1.0)).xyz;`)
    }
    return m
  },
}

// Bone texture skinning (rows of a 3x4 matrix per bone, one texture row per frame).
const SKIN_VERT = `
  uniform highp sampler2D uBones;
  attribute vec4 aBone; attribute vec4 aW; attribute vec3 iAnim;
  mat4 boneAt(float fr, float b) {
    vec2 stepUV = 1. / vec2(textureSize(uBones, 0));
    vec2 uv = vec2(b * 3. + .5, fr + .5) * stepUV;
    vec4 r0 = textureLod(uBones, uv, 0.);
    vec4 r1 = textureLod(uBones, uv+vec2(stepUV.x,0.), 0.);
    vec4 r2 = textureLod(uBones, uv+vec2(2.*stepUV.x,0.), 0.);
    return mat4(r0.x, r1.x, r2.x, 0.0, r0.y, r1.y, r2.y, 0.0, r0.z, r1.z, r2.z, 0.0, r0.w, r1.w, r2.w, 1.0);
  }
  mat4 skinAt(float fr) {
    mat4 m = boneAt(fr, aBone.x) * aW.x;
    if (aW.y > 0.0) m += boneAt(fr, aBone.y) * aW.y;
    if (aW.z > 0.0) m += boneAt(fr, aBone.z) * aW.z;
    if (aW.w > 0.0) m += boneAt(fr, aBone.w) * aW.w;
    return m;
  }
  mat4 pose() {
    // Half-float filtering blends adjacent frames in one lookup per row.
    // Clip transitions and loop wraps still need two independent samples.
    mat4 result=mat4(1.);
    if (abs(iAnim.y-iAnim.x)<=1.) result=skinAt(mix(iAnim.x,iAnim.y,iAnim.z));
    else result=skinAt(iAnim.x)*(1.-iAnim.z)+skinAt(iAnim.y)*iAnim.z;
    return result;
  }`

// Body painting. Parts: 0 head, 1 hand, 2 forearm, 3 torso/upper arm, 4 hips, 5 legs, 6 feet, 7 eyes, 8 hair, 9 gear, 10 gear dark.
// vC0 shirt, vC1 trousers, vC2.rgb skin, vC2.a flags (1 long sleeves, 2 gloves, 4 camo, 8 zombie, 16 barefoot),
// vC3.rgb hair/gear colour, vC3.a hit flash, vFx = (burn, blood, eye glow, seed).
const PAINT_FRAG = `
  float hsh(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vnoise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hsh(i), hsh(i + vec3(1,0,0)), f.x), mix(hsh(i + vec3(0,1,0)), hsh(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hsh(i + vec3(0,0,1)), hsh(i + vec3(1,0,1)), f.x), mix(hsh(i + vec3(0,1,1)), hsh(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  bool flag(float f) { return mod(floor((vC2.a + .25) / f), 2.0) > 0.5; }
  vec3 camo(vec3 base, vec3 p) {
    float n = vnoise(p * 7.0 + vFx.w * 13.0) * 0.6 + vnoise(p * 15.0) * 0.4;
    vec3 c = base;
    if (n > 0.6) c = base * 0.72;
    if (n < 0.34) c = base * vec3(1.12, 1.08, 0.94);
    return c;
  }
  vec3 paint(inout vec3 emi) {
    int part = int(vPart + 0.5);
    vec3 p = vBind;
    bool zombie = flag(8.0);
    vec3 skin = vC2.rgb;
    if (zombie) skin *= 0.82 + vnoise(p * 9.0 + vFx.w * 7.0) * 0.36;
    vec3 shirt = flag(4.0) ? camo(vC0, p) : vC0;
    vec3 pants = flag(4.0) ? camo(vC1, p + 3.0) : vC1;
    vec3 c = skin;
    if (part == 1) c = flag(2.0) ? vec3(0.06, 0.06, 0.05) : skin;
    else if (part == 2) c = flag(1.0) ? shirt : skin;
    else if (part == 3) {
      c = shirt;
      // Zombie clothes are torn: skin shows through the holes.
      if (zombie) c = mix(c, skin * .53, smoothstep(.69,.81,vnoise(p * 6.0 + vFx.w * 5.0)));
      // V-neck/collar.
      if (!zombie && p.y > 1.43 && abs(p.x) < 0.07 + (p.y - 1.43) * 0.9 && p.z > 0.0) c = skin;
    }
    else if (part == 4) { c = pants; if (p.y > 0.93 && p.y < 0.99) c = vec3(0.07, 0.06, 0.05); }
    else if (part == 5) { c = pants; if (zombie) c = mix(c,skin*.47,smoothstep(.72,.79,vnoise(p*6.+11.+vFx.w*3.))); }
    else if (part == 6) c = flag(16.0) ? skin * 0.8 : vec3(0.09, 0.075, 0.06);
    else if (part == 7) { c = zombie ? vec3(.34,.26,.19) : vec3(0.85); emi += zombie ? vec3(.62,.29,.085) * vFx.z : vec3(0.0); }
    else if (part == 11) c = vec3(.009,.004,.004);
    else if (part == 12) c = vec3(.53,.45,.31);
    else if (part == 13) c = vec3(.03,.035,.036);
    else if (part == 14) c = vec3(.151,.103,.071);
    else if (part == 8) c = vC3.rgb;
    else if (part == 9) c = flag(4.0) ? camo(vC3.rgb, p * 1.3) : vC3.rgb;
    else if (part == 10) c = vC3.rgb * 0.45;
    // Blood and grime on zombies.
    if (zombie) {
      float b = vnoise(p * 4.5 + vFx.w * 9.0) * 0.7 + vnoise(p * 13.0) * 0.3;
      if (part < 7) c = mix(c, vec3(.083,.014,.012), smoothstep(.67,.8,b+vFx.y*.09));
      if (part==0 && p.y>1.51){
        float marks = vnoise(p * 74.0 + vFx.w) + .4*vnoise(p*148.);
        c *= .6+.52*marks;
        c = mix(c,vec3(.057,.016,.011),.74*smoothstep(.83,1.04,marks));
        if(p.z>.05) c *= .44+.56*smoothstep(.032,.054,length(vec2(p.x,(p.y-1.57)*1.3)));
      }
      c *= .66 + .34 * vnoise(p * 30.0);
      if (part == 0) {
        float mottled = vnoise(p*39.0 + vFx.w);
        c *= .56 + .62*mottled;
        float socket = length(vec2(abs(p.x)-.038, (p.y-1.67)*1.15));
        if (p.z>.04) c *= .28+.72*smoothstep(.018,.053,socket);
      }
      if (part == 3) {
        float seams = smoothstep(.001,.006,abs(p.x+.008*sin(p.y*17.)));
        c *= .44+.56*seams;
        c *= .72+.28*smoothstep(.0,.25,abs(sin(p.y*93.+p.x*6.)));
      }
    } else {
      if (part == 9 || part == 10 || part == 13) {
        // Ballistic shell, webbing and two reflective identification tabs.
        float ax = abs(p.x);
        if (p.y > 1.61) {
          c = mix(c,vC0,.34);
          if (p.y < 1.716) c *= .32;
          if (ax < .028 && p.z < -.025 && p.y > 1.72) c = vC0 * 1.55;
        } else if (p.z < -.135) {
          c *= .68 + .32*smoothstep(.04,.23,fract(p.y*13.));
          if (abs(ax-.085)<.019) c *= .32;
          if (p.y>1.32 && p.y<1.373 && ax<.078 && ax>.012) {
            c = vec3(.45,.77,.85);
            emi += vec3(.12,.22,.29);
          }
        }
      }
      c *= 0.87 + 0.19 * vnoise(p * 40.0);
    }
    // Burning: charring plus flickering embers.
    if (vFx.x > 0.0) {
      float e = vnoise(p * 10.0 + vec3(0.0, uTime * 3.0, 0.0));
      c = mix(c, vec3(0.05, 0.03, 0.02), vFx.x * 0.7);
      emi += vec3(1.0, 0.35, 0.05) * smoothstep(0.55, 0.9, e) * vFx.x * 1.6;
    }
    emi += vec3(.55, .20, .12) * vC3.a;
    return c;
  }`

function b64buf(s) {
  const bin = atob(s), n = bin.length, u = new Uint8Array(n)
  for (let i = 0; i < n; i++) u[i] = bin.charCodeAt(i)
  return u.buffer
}

// A crowd of one model variant. Each frame: begin(), push() per character, end().
class Crowd {
  constructor(scene, geoName, cap, mat, depthMat) {
    const base = Chars.geos[geoName]
    const g = new T.BufferGeometry()
    for (const k in base.attributes) g.setAttribute(k, base.attributes[k])
    g.setIndex(base.index); g.boundingSphere = base.boundingSphere
    const IA = (n) => new T.InstancedBufferAttribute(new Float32Array(cap * n), n).setUsage(T.DynamicDrawUsage)
    this.a = { iAnim: IA(3), iC0: IA(3), iC1: IA(3), iC2: IA(4), iC3: IA(4), iFx: IA(4) }
    for (const k in this.a) g.setAttribute(k, this.a[k])
    const im = new T.InstancedMesh(g, mat, cap)
    im.instanceMatrix.setUsage(T.DynamicDrawUsage); im.frustumCulled = false; im.count = 0
    if (depthMat) { im.customDepthMaterial = depthMat; im.castShadow = true }
    scene.add(im)
    this.mesh = im; this.cap = cap; this.n = 0
  }
  begin() { this.n = 0 }
  // look: { c0:[r,g,b], c1, c2:[r,g,b,flags], c3:[r,g,b] , blood, glow, seed }
  push(x, y, z, yaw, s, sx, fr, look, flash, burn) {
    if (this.n >= this.cap) return
    const i = this.n++, e = this.mesh.instanceMatrix.array, o = i * 16
    const c = Math.cos(yaw), sn = Math.sin(yaw), w = s * sx
    e[o] = c * w; e[o + 1] = 0; e[o + 2] = -sn * w; e[o + 3] = 0
    e[o + 4] = 0; e[o + 5] = s; e[o + 6] = 0; e[o + 7] = 0
    e[o + 8] = sn * s; e[o + 9] = 0; e[o + 10] = c * s; e[o + 11] = 0
    e[o + 12] = x; e[o + 13] = y; e[o + 14] = z; e[o + 15] = 1
    const A = this.a
    A.iAnim.array[i * 3] = fr[0]; A.iAnim.array[i * 3 + 1] = fr[1]; A.iAnim.array[i * 3 + 2] = fr[2]
    const c0 = look.c0, c1 = look.c1, c2 = look.c2, c3 = look.c3
    A.iC0.array[i * 3] = c0[0]; A.iC0.array[i * 3 + 1] = c0[1]; A.iC0.array[i * 3 + 2] = c0[2]
    A.iC1.array[i * 3] = c1[0]; A.iC1.array[i * 3 + 1] = c1[1]; A.iC1.array[i * 3 + 2] = c1[2]
    A.iC2.array[i * 4] = c2[0]; A.iC2.array[i * 4 + 1] = c2[1]; A.iC2.array[i * 4 + 2] = c2[2]; A.iC2.array[i * 4 + 3] = c2[3]
    A.iC3.array[i * 4] = c3[0]; A.iC3.array[i * 4 + 1] = c3[1]; A.iC3.array[i * 4 + 2] = c3[2]; A.iC3.array[i * 4 + 3] = flash || 0
    A.iFx.array[i * 4] = burn || 0; A.iFx.array[i * 4 + 1] = look.blood || 0; A.iFx.array[i * 4 + 2] = look.glow || 0; A.iFx.array[i * 4 + 3] = look.seed || 0
  }
  end() {
    const m = this.mesh
    m.count = this.n
    if (!this.n) return
    this.upload(m.instanceMatrix)
    for (const k in this.a) this.upload(this.a[k])
  }
  upload(a) {
    if (this.n < this.cap*.65 && a.addUpdateRange) {
      a.clearUpdateRanges()
      a.addUpdateRange(0,this.n*a.itemSize)
    }
    a.needsUpdate = true
  }
}

// Colour helpers for looks (linear RGB arrays).
const _lc = new THREE.Color()
function rgb(hex) { _lc.set(hex); return [_lc.r, _lc.g, _lc.b] }
