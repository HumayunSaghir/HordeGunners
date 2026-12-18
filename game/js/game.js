// Main loop, levels, squad, horde, boss, rewards, economy and the state machine.
// The squad holds a barricade line at z = 0 and slides left and right; the horde, rolling
// reward crates, gates and the boss all come down the street toward it.
// Simulation uses sub-steps of at most 1/60 s, so play is the same at 60, 120 and 144 Hz.
'use strict'

const ECON = {
  recruit: [0, 50, 160, 380, 750, 1300],         // cost to grow the squad from size i to i+1
  dmgCost: lv => Math.round(35 * Math.pow(1.3, lv)),
  rateCost: lv => Math.round(45 * Math.pow(1.35, lv)),
  weaponCost: [0, 120, 400, 900, 1700, 2800, 4200, 6500, 9000, 12500, 15500, 19000, 23000, 27500, 32500, 38000, 44000, 50500, 57500, 65000], // permanent starting weapon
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
const DAILY = [50, 80, 120, 160, 220, 300, 500]
// Milestones: [save tier field, stat, goals, reward per tier, label]
const MILESTONES = [
  { key: 'aKill', stat: 'kills', goals: [50, 250, 1000, 3000, 8000, 20000, 50000], reward: [40, 120, 300, 600, 1200, 2500, 5000], label: n => 'Defeat ' + U.fmt(n) + ' zombies' },
  { key: 'aCrate', stat: 'crates', goals: [5, 25, 80, 200, 500, 1200], reward: [40, 150, 350, 800, 1600, 3500], label: n => 'Open ' + U.fmt(n) + ' reward crates' },
  { key: 'aBoss', stat: 'bosses', goals: [1, 5, 15, 40, 100, 250], reward: [60, 200, 500, 1200, 2500, 6000], label: n => 'Defeat ' + n + (n > 1 ? ' bosses' : ' boss') },
  { key: 'aLevel', stat: 'best', goals: [3, 6, 10, 15, 25, 40, 60], reward: [60, 150, 350, 700, 1500, 3000, 6000], label: n => 'Reach level ' + n },
]
// Permanent squad tops out at 13; rescues, supplies and field picks can grow it to 20 in a sector.
const MAX_SQUAD = 20, SQUAD_Z = 0, ROLL_SPEED = 2.9, BOSS_STOP = SQUAD_Z - 3.3
const SCRATCH_HIT = 14.5 / 24, SCRATCH_LEN = 43 / 24, THROW_RELEASE = 8 / 24

const Game = {
  state: 'loading', renderer: null, scene: null, cam: null, clock: 0, last: 0,
  quality: 1, basePR: 1, dynScale: 1, fpsAcc: 0, fpsN: 0, fpsGood: 0,
  L: null, t: 0, phase: 'waves', squadX: 0, squad: [], run: null, ev: 0, pending: [],
  worldPerPx: 0.02, camBase: { y: 7.8, z: 8.8, ty: 0.6, tz: -15 }, camK: 1, slow: 1, sepFlip: false, groanT: 3,
  bonusRecruit: 0, hintT: 0, menuT: 0, slowSecs: 0,

  // ---------------- boot ----------------
  emptySquad: [],
  async boot() {
    Save.load()
    const stage = U.$('#stage')
    Input.init(stage)
    U.$('#surge').onclick = () => this.overdrive()
    Input.onPause = () => this.togglePause()
    LP.set(0.7, 'Connecting')
    await Portal.init()
    Input.setTouch(Input.touchUI)
    this.quality = Save.d.quality >= 0 ? Save.d.quality : Input.touchUI ? 0 : 1
    Sound.preload([this.firstVisit() ? 'battle' : 'menu'])
    LP.set(0.76, 'Building the street')
    await LP.frame()
    const canvas = U.$('#gl')
    try {
      this.renderer = new T.WebGLRenderer({ canvas, antialias: !Input.touchUI && this.quality >= 2, powerPreference: 'high-performance', stencil: false })
    } catch (e) {
      LP.fail('This game needs WebGL. Please update your browser or enable hardware acceleration.')
      return
    }
    const r = this.renderer
    r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05
    r.shadowMap.enabled = this.quality >= 1; r.shadowMap.type = T.PCFShadowMap
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true }, false)
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false }, false)
    const scene = this.scene = new T.Scene()
    this.cam = new T.PerspectiveCamera(50, 1, 0.3, 700)
    Chars.init()
    World.build(scene, this.quality, r)
    LP.set(0.84, 'Waking the horde')
    await LP.frame()
    Ents.build(scene, this.quality, Input.touchUI)
    Bullets.init(scene, Input.touchUI ? 420 : 760)
    FX.build(scene, this.quality, Input.touchUI)
    Grid.init()
    LP.set(0.9, 'Loading weapons')
    await LP.frame()
    UI.init()
    this.resize()
    window.addEventListener('resize', () => this.resize())
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200))
    const background = on => {
      if (on && this.state === 'play') this.pause()
      Sound.background(on)
    }
    document.addEventListener('visibilitychange', () => background(document.hidden))
    window.addEventListener('pagehide', () => background(true))
    window.addEventListener('pageshow', () => background(document.hidden))
    this.warmUp()
    LP.set(1, 'Ready')
    await LP.frame()
    this.toMenu(true)
    LP.done()
    Portal.loaded()
    // A brand-new player goes straight into sector 1: the first tap or drag is already play.
    // (Automated browsers keep the menu so the tests can drive it.)
    if (this.firstVisit()) this.start(1)
    Sound.prepare()
    setTimeout(() => Sound.preload(), 300) // the other tracks download after the menu is up
    this.last = performance.now()
    requestAnimationFrame(t => this.loop(t))
  },

  // Draws one frame with every kind of object so shaders compile before PLAY (no stutter later).
  warmUp() {
    const z = [-3,-10,-24].flatMap(depth=>[0,2,3].map(model=>{
      const unit=Ents.spawnZombie(model===3?2:0,0,depth,1)
      unit.model=model
      return unit
    }))
    const c = Ents.makeCrate(2, -15, 'weapon', 5), b = Ents.makeCrate(-2, -15, 'grenade', 5)
    for (const k of Object.keys(REWARDS)) Ents.crateIcon(k)
    for(const w of WEAPONS)Icons.gun(w.gun,216,90)
    const g = Ents.makeGate(-25, { kind: 'mul', v: 2, label: '×2' }, { kind: 'add', v: 1, label: '+1' })
    Ents.makeBoss(-30, 10, 'x', 1)
    const s = [Ents.makeSoldier(0, false)]
    Bullets.spawn(0, 1, -5, 0, -40, 1, 1, 0, 0, 0)
    FX.explosion(0, 1, -10, 1); FX.marker(0, -5, 1); FX.blood(0, 1, -6, 3)
    Ents.renderZombies(); Ents.renderBoss(); Bullets.render(); FX.render(400)
    for (let w = 0; w < WEAPONS.length; w++) Ents.renderSquad(s, w, 0)
    for (const k in Ents.gunMesh) Ents.gunMesh[k].count = 1
    World.blood(0, -8, 1)
    this.renderer.compile(this.scene, this.cam)
    this.renderer.render(this.scene, this.cam)
    for (const k of z) if (k) Ents.removeZombie(k)
    Ents.removeCrate(c); Ents.removeCrate(b); Ents.removeGate(g); Ents.removeBoss()
    Bullets.clear(); FX.reset(); World.clearDecals()
  },

  // ---------------- layout ----------------
  resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight)
    const dpr = window.devicePixelRatio || 1
    const caps = Input.touchUI ? [Save.d.quality < 0 ? 1.75 : 1, 1.75, 2] : [1, 1.25, 2]
    this.basePR = Math.min(dpr, caps[this.quality])
    // Keep big screens affordable on integrated GPUs.
    const px = w * h * this.basePR * this.basePR, budget = Input.touchUI ? (Save.d.quality < 0 ? 1.12e6 : 1.6e6) : (this.quality === 2 ? 3.7e6 : 2.4e6)
    if (px > budget) this.basePR *= Math.sqrt(budget / px)
    // Scale only the extra retina samples, never halve a native-resolution scene.
    // Desktop may trade up to 20% resolution for a steady frame rate; phones keep at least 1 CSS pixel.
    this.minScale = Math.min(1, (Input.touchUI ? (w*h < 500000 ? 1.25 : 1) : .8) / this.basePR)
    this.dynScale = Math.max(this.minScale,this.dynScale)
    this.renderer.setPixelRatio(this.basePR * this.dynScale)
    this.renderer.setSize(w, h, false)
    const aspect = w / h, cam = this.cam
    cam.aspect = aspect
    // Portrait: a steeper view that fills the tall screen with the street and the horde.
    // Landscape: a lower view with the street centred and the buildings around it.
    const portrait = aspect < 0.9
    this.camBase = {y:18.6,z:21.2,ty:0,tz:-11.9,fov:39}
    cam.fov = this.camBase.fov
    const dist = Math.hypot(this.camBase.y, this.camBase.z), halfW = 6.55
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
    this.camBoss = U.damp(this.camBoss || 0, boss, 1.2, dt || 1)
    const tx = this.squadX * 0.12, sh = FX.shake * 0.35
    const menu = this.state === 'menu' || this.state === 'loading'
    if (menu) {
      // Street-level view of the horde.
      const a = this.clock * 0.18
      cam.position.set(Math.sin(a)*.065, 2.12, 2.6)
      // Raise the lead infected above the menu controls on short phones.
      const portrait=cam.aspect<=1
      const aimY=portrait ? U.clamp(1.3-750/innerHeight,-.2,.82) : 1.07
      cam.lookAt(portrait ? 3.8 : 0, aimY, -10)
      return
    }
    const foe=Ents.boss
    const finish=foe?.dying ? Math.sin(Math.PI*Math.min(1,foe.dying/2.2)) : 0
    const focus=finish*.24+(foe?.intro||0)*.12
    const y = (c.y + this.camBoss * 1.6) * k, z = (c.z + this.camBoss * 1.4) * k
    cam.position.set(tx + (Math.random() - 0.5) * sh, y + (Math.random() - 0.5) * sh, SQUAD_Z + z)
    if(focus){
      cam.position.x+=(foe.x-cam.position.x)*focus
      cam.position.y+=(6-cam.position.y)*focus
      cam.position.z+=(foe.z+10-cam.position.z)*focus
    }
    cam.lookAt(tx*.8+(foe?.x||0)*focus, c.ty+focus*3, SQUAD_Z + c.tz*k - this.camBoss * 2)
  },

  // ---------------- main loop ----------------
  loop(now) {
    requestAnimationFrame(t => this.loop(t))
    let dt = (now - this.last) / 1000
    this.last = now
    if (!(dt > 0)) return
    if (dt > 0.1) dt = 0.1
    this.clock += dt
    Chars.uTime.value = this.clock
    if (this.state === 'play') {
      // Allow sub-millisecond rAF jitter before scheduling another physics step.
      const n = Math.max(1, Math.ceil(dt * 60 - .04)), h = dt / n
      // Hit-stop: big moments freeze the action briefly in real time.
      const stop = this.hitStop > 0 ? .22 : 1
      this.hitStop = Math.max(0, (this.hitStop || 0) - dt)
      for (let i = 0; i < n; i++) this.step(h * this.slow * stop)
      this.trackFps(dt)
    } else if (this.state === 'menu') this.ambient(dt)
    else if (this.state === 'dead' || this.state === 'results') this.aftermath(dt)
    this.draw(dt)
  },

  draw(dt) {
    if (this.lost) return
    this.placeCamera(dt)
    Ents.renderZombies()
    Ents.renderSquad(this.state === 'menu' ? this.emptySquad : this.squad, this.run && this.state !== 'menu' ? this.run.wpn : Save.d.weaponLv, dt)
    Ents.renderBoss()
    for (const c of Ents.crates) Ents.addShadow(c.x, c.z, 1.9)
    Ents.flushShadows()
    Bullets.render()
    const h = this.renderer.getDrawingBufferSize(this._v2 || (this._v2 = new T.Vector2())).y
    FX.render(h / (2 * Math.tan(this.cam.fov * Math.PI / 360)))
    Tactics.scenery(this.run)
    Ops.draw(this.run)
    this.renderer.render(this.scene, this.cam)
    UI.draw(this, dt)
  },

  // Dynamic resolution: lower the render scale when frames are slow, raise it again when they recover.
  trackFps(dt) {
    if (window.__fixedRes) return
    this.fpsAcc += dt; this.fpsN++
    if (this.fpsAcc < 1) return
    const avg = this.fpsAcc / this.fpsN
    this.fpsAcc = 0; this.fpsN = 0
    if(Input.touchUI && Save.d.quality<0){
      if(avg>1/49)this.crowdRelief=5
      else if(avg<1/57 && this.crowdRelief)this.crowdRelief--
    }else this.crowdRelief=0
    let s = this.dynScale
    // Changing shadow shaders can stall WebGL. Queue that change for a break.
    if (Save.d.quality < 0 && (this.dynScale <= this.minScale || avg > 1/35) && avg > 1 / 44 && this.quality > 0) {
      if (++this.slowSecs >= 2)this.lowerAtBreak=true
    } else this.slowSecs = 0
    // Aim for a steady 60: trim resolution as soon as the average slips under about 57 fps.
    if (avg > 1 / 56.5) { s = Math.max(this.minScale, s * (avg>1/35 ? .82 : avg>1/50 ? .9 : .95)); this.fpsGood = 0 }
    else if (avg < 1 / 59) { if (++this.fpsGood >= 5 && s < 1) { s = Math.min(1, s * 1.05); this.fpsGood = 0 } }
    else this.fpsGood = 0
    if (s !== this.dynScale) { this.dynScale = s; this.renderer.setPixelRatio(this.basePR * s) }
  },

  // Menu backdrop: a restless foreground group with walkers moving through the mist.
  ambient(dt) {
    World.update(dt, this.clock)
    this.squadX = U.damp(this.squadX, 0, 3, dt)
    this.layoutSquad(dt)
    this.menuT -= dt
    if (this.menuT <= 0 && Ents.live.length < 24) { this.menuT = U.rand(1.2, 2.6); const z = Ents.spawnZombie(Math.random() < 0.2 ? 2 : 0, U.rand(-3.75, 5), -46, 1); if (z) z.speed = U.rand(0.7, 1.0) }
    for (let i = Ents.live.length - 1; i >= 0; i--) {
      const zb = Ents.live[i], t = ZTYPES[zb.type]
      if (zb.guard) {
        zb.animT += dt * (.76 + .11*zb.restPose)
      } else {
        zb.z += zb.speed * dt
        zb.animT += dt * zb.speed / (t.nat * zb.scale)
      }
      if (!zb.guard && zb.z > -12) Ents.removeZombie(zb)
    }
    Ents.updateDying(dt)
    FX.update(dt)
  },
  // After the level ends (dead or results): the scene keeps breathing.
  aftermath(dt) {
    World.update(dt, this.clock)
    this.layoutSquad(dt)
    Ents.updateDying(dt)
    for (const zb of Ents.live) { zb.flash = 0; zb.animT += dt * 0.5 }
    if (Ents.boss && Ents.boss.dying > 0) this.updateBoss(dt)
    FX.update(dt * (this.state === 'dead' ? 0.4 : 1))
  },

  // Campaign sectors 1 and 2 teach the threats before they hurt at full strength.
  early() { const r = this.run; return !r || r.raid || r.op ? 1 : r.n === 1 ? .4 : r.n === 2 ? .7 : 1 },
  // Free supply crate: refills three hours after each claim, from sector 3 on.
  chestReady() { return Save.d.level >= 3 && Date.now() / 60000 >= Save.d.chestAt },
  claimChest() {
    if (!this.chestReady()) return 0
    const d = Save.d, c = Math.round(40 + 15 * Math.min(d.level, 60))
    d.coins += c; d.chestAt = Math.floor(Date.now() / 60000) + 180; Save.write()
    return c
  },
  firstVisit() { return Save.d.plays === 0 && Save.d.level === 1 && !navigator.webdriver },

  // ---------------- states ----------------
  toMenu(first) {
    this.state = 'menu'
    this.applyPendingQuality()
    Districts.select((Save.d.level-1)%Campaign.sites.length,true)
    Portal.gameplay(false)
    Ents.clearAll(); Bullets.clear(); FX.reset(); World.clearDecals()
    Sound.setMusic('menu')
    this.rebuildSquad(Save.d.squad, 0, 'idle')
    this.squadX = 0; this.menuT = 0
    for (let i = 0; i < 5; i++) { const z = Ents.spawnZombie(0, U.rand(-3.75, 5), U.rand(-44, -22), 1); if (z) z.speed = U.rand(0.7, 1.0) }
    for (let i = 0; i < 15; i++) {
      const z = Ents.spawnZombie(i === 0 ? 2 : 0, i === 0 ? 1.45 : (i%5-2)*1.9, i === 0 ? -2.8 : -6-i*.72, 1)
      if (!z) continue
      z.guard = true
      z.restPose = i ? z.animT : .35
      z.yaw = -z.x*.16
      if (!i) {
        z.model = 4
        z.scale = 1.46
        z.sx = 1
        z.x = .92
        z.z = -.31
        z.animT = .2
        z.look.glow = .38
        z.look.seed = 3
        z.look.blood = .92
        z.look.c3 = rgb(0x282320)
        z.look.c0 = rgb(0x454a4b)
      }
    }
    UI.showMenu(first)
  },

  // A short UTC rotation. Encounters and supplies repeat throughout the day.
  raidDay() { return Math.floor(Date.now()/86400000) },
  raidLevel(day) {
    const L = this.makeLevel(3), random = U.rng(day*73+1)
    L.dur = 45
    L.ev = []
    L.hpMul = 1.12
    for (let wave=0; wave<15; wave++) {
      const center = random()*6-3
      for (let j=0; j<4+Math.floor(wave/3); j++) {
        const type = wave%4===3 && !j ? 2 : random() < .18 ? 3 : random()<.55 ? 1 : 0
        const x = U.clamp(center + (j%2?1:-1)*j*.9,-5,5)
        L.ev.push({t:wave*2.75+j*.14,k:'z',type,x,z:-19-random()*10})
      }
      if (wave%4===1) L.ev.push({t:wave*2.75,k:'crate',x:Math.sign(center)*3,z:-32,hits:9,reward:['damage','rate','heal','shooter'][Math.floor(wave/4)]})
      if (wave%5===2) {
        const side = random()<.5 ? -1 : 1
        L.ev.push({t:wave*2.75,k:'warning',side})
        for(let j=0;j<3;j++) L.ev.push({t:wave*2.75+1.7+j*.3,k:'z',type:1,x:side*5,z:-12-j})
      }
    }
    L.ev.sort((a,b)=>a.t-b.t)
    return L
  },
  raidScore() {
    const r=this.run
    return r.kills*100 + r.bestCombo*25 + (r.won ? 1000 : 0)
  },
  finishRaid(won) {
    const r=this.run, d=Save.d
    r.won=won
    r.score=this.raidScore()
    if(d.raidDay!==r.day){ d.raidDay=r.day; d.raidBest=0; d.raidClaimed=false }
    r.record=r.score>d.raidBest
    d.raidBest=Math.max(d.raidBest,r.score)
    r.total=won && !d.raidClaimed ? 75 : 0
    if(won) d.raidClaimed=true
    d.coins+=r.total
    Save.write()
    this.state='results'
    this.levelEnded()
    Portal.gameplay(false)
    if(won){ Sound.win(); Portal.happy() } else Sound.lose()
    Sound.setMusic('menu')
    Bullets.clear()
    UI.showResults(r)
  },

  start(n, raid=false, endless=false, sortie=null) {
    this.applyPendingQuality()
    Sound.unlock(); this.hitStop = 0
    n = n || Save.d.level
    Ents.clearAll(); Bullets.clear(); FX.reset(); World.clearDecals()
    const day = this.raidDay()
    this.L = sortie!==null ? {} : raid && !endless ? this.raidLevel(day) : this.makeLevel(n)
    if(!endless && sortie===null)Districts.select(raid ? day%Campaign.sites.length : this.L.site)
    this.t = 0; this.ev = 0; this.pending.length = 0; this.phase = 'waves'; this.slow = 1
    this.squadX = 0; this.groanT = 2
    this.run = { n, raid, day, boosts:0, charge: 35, boost: 0, beat: 0, alert: 0, coins: 0, kills: 0, wpn: Save.d.weaponLv, rateMul: ECON.rateMul(Save.d.rateLv), dmgMul: ECON.dmgMul(Save.d.dmgLv), revived: false, won: false, doubled: false, bossKilled: false, crates: 0, combo: 0, comboT: 0, bestCombo: 0, lost: 0, startN: 0 }
    if (raid) Object.assign(this.run,{wpn:2, rateMul:1.2, dmgMul:1.3})
    if(endless)Survival.init(this.run,this.L)
    if(sortie!==null)Field.setup(this.run,this.L,sortie)
    this.rebuildSquad(sortie!==null ? 7 : raid ? (endless?4:2) : Save.d.squad, raid ? 0 : Math.min(MAX_SQUAD-Save.d.squad,7+this.bonusRecruit), 'aim')
    if (!raid) {
      Tactics.setup(this.run)
      this.run.fieldWins=Field.count(Save.d.clearedOps)
      Campaign.apply(this.run)
      this.applyArmor()
      this.run.remaining=this.L.total
      this.run.rateMul *= 1.14
      this.run.rail = 0
      this.run.railLock = 0
      this.run.rewards = 0
      this.nextSupply()
    }
    this.run.blasts=[]
    this.run.startN = this.squad.length
    if (!raid) this.bonusRecruit = 0
    Input.reset(); Input.moved = 0
    Save.d.plays++; Save.write()
    this.state = 'play'
    this.resize()
    UI.showHud(this.L)
    if(this.run.op)UI.banner(this.run.op.name.toUpperCase(),'#a9f3ff',1)
    else if(endless)UI.banner('SURVIVAL','#ffd69b',1.2)
    else if(raid) UI.banner('45 SECOND BATTLE', '#ffffff', 1.3)
    else if(n>1) UI.banner(Campaign.site(n).name.toUpperCase(),Campaign.site(n).accent,1.35)
    Sound.setMusic('play')
    Portal.gameplay(true)
    this.firstCrate = null; this.firstGate = null; this.hintT = 0
    if(this.run.op)UI.hint(this.run.op.tip,false,4)
    else if (!(Save.d.tut & 1)) UI.hint(Input.touchUI ? 'Drag to move' : 'Drag or use A / D to move', true)
  },

  applyArmor(){
    if(this.run.armor)for(const s of this.squad)s.hp=s.max=Math.round(s.max*1.2)
  },
  togglePause() {
    if (this.state === 'play') this.pause()
    else if (this.state === 'paused' && UI.current === 'pause') this.resume()
  },
  pause() {
    if (this.state !== 'play') return
    this.state = 'paused'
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
    if(this.run?.endless && this.state==='paused'){Survival.finish();return}
    // Coins from kills are kept when leaving a level early.
    if (this.run && !this.run.raid && !this.run.won) { Save.d.coins += this.run.coins; Save.d.kills += this.run.kills; Ops.settle(this.run); Save.write() }
    this.levelEnded(); this.toMenu()
  },
  levelEnded() { Portal.levelsThisVisit++ },

  // ---------------- squad ----------------
  rebuildSquad(perm, temp, pose) {
    this.squad.length = 0
    for (let i = 0; i < perm; i++) this.squad.push(Ents.makeSoldier(i, false))
    for (let i = 0; i < temp; i++) this.squad.push(Ents.makeSoldier(perm + i, true))
    for (const s of this.squad) s.pose = pose || 'aim'
    this.layoutSquad(0, true)
  },
  addTemp(k) {
    let added = 0
    for (let i = 0; i < k; i++) {
      if (this.aliveCount() >= MAX_SQUAD) break
      const s = Ents.makeSoldier(this.squad.length, true)
      s.hp = s.max = 70 // temporary gunners are a little more fragile
      s.x = this.squadX; s.z = SQUAD_Z + 4
      this.squad.push(s); added++
      FX.heal(s.x, s.z)
    }
    this.layoutSquad(0)
    return added
  },
  aliveCount() { let n = 0; for (const s of this.squad) if (s.alive) n++; return n },
  // Formation: rows of three (four with ten gunners), front row on the line, the rest behind.
  layoutSquad(dt, snap) {
    const alive = this._alive || (this._alive = [])
    alive.length = 0
    for (const s of this.squad) if (s.alive) alive.push(s)
    const n = alive.length, shape=this.run?.raid?0:Save.d.formation
    const per=Tactics.columns(n,shape)
    this.squadHalf = (Math.min(n, per) - 1) / 2 * 1.1 + 0.5
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / per), inRow = Math.min(per, n - row * per), col = i - row * per
      const s = alive[i]
      s.ox = (col - (inRow - 1) / 2) * 1.09 + (row % 2 ? .12 : 0); s.oz = row * .95
      const tx = this.squadX + s.ox, tz = SQUAD_Z + s.oz
      s.striding = !snap && Math.abs(tx-s.x) > .065
      if (s.striding) s.stride = (s.stride || 0) + dt*Chars.clipLen('strafe')*2.35
      if (snap) { s.x = tx; s.z = tz } else { s.x = U.damp(s.x, tx, 16, dt); s.z = U.damp(s.z, tz, 10, dt) }
      // Muzzle follows the gunner; the exact offset comes from the drawn gun (Ents.renderSquad).
      s.mx = s.x + s.mdx; s.my = s.mdy; s.mz = s.z + s.mdz
      s.recoil = Math.max(0, s.recoil - dt * 7)
      s.hurtT = Math.max(0, s.hurtT - dt)
      s.shootT += dt; s.animT += dt
    }
    // Fallen soldiers play their fall, then sink away.
    for (let i = this.squad.length - 1; i >= 0; i--) {
      const s = this.squad[i]
      if (s.alive) continue
      s.dieT += dt
      if (s.dieT > 2.6) this.squad.splice(i, 1)
    }
  },
  damageSoldier(s, d) {
    if (!s.alive) return
    if(this.run.shieldUntil>this.t)return
    if(this.run && !this.run.raid)this.run.hitsTaken+=d
    s.hp -= d; s.hurtT = 0.3
    Sound.hurt()
    FX.shake = Math.max(FX.shake, 0.2)
    for (let k = 0; k < 3; k++) FX.add(FX.smoke, s.x, 1.3, s.z - .2, U.rand(-1.3, 1.3), U.rand(.5, 1.8), U.rand(-1.5, .4), .35, .2, .55, 0xb9aa96, 0x6d655c, -3, 1, .7)
    UI.floatText('-' + Math.round(d), s.x, 2.4, s.z, '#ff5a4a', 0.9)
    UI.hurtFlash()
    if (s.hp <= 0) {
      s.hp = 0; s.alive = false; s.dieT = 0
      this.run.lost++
      Sound.fall()
      this.layoutSquad(0)
      if (!this.aliveCount()) this.lose()
      else if(!this.run.raid && this.aliveCount()===1 && !this.run.lastStand){
        this.run.lastStand=true
        this.run.shieldUntil=Math.max(this.run.shieldUntil||0,this.t+3)
        this.run.charge=100
        UI.banner('LAST STAND','#ffe697',1)
      }
    }
  },
  nearestSoldier(x, z) {
    let best = null, bd = 1e9
    for (const s of this.squad) if (s.alive) { const d = (s.x - x) ** 2 + (s.z - z) ** 2 * 0.5; if (d < bd) { bd = d; best = s } }
    return best
  },

  // ---------------- levels ----------------
  makeLevel(n) {
    const r = U.rng(n * 9301 + 49297), R = (a, b) => a + r() * (b - a)
    const dur = n === 1 ? 40 : Math.min(46 + n * 2.5, 66)
    // Gentle for the first tour, then steeper so permanent upgrades keep mattering.
    const hpMul = Math.pow(1.09,Math.min(5,n-1))*Math.pow(1.105,U.clamp(n-6,0,44))
    const ev = []
    // Put the whole finite formation on the bridge. The rear ranks use the same
    // simulation as the front ranks, so there is no scenery crowd to fade out.
    const total=Math.min(Ents.zMax,300+20*(n-1))
    // Nine abreast with loose, uneven ranks so every body reads on its own.
    const per=9, rows=Math.ceil(total/per), site=(n-1)%Campaign.sites.length
    // Different front lines create gaps to exploit without adding extra enemies.
    const depth=[j=>0,j=>j<5?0:3,j=>Math.abs(4.5-j)*.85,
      j=>j>=3 && j<=6?3.5:0,j=>j%3===1?0:2.4][site]
    const flanks=[.37,.72].map((fraction,i)=>({
      row:Math.floor(rows*(i ? .87 : .51)),side:r()<.5?-1:1,at:dur*fraction
    }))
    for(let row=0;row<rows;row++)for(let j=0;j<per && row*per+j<total;j++){
      const flank=flanks.find(f=>row>=f.row && row<f.row+Math.min(5,1+n) && j===(f.side<0?0:per-1))
      const runner=!flank && row>=15 && r()<Math.min(.25,.04*n)
      // One specialist every few ranks, with a new lane sequence each tour.
      const special=row%(n>5?3:4)===1 && j===1+(row*3+n)%7
      const heavy=!special && site===3 && row%9===5 && j===(row%2?2:6)
      ev.push({t:0,k:'z',special,type:heavy?2:0,x:-3.78+j*.945+R(-.34,.34),
        z:-10.2-row*1.42+R(-.62,.62)-(j>=7?2.15:0)-depth(j*10/per),
        rushAt:flank?flank.at+(row-flank.row)*.42:runner?R(4,dur*.64):0,
        rushSide:flank?.side, rushType:flank && n>4?3:1})
    }
    for(const f of flanks)ev.push({t:f.at-1.7,k:'warning',side:f.side})
    const cargo=[['grenade','weapon','rate'],['weapon','grenade','shooter'],
      ['rate','grenade','damage'],['grenade','grenade','weapon'],['damage','weapon','grenade']][site]
    for(let i=0;i<3;i++)ev.push({t:i*dur/3,k:'crate',x:4.34,z:i?-13:-5.85,
      hits:Math.ceil((268+Math.min(250,(n-1)*14))*(site===1 ? .75 : 1)),reward:cargo[i]})
    ev.sort((a, b) => a.t - b.t)
    return {
      n, site, dur, ev, total, hpMul, bossHp: Math.round(340*Math.pow(1.16,Math.min(n-1,5))*Math.pow(1.15,U.clamp(n-6,0,44))), spdMul: Math.min(1.18,.8+.035*n)*(site===2 ? .85 : 1),
      bossName: Encounters.roster[site].boss,
      throwGap: Math.max(2.2, 5 - 0.2 * n),
    }
  },

  // ---------------- simulation ----------------
  nextSupply(){
    const run=this.run, gun=run.wpn
    // Keep permanent upgrades. A full squad or a maxed weapon gets a useful alternative.
    const next=gun<LAST_WEAPON?Math.max(2,gun+1):null
    const supplies=[
      next ? {name:WEAPONS[next].name, gun:next, hits:next===2?20:35+(next-3)*4} : {name:'Power +15%',icon:'damage',hits:48},
      this.aliveCount()<MAX_SQUAD ? {name:'+2 Soldiers',icon:'shooter',hits:30} : {name:'Heal',icon:'heal',hits:30},
      {name:'Rate +10%',icon:'rate',hits:40},
      {name:'Medkit',icon:'heal',hits:24}
    ]
    run.supply=supplies[run.rewards%4]
  },
  hitSupply(x){
    const r=this.run, item=r.supply
    if (!item || r.railLock || r.bossKilled) return
    FX.spark(x,1.45,-4.7,0x75efff)
    Sound.rail(++r.rail/item.hits)
    if(r.rail<item.hits)return
    let label=item.name.toUpperCase()
    if(item.gun && r.wpn<item.gun){
      r.wpn=item.gun
      Sound.rack()
      // A new gun is an event: flash, kick and an opening volley from the whole squad.
      label='NEW GUN · '+WEAPONS[item.gun].name.toUpperCase()
      World.flash=1.6; FX.shake=Math.max(FX.shake,.32); this.hitStop=.16
      for(const s of this.squad){s.fireT=0; if(s.alive)FX.heal(s.x,s.z)}
    }else if(item.icon==='shooter' && this.addTemp(2)){
      label='SQUAD GROWS!'
    }else if(item.icon==='heal'){
      this.healAll()
      label='SQUAD HEALED'
    }else if(item.icon==='rate'){
      r.rateMul*=1.1
    }else{
      r.dmgMul*=1.15
      label='POWER +15%'
    }
    FX.pop(-5.8,2,-4.9,0x65faff)
    if(label.startsWith('NEW GUN'))UI.banner(label,'#88faff',1.1)
    else UI.note(label,'#88faff')
    Sound.pickup()
    r.rail=0
    r.railLock=.75
    r.rewards++
    this.nextSupply()
  },
  overdrive() {
    const r = this.run
    if (!Input.enabled || this.state !== 'play' || r.bossKilled || r.charge < 100 || r.boost > 0) return
    r.boost = 4+(r.extraBoost||0)+(!r.raid && this.L.site===4 ? 2 : 0)
    r.boosts++
    r.notified = false
    r.charge = 0
    Sound.rack()
    const counter=!r.raid && Ents.boss && Ents.rocks.some(a=>a.dur-a.t<.65)
    if(counter){
      for(const a of Ents.rocks.slice()){
        const p=a.m.position
        FX.debris(p.x,p.y,p.z,7,[0x735847,0xbba285],5,.12)
        Ents.removeRock(a)
      }
      Ents.boss.burst=0;r.coins+=5;Sound.plate()
    }
    UI.note(counter?'BLOCKED  +5':'BOOST', '#99f6ff')
    for (const s of this.squad) if (s.alive) s.fireT = 0
  },

  step(h) {
    if (this.state !== 'play') return
    const L = this.L, run = this.run
    this.t += h
    if(run.endless)Survival.advance(run,L)
    if (run.raid && !run.op && this.t >= L.dur) { this.finishRaid(true); return }
    World.update(h, this.clock)

    // Timeline.
    while (this.phase === 'waves' && this.ev < L.ev.length && L.ev[this.ev].t <= this.t) {
      const e = L.ev[this.ev++]
      if (e.k === 'z') this.pending.push(e)
      else if (e.k === 'warning') {
        if(!run.raid && !Ents.live.some(z=>z.rushAt>=e.t && z.rushSide===e.side))continue
        run.alert = e.side
        run.alertEnd = this.t + 1.7
        Sound.signal(e.side)
        World.flash = 1.8
      }
      else if (e.k === 'crate') { const c = Ents.makeCrate(e.x, e.z, e.reward, e.hits); Ops.cargo(run,c); if (!this.firstCrate) this.firstCrate = c }
      else if (e.k === 'gate') { const g = Ents.makeGate(-56, e.left, e.right); if (!this.firstGate) this.firstGate = g }
    }
    while (this.pending.length) {
      const e = this.pending[0]
      const zb = Ents.spawnZombie(e.type, e.x, e.z ?? (-36 - Math.random() * 5), L.hpMul)
      if (!zb) break
      zb.speed = run.raid ? ZTYPES[e.type].speed*1.12 : zb.speed*L.spdMul
      if(run.op)Field.spawn(run.op,zb,e)
      if(run.endless){
        zb.speed*=L.spdMul
        if(e.special)Encounters.prepare(zb,L.site)
        zb.dmg*=.72+Math.min(1.6,run.waves*.085)
      }
      if (!run.raid) {
        zb.dmg *= Math.min(1,.33+L.n*.05)
        zb.coin = Math.random()<.17 ? 1 : 0
        zb.speed *= .81; zb.scale*=1.055
        zb.rushAt=e.rushAt; zb.rushType=e.rushType; zb.rushSide=e.rushSide
        if (!e.type) zb.hp=zb.max=2.5*L.hpMul
        if(e.special){zb.rushAt=0;Encounters.prepare(zb,L.site)}
      }
      this.pending.shift()
    }

    // Squad movement.
    const dx = Input.consume(h, this.worldPerPx)
    const lim = World.LANE - (this.squadHalf || 0.4)
    if (window.__bot) window.__bot(h) // automated tests only
    this.squadX = U.clamp(this.squadX + dx, -lim, lim)
    if(Math.abs(this.squadX)>.65)run.moved=true
    this.layoutSquad(h)
    if (!run.raid) run.railLock = Math.max(0,run.railLock-h)

    if(run.op){Field.update(run,h);if(this.state!=='play')return}
    if(run.fieldWins>=2)Field.campaign(run)

    // Shooting.
    run.boost = Math.max(0, run.boost-h)
    if (!run.boost && !run.bossKilled) run.charge = Math.min(100, run.charge + h*(run.endless && run.week%3===0?6:4))
    if (this.phase!=='inbound' && run.charge === 100 && !run.notified) {
      run.notified = true
      Sound.rack()
      if (!UI.hintText && !run.taught && (run.raid || run.n <= 2)) {
        run.taught = true
        UI.hint(Input.touchUI ? 'Tap Boost for rapid fire' : 'Space for rapid fire', false, 2.5)
      }
    }
    const W = WEAPONS[run.wpn], interval = W.rate / run.rateMul / (run.doubleUntil>this.t ? 2 : run.boost ? 1.85 : 1)
    let fired = 0
    for (const s of this.squad) {
      // Hold fire while the horde is gone or the boss is already falling.
      if (!s.alive || this.phase==='inbound' || run.bossKilled) continue
      s.fireT -= h
      while (s.fireT <= 0) { Bullets.fire(s, run.wpn, run.dmgMul); s.fireT += interval * W.cycle[s.round=(s.round+1)%4]; fired++ }
    }
    if (fired) {
      Sound.shot(W.snd, fired, this.squadX, W.pitch,W.tone)
      World.muzzle(this.squadX, W.recoil, run.boost)
      FX.shake = Math.max(FX.shake, (run.boost?.088:.048)*W.recoil)
    }

    if(!run.raid || run.endless)Tactics.update(run,L)
    if(this.state!=='play')return
    this.updateZombies(h)
    if (this.state !== "play") return
    // A gun barrel can extend past a flanking attacker. Clear that blind spot
    // with a short, automatic rifle-butt strike, once per gunner per cooldown.
    for (const s of this.squad) {
      if (!s.alive || this.t < (s.bashAt || 0)) continue
      const z = Ents.live.find(z => (z.x-s.x)**2 + (z.z-s.z)**2 < (z.r+1.02)**2)
      if (!z) continue
      s.bashAt = this.t + 1.75
      s.recoil = 1
      z.state = 'walk'
      z.z = Math.min(z.z, s.z-1)
      this.hitZombie(z, 2.3*run.dmgMul, 2.6, null)
      Sound.attack()
    }
    Ents.updateDying(h)
    Grid.build(Ents.live)
    this.sepFlip = !this.sepFlip
    if (this.sepFlip) this.separate()
    // Crowd pressure can move walkers, attackers and runners after steering.
    if(!run.raid)for(const z of Ents.live)Ents.keepOffRail(z)
    Bullets.update(h, this)
    this.updateBlasts(h)
    this.updateCrates(h)
    this.updateGates(h)
    if(!run.raid && this.phase==='waves'){
      run.remaining=Ents.live.length+this.pending.length
      if(!run.remaining){
        // Let the final death play out. The warning and pause use simulation time.
        run.ground.length=0
        if(run.options){
          if(run.moved || run.n===1)Tactics.choose(0)
          else {run.options=null;U.$('#fieldPick').hidden=true}
        }
        this.phase='inbound'
        for(const r of Ents.rocks.slice())Ents.removeRock(r)
        run.alert=0
        run.alertEnd=this.t+1.7
        UI.hint(null)
        UI.note('HORDE CLEARED','#8df3ff',1.4)
        Sound.signal(0)
      }
    }else if(this.phase==='inbound' && this.t>=run.alertEnd)this.startBoss()
    if (Ents.boss) this.updateBoss(h)
    this.updateRocks(h)
    if(this.state!=='play')return
    FX.update(h)
    if(!run.op)this.tutorial(h)
    if (run.comboT > 0) { run.comboT -= h; if (run.comboT <= 0) { run.combo = 0; UI.combo(0) } }
    run.beat -= h
    if (run.beat <= 0 && !run.bossKilled) {
      const danger = Ents.live.some(z => z.z > -6) || Ents.rocks.length
      if (danger || run.alertEnd > this.t) Sound.heartbeat()
      run.beat = danger ? .52 : .86
    }
    this.groanT -= h
    if (this.groanT <= 0) {
      let nearest = null
      for (const z of Ents.live) if (!nearest || z.z > nearest.z) nearest = z
      const close = nearest && nearest.z > -10
      this.groanT = close ? U.rand(.85,1.6) : U.rand(1.6,3.2)
      if (nearest) Sound.groan(!close, U.clamp((nearest.x-this.squadX)*.2,-.85,.85))
    }
  },

  updateZombies(h) {
    const steerBlend=1-Math.exp(-5*h), turnBlend=1-Math.exp(-8*h)
    const stride=6.283/Chars.clips.shamble.dur
    const live = Ents.live
    for (let i = live.length - 1; i >= 0; i--) {
      const zb = live[i]
      if(zb.rushAt && this.t>=zb.rushAt && zb.state==='walk'){
        const type=ZTYPES[zb.rushType]
        zb.type=zb.rushType;zb.rushAt=0;zb.limp=false
        zb.speed=type.speed*this.L.spdMul*(zb.pack?1.32:1)
        zb.steer=type.steer
      }
      if(zb.shell && Field.breach(zb,h))continue
      Ents.impulseStep(zb,h)
      if(zb.variant>=0 && Encounters.advance(zb,h))continue
      const T0=ZTYPES[zb.type]
      zb.flash = Math.max(0, zb.flash - h)
      if (zb.state === 'attack') {
        const s = zb.target
        if (!s || !s.alive) { zb.state = 'walk'; zb.target = null; continue }
        const dx = s.x - zb.x, dz = s.z - zb.z, d = Math.hypot(dx, dz) || 0.01
        const turn=Math.atan2(dx,dz)-zb.yaw
        zb.yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-10*h))
        // Stay at arm's length; follow if the gunner slides away.
        const want = zb.r + 0.5
        if (d > want) { const m = Math.min(d - want, zb.speed * h); zb.x += dx / d * m; zb.z += dz / d * m }
        zb.atkT += h * SCRATCH_LEN / T0.atk
        if (!zb.hitDone && zb.atkT >= SCRATCH_HIT) {
          zb.hitDone = true
          if(zb.variant===1){
            for(const unit of this.squad)if(unit.alive && Math.hypot(unit.x-zb.x,unit.z-zb.z)<2.15)this.damageSoldier(unit,zb.dmg*this.early())
            Sound.attack()
          }else if (d < zb.r + 1.0) { this.damageSoldier(s, zb.dmg*this.early()); Sound.attack() }
        }
        if (zb.atkT >= SCRATCH_LEN) { zb.atkT -= SCRATCH_LEN; zb.hitDone = false; if (d > zb.r + 1.4) zb.state = 'walk' }
        continue
      }
      // Walking: straight down the street, then homing in on the nearest gunner.
      // Lurch forward on the planted foot. Animation and translation share the same rate.
      const v = zb.speed * (zb.type === 0 ? 1 + (zb.limp?.12:.045)*Math.sin(zb.animT*stride) : 1)
      let dirx = 0, dirz = 1
      const s = !zb.escort && zb.z > -10 && this.nearestSoldier(zb.x, zb.z)
      if (s) {
        const dx = s.x - zb.x, dz = s.z - zb.z, d = Math.hypot(dx, dz) || 0.01
        if (d < zb.r + 0.55) { zb.state = 'attack'; zb.target = s; zb.atkT = 0; zb.hitDone = false; continue }
        dirx = U.clamp(dx / d, -zb.steer / v, zb.steer / v); dirz = Math.sqrt(Math.max(0.05, 1 - dirx * dirx)) * Math.sign(dz || 1)
      } else dirx = .06*Math.sin(zb.animT*1.6)
      if(zb.escort){
        if(zb.z> -4.5)zb.escort=false
        else{
          dirx=U.clamp((this.run.op.x-zb.x)*.44,-.68,.68)
          dirz=Math.sqrt(1-dirx*dirx)
        }
      }
      if(zb.dash>0){
        if(zb.variant===4 && zb.dash>.55)dirx=zb.side*(zb.dash>1.02 ? .77 : -.74)
        else if(zb.variant===0)dirx=U.clamp((zb.aimX-zb.x)/Math.max(1,-zb.z),-.62,.62)
        dirz=Math.sqrt(Math.max(.05,1-dirx*dirx))
      }
      // Approach the open side of a container instead of marching through it.
      for(const c of Ents.crates){
        const gap=c.z-5.88-zb.z
        const inside=Math.abs(zb.x-c.x)<c.r+zb.r
        if(!inside || gap>4 || zb.z>c.z || c.fade)continue
        const side=c.x>=0?-1:1
        const steer=U.clamp((4-gap)*.35,0,.94)
        dirx=U.lerp(dirx,side,steer)
        dirz=Math.min(dirz,Math.sqrt(1-dirx*dirx))
        if(gap<zb.r)dirz=Math.min(dirz,.18)
      }
      if(!this.run.raid && zb.x<-3.4 && zb.z<Bridge.railFront){
        const gap=zb.x-Bridge.railEdge-Ents.railRadius(zb)
        // Ease into a path parallel to the rail before reaching the boundary.
        dirx=Math.max(dirx,U.clamp((.12-gap)*.65,-1,.16))
        dirz=Math.sqrt(Math.max(.05,1-dirx*dirx))
      }
      zb.vx += (dirx*v-zb.vx)*steerBlend
      zb.x = U.clamp(zb.x + zb.vx * h, -5.6, 5.6)
      zb.z += dirz * v * h
      const turn=Math.atan2(zb.vx,dirz*v)-zb.yaw
      zb.yaw+=(Math.abs(turn)<=Math.PI?turn:Math.atan2(Math.sin(turn),Math.cos(turn)))*turnBlend
      zb.animT += h * Math.sqrt(zb.vx*zb.vx+dirz*dirz*v*v)/(T0.nat*zb.scale)
      zb.groanT -= h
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
      const dx = q.x - p.x, dz = q.z - p.z, rr = (p.r + q.r) * 0.8
      if (Math.abs(dx)>=rr || dx * dx + dz * dz >= rr * rr) return
      const d = Math.sqrt(dx * dx + dz * dz) || 0.01, o = (rr - d) * 0.3
      const nx = d > 0.02 ? dx / d : (Math.random() - 0.5), nz = d > 0.02 ? dz / d : 0
      // Attackers hold their ground; the ones behind flow around them.
      const pa = p.state === 'attack' ? 0.2 : 1, qa = q.state === 'attack' ? 0.2 : 1
      p.x -= nx * o * pa; q.x += nx * o * qa; p.z -= nz * o * 0.6 * pa; q.z += nz * o * 0.6 * qa
    }
  },

  hitZombie(zb, dmg, knock, w, lateral=0) {
    if (!zb.alive) return
    if(zb.shell){
      if(zb.flash<=0){FX.spark(zb.x,1.8,zb.z,0xffd97a);Sound.plate();zb.flash=.12}
      return
    }
    const fatal=dmg>=zb.hp && !zb.armor
    if(fatal && w!=null){
      // Preserve the shot direction into the fall and vary how the body turns.
      zb.pushX=U.clamp(zb.pushX+lateral*(2+knock*6),-5,5)
      zb.pushZ-=knock*6
      FX.add(FX.smoke,zb.x,1.35*zb.scale,zb.z,lateral*3,1.6,-3,.3,.19,.48,0x761814,0x300709,-8,1,.9)
    }
    if(zb.variant>=0 || zb.pack)knock*=.16
    if(zb.armored && zb.hp<=zb.max*.72){
      zb.armor=zb.armored=false;Sound.plate()
      FX.debris(zb.x,1.6,zb.z,4,[0x36404a,0x8497aa],3,.09)
    }
    if(zb.armor){knock=0;dmg*=.7;FX.spark(zb.x,1.7,zb.z,0xffbd3a)}
    zb.hp -= dmg; zb.flash = 0.11
    if (zb.state !== 'attack') zb.pushZ=Math.max(-8,zb.pushZ-knock*(zb.type===2?1.5:5))
    zb.acc += dmg
    if (this.clock - zb.numT > 0.3 || zb.hp <= 0) { UI.dmgNum(zb.acc, zb.x, 2.0 * zb.scale, zb.z); zb.acc = 0; zb.numT = this.clock }
    if (Math.random() < 0.6) FX.blood(zb.x, 1.25 * zb.scale, zb.z + 0.3, 2)
    Sound.hit()
    if (zb.hp <= 0) {
      if(!this.run.raid && w!=null)this.run.xp[w]++
      this.killZombie(zb)
    }
  },
  killZombie(zb, noCoin, blast=false) {
    Ents.killZombieBody(zb)
    if(zb.variant===3 && !blast && !noCoin){
      this.run.blasts.push({x:zb.x,z:zb.z,r:2.65,travel:0})
      FX.explosion(zb.x,1,zb.z,.85)
      Sound.explode(false)
    }
    if(!blast)FX.burst(zb.x, zb.z, zb.type)
    World.blood(zb.x + U.rand(-0.3, 0.3), zb.z - 0.4, zb.type === 2 ? 2.4 : 1.5)
    Sound.kill()
    if (noCoin) return
    const run = this.run
    if (!run.boost) run.charge = Math.min(100, run.charge + 5)
    if(run.op)Field.killed(run.op,zb)
    if(run.endless && zb.variant>=0)run.elites++
    run.kills++; run.coins += zb.coin
    run.combo++; run.comboT = 1.6
    if (run.combo > run.bestCombo) run.bestCombo = run.combo
    UI.combo(run.combo)
    // Beating the saved best streak is announced once per run.
    if (!run.raid && !run.streakRecord && Save.d.bestCombo >= 40 && run.combo === Save.d.bestCombo + 1) {
      run.streakRecord = true
      UI.note('NEW RECORD STREAK!', '#ffe36a', 1.6); Sound.combo(60)
    }
    if (run.combo % 30 === 0 && !run.raid) {
      // Coins every 30 kills; the banner only at milestones so event callouts stay readable.
      const b = Math.min(6,run.combo / 15); run.coins += b
      if (run.combo === 60 || run.combo % 150 === 0) { UI.note(run.combo + ' KILL STREAK', '#ffd23a'); Sound.combo(run.combo) }
    }
    if (!run.raid && zb.coin && (zb.type === 2 || Math.random() < 0.08)) UI.floatText('+' + zb.coin, zb.x, 2.4 * zb.scale, zb.z, '#ffd23a', 1, true)
    if (zb.type === 2) { FX.coins(zb.x, 1.5, zb.z, 6); Sound.coin() }
  },

  updateCrates(h) {
    for (let i = Ents.crates.length - 1; i >= 0; i--) {
      const c = Ents.crates[i]
      c.punch = Math.max(0, c.punch - h * 6); c.flash = Math.max(0, c.flash - h * 8)
      const sp = this.run.raid ? ROLL_SPEED : c.z < -6 ? 2.8 : .48
      c.z += sp * h; c.dist += sp * h
      if (c.z > SQUAD_Z - 1.4) c.fade = Math.min(1, c.fade + h * 4)
      Ents.placeCrate(c)
      if (c.fade >= 1) {
        // Rolled past the line without being opened: it smashes and the reward is lost.
        Sound.crate()
        UI.floatText('MISSED', c.x, 1.6, c.z, '#c8c0d0', 0.9)
        Ents.removeCrate(c)
      }
    }
  },
  hitCrate(c, amt, x, z) {
    c.hits -= amt*(this.run.raid ? 1 : 10); c.punch = 1; c.flash = 1
    Sound.crate()
    if (Math.random() < 0.4) FX.spark(x === undefined ? c.x : x, 1, c.z + 0.12, 0xffe0a0)
    if (c.hits <= 0 && c.alive) this.openCrate(c)
  },
  openCrate(c) {
    const run = this.run, rw = c.reward
    Ents.removeCrate(c)
    run.crates++
    Ops.reward(c,run)
    if(rw!=='grenade'){
      FX.breakSteel(c.x,c.z-2.9,false)
      Sound.pickup()
    }
    let text = ''
    if (rw === 'weapon') {
      if (run.wpn < LAST_WEAPON) { run.wpn++; text = WEAPONS[run.wpn].name.toUpperCase() + '!'; Sound.rack(); for (const s of this.squad) s.fireT = 0.25 }
      else { run.dmgMul *= 1.25; text = 'DAMAGE +25%' }
      // A red weapon crate can overtake the displayed weapon. Keep accumulated hits.
      if(run.supply?.gun<=run.wpn)this.nextSupply()
    } else if (rw === 'rate') { run.rateMul *= 1.2; text = 'FIRE RATE +20%' }
    else if (rw === 'damage') { run.dmgMul *= 1.25; text = 'DAMAGE +25%' }
    else if (rw === 'shooter') { text = this.addTemp(1) ? '+1 SOLDIER' : 'SQUAD FULL: HEALED'; if (text[0] === 'S') this.healAll() }
    else if (rw === 'heal') { this.healAll(); text = 'SQUAD HEALED' }
    else if (rw === 'grenade') { this.grenade(c.x,c.z-2.9,run.raid?5.5:this.L.site===3?13:10) }
    if(text)UI.note(text, REWARDS[rw].color, 1.5)
    if (this.firstCrate === c && UI.hintText==='crate') { Save.d.tut |= 2; UI.hint(null) }
  },
  healAll() { for (const s of this.squad) if (s.alive) { s.hp = s.max; FX.heal(s.x, s.z) } },
  grenade(x,z,r){
    this.run.blasts.push({x,z,r,travel:0,chain:{kills:0,left:3}})
    FX.breakSteel(x,z,true)
    Sound.explode(true)
  },
  updateBlasts(h){
    const waves=this.run.blasts
    for(let j=waves.length-1;j>=0;j--){
      const wave=waves[j], {x,z,r}=wave
      const prev=wave.travel
      wave.travel=Math.min(r,prev+h*32)
      for(let i=Ents.live.length-1;i>=0;i--){
        const unit=Ents.live[i], dx=unit.x-x, dz=unit.z-z
        if(Math.abs(dx)>wave.travel || Math.abs(dz)>wave.travel)continue
        const dist=Math.sqrt(dx*dx+dz*dz)
        if(dist>wave.travel || (dist<=prev && prev>0))continue
        const strength=1-dist/r
        const impulse=(3+10*strength)/Math.max(.1,dist)
        unit.pushX=dx*impulse
        unit.pushZ=dz*impulse
        if(unit.type===2)this.hitZombie(unit,unit.max*.6,0,null)
        else this.killZombie(unit,false,true)
        if(!unit.alive && wave.chain){
          const chain=wave.chain
          chain.kills++
          this.run.chainBest=Math.max(this.run.chainBest||0,chain.kills)
          if(chain.left && (chain.kills%9===0 || unit.variant===3)){
            chain.left--
            waves.push({x:unit.x,z:unit.z,r:3.2,travel:0,chain})
            FX.explosion(unit.x,1,unit.z,.8)
            Sound.explode(false)
          }
          if(chain.kills%20===0)UI.floatText(chain.kills+' BLAST KILLS',x,3,z,'#ffd986',1.15)
          if(chain.kills===12){this.hitStop=Math.max(this.hitStop||0,.12);FX.shake=Math.max(FX.shake,.4)}
        }
      }
      const b=Ents.boss
      if(b && !wave.hitBoss && Math.hypot(b.x-x,b.z-z)<=wave.travel+b.r){
        wave.hitBoss=true
        this.hitBoss(b.max*.06,0,b.x,2,b.z)
      }
      if(wave.travel>=r)waves.splice(j,1)
    }
  },

  updateGates(h) {
    for (let i = Ents.gates.length - 1; i >= 0; i--) {
      const g = Ents.gates[i]
      g.z += ROLL_SPEED * h; g.grp.position.z = g.z
      for (const hf of g.halves) {
        hf.flash = Math.max(0, (hf.flash || 0) - h * 5)
        if (!hf.used) hf.panel.material.opacity = 0.82 + hf.flash * 0.18
        hf.panel.scale.y = 1 + hf.flash * 0.05
      }
      // Passing over the squad: a "+N" half recruits gunners for this level.
      if (!g.passed && g.z > SQUAD_Z - 0.2) {
        g.passed = true
        for (const hf of g.halves) {
          if (this.squadX < hf.x0 || this.squadX > hf.x1) continue
          if (hf.opt.kind === 'add') {
            const k = this.addTemp(hf.opt.v)
            Sound.gate(); Sound.pickup()
            UI.note(k ? '+' + k + (k > 1 ? ' SOLDIERS' : ' SOLDIER') : 'SQUAD FULL', '#16c98a', 1.5)
          } else Sound.gate()
          hf.used = true; hf.panel.material.opacity = 0.3
        }
        if (this.firstGate === g && !(Save.d.tut & 4)) { Save.d.tut |= 4; UI.hint(null) }
      }
      if (g.z > SQUAD_Z + 3.5) Ents.removeGate(g)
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
    // A bigger squad meets a tougher boss, so the fight always lasts.
    const rifle=WEAPONS[this.run.wpn]
    const dps=this.aliveCount()*rifle.dmg*this.run.dmgMul*this.run.rateMul/ rifle.rate
    const hp=Math.round(Math.max(L.bossHp*(.62+.11*this.aliveCount()),dps*(L.n===1?8:10)))
    const b = Ents.makeBoss(-36, hp, L.bossName, L.n)
    b.x = this.squadX * 0.5; b.throwT = 1.35
    Tactics.boss(b)
    b.intro=.8;b.lastLane=this.squadX;b.still=0
    b.strafe=b.x>0?-1:1
    UI.hint('Line up shots with the gold armor target',false,2.8)
    UI.bossBar(true, 1, L.bossName)
    // Crates still far down the street would shield the boss: they burst open with their reward.
    for (const c of Ents.crates.slice()) if (c.z < -18) this.openCrate(c)
    UI.banner(L.bossName.toUpperCase(), '#ff865f', .95)
    Sound.roar(); Sound.setMusic('boss')
    FX.shake = 0.6
  },
  updateBoss(h) {
    const b = Ents.boss, L = this.L, n = L.n
    b.flash = Math.max(0, b.flash - h * 6)
    if (b.dying > 0) {
      b.dying += h
      this.slow=b.dying<.26?.38:Math.min(1,.38+(b.dying-.26)*2.3)
      if(!b.impact && b.dying>.84){
        b.impact=true
        FX.shake=.54;Sound.stomp(1)
        const color=Encounters.roster[L.site].color
        for(let i=0;i<16;i++){
          const angle=i*Math.PI/8
          FX.add(FX.glow,b.x,.36,b.z,Math.sin(angle)*10,1.4,Math.cos(angle)*10,.53,.64,.04,color,0xd79e5c,-3,1,.78)
        }
        FX.debris(b.x,.25,b.z,24,[0x615451,0x948477],7,.22)
        FX.explosion(b.x,.4,b.z,1.14)
      }
      if (b.dying > 2.4) b.y -= h * 1.4
      if (Math.random() < h * 10 && b.dying < 1.4) { FX.blood(b.x + U.rand(-1.5, 1.5), U.rand(1, 4), b.z, 6) }
      if (b.dying > 3.6) { Ents.removeBoss(); if (this.state === 'play') this.win() }
      return
    }
    b.intro=Math.max(0,b.intro-h)
    if(!b.finalPhase && b.hp<=b.max*.3){
      b.finalPhase=true
      b.strafe*=-1
      b.plate=0
      FX.debris(b.x,4,b.z,16,[0xbb9458,0x47413a],5,.2)
      UI.note('ARMOR GONE','#ffbc69')
    }
    // Give a stationary squad a full warning and an alternate defense.
    if(Math.abs(this.squadX-b.lastLane)>1){
      b.lastLane=this.squadX;b.still=0
    }else if((b.still+=h)>3.6 && !Ents.rocks.length){
      b.still=0
      Encounters.shot(b.x,4,b.z,this.squadX,0,1.95,'anchor',2.5,32)
      UI.hint('Move sideways or counter with Boost',false,1.65)
      Sound.signal(this.squadX>0?-1:1)
    }
    Encounters.follow(b,h)
    b.yaw = U.damp(b.yaw, Math.atan2(this.squadX - b.x, SQUAD_Z - b.z) * 0.8, 3, h)
    if(b.stage===1 && !b.finalPhase && b.hp<=b.max*.72){
      b.stage=2
      b.plateSide*=-1
      b.plate=b.plateMax
      b.throwT=Math.min(b.throwT,.8)
      b.strafe*=-1
      Sound.rack()
    }
    if (!b.enraged && b.hp <= b.max*.45) {
      b.stage=3
      b.enraged = true
      b.throwT = Math.min(b.throwT,.45)
      UI.banner('BOSS RAGE', '#ff643c', .65)
      Sound.roar()
      World.flash = 2
    }
    const speed = Math.min(1.5, 0.9 + 0.05 * n) * (b.finalPhase ? 2.5 : b.enraged ? 2.1 : 1.45)
    if (b.state === 'walk') {
      if (b.z < BOSS_STOP) {
        b.z = Math.min(BOSS_STOP, b.z + (speed + Math.max(0,-25-b.z)*1.35) * h)
        const previous = b.animT
        b.animT += h * (speed + Math.min(2,Math.max(0,-25-b.z))) / (0.88 * b.scale)
        if (Math.floor(previous*2) !== Math.floor(b.animT*2)) {
          const weight = U.clamp(1+b.z/46,.12,1)
          FX.shake = Math.max(FX.shake, .18*weight)
          Sound.stomp(weight)
        }
      }
      else { b.state = 'smash'; b.actT = 0; b.hitDone = false }
      const strafing=(L.site===4 || b.stage===2) && b.z<BOSS_STOP-4
      if(Math.abs(b.x)>=3.1)b.strafe=-Math.sign(b.x)
      const vx=strafing ? b.strafe*(b.enraged?2.9:1.85) : U.clamp(this.squadX-b.x,-1,1)*.5
      const wide=Math.max(3.5,Math.abs(b.x)-h*2);b.x=U.clamp(b.x+vx*h,-wide,wide)
      b.throwT -= h
      if (b.throwT <= 0 && b.z < BOSS_STOP - 4) { b.state = 'throw'; b.actT = 0; b.released = false }
    } else if (b.state === 'throw') {
      b.actT += h
      if (!b.released && b.actT >= THROW_RELEASE) {
        b.released = true
        Encounters.volley(b,Ents.bossHand(this._hv || (this._hv = new T.Vector3())))
        if (!(Save.d.tut & 8)) { Save.d.tut |= 8; UI.hint('Move out of the red circles!', false, 3) }
      }
      if (b.actT >= Chars.clipLen('throw')) { b.state = 'walk'; b.throwT = L.throwGap * (b.enraged ? .44 : .65) * U.rand(0.85, 1.15) }
    } else if (b.state === 'smash') {
      // At the line: heavy claw swipes. Between swings it steps toward the nearest soldier.
      b.actT += h * [1.15,.90,1.05,.95,1.45][L.site]
      // Only when nobody is within reach, so a squad in front fights it as before.
      const reach=[2.8,3.45,2.4,2.9,1.95][L.site]
      let tx=this.squadX, best=1e9
      for(const s of this.squad)if(s.alive && Math.abs(s.x-b.x)<best){best=Math.abs(s.x-b.x);tx=s.x}
      if(best>reach*.85){
        const step=(b.enraged?3.2:2.4)*h
        b.x=U.clamp(b.x+U.clamp(tx-b.x,-step,step),-(World.LANE-.6),World.LANE-.6)
      }
      if (!b.hitDone && b.actT >= SCRATCH_HIT) {
        b.hitDone = true
        FX.shake = 0.55; Sound.explode(false); Sound.attack()
        FX.debris(b.x, 0.3, b.z + 2, 8, [0x3a3236, 0x5a4a44], 5, 0.25)
        // A slow sweeping strike at the docks, a fast narrow claw in Neon Mile.
        const reach=[2.8,3.45,2.4,2.9,1.95][L.site]
        for(const s of this.squad)if(s.alive && Math.abs(s.x-b.x)<reach && s.z-b.z<5.5)
          this.damageSoldier(s,Math.min(40,14+2*n)*this.early())
      }
      if (b.actT >= SCRATCH_LEN) { b.actT = 0; b.hitDone = false }
    }
    const attack=Encounters.roster[L.site].warning
    UI.bossBar(true,b.hp/b.max,b.attackUntil>this.t?b.name+' · '+attack:b.name)
  },
  hitBoss(dmg, w, x, y, z) {
    const b = Ents.boss
    if (!b || !b.alive || b.dying > 0) return
    dmg=Tactics.bossDamage(b,dmg,x)*(b.finalPhase?1.18:1)
    b.hp -= dmg; b.flash = 0.08
    b.acc = (b.acc || 0) + dmg
    if (this.clock - (b.numT || 0) > 0.25) { UI.dmgNum(b.acc, b.x + U.rand(-1.5, 1.5), 6 + U.rand(0, 1.2), b.z, true); b.acc = 0; b.numT = this.clock }
    if (Math.random() < 0.5) FX.blood(x, U.rand(2.5, 4.5), b.z + 1.4, 2)
    Sound.hit()
    if (b.hp <= 0) {
      b.hp = 0; b.dying = 0.001
      this.run.bossKilled = true
      Sound.roar(); Sound.explode(true)
      FX.coins(b.x, 4, b.z, 30); Sound.coin()
      World.blood(b.x, b.z + 1, 5)
      UI.bossBar(true, 0, b.name)
      UI.banner(this.run.lastStand?'LAST STAND WON':this.run.boost?'BOOST FINISH':'BOSS DEFEATED', '#ffd23a', 1.5)
      Portal.happy()
      for (const r of Ents.rocks.slice()) Ents.removeRock(r)
      for (const s of this.squad) if (s.alive) s.pose = 'idle'
      this.slow=.38
      this.run.options=null;U.$('#fieldPick').hidden=true
      FX.debris(b.x,4,b.z,18,[0x6b5143,0xbd733d],8,.18)
    }
  },
  updateRocks(h) {
    for (let i = Ents.rocks.length - 1; i >= 0; i--) {
      const r = Ents.rocks[i]
      r.t += h
      const p = Math.min(1, r.t / r.dur)
      const arc=r.kind==='skip'?Math.abs(Math.sin(p*3*Math.PI))*1.3:
        Math.sin(p*Math.PI)*(r.kind==='pulse'?1:r.kind==='ice'?2:4)
      r.m.position.set(U.lerp(r.x0,r.x1,p),U.lerp(r.y0,.6,p)+arc,U.lerp(r.z0,r.z1,p))
      if(r.kind==='vent' && Math.random()<h*24)FX.fire(r.x1+U.rand(-1,1),.1,r.z1,.8)
      r.m.rotation.x += h * 8; r.m.rotation.z += h * 5
      const threatened = this.squad.some(s => s.alive && (s.x-r.x1)**2+(s.z-r.z1)**2 < r.radius*r.radius)
      if (threatened && r.dur-r.t < .38) r.close = true
      if (p >= 1) {
        if (r.close && !threatened) {
          const run = this.run
          if (run.boost) run.boost += .75
          else run.charge = Math.min(100,run.charge+25)
          run.coins += 4
          UI.note('CLOSE CALL  +4', '#96f9ff')
          Sound.rack()
        }
        Encounters.impact(r); Sound.explode(false)
        for (const s of this.squad) if (s.alive && (s.x - r.x1) ** 2 + (s.z - r.z1) ** 2 < r.radius*r.radius) this.damageSoldier(s, r.damage || Math.min(40,16+this.L.n*2))
        Ents.removeRock(r)
      }
    }
  },

  // ---------------- tutorial (first level) ----------------
  tutorial(h) {
    this.hintT += h
    if(!this.run.raid && !this.run.briefed && !UI.hintText && this.phase==='waves' && this.t>1.5 &&
      Ents.live.some(z=>z.variant>=0 && z.z>-14)){
      const spec=Encounters.roster[this.L.site]
      this.run.briefed=true
      UI.hint(spec.unit+' · '+spec.tip,false,2.6)
    }
    if (!(Save.d.tut & 1) && Input.moved > 60 && this.hintT > 1.5) { Save.d.tut |= 1; UI.hint(null) }
    if(!this.run.raid && (Save.d.tut&1) && !(Save.d.tut&2) && this.firstCrate?.alive && this.hintT>2.5){
      Save.d.tut|=2; UI.hint('Shoot the red container for a blast',false,2.8,'crate')
    }
    if(!this.run.raid && (Save.d.tut&1) && !(Save.d.tut&4) && this.hintT>6){
      Save.d.tut|=4; UI.hint('Shoot the blue target to unlock supplies',false,3,'rail')
    }
  },

  // ---------------- end of level ----------------
  starsFor(run) {
    const alive = this.squad.filter(s => s.alive)
    const hp = alive.reduce((a, s) => a + s.hp / s.max, 0) / Math.max(1, alive.length)
    if (!run.lost && hp >= 0.6 && (run.n===1 || run.plates || run.evades>=2)) return 3
    if (alive.length >= Math.ceil(run.startN / 2)) return 2
    return 1
  },
  win() {
    if (this.state !== 'play') return
    const run = this.run, n = run.n
    run.won = true
    Sound.win()
    Bullets.clear()
    run.stars = this.starsFor(run)
    const bonus = ECON.clearBonus(n) + ECON.bossBonus(n) + (run.stars - 1) * Math.round(ECON.clearBonus(n) * 0.5)
    run.total = run.coins + bonus; run.bonus = bonus
    const d = Save.d
    d.coins += run.total; d.kills += run.kills; d.crates += run.crates; d.bosses++
    d.bestCombo = Math.max(d.bestCombo, run.bestCombo)
    d.level = Math.max(d.level,n+1); d.best = Math.max(d.best,d.level)
    const oldStars=Campaign.stars()
    const st = d.stars.padEnd(n, '0')
    d.stars = st.slice(0, n - 1) + Math.max(+st[n - 1] || 0, run.stars) + st.slice(n)
    const stars=Campaign.stars()
    Campaign.awardTour(run)
    run.unlock=Campaign.perks.find(([goal])=>oldStars<goal && goal<=stars)?.[1]
    Campaign.settle(run)
    Ops.settle(run)
    Save.write()
    this.levelEnded()
    this.state = 'results'
    Portal.gameplay(false)
    Sound.setMusic('menu')
    setTimeout(() => {if(this.state==='results' && this.run===run)UI.showResults(run)}, 1400)
  },
  lose() {
    if (this.state !== 'play') return
    if(this.run.op){Field.finish(false);return}
    if(this.run.endless){Survival.finish();return}
    if (this.run.raid) { this.finishRaid(false); return }
    this.state = 'dead'
    this.slow = 1
    Sound.lose()
    Portal.gameplay(false)
    setTimeout(() => {
      if (this.state !== 'dead') return
      if (!this.run.revived && Portal.reviveOffer()) UI.showDead()
      else this.giveUp()
    }, 1500)
  },
  giveUp() {
    const run = this.run
    run.total = run.coins; run.bonus = 0; run.stars = 0
    Save.d.coins += run.total; Save.d.kills += run.kills; Save.d.crates += run.crates
    Campaign.settle(run)
    Ops.settle(run)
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
    this.run.ground.length=0;this.run.nextHazard=this.t+6
    this.rebuildSquad(Save.d.squad, Math.max(0,this.run.startN-Save.d.squad), 'aim')
    this.applyArmor()
    Ops.veterans(this.run)
    for (const s of this.squad) { s.hp = s.max }
    this.layoutSquad(0, true)
    for (let i = Ents.live.length - 1; i >= 0; i--) if (Ents.live[i].z > -22) this.killZombie(Ents.live[i], true)
    for (const r of Ents.rocks.slice()) Ents.removeRock(r)
    if (Ents.boss) { const b = Ents.boss; b.z = Math.min(b.z, SQUAD_Z - 18); b.state = 'walk'; b.throwT = 3; b.burst=0 }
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

  // ---------------- daily reward and milestones ----------------
  today() { return Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000) },
  dailyReady() { return Save.d.day !== this.today() },
  dailyDay() { const d = Save.d, t = this.today(); return d.day === t - 1 ? (d.streak % 7) + 1 : 1 },
  claimDaily() {
    if (!this.dailyReady()) return 0
    const day = this.dailyDay(), coins = DAILY[day - 1]
    Save.d.streak = day; Save.d.day = this.today(); Save.d.coins += coins; Save.write()
    Sound.coin(); Sound.pickup()
    return coins
  },
  milestone(m) {
    const tier = Save.d[m.key]
    if (tier >= m.goals.length) return { done: true, tier, goal: m.goals[m.goals.length - 1], have: Save.d[m.stat], reward: 0, ready: false, label: 'All done!' }
    const goal = m.goals[tier], have = Save.d[m.stat]
    return { done: false, tier, goal, have: Math.min(have, goal), reward: m.reward[tier], ready: have >= goal, label: m.label(goal) }
  },
  milestonesReady() { return MILESTONES.filter(m => this.milestone(m).ready).length },
  claimMilestone(i) {
    const m = MILESTONES[i], s = this.milestone(m)
    if (!s.ready) return 0
    Save.d[m.key]++; Save.d.coins += s.reward; Save.write()
    Sound.coin(); Sound.pickup()
    return s.reward
  },

  // ---------------- hangar purchases ----------------
  buy(kind) {
    const d = Save.d
    let cost = 0
    if (kind === 'recruit') { if (d.squad >= 6) return false; cost = ECON.recruit[d.squad] }
    else if (kind === 'dmg') { if (d.dmgLv >= ECON.DMG_MAX) return false; cost = ECON.dmgCost(d.dmgLv) }
    else if (kind === 'rate') { if (d.rateLv >= ECON.RATE_MAX) return false; cost = ECON.rateCost(d.rateLv) }
    else if (kind === 'weapon') { if (d.weaponLv >= LAST_WEAPON) return false; cost = ECON.weaponCost[d.weaponLv + 1] }
    if (d.coins < cost) return false
    d.coins -= cost
    if (kind === 'recruit') d.squad++
    else if (kind === 'dmg') d.dmgLv++
    else if (kind === 'rate') d.rateLv++
    else if (kind === 'weapon') { d.weaponLv++; Sound.rack() }
    Save.write()
    Sound.pickup()
    if (this.state === 'menu') this.rebuildSquad(d.squad, 0, 'idle')
    return true
  },
  canAffordAny() {
    const d = Save.d
    return (d.squad < 6 && d.coins >= ECON.recruit[d.squad]) || (d.dmgLv < ECON.DMG_MAX && d.coins >= ECON.dmgCost(d.dmgLv)) ||
      (d.rateLv < ECON.RATE_MAX && d.coins >= ECON.rateCost(d.rateLv)) || (d.weaponLv < LAST_WEAPON && d.coins >= ECON.weaponCost[d.weaponLv + 1])
  },
  applyPendingQuality(){
    if(this.lowerAtBreak && Save.d.quality<0 && this.quality>0)this.applyQuality(this.quality-1)
    this.lowerAtBreak=false
    this.slowSecs=0
  },
  setQuality(q) {
    this.lowerAtBreak=false
    Save.d.quality = q; Save.write()
    this.applyQuality(q < 0 ? (Input.touchUI?0:1) : q)
  },
  applyQuality(q) {
    this.quality = q
    this.dynScale = 1
    this.renderer.shadowMap.enabled = this.quality >= 1
    World.setQuality(this.quality)
    Ents.setQuality(this.quality)
    this.scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true })
    this.resize()
  },
}

window.addEventListener('load', () => { Game.boot().catch(e => { console.error(e); LP.fail('Something went wrong while loading. Please reload the page.') }) })
