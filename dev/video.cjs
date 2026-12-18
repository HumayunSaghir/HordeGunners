// Store preview video (no sound): opens on the cover image, then real gameplay recorded on the GPU
// with the browser's MediaRecorder (MP4/H.264 in Chrome, so no converter is needed).
// node dev/video.cjs <WxH> <cover.jpg> <out.mp4>
const { launch, watch, ready, url, BOT, STAGE } = require('./lib.cjs'), path = require('path'), fs = require('fs')
const [size = '1920x1080', cover = 'store/cover-1920x1080.jpg', out = 'store/preview-landscape-1920x1080.mp4'] = process.argv.slice(2)
const [W, H] = size.split('x').map(Number)
;(async () => {
  const b = await launch({ headed: true }), errs = []
  const p = await b.newPage({ viewport: { width: Math.round(W / 1.5), height: Math.round(H / 1.5) }, deviceScaleFactor: 1.5 }); watch(p, errs)
  await p.addInitScript(() => { window.__fixedRes = true; try { localStorage.setItem('hordegunners_v1', JSON.stringify({ quality: 2, tut: 15, sound: false })) } catch (e) { } })
  await p.goto(url()); await ready(p)
  await p.evaluate(BOT); await p.evaluate(STAGE)
  await p.mouse.move(1, 1)
  const coverUrl = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(__dirname, '..', cover)).toString('base64')
  const res = await p.evaluate(async ([W, H, coverUrl]) => {
    const wait = s => new Promise(r => setTimeout(r, s * 1000))
    const rc = document.createElement('canvas'); rc.width = W; rc.height = H
    const g = rc.getContext('2d')
    const img = new Image(); img.src = coverUrl; await img.decode()
    const mime = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9'].find(t => MediaRecorder.isTypeSupported(t))
    // Banners are DOM text in the game; draw them into the video too.
    let banner = null
    const ob = UI.banner.bind(UI)
    UI.banner = (text, color, dur) => { banner = { text, color: color || '#fff', t0: performance.now(), dur: (dur || 1.2) * 1000 }; ob(text, color, dur) }
    const glc = U.$('#gl'), hud = U.$('#hud2d')
    let showCover = true
    const compose = () => {
      if (showCover) { g.drawImage(img, 0, 0, W, H); return }
      g.drawImage(glc, 0, 0, W, H); g.drawImage(hud, 0, 0, W, H)
      if (banner) {
        const t = (performance.now() - banner.t0) / banner.dur
        if (t > 1) banner = null
        else {
          const a = t < 0.12 ? t / 0.12 : t > 0.8 ? (1 - t) / 0.2 : 1, s = t < 0.12 ? 0.5 + t * 5 : 1
          const fs = Math.round(Math.min(W, H) * 0.085 * s)
          g.save(); g.globalAlpha = a; g.font = `900 ${fs}px "Arial Black","Segoe UI",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'
          g.lineWidth = fs * 0.12; g.strokeStyle = '#000a'; g.strokeText(banner.text, W / 2, H * 0.3); g.fillStyle = banner.color; g.fillText(banner.text, W / 2, H * 0.3); g.restore()
        }
      }
    }
    // Copy each frame right after the game draws it.
    const od = Game.draw.bind(Game)
    Game.draw = dt => { od(dt); compose() }
    // Warm up the encoder (its first start can stall the page).
    { const w = new MediaRecorder(rc.captureStream(30), { mimeType: mime }); w.start(100); await wait(1.5); w.stop(); await wait(0.3) }
    const hideUI = () => { for (const id of ['#hud', '#menu']) U.$(id).hidden = true; UI.hideAll(); U.$('#banner').style.visibility = 'hidden' }
    // Scene A ready behind the cover: a level in full swing.
    const cam = W > H ? [0, 5.4, 7.4, 0, 1.2, -12] : undefined // landscape: closer than the game camera
    window.__stage({ level: 5, squad: 4, wpn: 2, pre: 9, horde: 26, near: -28, far: -12, cam })
    window.__botSpeed = 7
    const c = Ents.makeCrate(Game.squadX, -26, 'weapon', 7); c.hits = 7
    hideUI()
    const rec = new MediaRecorder(rc.captureStream(30), { mimeType: mime, videoBitsPerSecond: 6e6 }), chunks = []
    rec.ondataavailable = e => e.data.size && chunks.push(e.data)
    rec.start(250)
    const t0 = performance.now()
    await wait(0.9); showCover = false
    await wait(2.8)
    // Air support sweeps the horde mid-scene.
    try { Game.run.event = 'air'; Ops.trigger(Game.run) } catch (e) { }
    await wait(4.8)
    // Scene B: the boss fight with machine guns, ending in the boss's defeat.
    window.__stage({ level: 9, squad: 6, wpn: 6, boss: true, bossZ: -22, horde: 22, near: -30, far: -12, throwT: 1.2, cam })
    for (const s of Game.squad) s.hp = s.max = 1e6
    hideUI(); U.$('#hud').hidden = true
    Ents.boss.max = Ents.boss.hp = 1e9
    await wait(6.8)
    Ents.boss.hp = 0.5
    await wait(2.6)
    rec.stop(); await new Promise(r => rec.onstop = r)
    Game.draw = od
    const blob = new Blob(chunks, { type: mime }), buf = new Uint8Array(await blob.arrayBuffer())
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000))
    return { mime, secs: (performance.now() - t0) / 1000, b64: btoa(s) }
  }, [W, H, coverUrl])
  const file = path.join(__dirname, '..', res.mime.startsWith('video/mp4') ? out : out.replace(/\.mp4$/, '.webm'))
  fs.writeFileSync(file, Buffer.from(res.b64, 'base64'))
  console.log('saved', path.relative(path.join(__dirname, '..'), file), res.mime, res.secs.toFixed(1) + ' s', (fs.statSync(file).size / 1e6).toFixed(1) + ' MB', errs.join(' | ') || 'no errors')
  await b.close()
})()
