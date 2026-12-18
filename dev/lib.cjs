// Shared helpers for the test scripts.
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
const GAME = path.join(__dirname, '..', 'game')
const url = (f = 'index.html') => pathToFileURL(path.join(GAME, f)).href
// Headless uses the software renderer; HEADED=1 uses the real GPU (Intel UHD on the dev PC).
async function launch(opts = {}) {
  const headed = opts.headed ?? !!process.env.HEADED
  return chromium.launch({ channel: 'chrome', headless: !headed, args: headed ? ['--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', ...(opts.args || [])] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', ...(opts.args || [])] })
}
function watch(p, errs) {
  p.on('pageerror', e => errs.push('PAGEERROR ' + e.message))
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') { const t = m.text(); if (!/GPU stall|GL Driver Message|Automatic fallback to software WebGL/.test(t) && !(/status of 404/.test(t) && /favicon\.ico/.test(m.location().url || ''))) errs.push(m.type() + ': ' + t.slice(0, 300)) } })
}
// Tests drive every menu button, so the progressive unlocks are opened (dev/smoke.cjs checks the gating itself).
const ready = p => p.waitForFunction(() => typeof Game !== 'undefined' && Game.state === 'menu', null, { timeout: 90000 })
  .then(() => p.evaluate(() => { window.__allUnlocked = true; if (Game.state === 'menu') UI.showMenu() }))
// The scripted player: picks the best spot across the road every frame (crates, gates, dodging rocks,
// avoiding zombies that are about to hit) and slides there at a human-like speed.
const BOT = `window.__bot = function (h) {
  const G = Game, x = G.squadX
  let tx = x, best = -1e9
  for (let cx = -4.2; cx <= 4.21; cx += 0.35) {
    let s = 0
    for (const z of Ents.live) {
      const dx = Math.abs(z.x - cx)
      if (z.z > -7) s -= (dx < 1.5 ? 7 : 0) * (z.type === 2 ? 2 : 1)
      else if (z.z > -40 && dx < 1.1) s += z.type === 2 ? 0.8 : 0.35
    }
    for (const c of Ents.crates) if (c.z > -42 && c.z < -2 && Math.abs(c.x - cx) < 0.8) s += 6
    for (const g of Ents.gates) if (g.z > -45 && g.z < 1) for (const hf of g.halves) if (cx > hf.x0 + 0.6 && cx < hf.x1 - 0.6) s += hf.opt.kind === 'mul' ? (g.z < -7 ? 5 * hf.opt.v / 2 : 0) : (g.z >= -7 ? 12 : 0)
    for (const r of Ents.rocks) if (Math.abs(r.x1 - cx) < 2.4) s -= 40
    if (Ents.boss && Ents.boss.alive && Math.abs(Ents.boss.x - cx) < 1.6) s += 2.5
    s -= Math.abs(cx - x) * 0.25
    if (s > best) { best = s; tx = cx }
  }
  const d = tx - x
  G.squadX = x + Math.sign(d) * Math.min(Math.abs(d), (window.__botSpeed || 8) * h)
}`
module.exports = { launch, watch, ready, url, BOT, GAME }

// Staging for store art: a big squad, a thick horde and the boss, all invulnerable so the moment holds.
const STAGE = `window.__stage = function (o) {
  Object.assign(Save.d, { squad: o.squad || 6, weaponLv: o.wpn === undefined ? 6 : o.wpn, dmgLv: 0, rateLv: 0, tut: 15 })
  window.__bot = null
  Game.start(o.level || 8)
  UI.hint(null)
  for (let i = 0; i < 60 * (o.pre || 0); i++) Game.step(1 / 60)
  if (o.boss) { Game.t = Game.L.dur; Game.pending.length = 0; Game.startBoss(); Ents.boss.z = o.bossZ || -22; Ents.boss.x = o.bossX || 0; Ents.boss.throwT = o.throwT || 99; UI.bossBar(false) ; document.getElementById('banner').classList.remove('on') }
  for (let i = 0; i < (o.horde || 0); i++) {
    const z = Ents.spawnZombie(Math.random() < (o.brutes || 0.1) ? 2 : Math.random() < 0.3 ? 1 : 0, U.rand(-4.6, 4.6), U.rand(o.near || -26, o.far || -7), 1)
    if (z) { z.speed *= 0.4; if (o.tough) z.hp = z.max = 1e6 }
  }
  if (o.tough) { for (const s of Game.squad) s.hp = s.max = 1e9; if (Ents.boss) Ents.boss.hp = Ents.boss.max = 1e9 }
  Game.squadX = o.x || 0
  Game.layoutSquad(0, true)
  if (o.cam) Game.placeCamera = function () { const c = o.cam; this.cam.position.set(c[0], c[1], c[2]); this.cam.lookAt(c[3], c[4], c[5]) }
}`
module.exports.STAGE = STAGE
