// Lists gunshot onsets in recordings (time, peak, gap to the next shot) to pick single shots.
const { chromium } = require('playwright'), fs = require('fs'), http = require('http'), path = require('path')
const files = process.argv.slice(2)
const srv = http.createServer((q, r) => { if (q.url === '/') return r.end('<body></body>'); const f = files[+q.url.slice(1)]; if (!f) { r.statusCode = 404; return r.end() } fs.createReadStream(f).pipe(r) }).listen(0)
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage()
  await p.goto('http://localhost:' + srv.address().port + '/')
  for (let i = 0; i < files.length; i++) {
    const r = await p.evaluate(async i => {
      const a = await new OfflineAudioContext(1, 44100, 44100).decodeAudioData(await (await fetch('/' + i)).arrayBuffer())
      const d = a.getChannelData(0), sr = a.sampleRate, W = Math.floor(sr * 0.002), env = []
      for (let s = 0; s + W < d.length; s += W) { let m = 0; for (let k = s; k < s + W; k++) m = Math.max(m, Math.abs(d[k])); env.push(m) }
      let peak = 0; for (const v of env) peak = Math.max(peak, v)
      const on = []; let quiet = 0
      for (let k = 0; k < env.length; k++) { if (env[k] > peak * 0.35 && quiet > 20) { on.push(k) ; quiet = 0 } else if (env[k] < peak * 0.12) quiet++; else quiet = 0 }
      const t = on.map(k => k * W / sr)
      return { dur: a.duration.toFixed(1), sr, ch: a.numberOfChannels, peak: peak.toFixed(2), n: t.length, on: t.slice(0, 14).map((x, j) => x.toFixed(2) + (t[j + 1] ? '(+' + (t[j + 1] - x).toFixed(2) + ')' : '')).join(' ') }
    }, i)
    console.log(path.basename(path.dirname(files[i])) + '/' + path.basename(files[i]), JSON.stringify(r))
  }
  await b.close(); srv.close()
})()
