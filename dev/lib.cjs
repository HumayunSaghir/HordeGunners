// Shared helpers for the test scripts.
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
const GAME = path.join(__dirname, '..', 'game')
const url = (f = 'index.html') => pathToFileURL(path.join(GAME, f)).href
// Headless uses the software renderer; HEADED=1 uses the real GPU (Intel UHD on the dev PC).
async function launch(opts = {}) {
  const headed = opts.headed ?? !!process.env.HEADED
  return chromium.launch({ channel: 'chrome', headless: !headed, args: headed ? ['--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required', ...(opts.args || [])] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', ...(opts.args || [])] })
}
function watch(p, errs) {
  p.on('pageerror', e => errs.push('PAGEERROR ' + e.message))
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') { const t = m.text(); if (!/GPU stall|GL Driver Message|Automatic fallback to software WebGL/.test(t) && !(/status of 404/.test(t) && /favicon\.ico/.test(m.location().url || ''))) errs.push(m.type() + ': ' + t.slice(0, 300)) } })
}
const ready = p => p.waitForFunction(() => typeof Game !== 'undefined' && Game.state === 'menu', null, { timeout: 90000 })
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
