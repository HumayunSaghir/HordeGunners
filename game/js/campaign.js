'use strict'
// Each tour visits the same five districts with a new seeded formation and boss.
const Campaign = {
  sites:[
    {name:'Highwater', hint:'Shoot blue supplies to upgrade',sky:0x9bd0ed,fog:0x819aa9,road:0xffffff,key:0xffecd5,accent:'#70dff8'},
    {name:'Port Ember',hint:'Cargo takes 25% fewer hits',sky:0xffb775,fog:0xd18c66,road:0xe3bc9c,key:0xffd09a,accent:'#ffae58'},
    {name:'Frost Pass',hint:'Cold slows the horde by 15%',sky:0xc1e5f2,fog:0x98b9ca,road:0xe2f4ff,key:0xe5f6ff,accent:'#cfefff'},
    {name:'Black Forge',hint:'Blast radius +30%',sky:0x9f6255,fog:0x815550,road:0xa1989b,key:0xffbe92,accent:'#ff865b'},
    {name:'Neon Mile',hint:'Overdrive lasts 2 seconds longer',sky:0x191e42,fog:0x302958,road:0x8087b3,key:0xc7dbff,accent:'#cda1ff'}
  ],
  site(n){return this.sites[(n-1)%this.sites.length]},
  stars(){return Array.from(Save.d.stars,Number).reduce((sum,n)=>sum+n,0)},
  tourScore(index){
    const ratings=Save.d.stars.slice(index*5,index*5+5)
    const stars=Array.from(ratings,Number).reduce((a,b)=>a+b,0)
    return {stars,complete:ratings.length===5 && !ratings.includes('0'),paid:Save.d.tours[index]==='1'}
  },
  awardTour(run){
    const index=Math.floor((run.n-1)/5),score=this.tourScore(index),d=Save.d
    if(score.paid || !score.complete || score.stars<10)return
    d.tours=d.tours.padEnd(index,'0').slice(0,index)+'1'+d.tours.slice(index+1)
    if(d.weaponLv<LAST_WEAPON)run.tourPrize=WEAPONS[++d.weaponLv].name+' unlocked permanently'
    else {d.coins+=1000;run.tourPrize='+1,000 coins banked'}
  },
  perks:[
    [2,'Start with 60% Overdrive',r=>r.charge=60],
    [5,'+10% rifle damage',r=>r.dmgMul*=1.1],
    [9,'+1 second of Overdrive',r=>r.extraBoost=1],
    [14,'+10% fire rate',r=>r.rateMul*=1.1],
    [21,'+20% squad health',r=>r.armor=true],
    [30,'Start with full Overdrive',r=>r.charge=100],
    [45,'+15% rifle damage',r=>r.dmgMul*=1.15],
    [60,'+1 second of Overdrive',r=>r.extraBoost=2]
  ],
  apply(r){
    const stars=this.stars()
    for(const [goal,,grant] of this.perks)if(stars>=goal)grant(r)
  },
  jobs:[
    ['Defeat 450 infected','kills',450],['Open 3 containers','crates',3],
    ['Clear 2 sectors','won',2],['Earn 4 rail rewards','rewards',4],
    ['Use Overdrive 3 times','boosts',3]
  ],
  job(day=Game.raidDay()){
    const [name,key,goal]=this.jobs[day%this.jobs.length]
    const count=Save.d.jobDay===day ? Math.min(goal,Save.d.jobCount) : 0
    return {name,key,goal,count}
  },
  settle(r){
    // Only completed campaign attempts count. The award is banked separately
    // from the run so a rewarded ad cannot duplicate the daily payment.
    const d=Save.d, day=Game.raidDay(), j=this.job(day)
    if(j.count===j.goal || r.day!==day)return
    d.jobDay=day
    d.jobCount=Math.min(j.goal,j.count+Number(r[j.key]||0))
    if(d.jobCount===j.goal){d.coins+=150;r.jobPaid=true}
  }
}

// One static batched set per location, built on first visit. Weather is one
// moving point cloud, shared across all locations, with no per-particle updates.
const Districts = {
  cache:[],
  select(i,force=false){
    if(!force && this.active===i)return
    const scene=World.scene, site=Campaign.sites[i]
    if(this.cache[this.active])this.cache[this.active].visible=false
    this.active=i
    Bridge.city.visible=i===0
    Bridge.road.material.color.setHex(site.road)
    scene.background.setHex(site.sky)
    scene.fog.color.setHex(site.fog)
    World.key.color.setHex(site.key)
    Bridge.rim.color.setHex([0xbadfff,0xff9862,0x9bdfff,0xff6424,0xaf6cff][i])
    if(i){
      if(!this.cache[i])this.cache[i]=this.build(i,scene)
      this.cache[i].visible=true
    }
    if(!this.weather){
      const rng=U.rng(925),coords=[]
      for(let k=0;k<950;k++)coords.push(rng()*30-15,rng()*32-8,-rng()*58+6)
      const geo=new T.BufferGeometry()
      geo.setAttribute('position',new T.Float32BufferAttribute(coords,3))
      const mat=new T.PointsMaterial({transparent:true,opacity:.68,depthWrite:false})
      mat.userData.travel={value:0}
      mat.onBeforeCompile=shader=>{
        shader.uniforms.travel=mat.userData.travel
        shader.vertexShader='uniform float travel;\n'+shader.vertexShader.replace('#include <begin_vertex>',
          'vec3 transformed=position; transformed.y=mod(position.y+travel,32.)-8.;')
      }
      this.weather=new T.Points(geo,mat)
      scene.add(this.weather)
    }
    this.weather.visible=i!==0
    this.weather.material.color.setHex(i===3?0xff9c39:i===4?0x84dfff:i===1?0xbad5e4:0xffffff)
    this.weather.material.size=i===2 ? .105 : .068
  },
  update(time){
    if(!this.weather?.visible)return
    const i=this.active
    // The vertex shader wraps each flake, spark or raindrop independently.
    const gust=Math.sin(time*.57+i)
    this.weather.position.x=Math.sin(time*.8)*1.2+gust*.5
    this.weather.material.opacity=.56+.2*gust
    World.key.intensity+=gust*.14
    this.weather.material.userData.travel.value=time*(i===3?2:i===2?-1.85:-9)
  },
  build(i,scene){
    const group=new T.Group(),rng=U.rng(i*775),parts=[],lights=[]
    const box=(x,y,z,w,h,d,c,tilt=0,a=parts)=>a.push(Geo.P(Geo.box(w,h,d),c,x,y,z,0,0,tilt))
    const lamp=(x,y,z,w,h,d,c)=>box(x,y,z,w,h,d,c,0,lights)
    const cyl=(x,y,z,top,base,h,c,n=10)=>parts.push(Geo.P(Geo.cyl(top,base,h,n),c,x,y,z))
    const steel=0x343b46, gold=0xc57825
    // Irregular tiers of branches with exposed, snow-covered upper faces.
    const pine=(x,y,z,size)=>{
      cyl(x,y+size,z,.07,.18,size*2,0x443832,5)
      const shade=rng()<.5?0x1f423f:0x2c464d
      for(let tier=0;tier<5;tier++){
        const radius=size*(1-.14*tier),base=y+size*(.45+tier*.54)
        const layer=new T.CylinderGeometry(0,radius,size*1.36,16,1,true)
        const pos=layer.attributes.position
        for(let j=0;j<=16;j++){
          const k=17+j,f=j%2 ? .92+rng()*.26 : .68
          pos.setXYZ(k,pos.getX(k)*f,pos.getY(k)+(j%2?-rng()*.29:.15)*size,pos.getZ(k)*f)
        }
        layer.computeVertexNormals()
        parts.push(Geo.P(layer,shade,x,base,z))
        parts.push(Geo.P(layer,0xcadfea,x,base+size*.19,z,0,0,0,0,.8,.79,.8))
      }
    }
    box(0,-15,-40,240,1,230,[0,0x395e70,0x98b4c4,0x342628,0x121630][i])
    for(const s of [-1,1]){
      // Flush edge markings and illuminated delineators stay outside gameplay.
      const signal=[0,0xffb54c,0x97eaff,0xff6327,0x52efff][i]
      for(let k=0;k<28;k++){
        const z=5-k*2.7
        box(s*6.65,.012,z,.22,.02,1.55,i===2?0xf4fcff:steel)
        lamp(s*6.95,.99,z,.16,.08,i===4?2.5:.48,i===4&&s<0?0xff509a:signal)
      }
      for(let k=0;k<12;k++){
        const z=6-k*7,x=s*(10+rng()*3)
        if(i===1){
          // Stacked ribbed cargo boxes below a line of cantilever dock cranes.
          const h=1+Math.floor(rng()*3)
          for(let j=0;j<h;j++){
            const y=-9+2.5*j
            box(x,y,z,3.3,2.36,6.6,[0x994437,0x247783,0x475778,gold][(j+k)%4])
            for(let b=0;b<9;b++)box(x-s*1.66,y,z-2.9+b*.72,.12,2.25,.17,steel)
            box(x,y+1.2,z,3.4,.1,6.7,steel)
          }
          if(k%3===(s>0?1:2)){
            const a=s*15
            for(const leg of [-1,1])box(a+leg*1.6,-3,z,.65,22,.9,gold,leg*.075)
            box(a,6,z,13,.72,1.35,gold)
            box(a,7.1,z,2,1.6,1.5,steel)
            box(a,8,z,2.4,.2,1.9,gold)
            lamp(a,7.3,z+.77,1.7,.6,.1,0xa2d2e5)
            box(a,4.46,z,13,.24,.45,steel)
            for(const side of [-1,1])box(a+side*3,8,z,.11,7,.12,steel,side*1.07)
            box(a-s*5,1.5,z,.08,8,.08,steel)
            box(a-s*5,-2.6,z,.65,.45,.6,gold)
            for(let j=-5;j<6;j++)box(a+j,5.2,z,.14,1.65,.25,gold,j%2?.67:-.67)
          }
        }else if(i===2){
          const h=10+rng()*15
          cyl(x*2.5,h/2-15,z,0,11,h,0x526378,6)
          cyl(x*2.5,h*.85-14.95,z,0,3.45,h*.3,0xeaf7ff,6)
          box(x,-6,z,8,8,7.1,0x7d969e)
          box(x,-1.85,z,8,.4,7.1,0xddebff)
          for(let j=0;j<3;j++){
            pine(x+s*(rng()*4-.9),-1.65,z+rng()*6-3,.63+rng()*1.35)
          }
        }else if(i===3){
          const level=-3+rng()*3
          cyl(x,level-6,z,2.7,2.7,12,0x705049)
          for(let j=0;j<3;j++)cyl(x,level-.1-j*1.6,z,2.78,2.78,.28,steel)
          if((k+(s>0?1:0))%3===0){
            const a=x+s*3,top=rng()*6+5
            cyl(a,top-11.5,z,1,1.65,23,0x623830)
            for(let j=0;j<4;j++)cyl(a,top-.5-j*2,z,1.09+j*.06,1.11+j*.06,.63,0xb6aba0)
            lamp(a,top+.1,z,1.4,.3,1.4,signal)
          }
          if(k%3===1){
            cyl(x,level+.03,z,2.4,2.4,.15,steel)
            cyl(x,level+.77,z,.6,1.9,1.4,0x6a5e58)
            cyl(x,level+1.72,z,.29,.29,.65,steel)
          }else{
            lights.push(Geo.P(Geo.cyl(2.35,2.35,.08,14),signal,x,level+.02,z))
            for(let j=-2;j<=2;j++)box(x+j*.87,level+.13,z,.14,.2,4.6-Math.abs(j)*.6,steel)
          }
          for(let j=0;j<2;j++){
            const px=s*(7.6+.45*j)
            parts.push(Geo.P(Geo.cyl(.2,.2,7.05),j?steel:0x945032,px,-.52,z,Math.PI/2))
            parts.push(Geo.P(Geo.cyl(.28,.28,.3),0x534137,px,-.52,z+1,Math.PI/2))
          }
        }else{
          const h=12+rng()*13,a=x+s*2
          box(a,h/2-15,z,7,h,6.6,0x202639)
          const c=[0xff398c,0x43ddff,0xff924c,0x9887ff][k%4]
          for(let j=0;j<9;j++){
            lamp(a-s*3.52,h-16-j*1.6,z,.08,.28,rng()*4+1,c)
            lamp(a,h-16-j*1.6,z+3.32,5,.18,.06,c)
          }
          lamp(a-s*3.49,h/2-15,z+3.3,.12,h,.16,c)
          box(a,h-14,z,2,2,2,steel)
          for(let m=0;m<8;m++)for(let j=-2;j<=2;j++)if(rng()<.45)
            lamp(a+j*1.2,h-16.75-m*1.6,z+3.32,.48,.48,.06,rng()<.7?0x616891:0xffbd7a)
        }
      }
    }
    group.add(new T.Mesh(Geo.merge(parts),new T.MeshLambertMaterial({vertexColors:true})))
    group.add(new T.Mesh(Geo.merge(lights),new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})))
    scene.add(group)
    return group
  }
}
