// Contact sheet of a video: frames at several times, to check a recording without extra tools.
// node dev/frames.cjs <video> <out.jpg> [times comma-separated]
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), http = require('http')
const [video, out = 'dev/out/frames.jpg', times = '0.3,1.5,3,5,7,8.8,10,12,14,15.8,16.8,17.8'] = process.argv.slice(2)
const file = path.resolve(video)
const srv = http.createServer((q, r) => {
  if (q.url === '/') { r.setHeader('content-type', 'text/html'); return r.end('<body style="margin:0;background:#000"></body>') }
  r.setHeader('content-type', 'video/mp4'); fs.createReadStream(file).pipe(r)
}).listen(0)
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: 1600, height: 1000 } })
  await p.goto('http://localhost:' + srv.address().port + '/')
  const info = await p.evaluate(async ts => {
    const v = document.createElement('video'); v.src = '/v.mp4'; v.muted = true; await new Promise((r, j) => { v.onloadeddata = r; v.onerror = () => j('cannot decode') })
    const cols = 4, rows = Math.ceil(ts.length / cols), tw = 400, th = Math.round(400 * v.videoHeight / v.videoWidth)
    const c = document.createElement('canvas'); c.width = tw * cols; c.height = (th + 20) * rows; document.body.appendChild(c)
    const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height)
    // Play through (recorded MP4s are often not seekable) and grab each frame as its time passes.
    let i = 0, frames = 0
    await new Promise(res => {
      const grab = (now, meta) => {
        frames++
        while (i < ts.length && meta.mediaTime >= ts[i]) {
          const x = (i % cols) * tw, y = Math.floor(i / cols) * (th + 20)
          g.drawImage(v, x, y, tw, th); g.fillStyle = '#fff'; g.font = '14px sans-serif'; g.fillText(ts[i] + ' s (' + meta.mediaTime.toFixed(2) + ')', x + 4, y + th + 15); i++
        }
        if (!v.ended) v.requestVideoFrameCallback(grab)
      }
      v.requestVideoFrameCallback(grab); v.onended = res; v.play()
    })
    return { w: v.videoWidth, h: v.videoHeight, d: v.duration, played: v.currentTime, frames, cw: c.width, ch: c.height }
  }, times.split(',').map(Number))
  const el = await p.$('canvas'); await el.screenshot({ path: out, type: 'jpeg', quality: 80 })
  console.log(JSON.stringify(info)); await b.close(); srv.close()
})()
