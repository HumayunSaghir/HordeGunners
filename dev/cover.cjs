// Store covers from a real render on the GPU, with the title on top.
// node dev/cover.cjs <WxH> <out.jpg> [title: top|left|none]
const { launch, watch, ready, url, STAGE } = require('./lib.cjs'), path = require('path')
const [size = '1920x1080', out = 'store/cover-1920x1080.jpg', pos = 'top'] = process.argv.slice(2)
const [W, H] = size.split('x').map(Number)
;(async () => {
  const b = await launch({ headed: true, args: [`--window-size=${Math.min(W, 1600)},${Math.min(H, 1000)}`] }), errs = []
  // Render at a smaller CSS size with a higher pixel ratio: the same picture, sharper edges.
  const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1.5 }); watch(p, errs)
  await p.addInitScript(() => { window.__fixedRes = true; try { localStorage.setItem('hordegunners_v1', JSON.stringify({ quality: 2, tut: 15, sound: false })) } catch (e) { } })
  await p.goto(url()); await ready(p)
  await p.evaluate(STAGE)
  const portrait = W / H < 0.9, square = Math.abs(W / H - 1) < 0.1
  const cam = portrait ? [2.2, 6.4, 8.8, -0.4, 1.2, -13] : square ? [2.4, 3.2, 9.6, -0.5, 4.2, -12] : [3.2, 4.6, 8.2, -0.6, 2.2, -12]
  const bossX = portrait || square ? -0.8 : 2.1
  await p.evaluate(([cam, bossX]) => window.__stage({ level: 9, squad: 6, wpn: 6, horde: 75, tough: true, boss: true, bossZ: -27, bossX, x: 0.5, near: -24, far: -10, brutes: 0.14, cam }), [cam, bossX])
  await p.evaluate(async () => { for (let i = 0; i < 30; i++) { Game.step(1 / 60) } })
  await p.waitForTimeout(1600)
  // Freeze the action mid-blast (rendering continues, simulation stops) and hide the HUD.
  await p.evaluate(() => { Game.state = 'paused'; for (const z of Ents.live) { z.flash = 0; z.burn = 0 } Ents.boss.flash = 0; Ents.boss.state = 'throw'; Ents.boss.actT = 0.25; for (const s of Game.squad) s.hurtT = 0; U.$('#hud').hidden = true; U.$('#hud2d').style.display = 'none' })
  await p.waitForTimeout(400)
  if (pos !== 'none') await p.evaluate(([pos, W, H]) => {
    const d = document.createElement('div')
    const big = Math.round(Math.min(innerWidth, innerHeight) * (pos === 'left' ? 0.19 : innerWidth === innerHeight ? 0.14 : 0.17))
    d.innerHTML = `<div style="position:fixed;inset:0;pointer-events:none;background:${pos === 'left' ? 'linear-gradient(90deg,#140a1cd0,#140a1c00 55%)' : 'linear-gradient(#140a1cd8,#140a1c00 40%)'}"></div>
      <img src="title.svg" alt="" style="position:fixed;${pos === 'left' ? 'left:5%;top:9%' : 'left:50%;transform:translateX(-50%);top:4%'};height:${Math.round(big * (pos === "left" ? 1.8 : 2.1))}px;filter:drop-shadow(2px 6px 2px #0007)">`
    document.body.appendChild(d)
  }, [pos, W, H])
  await p.waitForTimeout(300)
  await p.screenshot({ path: path.join(__dirname, '..', out), type: 'jpeg', quality: 90, scale: 'css' })
  const fs = require('fs')
  console.log('saved', out, (fs.statSync(path.join(__dirname, '..', out)).size / 1024).toFixed(0) + ' KB', errs.join(' | ') || 'no errors')
  await b.close()
})()
