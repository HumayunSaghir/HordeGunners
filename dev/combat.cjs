const { launch, watch, ready, url } = require('./lib.cjs')
const assert = require('node:assert/strict')

async function test() {
  const browser = await launch()
  try {
    const p = await browser.newPage({viewport:{width:907,height:510}, hasTouch:true})
    const errors = []
    watch(p, errors)
    await p.goto(url())
    await ready(p)
    await p.evaluate(() => {
      Game.start(1)
      Game.step(1/60)
    })
    assert.ok(await p.evaluate(() => Ents.live.some(z => z.z > -15)))
    await p.keyboard.press('Space')
    assert.equal(await p.evaluate(() => Game.run.boost), 0)
    await p.evaluate(() => { Game.run.charge = 100 })
    await p.keyboard.press('Space')
    assert.ok(await p.evaluate(() => Game.run.boost > 0 && Game.run.charge === 0))
    await p.evaluate(() => Game.pause())
    const left = await p.evaluate(() => Game.run.boost)
    await p.waitForTimeout(200)
    assert.equal(await p.evaluate(() => Game.run.boost), left)
    await p.evaluate(() => {
      Game.resume()
      for (let i=0; i<260; i++) Game.step(1/60)
      Game.run.charge = 100
    })
    await p.tap('#surge')
    assert.ok(await p.evaluate(() => Game.run.boost > 0))
    assert.ok(await p.evaluate(() => {
      Game.start(2)
      Game.ev = Game.L.ev.length
      Game.t = Game.L.dur
      Game.startBoss()
      const b = Ents.boss
      b.hp = b.max*.44
      for (let i=0; i<180 && !Ents.rocks.length; i++) Game.step(1/60)
      Game.draw(.016)
      return b.enraged && Ents.rocks.length === 2 && Game.run.boost === 0
    }))
    for (const [width,height] of [[907,510],[390,844],[640,360],[320,568]]) {
      await p.setViewportSize({width,height})
      const clipped = await p.evaluate(() => {
        Game.toMenu()
        Game.resize()
        return [...document.querySelectorAll('#menu button')].filter(el => !el.closest('[hidden]')).filter(el => {
          const r = el.getBoundingClientRect()
          return r.left<0 || r.right>innerWidth || r.top<0 || r.bottom>innerHeight || r.height<44
        }).map(el => el.id+JSON.stringify(el.getBoundingClientRect()))
      })
      assert.deepEqual(clipped, [], width+'x'+height+' clipped '+clipped)
    }
    assert.deepEqual(errors, [])
    console.log('PASS opening, keyboard and touch Overdrive, pause, reset, frenzy, double throw and menu layouts')
  } finally { await browser.close() }
}
test().catch(e => {console.error(e);process.exitCode=1})
