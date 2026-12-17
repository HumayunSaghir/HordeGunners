// Whole-game progression check: a fresh player (the scripted bot) plays level after level, spends
// coins greedily between attempts and retries on failure. Prints attempts per level.
// node dev/progress.cjs [maxLevel] [botSpeed]
const { launch, watch, ready, url, BOT } = require('./lib.cjs')
const [maxL = '12', speed = '6'] = process.argv.slice(2)
;(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 640, height: 360 } }), errs = []
  watch(p, errs)
  await p.goto(url()); await ready(p)
  await p.evaluate(BOT); await p.evaluate(s => { window.__botSpeed = +s; Save.reset(); Save.d.tut = 15 }, speed)
  let attempts = 0, total = 0
  while (true) {
    const o = await p.evaluate(async () => {
      Game.start(Save.d.level)
      for (let i = 0; i < 60 * 240 && Game.state === 'play'; i++) { Game.step(1 / 60); if (i % 1200 === 0) await new Promise(r => setTimeout(r, 0)) }
      const run = Game.run, n = run.n, won = run.won
      if (!won) Game.giveUp()
      // Spend coins: recruits first, then the cheapest upgrade, then the weapon.
      const bought = []
      for (let k = 0; k < 20; k++) {
        const d = Save.d, opts = []
        if (d.squad < 6) opts.push(['recruit', ECON.recruit[d.squad] * 0.8])
        opts.push(['dmg', ECON.dmgCost(d.dmgLv)], ['rate', ECON.rateCost(d.rateLv)])
        if (d.weaponLv < 4) opts.push(['weapon', ECON.weaponCost[d.weaponLv + 1] * 0.9])
        opts.sort((a, b) => a[1] - b[1])
        if (!Game.buy(opts[0][0])) break
        bought.push(opts[0][0])
      }
      Game.toMenu()
      const d = Save.d
      return { n, won, t: Math.round(Game.t), coins: d.coins, load: `squad${d.squad} dmg${d.dmgLv} rate${d.rateLv} wpn${d.weaponLv}`, bought: bought.length }
    })
    attempts++; total++
    if (o.won) { console.log(`L${o.n} cleared after ${attempts} attempt(s), ${o.t}s · ${o.load} · bank ${o.coins}`); attempts = 0; if (o.n >= +maxL) break }
    if (attempts > 8) { console.log(`L${o.n} STUCK after 8 attempts · ${o.load}`); break }
  }
  console.log('total plays', total)
  console.log(errs.join('\n') || 'no errors')
  await b.close()
})()
