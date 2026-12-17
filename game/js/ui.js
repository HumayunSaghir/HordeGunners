// Interface: menus and dialogs (DOM), plus the 2D overlay drawn over the 3D view every frame
// (gunner health bars, zombie health bars, crate counters, floating numbers).
'use strict'

// Reward icons, drawn in code so they look the same on every device.
const Icons = {
  cache: {},
  draw(g, type, s) {
    g.save(); g.scale(s / 64, s / 64); g.lineJoin = 'round'; g.lineCap = 'round'
    const out = (w) => { g.lineWidth = w || 5; g.strokeStyle = '#1a0e1e'; g.stroke() }
    if (type === 'weapon') {
      g.beginPath(); g.moveTo(8, 24); g.lineTo(52, 24); g.lineTo(56, 30); g.lineTo(30, 30); g.lineTo(28, 46); g.lineTo(18, 46); g.lineTo(20, 32); g.lineTo(8, 32); g.closePath()
      out(7); g.fillStyle = '#ffb347'; g.fill(); g.fillStyle = '#7a3a10'; g.fillRect(34, 18, 8, 6)
    } else if (type === 'rate') {
      g.beginPath(); g.moveTo(38, 4); g.lineTo(14, 36); g.lineTo(30, 36); g.lineTo(24, 60); g.lineTo(50, 24); g.lineTo(34, 24); g.closePath()
      out(7); g.fillStyle = '#ffd21f'; g.fill()
    } else if (type === 'damage') {
      g.beginPath()
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, r = i % 2 ? 13 : 28; g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r) }
      g.closePath(); out(7); g.fillStyle = '#ff4a3a'; g.fill()
      g.beginPath(); g.arc(32, 32, 8, 0, 7); g.fillStyle = '#ffe08a'; g.fill()
    } else if (type === 'shooter') {
      g.beginPath(); g.arc(26, 20, 11, 0, 7); out(7); g.fillStyle = '#22c8ff'; g.fill()
      g.beginPath(); g.moveTo(8, 58); g.quadraticCurveTo(10, 34, 26, 34); g.quadraticCurveTo(42, 34, 44, 58); g.closePath(); out(7); g.fill()
      g.beginPath(); g.moveTo(50, 22); g.lineTo(50, 42); g.moveTo(40, 32); g.lineTo(60, 32); g.lineWidth = 12; g.strokeStyle = '#1a0e1e'; g.stroke(); g.lineWidth = 6; g.strokeStyle = '#fff'; g.stroke()
    } else if (type === 'heal') {
      g.beginPath(); g.moveTo(24, 8); g.lineTo(40, 8); g.lineTo(40, 24); g.lineTo(56, 24); g.lineTo(56, 40); g.lineTo(40, 40); g.lineTo(40, 56); g.lineTo(24, 56); g.lineTo(24, 40); g.lineTo(8, 40); g.lineTo(8, 24); g.lineTo(24, 24); g.closePath()
      out(7); g.fillStyle = '#46e06a'; g.fill()
    } else if (type === 'grenade') {
      g.beginPath(); g.ellipse(30, 38, 18, 21, 0, 0, 7); out(7); g.fillStyle = '#6a8a3a'; g.fill()
      g.fillStyle = '#4a6a2a'; g.fillRect(16, 32, 28, 4); g.fillRect(16, 42, 28, 4)
      g.beginPath(); g.rect(24, 10, 12, 9); out(6); g.fillStyle = '#9a9aa8'; g.fill()
      g.beginPath(); g.moveTo(36, 14); g.lineTo(52, 22); out(9); g.lineWidth = 4; g.strokeStyle = '#c8c8d4'; g.stroke()
    } else if (type === 'coin') {
      g.beginPath(); g.arc(32, 32, 24, 0, 7); out(6); g.fillStyle = '#ffd23a'; g.fill()
    }
    g.restore()
  },
  get(type, size) {
    const k = type + size
    if (this.cache[k]) return this.cache[k]
    const c = document.createElement('canvas'); c.width = c.height = size
    this.draw(c.getContext('2d'), type, size)
    return (this.cache[k] = c)
  },
}

const UI = {
  current: null, hintText: null, g: null, w: 1, h: 1, pr: 1, s: 1,
  floats: [], activeFloats: 0, _v: null, _hudTick: 0, _lastCoins: -1, _lastProg: -1,

  init() {
    this._v = new T.Vector3()
    this.cv = U.$('#hud2d'); this.g = this.cv.getContext('2d')
    for (let i = 0; i < 70; i++) this.floats.push({ on: false })
    for (const c of U.$$('canvas.uicon')) Icons.draw(c.getContext('2d'), c.dataset.icon, c.width)
    const on = (id, f) => U.$(id).addEventListener('click', e => { Sound.unlock(); Sound.click(); f(e) })
    on('#bPlay', () => Game.start())
    on('#bHangar', () => this.showHangar('menu'))
    on('#bSettings', () => this.showSettings('menu'))
    on('#bCredits', () => this.show('credits'))
    on('#cBack', () => this.showMenu())
    on('#bPause', () => Game.pause())
    on('#pResume', () => Game.resume())
    on('#pSettings', () => this.showSettings('pause'))
    on('#pQuit', () => Game.quit())
    on('#sBack', () => this._settingsFrom === 'pause' ? this.show('pause') : this.showMenu())
    on('#sSound', () => { Save.d.sound = !Save.d.sound; Save.write(); Sound.apply(); this.syncSound() })
    U.$('#sMusic').addEventListener('input', e => { Save.d.music = e.target.value / 100; Sound.apply() })
    U.$('#sSfx').addEventListener('input', e => { Save.d.sfx = e.target.value / 100; Sound.apply() })
    for (const el of ['#sMusic', '#sSfx']) U.$(el).addEventListener('change', () => Save.write())
    for (const b of U.$$('#sQuality button')) b.addEventListener('click', () => { Sound.click(); Game.setQuality(+b.dataset.q); this.syncQuality() })
    on('#gBack', () => this._hangarFrom === 'results' ? this.show('results') : this.showMenu())
    on('#gPlay', () => { if (this._hangarFrom === 'results' && Game.run) Game.run.won ? Game.next() : Game.retry(); else Game.start() })
    on('#buyRecruit', () => this.buy('recruit'))
    on('#buyDmg', () => this.buy('dmg'))
    on('#buyRate', () => this.buy('rate'))
    on('#buyWpn', () => this.buy('weapon'))
    on('#adRecruit', async () => { if (await Game.freeRecruit()) { this.toast('A free gunner joins your next level!'); this.refreshHangar() } })
    on('#dRevive', () => { this.hideAll(); Game.revive() })
    on('#dGiveUp', () => { this.hideAll(); Game.giveUp() })
    on('#rDouble', async () => {
      const b = U.$('#rDouble'); b.disabled = true
      if (await Game.doubleCoins()) { U.$('#rTotal').textContent = '+' + U.fmt(Game.run.total * 2); b.hidden = true; U.$('#rPair').classList.add('single') }
      else b.disabled = false
    })
    on('#rUpg', () => this.showHangar('results'))
    on('#rNext', () => Game.run && Game.run.won ? Game.next() : Game.retry())
    on('#rMenu', () => Game.toMenu())
    this.syncSound()
  },

  resize(w, h) {
    this.w = w; this.h = h
    this.pr = Math.min(window.devicePixelRatio || 1, 2)
    this.cv.width = Math.round(w * this.pr); this.cv.height = Math.round(h * this.pr)
    this.s = U.clamp(Math.min(w, h) / 430, 0.8, 1.45)
  },

  // ---------- screens ----------
  hideAll() {
    for (const id of ['menu', 'hangar', 'pause', 'settings', 'credits', 'dead', 'results']) U.$('#' + id).hidden = true
    this.current = null
  },
  show(id) { this.hideAll(); U.$('#' + id).hidden = false; this.current = id },
  showMenu() {
    if (Game.state !== 'menu') { Game.toMenu(); return }
    this.show('menu')
    U.$('#hud').hidden = true; this.clearHud()
    const d = Save.d
    U.$('#mLevel').textContent = d.level
    U.$('#mCoins').textContent = U.fmt(d.coins)
    U.$('#mSub').textContent = 'Squad ' + d.squad + ' · ' + WEAPONS[d.weaponLv].name + (Game.bonusRecruit ? ' · +1 free gunner' : '')
    U.$('#upBadge').hidden = !Game.canAffordAny()
  },
  showHud(L, resumed) {
    this.hideAll()
    U.$('#hud').hidden = false
    U.$('#hLevel').textContent = 'LEVEL ' + L.n
    if (!resumed) { U.$('#bossbar').hidden = true; this.hint(null); this._lastCoins = -1; this._lastProg = -1; for (const f of this.floats) f.on = false }
  },
  showPause() { this.show('pause'); this.hint(null) },
  showSettings(from) {
    this._settingsFrom = from
    this.show('settings')
    U.$('#sMusic').value = Math.round(Save.d.music * 100)
    U.$('#sSfx').value = Math.round(Save.d.sfx * 100)
    this.syncSound(); this.syncQuality()
  },
  syncSound() {
    const b = U.$('#sSound'); if (!b) return
    const on = Save.d.sound && !Sound.platformMute
    b.textContent = on ? 'ON' : 'OFF'; b.classList.toggle('off', !on)
    U.$('#sNote').textContent = Sound.platformMute ? 'Sound is muted by the website settings.' : ''
  },
  syncQuality() { for (const b of U.$$('#sQuality button')) b.classList.toggle('on', +b.dataset.q === Save.d.quality) },
  showHangar(from) {
    this._hangarFrom = from
    this.show('hangar')
    U.$('#gPlay').textContent = from === 'results' && Game.run && !Game.run.won ? 'TRY AGAIN' : 'PLAY'
    this.refreshHangar()
  },
  refreshHangar() {
    const d = Save.d, set = (id, cost, max) => {
      const b = U.$(id)
      if (max) { b.disabled = true; b.innerHTML = 'MAX'; return }
      b.disabled = d.coins < cost; b.innerHTML = '<i class="coin"></i><span>' + U.fmt(cost) + '</span>'
    }
    U.$('#gCoins').textContent = U.fmt(d.coins)
    U.$('#uRecruitInfo').textContent = 'Squad ' + d.squad + ' / 6' + (Game.bonusRecruit ? ' · +1 free next level' : '')
    set('#buyRecruit', ECON.recruit[d.squad], d.squad >= 6)
    U.$('#uDmgInfo').textContent = 'Level ' + d.dmgLv + ' · +' + Math.round(d.dmgLv * 15) + '% damage'
    set('#buyDmg', ECON.dmgCost(d.dmgLv), d.dmgLv >= ECON.DMG_MAX)
    U.$('#uRateInfo').textContent = 'Level ' + d.rateLv + ' · +' + Math.round(d.rateLv * 10) + '% fire rate'
    set('#buyRate', ECON.rateCost(d.rateLv), d.rateLv >= ECON.RATE_MAX)
    U.$('#uWpnInfo').textContent = WEAPONS[d.weaponLv].name + (d.weaponLv < 4 ? ' → ' + WEAPONS[d.weaponLv + 1].name : '')
    set('#buyWpn', d.weaponLv < 4 ? ECON.weaponCost[d.weaponLv + 1] : 0, d.weaponLv >= 4)
    const ad = U.$('#adRecruit')
    ad.hidden = !Portal.rewardedAvailable || !!Game.bonusRecruit || Game.aliveCount() >= 10
  },
  buy(kind) {
    if (Game.buy(kind)) { this.refreshHangar(); this.toast('Upgraded!') }
    else this.toast('Not enough coins yet')
  },
  showDead() {
    this.show('dead')
    U.$('#dRevive').disabled = false
  },
  showResults(run) {
    this.show('results')
    U.$('#bossbar').hidden = true; this.hint(null)
    const won = run.won
    U.$('#rTitle').textContent = won ? 'LEVEL ' + run.n + ' CLEARED!' : 'SQUAD DOWN'
    U.$('#rTitle').classList.toggle('red', !won)
    const lines = [['Zombies defeated', run.kills], ['Coins from kills', '+' + run.coins]]
    if (won) lines.push(['Level bonus', '+' + ECON.clearBonus(run.n)], ['Boss bonus', '+' + ECON.bossBonus(run.n)])
    else lines.push(['Tip', Game.canAffordAny() ? 'Buy upgrades!' : 'Shoot crates'])
    U.$('#rLines').innerHTML = lines.map(l => '<div><span>' + l[0] + '</span><span>' + l[1] + '</span></div>').join('')
    U.$('#rTotal').textContent = '+' + U.fmt(run.total)
    const dbl = U.$('#rDouble')
    dbl.hidden = !Portal.rewardedAvailable || run.total <= 0 || run.doubled; dbl.disabled = false
    U.$('#rPair').classList.toggle('single', dbl.hidden)
    U.$('#rNext').textContent = won ? 'NEXT LEVEL ▶' : 'TRY AGAIN'
    U.$('#rUpg').innerHTML = 'Upgrades' + (Game.canAffordAny() ? ' <i class="badge" style="position:static;display:inline-block">!</i>' : '')
  },
  // Hide rewarded buttons the moment ads become unavailable.
  refreshAds() {
    if (!Portal.rewardedAvailable) {
      for (const id of ['#rDouble', '#adRecruit']) U.$(id).hidden = true
      U.$('#rPair').classList.add('single')
      if (this.current === 'dead') Game.giveUp()
    }
  },

  // ---------- HUD messages ----------
  hint(text, hand, autoHide, key) {
    const el = U.$('#hint')
    clearTimeout(this._hintTimer)
    if (!text) { el.hidden = true; this.hintText = null; return }
    el.hidden = false
    U.$('#hintText').textContent = text
    U.$('#hintHand').hidden = !hand
    this.hintText = key || text
    if (autoHide) this._hintTimer = setTimeout(() => this.hint(null), autoHide * 1000)
  },
  banner(text, color, dur) {
    const b = U.$('#banner')
    b.textContent = text; b.style.color = color || '#fff'
    b.style.setProperty('--bd', (dur || 1.2) + 's')
    b.classList.remove('on'); void b.offsetWidth; b.classList.add('on')
  },
  toast(text) {
    const t = U.$('#toast')
    t.textContent = text; t.classList.add('on')
    clearTimeout(this._toastT); this._toastT = setTimeout(() => t.classList.remove('on'), 1800)
  },
  bossBar(on, frac, name) {
    const el = U.$('#bossbar')
    if (el.hidden === on) el.hidden = !on
    if (!on) return
    U.$('#bossFill').style.width = Math.max(0, frac * 100).toFixed(1) + '%'
    if (name && U.$('#bossName').textContent !== name) U.$('#bossName').textContent = name
  },

  // ---------- floating text ----------
  floatText(text, x, y, z, color, scale, coin) {
    let f = null
    for (const k of this.floats) if (!k.on) { f = k; break }
    if (!f) return
    f.on = true; f.text = text; f.x = x + U.rand(-0.25, 0.25); f.y = y; f.z = z; f.color = color; f.scale = scale || 1; f.t = 0; f.life = coin ? 0.8 : 0.7; f.coin = !!coin
  },
  dmgNum(v, x, y, z, big) {
    if (this.activeFloats > 26) return // keep the screen readable in big fights
    const txt = String(Math.max(1, Math.round(v * 10))) // shown ×10: bigger numbers feel better
    this.floatText(txt, x, y, z, big ? '#ffe08a' : '#ffffff', big ? 1.25 : 0.8)
  },

  // ---------- per-frame overlay ----------
  clearHud() { this.g.setTransform(1, 0, 0, 1, 0, 0); this.g.clearRect(0, 0, this.cv.width, this.cv.height) },
  project(x, y, z, cam) {
    const v = this._v.set(x, y, z).project(cam)
    v.x = (v.x + 1) * 0.5 * this.w; v.y = (1 - v.y) * 0.5 * this.h
    return v.z < 1
  },
  draw(G) {
    const g = this.g
    this.clearHud()
    if (G.state !== 'play' && G.state !== 'paused' && G.state !== 'dead') return
    g.setTransform(this.pr, 0, 0, this.pr, 0, 0)
    const cam = G.cam, s = this.s, run = G.run
    // HUD texts (only touch the DOM when something changed).
    if (run.coins !== this._lastCoins) { this._lastCoins = run.coins; U.$('#hCoins').textContent = U.fmt(run.coins) }
    const prog = G.phase === 'waves' ? Math.min(1, G.t / G.L.dur) : 1
    if (Math.abs(prog - this._lastProg) > 0.004) { this._lastProg = prog; U.$('#hProg').style.width = (prog * 100).toFixed(1) + '%' }
    const key = run.wpn + ':' + G.aliveCount()
    if (key !== this._wkey) {
      this._wkey = key
      U.$('#wName').textContent = WEAPONS[run.wpn].name.toUpperCase()
      const n = G.aliveCount()
      U.$('#sqCount').textContent = n + (n === 1 ? ' gunner' : ' gunners')
      const wc = U.$('#wIcon').getContext('2d'); wc.clearRect(0, 0, 64, 64); Icons.draw(wc, 'weapon', 64)
    }
    // Zombie health bars (only when hurt).
    g.lineWidth = 1
    for (const zb of Ents.live) {
      if (zb.hp >= zb.max || zb.z < -45) continue
      if (!this.project(zb.x, 2.15 * zb.scale, zb.z, cam)) continue
      const d = U.clamp(16 / Math.max(4, G.cam.position.distanceTo(this._v.set(zb.x, 0, zb.z))), 0.45, 1.2)
      this.project(zb.x, 2.15 * zb.scale, zb.z, cam)
      const bw = (zb.type === 2 ? 46 : 30) * s * d, bh = Math.max(3, 5 * s * d), x = this._v.x - bw / 2, y = this._v.y
      g.fillStyle = '#000b'; g.fillRect(x - 1, y - 1, bw + 2, bh + 2)
      g.fillStyle = zb.type === 2 ? '#ff8a2a' : '#ff3a3a'; g.fillRect(x, y, bw * Math.max(0, zb.hp / zb.max), bh)
    }
    // Gunner health bars.
    for (const so of G.squad) {
      if (!so.alive || !this.project(so.x, 2.25 * SOLDIER_SCALE + 0.1, so.z, cam)) continue
      const bw = 34 * s, bh = 6 * s, x = this._v.x - bw / 2, y = this._v.y, f = so.hp / so.max
      g.fillStyle = '#000c'; g.fillRect(x - 1.5, y - 1.5, bw + 3, bh + 3)
      g.fillStyle = f > 0.6 ? '#4ef06a' : f > 0.3 ? '#ffd23a' : '#ff4a3a'; g.fillRect(x, y, bw * f, bh)
    }
    // Crate counters: icon + hits left.
    for (const c of Ents.crates) {
      if (c.z < -60 || !this.project(c.x, 1.95, c.z, cam)) continue
      const dist = G.cam.position.distanceTo(this._v.set(c.x, 1, c.z))
      const k = U.clamp(19 / dist, 0.55, 1.25) * s
      this.project(c.x, 1.95, c.z, cam)
      const cx = this._v.y !== undefined ? this._v.x : 0, cy = this._v.y
      const num = String(Math.max(1, Math.ceil(c.hits)))
      g.font = '900 ' + Math.round(24 * k) + 'px "Arial Black","Segoe UI",sans-serif'
      const tw = g.measureText(num).width, isz = 30 * k, pw = isz + tw + 20 * k, ph = 38 * k
      const bx = cx - pw / 2, by = cy - ph - c.punch * 6 * k
      g.fillStyle = '#140a1ce0'; roundRect(g, bx, by, pw, ph, 10 * k); g.fill()
      g.lineWidth = 2.5 * k; g.strokeStyle = REWARDS[c.reward].color; g.stroke()
      g.drawImage(Icons.get(c.reward, 64), bx + 5 * k, by + (ph - isz) / 2, isz, isz)
      g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'left'
      g.fillText(num, bx + isz + 10 * k, by + ph / 2 + 1)
      // Name of the reward under the bubble.
      const label = c.reward === 'weapon' ? (run.wpn < 4 ? WEAPONS[run.wpn + 1].name.toUpperCase() : 'DAMAGE') : { rate: 'FIRE RATE', damage: 'DAMAGE', shooter: '+1 GUNNER', heal: 'HEAL', grenade: 'GRENADE' }[c.reward]
      g.font = '900 ' + Math.round(11 * k) + 'px "Trebuchet MS","Segoe UI",sans-serif'; g.textAlign = 'center'
      g.lineWidth = 3 * k; g.strokeStyle = '#000c'; g.strokeText(label, cx, by + ph + 9 * k); g.fillStyle = REWARDS[c.reward].color; g.fillText(label, cx, by + ph + 9 * k)
      // Pointer for the tutorial.
      if (this.hintText === 'crate' && c === G.firstCrate) {
        const a = by - 16 * k - Math.abs(Math.sin(G.clock * 6)) * 10 * k
        g.beginPath(); g.moveTo(cx, a + 14 * k); g.lineTo(cx - 12 * k, a); g.lineTo(cx + 12 * k, a); g.closePath()
        g.fillStyle = '#ffd23a'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#000a'; g.stroke()
      }
    }
    // Floating numbers.
    const dt = Math.min(0.05, G.state === 'play' ? 1 / 60 : 0)
    g.textAlign = 'center'; g.textBaseline = 'middle'
    let active = 0
    for (const f of this.floats) {
      if (!f.on) continue
      active++
      f.t += dt; if (f.t >= f.life) { f.on = false; continue }
      if (!this.project(f.x, f.y + f.t * 1.6, f.z, cam)) continue
      const p = f.t / f.life, a = p > 0.6 ? 1 - (p - 0.6) / 0.4 : 1, sz = Math.round(18 * s * f.scale * (p < 0.15 ? 0.7 + p * 2 : 1))
      g.globalAlpha = a
      g.font = '900 ' + sz + 'px "Arial Black","Segoe UI",sans-serif'
      g.lineWidth = Math.max(2, sz * 0.18); g.strokeStyle = '#000c'; g.strokeText(f.text, this._v.x, this._v.y)
      g.fillStyle = f.color; g.fillText(f.text, this._v.x, this._v.y)
    }
    g.globalAlpha = 1
    this.activeFloats = active
  },
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath()
}
