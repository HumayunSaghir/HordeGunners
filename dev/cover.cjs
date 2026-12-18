// Store covers: a staged hero shot with the game's own models (lead zombie, horde, blast) and the title.
// node dev/cover.cjs <WxH> <out.jpg>     no text but the title, no borders, no icons (CrazyGames cover rules)
const { launch, watch, ready, url } = require('./lib.cjs'), path = require('path'), fs = require('fs')
const [size = '1920x1080', out = 'store/cover-1920x1080.jpg'] = process.argv.slice(2)
const [W, H] = size.split('x').map(Number)
// Camera [position, target], lens, hero [x, z, scale, yaw], blast [x, y, z], title box in % of the frame.
const SHOTS = {
  wide: { cam: [0, 2.05, 2.35, 0, 1.75, -10], fov: 39, hero: [.8, -.1, 1.5, -.2], blast: [-4.6, 2, -15], title: { left: 4, top: 6, width: 48 } },
  tall: { cam: [0, 2.0, 2.75, 0, 2.75, -10], fov: 50, hero: [.1, -.1, 1.5, -.04], blast: [-3.2, 2, -15], title: { left: 6, top: 3.5, width: 88 } },
  square: { cam: [0, 2.0, 2.5, 0, 2.75, -10], fov: 44, hero: [.14, -.1, 1.5, -.05], blast: [-3.6, 2, -15], title: { left: 14, top: 3, width: 72 } },
}
const shot = W / H > 1.2 ? SHOTS.wide : W / H < 0.8 ? SHOTS.tall : SHOTS.square
if (process.env.SHOT) Object.assign(shot, JSON.parse(process.env.SHOT))
;(async () => {
  const b = await launch({ headed: true }), errs = []
  const k = W > 1000 ? 1.5 : 1
  const p = await b.newPage({ viewport: { width: Math.round(W / k), height: Math.round(H / k) }, deviceScaleFactor: k * (W > 1000 ? 1 : 2) }); watch(p, errs)
  await p.addInitScript(() => { window.__fixedRes = true; try { localStorage.setItem('hordegunners_v1', JSON.stringify({ level: 7, quality: 2, tut: 15, sound: false, squad: 6, plays: 3 })) } catch (e) { } })
  await p.goto(url()); await ready(p); await p.waitForFunction(() => !document.getElementById('loading'))
  await p.evaluate(shot => {
    let seed = 11; const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647 }
    Game.start(7); Game.state = 'paused'; UI.hideAll(); UI.hint(null)
    for (const id of ['#hud', '#hud2d', '#banner', '#note', '#toast']) U.$(id).style.display = 'none'
    Game.pending.length = 0; Ents.clearAll(); FX.reset(); Bridge.rail.visible = false
    Game.renderer.setPixelRatio(devicePixelRatio); Game.renderer.setSize(innerWidth, innerHeight, false)
    Game.placeCamera = function () { const c = shot.cam; this.cam.fov = shot.fov; this.cam.updateProjectionMatrix(); this.cam.position.set(c[0], c[1], c[2]); this.cam.lookAt(c[3], c[4], c[5]) }
    // The horde fills the bridge behind the hero.
    for (let r = 0; r < 24; r++) for (let j = 0; j < 8; j++) {
      const x = -4.3 + j * 1.2 + rnd(-.35, .35), z = -5.2 - r * 1.35 + rnd(-.4, .4)
      const u = Ents.spawnZombie(rnd(0, 1) < .1 && !(shot.title.width < 60 && x < .6 && z > -16) ? 2 : 0, x, z, 1); if (!u) continue
      u.yaw = -x * .08 + rnd(-.2, .2); u.animT = rnd(0, 3); u.look.glow = 1.6
    }
    const [x, z, scale, yaw] = shot.hero, h = Ents.spawnZombie(2, x, z, 1)
    Object.assign(h, { model: 4, scale, sx: 1, yaw, guard: true, restPose: .35, animT: .2 })
    Object.assign(h.look, { glow: 1.5, seed: 3, blood: .3, c3: rgb(0x282320), c0: rgb(0x454a4b) })
    Game.squad.length = 0
    Ents.rings.visible = false
    const L = (c, i, d, x, y, z) => { const l = new T.PointLight(c, i, d, 1.6); l.position.set(x, y, z); Game.scene.add(l) }
    L(0xff6a20, 26, 7, shot.hero[0] - 1.7, 2.5, shot.hero[1] - 1.1); L(0xff9a50, 14, 6, shot.hero[0] + 1.6, 2.3, shot.hero[1] - .9)
    L(0xcfe6ff, 5, 5, shot.hero[0] - .7, 2.5, shot.hero[1] + 1.9)
    // No stray weather specks over the faces.
    Game.scene.traverse(o => { if (o.isPoints && o.material.isPointsMaterial) o.visible = false })
    Game.draw(.016)
  }, shot)
  await p.waitForTimeout(700)
  // Blast, embers and muzzle flashes, then freeze the particles.
  await p.evaluate(shot => {
    const [x, y, z] = shot.blast
    FX.explosion(x, y, z, 1.9); FX.explosion(x + 7, y - .4, z - 6, 1.3)
    for (let i = 0; i < 9; i++) FX.update(1 / 60)
    for (let i = 0; i < 46; i++) FX.add(FX.glow, U.rand(-4, 4), U.rand(.2, 4.4), U.rand(-6, 2), 0, 0, 0, 9, U.rand(.02, .06), .02, 0xff7a20, 0xff5a10)
    FX.update = () => { }; FX.shake = 0
    const t = shot.title, d = document.createElement('div')
    d.innerHTML = `<div style="position:fixed;inset:0;background:radial-gradient(ellipse at 55% 55%,#0000 45%,#0a0508b8 108%),linear-gradient(#0a0508c0,#0a050800 ${shot.title.width > 60 ? 42 : 30}%)"></div>
      <img src="title.svg" alt="" style="position:fixed;left:${t.left}%;top:${t.top}%;width:${t.width}%;filter:drop-shadow(0 .5vmin 0 #1a0a06) drop-shadow(0 1.2vmin 2vmin #000b)">`
    document.body.appendChild(d); U.$('#gl').style.filter = 'contrast(1.08) saturate(1.15)'
  }, shot)
  await p.waitForTimeout(700)
  const file = path.join(__dirname, '..', out)
  let img = await p.screenshot({ type: 'png' })
  // Downscale in the browser so the edges are smooth at the exact store size.
  const jpg = await p.evaluate(async ([b64, W, H]) => { const i = new Image(); i.src = 'data:image/png;base64,' + b64; await i.decode(); const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, W, H); return c.toDataURL('image/jpeg', .92).split(',')[1] }, [img.toString('base64'), W, H])
  fs.writeFileSync(file, Buffer.from(jpg, 'base64'))
  console.log('saved', out, (fs.statSync(file).size / 1024).toFixed(0) + ' KB', errs.join(' | ') || 'no errors')
  await b.close()
})()
