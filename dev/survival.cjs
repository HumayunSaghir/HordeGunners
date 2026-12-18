const {launch,url,ready,watch,BOT}=require('./lib.cjs')
const assert=require('node:assert/strict')
async function test(){
  const b=await launch()
  try{
    const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
    const errs=[]
    watch(p,errs)
    await p.goto(url());await ready(p)
    const snap=async name=>{
      await p.waitForTimeout(320)
      await p.screenshot({path:__dirname+'/out/check-'+name+'.jpg',quality:90})
    }
    await snap('menu')
    await p.tap('#bHangar');await p.tap('#openGear')
    await p.tap('#kit');await p.tap('#formation')
    await snap('kit')
    await p.tap('#closeGear');await p.tap('#gPlay')
    assert.ok(await p.evaluate(()=>Game.run.spread>1 && Game.squad[4].oz===0))
    await p.evaluate(()=>{Tactics.offer(Game.run)})
    await snap('pick')
    await p.tap('#fieldPick button:first-child')
    assert.ok(await p.evaluate(()=>Game.run.pierce===1 && !Game.run.options))
    await p.evaluate(()=>{Tactics.warn(Game.run,0);Game.draw(.016)})
    await snap('hazard')
    await p.evaluate(()=>{
      const check=(v,msg)=>{if(!v)throw Error(msg)}
      Game.pause()
      const t=Game.t
      Game.step(3)
      check(Game.t===t,'clock while paused')
      Game.resume()
      for(let i=0;i<5;i++){
        Game.start(i+1)
        const r=Game.run
        Tactics.warn(r,i)
        Game.draw(.016)
        check(!Bridge.city.receiveShadow && Bridge.road.receiveShadow,'only deck receives squad shadows')
        const scales=Ents.rings.instanceMatrix.array
        check(Game.squad.filter(s=>s.alive).every((s,j)=>
          (scales[j*16]!==1)===r.ground.some(a=>Math.abs(s.x-a.center)<a.width)),'threatened gunner rings')
        Game.t+=4
        Tactics.ground(r)
        check(r.hitsTaken>0 && !r.ground.length,'lane danger')
        Tactics.warn(r,i)
        Game.squadX=-(World.LANE-Game.squadHalf)
        Game.layoutSquad(0,true)
        Game.t+=4
        Tactics.ground(r)
        check(r.evades>0,'dodge')
      }
      for(let i=0;i<6;i++){
        Game.start(1+Math.floor(i/2))
        const r=Game.run
        Tactics.offer(r)
        check(r.options.length===3 && new Set(r.options).size===3,'distinct field choices')
        r.options[0]=i
        Tactics.choose(0)
        check(!r.options && [r.pierce,r.guard,r.hunter,Game.aliveCount()===11,r.rateMul>1.4,r.charge===100][i],'choice '+i)
      }
      Game.toMenu()
    })
    await p.tap('#bSurvival');await p.tap('#callSign')
    await snap('survival')
    await p.tap('#startSurvival')
    await snap('wave')
    await p.evaluate(BOT)
    const run=await p.evaluate(()=>{
      const r=Game.run
      if(!r.endless||Game.aliveCount()!==4||r.wpn!==2||r.spread)throw Error('loadout isolation')
      for(let j=0;j<60*600 && Game.state==='play';j++){
        if(r.charge===100)Game.overdrive()
        Game.step(1/60)
      }
      if(Game.state==='play')for(const s of Game.squad)Game.damageSoldier(s,10000)
      return [r.waves,r.score,r.callSign,Save.d.scores[0]?.points,Game.t]
    })
    console.log('Survival waves, score, player, saved, seconds',run)
    assert.ok(run[0]>=1 && run[1]>0 && run[2]===1 && run[3]===run[1])
    await snap('board')
    await p.tap('#againSurvival')
    assert.ok(await p.evaluate(()=>Game.run.endless && !Game.run.waves))
    await p.evaluate(()=>{
      const d=Save.d,task=Survival.season()
      const before=d.coins,owed=d.weekProgress<task.goal?300:0
      for(let i=0;i<6;i++){
        Game.start(3,true,true)
        Object.assign(Game.run,{kills:500+i,elites:21,waves:12})
        Survival.finish()
        Survival.finish()
      }
      if(d.scores.length!==5 || d.scores[0].points<=d.scores[4].points)throw Error('score order')
      if(d.coins!==before+owed || !(d.colors&(1<<task.color)))throw Error('weekly duplicate')
      if(d.level!==1 || d.raidClaimed)throw Error('mode isolation')
    })
    await p.reload();await ready(p)
    assert.ok(await p.evaluate(()=>Save.d.scores.length===5 && Save.d.colors>0 && Save.d.kit===1))
    await p.tap('#bHangar');await p.tap('#openGear');await p.tap('#uniform')
    assert.ok(await p.evaluate(()=>Save.d.uniform>0))
    await p.evaluate(async()=>{
      const d=Save.d
      d.week--
      Survival.season()
      if(d.scores.length || d.weekProgress || !d.colors)throw Error('week rollover')
      const bytes=crypto.getRandomValues(new Uint8Array(32))
      window.HG_SCORE_KEY=btoa(String.fromCharCode(...bytes))
      let result
      Portal.sdk={user:{submitScore:p=>{result=p}}}
      Portal.on=true
      await Survival.submit(9999)
      Portal.on=false
      const buf=Uint8Array.from(atob(result.encryptedScore),s=>s.charCodeAt(0))
      const key=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt'])
      const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:buf.slice(0,12)},key,buf.slice(12))
      if(new TextDecoder().decode(clear)!=='9999'||result.score!==9999)throw Error('score transport')
    })
    assert.deepEqual(errs,[])
    console.log('PASS loadout, choices, danger zones, survival, rankings, unlocks, weekly reset, mocked leaderboard')
  }finally{await b.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
