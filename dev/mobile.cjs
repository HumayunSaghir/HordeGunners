// Run serially on the real GPU. Device metrics emulate screen and input, not a phone GPU.
const {launch,url,watch,ready,BOT}=require('./lib.cjs')
const {webkit}=require('playwright')
require('fs').mkdirSync(__dirname+'/out',{recursive:true})
const assert=require('node:assert/strict')
const devices={
  android:[390,844,2.75],ios:[393,852,3],tablet:[1024,768,2],ipad:[768,1024,2],
  desktop:[1280,720,1],reference:[710,832,1]
}
async function run(name){
  const [width,height,deviceScaleFactor]=devices[name]
  const mobile=name!=='desktop',apple=name==='ios'||name==='ipad'
  const browser=apple?await webkit.launch({headless:!process.env.WK_WINDOW}):await launch({headed:true})
  try{
    const p=await browser.newPage({viewport:{width,height},deviceScaleFactor,isMobile:mobile,hasTouch:mobile})
    const errors=[]
    watch(p,errors)
    await p.addInitScript(()=>{Math.random=(()=>{let s=12345;return ()=>((s=Math.imul(1664525,s)+1013904223)>>>0)/4294967296})()})
    if(process.env.THROTTLE && !apple){
      const c=await p.context().newCDPSession(p)
      await c.send('Emulation.setCPUThrottlingRate',{rate:+process.env.THROTTLE})
    }
    await p.goto(url());await ready(p)
    await p.waitForFunction(()=>!document.getElementById('loading'))
    await p.evaluate(BOT)
    await p.evaluate(()=>{
      Object.assign(Save.d,{tut:15,squad:1,weaponLv:0})
      Game.start(7)
      UI.hint(null)
      Game.draw(.016)
    })
    if(process.env.SHOTS){
      await p.screenshot({path:__dirname+'/out/'+name+'-'+process.env.SHOTS+'.jpg',quality:96,scale:'css'})
    }
    const data=await p.evaluate(async ms=>{
      const gl=Game.renderer.getContext(),dbg=gl.getExtension('WEBGL_debug_renderer_info')
      const renderer=gl.getParameter(dbg?dbg.UNMASKED_RENDERER_WEBGL:gl.RENDERER)
      const sums={},ft=[]
      function time(o,key){
        const fn=o[key];sums[key]=0
        o[key]=function(...args){const t=performance.now();const res=fn.apply(this,args);sums[key]+=performance.now()-t;return res}
      }
      time(Game,'step');time(Game,'updateZombies');time(Game,'separate');time(Game.renderer,'render')
      time(UI,'draw');time(Ents,'renderZombies')
      Game.start(7)
      const frame=()=>new Promise(requestAnimationFrame)
      let last=await frame(),t0=last
      while(last-t0<1300)last=await frame()
      for(const k in sums)sums[k]=0
      t0=last
      let max=0,tri=0
      while(last-t0<ms){
        const now=await frame()
        ft.push(now-last);last=now
        max=Math.max(max,Ents.live.length)
        tri+=Game.renderer.info.render.triangles
      }
      for(const k in sums)sums[k]=+(sums[k]/ft.length).toFixed(2)
      ft.sort((a,b)=>a-b)
      const point=q=>+ft[Math.floor(ft.length*q)].toFixed(1)
      return {renderer,fps:+(1000*ft.length/(last-t0)).toFixed(1),p50:point(.5),p95:point(.95),worst:ft.at(-1),pixelRatio:Game.renderer.getPixelRatio(),width:gl.drawingBufferWidth,max,tri:Math.round(tri/ft.length),sums}
    },+(process.env.MS||6000))
    console.log(name,JSON.stringify(data))
    if(process.env.SHOTS)await p.screenshot({path:__dirname+'/out/'+name+'-late-'+process.env.SHOTS+'.jpg',quality:96,scale:'css'})
    assert.deepEqual(errors,[])
    assert.ok(data.max>=350 && data.width>=width,'Expected a dense horde at full CSS width')
    await p.setViewportSize({width:height,height:width})
    await p.waitForFunction(()=>Game.renderer.domElement.width>=innerWidth-1 && Math.abs(Game.cam.aspect-innerWidth/innerHeight)<.01)
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
;(async()=>{for(const name of process.argv.slice(2))await run(name)})().catch(e=>{console.error(e);process.exitCode=1})
