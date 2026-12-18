'use strict'
// Render the combat score offline. All tails wrap onto the downbeat, including stereo delays.
const fs=require('fs'),path=require('path')
function score(boss,encode){
  const sr=32000,beat=60/(boss?144:120),bars=boss?16:24
  const length=Math.round(sr*bars*4*beat),channels=[new Float32Array(length),new Float32Array(length)]
  let seed=761
  const noise=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/2147483648-1)
  const sin=Math.sin,exp=Math.exp,tau=2*Math.PI
  function note(start,duration,pan,vol,sample){
    const offset=Math.round(start*sr*beat),n=Math.ceil(duration*sr)
    for(let i=0;i<n;i++){
      const j=(i+offset)%length,v=sample(i/sr,i/n)*vol*Math.min(1,i/32,(n-i)/128)
      channels[0][j]+=v*(1-pan)
      channels[1][j]+=v*(1+pan)
    }
  }
  function drum(t,f,g,pan){
    let lp=0
    note(t,.93,pan,g,(s)=> {
      lp+=.25*(noise()-lp)
      const p=tau*f*s+4.6*(1-exp(-s*92))
      return Math.tanh(1.45*sin(p)+.47*sin(p*1.52)+.23*sin(2.12*p))*exp(-6*s)+lp*exp(-s*32)
    })
  }
  const pitch=n=>tau*55*2**(n/12)
  for(let bar=0;bar<bars;bar++){
    const t=bar*4, root=(boss?[-7,-7,-6,-7,-10,-10,-6,-2]:[-7,-7,-10,-10,-14,-12,-6,-9])[bar%8]
    const build=bar%8===7, heavy=boss||bar>=8
    // Bowed minor seconds resolve into octaves. Offset the two sections in stereo.
    for(const [n,pan] of [[12,-.46],[19,.4],[24,.12],[36,-.24]]){
      const f=pitch(root+n)
      note(t,beat*5,pan,n===36?.046:.077,(s,x)=>{
        const p=f*s+.13*sin(31*s)
        return (sin(p)+.55*sin(p*1.004)+.36*sin(2*p)+.16*sin(p*3.01))*sin(Math.PI*x)**1.3
      })
    }
    for(const i of (boss?[0,1.5,2,2.75,3.5]:[0,1.5,2.5])){
      const f=pitch(root)
      note(t+i,beat*1.2,0,.29,(s)=>Math.tanh(1.7*sin(f*s)+.78*sin(2*f*s)+.32*sin(4*f*s))*exp(-3.4*s))
      drum(t+i,i===0?54:74,i===0?.56:.32,0)
    }
    if(heavy||bar%2){
      for(const i of build?[2,3,3.25,3.5,3.75]:[2]){
        let lp=0
        note(t+i,.37,.14,.27,s=>{
          const n=noise();lp+=.32*(n-lp)
          return (lp+.52*sin(1170*s)*exp(-19*s))*exp(-12*s)
        })
        drum(t+i,133,.22,-.23)
      }
    }
    for(let j=0;j<8;j++){
      const n=[12,24,19,12,24,19,15,19][j],f=pitch(root+n)
      note(t+j*.5,.32,j%2?.35:-.35,heavy?.14:.088,s=>{
        const p=f*s
        return (sin(p)+.48*sin(2*p)+.31*sin(3*p)+.22*sin(4.02*p))*Math.min(1,65*s)*exp(-12*s)
      })
      let prev=0
      note(t+j*.5+.25,.14,j%2?-.62:.63,.043,s=>{
        const v=noise(),h=v-prev;prev=v
        return h*exp(-38*s)
      })
    }
    if(bar%4===3){
      let lp=0
      note(t+2,2*beat,.23,.28,(s,x)=>{
        lp+=(.025+.24*x)*(noise()-lp)
        return (lp+sin(270*s+33*s*s)*.33)*x**3
      })
    }
    if(bar%4===0||bar>=16){
      const f=pitch(root+36)
      note(t,beat*4.8,.36,.11,(s,x)=>(sin(f*s)+.41*sin(f*s*2.007)+.25*sin(f*s*4.135))*exp(-5*x))
    }
  }
  for(const [sec,gain] of [[beat*.75,.21],[.093,.13],[.137,.12],[.193,.09]]){
    const d=Math.round(sec*sr),copy=channels.map(a=>a.slice())
    channels.forEach((a,c)=>{for(let i=0;i<length;i++)a[i]+=gain*copy[1-c][(i+length-d)%length]})
  }
  for(const a of channels)for(let i=0;i<length;i++)a[i]=.9*Math.tanh(a[i]*1.35)
  const key=boss?'boss':'battle',mp3=encode(channels,sr,96)
  fs.writeFileSync(path.join(__dirname,'../../game/js/music-'+key+'.js'),
    '// Original score rendered by dev/bake/score.cjs\nwindow.ASSET_MUSIC = window.ASSET_MUSIC || {}\nwindow.ASSET_MUSIC.'+key+' = {loop:'+length/sr+',data:"'+mp3.toString('base64')+'"}\nif(window.onMusicLoaded)window.onMusicLoaded("'+key+'")\n')
}
module.exports=encode=>{score(false,encode);score(true,encode)}
