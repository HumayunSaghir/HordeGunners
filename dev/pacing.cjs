// Fixed-input comparison. The casual route sweeps the lanes and reacts late to
// ground warnings. Neither strategy buys ad rewards or revives.
const {launch,url,watch,ready}=require('./lib.cjs')
const assert=require('node:assert/strict')
async function test(){
  const b=await launch()
  try{
    const p=await b.newPage()
    const errors=[]
    watch(p,errors)
    await p.goto(url());await ready(p)
    const rows=await p.evaluate(()=>{
      const rows=[]
      const volley=Encounters.volley.bind(Encounters)
      let volleys=0
      Encounters.volley=(b,p)=>{volleys++;volley(b,p)}
      for(const mode of ['idle','sweep']){
        Save.reset()
        Save.d.tut=15
        window.__bot=mode==='idle'?null:h=>{
          let goal=Math.sin(Game.t*1.1)*3.4
          const a=Game.run.ground[0]
          if(a && a.start<Game.t-.65)goal=a.center>0?-3.7:3.7
          if(Ents.boss)goal=Ents.boss.x+Math.sin(Game.t*1.7)*1.7
          Game.squadX+=U.clamp(goal-Game.squadX,-5*h,5*h)
        }
        for(let i=1;i<=(mode==='idle'?5:10);i++){
          Math.random=U.rng(4951+i*13)
          volleys=0
          let tail=0,end=0
          Game.start(i)
          const r=Game.run
          for(let j=0;j<9000 && Game.state==='play';j++){
            Game.step(1/60)
            if(j%6===0)Ents.renderSquad(Game.squad,r.wpn,.1)
            if(!tail && r.remaining<=10)tail=Game.t
            if(!end && !r.remaining)end=Game.t
          }
          if(Game.state==='play')throw Error('Stalled sector '+i)
          rows.push({mode,i,won:r.won,time:Math.round(Game.t),lastTen:end?Math.round(end-tail):null,
            volleys,lost:r.lost,stars:r.stars||0,plates:r.plates,dodges:r.evades})
          const d=Save.d
          if(mode==='sweep' && r.won)for(let j=0;j<20;j++){
            const options=[['rate',ECON.rateCost(d.rateLv)],['dmg',ECON.dmgCost(d.dmgLv)]]
            if(d.squad<6)options.push(['recruit',ECON.recruit[d.squad]])
            if(d.weaponLv<19)options.push(['weapon',ECON.weaponCost[d.weaponLv+1]])
            if(!Game.buy(options.sort((a,b)=>a[1]-b[1])[0][0]))break
          }
          Game.toMenu()
        }
      }
      return rows
    })
    console.table(rows)
    assert.deepEqual(errors,[])
    assert.ok(rows.filter(r=>r.mode==='idle' && r.won).length<5)
    assert.ok(rows.filter(r=>r.mode==='sweep' && r.won).length>=7)
  }finally{await b.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
