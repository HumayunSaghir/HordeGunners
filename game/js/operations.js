'use strict'
// Campaign events use the existing formation. They never increase the sector quota.
const Ops={
  goals:[150,600,1500],
  rank(kills){return kills>=1500?3:kills>=600?2:kills>=150?1:0},
  medals:[
    ['Airborne','Rescue a soldier',r=>r.rescued],
    ['Demolition','15 kills in one blast chain',r=>r.chainBest>=15],
    ['Iron line','Clear a level without losses',r=>r.won&&!r.lost],
    ['Last stand','Win with one survivor',r=>r.won&&Game.aliveCount()===1],
    ['Marksman','Break two boss plates',r=>r.plates>=2]
  ],
  setup(r){
    const d=Save.d
    r.roll=U.rng(8191*r.n+313*d.plays+17*d.kills+51)
    r.event=r.n===1?'rescue':['air','armor','collapse','rescue'][Math.floor(r.roll()*4)]
    r.eventAt=Math.min(11.2,Game.L.dur*.31)
    r.gold=r.n>1 && r.roll()<.16
    // A fast sweep can finish the horde before late cargo reaches the road.
    const second=Game.L.ev.filter(e=>e.k==='crate')[1]
    if(second && (r.gold||r.event==='rescue'))second.t=Math.min(11,second.t)
    r.nextPick=32
    r.taken=[]
    r.ranks=d.mastery.map(k=>this.rank(k))
    r.xp=new Uint32Array(20)
    r.chainBest=r.cargoCount=0
    this.veterans(r)
  },
  veterans(r){
    const count=Math.min(3,r.ranks.filter(k=>k>=2).length)
    for(const s of Game.squad.slice(0,count)){
      if(s.elite)continue
      s.elite=true
      s.hp+=20;s.max+=20
      s.look.c3=rgb(0xb48639)
      s.color=0xffce63
    }
  },
  settle(r){
    if(!r.xp || r.settled)return
    r.settled=true
    const d=Save.d,awards=[]
    for(let i=0;i<20;i++){
      const k=d.mastery[i]+=r.xp[i],rank=this.rank(k)
      if(rank>r.ranks[i]){
        awards.push(WEAPONS[i].name+' rank '+rank)
        if(rank>=2 && r.ranks[i]<2 && r.ranks.filter(v=>v>=2).length<3)awards.push('Elite soldier')
        if(rank===3 && !(d.colors&32)){d.colors|=32;awards.push('Gilded uniform')}
      }
    }
    this.medals.forEach(([name,,earned],i)=>{
      if(!(d.medals&(1<<i)) && earned(r)){
        d.medals|=1<<i;d.coins+=75;awards.push(name+' +75')
      }
    })
    r.awards=awards.join(' · ')
  },
  records(){
    UI.show('records')
    const d=Save.d
    U.$('#medals').innerHTML=this.medals.map(([name,desc],i)=>
      '<div><b>'+name+'</b><span>'+desc+'</span><strong>'+((d.medals>>i)&1?'Earned':'+75')+'</strong></div>').join('')
    U.$('#rifles').innerHTML=WEAPONS.map((w,i)=>{
      const k=d.mastery[i],rank=this.rank(k),goal=this.goals[rank]
      return '<div><b>'+w.name+'</b><span>'+U.fmt(k)+(goal?' / '+U.fmt(goal):' kills')+'</span><strong>Rank '+rank+'</strong></div>'
    }).join('')
  },
  cargo(r,c){
    if(r.raid || ++r.cargoCount!==2)return
    if(r.event==='rescue'){
      c.rescue=true
      c.hits=c.max=Math.ceil(c.max*.55)
      if(r.options)UI.toast('Shoot the teal cargo to rescue a soldier')
      else UI.hint('Shoot the teal cargo to rescue a soldier',false,3)
    }
    if(r.gold || c.rescue){
      c.gold=r.gold
      c.mat.vertexColors=false
      c.mat.color.setHex(c.gold?0xffb52a:0x147a86)
      c.mat.metalness=c.gold?.38:.15
      c.mat.roughness=.46
    }
  },
  reward(c,r){
    if(c.rescue){
      r.rescued=true
      if(!Game.addTemp(1))Game.healAll()
      UI.floatText('RESCUED',c.x,2.5,c.z,'#86ffe9',1.2)
    }
    if(c.gold){
      r.coins+=100;r.charge=100
      FX.coins(c.x,2,c.z,12);Sound.coin()
      UI.toast('Gold cache · +100 coins and full charge')
    }
  },
  trigger(r){
    const group=Ents.live.filter(z=>z.variant<0 && z.type===0 && z.z<-8 && z.z>-28)
    if(r.event==='armor'){
      const row=group.sort((a,b)=>b.z-a.z).slice(0,6)
      if(!row.length)return
      for(const z of row){
        z.armor=z.armored=true;z.model=3;z.limp=false
        z.look.c0=rgb(0x84b2de);z.speed*=.84;z.scale*=1.09
      }
      UI.banner('ARMORED ZOMBIES','#b4e4ff',.9)
    }else if(r.event==='air'){
      r.flyAt=Game.t;r.volleyAt=Game.t+.72
      UI.banner('AIR SUPPORT','#99eeff',.85)
    }else if(r.event==='collapse'){
      r.dropAt=Game.t
      Sound.explode(true);FX.shake=Math.max(FX.shake,.36)
      for(const z of [-3,-17]){
        FX.debris(6.8,.45,z,15,[0x877763,0x373435],6,.21)
        FX.explosion(6.5,.45,z,1)
      }
      r.blasts.push({x:5.8,z:-17,r:3.7,travel:0})
      UI.banner('BRIDGE COLLAPSE','#ffb375',.85)
    }
  },
  update(r){
    if(Game.phase==='waves' && Game.t>=r.eventAt){
      r.eventAt=Infinity
      this.trigger(r)
    }
    if(r.flyAt!=null && Game.t-r.flyAt<3 && Game.t>=r.volleyAt){
      r.volleyAt+=.48
      const target=Ents.live.find(z=>z.z<-7 && z.z>-24)
      if(target){
        const {x,z}=target
        r.blasts.push({x,z,r:1.32,travel:0})
        FX.explosion(x,1,z,.56);Sound.explode(false)
      }
    }
    if(r.drone && Game.t>=r.droneAt && !r.bossKilled){
      r.droneAt=Game.t+.48
      const target=Ents.boss || Ents.live.reduce((a,b)=>!a||b.z>a.z?b:a,null)
      if(target){
        const x=Game.squadX+.9,z=target.z
        const a=Math.atan2(target.x-x,Math.max(.1,-z))
        Bullets.spawn(x,2.2,0,Math.sin(a)*78,-Math.cos(a)*78,.65,WEAPONS[r.wpn].dmg*3*r.dmgMul,1,r.wpn,0)
        FX.muzzle(x,2.2,0,r.wpn)
      }
    }
  },
  bullet(r,z,x,dmg){
    if(r.critical && Math.abs(x-z.x)<z.r*.22){
      dmg*=2
      FX.blood(z.x,1.64*z.scale,z.z,3)
      if(Game.t>=(r.critAt||0)){
        UI.floatText('HEADSHOT',z.x,2*z.scale,z.z,'#ffdc85',.54)
        r.critAt=Game.t+.9
      }
    }
    if(r.explosive && Game.t>=(r.splashAt||0)){
      r.splashAt=Game.t+.95
      r.blasts.push({x:z.x,z:z.z,r:1.25,travel:0})
      FX.explosion(z.x,1,z.z,.48);Sound.explode(false)
    }
    return dmg
  },
  // One merged hull and a rotor per aircraft, allocated once on first use.
  aircraft(drone){
    const hull=[],steel=0x324139,black=0x121922
    const box=(x,y,z,w,h,d,c)=>hull.push(Geo.P(Geo.box(w,h,d),c,x,y,z))
    if(drone){
      box(0,0,0,.62,.28,.54,steel)
      box(0,0,0,1.5,.08,.14,black)
      for(const s of [-1,1])hull.push(Geo.P(Geo.cyl(.32,.32,.09,12),black,s*.7,.08,0))
      box(0,-.12,-.28,.21,.12,.1,0x71eeff)
    }else{
      hull.push(Geo.P(Geo.ball(1,14,9),steel,0,0,0,0,0,0,0,1.78,.78,.82),
        Geo.P(Geo.ball(1,12,8),0x1e3545,1,.19,0,0,0,0,0,.81,.55,.74),
        Geo.P(Geo.cyl(.36,.1,3.75),steel,-2.6,.12,0,0,0,-Math.PI/2),
        Geo.P(Geo.box(.46,1.24,.15),steel,-4.26,.61,0,0,0,.32))
      box(0,.8,0,.2,.5,.2,black);box(-4.45,1.19,0,.47,.11,.19,0xff6429)
      box(-.24,0,0,.55,.14,3.6,steel)
      for(const s of [-1,1]){
        box(0,-.19,1.48*s,1.42,.43,.4,black)
        box(.72,-.19,1.48*s,.1,.39,.34,0xe2a440)
        box(-.4,.64,.32*s,1.64,.36,.39,black)
        box(-.22,.16,.78*s,.66,.39,.05,0x152b39)
      }
    }
    const craft=new T.Mesh(Geo.merge(hull),new T.MeshLambertMaterial({vertexColors:true}))
    if(!drone){
      const rotor=new T.Mesh(Geo.merge([0,Math.PI/2].map(a=>Geo.P(Geo.box(7.8,.04,.15),black,0,0,0,0,a))),new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.61}))
      rotor.position.y=1.08;craft.add(rotor)
    }
    Game.scene.add(craft)
    return craft
  },
  draw(r){
    const active=r&&!r.raid&&(Game.state==='play'||Game.state==='paused')
    const fly=active && r.flyAt!=null ? Game.t-r.flyAt : Infinity
    if(fly<3.6){
      const m=this.air ||= this.aircraft(false)
      m.position.set((fly-1.8)*9,5.6+Math.sin(fly*2)*.3,-14+fly)
      m.rotation.set(.26,.18,-.13)
      m.children[0].rotation.y=fly*38
    }
    if(this.air)this.air.visible=fly<3.6
    if(active && r.drone){
      const m=this.uav ||= this.aircraft(true)
      m.position.set(Game.squadX+.9,2.2+.12*Math.sin(Game.t*5),0)
      m.rotation.z=.08*Math.sin(Game.t*4)
    }
    if(this.uav)this.uav.visible=!!(active&&r.drone)
    for(const [i,m] of Bridge.spans.entries()){
      const t=active && r.dropAt!=null ? Math.max(0,Game.t-r.dropAt-.14*i) : 0
      m.visible=t<3
      m.position.y=-.6-4.9*t*t;m.rotation.z=-t*(1.2+i);m.rotation.x=t*.52
    }
    const b=Ents.boss
    if(active && b?.plate && !b.dying){
      if(!this.plate){
        const parts=[Geo.P(Geo.box(1.55,1.6,.27),0x333f49)]
        for(const y of [-.61,0,.61])parts.push(Geo.P(Geo.box(1.63,.14,.32),0xc38a30,0,y,0))
        this.plate=new T.Mesh(Geo.merge(parts),new T.MeshLambertMaterial({vertexColors:true}))
        Game.scene.add(this.plate)
      }
      this.plate.position.set(b.x+b.plateSide*1.07,1.28*b.scale,b.z+1.03)
      this.plate.rotation.set(-.25,b.yaw+.23*b.plateSide,-.12*b.plateSide)
    }
    if(this.plate)this.plate.visible=!!(active&&b?.plate&&!b.dying)
  }
}
