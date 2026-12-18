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
  // Side view of a real gun model, drawn from its triangles (cached per gun).
  gun(key, w, h) {
    const k = 'gun' + key + w + 'x' + h
    if (this.cache[k]) return this.cache[k]
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const geo = Ents.gunGeo && Ents.gunGeo[key]
    if (!geo) return c
    const g = c.getContext('2d'), P = geo.attributes.position, N = geo.attributes.normal, C = geo.attributes.color
    const idx = geo.index ? geo.index.array : null, n = idx ? idx.length : P.count
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9
    for (let i = 0; i < P.count; i++) { const z = -P.getZ(i), y = P.getY(i); x0 = Math.min(x0, z); x1 = Math.max(x1, z); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
    const sc = Math.min((w - 6) / (x1 - x0), (h - 6) / (y1 - y0)), ox = (w - (x1 - x0) * sc) / 2, oy = (h - (y1 - y0) * sc) / 2
    const tris = []
    for (let t = 0; t < n; t += 3) {
      const a = idx ? idx[t] : t, b = idx ? idx[t + 1] : t + 1, d = idx ? idx[t + 2] : t + 2
      tris.push([a, b, d, (P.getX(a) + P.getX(b) + P.getX(d)) / 3])
    }
    tris.sort((p, q) => q[3] - p[3])
    const X = i => ox + (-P.getZ(i) - x0) * sc, Y = i => h - oy - (P.getY(i) - y0) * sc
    // Outline pass, then colour.
    for (const pass of [0, 1]) for (const [a, b, d] of tris) {
      g.beginPath(); g.moveTo(X(a), Y(a)); g.lineTo(X(b), Y(b)); g.lineTo(X(d), Y(d)); g.closePath()
      if (!pass) { g.lineWidth = 3; g.strokeStyle = '#0a0610'; g.stroke(); continue }
      const l = 0.55 + 0.45 * Math.max(0, (N.getY(a) * 0.6 - N.getX(a) * 0.8 + 0.3)), cr = C ? C.getX(a) : 0.4, cg = C ? C.getY(a) : 0.4, cb = C ? C.getZ(a) : 0.4
      const f = v => Math.round(255 * Math.min(1, Math.pow(v * l, 1 / 2.2) * 1.15))
      g.fillStyle = 'rgb(' + f(cr) + ',' + f(cg) + ',' + f(cb) + ')'; g.strokeStyle = g.fillStyle; g.lineWidth = 0.6
      g.fill(); g.stroke()
    }
    return (this.cache[k] = c)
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
    const on = (id, f) => U.$(id).addEventListener('click', e => { Sound.unlock(); Sound.click(); f(e) })
    document.querySelectorAll('#fieldPick button').forEach((b,i)=>b.onclick=()=>Tactics.choose(i))
    window.addEventListener('keydown',e=>{
      if(!e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && (e.code==='Digit1'||e.code==='Digit2'||e.code==='Digit3'))Tactics.choose(Number(e.code.slice(-1))-1)
    })
    Field.bind(on)
    Survival.bind(on)
    on('#bPlay', () => Game.start())
    on('#bChest', () => {
      const c = Game.claimChest()
      if (c) { this.toast('Supply crate · +' + c + ' coins · next in 3 h'); this.coinBurst(U.$('#bChest')); Sound.coin() }
      this.showMenu()
    })
    for (const [id] of this.unlocks) U.$(id).addEventListener('click', () => this.seenUnlock(id), true)
    on('#bRoute',()=>this.showRoute())
    on('#routeBack',()=>this.showMenu())
    on('#tourPrev',()=>this.showRoute(this.tour-1))
    on('#tourNext',()=>this.showRoute(this.tour+1))
    on('#stops',e=>{
      const b=e.target.closest('button[data-sector]')
      if(b && !b.disabled && this.current==='route')Game.start(+b.dataset.sector)
    })
    on('#bRaid', () => {
      const d=Save.d, today=d.raidDay===Game.raidDay()
      U.$('#raidBest').textContent='Best today  /  '+U.fmt(today?d.raidBest:0)
      U.$('#raidReward').textContent=today && d.raidClaimed ? 'Reward claimed · Resets at midnight UTC' : 'First survival today earns 75 coins'
      this.show('raid')
    })
    on('#raidStart', () => Game.start(3,true))
    on('#raidBack', () => this.showMenu())
    on('#bHangar', () => this.showHangar('menu'))
    on('#bSettings', () => this.showSettings('menu'))
    on('#bCredits', () => this.show('credits'))
    on('#bMissions', () => this.showMissions())
    on('#bDaily', () => this.showDaily())
    on('#dClose', () => this.showMenu())
    on('#toRecords',()=>Ops.records())
    on('#recordsBack',()=>this.showMissions())
    on('#msBack', () => this.showMenu())
    on('#dClaim', () => {
      const c = Game.claimDaily()
      if (c) { this.toast('+' + c + ' coins!'); FX && this.coinBurst(U.$('#dClaim')) }
      this.showDaily()
    })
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
    on('#adRecruit', async () => { if (await Game.freeRecruit()) { this.toast('A free soldier joins your next level!'); this.refreshHangar() } })
    on('#dRevive', () => { this.hideAll(); Game.revive() })
    on('#dGiveUp', () => { this.hideAll(); Game.giveUp() })
    on('#rDouble', async () => {
      const b = U.$('#rDouble'); b.disabled = true
      if (await Game.doubleCoins()) { clearInterval(this._cnt); U.$('#rTotal').textContent = '+' + U.fmt(Game.run.total * 2); b.hidden = true; U.$('#rPair').classList.add('single') }
      else b.disabled = false
    })
    on('#rUpg', () => this.showHangar('results'))
    on('#rNext', () => Game.run?.op ? (Game.run.won ? (Game.toMenu(),Field.lobby()) : Game.start(3,true,false,Game.run.op.id)) : Game.run?.raid ? Game.start(3,true) : Game.run && Game.run.won ? Game.next() : Game.retry())
    on('#rMenu', () => Game.toMenu())
    this.syncSound()
  },

  resize(w, h) {
    this.w = w; this.h = h
    // The transparent effects canvas is cleared and composited every frame.
    // Cap retina fill cost on tablets. DOM labels stay at device resolution.
    const limit = Input.touchUI ? Math.max(1, Math.sqrt(2e6/(w*h))) : 2
    this.pr = Math.min(window.devicePixelRatio || 1, 2, limit)
    this.cv.width = Math.round(w * this.pr); this.cv.height = Math.round(h * this.pr)
    this.s = U.clamp(Math.min(w, h) / 430, 0.8, 1.45)
  },

  // ---------- screens ----------
  hideAll() {
    for (const id of ['menu','field','records','survival','standings','gear', 'route', 'raid', 'hangar', 'pause', 'settings', 'credits', 'dead', 'results', 'daily', 'missions']) U.$('#' + id).hidden = true
    this.current = null
  },
  show(id) { this.hideAll(); U.$('#' + id).hidden = false; this.current = id },
  back() {
    const id={field:'fieldBack',records:'recordsBack',route:'routeBack',raid:'raidBack',missions:'msBack',daily:'dClose',credits:'cBack',
      settings:'sBack',hangar:'gBack',gear:'closeGear',survival:'backSurvival'}[this.current]
    if(!id)return false
    U.$('#'+id).click()
    return true
  },
  showMenu(first) {
    if (Game.state !== 'menu') { Game.toMenu(); return }
    this.show('menu')
    U.$('#dBadge').hidden = !Game.dailyReady()
    U.$('#msBadge').hidden = !Game.milestonesReady()
    U.$('#hud').hidden = true; this.clearHud()
    const d = Save.d
    U.$('#menu .kicker').textContent='World '+String(Math.ceil(d.level/5)).padStart(2,'0')
    U.$('#mSite').textContent=Campaign.site(d.level).name
    U.$('#mLevel').textContent=String(d.level).padStart(2,'0')
    const current=(d.level-1)%5
    U.$$('.sectorTrack i').forEach((el,i)=>el.className=i<current?'done':i===current?'current':'')
    U.$('#mCoins').textContent = U.fmt(d.coins)
    U.$('#mSub').textContent = Math.min(13,d.squad+7) + ' soldiers  /  ' + WEAPONS[d.weaponLv].name + (Game.bonusRecruit ? ' · +1 free soldier' : '')
    U.$('#upBadge').hidden = !Game.canAffordAny()
    this.gateMenu()
    U.$('#bChest').hidden = !Game.chestReady()
  },
  // Features open one at a time as the campaign advances, so a new player sees one clear choice.
  unlocks: [['#bHangar','Upgrades',2],['#bDaily','Daily gift',2],['#bMissions','Goals',3],['#bRoute','Map',4],
    ['#bField','Missions',6],['#bRaid','Daily battle',8],['#bSurvival','Survival',11]],
  gateMenu() {
    const d = Save.d
    let next = null
    this.unlocks.forEach(([id, name, at], i) => {
      const el = U.$(id), open = d.level >= at || window.__allUnlocked // (automated tests only)
      el.hidden = !open
      el.classList.toggle('isNew', open && !(d.seen & (1 << i)))
      if (!open && !next) next = [name, at]
    })
    for (const row of ['.modes', '.mrow']) {
      const box = U.$('#menu ' + row), n = [...box.children].filter(b => !b.hidden).length
      box.hidden = !n
      box.style.gridTemplateColumns = 'repeat(' + Math.max(1, n) + ',1fr)'
    }
    U.$('#mNext').textContent = next ? 'Next unlock · ' + next[0] + ' at level ' + String(next[1]).padStart(2, '0') : ''
  },
  seenUnlock(id) {
    const i = this.unlocks.findIndex(u => u[0] === id)
    if (i >= 0 && !(Save.d.seen & (1 << i))) { Save.d.seen |= 1 << i; Save.write() }
    U.$(id)?.classList.remove('isNew')
  },
  dailyBrief(){
    const j=Campaign.job()
    return j.count===j.goal ? 'Daily complete · 150 coins banked' :
      j.name+' · '+j.count+'/'+j.goal+' · +150 coins'
  },
  showRoute(tour=Math.floor((Save.d.level-1)/5)){
    this.show('route')
    const d=Save.d,stars=Campaign.stars()
    this.tour=tour
    U.$('#tourLabel').textContent='WORLD '+(tour+1)
    U.$('#tourPrev').disabled=tour===0
    U.$('#tourNext').disabled=d.level<=5*(tour+1)
    U.$('#stops').innerHTML=Campaign.sites.map((site,i)=>{
      const n=tour*5+i+1,locked=n>d.level,current=n===d.level
      const rating=Number(d.stars[n-1]||0)
      const action=current?'PLAY ›':locked?'LOCKED':'★'.repeat(rating)+'☆'.repeat(3-rating)
      return '<button style="--inkSite:'+site.accent+'" data-sector="'+n+'" '+(locked?'disabled':current?'class="here"':'')+'>'+
        '<b>'+String(n).padStart(2,'0')+'</b><span>'+site.name+'<small>'+site.hint+'</small><small class="enemyLine">'+Encounters.roster[i].unit+' · '+Encounters.roster[i].boss+'</small></span><em>'+action+'</em></button>'
    }).join('')
    const score=Campaign.tourScore(tour)
    const prize=d.weaponLv<LAST_WEAPON?WEAPONS[d.weaponLv+1].name:'1,000 coins'
    U.$('#tourPrize').textContent=score.paid?'World reward earned · '+score.stars+'/15 ★':
      'Clear all five with 10+ stars for '+prize+' · '+score.stars+'/15 ★'
    const next=Campaign.perks.find(([goal])=>goal>stars)
    const active=Campaign.perks.filter(([goal])=>goal<=stars).map(p=>p[1])
    U.$('#perks').innerHTML='<b>★ '+stars+' · '+(next?'At '+next[0]+' stars':'All bonuses active')+'</b>'+
      (next?next[1]:'')+(active.length?'<small>Active · '+active.join(' / ')+'</small>':'')
    U.$('#contract').innerHTML='<b>Daily task · resets at 00:00 UTC</b>'+this.dailyBrief()
    U.$('#route .panel').scrollTop=0
  },
  // ---------- daily gift ----------
  showDaily() {
    if (Game.state !== 'menu') return
    this.show('daily')
    const ready = Game.dailyReady(), day = ready ? Game.dailyDay() : Save.d.streak
    U.$('#dDays').innerHTML = DAILY.map((c, i) => '<div class="' + (i + 1 < day || (!ready && i + 1 === day) ? 'got' : i + 1 === day && ready ? 'now' : '') + '">Day ' + (i + 1) + '<i class="coin"></i><b>' + c + '</b></div>').join('')
    U.$('#dClaim').hidden = !ready
    U.$('#dText').textContent = ready ? 'Day ' + day + ' gift is ready!' : 'Come back tomorrow for the day ' + (Save.d.streak % 7 + 1) + ' gift!'
    U.$('#dClose').textContent = ready ? 'Later' : 'Close'
  },
  coinBurst() { Sound.coin(); setTimeout(() => Sound.coin(), 90); setTimeout(() => Sound.coin(), 180) },
  // ---------- missions (milestones) ----------
  showMissions() {
    this.show('missions')
    const d = Save.d
    U.$('#msCoins').textContent = U.fmt(d.coins)
    U.$('#msList').innerHTML = '<div class="intel"><b>Daily campaign mission</b>'+this.dailyBrief()+'</div>'+MILESTONES.map((m, i) => {
      const st = Game.milestone(m)
      const pct = st.done ? 100 : Math.round(st.have / st.goal * 100)
      const btn = st.done ? '<button class="btn" disabled>DONE</button>' : st.ready ? '<button class="btn claim" data-i="' + i + '"><i class="coin"></i>' + U.fmt(st.reward) + '</button>' : '<button class="btn buy" disabled><i class="coin"></i>' + U.fmt(st.reward) + '</button>'
      return '<div class="urow"><div class="uinfo"><b>' + st.label + '</b><small>' + U.fmt(st.have) + ' / ' + U.fmt(st.goal) + '</small><div class="mbar"><i style="width:' + pct + '%"></i></div></div><div class="ubtns">' + btn + '</div></div>'
    }).join('')
    for (const b of U.$$('#msList .claim')) b.addEventListener('click', () => { Sound.click(); const c = Game.claimMilestone(+b.dataset.i); if (c) { this.toast('+' + U.fmt(c) + ' coins!'); this.coinBurst() } this.showMissions() })
    const stars = d.stars.split('').reduce((a, c) => a + +c, 0)
    U.$('#msStats').textContent = 'Zombies defeated: ' + U.fmt(d.kills) + ' · Bosses: ' + d.bosses + ' · Stars: ' + stars + ' · Best streak: ' + d.bestCombo
  },
  combo(n) {
    const el = U.$('#combo')
    if (n < 30) { if (el.classList.contains('on')) el.classList.remove('on'); return }
    el.classList.add('on')
    const b = U.$('#comboN'); b.textContent = n
    // Avoid forcing layout once per casualty in a blast.
    if(n%10===0)b.animate?.([{transform:'scale(1.15)'},{transform:'scale(1)'}],{duration:150})
  },
  hurtFlash() {
    const v = U.$('#vign'); v.classList.add('on')
    clearTimeout(this._vT); this._vT = setTimeout(() => v.classList.remove('on'), 120)
  },
  showHud(L, resumed) {
    this.hideAll()
    U.$('#fieldPick').hidden=!Game.run.options
    U.$('#hud').hidden = false
    U.$('#hLevel').textContent = 'LEVEL ' + L.n
    if (!resumed) { U.$('#banner').classList.remove('on'); this.combo(0); U.$('#bossbar').hidden = true; this.hint(null); this._lastCoins = -1; this._lastProg = -1; for (const f of this.floats) f.on = false }
  },
  showPause() { U.$('#pQuit').textContent=Game.run.endless?'Bank score & end run':'Quit to menu'; this.show('pause'); this.hint(null) },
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
    b.textContent = on ? 'ON' : 'OFF'; b.classList.toggle('off', !on); b.classList.toggle('on',on); b.setAttribute('aria-pressed',String(on))
    U.$('#sNote').textContent = Sound.platformMute ? 'Sound is muted by the website settings.' : ''
  },
  syncQuality() {
    for (const b of U.$$('#sQuality button')) {
      const selected=+b.dataset.q === Save.d.quality
      b.classList.toggle('on',selected)
      b.setAttribute('aria-pressed', String(selected))
    }
  },
  showHangar(from) {
    this._hangarFrom = from
    this.show('hangar')
    U.$('#gPlay').textContent = from === 'results' && Game.run && !Game.run.won ? 'TRY AGAIN' : 'PLAY'
    this.refreshHangar()
  },
  refreshHangar() {
    const d = Save.d, set = (id, cost, max) => {
      const b = U.$(id)
      const name=b.closest('.urow').querySelector('.uinfo b').textContent
      b.setAttribute('aria-label',name+(max?' at maximum':', '+U.fmt(cost)+' coins'))
      if (max) { b.disabled = true; b.innerHTML = 'MAX'; return }
      b.disabled = d.coins < cost; b.innerHTML = '<i class="coin"></i><span>' + U.fmt(cost) + '</span>'
    }
    U.$('#gCoins').textContent = U.fmt(d.coins)
    U.$('#uRecruitInfo').textContent = d.squad>=6 ? '13 soldiers · Max' : (d.squad+7)+' → '+(d.squad+8)+' soldiers' + (Game.bonusRecruit ? ' · +1 free next level' : '')
    set('#buyRecruit', ECON.recruit[d.squad], d.squad >= 6)
    U.$('#uDmgInfo').textContent = '+' + d.dmgLv*15 + '%' + (d.dmgLv<ECON.DMG_MAX ? ' → +'+(d.dmgLv+1)*15+'%' : ' · Max')
    set('#buyDmg', ECON.dmgCost(d.dmgLv), d.dmgLv >= ECON.DMG_MAX)
    U.$('#uRateInfo').textContent = '+' + d.rateLv*10 + '%' + (d.rateLv<ECON.RATE_MAX ? ' → +'+(d.rateLv+1)*10+'%' : ' · Max')
    set('#buyRate', ECON.rateCost(d.rateLv), d.rateLv >= ECON.RATE_MAX)
    U.$('#uWpnInfo').textContent = WEAPONS[d.weaponLv].name + (d.weaponLv < LAST_WEAPON ? ' → ' + WEAPONS[d.weaponLv + 1].name : '')
    set('#buyWpn', d.weaponLv < LAST_WEAPON ? ECON.weaponCost[d.weaponLv + 1] : 0, d.weaponLv >= LAST_WEAPON)
    const wc = U.$('#wpnIcon'), nx = WEAPONS[Math.min(LAST_WEAPON, d.weaponLv + 1)]
    if (wc) { const g = wc.getContext('2d'); g.clearRect(0, 0, wc.width, wc.height); g.drawImage(Icons.gun(nx.gun, wc.width, wc.height), 0, 0) }
    const ad = U.$('#adRecruit')
    ad.hidden = !Portal.rewardedAvailable || !!Game.bonusRecruit || Save.d.squad + 7 >= MAX_SQUAD
  },
  buy(kind) {
    if (Game.buy(kind)) { this.refreshHangar(); this.toast({recruit:'Soldier recruited',dmg:'Damage +15%',rate:'Fire rate +10%',weapon:WEAPONS[Save.d.weaponLv].name+' equipped'}[kind]) }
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
    const info=U.$('#rIntel')
    info.hidden=!!run.raid
    if(!run.raid){
      const dest=run.won?Save.d.level:run.n,site=Campaign.site(dest)
      const perk=Campaign.perks.find(([goal])=>goal>Campaign.stars())
      const progress=run.unlock?'Unlocked · '+run.unlock:perk?'★ '+Campaign.stars()+'/'+perk[0]+' · '+perk[1]:'All bonuses active'
      info.innerHTML=(run.awards?'<b>'+run.awards+'</b>':'')+(run.tourPrize?'<b>World reward · '+run.tourPrize+'</b>':'')+'<b>'+(run.won?'Next · ':'')+site.name+' · '+site.hint+'</b>'+progress+
        '<small>'+(run.jobPaid?'Daily bonus · +150 coins banked':this.dailyBrief())+'</small>'
    }
    U.$('#rPair').hidden = !!run.raid
    U.$('#rStars').hidden = !won || run.raid
    clearInterval(this._cnt)
    if(run.op)return Field.results(run)
    if (run.raid) {
      U.$('#rTitle').textContent=won?'YOU SURVIVED!':'BATTLE LOST'
      U.$('#rTitle').classList.toggle('red',!won)
      U.$('#rLines').innerHTML=[['Kills',run.kills],['Best streak',run.bestCombo],[run.record?'New record':'Score',run.score],['Best today',Save.d.raidBest]]
        .map(([k,v])=>'<div><span>'+k+'</span><span>'+U.fmt(v)+'</span></div>').join('')
      U.$('#rTotal').textContent='+'+run.total
      U.$('#rNext').textContent='REPLAY BATTLE'
      return
    }
    U.$('#rTitle').textContent = won ? 'Level ' + run.n + ' cleared' : 'SQUAD DOWN'
    U.$('#rTitle').classList.toggle('red', !won)
    const lines = [['Zombies defeated', run.kills], ['Coins from kills', '+' + run.coins]]
    if (won) lines.push(['Boss + level bonus', '+' + U.fmt(run.bonus)])
    if(run.evades || run.plates)lines.push(['Dodges / armor breaks',run.evades+' / '+run.plates])
    if (run.bestCombo >= 5) lines.push(['Best kill streak', run.bestCombo])
    else lines.push(['Tip', Game.canAffordAny() ? 'Buy upgrades!' : 'Shoot crates'])
    U.$('#rLines').innerHTML = lines.map(l => '<div><span>' + l[0] + '</span><span>' + l[1] + '</span></div>').join('')
    // Stars pop in one by one, then the coins count up.
    const st = U.$$('#rStars i'); U.$('#rStars').hidden = !won
    st.forEach(e => { e.className = ''; e.style.animationDelay = '' })
    if (won) st.forEach((e, i) => { if (i < run.stars) { e.style.animationDelay = (0.25 + i * 0.3) + 's'; e.className = 'on'; setTimeout(() => Sound.star(i), 250 + i * 300) } })
    const tot = U.$('#rTotal'), t0 = performance.now(), dur = 900, delay = won ? 1100 : 200
    tot.textContent = '+0'
    clearInterval(this._cnt)
    this._cnt = setInterval(() => {
      const p = U.clamp((performance.now() - t0 - delay) / dur, 0, 1)
      tot.textContent = '+' + U.fmt(Math.round(run.total * (1 - Math.pow(1 - p, 3))))
      if (p > 0 && p < 1) Sound.tick()
      if (p >= 1) { clearInterval(this._cnt); if (run.doubled) tot.textContent = '+' + U.fmt(run.total * 2) }
    }, 50)
    const dbl = U.$('#rDouble')
    dbl.hidden = !Portal.rewardedAvailable || run.total <= 0 || run.doubled; dbl.disabled = false
    U.$('#rPair').classList.toggle('single', dbl.hidden)
    U.$('#rNext').textContent = won ? 'NEXT LEVEL' : 'TRY AGAIN'
    U.$('#rUpg').innerHTML = 'Upgrades' + (Game.canAffordAny() ? ' <i class="badge" style="position:static;display:inline-block"></i>' : '')
    // Early on, point straight at the coins-to-power loop.
    U.$('#rUpg').classList.toggle('callout', Game.canAffordAny() && Save.d.level <= 4)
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
    if (!text || Game.run?.options) { el.hidden = true; this.hintText = null; return }
    el.hidden = false
    U.$('#hintText').textContent = text
    U.$('#hintHand').hidden = !hand
    this.hintText = key || text
    // Timed tips hold back the upgrade picker for a moment of game time so they can be read.
    this.hintUntil = autoHide ? (Game.t || 0) + Math.min(2.6, autoHide) : 0
    if (autoHide) this._hintTimer = setTimeout(() => this.hint(null), autoHide * 1000)
  },
  // Minor banners (streaks) never cut off a callout that is still on screen.
  banner(text, color, dur, minor) {
    const now = performance.now()
    if (minor) return this.note(text, color, dur)
    if (!minor) this._bannerUntil = now + (dur || 1.2) * 700
    const b = U.$('#banner')
    b.textContent = text; b.style.color = color || '#fff'
    b.style.setProperty('--bd', (dur || 1.2) + 's')
    b.classList.remove('on'); void b.offsetWidth; b.classList.add('on')
  },
  // Minor moments: a small label under the progress bar, never over the horde.
  note(text, color, dur) {
    const now = performance.now()
    if (now < (this._noteUntil || 0) && !(dur > 1.2)) return
    this._noteUntil = now + 650
    const b = U.$('#note')
    b.textContent = text; b.style.color = color || '#fff'
    b.style.setProperty('--nd', (dur || 1.3) + 's')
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
    if ((!big && z < -6) || this.activeFloats > (big ? 22 : 12) || (z < -30 && Math.random() < 0.5)) return // keep the screen readable in big fights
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
  draw(G, frameTime = 1/60) {
    const g = this.g
    this.clearHud()
    if (G.state !== 'play' && G.state !== 'paused' && G.state !== 'dead') return
    g.setTransform(this.pr, 0, 0, this.pr, 0, 0)
    const cam = G.cam, s = this.s, run = G.run
    if(run.op)Field.hud(g,cam,run.op)
    Tactics.draw(g,cam,run)
    if(run.shieldUntil>G.t){
      g.save();g.fillStyle='#a9ffff';g.font='bold 13px Arial';g.textAlign='center'
      g.shadowColor='black';g.shadowBlur=4
      g.fillText('SHIELD  '+(run.shieldUntil-G.t).toFixed(1)+'s',this.w*.5,this.h*.81)
      g.restore()
    }
    const pct = Math.floor(run.charge), surge = U.$('#surge')
    const counter=!run.raid && Ents.boss && pct===100 && Ents.rocks.some(a=>a.dur-a.t<.65)
    const label = counter?'COUNTER NOW':run.doubleUntil>G.t ? '×2  '+(run.doubleUntil-G.t).toFixed(1)+'s' : run.boost ? '×1.85  ' + run.boost.toFixed(1) + 's' : pct < 100 ? pct + '%' : Input.touchUI ? 'TAP · RAPID FIRE' : 'SPACE · RAPID FIRE'
    if (surge.lastElementChild.textContent !== label) {
      surge.lastElementChild.textContent = label
      surge.style.setProperty('--charge', pct+'%')
      surge.className = run.boost ? 'live' : pct === 100 ? 'ready' : ''
    }
    const warning = run.alertEnd > G.t
    const title = warning ? (run.alert < 0 ? '◀ LEFT FLANK' : run.alert ? 'RIGHT FLANK ▶' : 'BOSS INBOUND') :
      run.op ? Field.status(run.op) : run.endless ? 'WAVE '+(run.waves+1)+' / '+run.kills+' KILLS' :
      run.raid ? 'BATTLE  /  ' + Math.ceil(G.L.dur-G.t) + 's' :
      'LEVEL ' + run.n + (G.phase==='waves' ? '  /  ' + run.remaining + ' LEFT' : '  /  BOSS')
    const level = U.$('#hLevel')
    if (title !== level.textContent) {
      level.textContent = title
      level.style.color = warning ? '#ff8453' : ''
    }
    if (warning && run.alert) {
      const x = run.alert < 0 ? 0 : this.w
      const grad = g.createLinearGradient(x,0,x-run.alert*this.w*.22,0)
      grad.addColorStop(0,'rgba(255,72,12,'+(.32+.15*Math.sin(G.t*10))+')')
      grad.addColorStop(1,'transparent')
      g.fillStyle = grad
      g.fillRect(0,0,this.w,this.h)
    }
    // HUD texts (only touch the DOM when something changed).
    const points = run.op ? run.kills : run.endless ? Survival.score() : run.raid ? G.raidScore() : run.coins
    if (points !== this._lastCoins) {
      this._lastCoins = points
      U.$('#hCoins').previousElementSibling.hidden = run.raid || run.endless
      U.$('#hCoins').textContent = U.fmt(points)+(run.op?' ⚔':run.raid?' PT':'')
    }
    const prog = run.endless ? Math.min(1,(run.kills-run.waveKills)/run.waveSize) : run.raid ? Math.min(1,G.t/G.L.dur) : 1-run.remaining/G.L.total
    if (prog !== this._lastProg) { this._lastProg = prog; U.$('#hProg').style.width = (prog * 100).toFixed(1) + '%' }
    const key = run.wpn + ':' + G.aliveCount()
    if (key !== this._wkey) {
      this._wkey = key
      U.$('#wName').textContent = WEAPONS[run.wpn].name.toUpperCase()
      const n = G.aliveCount()
      U.$('#sqCount').textContent = n + (n === 1 ? ' soldier' : ' soldiers')
      const wi = U.$('#wIcon'), wc = wi.getContext('2d'); wc.clearRect(0, 0, wi.width, wi.height); wc.drawImage(Icons.gun(WEAPONS[run.wpn].gun, wi.width, wi.height), 0, 0)
    }
    // Keep the warning attached to a moving attacker.
    if((!run.raid || run.op || run.endless) && G.phase==='waves'){
      const spec=Encounters.roster[G.L.site]
      for(const z of Ents.live){
        if(z.variant<0 || z.z < -15 && !z.shell)continue
        if(!this.project(z.x,2.02*z.scale,z.z,cam))continue
        const x=this._v.x,y=this._v.y,unit=run.op?Encounters.roster[z.variant]:spec
        if(z.shell){
          g.save();g.lineWidth=3;g.strokeStyle='#ffbd50'
          g.fillStyle='#10151cee';g.beginPath();g.arc(x,y,11*s,0,Math.PI*2);g.fill()
          g.beginPath();g.arc(x,y,11*s,-Math.PI/2,Math.PI*(.1+1.4*z.breakAt/.24));g.stroke()
          g.font='bold '+Math.round(15*s)+'px Arial';g.fillStyle='#ffdc76'
          g.textAlign='center';g.textBaseline='middle'
          g.fillText(Math.abs(z.flank-G.squadX)<2.15?'◆':z.flank>0?'›':'‹',x,y)
          g.restore()
          continue
        }
        g.fillStyle='#10151ce6';g.beginPath();g.arc(x,y,6*s,0,Math.PI*2);g.fill()
        g.strokeStyle=z.wind>0?'#ff472b':'#'+unit.color.toString(16).padStart(6,'0')
        g.lineWidth=2*s;g.stroke()
        g.fillStyle='#fff';g.font='bold '+Math.round(10*s)+'px Arial'
        g.textAlign='center';g.textBaseline='middle'
        g.fillText(z.wind>0?'!':z.armor?'◆':unit.unit[0],x,y)
      }
    }
    // Zombie health bars (only when hurt).
    g.lineWidth = 1
    for (const zb of Ents.live) {
      if (zb.type!==2 || zb.hp >= zb.max || zb.z < -45) continue
      if (!this.project(zb.x, 1.95 * zb.scale, zb.z, cam)) continue
      const d = U.clamp(16 / Math.max(4, G.cam.position.distanceTo(this._v.set(zb.x, 0, zb.z))), 0.45, 1.2)
      this.project(zb.x, 1.95 * zb.scale, zb.z, cam)
      const bw = (zb.type === 2 ? 46 : 30) * s * d, bh = Math.max(3, 5 * s * d), x = this._v.x - bw / 2, y = this._v.y
      g.fillStyle = '#000b'; g.fillRect(x - 1, y - 1, bw + 2, bh + 2)
      g.fillStyle = zb.type === 2 ? '#ff8a2a' : '#ff3a3a'; g.fillRect(x, y, bw * Math.max(0, zb.hp / zb.max), bh)
    }
    // Countdown at the actual landing point, visible even through a crowded formation.
    for (const rock of Ents.rocks) {
      // Consecutive pulses can target the same spot. Show the nearest deadline.
      if(Ents.rocks.some(other=>other!==rock && Math.abs(other.x1-rock.x1)<1 &&
        Math.abs(other.z1-rock.z1)<1 && other.dur-other.t<rock.dur-rock.t))continue
      if (!this.project(rock.x1,.2,rock.z1,cam)) continue
      const x = this._v.x, y = this._v.y, radius = 17*s
      g.beginPath(); g.arc(x,y,radius,0,Math.PI*2)
      g.fillStyle = '#350807d9'; g.fill()
      g.beginPath(); g.arc(x,y,radius,-Math.PI/2,Math.PI*(1.5-2*rock.t/rock.dur))
      g.strokeStyle = '#ff512b'; g.lineWidth = 3; g.stroke()
      g.fillStyle = '#fff'; g.font = 'bold '+Math.round(13*s)+'px Arial'
      g.textAlign = 'center'; g.textBaseline = 'middle'
      g.fillText((rock.dur-rock.t).toFixed(1),x,y)
    }
    // Gunner health bars.
    for (const so of G.squad) {
      if (so.hp>=so.max*.65 || !so.alive || !this.project(so.x, 2.0 * SOLDIER_SCALE + 0.15, so.z, cam)) continue
      const bw = 34 * s, bh = 6 * s, x = this._v.x - bw / 2, y = this._v.y, f = so.hp / so.max
      g.fillStyle = '#000c'; g.fillRect(x - 1.5, y - 1.5, bw + 3, bh + 3)
      g.fillStyle = f > 0.6 ? '#4ef06a' : f > 0.3 ? '#ffd23a' : '#ff4a3a'; g.fillRect(x, y, bw * f, bh)
    }
    for(const c of Ents.crates){
      if(c.fade || !this.project(c.x,1.25,c.z,cam))continue
      const x=this._v.x,y=this._v.y
      this.project(c.x+2,1.25,c.z,cam)
      const radius=Math.abs(this._v.x-x)
      g.textAlign='center';g.textBaseline='middle'
      g.font='900 '+Math.max(15,Math.floor(radius*.76))+'px Arial'
      g.lineWidth=Math.max(2,radius*.07);g.strokeStyle='#54dbff'
      const num=Math.max(1,Math.ceil(c.hits))
      g.strokeText(num,x,y);g.fillStyle='white';g.fillText(num,x,y)
      this.project(c.x,3.2,c.z-4.8,cam)
      g.save();g.translate(this._v.x,this._v.y)
      g.shadowColor='#784bff';g.shadowBlur=15
      g.fillStyle='#713df4cc';g.fillRect(-radius*.86,0,radius*1.72,radius*.32)
      if(c.rescue || c.gold){
        g.fillStyle='#071521';g.fillRect(-radius,-radius*.38,2*radius,radius*.72)
        g.shadowBlur=0;g.fillStyle=c.gold?'#ffda78':'#93ffeb'
        g.font='bold '+Math.max(12,radius*.4)+'px Arial'
        g.fillText(c.rescue?'RESCUE':'+100',0,0,radius*1.9)
      }else if(c.reward==='grenade'){
        g.rotate(-.5)
        g.scale(radius/50,radius/50)
        const metal=g.createLinearGradient(0,-10,0,10)
        metal.addColorStop(0,'#970052');metal.addColorStop(.32,'#ff684a')
        metal.addColorStop(.51,'#f93249');metal.addColorStop(1,'#ad064d')
        g.fillStyle=metal;g.strokeStyle='#ffa5f0';g.lineWidth=2
        g.beginPath();g.ellipse(0,0,29,10,0,0,Math.PI*2);g.fill();g.stroke()
        g.fillRect(-36,-5,16,10);g.fillRect(-38,-10,5,20)
      }else g.drawImage(Icons.get(c.reward,64),-radius*.42,-radius*.57,radius*.84,radius*.84)
      g.restore()
    }
    if(run.supply && !run.bossKilled){
      const item=run.supply
      this.project(-5.94,1.55,-4.77,cam)
      const size=U.clamp(Math.min(innerWidth/410,innerHeight/560),.81,1.35)
      const x=Math.max(44*size,this._v.x),y=this._v.y
      g.save()
      g.translate(x,y);g.scale(size,size)
      g.textAlign='center';g.textBaseline='middle'
      const plate=g.createLinearGradient(0,-55,0,31)
      plate.addColorStop(0,'#104c72');plate.addColorStop(.45,'#092a46');plate.addColorStop(1,'#041422')
      g.fillStyle=plate;g.strokeStyle=run.railLock?'#fff':'#53edff';g.lineWidth=2
      g.beginPath();g.roundRect(-40,-55,80,86,8);g.fill();g.stroke()
      g.fillStyle='#9cefff';g.font='bold 12px Arial'
      g.fillText(item.name.toUpperCase(),0,-44,74)
      if(item.gun){
        const light=g.createLinearGradient(0,-35,0,-4)
        light.addColorStop(0,'#62c5ee');light.addColorStop(.52,'#dcfcff');light.addColorStop(1,'#4ab1dc')
        g.fillStyle=light;g.beginPath();g.roundRect(-37,-35,74,31,4);g.fill()
        g.drawImage(Icons.gun(WEAPONS[item.gun].gun,216,90),-36,-35,72,30)
      }else g.drawImage(Icons.get(item.icon,64),-16,-36,32,32)
      g.fillStyle='white';g.font='900 18px Arial'
      g.fillText(run.rail+' / '+item.hits,0,10)
      g.fillStyle='#215367';g.fillRect(-34,22,68,5)
      g.fillStyle='#52faff';g.fillRect(-34,22,68*(run.railLock?run.railLock/.75:run.rail/item.hits),5)
      g.fillStyle='#04233b';for(let i=1;i<5;i++)g.fillRect(-34+68*i/5,22,1,5)
      g.restore()
    }
    // Floating numbers.
    const dt = Math.min(0.05, G.state === 'play' ? frameTime : 0)
    g.textAlign = 'center'; g.textBaseline = 'middle'
    let active = 0
    for (const f of this.floats) {
      if (!f.on) continue
      active++
      f.t += dt; if (f.t >= f.life) { f.on = false; continue }
      if (!this.project(f.x, f.y + f.t * 1.6, f.z, cam)) continue
      // Smaller far away, so a big fight down the street stays readable.
      const dk = U.clamp(17 / Math.max(4, G.cam.position.z - f.z), 0.5, 1.15)
      const p = f.t / f.life, a = p > 0.6 ? 1 - (p - 0.6) / 0.4 : 1, sz = Math.round(18 * s * f.scale * dk * (p < 0.15 ? 0.7 + p * 2 : 1))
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
