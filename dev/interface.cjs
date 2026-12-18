// Check menu hit targets, responsive layout and nested keyboard navigation.
const {launch,url,ready,watch}=require('./lib.cjs')
const assert=require('node:assert/strict')
async function run(){
  const browser=await launch()
  try {
    const p=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:390,height:844}})
    const errors=[]
    watch(p,errors)
    await p.goto(url());await ready(p)
    await p.waitForFunction(()=>!document.querySelector('#loading'))
    for(const [width,height] of [[320,568],[390,844],[568,320],[667,375],[768,1024],[1280,720]]){
      await p.setViewportSize({width,height})
      await p.evaluate(()=>{Save.d.level=4;UI.showMenu()})
      await p.waitForTimeout(200)
      const issues=await p.evaluate(()=>{
        const logo=document.querySelector('#menu .logo')
        const buttons=[...document.querySelectorAll('#menu button')].filter(b=>!b.closest('[hidden]'))
        const bad=buttons.filter(b=>{
          const r=b.getBoundingClientRect()
          return r.width<44 || r.height<44 || r.left<0 || r.right>innerWidth+1 ||
            r.top<0 || r.bottom>innerHeight+1 || b.scrollWidth>b.clientWidth+1 ||
            !b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        }).map(b=>b.id)
        if(!logo.naturalWidth)bad.push('wordmark')
        return bad
      })
      assert.deepEqual(issues,[],width+'x'+height+' '+issues)
      await p.tap('#bField')
      assert.equal(await p.locator('#sorties button').count(),5)
      const last=p.locator('#sorties button').last()
      await last.scrollIntoViewIfNeeded()
      await last.tap({trial:true,timeout:3000})
      await p.tap('#fieldBack')
      if(process.env.SHOTS)await p.screenshot({path:__dirname+'/out/menu-'+width+'.jpg',quality:92})
    }
    for(const id of ['bHangar','bRoute','bSettings','bRaid','bField','bSurvival','bMissions','bCredits','bDaily']){
      await p.tap('#'+id)
      assert.notEqual(await p.evaluate(()=>UI.current),'menu')
      if(id==='bHangar'){
        await p.tap('#openGear')
        await p.keyboard.press('Escape')
        assert.equal(await p.evaluate(()=>UI.current),'hangar')
      }
      if(id==='bSettings'){
        const v=await p.locator('#sMusic').inputValue()
        await p.locator('#sMusic').press(v==='100'?'ArrowLeft':'ArrowRight')
        assert.notEqual(await p.locator('#sMusic').inputValue(),v)
      }
      await p.keyboard.press('Escape')
      assert.equal(await p.evaluate(()=>UI.current),'menu')
    }
    assert.deepEqual(errors,[])
    console.log('PASS six menu sizes, Escape navigation, keyboard volume and button targets')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
