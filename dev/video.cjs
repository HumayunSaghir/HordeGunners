// Store preview video (no sound): opens on the cover image, then three staged scenes of the real game.
// Rendered frame by frame at 60 fps on a virtual clock (normal game speed, no dropped frames), encoded with WebCodecs.
// node dev/video.cjs <WxH> <cover.jpg> <out.mp4>
const { launch, watch, ready, url, STAGE } = require('./lib.cjs'), mp4 = require('./mp4.cjs'), path = require('path'), fs = require('fs')
const [size = '1920x1080', cover = 'store/cover-1920x1080.jpg', out = 'store/preview-landscape-1920x1080.mp4'] = process.argv.slice(2)
const [W, H] = size.split('x').map(Number), FPS = 60
;(async () => {
  const b = await launch({ headed: true }), errs = []
  const p = await b.newPage({ viewport: { width: Math.round(W / 1.5), height: Math.round(H / 1.5) }, deviceScaleFactor: 1.5 }); watch(p, errs)
  await p.addInitScript(() => { window.__fixedRes = true; try { localStorage.setItem('hordegunners_v1', JSON.stringify({ quality: 2, tut: 15, sound: false })) } catch (e) { } })
  await p.goto(url()); await ready(p); await p.waitForFunction(() => !document.getElementById('loading'))
  await p.evaluate(STAGE)
  const frames = []; let desc = null
  await p.exposeFunction('__chunks', list => { for (const c of list) { frames.push({ key: c.key, t: c.t, data: Buffer.from(c.b, 'base64') }); if (c.desc) desc = Buffer.from(c.desc, 'base64') } })
  const coverUrl = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(__dirname, '..', cover)).toString('base64')
  await p.evaluate(async ([W, H, FPS, coverUrl]) => {
    const rc = document.createElement('canvas'); rc.width = W; rc.height = H
    const g = rc.getContext('2d'), img = new Image(); img.src = coverUrl; await img.decode()
    const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s) }
    let queue = [], failed = null, n = 0
    const enc = new VideoEncoder({ error: e => failed = e, output: (c, meta) => { const u = new Uint8Array(c.byteLength); c.copyTo(u); const d = meta?.decoderConfig?.description; queue.push({ key: c.type === 'key', t: c.timestamp, b: b64(u), desc: d ? b64(new Uint8Array(d.buffer || d)) : null }) } })
    enc.configure({ codec: 'avc1.64002a', width: W, height: H, bitrate: 13e6, framerate: FPS, latencyMode: 'quality', avc: { format: 'avc' } })
    const tickTask = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0) })
    const push = async () => {
      const f = new VideoFrame(rc, { timestamp: Math.round(n * 1e6 / FPS), duration: Math.round(1e6 / FPS) }); enc.encode(f, { keyFrame: n % FPS === 0 }); f.close(); n++
      while (enc.encodeQueueSize > 4) await tickTask()
      if (failed) throw failed
      if (queue.length > 40) { const q = queue; queue = []; await __chunks(q) }
    }
    // The game runs on a virtual clock from here on.
    let now = performance.now(); performance.now = () => now; window.requestAnimationFrame = () => 0
    let banner = null
    UI.banner = (text, color, dur) => { banner = { text, color: color || '#fff', t0: now, dur: (dur || 1.2) * 1000 } }
    const glc = U.$('#gl'), hud = U.$('#hud2d')
    Game.damageSoldier = () => { } // no hurt flashes
    const step = () => { now += 1000 / FPS; Game.loop(now) }
    const compose = () => {
      g.drawImage(glc, 0, 0, W, H); g.drawImage(hud, 0, 0, W, H)
      if (!banner) return
      const t = (now - banner.t0) / banner.dur
      if (t > 1) { banner = null; return }
      const a = t < .12 ? t / .12 : t > .8 ? (1 - t) / .2 : 1, fs = Math.round(Math.min(W, H) * .085 * (t < .12 ? .5 + t * 4.2 : 1))
      g.save(); g.globalAlpha = a; g.font = `900 ${fs}px "Arial Black","Segoe UI",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'
      g.lineWidth = fs * .12; g.strokeStyle = '#000a'; g.strokeText(banner.text, W / 2, H * .3); g.fillStyle = banner.color; g.fillText(banner.text, W / 2, H * .3); g.restore()
    }
    const cam = W > H ? [0, 6.6, 9, 0, .9, -12] : undefined // landscape: closer than the game camera
    const row = (z, hp, type = 0) => { for (let x = -3.9; x <= 4; x += 1.12) { const u = Ents.spawnZombie(Math.random() < .05 ? 2 : type, x + U.rand(-.3, .3), z + U.rand(-.5, .5), hp); if (u) u.speed *= .9 } }
    const horde = (from, to, hp) => { for (let z = from; z > to; z -= 1.15) row(z, hp) }
    const box = (x, z, reward, hits) => { const c = Ents.makeCrate(x, z, reward, hits); if (c) c.hits = hits }
    const scene = async (o, secs, prep, each) => {
      window.__stage({ ...o, cam })
      UI.hideAll(); Ents.clearZombies(); Game.pending.length = 0; FX.reset()
      prep()
      const g0 = now, amp = o.amp || 2.2
      window.__bot = h => { const tx = amp * Math.sin((now - g0) / 1000 * 1.35 + (o.phase || 0)), d = tx - Game.squadX; Game.squadX += Math.sign(d) * Math.min(Math.abs(d), 7 * h) }
      for (let i = 0; i < 25; i++) step()
      banner = null
      for (let i = 0; i < secs * FPS; i++) { if (each) each(i / FPS); step(); compose(); await push() }
    }
    for (let i = 0; i < .8 * FPS; i++) { g.drawImage(img, 0, 0, W, H); await push() }
    // 1: a packed bridge at sunset; containers blow holes in the horde and hand out a better gun.
    await scene({ level: 2, squad: 8, wpn: 3, phase: .3 }, 5.4, () => { horde(-11, -54, 6); box(2.4, -13, 'grenade', 55); box(-2.3, -20, 'weapon', 60); box(2.3, -30, 'grenade', 60) })
    // 2: the neon city, a faster gun and the helicopter's rockets.
    await scene({ level: 5, squad: 10, wpn: 9, phase: 2.8 }, 5, () => { horde(-10, -52, 5); Game.run.event = 'air'; Ops.trigger(Game.run); box(-2.4, -18, 'grenade', 90) })
    // 3: the boss, ending in its defeat.
    let done = false
    await scene({ level: 9, squad: 10, wpn: 13, boss: true, bossZ: -17, throwT: 1, amp: 1.8 }, 6.4, () => { horde(-20, -44, 5); Ents.boss.max = Ents.boss.hp = 30000 },
      t => { const B = Ents.boss; if (!B || done) return; if (t < 3.9) B.hp = Math.max(B.hp, B.max * (1 - t * .17)); else { B.hp = .5; done = true } })
    await enc.flush(); if (failed) throw failed
    await __chunks(queue)
  }, [W, H, FPS, coverUrl])
  if (frames.some((f, i) => i && f.t <= frames[i - 1].t)) throw new Error('reordered frames')
  const file = path.join(__dirname, '..', out)
  fs.writeFileSync(file, mp4(frames, desc, W, H, FPS))
  console.log('saved', out, (frames.length / FPS).toFixed(1) + ' s', (fs.statSync(file).size / 1e6).toFixed(1) + ' MB', errs.join(' | ') || 'no errors')
  await b.close()
})().catch(e => { console.error('FAIL', e.message); process.exit(1) })
