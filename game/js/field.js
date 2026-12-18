'use strict'
// Short, independent sorties. Use the raid simulation for fixed gear, but never
// settle a daily raid, campaign sector or survival score from a sortie.
const Field={
  list:[
    ['Convoy defense','Follow the truck. Stop infected before they hit its hull.',0,32],
    ['Extraction','Hold out for 26 seconds, then move under the helicopter.',1,35],
    ['Rescue','Move to each green beacon and hold until the gunner joins.',2,36],
    ['Night assault','Follow the beam and kill 64 illuminated infected.',4,38],
    ['Mutant invasion','Align with marked mutants to crack their armor. Kill 10.',3,40]
  ],
  count(mask){let n=0;for(let i=0;i<5;i++)n+=(mask>>i)&1;return n},
  lobby(){
    UI.show('field')
    const d=Save.d,n=this.count(d.clearedOps)
    U.$('#sorties').innerHTML=this.list.map(([title,tip,,seconds],i)=>
      '<button data-op="'+i+'"><b>0'+(i+1)+'</b><span>'+title+'<small>'+tip+'</small></span><em>'+(d.clearedOps&(1<<i)?'✓':seconds+'s')+'</em></button>').join('')
    U.$('#opReward').textContent=n+'/5  ·  '+(n<2?'Clear two missions to unlock the campaign medic':n<4?'Medic ready · Four clears unlock airstrikes':n<5?'Airstrike ready · Clear all for Arctic gear':'Medic, airstrike and Arctic uniform unlocked')
  },
  bind(on){
    on('#bField',()=>this.lobby())
    on('#fieldBack',()=>UI.showMenu())
    on('#sorties',e=>{
      const b=e.target.closest('[data-op]')
      if(b && UI.current==='field')Game.start(3,true,false,+b.dataset.op)
    })
  },
  setup(r,L,id){
    const [name,tip,site,dur]=this.list[id]
    const rand=U.rng(139+id*73+Save.d.plays*17)
    const m=r.op={id,name,tip,dur,hull:100,x:0,count:0,hold:0,next:2,side:rand()<.5?1:-1}
    Object.assign(L,{site,dur,ev:[],hpMul:1.05})
    Districts.select(site)
    if(id===2)m.survivor=Ents.makeSoldier(0,true)
    if(id===3){
      Game.scene.background.setHex(0x091831)
      Game.scene.fog.color.setHex(0x12243e)
      Bridge.rim.color.setHex(0x4183d0)
      Bridge.road.material.color.setHex(0x50678a)
    }
    // Stagger the ranks and flanking packs. No recycling of a live target.
    const ev=L.ev
    for(let wave=0;wave<(dur-3)/1.5;wave++){
      const side=wave%2?1:-1, at=wave*1.5
      const size=wave<4?10:wave%4===0?17:13
      for(let j=0;j<size;j++){
        const flank=wave%4===0 && j<3 && wave>0
        const t=at+j*.061
        const x=flank?side*(4.3+rand()):id===0 && j<5?this.route(t+4)+rand()*2-1:rand()*10-5
        ev.push({t,k:'z',x,z:-15-rand()*10,type:flank?3:rand()<.35?1:0,escort:id===0&&j<5})
      }
    }
    if(id===4)for(let i=0;i<15;i++){
      ev.push({t:1+i*2.15,k:'z',type:0,x:(i%2?1:-1)*(2+rand()*2.5),z:-18,mutant:i%5})
    }
    ev.sort((a,b)=>a.t-b.t)
    r.wpn=3;r.rateMul=1.07;r.dmgMul=1.07
  },
  route(t){return 3.6*Math.sin(t*.47)},
  spawn(m,z,e){
    z.dmg*=.8
    z.escort=!!e.escort
    if(e.mutant!=null){
      Encounters.prepare(z,e.mutant)
      z.hp=z.max=Math.max(19,z.hp*1.35)
      z.scale*=1.15;z.dmg*=.78
      z.shell=true;z.flank=Math.sign(z.x)*3.65;z.breakAt=0
    }
  },
  // Pin the mutant to a flank until the squad tracks it. The warning diamond
  // fills from sustained alignment, independent of bullet speed and frame rate.
  breach(z,h){
    if(!z.shell)return false
    if(Math.abs(Game.squadX-z.flank)<2.15)z.breakAt+=h
    if(z.breakAt>=.24){
      z.shell=false
      FX.debris(z.x,1.8,z.z,6,[0x405368,0xdeb059],4,.14)
      Sound.plate()
      return false
    }
    z.x=U.damp(z.x,z.flank,4,h)
    if(z.z< -6-(z.look.seed%1)*3)z.z+=h*2.4
    z.animT+=h;z.flash=Math.max(0,z.flash-h)
    return true
  },
  illuminated(z,m){return Math.abs(Game.squadX-m.x)<2.15 && ((z.x-m.x)/2.65)**2+((z.z+12)/8)**2<=1},
  killed(m,z){
    if((m.id===3 && this.illuminated(z,m)) || (m.id===4 && z.variant>=0 && !z.shell)){
      m.count++
      if(m.id===4 || m.count%4===0){
        FX.pop(z.x,1,z.z,0xffcc66)
        UI.floatText(m.count+' / '+(m.id===4?10:64),z.x,2.8,z.z,'#fff0ab',.82)
      }
    }
  },
  update(r,h){
    const m=r.op,t=Game.t,dx=Game.squadX-m.x
    switch(m.id){
      case 0:{
        m.x=this.route(t)
        for(const z of Ents.live){
          if(z.z< -8 || z.z> -4.5 || Math.abs(z.x-m.x)>1.45)continue
          if(t>=(m.hitAt||0)){
            m.hitAt=t+.33
            m.hull=Math.max(0,m.hull-5)
            FX.spark(z.x,1,z.z,0xffca78);Sound.crate()
          }
          z.pushZ=-13;z.pushX=z.x<m.x?-5:5
          z.escort=false
        }
        if(!m.hull)return this.finish(false)
        break
      }
      case 1:
        m.x=m.side*3.5
        if(t>=26){
          if(!m.landing){m.landing=true;UI.banner('REACH THE LANDING ZONE','#94ffce',1);Sound.signal(m.side)}
          m.hold=Math.abs(dx)<1.55?m.hold+h:Math.max(0,m.hold-h)
          if(m.hold>=1.5)return this.finish(true)
        }
        break
      case 2:
        m.x=m.side*3.5
        if(t>=m.next){
          m.hold=Math.abs(dx)<1.5?m.hold+h:Math.max(0,m.hold-h*.25)
          if(m.hold>=1.25){
            m.count++;m.hold=0;m.next=t+4.5;m.side*=-1
            Game.addTemp(1);Sound.pickup()
            UI.banner('GUNNER RESCUED','#95ffdb',.85)
            if(m.count>=4)return this.finish(true)
          }
        }
        break
      case 3:
        m.x=4.05*Math.sin(t*.55)
        World.key.intensity=.78+.14*Math.sin(t)
        if(m.count>=64)return this.finish(true)
        break
      case 4:
        if(m.count>=10)return this.finish(true)
        break
    }
    if(t>=m.dur)this.finish(m.id===0 && m.hull>0)
  },
  status(m){
    const sec=Math.max(0,Math.ceil(m.dur-Game.t))+'s'
    return ['HULL '+m.hull+'%',m.landing?'BOARD '+Math.floor(m.hold/1.5*100)+'%':'EVAC IN '+Math.ceil(26-Game.t)+'s',
      'RESCUED '+m.count+'/4','LIT '+m.count+'/64','MUTANTS '+m.count+'/10'][m.id]+'  ·  '+sec
  },
  finish(won){
    const r=Game.run,m=r.op,d=Save.d
    if(m.done)return
    m.done=true;r.won=won
    const first=won && !(d.clearedOps&(1<<m.id))
    r.total=won?(first?125:25):0
    m.summary=won?(first?'First clear':'Replay complete'):m.hull===0?'Convoy lost':Game.aliveCount()?'Time expired':'Squad down'
    if(won){
      d.clearedOps|=1<<m.id
      if(d.clearedOps===31)d.colors|=64
      d.coins+=r.total;Save.write()
      Sound.win();Portal.happy()
    }else Sound.lose()
    Game.state='results';Game.levelEnded();Portal.gameplay(false)
    Bullets.clear();Sound.setMusic('menu');UI.showResults(r)
  },
  results(r){
    const m=r.op
    U.$('#rTitle').textContent=m.summary
    U.$('#rTitle').classList.toggle('red',!r.won)
    U.$('#rLines').innerHTML=[['Operation',m.name],['Infected down',r.kills],['Survivors',Game.aliveCount()],['Time',Game.t.toFixed(1)+'s']].map(([k,v])=>'<div><span>'+k+'</span><span>'+v+'</span></div>').join('')
    const info=U.$('#rIntel')
    info.hidden=false
    info.textContent=r.won?this.count(Save.d.clearedOps)+'/5 operations cleared · '+(Save.d.clearedOps===31?'Arctic uniform unlocked':'New clears earn 125 coins'):m.tip
    U.$('#rNext').textContent=r.won?'Field ops':'Retry mission'
    U.$('#rTotal').textContent='+'+r.total
  },
  campaign(r){
    const wins=r.fieldWins
    if(wins>=2 && !r.medkit && Game.squad.some(s=>s.alive && s.hp<s.max*.36)){
      r.medkit=true
      for(const s of Game.squad)if(s.alive){s.hp=Math.min(s.max,s.hp+22);FX.heal(s.x,s.z)}
      UI.floatText('MEDIC +22',Game.squadX,2,0,'#96ffce',1)
    }
    if(wins>=4 && !r.strike && r.boost && r.remaining>50 && Game.t>6 && r.flyAt==null){
      r.strike=true;r.flyAt=Game.t;r.volleyAt=Game.t+.72
      Sound.signal(0)
    }
  },
  build(){
    // Keep the props pooled. The beams are transparent cones, not shadow lights.
    const root=this.root=new T.Group()
    Game.scene.add(root)
    const parts=[],steel=0x495440,dark=0x18222a
    const box=(x,y,z,w,h,d,c,rx=0)=>parts.push(Geo.P(Geo.box(w,h,d),c,x,y,z,rx))
    box(0,.6,0,2.05,.56,3.85,dark)
    box(0,1.12,-1.05,2.16,.92,1.94,steel)
    box(0,1.52,-1.05,2.18,.45,1.43,0x253c4c)
    box(0,1.82,-1.05,2.23,.16,1.61,steel)
    box(0,1.15,.92,2.13,.81,1.96,steel)
    box(0,1.58,1,1.91,.08,1.58,0x28342e)
    for(const sign of [-1,1]){
      for(const z of [-1.28,1.25]){
        parts.push(Geo.P(Geo.cyl(.5,.5,.38,12),0x121416,sign*1.04,.53,z,0,0,Math.PI/2))
        parts.push(Geo.P(Geo.cyl(.26,.26,.4,10),steel,sign*1.05,.53,z,0,0,Math.PI/2))
      }
      box(.82*sign,.95,1.92,.38,.2,.1,0xff4517)
      box(.8*sign,1.13,-2,.49,.29,.1,0xfff3c9)
      box(sign*.87,1.83,-1,.18,.44,.16,0xf3a927)
      box(sign*1.08,1.31,.93,.12,.64,1.96,0x384031)
    }
    for(let j=-2;j<=2;j++)box(j*.35,1.65,1,.1,.06,1.44,steel)
    this.truck=new T.Mesh(Geo.merge(parts),new T.MeshLambertMaterial({vertexColors:true}))
    this.halo=new T.Mesh(new T.RingGeometry(1.46,1.57,48),new T.MeshBasicMaterial({color:0x6affc8,toneMapped:false}))
    this.halo.rotation.x=-Math.PI/2
    this.spot=new T.Mesh(new T.CircleGeometry(1,40),new T.MeshBasicMaterial({color:0xffeb9a,transparent:true,opacity:.34,depthWrite:false,blending:T.AdditiveBlending}))
    this.spot.rotation.x=-Math.PI/2
    this.beams=[]
    for(let i=0;i<3;i++){
      const beam=new T.Mesh(new T.ConeGeometry(1,1,18,1,true),new T.MeshBasicMaterial({
        color:i?0xffdda0:0xabbfff,transparent:true,opacity:i?.12:.09,blending:T.AdditiveBlending,depthWrite:false
      }))
      this.beams.push(beam);root.add(beam)
    }
    root.add(this.truck,this.halo,this.spot)
    this.axis=new T.Vector3(0,1,0);this.dir=new T.Vector3()
  },
  beam(index,x,y,z,tx,tz,width){
    const m=this.beams[index],d=this.dir.set(x-tx,y,z-tz)
    m.position.set((x+tx)/2,y/2,(z+tz)/2)
    m.scale.set(width,d.length(),width)
    m.quaternion.setFromUnitVectors(this.axis,d.normalize())
    m.visible=true
  },
  render(r){
    const m=r?.op
    if(!m || (Game.state!=='play' && Game.state!=='paused')){
      if(this.root)this.root.visible=false
      return
    }
    if(!this.root)this.build()
    const t=Game.t,id=m.id
    this.root.visible=true
    this.truck.visible=id===0
    this.halo.visible=m.landing || (id===2 && t>=m.next)
    this.spot.visible=id===3
    if(this.chopper)this.chopper.visible=false
    for(const b of this.beams)b.visible=false
    if(id===0){
      this.truck.position.set(m.x,.03*Math.sin(t*15),-6.2)
      this.truck.rotation.y=-.24*Math.cos(t*.47)
      Ents.addShadow(m.x,-6.2,2.6)
      for(const s of [-1,1])this.beam(s<0?1:2,m.x+.8*s,1.15,-8,m.x+1.25*s,-15,.98)
    }
    if(id===1 && t>22){
      if(!this.chopper){this.chopper=Ops.aircraft(false);this.root.add(this.chopper)}
      const u=Math.min(1,(t-22)/4)
      const heli=this.chopper
      heli.visible=true
      heli.position.set(m.x+(1-u)*14*m.side,3.7+(1-u)*5+.18*Math.sin(t*4),-4-(1-u)*12)
      heli.rotation.set(.13,m.side*.95,.06*Math.sin(t*2))
      heli.children[0].rotation.y=t*38
      this.beam(0,heli.position.x,heli.position.y,heli.position.z,m.x,0,1.55)
    }
    if(this.halo.visible)this.halo.position.set(m.x,.06,0)
    if(id===2 && t>=m.next){
      const fr=Ents.fr
      Chars.sample('idle',t,fr)
      Ents.sc.push(m.x,0,-2,Math.PI,1.15,1,fr,m.survivor.look,0,0)
      Ents.addShadow(m.x,-2,1)
    }
    if(id===3){
      const aligned=Math.abs(Game.squadX-m.x)<2.15
      this.spot.material.color.setHex(aligned?0xffe68c:0x6c99be)
      this.spot.position.set(m.x,.05,-12)
      this.spot.scale.set(2.65,8,1)
      this.beam(0,7,12,-18,m.x,-12,3)
      for(const s of [-1,1])this.beam(s<0?1:2,Game.squadX+s,1,0,Game.squadX+2*s,-9,1.75)
    }
  },
  hud(g,cam,m){
    if(m.id===3 && Math.abs(Game.squadX-m.x)>=2.15 && UI.project(m.x,.5,-10,cam)){
      g.save();g.textAlign='center';g.font='bold 13px Arial'
      g.fillStyle='#0b1c2eee';g.fillRect(UI._v.x-46,UI._v.y-17,92,24)
      g.fillStyle='#bdeeff';g.fillText(Game.squadX<m.x?'FOLLOW ›':'‹ FOLLOW',UI._v.x,UI._v.y)
      g.restore()
    }
    const pickup=m.landing || (m.id===2 && Game.t>=m.next)
    if(!pickup && m.id!==0)return
    UI.project(m.x,pickup?2.6:2.3,pickup?-2:-6,cam)
    const {x,y}=UI._v
    const f=pickup?m.hold/(m.landing?1.5:1.25):m.hull/100
    g.save()
    g.fillStyle='#06141dee';g.fillRect(x-37,y-14,74,26)
    g.fillStyle='#fff';g.textAlign='center';g.font='bold 11px Arial'
    g.textBaseline='alphabetic'
    g.fillText(pickup?(m.landing?'BOARD':'RESCUE'):'ESCORT',x,y)
    g.fillStyle=f<.35&&!pickup?'#ff763e':'#8fffcf'
    g.fillRect(x-34,y+5,68*f,4)
    g.restore()
  }
}
