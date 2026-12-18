// Decodes audio files in Chrome and prints duration, channels and a loudness profile.
// node dev/bake/audio-analyze.cjs <file>...
const { chromium } = require('playwright'), fs = require('fs'), http = require('http'), path = require('path')
const files = process.argv.slice(2)
const srv = http.createServer((q, r) => { if (q.url === '/') return r.end('<body></body>'); const f = files[+q.url.slice(1)]; if (!f) { r.statusCode = 404; return r.end() } r.setHeader('content-type', 'application/octet-stream'); fs.createReadStream(f).pipe(r) }).listen(0)
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage()
  await p.goto('http://localhost:' + srv.address().port + '/')
  for (let i = 0; i < files.length; i++) {
    const r = await p.evaluate(async i => {
      const buf = await (await fetch('/' + i)).arrayBuffer()
      const ac = new OfflineAudioContext(2, 44100, 44100)
      const a = await ac.decodeAudioData(buf)
      const d = a.getChannelData(0), sr = a.sampleRate, seg = Math.floor(sr * 2), prof = []
      let peak = 0
      for (let s = 0; s < d.length; s += seg) { let e = 0; for (let k = s; k < Math.min(d.length, s + seg); k++) { e += d[k] * d[k]; peak = Math.max(peak, Math.abs(d[k])) } prof.push(Math.round(Math.sqrt(e / seg) * 100)) }
      return { dur: a.duration.toFixed(1), ch: a.numberOfChannels, sr, peak: peak.toFixed(2), rms2s: prof.join(' ') }
    }, i)
    console.log(path.basename(files[i]), JSON.stringify(r))
  }
  await b.close(); srv.close()
})()
