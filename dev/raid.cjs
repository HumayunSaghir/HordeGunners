// Daily raid, touch controls, HUD layout and save isolation.
const { launch, ready, url, watch, BOT } = require('./lib.cjs')
const { webkit } = require('playwright')
const assert = require('node:assert/strict')
async function test(){
  const safari = process.argv.includes('--webkit')
  const browser = safari ? await webkit.launch() : await launch()
  try {
    const p = await browser.newPage({ viewport:{width:390,height:844}, hasTouch:true, isMobile:true })
    const errors=[]
    watch(p,errors)
    p.on('pageerror',e=>console.log(e.message))
    await p.goto(url())
    await p.waitForFunction(()=>typeof Game!=='undefined' && (Game.state==='menu'||document.querySelector('#lm')?.innerText.includes('WebGL')))
    if(await p.evaluate(()=>Game.state!=='menu')) throw Error(await p.locator('#lm').textContent())
    await ready(p)
    await p.evaluate(BOT)
    for(const [width,height] of [[320,568],[667,375],[768,1024],[1024,768],[412,915]]){
      await p.setViewportSize({width,height})
      await p.tap('#bRaid')
      assert.ok(await p.isVisible('#raidStart'))
      await p.locator('#raid .panel').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)))
      const overflow = await p.evaluate(()=>[...document.querySelectorAll('#raid button')].filter(e=>{
        const b=e.getBoundingClientRect()
        return b.top<0 || b.bottom>innerHeight || b.height<44
      }).map(e=>e.id))
      assert.deepEqual(overflow,[],width+'x'+height+' '+overflow)
      await p.tap('#raidBack')
    }
    await p.tap('#bRaid')
    await p.tap('#raidStart')
    const results=await p.evaluate(()=>{
      const before = Save.d.level
      const games=[]
      for(let run=0;run<3;run++){
        if(run) Game.start(3,true)
        for(let i=0; i<2800 && Game.state==='play'; i++){
          Game.overdrive()
          Game.step(1/60)
        }
        games.push([Game.run.won,Game.run.kills,Game.run.score,Game.run.total])
      }
      const isolated = before===Save.d.level && Save.d.coins<=75 && Game.state==='results'
      Game.toMenu()
      Game.start(1)
      Ents.throwRock(0,3,-10,0,0,1)
      const rock=Ents.rocks[0]
      rock.t=.75
      Game.updateRocks(.02)
      for(const s of Game.squad)s.x+=4
      Game.updateRocks(.24)
      const dodge=Game.run.coins===4 && Game.run.charge===60
      return {games,isolated,dodge}
    })
    console.log(results)
    assert.ok(results.isolated && results.dodge)
    assert.ok(results.games.every(g=>Number.isFinite(g[2])))
    assert.deepEqual(errors,[])
    console.log('PASS raid, phone, tablet and dodge checks')
  }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
