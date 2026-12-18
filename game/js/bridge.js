'use strict'
// Instanced Mint meshes rigged to Quaternius. One animation texture covers all three skeletons.
// Deformed in the vertex shader so a full column costs only a few draws.
const Infected = {
  init(scene) {
    const data = BRIDGE_CAST
    this.groups = {}
    const loader = new T.TextureLoader()
    for(const [name,model] of Object.entries(data.models)){
      const map=loader.load(model.map)
      map.flipY=false
      map.colorSpace=T.SRGBColorSpace
      const normalMap=loader.load(model.normal)
      normalMap.flipY=false
      for(const lod of ['near','far']){
        const base={map,vertexColors:true,side:T.DoubleSide}
        const mat=lod==='near'?new T.MeshStandardMaterial({...base,normalMap,normalScale:new T.Vector2(.84,.84),roughness:.69}):new T.MeshLambertMaterial(base)
        mat.onBeforeCompile=sh=>{
          sh.uniforms.uBones=Chars.uBones
          sh.vertexShader=sh.vertexShader.replace('#include <common>',`#include <common>
            ${SKIN_VERT}
            attribute vec3 iC0; attribute vec4 iC3; attribute vec4 iFx; varying float vFlash; varying vec3 vMark;`)
            .replace('#include <beginnormal_vertex>',`
              mat4 sk=pose();
              vec3 objectNormal=normalize(mat3(sk)*normal);
              vFlash=iC3.a*.18;
            `).replace('#include <begin_vertex>',`
              vec3 transformed=(sk*vec4(position,1.)).xyz;
              transformed.z-=vFlash*.37*smoothstep(.8,1.65,position.y);
              vMark=vec3(0.);
              if(iFx.x>0.){
                float shoulder=smoothstep(1.04,1.29,position.y)*(1.-smoothstep(1.42,1.54,position.y));
                float veins=smoothstep(.86,1.,sin(position.y*57.+sin(position.x*31.)+position.z*17.));
                vColor.rgb*=mix(vec3(1.),.56+1.38*iC0,.32+.33*shoulder);
                vMark=iC0*(.065*shoulder+.24*veins*shoulder+.008)*iFx.x;
              }
              float variation=fract(iFx.w*.38);
              vColor.rgb*=mix(vec3(.64,.72,.78),vec3(1.09,.89,.81),variation);
              vColor.rgb*=mix(vec3(.69,.85,.92),vec3(1.19,.96,.8),fract(iFx.w))*mix(1.,.84,step(1.46,position.y));
              vColor.rgb*=.67+.33*smoothstep(0.,.84,position.y);
              // Each body gets its own grimy tone (olive, rust, slate, mud...) so the horde never blends into one mass.
              float hue=fract(iFx.w*1.618+.13);
              vec3 grime=.6+.4*cos(6.2832*(hue+vec3(0.,.33,.67)));
              vColor.rgb*=mix(vec3(1.),grime,.42)*(.74+.22*fract(iFx.w*3.7));
              vColor.rgb=mix(vColor.rgb,vec3(.18,.014,.008),.55*iFx.y*max(0.,sin(position.y*28.+position.x*23.+iFx.w)));
            `)
          sh.fragmentShader='varying vec3 vMark; varying float vFlash;\n'+sh.fragmentShader.replace('#include <emissivemap_fragment>',
            'totalEmissiveRadiance+=vMark+vec3(1.,.19,.04)*vFlash;')
        }
        const g=new T.BufferGeometry(), src=model[lod], id=name+lod
        // Both levels reference the same skin, normals and texture coordinates.
        if(lod==='far'){
          const attrs=Chars.geos[name+'near'].attributes
          for(const key in attrs)g.setAttribute(key,attrs[key])
        }else{
          for(const [key,attr,type,n,norm] of [
            ['pos','position',Float32Array,3],['uv','uv',Float32Array,2],['si','aBone',Uint8Array,4],
            ['sw','aW',Uint8Array,4,true],['nrm','normal',Int8Array,3,true],
          ])g.setAttribute(attr,new T.BufferAttribute(new type(b64buf(src[key])),n,norm))
          g.setAttribute('color',new T.BufferAttribute(new Uint8Array(g.attributes.position.count*3).fill(255),3,true))
        }
        g.setIndex(new T.BufferAttribute(new Uint16Array(b64buf(src.idx)),1))
        Chars.geos[id]=g
        this.groups[id]=new Crowd(scene,id,Ents.zMax,mat,null)
      }
    }
    this.list=Object.values(this.groups)
    // Beyond bullet range the approaching column uses an animated atlas instead of skeletons.
    // Across all 48 poses, occupied pixels span columns 31..96 of 128.
    // Reserve a four-pixel filter margin without shading the empty wings.
    const geo=new T.PlaneGeometry(2.67*74/128,2.67)
    const uv=geo.attributes.uv
    for(let i=0;i<uv.count;i++)uv.setX(i,(27+uv.getX(i)*74)/128)
    const field=new T.InstancedMesh(geo,new T.MeshBasicMaterial({
      map:loader.load(data.sheet),alphaTest:.33,side:T.DoubleSide
    }),680)
    const tick={value:0},travel={value:0}
    field.material.map.colorSpace=T.SRGBColorSpace
    // Sharpen small figures while retaining smooth mip transitions.
    const sampleSheet=sh=>{
      sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',
        'diffuseColor *= texture2D(map, vMapUv, -.65);')
    }
    field.material.onBeforeCompile=sh=>{
      sampleSheet(sh)
      sh.uniforms.tick=tick;sh.uniforms.travel=travel
      sh.vertexShader='uniform float tick,travel; attribute float offset;\n'+sh.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
        vMapUv.x=(vMapUv.x+mod(floor(tick*(.91+.18*fract(offset))+offset),16.))/16.;
        vMapUv.y=.75+vMapUv.y*.25-floor(offset/16.)*.25;`)
        .replace('#include <begin_vertex>',`
          vec3 transformed=position;
          float z=instanceMatrix[3].z;
          float dz=-24.-mod(-24.-z-travel*(.91+.18*fract(offset)),40.)-z;
          transformed.z+=dz/instanceMatrix[2].z;
        `)
    }
    const offsets=[],d=new T.Object3D()
    for(let i=0;i<680;i++){
      d.position.set(-3.98+i%15*.69+wr(-.24,.24),1.02,-29-Math.floor(i/15)*.88+wr(-.42,.42))
      d.scale.setScalar(wr(.93,1.14));d.updateMatrix()
      field.setMatrixAt(i,d.matrix);offsets.push(WR()*48)
      field.setColorAt(i,new T.Color().setHSL(WR(),.13,wr(.52,.88)))
    }
    geo.setAttribute('offset',new T.InstancedBufferAttribute(new Float32Array(offsets),1))
    this.field=field;this.tick=tick;this.travel=travel
    field.frustumCulled=false
    field.material.transparent=true
    field.material.forceSinglePass=true
    scene.add(field)
    // Targetable rear walkers share the atlas. Positions and collisions stay in the simulation.
    const rearGeo=geo.clone(), phase=new T.InstancedBufferAttribute(new Float32Array(Ents.zMax),1)
    const shade=new T.InstancedBufferAttribute(new Float32Array(Ents.zMax),1)
    rearGeo.setAttribute('phase',phase);rearGeo.setAttribute('shade',shade)
    const rearMat=new T.MeshBasicMaterial({map:field.material.map,alphaTest:.38})
    rearMat.onBeforeCompile=sh=>{
      sampleSheet(sh)
      sh.fragmentShader='varying float vShade,vH;\n'+sh.fragmentShader.replace('#include <map_fragment>',
        '#include <map_fragment>\n vec3 grime=.6+.4*cos(6.2832*(fract(vShade*13.7)+vec3(0.,.33,.67)));\n diffuseColor.rgb*=vShade*mix(vec3(1.),grime,.42)*mix(.5,1.,smoothstep(.05,.62,vH));')
      sh.vertexShader='attribute float phase,shade; varying float vShade,vH;\n'+sh.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
        vShade=shade; vH=uv.y;
        vMapUv.x=(vMapUv.x+mod(floor(phase),16.))/16.;
        vMapUv.y=.75+vMapUv.y*.25-floor(phase/16.)*.25;`)
    }
    this.rear=new T.InstancedMesh(rearGeo,rearMat,Ents.zMax)
    this.rear.frustumCulled=false
    this.rear.count=0
    this.rear.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.phase=phase;this.shade=shade
    scene.add(this.rear)
  },
  render(ents){
    const menu=Game.state==='menu', time=menu?Game.clock:Game.t||0
    this.tick.value=time*13.5
    this.travel.value=time*1.21
    // The looping backdrop belongs to the menu. During a run every figure is targetable.
    this.field.visible=menu
    Bridge.rail.visible=menu||!Game.run?.raid
    for(const group of this.list)group.begin()
    const fr=ents.fr
    let rearCount=0
    const lean=ents.q===0 || Game.dynScale<.8
    const relief=lean && Game.crowdRelief>0
    const cutoff=relief ? -12 : lean ? -18 : ents.q===2 ? -32 : -26
    for(const list of [ents.live,ents.dying]) for(const z of list){
      // At low detail retire distant corpses after the fall. Every living
      // target remains visible and all hit detection stays in the simulation.
      if(lean && z.dying>(relief?.85:1.1) && z.z<cutoff)continue
      const name=z.type===2||z.model===3?'warden':z.model===2?'revenant':'walker'
      const near=z.model===4||(z.type===2 && (z.scale>3||(!lean && z.z>-12)))||(!z.guard&&z.dying<(relief?.55:1.4)&&z.z>(relief?-3.7:lean?-5:-8)&&(ents.q>0 || Save.d.quality<0))
      const attacking=z.state==='attack'
      const clip=z.dying?'death':z.wind>0?(z.variant===2||z.variant===3?'throw':'zidle'):z.guard?'zidle':attacking?'zscratch':z.limp?'limp':ZTYPES[z.type].anim
      const t=z.dying*(z.fallSpeed||1)*(.9+.2*(z.look.seed%1)) || (z.wind>0 ? z.castTime : attacking?z.atkT:z.animT)
      if(!z.armored && z.variant<0 && (z.type===0 || (lean && z.z<-21 && z.type!==2)) && !z.dying && !attacking && !z.guard && z.z<cutoff && (!z.flash || lean)){
        const a=this.rear.instanceMatrix.array,o=rearCount*16
        a[o]=a[o+5]=a[o+10]=z.scale/1.27
        a[o+12]=z.x;a[o+13]=.91*z.scale;a[o+14]=z.z
        this.shade.array[rearCount]=.55+.3*((z.look.seed*7.31)%1)
        this.phase.array[rearCount++]=(name==='warden'?32:name==='revenant'?16:0)+16*((t/Chars.clips.shamble.dur)%1)
        continue
      }
      Chars.sample(clip,t,fr)
      // Blend into attacks and falls from the last pose actually displayed.
      if(z.clip!==clip){
        z.prevFrame=z.frame
        z.clip=clip
        z.changeAt=time
      }
      const mix=(time-z.changeAt)/.15
      if(z.prevFrame>=0 && mix>=0 && mix<1){
        fr[1]=fr[fr[2]>.5?1:0];fr[0]=z.prevFrame;fr[2]=mix*mix*(3-2*mix)
      }
      z.frame=fr[fr[2]>.5?1:0]
      this.groups[name+(near?'near':'far')].push(z.x,z.y,z.z,z.yaw,z.scale,z.sx,fr,z.look,z.flash*4,z.armored?1.6:z.variant<0?0:z.wind>0?2.5:1)
      if(!z.dying)ents.addShadow(z.x,z.z,z.scale*(z.type===2?.87:1.06))
    }
    this.rear.count=rearCount
    if(rearCount){
      this.rear.instanceMatrix.needsUpdate=true
      this.phase.needsUpdate=true;this.shade.needsUpdate=true
    }
    for(const group of this.list)group.end()
  }
}

// Daylight viaduct over a drowned city.
const Bridge = {
  railX:-5.97, railWidth:1.72, railStart:-4.95,
  get railEdge(){return this.railX+this.railWidth/2},
  get railFront(){return this.railStart+.18},
  build(scene){
    scene.background=new T.Color(0x9bd0ed)
    scene.fog=new T.FogExp2(0x819aa9,.014)
    scene.add(new T.HemisphereLight(0xe4edff,0x756d6a,1.06))
    const rim=this.rim=new T.DirectionalLight(0xbadfff,1.82)
    rim.position.set(6,5,-11);scene.add(rim)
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
    // Scuffed concrete, road markings and dark tire tracks.
    for(const x of [56,456]){
      g.fillStyle='#f6cf7c9e';g.fillRect(x,0,5,512)
      g.fillStyle='#37353358'
      for(let j=0;j<550;j++)g.fillRect(x+wr(-2,6),WR()*512,WR()*3,WR()*4)
    }
    for(const x of [105,166,354,415]){
      for(let i=0;i<45;i++){
        g.fillStyle='#201a1620'
        g.fillRect(x+wr(-10,10),WR()*512,wr(.2,2),wr(10,170))
      }
    }
    for(let i=0;i<13;i++){
      let x=WR()*512,y=WR()*512
      g.strokeStyle='#271e1c69';g.lineWidth=wr(.4,1.4);g.beginPath();g.moveTo(x,y)
      for(let j=0;j<14;j++)g.lineTo(x+=wr(-4,8),y+=wr(-4,4))
      g.stroke()
    }
    g.fillStyle='#44393744'
    for(const x of [1,510])g.fillRect(x,0,2,512)
    g.fillRect(0,0,512,1)
    const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace
    tex.wrapT=T.RepeatWrapping;tex.repeat.y=10;tex.anisotropy=4
    const road=this.road=new T.Mesh(new T.BoxGeometry(14,1,140),new T.MeshLambertMaterial({map:tex}))
    road.position.set(0,-.5,-55);road.receiveShadow=true;scene.add(road)
    const skyline=[]
    this.spans=[]
    for(const s of [-1,1]){
      box(6.94*s,.18,-55,.26,.36,140,0x786e69)
      for(let i=0;i<55;i++)box(6.94*s,.55,10-i*2.45,.1,.98,.12,0x48484a)
      for(const h of [.55,.96])box(6.94*s,h,-55,.1,.1,140,0x575859)
      for(let i=0;i<12;i++){
        const z=-3-i*14
        const first=parts.length
        box(7.55*s,-.6,z,1.25,.2,7,0x434952)
        for(let j=0;j<13;j++)box(s*7.55,-.44,z-3+j*.5,1.2,.15,.14,0x85898a)
        if(s===1 && i<2){
          const span=mesh(parts.splice(first))
          span.geometry.translate(-7.55,.6,-z)
          span.position.set(7.55,-.6,z)
          this.spans.push(span)
        }
      }
      const start=parts.length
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
      skyline.push(...parts.splice(start))
    }
    box(0,-38,-45,310,1,280,0x437b92)
    skyline.push(parts.pop())
    this.city=mesh(skyline)
    // The distant buildings sit below the deck, beyond the playable shadow plane.
    this.city.receiveShadow=false
    for(const s of [-1,1]){
      box(6.7*s,8,-48,1.2,19,2.4,0xac3e31)
      for(let j=0;j<8;j++)box(s*6.7,8-j,-48+j*4,.1,16-j*2,.1,0x713e36)
      parts.push(Geo.P(Geo.box(.19,.19,34),0xb54a38,s*6.7,8.65,-34,.4636))
    }
    box(0,16,-48,14,2,2,0xab3226)
    mesh(parts)

    // Fixed housing matches the collision boundary. Only the belt UVs travel.
    this.rail=new T.Group()
    scene.add(this.rail)
    const blue=[], length=92, center=this.railFront-length/2
    const strip=(x,y,w,h,color)=>blue.push(Geo.P(Geo.box(w,h,length),color,this.railX+x,y,center))
    strip(0,.93,1.68,1.86,0x103656)
    for(const side of [-1,1]){
      strip(side*.79,1.86,.14,.19,0x157eaf)
      strip(side*.80,1.96,.08,.025,0x96ffff)
      strip(side*.845,1.62,.03,.06,0x02c9fb)
    }
    const housing=mesh(blue,new T.MeshBasicMaterial({vertexColors:true,toneMapped:false}))
    housing.castShadow=true
    this.rail.add(housing)
    const tile=document.createElement('canvas')
    tile.width=256;tile.height=512
    const ctx=tile.getContext('2d'), face=ctx.createLinearGradient(0,0,256,0)
    for(const [t,color] of [[0,'#073c75'],[.09,'#0b96dc'],[.45,'#36daff'],[.8,'#13bafe'],[1,'#045da0']])
      face.addColorStop(t,color)
    ctx.fillStyle='#054676';ctx.fillRect(0,0,256,512)
    for(let y=0;y<512;y+=128){
      ctx.fillStyle=face;ctx.fillRect(0,y,256,122)
      ctx.fillStyle='#98f5ff';ctx.fillRect(0,y,256,5)
      ctx.fillStyle='#036da7';ctx.fillRect(0,y+115,256,7)
      for(const x of [15,241]){
        ctx.fillStyle='#064377';ctx.fillRect(x-6,y+23,12,76)
        ctx.fillStyle='#beffff';ctx.fillRect(x-4,y+31,8,59)
      }
    }
    ctx.strokeStyle='#d4ffff';ctx.lineWidth=16
    for(const y of [160,214]){
      ctx.beginPath();ctx.moveTo(55,y);ctx.lineTo(128,y+37);ctx.lineTo(201,y);ctx.stroke()
    }
    const belt=this.belt=new T.CanvasTexture(tile)
    belt.colorSpace=T.SRGBColorSpace;belt.wrapT=T.RepeatWrapping
    belt.repeat.y=length/3.2;belt.anisotropy=4
    const deck=new T.Mesh(new T.PlaneGeometry(1.46,length),new T.MeshBasicMaterial({map:belt,toneMapped:false}))
    deck.rotation.x=-Math.PI/2;deck.position.set(this.railX,1.94,center)
    this.rail.add(deck)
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
