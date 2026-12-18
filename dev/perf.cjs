// Frame-time measurement on the real GPU during a busy level (bot playing, big squad, automatic rifle).
// node dev/perf.cjs [desktop|phone] [level] [seconds]   phone = 390x844 touch, DPR 2.75, CPU throttled 2x
const { launch, watch, ready, url, BOT } = require('./lib.cjs')
const [mode = 'desktop', level = '8', secs = '20'] = process.argv.slice(2)
;(async () => {
  const phone = mode === 'phone'
  const b = await launch({ headed: true }), errs = []
  const ctx = await b.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2.75, isMobile: true, hasTouch: true } : { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 })
  const p = await ctx.newPage(); watch(p, errs)
  await p.addInitScript(() => { try { localStorage.setItem('hordegunners_v1', JSON.stringify({ tut: 15, squad: 6, weaponLv: +(new URLSearchParams(location.search).get('w') || 4), dmgLv: 8, rateLv: 6 })) } catch (e) { } })
  if (phone) { const s = await ctx.newCDPSession(p); await s.send('Emulation.setCPUThrottlingRate', { rate: 2 }) }
  await p.goto(url() + '?w=' + (process.env.WPN || 4)); await ready(p)
  console.log('Renderer',await p.evaluate(()=>{
    const gl=Game.renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info')
    return gl.getParameter(debug?debug.UNMASKED_RENDERER_WEBGL:gl.RENDERER)
  }))
  await p.evaluate(BOT)
  await p.evaluate(l => Game.start(+l), level)
  if (process.env.EVAL) await p.evaluate(process.env.EVAL)
  // Stress: keep the road full of zombies (up to the cap) for the whole measurement.
  if(process.env.STRESS === "1") await p.evaluate(() => setInterval(() => { for (let i = 0; i < 12 && Ents.live.length < Ents.zMax; i++) { const z = Ents.spawnZombie(Math.random() < 0.15 ? 2 : Math.random() < 0.3 ? 1 : 0, U.rand(-4.5, 4.5), U.rand(-44, -18), 3); if (z) z.speed *= 0.6 } }, 100))
  await p.waitForTimeout(3000)
  const r = await p.evaluate(async secs => {
    const ft = []; let last = performance.now(), maxZ = 0, maxB = 0, maxP = 0
    await new Promise(res => {
      const f = now => { ft.push(now - last); last = now; maxZ = Math.max(maxZ, Ents.live.length); maxB = Math.max(maxB, Bullets.n); maxP = Math.max(maxP, FX.glow.n); if (ft.length < secs * 200 && performance.now() - (window.__t0 || (window.__t0 = now)) < secs * 1000) requestAnimationFrame(f); else res() }
      requestAnimationFrame(f)
    })
    ft.sort((a, b) => a - b)
    const avg = ft.reduce((a, b) => a + b, 0) / ft.length
    return { frames: ft.length, fps: (1000 / avg).toFixed(1), p95: ft[Math.floor(ft.length * 0.95)].toFixed(1), worst: ft[ft.length - 1].toFixed(1), dyn: Game.dynScale.toFixed(2), pr: Game.renderer.getPixelRatio().toFixed(2), maxZombies: maxZ, maxBullets: maxB, maxGlow: maxP, state: Game.state, calls: Game.renderer.info.render.calls, tris: Game.renderer.info.render.triangles }
  }, +secs)
  console.log(mode, 'L' + level, JSON.stringify(r))
  console.log(errs.join('\n') || 'no errors')
  await b.close()
})()
