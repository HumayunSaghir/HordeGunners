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
      r.flyAt=Game.t;r.volleyAt=0;r.rockets=[];r.shots=0;r.aimed=new Set()
      r.air=this.flightPath()
      Sound.rotor(this.FLY)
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
    if(r.flyAt!=null && r.air){
      const fly=Game.t-r.flyAt, p=this.airPos(r,fly)
      if(fly<this.FLY && Math.abs(p.x)<8.5 && Game.t>=r.volleyAt && r.shots<8){
        r.volleyAt=Game.t+.26
        // The zombie closest under the helicopter's path, a little ahead of it.
        let target=null,best=1e9
        for(const z of Ents.live){
          if(z.z>-7 || z.z<-25 || r.aimed.has(z))continue
          const d=Math.abs(z.x-(p.x-1.6))+Math.abs(z.z+15)*.35
          if(d<best){best=d;target=z}
        }
        if(target){
          r.aimed.add(target)
          const side=r.shots++%2?1:-1
          const sx=p.x-.2, sy=p.y-.35, sz=p.z+1.25*side
          r.rockets.push({sx,sy,sz,x:sx,y:sy,z:sz,tx:target.x,tz:target.z,t0:Game.t,dur:.3+.04*Math.abs(target.z-sz)/10})
          FX.add(FX.glow,sx-.6,sy,sz,-6,0,0,.08,1.3,.3,0xfff2c0,0xff7a20)
          FX.add(FX.smoke,sx,sy,sz,2,.2,0,.5,.4,1.3,0xb8b0a8,0x6a6466,0,2,.5)
          Sound.whoosh()
        }
      }
      for(let i=r.rockets.length-1;i>=0;i--){
        const k=r.rockets[i]
        const u=Math.min(1,(Game.t-k.t0)/k.dur)
        k.x=k.sx+(k.tx-k.sx)*u
        k.z=k.sz+(k.tz-k.sz)*u
        k.y=k.sy*(1-u)+.9*u+.8*Math.sin(u*Math.PI)*(1-u)
        FX.add(FX.glow,k.x,k.y,k.z,0,0,0,.06,.55,.2,0xfff4c8,0xff8a30)
        FX.add(FX.smoke,k.x,k.y,k.z,U.rand(-.3,.3),.4,U.rand(-.3,.3),.7,.25,.9,0xcfc6bd,0x77706e,0,1.5,.55)
        if(u>=1){
          r.rockets.splice(i,1)
          r.blasts.push({x:k.tx,z:k.tz,r:1.45,travel:0})
          FX.explosion(k.tx,1,k.tz,.62);Sound.explode(false)
        }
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
  FLY:4.6,
  // Start just past the right edge of the screen and leave past the left edge, at the helicopter's height.
  flightPath(){
    const cam=Game.cam, v=new T.Vector3(), y=6.8, z=-10.5
    cam.updateMatrixWorld()
    const nx=x=>v.set(x,y,z).project(cam).x
    const a=nx(0), b=nx(1), per=b-a||.05
    return {right:(1.18-a)/per+3.5, left:(-1.18-a)/per-3.5, y, z}
  },
  // Fast entry, slower over the horde while firing, fast exit.
  airPos(r,fly){
    const p=r.air, u=U.clamp(fly/this.FLY,0,1)
    const s=u-.12/Math.PI*Math.sin(2*Math.PI*u)*1.3
    const speed=1-.78*Math.cos(2*Math.PI*u)*.5
    return {x:p.right+(p.left-p.right)*s, y:p.y+.25*Math.sin(fly*1.7), z:p.z+.9*Math.sin(u*Math.PI), speed, u}
  },
  // One merged hull and its rotors per aircraft, allocated once on first use.
  aircraft(drone){
    const hull=[],steel=0x324139,black=0x121922
    const box=(x,y,z,w,h,d,c)=>hull.push(Geo.P(Geo.box(w,h,d),c,x,y,z))
    if(drone){
      box(0,0,0,.62,.28,.54,steel)
      box(0,0,0,1.5,.08,.14,black)
      for(const s of [-1,1])hull.push(Geo.P(Geo.cyl(.32,.32,.09,12),black,s*.7,.08,0))
      box(0,-.12,-.28,.21,.12,.1,0x71eeff)
    }else{
      const olive=0x4a5a3c, dark=0x2c3527, glass=0x1d3a4c, P=Geo.P
      hull.push(
        P(Geo.ball(1,18,12),olive,0,0,0,0,0,0,0,1.85,.82,.8),            // body
        P(Geo.ball(1,16,10),dark,-.5,-.22,0,0,0,0,0,1.5,.55,.74),        // belly
        P(Geo.ball(1,16,10),glass,1.05,.2,0,0,0,0,0,.95,.58,.66),        // cockpit glass
        P(Geo.ball(1,10,6),0x8fc2dc,1.35,.42,.22,0,0,0,0,.32,.12,.2),    // glint
        P(Geo.ball(.2,10,8),black,1.72,-.42,0),                          // nose sensor
        P(Geo.cyl(.34,.12,3.9,10),olive,-2.75,.18,0,0,0,-Math.PI/2),    // tail boom
        P(Geo.box(.7,1.2,.1),olive,-4.5,.72,0,0,0,.42),                  // fin
        P(Geo.box(.36,.06,1.5),olive,-4.05,.25,0),                       // tail plane
        P(Geo.cyl(.09,.09,.45,8),black,0,1.02,0),                        // mast
        P(Geo.cyl(.2,.2,.18,12),black,0,1.27,0))                         // hub
      box(-.25,.72,0,1.7,.42,.78,dark)                                   // engine
      box(-1.05,.74,0,.2,.3,.84,black)                                   // exhaust
      box(-.15,-.08,0,.55,.08,2.8,dark)                                  // stub wings
      for(const s of [-1,1]){
        hull.push(P(Geo.cyl(.19,.19,1.25,10),dark,-.1,-.3,1.3*s,0,0,-Math.PI/2),     // rocket pod
          P(Geo.cyl(.19,.08,.22,10),0xc94a26,.62,-.3,1.3*s,0,0,-Math.PI/2),         // pod nose
          P(Geo.cyl(.045,.045,3.3,6),black,-.25,-1.02,.66*s,0,0,-Math.PI/2))        // skid
        box(.55,-.78,.62*s,.07,.48,.07,black);box(-.95,-.78,.62*s,.07,.48,.07,black)
        box(-.2,.05,.79*s,.9,.42,.04,0x24303a)                                        // door window
        box(.2,-.25,.81*s,.06,.06,.02,s<0?0xff3020:0x30ff60)                        // nav light
      }
      box(-4.75,1.32,0,.36,.1,.14,0xff6429)
    }
    const craft=new T.Mesh(Geo.merge(hull),new T.MeshLambertMaterial({vertexColors:true}))
    if(!drone){
      // children[0]: main blades, [1]: tail rotor, [2]: motion-blur disc.
      const blades=[0,1,2,3].map(i=>Geo.P(Geo.box(3.9,.035,.22),black,1.95*Math.cos(i*Math.PI/2),0,-1.95*Math.sin(i*Math.PI/2),0,i*Math.PI/2,.06))
      const rotor=new T.Mesh(Geo.merge(blades),new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.5,depthWrite:false}))
      rotor.position.y=1.36;craft.add(rotor)
      const tail=new T.Mesh(Geo.merge([0,Math.PI/2].map(a=>Geo.P(Geo.box(.07,1.1,.04),black,0,0,0,0,0,a))),new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.6,depthWrite:false}))
      tail.position.set(-4.62,.78,.12);craft.add(tail)
      const disc=new T.Mesh(new T.CircleGeometry(3.95,40),new T.MeshBasicMaterial({color:0x111111,transparent:true,opacity:.14,depthWrite:false,side:T.DoubleSide}))
      disc.rotation.x=-Math.PI/2;disc.position.y=1.37;craft.add(disc)
    }
    Game.scene.add(craft)
    return craft
  },
  draw(r){
    const active=r&&!r.raid&&(Game.state==='play'||Game.state==='paused')
    const fly=active && r.flyAt!=null && r.air ? Game.t-r.flyAt : Infinity
    const flying=fly<this.FLY
    if(flying){
      const m=this.air ||= this.aircraft(false)
      if(!this.airShadow){
        this.airShadow=new T.Mesh(new T.CircleGeometry(1,24),new T.MeshBasicMaterial({color:0,transparent:true,opacity:.15,depthWrite:false}))
        this.airShadow.rotation.x=-Math.PI/2;Game.scene.add(this.airShadow)
      }
      const p=this.airPos(r,fly)
      m.rotation.order='YZX'
      // Faces left (its nose is local +x), nose dips with speed, gentle roll while it fires.
      m.rotation.set(-.12*Math.sin(fly*2.3)-.06, Math.PI-.16, -(.1+.16*p.speed))
      m.position.set(p.x,p.y,p.z)
      m.scale.setScalar(1.1)
      m.children[0].rotation.y=-fly*44
      m.children[1].rotation.z=fly*70
      this.airShadow.position.set(p.x+.6,.04,p.z+1.6)
      this.airShadow.scale.set(2.5,1.05,1)
    }
    if(this.air)this.air.visible=flying
    if(this.airShadow)this.airShadow.visible=flying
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
