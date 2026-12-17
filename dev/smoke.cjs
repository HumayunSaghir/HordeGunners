// Smoke test: menu, PLAY, three levels with the scripted player, pause/resume by key and button,
// game over, results, upgrades, settings, credits, saving, and running with storage blocked.
// node dev/smoke.cjs
const { launch, watch, ready, url, BOT } = require('./lib.cjs'), path = require('path')
const out = [], ok = (name, cond, info) => { out.push((cond ? 'PASS ' : 'FAIL ') + name + (info !== undefined ? ' · ' + info : '')); return cond }
const ff = (p, max = 240) => p.evaluate(async max => { for (let i = 0; i < 60 * max && Game.state === 'play'; i++) { Game.step(1 / 60); if (i % 600 === 0) await new Promise(r => setTimeout(r, 0)) } return Game.state }, max)
;(async () => {
  const b = await launch(), errs = []
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); watch(p, errs)
  const t0 = Date.now()
  await p.goto(url()); await ready(p)
  ok('loads to the menu', true, ((Date.now() - t0) / 1000).toFixed(1) + ' s (software renderer)')
  ok('menu visible, HUD hidden', await p.evaluate(() => !U.$('#menu').hidden && U.$('#hud').hidden))
  ok('loading screen removed', await p.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 5000 }).then(() => true, () => false))
  await p.click('#bPlay', { force: true })
  ok('PLAY starts level 1', await p.evaluate(() => Game.state === 'play' && Game.L.n === 1))
  ok('drag hint shown', await p.evaluate(() => !U.$('#hint').hidden), await p.evaluate(() => U.$('#hintText').textContent))
  // Keyboard movement.
  const x0 = await p.evaluate(() => Game.squadX)
  await p.keyboard.down('KeyD'); await p.waitForTimeout(400); await p.keyboard.up('KeyD')
  const x1 = await p.evaluate(() => Game.squadX)
  await p.keyboard.down('ArrowLeft'); await p.waitForTimeout(400); await p.keyboard.up('ArrowLeft')
  const x2 = await p.evaluate(() => Game.squadX)
  ok('D moves right, Left arrow moves left', x1 > x0 + 0.5 && x2 < x1 - 0.5, [x0, x1, x2].map(v => v.toFixed(2)).join(' → '))
  // Mouse drag.
  await p.mouse.move(640, 500); await p.mouse.down(); await p.mouse.move(500, 500, { steps: 8 }); await p.mouse.up()
  const x3 = await p.evaluate(() => Game.squadX)
  ok('mouse drag moves the squad', x3 < x2 - 0.5, x3.toFixed(2))
  // Pause and resume.
  await p.keyboard.press('KeyP'); const s1 = await p.evaluate(() => Game.state + '/' + UI.current)
  await p.keyboard.press('KeyP'); const s2 = await p.evaluate(() => Game.state)
  await p.keyboard.press('Escape'); const s3 = await p.evaluate(() => Game.state)
  await p.keyboard.press('Escape'); const s4 = await p.evaluate(() => Game.state)
  ok('P pauses, P resumes, Esc pauses, Esc resumes', s1 === 'paused/pause' && s2 === 'play' && s3 === 'paused' && s4 === 'play', [s1, s2, s3, s4].join(' '))
  await p.click('#bPause'); const s5 = await p.evaluate(() => Game.state)
  await p.click('#pResume'); const s6 = await p.evaluate(() => Game.state)
  ok('pause button and Resume', s5 === 'paused' && s6 === 'play')
  // Held key repeat must not flicker the pause.
  await p.keyboard.down('KeyP'); await p.waitForTimeout(600); await p.keyboard.up('KeyP')
  ok('holding P pauses once', await p.evaluate(() => Game.state) === 'paused'); await p.click('#pResume')
  // Every synthesised sound plays without errors (audio is unlocked by the clicks above).
  const snd = await p.evaluate(async () => {
    Sound.unlock(); await new Promise(r => setTimeout(r, 200))
    const names = ['hit', 'crate', 'kill', 'groan', 'coin', 'pickup', 'gate', 'hurt', 'fall', 'whoosh', 'roar', 'click', 'win', 'lose']
    for (let w = 0; w < 4; w++) { Sound.last = {}; Sound.shot(w, 3) }
    for (const n of names) { Sound.last = {}; Sound[n]() }
    Sound.last = {}; Sound.explode(true); Sound.flame(1); Sound.flame(0)
    for (const m of ['menu', 'play', 'boss']) { Sound.setMusic(m); for (let s = 0; s < 16; s++) Sound.playStep(s, Sound.ctx.currentTime + 0.05, 0.13) }
    Sound.setMusic('play')
    return Sound.ctx.state + ' music=' + Sound.musicOn
  })
  ok('all sounds and music play', /running/.test(snd), snd)
  // First-level hints: crate, then gate.
  const hints = await p.evaluate(async () => {
    Save.d.tut = 1; Game.start(1); const seen = []
    for (let i = 0; i < 60 * 30 && Game.state === 'play'; i++) {
      Game.step(1 / 60)
      if (UI.hintText && !seen.includes(UI.hintText)) seen.push(UI.hintText)
      if (i === 60 * 2) for (const c of Ents.crates) Game.hitCrate(c, 99)
    }
    return seen.join(',') + ' tut=' + Save.d.tut
  })
  ok('level-1 hints: crate then gate', /crate,gate/.test(hints), hints)
  // Three levels with the scripted player.
  await p.evaluate(BOT)
  await p.evaluate(() => { Object.assign(Save.d, { squad: 2 }); Game.toMenu(); Game.start(1) })
  for (let n = 1; n <= 3; n++) {
    const st = await ff(p)
    await p.waitForTimeout(700)
    const r = await p.evaluate(() => ({ won: Game.run.won, results: !U.$('#results').hidden, title: U.$('#rTitle').textContent, next: U.$('#rNext').textContent, total: Game.run.total, level: Save.d.level, dbl: !U.$('#rDouble').hidden }))
    ok('level ' + n + ' cleared → results', st === 'results' && r.won && r.results, r.title + ' · +' + r.total + ' coins · next=' + r.next)
    if (n === 1) {
      ok('no rewarded button without ads', !r.dbl)
      await p.screenshot({ path: path.join(__dirname, 'out', 'smoke-results.jpg'), quality: 80 })
    }
    await p.click('#rNext'); await p.waitForTimeout(200)
    if (n < 3) ok('NEXT LEVEL starts level ' + (n + 1), await p.evaluate(n => Game.state === 'play' && Game.L.n === n + 1, n))
  }
  // Game over: a weak squad on a hard level.
  await p.evaluate(() => { Object.assign(Save.d, { squad: 1, dmgLv: 0, rateLv: 0, weaponLv: 0 }); window.__bot = null; Game.start(14) })
  const st = await ff(p); await p.waitForTimeout(1600)
  const go = await p.evaluate(() => ({ st: Game.state, title: U.$('#rTitle').textContent, next: U.$('#rNext').textContent, dead: !U.$('#dead').hidden }))
  ok('squad wiped → results without revive (no ads)', go.st === 'results' && go.title === 'SQUAD DOWN' && !go.dead, JSON.stringify(go))
  await p.screenshot({ path: path.join(__dirname, 'out', 'smoke-gameover.jpg'), quality: 80 })
  await p.click('#rNext')
  ok('TRY AGAIN restarts the same level', await p.evaluate(() => Game.state === 'play' && Game.L.n === 14))
  await p.keyboard.press('Escape'); await p.click('#pQuit')
  ok('Quit to menu', await p.evaluate(() => Game.state === 'menu' && !U.$('#menu').hidden))
  // Hangar.
  await p.evaluate(() => { Save.d.coins = 300; Save.d.squad = 1; Save.d.dmgLv = 0; UI.showMenu() })
  ok('upgrade badge when affordable', await p.evaluate(() => !U.$('#upBadge').hidden))
  await p.click('#bHangar'); await p.click('#buyRecruit'); await p.click('#buyDmg')
  const h = await p.evaluate(() => ({ squad: Save.d.squad, dmg: Save.d.dmgLv, coins: Save.d.coins, soldiers: Game.squad.length, adHidden: U.$('#adRecruit').hidden }))
  ok('buy recruit and damage', h.squad === 2 && h.dmg === 1 && h.coins === 300 - 50 - 35 && h.soldiers === 2, JSON.stringify(h))
  ok('free-recruit ad button hidden without ads', h.adHidden)
  await p.screenshot({ path: path.join(__dirname, 'out', 'smoke-hangar.jpg'), quality: 80 })
  await p.evaluate(() => { Save.d.coins = 0; UI.refreshHangar() })
  ok('buttons disabled when coins are short', await p.evaluate(() => U.$('#buyRecruit').disabled && U.$('#buyRate').disabled))
  await p.click('#gBack')
  // Settings and credits.
  await p.click('#bSettings'); await p.click('#sSound')
  ok('sound toggle', await p.evaluate(() => Save.d.sound === false && U.$('#sSound').textContent === 'OFF'))
  await p.click('#sSound'); await p.click('#sQuality button[data-q="0"]')
  ok('quality Low', await p.evaluate(() => Save.d.quality === 0 && Game.quality === 0))
  await p.click('#sQuality button[data-q="-1"]'); await p.click('#sBack')
  await p.click('#bCredits')
  ok('credits list three.js (MIT)', await p.evaluate(() => /three\.js/.test(U.$('#credits').textContent) && /MIT/.test(U.$('#credits').textContent)))
  await p.click('#cBack')
  ok('progress saved to localStorage', await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('hordegunners_v1')); return d.level === 4 && d.squad === 2 }))
  await b.close()

  // Storage blocked (incognito / sandboxed iframe): the game must still run.
  const b2 = await launch(), p2 = await b2.newPage({ viewport: { width: 800, height: 600 } }), errs2 = []; watch(p2, errs2)
  await p2.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked') } }) })
  await p2.goto(url()); await ready(p2)
  await p2.click('#bPlay', { force: true })
  ok('runs with storage blocked', await p2.evaluate(() => Game.state === 'play'), errs2.join(' ') || 'no errors')
  await b2.close()

  ok('no console errors', !errs.length, errs.join(' | ') || 'none')
  console.log(out.join('\n'))
  console.log(out.filter(l => l.startsWith('FAIL')).length ? 'SMOKE TEST: FAILURES' : 'SMOKE TEST: ALL PASSED')
})()
