// Bakes the CC0 gunshot recordings and music into small MP3s embedded in game scripts.
// Chrome decodes the sources (WAV/OGG); lamejs encodes MP3 (decodes in every browser).
//   game/js/assets-sfx.js   window.ASSET_SFX = { pistol: [b64, ...], ... }   (loaded at start, small)
// Pass --sfx to rebuild only the gunshots, --menu to rebuild only the menu music.
//   game/js/music-*.js      window.ASSET_MUSIC.<name> = b64                    (loaded after the menu shows)
// node dev/bake/audio-bake.cjs
const { chromium } = require('playwright'), fs = require('fs'), http = require('http'), path = require('path')
let lame = null // ESM module, loaded below
const SRC = path.join(__dirname, '..', '..', 'assets-src')

// [file, onset seconds, length seconds, gain] — onsets found with dev/bake/shots-analyze.cjs.
// Automatic weapons use the last shot of a burst so the shot keeps its natural tail.
const SHOTS = {
  ak47: [['sfx/ak47_c27.wav', 1.10, 0.5], ['sfx/ak47_c29.wav', 1.25, 0.5], ['sfx/ak47_c31.wav', 0.44, 0.5], ['sfx/ak47_c31.wav', 4.50, 0.5]],
  m4: [['sfx/ar15_d24.wav', 0.55, 0.5], ['sfx/ar15_d24.wav', 3.91, 0.5], ['sfx/ar15_d32.wav', 0.70, 0.5], ['sfx/ar15_d32.wav', 5.65, 0.5]],
  // Light starter rifles, rapid-fire rifles and heavy marksman rifles each get their own recordings.
  smg: [['sfx/smg_m45_g24.wav', 1.0, 0.42], ['sfx/smg_ppsh_p34.wav', 0.81, 0.42], ['sfx/smg_ppsh_p22.wav', 1.15, 0.42]],
  lmg: [['sfx/lmg_sks_u19.wav', 2.61, 0.5], ['sfx/lmg_sks_u19.wav', 8.02, 0.5], ['sfx/lmg_sks_u19.wav', 12.78, 0.5]],
  dmr: [['sfx/sniper_savage_t17.wav', 0.86, 0.75, 0.9], ['sfx/sniper_tikka_w24.wav', 0.75, 0.75, 0.9], ['sfx/sniper_tikka_w24.wav', 5.38, 0.75, 0.9]],
}
// [file, trim start, trim end (s from the end), crossfade seconds for a seamless loop]
const MUSIC = {
  menu: ['music/ZombiesAreComing.ogg', 0, 3.2, 2.5],
}

const files = []
const fileId = f => { let i = files.indexOf(f); if (i < 0) { files.push(f); i = files.length - 1 } return i }
for (const k in SHOTS) for (const s of SHOTS[k]) s.id = fileId(s[0])
for (const k in MUSIC) MUSIC[k].id = fileId(MUSIC[k][0])

function mp3(chans, sr, kbps) {
  const enc = new lame.Mp3Encoder(chans.length, sr, kbps), out = []
  const toI16 = a => { const r = new Int16Array(a.length); for (let i = 0; i < a.length; i++) { const v = Math.max(-1, Math.min(1, a[i])); r[i] = v < 0 ? v * 32768 : v * 32767 } return r }
  const L = toI16(chans[0]), R = chans[1] ? toI16(chans[1]) : null, B = 1152
  for (let i = 0; i < L.length; i += B) {
    const buf = R ? enc.encodeBuffer(L.subarray(i, i + B), R.subarray(i, i + B)) : enc.encodeBuffer(L.subarray(i, i + B))
    if (buf.length) out.push(Buffer.from(buf))
  }
  const end = enc.flush(); if (end.length) out.push(Buffer.from(end))
  return Buffer.concat(out)
}

const srv = http.createServer((q, r) => { if (q.url === '/') return r.end('<body></body>'); const f = files[+q.url.slice(1)]; if (!f) { r.statusCode = 404; return r.end() } fs.createReadStream(path.join(SRC, f)).pipe(r) }).listen(0)
;(async () => {
  lame = await import('@breezystack/lamejs')
  const sfxOnly = process.argv.includes('--sfx'), menuOnly = process.argv.includes('--menu')
  if (!sfxOnly && !menuOnly) require('./score.cjs')(mp3)
  if(process.argv.includes('--score')){srv.close();return}
  const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage()
  await p.goto('http://localhost:' + srv.address().port + '/')
  // Decode in the page and return Float32 PCM as base64.
  const decode = async (id, t0, len, stereo) => {
    const r = await p.evaluate(async ([id, t0, len, stereo]) => {
      const a = await new OfflineAudioContext(2, 44100, 44100).decodeAudioData(await (await fetch('/' + id)).arrayBuffer())
      const sr = a.sampleRate, s0 = Math.max(0, Math.floor(t0 * sr)), n = len ? Math.min(Math.floor(len * sr), a.length - s0) : a.length - s0
      const chans = []
      for (let c = 0; c < (stereo ? 2 : 1); c++) {
        const out = new Float32Array(n)
        if (stereo) out.set(a.getChannelData(Math.min(c, a.numberOfChannels - 1)).subarray(s0, s0 + n))
        else for (let ch = 0; ch < a.numberOfChannels; ch++) { const d = a.getChannelData(ch); for (let i = 0; i < n; i++) out[i] += d[s0 + i] / a.numberOfChannels }
        const u = new Uint8Array(out.buffer); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000))
        chans.push(btoa(s))
      }
      return { sr, chans, dur: a.duration }
    }, [id, t0, len, stereo])
    r.chans = r.chans.map(s => { const buf = Buffer.from(s, 'base64'); return new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4) })
    return r
  }
  // ---- gunshots ----
  const sfx = {}
  let total = 0
  if (!menuOnly) for (const k in SHOTS) {
    sfx[k] = []
    for (const [f, t0, len, gain] of SHOTS[k]) {
      const r = await decode(files.indexOf(f), Math.max(0, t0 - 0.012), len, false)
      const d = r.chans[0]
      let pk = 0; for (const v of d) pk = Math.max(pk, Math.abs(v))
      const g = (gain || 1) * 0.92 / (pk || 1), n = d.length
      // Gentle fade-out over the last 35% so every cut ends in silence.
      for (let i = 0; i < n; i++) { const t = i / n, f2 = t < 0.65 ? 1 : Math.pow(1 - (t - 0.65) / 0.35, 2); d[i] *= g * f2 }
      for (let i = 0; i < 40; i++) d[i] *= i / 40
      const m = mp3([d], r.sr, 96)
      sfx[k].push(m.toString('base64')); total += m.length
    }
  }
  const sfxJs = '// Generated by dev/bake/audio-bake.cjs from CC0 recordings (The Free Firearm Sound Library).\nwindow.ASSET_SFX = ' + JSON.stringify(sfx) + '\n'
  if (!menuOnly) fs.writeFileSync(path.join(__dirname, '..', '..', 'game', 'js', 'assets-sfx.js'), sfxJs)
  if (!menuOnly) console.log('sfx', (total / 1024).toFixed(0) + ' KB mp3,', (sfxJs.length / 1024).toFixed(0) + ' KB script')
  if (sfxOnly) { await b.close(); srv.close(); return }
  // ---- music ----
  for (const k in MUSIC) {
    const [f, a, e, xf] = MUSIC[k]
    const r = await decode(files.indexOf(f), a, 0, true)
    const sr = r.sr, cut = Math.floor((r.dur - a - e) * sr), X = Math.floor(xf * sr)
    const out = r.chans.map(ch => {
      // Loop buffer: body [0, cut-X), with its first X samples cross-faded with the tail [cut-X, cut).
      const o = new Float32Array(cut - X)
      o.set(ch.subarray(0, cut - X))
      for (let i = 0; i < X; i++) { const t = i / X; o[i] = ch[i] * Math.sqrt(t) + ch[cut - X + i] * Math.sqrt(1 - t) }
      return o
    })
    let pk = 0; for (const ch of out) for (const v of ch) pk = Math.max(pk, Math.abs(v))
    for (const ch of out) for (let i = 0; i < ch.length; i++) ch[i] *= 0.95 / pk
    const m = mp3(out, sr, +(process.env.KBPS || 96))
    // The encoder can write a silent file at low bitrates, so decode the result and check its level.
    const level = await p.evaluate(async b64 => {
      const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i)
      const d = (await new OfflineAudioContext(2, 44100, 44100).decodeAudioData(u.buffer)).getChannelData(0)
      let s = 0; for (const v of d) s += v * v
      return Math.sqrt(s / d.length)
    }, m.toString('base64'))
    console.log('level', level.toFixed(4), (m.length / 1024).toFixed(0) + ' KB')
    if (!(level > .03)) throw Error('baked music is silent: ' + k)
    const js = '// Generated by dev/bake/audio-bake.cjs. CC0 music, see the credits screen.\nwindow.ASSET_MUSIC = window.ASSET_MUSIC || {}\nwindow.ASSET_MUSIC.' + k + ' = { loop: ' + (out[0].length / sr).toFixed(3) + ', data: "' + m.toString('base64') + '" }\nif (window.onMusicLoaded) window.onMusicLoaded("' + k + '")\n'
    fs.writeFileSync(path.join(__dirname, '..', '..', 'game', 'js', 'music-' + k + '.js'), js)
    console.log('music', k, (out[0].length / sr).toFixed(1) + ' s', (m.length / 1024).toFixed(0) + ' KB mp3')
  }
  await b.close(); srv.close()
})()
