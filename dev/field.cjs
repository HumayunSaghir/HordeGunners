const {launch,url,watch,ready}=require('./lib.cjs')
const {webkit}=require('playwright')
const assert=require('node:assert/strict')
async function test(){
  const b=process.argv.includes('--webkit')?await webkit.launch():await launch()
  try{
    const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
    const errors=[]
    watch(p,errors)
    await p.goto(url());await ready(p)
    await p.waitForFunction(()=>!document.querySelector('#loading'))
    await p.tap('#bField')
    const shot=async id=>{if(process.env.SHOTS)await p.screenshot({path:__dirname+'/out/op-'+id+'.jpg',quality:91})}
    await shot('menu')
    await p.tap('#sorties button:first-child')
    await p.tap('#bPause')
    assert.equal(await p.evaluate(()=>Game.run.op.id),0)
    await p.tap('#pResume')
    for(let id=0;id<5;id++){
      const stats=await p.evaluate(id=>{
        const play=(move,snap)=>{
          Save.d.plays=id;Math.random=U.rng(740+id)
          Game.start(3,true,false,id)
          const r=Game.run,m=r.op
          window.__bot=move?h=>{
            let x=m.x
            if(id===1&&!m.landing)x=3.5*Math.sin(Game.t*1.12)
            if(id===4){
              const z=Ents.live.find(z=>z.shell)||Ents.live.find(z=>z.variant>=0)
              x=z?z.x:3.55*Math.sin(Game.t)
            }
            Game.squadX+=U.clamp(x-Game.squadX,-5.4*h,5.4*h)
          }:null
          const end=snap?[9,27,3,8,9][id]:m.dur+1
          while(Game.state==='play' && Game.t<end){
            if(move && r.charge===100)Game.overdrive()
            Game.step(1/60)
          }
          Game.draw(.016)
          return [r.won,r.kills,m.hull,m.count,Game.aliveCount(),Math.round(Game.t),r.total]
        }
        const idle=play(false,false),active=play(true,false)
        play(true,true)
        return {idle,active}
      },id)
      console.log(id,JSON.stringify(stats))
      assert.ok(!stats.idle[0],'idle clear '+id)
      assert.ok(stats.active[0],'active loss '+id)
      await shot(id)
    }
    const summary=await p.evaluate(()=>{
      const d=Save.d
      Game.toMenu();Game.draw(.016)
      return {clears:d.clearedOps,level:d.level,raid:d.raidClaimed,props:Field.root.visible}
    })
    console.log(summary)
    assert.equal(summary.level,1);assert.ok(!summary.raid&&!summary.props)
    assert.deepEqual(errors,[])
    assert.equal(summary.clears,31)
    const abilities=await p.evaluate(()=>{
      window.__bot=null
      Game.start(3)
      const r=Game.run,s=Game.squad[0]
      Game.t=7;s.hp=1;r.charge=100
      Game.overdrive()
      Game.step(1/60)
      const support=r.strike && r.medkit && s.hp===23
      Game.start(2)
      Game.startBoss()
      const shot=Encounters.shot(0,4,-15,0,0,2,'anchor',2,24)
      shot.t=1.6
      const coins=Game.run.coins
      Game.run.charge=100
      Game.overdrive()
      return {support,counter:!Ents.rocks.length && Game.run.coins===coins+5}
    })
    assert.deepEqual(abilities,{support:true,counter:true})
    assert.deepEqual(errors,[])
    await p.reload();await ready(p)
    assert.ok(await p.evaluate(()=>Save.d.clearedOps===31&&(Save.d.colors&64)))
  }finally{await b.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
