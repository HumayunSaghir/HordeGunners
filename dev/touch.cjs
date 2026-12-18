// Touch test on an emulated phone: real touch drags move the squad, every button responds to taps,
// and every tappable control is at least 44 px. node dev/touch.cjs [WxH]
const { launch, watch, ready, url, BOT } = require('./lib.cjs'), path = require('path')
const [size = '390x844'] = process.argv.slice(2), [W, H] = size.split('x').map(Number)
const out = [], ok = (name, cond, info) => out.push((cond ? 'PASS ' : 'FAIL ') + name + (info !== undefined ? ' · ' + info : ''))
;(async () => {
  const b = await launch(), errs = []
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const p = await ctx.newPage(); watch(p, errs)
  const cdp = await ctx.newCDPSession(p)
  await p.goto(url()); await ready(p)
  const tap = async sel => {
    const vis = await p.waitForSelector(sel, { state: 'visible', timeout: 4000 }).then(() => true, () => false)
    if (!vis) { ok('tap ' + sel + ' (visible)', false, await p.evaluate(() => Game.state + ' ' + UI.current)); return }
    await p.tap(sel, { force: true }); await p.waitForTimeout(120)
  }
  const drag = async (x0, x1, y) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] })
    for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / 10, y }] }); await p.waitForTimeout(16) }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  ok('touch layout detected', await p.evaluate(() => Input.touchUI && document.body.classList.contains('touch')))
  await tap('#bPlay')
  ok('tap PLAY', await p.evaluate(() => Game.state === 'play'))
  ok('hint says "Drag to move"', await p.evaluate(() => U.$('#hintText').textContent === 'Drag to move'))
  await drag(W / 2, W / 2 + 120, H * 0.7); const xr = await p.evaluate(() => Game.squadX)
  await drag(W / 2, W / 2 - 200, H * 0.7); const xl = await p.evaluate(() => Game.squadX)
  ok('finger drag right then left', xr > 1 && xl < xr - 2, xr.toFixed(2) + ' → ' + xl.toFixed(2))
  await drag(W / 2, W / 2 + 400, H * 0.5)
  ok('squad stays on the road', await p.evaluate(() => Math.abs(Game.squadX) <= World.LANE))
  ok('drag hint cleared after moving', await p.evaluate(() => (Save.d.tut & 1) === 1))
  ok('page never scrolled or zoomed', await p.evaluate(() => scrollY === 0 && (!visualViewport || visualViewport.scale === 1)))
  await tap('#bPause'); ok('tap pause', await p.evaluate(() => Game.state === 'paused'))
  await tap('#pSettings'); ok('tap settings from pause', await p.evaluate(() => !U.$('#settings').hidden))
  await tap('#sSound'); await tap('#sSound'); await tap('#sQuality button[data-q="1"]')
  ok('settings toggles', await p.evaluate(() => Save.d.sound === true && Save.d.quality === 1))
  await tap('#sBack'); ok('settings back → pause', await p.evaluate(() => !U.$('#pause').hidden))
  await tap('#pResume'); ok('tap resume', await p.evaluate(() => Game.state === 'play'))
  await p.evaluate(BOT)
  await p.evaluate(async () => { for (let i = 0; i < 60 * 240 && Game.state === 'play'; i++) { Game.step(1 / 60); if (i % 600 === 0) await new Promise(r => setTimeout(r, 0)) } })
  ok('results after the level', await p.waitForFunction(() => !U.$('#results').hidden, null, { timeout: 8000 }).then(() => true, () => false))
  await p.screenshot({ path: path.join(__dirname, 'out', `touch-results-${size}.jpg`), quality: 80 })
  await tap('#rUpg'); ok('tap Upgrades on results', await p.evaluate(() => !U.$('#hangar').hidden))
  await tap('#buyRecruit'); ok('tap buy recruit', await p.evaluate(() => Save.d.squad === 2))
  await p.screenshot({ path: path.join(__dirname, 'out', `touch-hangar-${size}.jpg`), quality: 80 })
  await tap('#gBack'); ok('hangar back → results', await p.evaluate(() => !U.$('#results').hidden))
  await tap('#rMenu'); ok('tap Main menu', await p.evaluate(() => Game.state === 'menu'))
  await tap('#bCredits'); ok('tap credits', await p.evaluate(() => !U.$('#credits').hidden))
  await tap('#cBack'); await tap('#bSettings'); await tap('#sBack'); await tap('#bHangar'); await tap('#gPlay')
  ok('hangar PLAY starts the next level', await p.evaluate(() => Game.state === 'play' && Game.L.n === 2))
  await tap('#bPause'); await tap('#pQuit')
  // Tap targets: every visible button in every screen.
  const small = []
  for (const scr of ['menu', 'hangar', 'pause', 'settings', 'credits', 'results', 'dead', 'daily', 'missions']) {
    await p.evaluate(scr => { if (scr === 'missions') { Save.d.kills = 99; UI.showMissions() } else if (scr === 'daily') { Game.state = 'menu'; Save.d.day = 0; UI.showDaily() } else UI.show(scr); for (const id of ['#rDouble', '#adRecruit', '#dRevive']) U.$(id).hidden = false }, scr)
    await p.waitForTimeout(100) // let the panel's pop-in animation finish
    await p.evaluate(() => Promise.all(document.getAnimations().filter(a => isFinite(a.effect.getTiming().iterations)).map(a => a.finished)))
    small.push(...await p.evaluate(scr => {
      const r = []
      for (const el of document.querySelectorAll('#' + scr + ' button, #' + scr + ' input')) {
        if (el.closest('.scroll')) el.scrollIntoView({ block: 'nearest' })
        const b = el.getBoundingClientRect()
        if (b.width && (b.width < 44 || b.height < 44)) r.push(scr + ' ' + (el.id || el.textContent.trim()) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height))
        if (b.right > innerWidth + 1 || b.bottom > innerHeight + 1 || b.left < -1 || b.top < -1) r.push(scr + ' OFFSCREEN ' + (el.id || el.textContent.trim()))
      }
      return r
    }, scr))
  }
  await p.evaluate(() => { UI.hideAll(); Game.start(1) }); await p.waitForTimeout(200)
  small.push(...await p.evaluate(() => { const b = U.$('#bPause').getBoundingClientRect(); return b.width < 44 || b.height < 44 ? ['pause button ' + b.width + 'x' + b.height] : [] }))
  ok('all controls ≥ 44 px and on screen', !small.length, small.join(', ') || 'ok')
  ok('no console errors', !errs.length, errs.join(' | ') || 'none')
  console.log(size); console.log(out.join('\n'))
  console.log(out.some(l => l.startsWith('FAIL')) ? 'TOUCH TEST: FAILURES' : 'TOUCH TEST: ALL PASSED')
  await b.close()
})()
