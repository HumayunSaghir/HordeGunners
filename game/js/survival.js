'use strict'
// Seasons align with the CrazyGames leaderboard reset on Mondays at 09:00 UTC.
const Survival={
  week(now=Date.now()){return Math.floor((now-Date.UTC(1970,0,5,9))/604800000)},
  names:['Raven','Lynx','Cobra','Wolf'],
  season(){
    const d=Save.d,w=this.week()
    if(d.week!==w){
      d.week=w;d.scores=[];d.weekProgress=0
    }
    const color=1+w%4
    const [task,goal]=[['kills',350],['waves',9],['specialists',16],['points',40000]][w%4]
    return {color,task,goal}
  },
  score(r=Game.run){return r.kills*100+r.bestCombo*25+r.waves*500+r.elites*150},
  tier(score){
    return score>=60000?'Commander':score>=30000?'Captain':score>=15000?'Sergeant':score>=5000?'Corporal':'Recruit'
  },
  init(r,L){
    this.season()
    Object.assign(r,{endless:true,waves:0,elites:0,week:Save.d.week,callSign:Save.d.callSign})
    r.taken=[];r.roll=U.rng(r.week*241);r.nextPick=r.week%3===1?25:32;r.ground=[]
    L.ev=[]
    L.dur=Infinity
    L.spdMul=1
    this.wave(r,L)
  },
  wave(r,L){
    const w=r.waves
    const rand=U.rng(r.week*313+w*73)
    L.site=(r.week+Math.floor(w/3))%5
    Districts.select(L.site)
    L.hpMul=1+.09*w+.006*w*w+.045*Math.max(0,w-8)**2
    L.spdMul=Math.min(1.55,1+w*.028)
    r.waveStart=Game.t
    r.waveSize=22+Math.min(60,4*w)
    r.waveKills=r.kills
    r.breakUntil=0
    Game.ev=0
    L.ev=[]
    const side=rand()<.5?-1:1
    for(let j=0;j<r.waveSize;j++){
      const flank=j>=r.waveSize-4
      const type=flank?1:rand()<Math.min(.33,w*.035)?3:0
      const special=!flank && j%(r.week%3===2?8:10)===4
      L.ev.push({t:Game.t+(flank?6+(j-r.waveSize+4)*.22:j*5/r.waveSize),k:'z',
        x:flank?side*4.75:rand()*9-4.5,z:flank?-16:-21-rand()*8,type:special?0:type,special})
    }
    L.ev.push({t:Game.t+4.4,k:'warning',side})
    // Keep late attack power bounded so health growth eventually wins out.
    const drops=w<12?['damage','shooter','heal','weapon']:['grenade','shooter','heal','grenade']
    L.ev.push({t:Game.t+1,k:'crate',x:-side*3.7,z:-21,hits:8,reward:drops[w%4]})
    L.ev.sort((a,b)=>a.t-b.t)
  },
  advance(r,L){
    if(r.breakUntil){
      if(Game.t>=r.breakUntil)this.wave(r,L)
    }else if(Game.ev===L.ev.length && !Game.pending.length && !Ents.live.length){
      r.waves++
      r.breakUntil=Game.t+2
      for(const s of Game.squad)if(s.alive)s.hp=Math.min(s.max,s.hp+12)
      for(const rock of Ents.rocks.slice())Ents.removeRock(rock)
      UI.banner('WAVE '+r.waves+' CLEAR  +12 HP','#8ef1ff',1.35)
      Sound.coin()
    }
  },
  finish(){
    const r=Game.run,d=Save.d
    if(r.finished)return
    r.finished=true
    r.score=this.score(r)
    const season=this.season()
    if(r.week===d.week && r.score>0){
      const entry={points:r.score,name:r.callSign}
      d.scores.push(entry)
      d.scores.sort((a,b)=>b.points-a.points)
      r.place=d.scores.indexOf(entry)+1
      d.scores=d.scores.slice(0,5)
      const prev=d.weekProgress
      d.weekProgress=Math.min(season.goal,prev+({kills:r.kills,waves:r.waves,specialists:r.elites,points:r.score})[season.task])
      if(prev<season.goal && d.weekProgress>=season.goal){
        d.colors|=1<<season.color
        r.prize=Tactics.uniforms[season.color][0]+' uniform · +300 coins'
        d.coins+=300
      }
      Save.write()
      this.submit(r.score).catch(()=>UI.toast('Online score unavailable · saved here'))
    }
    Game.state='results'
    Game.levelEnded()
    Portal.gameplay(false)
    Sound.setMusic('menu')
    Bullets.clear()
    U.$('#hud').hidden=true
    UI.clearHud()
    UI.show('standings')
    U.$('#survivalScore').textContent=r.score.toLocaleString('en-US')+' PT'
    U.$('#survivalStats').textContent=this.tier(r.score)+' · '+r.waves+' waves · '+r.kills+' kills'
    U.$('#survivalPrize').textContent=r.prize || (r.week!==d.week?'Season changed · start a new run':r.place<=5?'Weekly rank #'+r.place+' on this save':'Run complete')
    this.board('#endBoard')
  },
  async submit(score){
    // Only injected into an invited game build. No network request in standalone play.
    const secret=window.HG_SCORE_KEY
    if(!secret || !Portal.on || !Portal.sdk.user?.submitScore)return
    const iv=crypto.getRandomValues(new Uint8Array(12))
    const bytes=Uint8Array.from(atob(secret),c=>c.charCodeAt(0))
    const key=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt'])
    const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(String(score)))
    const encryptedScore=btoa(String.fromCharCode(...iv,...new Uint8Array(cipher)))
    await Portal.sdk.user.submitScore({score,encryptedScore})
  },
  board(id){
    U.$(id).innerHTML='<b>WEEKLY TOP 5 · THIS SAVE</b>'+ (Save.d.scores.map(({points,name},i)=>
      '<div><span>'+(i+1)+'  '+this.names[name]+' · '+this.tier(points)+'</span><strong>'+points.toLocaleString('en-US')+'</strong></div>').join('')||'<small>Finish your first run to set the score.</small>')
  },
  lobby(){
    UI.show('survival')
    const {task,goal,color}=this.season(),d=Save.d
    U.$('#callSign').textContent='Call sign · '+this.names[d.callSign]+'  ›'
    const rule=['Faster charge','Early draft','More mutants'][d.week%3]
    U.$('#weekly').innerHTML='<b>'+rule+' · '+Tactics.uniforms[color][0]+' uniform · 300 coins</b>'+
      (d.weekProgress===goal?'Completed':U.fmt(d.weekProgress)+' / '+U.fmt(goal)+' '+task)+' · Resets Monday 09:00 UTC'
    this.board('#lobbyBoard')
  },
  preview(d){
    const g=U.$('#kitPreview').getContext('2d'),w=WEAPONS[d.weaponLv]
    const n=Math.min(13,d.squad+7),per=Tactics.columns(n,d.formation)
    g.fillStyle='#0b1822';g.fillRect(0,0,720,176)
    g.strokeStyle='#1d3547';g.lineWidth=1
    for(let i=0;i<720;i+=22){g.beginPath();g.moveTo(i,0);g.lineTo(i,176);g.stroke()}
    for(let i=0;i<176;i+=22){g.beginPath();g.moveTo(0,i);g.lineTo(720,i);g.stroke()}
    g.fillStyle='#7c9aa6';g.fillRect(12,10,332,105)
    g.drawImage(Icons.gun(w.gun,320,108),16,8,320,108)
    g.font='bold 20px Arial';g.textAlign='center';g.fillStyle='#d6edf8'
    g.fillText(w.name.toUpperCase(),175,153)
    g.fillText(n+' GUNNERS',538,153)
    g.strokeStyle='#63879e';g.lineWidth=2
    g.beginPath();g.moveTo(356,18);g.lineTo(356,158);g.stroke()
    const step=Math.min(32,106/Math.ceil(n/per))
    for(let i=0;i<n;i++){
      const row=Math.floor(i/per),len=Math.min(per,n-row*per)
      const x=538+(i%per-(len-1)/2)*38,y=66+(row-(Math.ceil(n/per)-1)/2)*step
      g.fillStyle='#'+Tactics.uniforms[d.uniform][1].toString(16).padStart(6,'0')
      g.beginPath();g.arc(x,y,step*.38,0,Math.PI*2)
      g.fill();g.strokeStyle='#b8e7ff';g.stroke()
    }
  },
  gear(){
    UI.show('gear')
    const d=Save.d,kit=Tactics.kits[d.kit]
    this.preview(d)
    U.$('#kit').textContent=kit[0]+'  ›'
    U.$('#kitInfo').textContent=kit[1]
    U.$('#formation').textContent=['Balanced · 3–4 across','Wide · 5 across','Compact · 2 across'][d.formation]+'  ›'
    U.$('#uniform').textContent=Tactics.uniforms[d.uniform][0]+'  ›'
    U.$('#uniform').style.borderLeft='9px solid #'+Tactics.uniforms[d.uniform][1].toString(16).padStart(6,'0')
    U.$('#uniformInfo').textContent='Survival, mastery and Field Ops unlock uniforms · '+Tactics.uniforms.filter((_,i)=>!i||(d.colors&(1<<i))).length+'/7'
  },
  bind(on){
    on('#bSurvival',()=>this.lobby())
    on('#backSurvival',()=>UI.showMenu())
    on('#callSign',()=>{Save.d.callSign=(Save.d.callSign+1)%4;Save.write();this.lobby()})
    for(const id of ['#startSurvival','#againSurvival'])on(id,()=>Game.start(3,true,true))
    on('#leaveSurvival',()=>Game.toMenu())
    on('#openGear',()=>this.gear())
    for(const name of ['kit','formation','uniform'])on('#'+name,()=>{
      const d=Save.d
      if(name==='uniform'){
        do{d.uniform=(d.uniform+1)%Tactics.uniforms.length}while(d.uniform && !(d.colors&(1<<d.uniform)))
        if(!d.colors)UI.toast('Earn colors in weekly Survival missions')
      }else d[name]=(d[name]+1)%3
      Save.write()
      this.gear()
    })
    on('#closeGear',()=>UI.showHangar(UI._hangarFrom))
  }
}
