'use strict'

// Specialists replace members of the finite formation. They never add to its size.
const Encounters = {
  roster:[
    {unit:'Riptide',boss:'The Drowned',tip:'Shoot the fast runners first',warning:'SKIPPING BOULDER',
      color:0x37decd,mesh:'revenant',height:3.7,width:1.03,scale:1.32,hp:1.65},
    {unit:'Breaker',boss:'Dockmaster',tip:'Shoot off their armor quickly',warning:'TWIN ANCHORS',
      color:0xffb52b,mesh:'warden',height:3.92,width:1.23,scale:1.64,hp:3.6},
    {unit:'Spitter',boss:'Whiteout',tip:'Dodge the ice or shoot them first',warning:'ICE FAN',
      color:0x7bddff,mesh:'walker',height:3.9,width:.95,scale:1.39,hp:2},
    {unit:'Volatile',boss:'The Smelter',tip:'Shoot red zombies to blow up the crowd',warning:'MOLTEN GROUND',
      color:0xff481c,mesh:'warden',height:3.55,width:1.27,scale:1.54,hp:2.6},
    {unit:'Shifter',boss:'Afterimage',tip:'They jump sideways, then run at you',warning:'TRACKING BURST',
      color:0xf267ff,mesh:'revenant',height:3.48,width:.92,scale:1.28,hp:1.8}
  ],
  prepare(z,site){
    const spec=this.roster[site]
    z.variant=site
    z.model={walker:0,revenant:2,warden:3}[spec.mesh]
    z.scale=spec.scale
    z.sx=spec.width
    z.r=.41*z.scale
    z.hp=z.max=4.8*Game.L.hpMul*spec.hp
    z.look.c0=rgb(spec.color)
    z.limp=false
    z.speed*=site===1 ? 1.48 : 1.65
    z.dmg*=1.45
    z.specialUsed=false
    z.wind=0
    z.dash=0
    z.armor=site===1
  },
  // Telegraph before committing. A dead caster cannot finish its windup.
  advance(z,h){
    const i=z.variant
    if(i===1 && z.armor && z.hp<=z.max*.5){
      z.armor=false
      z.speed*=1.65
      z.look.c0=rgb(0xaa703a)
      FX.debris(z.x,1.6,z.z,5,[0x564534,0x827b6a],4,.14)
    }
    if(z.state!=='walk')return false
    if(z.dash>0){
      z.dash=Math.max(0,z.dash-h)
      if(!z.dash){z.speed=z.cruise;z.type=0}
    }
    if(!z.specialUsed && z.z>[-14,-15,-19,-13,-17][i]){
      z.specialUsed=true
      if(i===1){
        // Breakers lead a short shield charge before the wide swing.
        z.speed=Math.max(z.speed,3.5)
        z.steer=2.35
        return false
      }
      z.wind=[.42,0,.64,.85,.29][i]
      z.castTime=0
      z.aimX=Game.squadX
      z.aimZ=0
      z.vx=0
    }
    if(!(z.wind>0))return false
    z.wind-=h
    z.castTime+=h
    z.yaw=Math.atan2(z.aimX-z.x,z.aimZ-z.z)
    if(z.wind<=0){
      if(i===2){
        this.shot(z.x,1.9,z.z,z.aimX,z.aimZ,1.45,'ice',1.12,8)
        Sound.whoosh()
      }else if(i===3){
        // A carrier that gets close vents once. Shooting it first hurts only the horde.
        this.shot(z.x,1.6,z.z,z.aimX,0,1.3,'cinder',1.55,11)
        Sound.whoosh()
      }else{
        z.cruise=z.speed
        z.dash=i===4?2.1:1.7
        z.speed=i===4?5.5:5
        z.type=3
        z.steer=3.2
        z.side=z.x>0?-1:1
        Sound.groan(true,z.x/6)
      }
    }
    return true
  },
  shot(x,y,z,tx,tz,dur,kind,radius,damage){
    const r=Ents.throwRock(x,y,z,U.clamp(tx,-5.8,5.8),tz,dur,radius)
    r.kind=kind
    r.damage=Math.ceil(damage*Game.early())
    if(!this.styles){
      const style=(geo,color,emissive)=>[geo,new T.MeshStandardMaterial({color,emissive,roughness:.58,flatShading:true})]
      this.styles={
        ice:style(new T.OctahedronGeometry(.51),0xa5edff,0x338acc),
        anchor:style(new T.CylinderGeometry(.63,.63,1.16,8),0x8b6534,0x331600),
        cinder:style(Ents.rockGeo,0x9b2912,0xb22d04),
        pulse:style(new T.IcosahedronGeometry(.45),0xf6bcff,0xad28b4)
      }
    }
    const style=this.styles[kind]
    if(style)[r.m.geometry,r.m.material]=style
    if(kind==='ice')r.m.scale.y=1.9
    return r
  },
  volley(b,p){
    const i=Game.L.site, x=Game.squadX, sign=x>0?-1:1
    const hit=Math.min(32,15+Game.L.n*2),fast=b.enraged ? .15 : 0
    const fire=(tx,dur,kind,radius,power=1)=>this.shot(p.x,p.y,p.z,tx,0,dur-fast,kind,radius,Math.ceil(hit*power))
    b.round=(b.round||0)+1
    const alternate=b.round%2===0
    b.attackUntil=Game.t+2.45
    switch(i){
      case 0:
        // Skips along the bridge, then rebounds towards the opposite lane.
        fire(alternate?x+sign*2.6:x,1.65,'skip',1.55).bounce=alternate?-sign*2.6:sign*(b.enraged?3.4:2.6)
        break
      case 1:
        // Leave a safe middle between the drums.
        const center=U.clamp(x,-3,3)
        fire(alternate?x:center-2.65,1.45,'anchor',1.35,.8)
        fire(alternate?x+sign*3.1:center+2.65,alternate?2:1.45,'anchor',1.35,.8)
        break
      case 2:
        for(let j=-1;j<=1;j++)fire(U.clamp(x,-3.3,3.3)+j*2.4,1.35+.35*(1+(alternate?-j:j)),'ice',1.07,.56)
        break
      case 3:
        fire(x,1.6,'cinder',1.85,.8).eruption=alternate?sign*1.7:0
        break
      case 4:
        fire(x,1.24,'pulse',1.2,.55)
        b.burst=b.enraged?2:1
        b.nextShot=.55
        break
    }
    Sound.whoosh()
  },
  follow(b,h){
    if(!b.burst)return
    b.nextShot-=h
    if(b.nextShot>0)return
    b.nextShot=.55
    b.burst--
    this.shot(b.x,4,b.z,Game.squadX,0,1.16,'pulse',1.2,Math.min(18,8+Game.L.n))
    Sound.whoosh()
  },
  impact(r){
    if(r.bounce){
      this.shot(r.x1,.5,r.z1,r.x1+r.bounce,0,1.08,'rebound',1.35,Math.ceil(r.damage*.65))
    }
    if(r.eruption!==undefined){
      const vent=this.shot(r.x1,0,r.z1,r.x1+r.eruption,r.z1,1.55,'vent',2.45,r.damage)
      vent.m.visible=false
    }
    if(r.kind==='ice')FX.debris(r.x1,.5,r.z1,9,[0x7bddff,0xe0fdff],5,.18)
    else FX.explosion(r.x1,.6,r.z1,r.kind==='vent'?1.65:.9)
  }
}
