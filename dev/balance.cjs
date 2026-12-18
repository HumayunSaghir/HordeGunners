// Difficulty check: plays levels with the scripted player at fast-forward (no rendering) for a
// given permanent loadout and reports win/lose. node dev/balance.cjs "<squad>,<dmgLv>,<rateLv>,<weaponLv>" <fromLevel> <toLevel> [runs]
const { launch, watch, ready, url, BOT } = require('./lib.cjs')
const [cfg = '1,0,0,0', from = '1', to = '6', runs = '2'] = process.argv.slice(2)
const [squad, dmgLv, rateLv, weaponLv] = cfg.split(',').map(Number)
;(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 640, height: 360 } }), errs = []
  watch(p, errs)
  await p.goto(url()); await ready(p)
  await p.evaluate(BOT)
  for (let n = +from; n <= +to; n++) {
    const res = []
    for (let r = 0; r < +runs; r++) {
      const out = await p.evaluate(async ([n, squad, dmgLv, rateLv, weaponLv]) => {
        Object.assign(Save.d, { squad, dmgLv, rateLv, weaponLv, tut: 15 })
        Game.start(n)
        let minAlive = 99, kz = 0, kn = 0, dmg = 0
        if (!Game.__wrapped) {
          Game.__wrapped = true
          const k = Game.killZombie.bind(Game), d = Game.damageSoldier.bind(Game)
          Game.killZombie = (z, nc) => { if (!nc) { window.__kz += z.z; window.__kn++ } k(z, nc) }
          Game.damageSoldier = (s, v) => { if (s.alive) window.__dmg += v; d(s, v) }
          const sb = Game.startBoss.bind(Game); Game.startBoss = () => { window.__bs = Game.t; sb() }
        }
        window.__kz = 0; window.__kn = 0; window.__dmg = 0
        for (let i = 0; i < 60 * 240 && Game.state === 'play'; i++) { Game.step(1 / 60); if (i % 30 === 0) minAlive = Math.min(minAlive, Game.aliveCount()); if (i % 1200 === 0) await new Promise(r => setTimeout(r, 0)) }
        const b = Ents.boss
        const o = { won: !!(Game.run && Game.run.won), t: Math.round(Game.t), kills: Game.run.kills, coins: Game.run.total || Game.run.coins, alive: Game.aliveCount(), minAlive, wpn: Game.run.wpn, boss: b ? Math.round(100 * b.hp / b.max) + '%' : '-', phase: Game.phase, bossT: Math.round(Game.t - (window.__bs || Game.t)), kz: (window.__kz / Math.max(1, window.__kn)).toFixed(1), dmg: Math.round(window.__dmg) }
        Game.toMenu()
        return o
      }, [n, squad, dmgLv, rateLv, weaponLv])
      res.push(out)
    }
    console.log('L' + n, res.map(o => (o.won ? 'WIN ' : 'LOSE') + ` t=${o.t}s kills=${o.kills} coins=${o.coins} alive=${o.alive} min=${o.minAlive} killZ=${o.kz} bossT=${o.bossT} hurt=${o.dmg} wpn=${o.wpn} ${o.won ? '' : 'phase=' + o.phase + ' boss=' + o.boss}`).join(' | '))
  }
  console.log(errs.join('\n') || 'no errors')
  await b.close()
})()
