// Quick look: loads the game, screenshots the menu, plays a few seconds, screenshots again.
// node dev/quick.cjs [WxH] [seconds] [level]   (env HEADED=1 for the real GPU)
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
const [size = '1280x720', secs = '6', level = '1'] = process.argv.slice(2)
const [W, H] = size.split('x').map(Number)
;(async () => {
  const headed = !!process.env.HEADED
  const b = await chromium.launch({ channel: 'chrome', headless: !headed, args: headed ? ['--use-angle=d3d11'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
  const errs = []
  p.on('pageerror', e => errs.push('PAGEERROR ' + e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 300)) })
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'game', 'index.html')).href)
  p.on('close', () => {}); setTimeout(() => { console.log('TIMEOUT', errs.join('\n')) }, 55000).unref()
  await p.waitForFunction(() => typeof Game !== 'undefined' && Game.state === 'menu', null, { timeout: 60000 })
  await p.waitForTimeout(800)
  await p.screenshot({ path: path.join(__dirname, 'out', `q-menu-${size}.jpg`), quality: 85 })
  await p.evaluate(l => { Save.d.level = +l; Game.start(+l) }, level)
  for (let i = 0; i < +secs * 2; i++) { await p.waitForTimeout(500); await p.evaluate(i => { Game.squadX = Math.sin(i * 0.5) * 3 }, i) }
  await p.screenshot({ path: path.join(__dirname, 'out', `q-play-${size}.jpg`), quality: 85 })
  console.log(await p.evaluate(() => JSON.stringify({ state: Game.state, t: Game.t.toFixed(1), zombies: Ents.live.length, bullets: Bullets.n, crates: Ents.crates.length, gates: Ents.gates.length, kills: Game.run.kills, alive: Game.aliveCount(), wpn: Game.run.wpn })))
  console.log(errs.join('\n') || 'no errors')
  await b.close()
})()
