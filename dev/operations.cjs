// Deterministic campaign, progression, and mode-isolation regression.
const {launch,ready,watch,url}=require('./lib.cjs')
const {webkit}=require('playwright')
const assert=require('node:assert/strict')
async function test(){
  const browser=process.argv.includes('--webkit')?await webkit.launch():await launch()
  try{
    const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
    const errors=[]
    watch(p,errors)
    await p.goto(url());await ready(p)
    await p.waitForFunction(()=>!document.querySelector('#loading'))
    await p.evaluate(()=>{
      const check=(test,label)=>{if(!test)throw Error(label)}
      Save.reset();Save.d.tut=15
      Save.adopt({mastery:[3,-4,'bad'],medals:10000})
      check(Save.d.mastery.length===20 && Save.d.mastery[0]===3 && !Save.d.mastery[1] && !Save.d.mastery[2] && Save.d.medals===31,'save validation')
      Save.reset()
      for(const w of WEAPONS)check(Math.abs(w.cycle.reduce((a,v)=>a+v,0)-4)<.0001,'DPS '+w.name)
      Game.start(2)
      Game.step(.016)
      const r=Game.run
      for(const name of ['armor','air','collapse']){
        r.event=name
        Ops.trigger(r)
        Game.t+=.85
        Ops.update(r)
        Game.draw(.016)
        if(name==='armor')check(Ents.live.some(z=>z.armored),'armor')
        if(name==='air'){
          // The helicopter enters from the right and fires once it is over the road.
          const p0=Ops.airPos(r,0),hits=Game.run.kills
          for(let i=0;i<150;i++){Game.step(1/60);Game.draw(1/60)}
          check(Ops.air.visible && r.shots>0 && p0.x>Ops.airPos(r,Ops.FLY).x && r.rockets.length+r.blasts.length+Game.run.kills-hits>0,'support')
        }
        if(name==='collapse')check(Bridge.spans[0].position.y<-.6,'catwalk')
      }
      r.event='rescue';r.gold=true;r.cargoCount=1
      const c=Ents.makeCrate(4,-9,'rate',200)
      Ops.cargo(r,c)
      check(c.gold&&c.rescue&&c.hits<200,'rescue')
      const n=Game.aliveCount(),coins=r.coins
      Game.openCrate(c)
      check(r.coins===coins+100&&Game.aliveCount()===n+1,'gold and recruit')
      Game.grenade(0,-17,10)
      for(let i=0;i<45;i++)Game.updateBlasts(1/60)
      check(!r.blasts.length && r.chainBest>=15 && r.kills+Ents.live.length===Game.L.total,'finite chain')
      for(let id=6;id<=10;id++){
        Tactics.offer(r);r.options[2]=id;Tactics.choose(2)
      }
      check(r.explosive&&r.critical&&r.shieldUntil>Game.t&&r.doubleUntil>Game.t,'perks')
      const s=Game.squad[0],hp=s.hp
      Game.damageSoldier(s,25);check(s.hp===hp,'shield')
      const z=Ents.live[0]
      check(Ops.bullet(r,z,z.x,1)===2&&r.blasts.length,'critical splash')
      Ops.update(r);Game.draw(.016)
      check(Ops.uav.visible&&Bullets.n,'drone')
      r.xp[0]=1501
      Ops.settle(r)
      const payout=Save.d.coins
      Ops.settle(r)
      check(payout===150&&Save.d.coins===payout&&Save.d.mastery[0]===1501&&Save.d.colors&32,'awards exactly once')
      Game.start(2);Game.draw(.016)
      check(Game.squad[0].elite&&Game.squad[0].hp>=120&&!Ops.air.visible&&!Ops.uav.visible&&Bridge.spans[0].position.y===-.6,'elite and reset')
      const q=Game.run
      Game.startBoss()
      Game.draw(.016)
      check(Ops.plate.visible,'boss armor')
      Ents.boss.hp=Ents.boss.max*.29
      Game.updateBoss(.016)
      check(Ents.boss.finalPhase&&!Ents.boss.plate,'exposed')
      Game.hitBoss(1e9,0,0,1,-10)
      check(q.bossKilled&&Game.slow<1,'finish')
      Game.start(3,true,true)
      check(!Game.run.ranks&&!Game.squad[0].elite&&Game.slow===1,'survival isolation')
      Game.t=33;Tactics.update(Game.run,Game.L)
      check(Game.run.options.length===3&&Game.run.options.every(i=>i>=9),'season choices')
      Game.toMenu()
    })
    await p.reload();await ready(p)
    assert.equal(await p.evaluate(()=>Save.d.mastery[0]),1501)
    await p.tap('#bMissions');await p.tap('#toRecords')
    assert.equal(await p.locator('#rifles div').count(),20)
    await p.tap('#recordsBack')
    assert.deepEqual(errors,[])
    console.log('PASS events, choices, bosses, mastery, save reload, medals and mode isolation')
  }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
