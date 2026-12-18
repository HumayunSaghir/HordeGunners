'use strict'
// All timings are simulation seconds. Warnings, choices and ambushes freeze on pause.
const Tactics={
  sites:['TIDAL SURGE','FALLING CARGO','ICE SLIDE','STEAM VENTS','GRID SURGE'],
  kits:[
    ['Reflex sight','Tighter spread and wider aim assist'],
    ['Drum magazine','12% faster fire, wider spread'],
    ['Heavy rounds','24% more damage, 10% slower fire']
  ],
  uniforms:[
    ['Cobalt',0x147cdd,0x0b62ce],['Ember',0xe06629,0x693725],
    ['Glacier',0xa5ebf8,0x285f85],['Violet',0xbf71ff,0x603890],['Viper',0x68df80,0x1a6450],['Gilded',0xe1aa52,0x262f36],['Arctic',0xd6edfa,0x384c64]
  ],
  columns(n,shape){return shape===1?(n>=15?6:5):shape===2?(n>=12?3:2):n>=15?5:n>=10?4:3},
  setup(r){
    const kit=Save.d.kit
    r.spread=[.65,1.35,1][kit]
    r.assist=kit===0 ? .95 : .74
    if(kit===1)r.rateMul*=1.12
    if(kit===2){r.dmgMul*=1.24;r.rateMul*=.9}
    r.nextHazard=r.n===1?8:5.8
    r.nextRush=3.8
    r.pushes=0
    r.ground=[]
    r.evades=0
    r.hitsTaken=0
    r.plates=0
    Ops.setup(r)
  },
  choices:[
    ['Piercing rounds','Shoot through one more target',r=>r.pierce=1],
    ['Field dressing','Heal 40 HP and block the next hazard',r=>{
      for(const s of Game.squad)if(s.alive)s.hp=Math.min(s.max,s.hp+40)
      r.guard=true
    }],
    ['Boss hunter','+50% damage against bosses',r=>r.hunter=true],
    ['Reinforce','Add three riflemen or heal a full squad',()=>{if(!Game.addTemp(3))Game.healAll()}],
    ['Fast cycle','+22% rate of fire',r=>r.rateMul*=1.22],
    ['Shock ammo','+30% damage and refill Overdrive',r=>{r.dmgMul*=1.3;r.charge=100}],
    ['Blast rounds','Splash damage every second',r=>r.explosive=true],
    ['Marksman','Center hits deal double damage',r=>r.critical=true],
    ['Escort drone','Adds an airborne rifle',r=>{r.drone=true;r.droneAt=Game.t}],
    ['Shield','Block all damage for 9s',r=>r.shieldUntil=Game.t+9],
    ['Double time','Double fire rate for 10s',r=>r.doubleUntil=Game.t+10],
    ['Reserve cell','Fill Overdrive',r=>r.charge=100],
    ['Medic','Restore 25 HP per gunner',()=>{for(const s of Game.squad)if(s.alive)s.hp=Math.min(s.max,s.hp+25)}]
  ],
  offer(r){
    // Keep a defensive option in every draw, and never repeat a permanent perk.
    const draw=ids=>{
      const pool=ids.filter(i=>!r.taken.includes(i))
      return pool[Math.floor(r.roll()*pool.length)] ?? 10
    }
    const first=!r.offered && r.n===1 ? 0 : draw([0,2,4,5,6,7,8])
    const second=draw([1,3,9])
    r.options=[first,second,draw([0,2,4,5,6,7,8,10].filter(i=>i!==first))]
    if(r.endless){
      // The same timed choices for everyone in a season, without permanent stacking.
      r.options=[10,9,11,12]
      r.options.splice(Math.floor(r.roll()*4),1)
    }
    r.offered=true
    r.nextPick=Game.t+32
    r.expiry=Game.t+7
    const box=U.$('#fieldPick')
    r.options.forEach((id,i)=>{
      const [name,desc]=this.choices[id]
      box.children[i].innerHTML='<b>'+(Input.touchUI?'':(i+1)+' · ')+name+'</b><small>'+desc+'</small>'
    })
    UI.hint(null)
    box.classList.toggle('bossPick',Game.phase==='boss')
    box.hidden=false
    Sound.rack()
  },
  choose(i){
    const r=Game.run
    if(Game.state!=='play'||!r.options||r.options[i]==null)return
    if(!r.endless && ![1,3,9,10].includes(r.options[i]))r.taken.push(r.options[i])
    const [name,,grant]=this.choices[r.options[i]]
    r.options=null
    U.$('#fieldPick').hidden=true
    grant(r)
    Sound.pickup()
    UI.banner(name.toUpperCase(),'#8cfaff',.85)
  },
  // Existing rows peel off as a pack. No extra units or off-screen spawns.
  rally(r){
    const side=(r.pushes+r.n)%2?1:-1
    const cross=r.pushes%3===2
    const pack=Ents.live.filter(z=>z.variant<0 && z.type===0 && z.z<-10 && z.z>-34 &&
      (cross?Math.abs(z.x)>2:z.x*side>1.25)).sort((a,b)=>b.z-a.z)
    const size=Math.min(pack.length,4+Math.min(5,r.n))
    for(let i=0;i<size;i++){
      const z=pack[i]
      z.rushAt=Game.t+1.35+i*.085
      z.rushType=i===0 && r.n>=3?3:1
      z.pack=true
    }
    if(size){
      UI.banner(cross?'PINCER RUSH':side>0?'RIGHT AMBUSH ›':'‹ LEFT AMBUSH','#ffb268',1)
      Sound.signal(side)
    }
    r.nextRush=Game.t+8.5
    r.pushes++
  },
  warn(r,site){
    const x=U.clamp(Game.squadX,-4.5,4.5),side=x>0?-1:1
    const add=(center,width,delay,power)=>{
      const span=Game.squadHalf>2.5?1.34:width
      // New players learn the warning in the first sectors before it hurts.
      r.ground.push({center,width:Math.min(width,span),delay,power:power*Game.early()*(r.n===1?.9:1),site,start:Game.t})
    }
    // Leave at least one clear escape route, even when hugging a rail.
    if(site===0)add(x,2.05,2.35,29)
    if(site===1){add(x,1.65,1.9,31);add(x+side*2.5,1.25,2.75,16)}
    if(site===2){add(x-side*.7,1.55,2.1,22);add(x+side*1.25,1.5,2.8,19)}
    if(site===3){add(x,1.9,2,21);add(x,1.9,3.15,19)}
    if(site===4){add(x,1.55,1.75,24);add(x+side*3.2,1.15,2.55,19)}
    r.nextHazard=Game.t+(r.n===1?10:8.5)
    Sound.signal(side)
  },
  // Reuse the two warning props between strikes and hide them on state changes.
  scenery(r){
    if(this.props)for(const item of this.props)item.visible=false
    if(!r?.ground?.length || (Game.state!=='play' && Game.state!=='paused'))return
    if(!this.props){
      this.props=[]
      const slab=Geo.merge([
        Geo.P(Geo.box(1.96,1.2,1.6),0x87431d),
        ...[-.85,-.5,0,.5,.85].map(x=>Geo.P(Geo.box(.08,1.24,1.65),0xe89a47,x))
      ])
      const ice=Geo.merge(Array.from({length:11},(_,j)=>
        Geo.P(Geo.cyl(.04,.32,.48+.16*(j%4),5),j%2?0xbdeaff:0x65b2db,(j%4-1.5)*.48,0,Math.floor(j/4)*.46,0,0,j*.38)))
      for(let k=0;k<2;k++){
        const m=new T.Mesh(slab,new T.MeshLambertMaterial({vertexColors:true}))
        m.visible=false
        Game.scene.add(m)
        this.props.push(m)
      }
      this.slabs=[null,slab,ice]
    }
    r.ground.forEach((a,i)=>{
      const left=a.delay-(Game.t-a.start)
      if((a.site!==1 && a.site!==2) || left>.85)return
      const m=this.props[i],t=1-Math.max(0,left)/.85
      m.visible=true
      m.geometry=this.slabs[a.site]
      m.scale.x=a.width*.83
      m.position.set(a.center,a.site===1 ? .6+11*(1-t*t):.25,a.site===1 ? .3:-10+10*t)
      m.rotation.set(0,.28*t,a.site===1 ? .3*(1-t):0)
    })
  },
  inLane(s,a){return Math.abs(s.x-a.center)<a.width},
  ground(r){
    for(let i=r.ground.length-1;i>=0;i--){
      const a=r.ground[i]
      const left=a.start+a.delay-Game.t
      if(left>0){
        if(left<.85 && Game.t>=(a.emit||0)){
          a.emit=Game.t+.045
          for(let k=0;k<4;k++){
            const x=a.center+U.rand(-a.width,a.width)
            if(a.site===0)FX.add(FX.smoke,x,.16,-left*11,0,2,10,.32,.55,1.25,0x49abdf,0xd1fbff,-4,1,.85)
            if(a.site===3)FX.add(FX.smoke,x,.1,U.rand(-1,2),0,3,0,.38,.25,1.1,0xffac77,0xddddee,0,1,.55)
            if(a.site===4)FX.spark(x,.1,U.rand(-2,2),0xb464ff)
          }
        }
        continue
      }
      r.ground.splice(i,1)
      const hit=Game.squad.filter(s=>s.alive && this.inLane(s,a))
      if(!hit.length){
        r.evades++
        r.charge=Math.min(100,r.charge+15)
        r.coins+=3
        UI.floatText('DODGE +3',Game.squadX,2,0,'#89faff',1)
      }else if(r.guard){r.guard=false;UI.banner('BLOCKED','#8cefff',.6)}
      else for(const s of hit)Game.damageSoldier(s,a.power)
      const color=[0x49c8ff,0xffac49,0xc3edff,0xff8420,0xd365ff][a.site]
      for(let j=-1;j<=2;j++){
        FX.debris(a.center,.3,j,4,[color,0x757a82],5,.15)
        FX.spark(a.center,.4,j,color)
        if(a.site===3)FX.fire(a.center,.25,j,1.3)
      }
      FX.shake=Math.max(FX.shake,.2)
      Sound.explode(false)
      if(Game.state!=='play')return
    }
  },
  update(r,L){
    if(r.options && Game.t>=r.expiry){
      if(!r.endless && (r.n===1 || r.moved))this.choose(r.lost || r.hitsTaken>140?1:0)
      else{
        r.options=null
        U.$('#fieldPick').hidden=true
        r.charge=Math.min(100,r.charge+10)
      }
    }
    if(r.endless){
      if(!r.options && Game.t>=r.nextPick && !r.breakUntil)this.offer(r)
      return
    }
    Ops.update(r)
    if(Game.phase!=='waves'){
      if(Game.phase==='boss' && Game.t>=r.nextPick && !r.options && Ents.boss?.hp>Ents.boss?.max*.25)this.offer(r)
      return
    }
    if(r.remaining<=18 && !r.finalRush){
      r.finalRush=true
      for(const z of Ents.live){
        z.rushAt=0
        if(z.variant<0 && z.type===0)z.type=1
        z.speed=Math.max(4.15,z.speed)
        z.steer=3.2
      }
      if(r.remaining>1)UI.banner('LAST RUSH','#ffd282',.8)
    }
    if(r.remaining>18 && Game.t>=r.nextRush)this.rally(r)
    if(r.remaining>24 && Game.t>=r.nextHazard && !r.options)this.warn(r,L.site)
    // A first-sector tutorial tip is read before the picker replaces it.
    const tip=(UI.hintText && Game.t<UI.hintUntil)||(r.n===1 && !(Save.d.tut&4))
    if(((!r.offered && r.remaining<L.total*.57) || Game.t>=r.nextPick) && !r.options && !r.ground.length && r.remaining>18 && !tip)this.offer(r)
    this.ground(r)
  },
  boss(b){
    b.stage=1
    b.plateSide=Game.L.n%2?-1:1
    b.plate=b.plateMax=b.max*.065
  },
  bossDamage(b,dmg,x){
    if(Game.run.hunter)dmg*=1.5
    if(!b.plate)return dmg
    if(Math.abs(x-b.x-b.plateSide*1.07)>.76)return dmg*.72
    b.plate=Math.max(0,b.plate-dmg)
    if(!b.plate){
      FX.debris(x,4,b.z,12,[0xe67934,0x443735],6,.19)
      Sound.plate()
      Game.run.plates++
      UI.banner('ARMOR BROKEN','#ffe194',.64)
      Game.hitStop=Math.max(Game.hitStop||0,.1);FX.shake=Math.max(FX.shake,.35)
      return dmg+b.max*.065
    }
    return dmg*1.4
  },
  draw(g,cam,r){
    if(!r.ground)return
    if(r.options){
      U.$('#fieldPick').style.setProperty('--left',U.clamp((r.expiry-Game.t)/7,0,1))
    }
    let soon=null
    for(const a of r.ground){
      if(!soon||a.start+a.delay<soon.start+soon.delay)soon=a
    }
    if(soon){
      const x=UI.w/2,y=Math.max(68,UI.h*.205)
      g.fillStyle='#300f0ce8';g.fillRect(x-111,y-13,222,26)
      g.fillStyle='#ffcf95';g.font='bold 13px Arial';g.textAlign='center';g.textBaseline='middle'
      g.fillText(this.sites[soon.site]+'  ·  MOVE  '+Math.max(0,soon.start+soon.delay-Game.t).toFixed(1),x,y)
    }
    const b=Ents.boss
    if(b && !b.dying && b.plate && UI.project(b.x+b.plateSide*1.07,1.28*b.scale,b.z+1.2,cam)){
      const x=UI._v.x,y=UI._v.y,size=12*UI.s
      g.lineWidth=4;g.strokeStyle='#211208';g.beginPath();g.arc(x,y,size,0,Math.PI*2);g.stroke()
      g.lineWidth=3;g.strokeStyle='#ffcc4b';g.beginPath();g.arc(x,y,size,-Math.PI/2,Math.PI*2*b.plate/b.plateMax-Math.PI/2);g.stroke()
      g.fillStyle='#ffdf70';g.fillRect(x-2,y-2,4,4)
    }
  }
}
