// Layout screenshots at the required sizes: menu, gameplay (with a boss), upgrades, pause, results.
// Also checks that no text or control spills off screen. Output: dev/out/lay-<size>-<screen>.jpg
const { launch, watch, ready, url, BOT } = require('./lib.cjs'), path = require('path')
const sizes = (process.argv[2] || '360x640,390x844,768x1024,1280x720,1920x1080').split(',')
;(async () => {
  const b = await launch(), errs = [], issues = []
  for (const size of sizes) {
    const [W, H] = size.split('x').map(Number), mobile = W < 1000
    const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile })
    const p = await ctx.newPage(); watch(p, errs)
    await p.addInitScript(() => { try { localStorage.setItem('hordegunners_v1', JSON.stringify({ level: 4, coins: 260, squad: 3, weaponLv: 1, tut: 15 })) } catch (e) { } })
    await p.goto(url()); await ready(p); await p.waitForTimeout(600)
    const shot = async name => {
      await p.waitForTimeout(450)
      await p.screenshot({ path: path.join(__dirname, 'out', `lay-${size}-${name}.jpg`), quality: 80 })
      issues.push(...(await p.evaluate(() => {
        const r = []
        for (const el of document.querySelectorAll('#ui button, .screen:not([hidden]) button, .screen:not([hidden]) h2, #hud:not([hidden]) .topbar, #hud:not([hidden]) #wtag, #bossbar:not([hidden])')) {
          if (el.closest('[hidden]') || el.closest('.scroll')) continue
          const b = el.getBoundingClientRect(); if (!b.width) continue
          if (b.right > innerWidth + 1 || b.bottom > innerHeight + 1 || b.left < -1 || b.top < -1) r.push((el.id || el.className || el.tagName) + ' off screen')
          if (el.scrollWidth > el.clientWidth + 2 && el.tagName === 'BUTTON' && !el.querySelector('.badge')) r.push((el.id || el.textContent.trim()) + ' text overflows')
        }
        return r
      })).map(x => size + ' ' + name + ': ' + x))
    }
    await shot('menu')
    await p.evaluate(BOT); await p.evaluate(() => Game.start(4))
    await p.evaluate(async () => { for (let i = 0; i < 60 * 30; i++) Game.step(1 / 60) }); await p.waitForTimeout(300)
    await shot('play')
    await p.evaluate(async () => { for (let i = 0; i < 60 * 60 && Game.phase !== 'boss'; i++) Game.step(1 / 60); for (let i = 0; i < 60 * 4; i++) Game.step(1 / 60) }); await p.waitForTimeout(300)
    await shot('boss')
    await p.evaluate(() => Game.pause()); await shot('pause')
    await p.evaluate(() => { Game.resume(); window.__bot = null }); await p.evaluate(async () => { for (let i = 0; i < 60 * 240 && Game.state === 'play'; i++) { Ents.boss && (Ents.boss.hp = 0.1); Game.step(1 / 60) } })
    await p.waitForFunction(() => !U.$('#results').hidden, null, { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(1800); await shot('results')
    await p.evaluate(() => UI.showHangar('results')); await shot('hangar')
    await ctx.close()
    console.log('done', size)
  }
  console.log(issues.join('\n') || 'no layout issues')
  console.log(errs.join('\n') || 'no errors')
  await b.close()
})()
