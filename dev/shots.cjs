// Gameplay screenshots: the bot plays a level and a screenshot is taken every few seconds.
// node dev/shots.cjs <WxH> <level> <seconds> <every> [prefix]   (HEADED=1 for the real GPU; MOBILE=1 for touch)
const { launch, watch, ready, url, BOT } = require('./lib.cjs'), path = require('path')
const [size = '390x844', level = '1', secs = '20', every = '5', prefix = 'shot'] = process.argv.slice(2)
const [W, H] = size.split('x').map(Number)
;(async () => {
  const b = await launch(), errs = []
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: process.env.DPR ? +process.env.DPR : 1, isMobile: !!process.env.MOBILE, hasTouch: !!process.env.MOBILE })
  const p = await ctx.newPage(); watch(p, errs)
  await p.addInitScript(s => { try { localStorage.setItem('hordegunners_v1', s) } catch (e) { } }, process.env.SAVE || JSON.stringify({ tut: 0, squad: +(process.env.SQUAD || 1), weaponLv: +(process.env.WPN || 0) }))
  await p.goto(url()); await ready(p)
  await p.screenshot({ path: path.join(__dirname, 'out', `${prefix}-${size}-menu.jpg`), quality: 85 })
  await p.evaluate(BOT); await p.evaluate(() => { window.__botSpeed = 6 })
  await p.evaluate(l => Game.start(+l), level)
  if (process.env.SKIP) await p.evaluate(async s => { for (let i = 0; i < s * 60; i++) Game.step(1 / 60) }, +process.env.SKIP)
  for (let t = +every; t <= +secs; t += +every) {
    await p.waitForTimeout(+every * 1000)
    await p.screenshot({ path: path.join(__dirname, 'out', `${prefix}-${size}-${t}.jpg`), quality: 85 })
  }
  console.log(await p.evaluate(() => JSON.stringify({ state: Game.state, t: Game.t.toFixed(1), z: Ents.live.length, b: Bullets.n, alive: Game.aliveCount(), wpn: Game.run.wpn, fps: (1 / (Game._fpsAvg || 1)).toFixed(0), pr: Game.renderer.getPixelRatio().toFixed(2) })))
  console.log(errs.join('\n') || 'no errors')
  await b.close()
})()
