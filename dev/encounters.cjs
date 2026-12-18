const {launch,url,ready,watch}=require('./lib.cjs')
const assert=require('node:assert/strict')
async function check(){
  const browser=await launch()
  try{
    const p=await browser.newPage({viewport:{width:540,height:700},hasTouch:true,isMobile:true})
    const errors=[]
    watch(p,errors)
    await p.goto(url())
    await ready(p)
    await p.tap('#bPlay')
    for(let index=0;index<5;index++){
      const result=await p.evaluate(i=>{
        const check=(ok,label)=>{if(!ok)throw Error(label)}
        Save.d.tut=15
        Game.start(i+1)
        Game.step(1/60)
        const enemies=Ents.live.filter(z=>z.variant>=0)
        check(enemies.length>=7 && enemies.every(z=>z.variant===i),'specialist assignment')
        check(Ents.live.length===Game.L.total,'formation count')
        const z=enemies[0]
        Ents.live.slice().forEach(other=>{if(other!==z)Ents.removeZombie(other)})
        Bullets.clear()
        for(const s of Game.squad)s.fireT=100
        z.z=i===1?-2.5:i===3?-3:-8
        z.x=0
        if(i===1){
          Game.hitZombie(z,z.hp*.8,4,0)
          check(z.pushZ===0,'armor')
        }
        for(let j=0;j<56;j++)Game.updateZombies(1/60)
        if(i===0 || i===4)check(z.dash>0 && z.type===3,'sprint')
        if(i===1)check(!z.armor,'armor break')
        if(i===2 || i===3)check(Ents.rocks[0]?.kind===(i===2?'ice':'cinder'),'ranged attack')
        Game.killZombie(z)
        if(i===3)check(Game.run.blasts.length,'volatile burst')
        Game.step(1/60)
        check(!Ents.boss && !Ents.rocks.length && Game.phase==='inbound','clear')
        for(let j=0;j<220;j++)Game.step(1/60)
        const b=Ents.boss,rocks=Ents.rocks
        check(!!b && b.name===Encounters.roster[i].boss,'boss identity')
        check(rocks.length===[1,2,3,1,1][i] && rocks[0].kind===['skip','anchor','ice','cinder','pulse'][i],'opening volley '+i)
        check(rocks.every(r=>r.ring && r.ring.r===r.radius && r.ring.m.position.x===r.x1),'telegraph')
        Game.draw(.016)
        Game.pause()
        const t=rocks[0].t
        Game.step(1)
        check(t===rocks[0].t,'pause')
        Game.resume()
        if(i===0 || i===3){
          Game.updateRocks(1.8)
          check(rocks[0]?.kind===(i===0?'rebound':'vent'),'second impact')
        }
        if(i===4){
          Game.squadX=3
          Encounters.follow(b,.65)
          check(rocks.length===2 && rocks[1].x1===3,'reacquire')
        }
        const name=b.name
        Game.hitBoss(b.plateMax+1,0,b.x+b.plateSide*1.07,4,b.z)
        check(b.plate===0 && Game.run.plates===1,'armor break bonus')
        Game.hitBoss(b.max*.2,0,b.x,0,b.z)
        Game.updateBoss(1/60)
        check(b.stage===2 && b.plate>0,'second armor phase')
        Game.hitBoss(2*b.max,0,0,0,0)
        Game.step(1/60)
        check(!rocks.length && !FX.rings.some(r=>r.used),'hazard cleanup')
        // Render a full-sized volley for visual inspection.
        Game.start(i+1)
        Game.ev=Game.L.ev.length
        Game.startBoss()
        for(const s of Game.squad)s.fireT=100
        Game.draw(.016)
        return {name,specialists:enemies.length}
      },index)
      console.log(result)
      await p.waitForFunction(()=>Ents.rocks.length>0)
      await p.waitForTimeout(320)
      await p.screenshot({path:__dirname+'/out/boss-'+index+'.jpg',quality:90})
    }
    assert.deepEqual(errors,[])
    console.log('PASS district attacks, telegraphs, pause and hazard cleanup')
  }finally{await browser.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1})
