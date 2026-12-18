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
      for(let i=0;i<110;i++)Game.step(1/60)
      results.rail=Game.run.rewards
      Game.squadX=4
      for(let i=0;i<150;i++)Game.step(1/60)
      results.cargo=Game.run.crates
      Game.start(1)
      Save.d.tut=15
      UI.hint(null)
      Game.draw(.016)
      return results
    })
    console.log(info)
    assert.deepEqual(info,{squad:8,crowd:151,giant:true,hits:268,rail:1,cargo:1})
    for(const [width,height] of [[410,581],[390,844],[1024,768]]){
      await p.setViewportSize({width,height})
      await p.evaluate(()=>{Game.start(1);for(let i=0;i<12;i++)Game.step(1/60);Game.draw(.016)})
      await p.screenshot({path:__dirname+'/out/bridge-'+width+'.jpg',quality:92})
    }
    assert.deepEqual(errors,[])
  }finally{await b.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
