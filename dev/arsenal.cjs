const {launch,url,ready,watch}=require('./lib.cjs')
const assert=require('node:assert/strict')
;(async()=>{
 const b=await launch()
 try{
   const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
   const errors=[]
   watch(p,errors)
   await p.goto(url())
   await ready(p)
   await p.tap('#bPlay')
   const names=await p.evaluate(()=>{
     for(const model of Object.values(BRIDGE_CAST.models))for(const key of ['near','far']){
       const weights=new Uint8Array(b64buf(model.near.sw))
       const uv=new Float32Array(b64buf(model.near.uv))
       if(uv.length!==weights.length/2)throw Error('Missing texture coordinates')
       for(const i of new Uint16Array(b64buf(model[key].idx)))if(i*2>=uv.length)throw Error('Bad LOD index')
       for(let i=0;i<weights.length;i+=4)if(weights[i]+weights[i+1]+weights[i+2]+weights[i+3]!==255)throw Error('Unnormalized skin weights')
     }
     Save.d.coins=1000000
     const guns=new Set()
     for(const [id,w] of WEAPONS.entries()){
       if(id && !Game.buy('weapon'))throw Error('Purchase '+id)
       Game.start(1)
       if(w.n!==1 || w.rate>.16 || !['smg','ak47','m4','lmg','dmr'].includes(w.snd) || Game.run.wpn!==id || !ASSET_SFX[w.snd] || guns.has(w.gun))throw Error(w.name)
       guns.add(w.gun)
       Game.step(.016)
       Game.draw(.016)
       Bullets.clear()
       Bullets.fire(Game.squad[0],id,1)
       Bullets.render()
       if(Bullets.mesh.count!==w.n || Ents.gunMesh[w.gun].count!==8)throw Error('Fire '+w.name)
     }
     if(Game.buy('weapon'))throw Error('Exceeded weapon cap')
     if(!Sound.bridgeBed)throw Error('Missing ambience')
     return WEAPONS.map(w=>w.name)
   })
   assert.equal(names.length,20)
   await p.reload();await ready(p)
   assert.equal(await p.evaluate(()=>Save.d.weaponLv),19)
   assert.deepEqual(errors,[])
   console.log('PASS rig weights, ambience, purchase, fire, reload',names)
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
