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
      if(Game.run.wpn!==3 || Game.aliveCount()!==9)throw Error('Reward cycle incomplete')
      Game.start(1)
      Save.d.tut=15
      UI.hint(null)
      Game.draw(.016)
      return results
    })
    console.log(info)
    assert.deepEqual(info,{squad:8,crowd:151,giant:true,hits:268,noShots:true,before:true,ak:true,rail:1,cargo:1})
    for(const [width,height] of [[410,581],[390,844],[1024,768]]){
      await p.setViewportSize({width,height})
      await p.evaluate(()=>{Game.start(1);for(let i=0;i<12;i++)Game.step(1/60);Game.draw(.016)})
      await p.screenshot({path:__dirname+'/out/bridge-'+width+'.jpg',quality:92})
    }
    assert.deepEqual(errors,[])
  }finally{await b.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
