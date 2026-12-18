// Shared helpers, the safe storage wrapper and the save game.
'use strict'
const GAME_TITLE = 'Horde Gunners'
const SAVE_KEY = 'hordegunners_v1'

const U = {
  clamp: (v, a, b) => v < a ? a : v > b ? b : v,
  lerp: (a, b, t) => a + (b - a) * t,
  rand: (a, b) => a + Math.random() * (b - a),
  randi: (a, b) => a + Math.floor(Math.random() * (b - a + 1)),
  pick: a => a[Math.random() * a.length | 0],
  // Frame-rate independent smoothing toward b.
  damp: (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt),
  fmt(n) {
    n = Math.floor(n)
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M'
    if (n >= 1e5) return Math.round(n / 1e3) + 'k'
    return String(n)
  },
  // Small deterministic random generator (xorshift32), used for level layouts.
  rng(seed) {
    let s = (seed >>> 0) || 1
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 }
  },
  $: s => document.querySelector(s),
  $$: s => document.querySelectorAll(s),
  now: () => performance.now() / 1000,
}

// localStorage can throw (incognito, blocked cookies, sandboxed iframes): never let it break the game.
const Store = {
  get(k) { try { return window.localStorage.getItem(k) } catch (e) { return null } },
  set(k, v) { try { window.localStorage.setItem(k, v) } catch (e) { } },
}

const SAVE_DEFAULTS = {
  v: 1,
  level: 1,          // next level to play
  best: 1,           // highest level reached
  coins: 0,
  squad: 1,          // permanent squad size (1..6)
  dmgLv: 0,          // permanent damage upgrades
  rateLv: 0,         // permanent fire-rate upgrades
  weaponLv: 0,       // starting weapon (0 AR-01 .. 19 AR-20 Apex)
  kills: 0,
  sound: true,       // the game's own sound toggle
  music: 0.55,
  sfx: 0.9,
  quality: -1,       // -1 = automatic, 0 low, 1 medium, 2 high
  tut: 0,            // tutorial steps already shown (bit flags)
  plays: 0,
  chestAt: 0,        // minutes since 1970 when the free supply crate is ready again
  seen: 0,           // menu features whose NEW tag was already opened (bit flags)
  clearedOps:0,medals:0,mastery:[],scores:[],week:0,weekProgress:0,callSign:0,
  kit:0, formation:0, uniform:0, colors:0,
  tours: '',
  stars: '',         // best stars per level, one digit (0-3) per level
  day: 0,            // last day (days since 1970) the daily reward was claimed
  streak: 0,         // daily reward streak (1..7)
  crates: 0, bosses: 0,                 // lifetime totals for milestones
  aKill: 0, aCrate: 0, aBoss: 0, aLevel: 0, // milestone tiers already claimed
  jobDay: 0, jobCount: 0, bestCombo: 0, raidDay: 0, raidBest: 0, raidClaimed: false,
}
const SAVE_LIMITS = {
  week:[0,1e6],weekProgress:[0,1e9],callSign:[0,3],
  kit:[0,2],formation:[0,2],uniform:[0,6],colors:[0,127],clearedOps:[0,31],medals:[0,31],
  jobDay:[0,1e7], jobCount:[0,1000], raidDay:[0,1e7], raidBest:[0,1e9],
  level: [1, 9999], best: [1, 9999], coins: [0, 1e12], squad: [1, 6], dmgLv: [0, 60], rateLv: [0, 40],
  weaponLv: [0, 19], streak: [0, 7], crates: [0, 1e12], bosses: [0, 1e12], aKill: [0, 99], aCrate: [0, 99], aBoss: [0, 99], aLevel: [0, 99], bestCombo: [0, 1e6], day: [0, 1e7], kills: [0, 1e12], music: [0, 1], sfx: [0, 1], quality: [-1, 2], tut: [0, 1e6], plays: [0, 1e9], seen: [0, 255], chestAt: [0, 1e8],
}

const Save = {
  d: Object.assign({}, SAVE_DEFAULTS,{scores:[],mastery:Array(20).fill(0)}),
  // Copies the known fields of obj into the save, ignoring anything malformed.
  adopt(obj) {
    if (!obj || typeof obj !== 'object') return
    for (const k in SAVE_DEFAULTS) {
      if (!(k in obj)) continue
      const def = SAVE_DEFAULTS[k], v = obj[k]
      if(k==='mastery'){
        if(Array.isArray(v))this.d.mastery=Array.from({length:20},(_,i)=>Number.isSafeInteger(v[i])&&v[i]>=0?Math.min(1e9,v[i]):0)
        continue
      }
      if(k==='scores'){
        if(Array.isArray(v))this.d.scores=v.slice(0,5).filter(a=>a && Number.isSafeInteger(a.points) &&
          a.points>0 && a.points<1e12 && Number.isInteger(a.name) && a.name>=0 && a.name<4)
        continue
      }
      if (typeof def === 'boolean') { if (typeof v === 'boolean') this.d[k] = v; continue }
      if (typeof def === 'string') { if (typeof v === 'string' && v.length < 20000 && /^[0-3]*$/.test(v)) this.d[k] = v; continue }
      if (typeof def === 'number') {
        const n = Number(v)
        if (!Number.isFinite(n)) continue
        const lim = SAVE_LIMITS[k]
        this.d[k] = lim ? U.clamp(n, lim[0], lim[1]) : n
        if (k !== 'music' && k !== 'sfx') this.d[k] = Math.floor(this.d[k])
      }
    }
    if(!(this.d.colors & (1<<this.d.uniform)))this.d.uniform=0
    if (this.d.best < this.d.level) this.d.best = this.d.level
  },
  load() {
    const s = Store.get(SAVE_KEY)
    if (s) { try { this.adopt(JSON.parse(s)) } catch (e) { } }
  },
  json() { return JSON.stringify(this.d) },
  write() {
    const j = this.json()
    Store.set(SAVE_KEY, j)
    if (typeof Portal !== 'undefined') Portal.persist(j)
  },
  reset() { this.d = Object.assign({}, SAVE_DEFAULTS,{scores:[],mastery:Array(20).fill(0)}); this.write() },
}
