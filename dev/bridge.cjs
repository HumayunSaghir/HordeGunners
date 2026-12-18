const {launch,url,watch,ready}=require('./lib.cjs')
const assert=require('node:assert/strict')
async function test(){
  const b=await launch()
  try{
    const p=await b.newPage({viewport:{width:410,height:581},hasTouch:true,isMobile:true})
    const errors=[]
    watch(p,errors)
    await p.goto(url());await ready(p)
    await p.tap('#bPlay')
    const info=await p.evaluate(()=>{
      Game.start(1)
      Game.step(1/60)
      const results={squad:Game.aliveCount(),crowd:Ents.live.length,giant:Ents.live.some(z=>z.x<0&&z.scale>=5),hits:Ents.crates[0].hits}
      Game.squadX=-4
      for(const s of Game.squad)s.fireT=5
      for(let i=0;i<120;i++)Game.step(1/60)
      const checkRail=z=>{
        if(z.z<=Bridge.railFront && z.x-Ents.railRadius(z)<Bridge.railEdge-1e-6)throw Error('Zombie crossed reward rail')
      }
      Ents.live.forEach(checkRail)
      const pinned=Ents.live[0], falling=Ents.live[1]
      for(const z of [pinned,falling]){
        z.x=-4.25;z.z=-14;z.pushX=-35
      }
      Game.killZombie(falling)
      for(let i=0;i<25;i++){
        Game.step(1/60)
        Ents.live.forEach(checkRail)
        checkRail(falling)
      }
      results.noShots=Game.run.rail===0 && Game.run.rewards===0
      const shoot=()=>{
        Bullets.spawn(-5.9,1,-4,0,-110,1,999,4,5,0)
        Bullets.update(1/60,Game)
      }
      for(let i=0;i<19;i++)shoot()
      results.before=Game.run.rail===19 && Game.run.wpn===0
      shoot()
      results.ak=Game.run.wpn===2
      for(const s of Game.squad)s.fireT=0
      results.rail=Game.run.rewards
      Game.squadX=4
      for(let i=0;i<150;i++)Game.step(1/60)
      results.cargo=Game.run.crates
      Game.start(1)
      Game.squadX=-4.8
      for(let i=0;i<100 && !Game.run.rewards;i++)Game.step(1/60)
      if(Game.run.wpn!==2)throw Error('Live squad could not unlock the AK')
      for(const [hits,icon] of [[30,'shooter'],[40,'rate'],[24,'heal'],[35,undefined]]){
        const r=Game.run
        if(r.supply.hits!==hits || r.supply.icon!==icon)throw Error('Unexpected supply')
        r.railLock=0
        for(let i=0;i<hits;i++)shoot()
      }
      if(Game.run.wpn!==3 || Game.aliveCount()!==10)throw Error('Reward cycle incomplete')
      Game.start(1)
      for(const n of [1,3,12,30]){
        Game.start(n)
        Game.step(1/60)
        Game.draw(.016)
        if(Ents.boss || Infected.field.visible || Ents.live.length!==Game.L.total || Game.pending.length)throw Error('Incorrect starting horde')
        const rendered=Infected.rear.count+Infected.list.reduce((sum,c)=>sum+c.n,0)
        if(rendered!==Game.L.total)throw Error('Missing visible units')
        for(const s of Game.squad)s.fireT=100
        const last=Ents.live[0]
        for(const z of Ents.live.slice(1))Game.killZombie(z)
        Game.t=Game.L.dur+10
        for(let i=0;i<30;i++)Game.step(1/60)
        if(Ents.boss || !last.alive || Game.run.remaining!==1 || Game.phase!=='waves')throw Error('Timer bypassed survivor')
        Game.killZombie(last)
        Game.step(1/60)
        if(Game.phase!=='inbound' || Game.run.remaining || Game.run.kills!==Game.L.total)throw Error('Missing clear cue')
        for(let i=0;i<110;i++)Game.step(1/60)
        if(!Ents.boss || Game.phase!=='boss')throw Error('Missing final boss')
        const boss=Ents.boss
        for(let i=0;i<250;i++)Game.step(1/60)
        if(Ents.boss!==boss || Ents.live.length || Game.pending.length)throw Error('Extra enemies after clear')
      }
      Game.start(1)
      Game.step(1/60)
      Ents.clearZombies()
      const c=Ents.crates[0],z=c.z-2.9
      const victims=[1,6,11].map(d=>Ents.spawnZombie(0,c.x,z-d,1))
      Game.openCrate(c)
      Game.updateBlasts(.05)
      if(victims[0].alive || !victims[1].alive || victims[0].pushZ>=0)throw Error('Blast origin or impulse')
      Game.updateBlasts(.28)
      if(victims[1].alive || !victims[2].alive || Game.run.blasts.length)throw Error('Blast falloff')
      Game.start(1)
      Save.d.tut=15
      UI.hint(null)
      Game.draw(.016)
      return results
    })
    console.log(info)
    assert.deepEqual(info,{squad:8,crowd:300,giant:false,hits:268,noShots:true,before:true,ak:true,rail:1,cargo:1})
    for(const [width,height] of [[410,581],[390,844],[1024,768]]){
      await p.setViewportSize({width,height})
      await p.evaluate(()=>{Game.start(1);for(let i=0;i<12;i++)Game.step(1/60);Game.draw(.016)})
      await p.screenshot({path:__dirname+'/out/bridge-'+width+'.jpg',quality:92})
    }
    assert.deepEqual(errors,[])
  }finally{await b.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
