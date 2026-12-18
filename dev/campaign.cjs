const {launch,url,watch,ready}=require('./lib.cjs')
const assert=require('node:assert/strict')
async function test(){
  const b=await launch()
  try{
    const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
    const errors=[]
    watch(p,errors)
    await p.goto(url());await ready(p)
    const snap=name=>p.screenshot({path:__dirname+'/out/tour-'+name+'.jpg',quality:88})
    await snap('menu')
    await p.tap('#bRoute')
    assert.equal(await p.locator('#stops button:disabled').count(),4)
    await snap('route')
    await p.tap('#stops .here')
    await p.evaluate(()=>Game.win())
    await p.waitForSelector('#results',{state:'visible'})
    await snap('result')
    await p.tap('#rNext')
    assert.equal(await p.evaluate(()=>Game.L.site===1 && Game.run.charge>=60),true)
    await p.evaluate(()=>{Game.toMenu();Object.assign(Save.d,{level:6,best:6,stars:'23333',tut:15});Save.write();UI.showMenu()})
    await p.tap('#bRoute')
    await p.tap('#tourPrev')
    await p.tap('[data-sector="1"]')
    await p.evaluate(()=>Game.win())
    await p.waitForSelector('#results',{state:'visible'})
    assert.deepEqual(await p.evaluate(()=>[Save.d.level,Save.d.stars,Save.d.weaponLv,Save.d.tours]),[6,'33333',1,'1'])
    assert.equal(await p.evaluate(()=>{Campaign.awardTour(Game.run);return Save.d.weaponLv}),1)
    await p.tap('#rMenu')
    await p.setViewportSize({width:740,height:360})
    await snap('wide')
    await p.tap('#bRoute')
    await p.waitForTimeout(400)
    await snap('wide-route')
    await p.setViewportSize({width:720,height:520})
    for(let n=2;n<=5;n++){
      await p.evaluate(n=>{Game.start(n);for(let k=0;k<30;k++) Game.step(1/60);Game.draw(.016)},n)
      await p.waitForTimeout(350)
      await snap(n)
    }
    const results=await p.evaluate(()=>{
      const d=Save.d,day=Game.raidDay()
      const r={day,kills:500,crates:5,won:true,rewards:8,boosts:4}
      d.jobDay=day-1;d.jobCount=450
      const before=d.coins
      Campaign.settle(r);Campaign.settle(r)
      const daily=d.coins-before
      d.stars='33333'.repeat(4)
      Game.start(5)
      const charged=Game.run.charge
      Game.overdrive()
      const duration=Game.run.boost
      Game.start(3,true)
      const raid=Game.run.charge
      Save.write()
      return {daily,charged,duration,raid}
    })
    assert.deepEqual(results,{daily:150,charged:100,duration:8,raid:35})
    await p.reload();await ready(p)
    assert.equal(await p.evaluate(()=>Save.d.tours==='1' && Campaign.stars()===60 && Campaign.job().count===Campaign.job().goal),true)
    assert.deepEqual(errors,[])
    console.log('PASS route, replays, perks, daily payment, save reload, raid isolation and five environments')
  } finally {await b.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
