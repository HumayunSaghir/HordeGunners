// CrazyGames integration test: the game in an iframe on a long, scrolling host page, with a mocked
// SDK v3 that records every call. node dev/portal.cjs [ok|noads|fail|disabled|adblock] [desktop|mobile]
//   ok: ads work · noads: the Basic Launch build (GAME_NO_ADS) · fail: ads unfilled
//   disabled: the SDK answers adsDisabled · adblock: hasAdblock() is true
const { launch, watch, BOT, GAME } = require('./lib.cjs'), http = require('http'), fs = require('fs'), path = require('path')
const mode = process.argv[2] || 'ok', device = process.argv[3] || 'desktop'
const host = `<!doctype html><html><body style="margin:0;background:#223;color:#fff;font:16px sans-serif">
<div style="height:150px;padding:10px">Host page header</div>
<iframe id="g" src="/index.html" style="width:1000px;height:600px;border:0" allow="autoplay"></iframe>
<div style="height:4000px;padding:10px">Lots of host content below…</div></body></html>`
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.txt': 'text/plain' }
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0])
  if (u === '/host.html') { r.setHeader('content-type', 'text/html'); return r.end(host) }
  const f = path.join(GAME, u)
  if (!f.startsWith(GAME) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end() }
  r.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r)
}).listen(0)
const out = [], ok = (name, cond, info) => out.push((cond ? 'PASS ' : 'FAIL ') + name + (info !== undefined ? ' · ' + info : ''))
;(async () => {
  const port = srv.address().port
  const b = await launch(), errs = [], raw = []
  const p = await b.newPage({ viewport: { width: 1100, height: 760 } }); watch(p, errs)
  p.on('requestfailed', r => errs.push('REQUEST FAILED ' + r.url()))
  p.on('response', r => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) errs.push('HTTP ' + r.status() + ' ' + r.url()) })
  p.on('request', r => { const u = r.url(); if (!u.startsWith('http://localhost:' + port) && !u.startsWith('data:')) errs.push('EXTERNAL REQUEST ' + u) })
  await p.addInitScript(([mode, device]) => {
    if (location.pathname !== '/index.html') return
    if (mode === 'noads') window.GAME_NO_ADS = true
    const log = window.__log = [], store = window.__cg = { hordegunners_v1: JSON.stringify({ level: 3, coins: 40, squad: 2, tut: 15 }) }
    try { localStorage.setItem('hordegunners_v1', JSON.stringify({ level: 1, coins: 0 })) } catch (e) { }
    const audio = () => (typeof Sound !== 'undefined' && Sound.ctx) ? Sound.ctx.state : 'none'
    window.CrazyGames = { SDK: {
      environment: 'crazygames',
      init: () => { log.push('init'); return Promise.resolve() },
      game: {
        settings: { muteAudio: false },
        addSettingsChangeListener: f => { window.__cgSettings = f },
        loadingStart: () => log.push('loadingStart'), loadingStop: () => log.push('loadingStop'),
        gameplayStart: () => log.push('gameplayStart'), gameplayStop: () => log.push('gameplayStop'), happytime: () => log.push('happytime'),
      },
      user: { systemInfo: { device: { type: device } } },
      data: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); log.push('data.setItem') }, removeItem: k => { delete store[k] }, clear: () => { } },
      ad: {
        hasAdblock: () => Promise.resolve(mode === 'adblock'),
        requestAd: (type, cb) => {
          log.push('ad:' + type)
          if (mode === 'disabled') return setTimeout(() => { log.push('adError:adsDisabled'); cb.adError({ code: 'adsDisabled' }) }, 50)
          if (mode === 'fail' && type === 'rewarded') return setTimeout(() => { log.push('adError:unfilled'); cb.adError({ code: 'unfilled' }) }, 50)
          setTimeout(() => {
            log.push('adStarted'); cb.adStarted && cb.adStarted()
            setTimeout(() => { log.push('adEnd audio=' + audio() + ' shield=' + (document.getElementById('adShield') || {}).style?.display); cb.adFinished && cb.adFinished(); cb.adFinished && cb.adFinished() }, 400)
          }, 100)
        },
      },
    } }
  }, [mode, device])
  await p.goto(`http://localhost:${port}/host.html`)
  const f = await (await p.waitForSelector('#g')).contentFrame()
  await f.waitForFunction(() => typeof Game !== 'undefined' && Game.state === 'menu', null, { timeout: 90000 })
  await f.waitForTimeout(300)
  const L = () => f.evaluate(() => window.__log.slice())
  let log = await L()
  ok('init first, then loadingStart → loadingStop', log[0] === 'init' && log.indexOf('loadingStart') < log.indexOf('loadingStop') && log.includes('loadingStop'), log.join(' > '))
  ok('no gameplayStart on load', !log.includes('gameplayStart'))
  ok('platform save wins on load', await f.evaluate(() => Save.d.level === 3 && Save.d.squad === 2 && Save.d.coins === 40), await f.evaluate(() => 'level=' + Save.d.level))
  ok('touch layout from device type (' + device + ')', await f.evaluate(d => Input.touchUI === (d !== 'desktop'), device))
  // With adsDisabled the SDK only says so when an ad is requested; the buttons must vanish right then.
  const adsExpected = mode === 'ok' || mode === 'fail' || mode === 'disabled'
  ok('rewarded available = ' + adsExpected, await f.evaluate(() => Portal.rewardedAvailable) === adsExpected)
  // Host page never scrolls.
  await p.mouse.click(550, 450); await p.waitForTimeout(100)
  for (const k of ['Space', 'ArrowDown', 'PageDown', 'End', 'ArrowUp', 'ArrowLeft', 'ArrowRight']) await p.keyboard.press(k)
  await p.mouse.move(550, 450); await p.mouse.wheel(0, 900); await p.waitForTimeout(300)
  ok('host page did not scroll', await p.evaluate(() => scrollY) === 0, 'scrollY=' + await p.evaluate(() => scrollY))
  // PLAY → gameplayStart, no ad before the first level.
  await f.click('#bPlay', { force: true }); await f.waitForTimeout(300)
  log = await L()
  ok('PLAY → gameplayStart', log[log.length - 1] === 'gameplayStart' || log.slice(-2).includes('gameplayStart'))
  ok('no ad before the first level', !log.some(x => x.startsWith('ad:')))
  await f.evaluate(() => Game.pause()); await f.evaluate(() => Game.resume())
  log = await L()
  ok('pause → gameplayStop, resume → gameplayStart', log.slice(-2).join(',') === 'gameplayStop,gameplayStart', log.slice(-3).join(','))
  // Clear the level.
  await f.evaluate(BOT)
  await f.evaluate(async () => { for (let i = 0; i < 60 * 240 && Game.state === 'play'; i++) { Game.step(1 / 60); if (i % 600 === 0) await new Promise(r => setTimeout(r, 0)) } })
  await f.waitForFunction(() => !U.$('#results').hidden, null, { timeout: 8000 }).catch(() => {})
  log = await L()
  ok('level cleared → happytime + gameplayStop', log.includes('happytime') && log.lastIndexOf('gameplayStop') > log.lastIndexOf('gameplayStart'))
  const dblShown = await f.evaluate(() => !U.$('#rDouble').hidden)
  ok('double-coins button shown only with ads', dblShown === adsExpected)
  if (dblShown) {
    const before = await f.evaluate(() => Save.d.coins), total = await f.evaluate(() => Game.run.total)
    await f.click('#rDouble'); await f.waitForTimeout(900)
    const after = await f.evaluate(() => Save.d.coins)
    log = await L()
    if (mode === 'ok') {
      ok('rewarded ad: muted during ad, input blocked', log.some(x => /^adEnd audio=(suspended|interrupted) shield=block/.test(x)), log.filter(x => x.startsWith('adEnd')).join(','))
      ok('one ad = one reward (double coins)', after - before === total, `+${after - before} (expected +${total})`)
      ok('audio back after the ad', await f.evaluate(() => Sound.ctx.state === 'running'))
      ok('button gone after reward', await f.evaluate(() => U.$('#rDouble').hidden))
    } else ok('failed ad gives no reward', after === before, 'toast=' + await f.evaluate(() => U.$('#toast').textContent))
    if (mode === 'disabled') ok('adsDisabled hides every rewarded button at once', await f.evaluate(() => !Portal.rewardedAvailable && U.$('#rDouble').hidden && U.$('#adRecruit').hidden))
  }
  ok('saved through the Data module', await f.evaluate(() => { const d = JSON.parse(window.__cg.hordegunners_v1); return d.level === Save.d.level && d.coins === Save.d.coins }))
  // Free recruit in the hangar.
  await f.click('#rUpg')
  const recShown = await f.evaluate(() => !U.$('#adRecruit').hidden)
  ok('free-recruit button shown only with ads', recShown === (mode === 'ok' || mode === 'fail'))
  if (recShown && mode === 'ok') {
    await f.click('#adRecruit'); await f.waitForTimeout(900)
    ok('free recruit granted once', await f.evaluate(() => Game.bonusRecruit === 1 && U.$('#adRecruit').hidden))
  }
  // Next level: midgame ad allowed now (after a level), then gameplayStart.
  const nAds = (await L()).filter(x => x === 'ad:midgame').length
  await f.click('#gPlay'); await f.waitForTimeout(900)
  log = await L()
  ok('midgame ad between levels ' + (mode === 'ok' || mode === 'fail' ? 'requested' : 'skipped'), (log.filter(x => x === 'ad:midgame').length > nAds) === (mode === 'ok' || mode === 'fail'))
  ok('next level running, gameplayStart after the ad', await f.evaluate(() => Game.state === 'play') && log[log.length - 1] === 'gameplayStart', log.slice(-4).join(' > '))
  if (mode === 'ok') ok('free recruit joined', await f.evaluate(() => Game.squad.filter(s => s.temp).length === 8))
  // Game over → revive (once).
  await f.evaluate(() => { window.__bot = null; Game.run.lastStand = true; Game.run.shieldUntil = 0; for (const s of Game.squad) Game.damageSoldier(s, 999) })
  await f.waitForTimeout(1700)
  const deadShown = await f.evaluate(() => !U.$('#dead').hidden)
  ok('revive offered only with ads', deadShown === (mode === 'ok' || mode === 'fail'))
  if (deadShown) {
    ok('revive and "No thanks" are the same size', await f.evaluate(() => { const a = U.$('#dRevive').getBoundingClientRect(), b = U.$('#dGiveUp').getBoundingClientRect(); return Math.abs(a.width - b.width) < 2 && Math.abs(a.height - b.height) < 2 }))
    await f.click('#dRevive'); await f.waitForTimeout(900)
    if (mode === 'ok') {
      ok('revived and playing', await f.evaluate(() => Game.state === 'play' && Game.aliveCount() > 0))
      await f.evaluate(() => { Game.run.lastStand = true; Game.run.shieldUntil = 0; for (const s of Game.squad) Game.damageSoldier(s, 999) }); await f.waitForTimeout(1700)
      ok('revive only once per run', await f.evaluate(() => U.$('#dead').hidden && !U.$('#results').hidden))
      await f.evaluate(() => { Game.start(3); Game.run.lastStand = true; Game.run.shieldUntil = 0; for (const s of Game.squad) Game.damageSoldier(s, 9999) }); await f.waitForTimeout(1700)
      ok('no revive ad on the next defeat (3 minute gap)', await f.evaluate(() => U.$('#dead').hidden && !U.$('#results').hidden))
    } else ok('failed revive ad → no revive', await f.evaluate(() => Game.state !== 'play'))
  }
  // Platform mute setting wins.
  await f.evaluate(() => window.__cgSettings({ muteAudio: true }))
  ok('CrazyGames mute setting mutes the game', await f.evaluate(() => Sound.muted && Sound.master.gain.value < 0.5 || Sound.platformMute))
  await f.evaluate(() => window.__cgSettings({ muteAudio: false }))
  log = await L()
  const ev = log.filter(x => x === 'gameplayStart' || x === 'gameplayStop')
  ok('never the same gameplay event twice in a row', !ev.some((x, i) => i && x === ev[i - 1]), ev.join(','))
  let inAd = false, during = false
  for (const x of log) { if (x === 'adStarted') inAd = true; else if (x.startsWith('adEnd') || x.startsWith('adError')) inAd = false; else if (inAd && /^gameplay|happytime/.test(x)) during = true }
  ok('no events while an ad plays', !during)
  ok('no errors, no external requests', !errs.length, errs.join(' | ') || 'none')
  console.log('mode=' + mode + ' device=' + device)
  console.log(out.join('\n'))
  console.log('SDK calls: ' + log.filter(x => x !== 'data.setItem').join(' > '))
  console.log(out.some(l => l.startsWith('FAIL')) ? 'PORTAL TEST: FAILURES' : 'PORTAL TEST: ALL PASSED')
  await b.close(); srv.close()
})()
