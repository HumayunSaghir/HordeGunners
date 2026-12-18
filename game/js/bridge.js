'use strict'
// Instanced Vinish rigs. One animation texture covers all three skeletons.
// Deformed in the vertex shader so a full column costs only a few draws.
const Infected = {
  init(scene) {
    const data = BRIDGE_CAST
    this.groups = {}
    const anim = new T.DataTexture(new Uint16Array(b64buf(data.anim)),data.nb*3,data.total,T.RGBAFormat,T.HalfFloatType)
    anim.needsUpdate = true
    this.boneData=Float32Array.from(anim.image.data,T.DataUtils.fromHalfFloat)
    const loader = new T.TextureLoader()
    for(const [name,model] of Object.entries(data.models)){
      const map=loader.load(model.map)
      map.flipY=false
      map.colorSpace=T.SRGBColorSpace
      const mat=new T.MeshLambertMaterial({map,vertexColors:true,side:T.DoubleSide})
      mat.onBeforeCompile=sh=>{
        sh.uniforms.uBones={value:anim}
        sh.vertexShader=sh.vertexShader.replace('#include <common>',`#include <common>
          ${SKIN_VERT}
          attribute vec4 iC3; attribute vec4 iFx; varying float vFlash;`)
          .replace('#include <beginnormal_vertex>',`
            mat4 sk=skinAt(int(iAnim.x))*(1.-iAnim.z)+skinAt(int(iAnim.y))*iAnim.z;
            vec3 objectNormal=normalize(mat3(sk)*normal);
            vFlash=iC3.a*.39;
          `).replace('#include <begin_vertex>',`
            vec3 transformed=(sk*vec4(position,1.)).xyz;
            transformed.z-=vFlash*.37*smoothstep(.8,1.65,position.y);
            vColor.rgb*=.79+.26*fract(iFx.w*.38);
          `)
        sh.fragmentShader='varying float vFlash;\n'+sh.fragmentShader.replace('#include <emissivemap_fragment>',
          'totalEmissiveRadiance+=vec3(1.,.19,.04)*vFlash;')
      }
      for(const lod of ['near','far']){
        const g=new T.BufferGeometry(), src=model[lod], id=name+lod
        for(const [key,attr,type,n,norm] of [
          ['pos','position',Float32Array,3],['uv','uv',Float32Array,2],['si','aBone',Uint8Array,4],
          ['sw','aW',Uint8Array,4,true],['nrm','normal',Int8Array,3,true],['col','color',Uint8Array,3,true]
        ])g.setAttribute(attr,new T.BufferAttribute(new type(b64buf(src[key])),n,norm))
        g.setIndex(new T.BufferAttribute(new Uint16Array(b64buf(src.idx)),1))
        Chars.geos[id]=g
        this.groups[id]=new Crowd(scene,id,320,mat,null)
      }
    }
    this.list=Object.values(this.groups)
    // Beyond bullet range the approaching column uses an animated atlas instead of skeletons.
    const geo=new T.PlaneGeometry(2.67,2.67)
    const field=new T.InstancedMesh(geo,new T.MeshBasicMaterial({
      map:loader.load(data.sheet),alphaTest:.33,side:T.DoubleSide
    }),680)
    const tick={value:0}
    field.material.map.colorSpace=T.SRGBColorSpace
    field.material.onBeforeCompile=sh=>{
      sh.uniforms.tick=tick
      sh.vertexShader='uniform float tick; attribute float offset;\n'+sh.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
        vMapUv.x=(vMapUv.x+mod(floor(tick+offset),8.))/8.;
        vMapUv.y=.75+vMapUv.y/4.-step(4.,offset)*.25;`)
    }
    const offsets=[],d=new T.Object3D()
    for(let i=0;i<680;i++){
      d.position.set(-4.95+i%15*.77+wr(-.24,.24),1.02,-29-Math.floor(i/15)*.88+wr(-.42,.42))
      d.scale.setScalar(wr(.93,1.14));d.updateMatrix()
      field.setMatrixAt(i,d.matrix);offsets.push(WR()*8)
      field.setColorAt(i,new T.Color().setHSL(WR(),.13,wr(.52,.88)))
    }
    geo.setAttribute('offset',new T.InstancedBufferAttribute(new Float32Array(offsets),1))
    this.field=field;this.tick=tick
    scene.add(field)
  },
  frame(name,clip,t,fr){
    const c=BRIDGE_CAST.models[name].clips[clip]
    const x=c.loop?(t%c.dur)/c.dur*c.frames:Math.min(t/c.dur*(c.frames-1),c.frames-1)
    const i=Math.floor(x)
    fr[0]=c.start+i;fr[1]=c.start+(i+1)%c.frames;fr[2]=x-i
  },
  render(ents){
    this.tick.value=Game.state==='menu'?Game.clock*4:Game.t*4
    this.field.visible=Game.state==='menu'||(Game.phase==='waves' && !Game.run?.raid)
    this.field.position.z=Game.state==="menu"?0:Math.min(7,Game.t*1.3+3)+this.tick.value*.27%1.76
    for(const group of this.list)group.begin()
    const fr=ents.fr
    for(const list of [ents.live,ents.dying]) for(const z of list){
      const name=z.type===2?'bloated':z.model===2?'rotten':'walker'
      const near=z.model===4||z.type===2||(!z.guard&&z.z>-5&&ents.q>0)
      const attacking=z.state==='attack'
      const clip=z.dying?'Death':z.guard?'Idle':attacking?'Attack':z.type===1||z.type===3?'Run':'Walk'
      const t=z.dying?z.dying:z.guard?z.animT:attacking?z.atkT/SCRATCH_LEN*BRIDGE_CAST.models[name].clips.Attack.dur:z.animT
      this.frame(name,clip,t,fr)
      if(z.dying && z.dying<.16 && z.frame>=0){
        fr[1]=fr[0];fr[0]=z.frame;fr[2]=z.dying/.16
      }else z.frame=fr[fr[2]>.5?1:0]
      this.groups[name+(near?'near':'far')].push(z.x,z.y,z.z,z.yaw,z.scale,z.sx,fr,z.look,z.flash*4,z.burn)
      if(!z.dying)ents.addShadow(z.x,z.z,z.scale*(z.type===2?.87:1.06))
    }
    for(const group of this.list)group.end()
  }
}

// Daylight viaduct over a drowned city.
const Bridge = {
  build(scene){
    scene.background=new T.Color(0x9bd0ed)
    scene.fog=new T.FogExp2(0x77b6d7,.009)
    scene.add(new T.HemisphereLight(0xfff7ec,0x8c92b2,1.58))
    const parts=[], box=(x,y,z,w,h,d,color)=>parts.push(Geo.P(Geo.box(w,h,d),color,x,y,z))
    const mesh=(a,material=new T.MeshLambertMaterial({vertexColors:true}))=>{
      const m=new T.Mesh(Geo.merge(a),material)
      m.receiveShadow=true;scene.add(m);return m
    }
    const c=document.createElement('canvas');c.width=c.height=512
    const g=c.getContext('2d')
    g.fillStyle='#baa99f';g.fillRect(0,0,512,512)
    for(let i=0;i<42000;i++){
      g.fillStyle=WR()<.5?'#473b3b25':'#ffffef38'
      g.fillRect(WR()*512,WR()*512,1+WR()*2,WR()*2)
    }
    g.fillStyle='#44393744'
    for(const x of [1,510])g.fillRect(x,0,2,512)
    g.fillRect(0,0,512,1)
    const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace
    tex.wrapT=T.RepeatWrapping;tex.repeat.y=10;tex.anisotropy=4
    const road=new T.Mesh(new T.BoxGeometry(14,1,140),new T.MeshLambertMaterial({map:tex}))
    road.position.set(0,-.5,-55);road.receiveShadow=true;scene.add(road)
    box(0,-38,-45,310,1,280,0x437b92)
    for(const s of [-1,1]){
      box(6.94*s,.18,-55,.26,.36,140,0x786e69)
      for(let i=0;i<55;i++)box(6.94*s,.55,10-i*2.45,.1,.98,.12,0x48484a)
      for(const h of [.55,.96])box(6.94*s,h,-55,.1,.1,140,0x575859)
      for(let i=0;i<12;i++){
        const z=-3-i*14
        box(7.55*s,-.6,z,1.25,.2,7,0x434952)
        for(let j=0;j<13;j++)box(s*7.55,-.44,z-3+j*.5,1.2,.15,.14,0x85898a)
      }
      for(let i=0;i<36;i++){
        const x=s*(20+Math.floor(i/12)*14+WR()*5),z=12-i%12*12-WR()*3
        const h=wr(18,37)+(i>11?12:0),w=wr(6,10)
        box(x,h/2-38,z,w,h,8,wpick([0x466787,0x577b99,0x3a566d,0x527389]))
        for(let j=1;j<12;j++){
          const y=h-38-j*2.5
          box(x,y,z,w+.21,.35,8.24,0x7493aa)
          box(x,y+.9,z,w+.1,1.3,8.08,0x314b62)
        }
        for(let j=-3;j<=3;j++)box(x+j*w/7,h/2-38,z+4.12,.23,h,.22,0x7993a6)
        for(let j=-3;j<=3;j++)box(x-s*w/2,h/2-38,z+j,.26,h,.23,0x7b8990)
        for(let j=0;j<4;j++)box(x+wr(-2,2),h-38,z+wr(-2,2),wr(.6,2),wr(1,5),1.6,0x506377)
      }
    }
    for(const s of [-1,1]){
      box(6.7*s,8,-48,1.2,19,2.4,0xac3e31)
      for(let j=0;j<8;j++)box(s*6.7,8-j,-48+j*4,.1,16-j*2,.1,0x713e36)
      parts.push(Geo.P(Geo.box(.19,.19,34),0xb54a38,s*6.7,8.65,-34,.4636))
    }
    box(0,16,-48,14,2,2,0xab3226)
    mesh(parts)

    const blue=[]
    for(let j=0;j<192;j++){
      const z=-4.95-j*.48
      blue.push(Geo.P(Geo.box(1.68,1.8,.36),0x018aa8,-5.97,.92,z))
      blue.push(Geo.P(Geo.box(1.72,.05,.13),0x147c9b,-5.97,1.933,z-.207))
      blue.push(Geo.P(Geo.box(1.72,.16,.35),0x74eaff,-5.97,1.88,z))
    }
    this.rail=mesh(blue,new T.MeshBasicMaterial({vertexColors:true,toneMapped:false}))
    this.rail.castShadow=true
    this.container=Geo.merge([
      Geo.P(Geo.box(4,2.47,5.8),0xb60a05,0,1.245,-2.9),
      ...Array.from({length:25},(_,i)=>Geo.P(Geo.box(.076,2.49,5.86),0xe31205,-1.92+i*.16,1.25,-2.9)),
      ...[.08,2.42].map(y=>Geo.P(Geo.box(4.06,.15,5.95),0xf52a14,0,y,-2.91))
    ])
  },
  make(c){
    c.r=2.02
    c.m.geometry=this.container
    c.m.material.roughness=.86; c.m.material.toneMapped=false
    c.grp.position.set(c.x,0,c.z)
  }
}
