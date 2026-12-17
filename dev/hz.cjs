// Refresh-rate check: the same level, same random seed, simulated with 60, 120 and 144 Hz frames.
// Outcomes (time, kills, boss) must match closely. node dev/hz.cjs [level]
const { launch, watch, ready, url, BOT } = require('./lib.cjs')
const level = +(process.argv[2] || 3)
;(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 640, height: 360 } }), errs = []; watch(p, errs)
  await p.goto(url()); await ready(p); await p.evaluate(BOT)
  for (const hz of [60, 120, 144, 30]) {
    const r = await p.evaluate(async ([hz, level]) => {
      let s = 12345; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
      Object.assign(Save.d, { squad: 2, tut: 15 }); Game.start(level)
      const dt = 1 / hz, n = Math.ceil(dt / (1 / 60) - 1e-6)
      let frames = 0
      while (Game.state === 'play' && Game.t < 200) { for (let i = 0; i < n; i++) Game.step(dt / n); if (++frames % 2000 === 0) await new Promise(r => setTimeout(r, 0)) }
      const o = { won: Game.run.won, t: Game.t.toFixed(1), kills: Game.run.kills, coins: Game.run.coins, alive: Game.aliveCount(), wpn: Game.run.wpn }
      Game.toMenu(); return o
    }, [hz, level])
    console.log(String(hz).padStart(3) + ' Hz', JSON.stringify(r))
  }
  console.log(errs.join('\n') || 'no errors'); await b.close()
})()
