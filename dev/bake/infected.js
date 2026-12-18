// Original ring meshes in the UAL T-pose. Sections run from bottom to top.
// Each section carries a primary bone and an optional joint blend.
export function infected(T, keep, variant, detail) {
  const pos=[], idx=[], parts=[], joints=[], weights=[]
  const tank=variant===3, thin=variant===1, coat=variant===2
  const count=detail ? 20 : 9, tau=Math.PI*2
  function vertex(x,y,z,part,bone) {
    const [a,b,w=0]=Array.isArray(bone)?bone:[bone]
    pos.push(x,y,z); parts.push(part)
    joints.push(keep.indexOf(a),b?keep.indexOf(b):0,0,0)
    weights.push(1-w,w,0,0)
  }
  function rings(rows,part,n=count,deform=null,flip=false) {
    const start=pos.length/3
    rows.forEach(([x,y,z,rx,rz,bone],i)=>{
      for(let j=0;j<n;j++){
        const a=j*tau/n
        let p=[x+rx*Math.sin(a),y,z+rz*Math.cos(a)]
        if(deform) p=deform(p,i,a,j)
        vertex(...p,part,bone)
        if(i){
          const c=start+i*n+j,d=start+i*n+(j+1)%n
          if(flip) idx.push(c-n,c,d-n,d-n,c,d)
          else idx.push(c-n,d-n,c,d-n,d,c)
        }
      }
    })
  }
  function lump(b,part,x,y,z,w,h,d,roll=0,n=detail?10:6){
    const rows=[],m=detail?6:4
    for(let i=0;i<=m;i++){
      const a=Math.PI*(i/m-.5)
      rows.push([0,h*Math.sin(a),0,w*Math.cos(a),d*Math.cos(a),b])
    }
    rings(rows,part,n,([u,v,t])=>[x+u*Math.cos(roll)-v*Math.sin(roll),y+u*Math.sin(roll)+v*Math.cos(roll),z+t])
  }
  const head='Head', chest='spine_03', mid='spine_02', low='spine_01', hip='pelvis', neck='neck_01'
  // Skull with hollow temples, inset orbits, projecting cheekbones and hanging jaw.
  const skull=[[1.514,.009,.034,.046],[1.528,.041,.056,.035],[1.55,.061,.061,.033],
    [1.574,.065,.055,.022],[1.603,.069,.067,.018],[1.622,.076,.082,.011],
    [1.647,.089,.099,-.001],[1.67,.083,.091,-.007],[1.69,.092,.108,-.009],
    [1.726,.096,.112,-.014],[1.763,.091,.105,-.022],[1.792,.074,.088,-.022],
    [1.815,.046,.056,-.022],[1.821,.001,.001,-.022]]
  rings(skull.map(([y,x,d,z])=>[0,y,z,x,d,head]),0,detail?32:12,([x,y,z],i,a)=>{
    const f=Math.max(0,Math.cos(a))
    if(i<5) x+=.008*f
    if(i===5||i===6) z-=.018*f*Math.abs(Math.sin(3*a))
    return [x,y+.004*Math.sin(a*3+i*.4),z]
  })
  rings([[0,1.38,-.04,.103,.09,chest],[0,1.49,-.05,.08,.077,[chest,neck,.65]],
    [0,1.55,-.043,.055,.068,neck],[0,1.646,-.04,.065,.061,head]],0)
  lump(head,11,.005,1.574,.086,.044,.033,.014,.13)
  if(detail){
    lump(head,0,0,1.645,.096,.016,.033,.021)
    lump(head,11,0,1.624,.108,.014,.008,.009)
    for(let i=-4;i<=4;i++){
      const x=i*.008
      for(const s of [-1,1]){
        if(i===s*3)continue
        lump(head,12,x+.005,1.574+s*(.026-.0007*i*i)+.001*i,.099-x*x*6,.0036,.007+.002*Math.sin(i*4),.004,-.08,5)
      }
    }
  }
  for(const s of [-1,1]){
    lump(head,11,s*.038,1.672,.081,.034,.023,.015,s*.18)
    lump(head,7,s*.038,1.671,.095,.010,.006,.007,s*.15)
    if(detail){
      lump(head,0,s*.041,1.69,.091,.044,.012,.012,s*.2)
      lump(head,0,s*.087,1.636,-.012,.014,.029,.02,s*.14)
      lump(head,0,s*.055,1.643,.075,.029,.012,.015,s*.44)
      lump(head,11,s*.036,1.671,.102,.003,.003,.002)
    }
  }
  if(variant===4){
    // Sparse clumps of hair combed back over a receding hairline.
    for(let j=0;j<47;j++){
      const a=.92+j*.096
      const y=1.724+.018*Math.sin(j*71)
      rings([[.091*Math.sin(a),y-.078,-.022+.104*Math.cos(a),.001,.002,head],
        [.098*Math.sin(a),y,-.019+.115*Math.cos(a),.009,.009,head],
        [.082*Math.sin(a),1.78,-.026+.09*Math.cos(a),.009,.012,head],
        [.058*Math.sin(a),1.809+.014*Math.sin(j*63),-.048+.057*Math.cos(a),.002,.003,head]],8,5)
    }
    for(const s of [-1,1]){
      lump(neck,0,.043*s,1.548,.006,.008,.08,.009,s*.3)
      lump(head,0,s*.038,1.596,.082,.008,.031,.007,s*.52)
    }
  }
  // Rib cage, folded cloth and uneven torn hem.
  const width=tank?1.13:thin?.83:1
  const body=[[coat?.76:.93,.196,.15,hip],[.99,.174,.146,hip],[1.06,.172,.134,[hip,low,.8]],
    [1.12,.148,.104,low],[1.16,.156,.123,[low,mid,.7]],[1.18,.154,.111,mid],
    [1.235,.174,.132,mid],[1.32,.192,.145,[mid,chest,.85]],[1.38,.203,.14,chest],
    [1.445,.226,.126,chest],[1.49,.184,.109,chest],[1.521,.092,.092,chest],[1.505,.055,.058,chest]]
  rings(body.map(([y,w,d,b])=>[0,y,-.024,w*width,d*(tank?1.32:1),b]),3,count,([x,y,z],i,a,j)=>{
    const fold=.006*Math.cos(a*7+i*.34)
    return [x+fold,y+(i===0?-.07*((j*7)%5)/5:.01*Math.sin(3*a+i)),z+fold]
  })
  rings([[0,1.46,-.034,.108,.115,chest],[0,1.554,-.048,.12,.112,chest],[0,1.56,-.05,.1,.09,chest]],13,count,
    ([x,y,z],i,a)=>[x,y-.08*Math.max(0,Math.cos(a)),z])
  if(tank||coat||variant===4){
    // Crossing restraint straps on the heavy and the long coat.
    for(const s of [-1,1]) rings(body.slice(5,11).map(([y,w,d,b])=>[s*(y-1.27)*.77,y,-.025,.026,d*(tank?1.36:1.04),b]),13,8)
  }
  for(const s of [-1,1]){
    const side=s>0?'_l':'_r', upper='upperarm'+side, fore='lowerarm'+side, hand='hand'+side
    const thigh='thigh'+side, calf='calf'+side, foot='foot'+side
    function arm(rows,part,n=detail?12:7){
      rings(rows.map(([x,r,b])=>[0,x,0,r,r*.94,b]),part,n,
        ([y,x,z])=>[s*x,1.455+y,-.065+z],s>0)
    }
    const bulk=tank?1.42:thin?.82:1
    arm([[.125,.052,chest],[.194,.094*bulk,[chest,upper,.65]],[.245,.092*bulk,upper],[.31,.071*bulk,upper],
      [.333,.076*bulk,upper],[.397,.055*bulk,upper],[.448,.049*bulk,[upper,fore,.35]],[.47,.05*bulk,[upper,fore,.68]]],3)
    arm([[.414,.045*bulk,upper],[.464,.048*bulk,[upper,fore,.6]],[.515,.061*bulk,fore],
      [.57,.053*bulk,fore],[.68,.029,fore],[.712,.03,[fore,hand,.62]],[.776,.042,hand],[.82,.037,hand],[.836,.01,hand]],0)
    if(tank||s===-1)arm([[.54,.063*bulk,fore],[.555,.066*bulk,fore],[.63,.046*bulk,fore],[.637,.041*bulk,fore]],13)
    if(tank){
      lump(upper,14,s*.247,1.505,-.066,.116,.097,.125)
      for(let i=0;i<3;i++)lump(upper,13,s*(.18+.064*i),1.586,-.04,.024,.068,.03,s*-.28)
    }
    // Individually curled fingers and thumb.
    for(let j=-2;j<=2;j++){
      const thumb=j===-2, x=thumb?.745:.804, z=thumb?-.023:-.058-j*.021
      const length=thumb?.068:.097-.01*Math.abs(j)
      const rows=[[0,0,.013],[.55,-.009,.011],[.86,-.032,.009],[1,-.065,.002]]
      rings(rows.map(([u,y,r])=>[y,x+length*u,z+(thumb?.037*u:0),r,r,hand]),0,detail?6:4,
        ([y,x,z])=>[s*x,1.45+y,z],s>0)
    }
    const leg=[[.078,.048,-.086,foot],[.164,.057,-.078,calf],[.205,.069,-.075,calf],
      [.232,.058,-.07,calf],[.356,.082,-.074,calf],[.455,.079,-.051,calf],
      [.512,.073,-.029,[calf,thigh,.26]],[.552,.079,-.026,[calf,thigh,.68]],
      [.61,.08,-.041,thigh],[.81,.102,-.042,thigh],[.952,.112,-.039,[thigh,hip,.6]],[1.04,.084,-.046,hip]]
    rings(leg.map(([y,r,z,b])=>[s*.109,y,z,r*(thin?.81:1),r*1.18,b]),5,detail?12:7)
    rings([[s*.11,.004,.008,.057,.13,foot],[s*.11,.031,.008,.062,.139,foot],
      [s*.11,.069,.001,.061,.128,foot],[s*.11,.113,-.063,.056,.078,foot],
      [s*.11,.188,-.078,.062,.071,calf]],13,detail?12:7)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('skinIndex',new T.Uint8BufferAttribute(joints,4))
  g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
  g.setAttribute('part',new T.Float32BufferAttribute(parts,1))
  g.setIndex(idx)
  return g
}
