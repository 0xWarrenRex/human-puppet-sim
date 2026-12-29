import * as THREE from 'three';
import { LiquidSurface, arcDelta, coordinates } from './LiquidSurface.js';
import { DyeFilm, DYE_STEP } from './DyeFilm.js';
import { Beads, WetFilm, PourJet, MAX_DROPS } from './LiquidRender.js';

const vec = () => new THREE.Vector3();
const clamp = THREE.MathUtils.clamp;
const STEP = 1/90;
// Radii are fractions of leg length. Motion thresholds are relative to the
// material's standard bead so that small droplets can still slide and wick.
const RADIUS = [0.00265, 0.00245, 0.00305];
const PIN = 0.68;
const MOBILITY = [1, 0.8, 0.72];
const FILM = [160, 154, 148];
export const LIQUID_TYPES = ['water','red','milk','jade'];

// Surface flow in units of leg length. Each bead has a world-space centre
// and a material coordinate. The film remains in the knit after it moves.
export class StockingLiquid {
  constructor(system) {
    this.sys = system;
    this.drops = [];
    this.options = { type:'water', size:1, speed:1, viscosity:50, absorption:50, lifetime:16, rate:5, auto:false };
    this.source = { side:1, u:0.25 };
    this.pourTime=this.dyeDebt=0;
    this.debt=0;
    this.timer=0;
    this.serial=0;
    this.wasPulled=false;
    this.length=1;
    this.bodyUniforms = { uInkPrint:{value:null}, uHasPrint:{value:0} };
    this.uniforms = { uDyeMap:{value:null}, uDye:{value:0}, uWetMap:{value:null}, uWet:{value:0}, uWetMinY:{value:system.info.minY} };
  }

  _prepareSurface() {
    const s=this.sys;
    if (this.surface?.geo!==s.mesh.geometry) this.surface=new LiquidSurface(s);
    s.mesh.updateWorldMatrix(true,false);
    this.length=s.info.legLen*s.mesh.matrixWorld.getMaxScaleOnAxis();
  }

  _prepare() {
    this._prepareSurface();
    if (!this.film) {
      this.film=new WetFilm();
      this.uniforms.uWetMap.value=this.film.map;
      this.beads=new Beads(this.sys);
    }
  }

  add(point,side,type=this.options.type,scale=1) {
    if (!Number.isFinite(scale) || scale<=0) return null;
    const {u,h}=coordinates(this.sys.info,point,side);
    if(type==='jade') {
      const hit=this._contact({u,h,side});
      if(!hit) return null;
      this.dye.stamp(hit,0.016*clamp(this.options.size*scale,0.32,2.4),1.6);
      this.source={u,side};
      return hit;
    }
    const d=this._spawn(u,h,side,type,scale);
    if (d) this.source={u,side};
    return d;
  }

  _prepareDye() {
    if(!this.dye) {
      this.dye=new DyeFilm();
      this.jet=new PourJet(this.sys);
      this.uniforms.uDyeMap.value=this.dye.map;
      this.hit={pos:vec(),normal:vec(),bind:vec(),du:vec(),dh:vec()};
    }
  }

  _contact(target) {
    this._prepareSurface();
    this._prepareDye();
    const d=Object.assign(this.hit,target);
    if(!this.surface.sample(d) || d.bind.y>this.sys.getCutY() || this.sys.isInHole(d.bind,d.side)) return null;
    d.circ=clamp(d.du.length()/this.length,0.18,0.9);
    return d;
  }

  aim(pick) {
    this.target=pick ? {...coordinates(this.sys.info,pick.bind,pick.side),side:pick.side} : null;
    if(this.target) this.source={u:this.target.u,side:pick.side};
  }

  _updateDye(dt,drag) {
    const {options:o,sys}=this;
    const pouring=o.type==='jade' && (o.auto || this.target);
    if(!pouring && !this.dye?.active && !this.jet?.mesh.visible) return;
    this._prepareDye();
    if(!pouring) this.jet.mesh.visible=false;
    this.dyeDebt+=dt;
    if(this.dyeDebt+1e-9<DYE_STEP) return;
    this.dye.updateMask(sys);
    let hit=null;
    while(this.dyeDebt+1e-9>=DYE_STEP) {
      this.dyeDebt-=DYE_STEP;
      if(pouring && this.target) hit=this._contact(this.target);
      else if(pouring) {
        const {info}=sys;
        this.pourTime+=DYE_STEP;
        const t=this.pourTime;
        const h=Math.min(0.72,(sys.getCutY()-info.minY)/info.legLen-0.085);
        const sweep=0.008+0.057*Math.max(0,Math.sin((t-2.1)*1.35));
        hit=this._contact({h:h+0.007*Math.sin(3*t),side:this.source.side,
          u:this.source.u+sweep*Math.sin(3.25*t)});
      }
      this.dye.advance(o,hit,drag);
    }
    this.jet.draw(hit,this.length,o.size);
    this.uniforms.uDye.value=this.dye.active ? 1 : 0;
  }

  _spawn(u,h,side,type,scale) {
    const kind=LIQUID_TYPES.indexOf(type);
    if (kind<0 || kind>=RADIUS.length || h>=1 || h<=0 || !Number.isFinite(u+h+scale) || this.drops.length>=MAX_DROPS) return null;
    this._prepare();
    const seed=++this.serial*2.39996;
    const base=RADIUS[kind];
    const r=base*clamp(this.options.size*scale,0.32,2.4)*(1+0.105*Math.cos(seed));
    const d={u,h,side,kind,r,base,seed,runoff:0,age:0,speed:0,free:false,slide:0,
      pos:vec(),normal:vec(),bind:vec(),du:vec(),dh:vec(),anchor:vec(),velocity:vec()};
    if (!this.surface.sample(d) || d.bind.y>this.sys.getCutY() || this.sys.isInHole(d.bind,side)) return null;
    d.circ=clamp(d.du.length()/this.length,0.18,0.9);
    this.drops.push(d);
    return d;
  }

  _rain() {
    const {u,side}=this.source, {info}=this.sys;
    const h=Math.min(0.94,(this.sys.getCutY()-info.minY)/info.legLen-0.03);
    const t=(this.serial+1)*2.39996;
    const d=this._spawn(u+Math.sin(t)*0.080+0.018*Math.cos(t*1.61),h-0.02*Math.cos(t),side,this.options.type,0.98+0.21*Math.sin(t*2.73));
    if (d) {
      d.flight=0.16;
      d.speed=0.21;
    }
  }

  _detach(d) {
    d.tether=false;
    d.free=true;
    d.age=0;
    d.anchor.copy(d.pos);
    d.velocity.copy(d.normal).multiplyScalar(0.065*this.length);
    d.velocity.y-=d.speed*this.length;
  }

  _advance(d,dt,drag,thickness) {
    const s=this.sys, L=this.length;
    d.age+=dt;
    if (d.free) {
      d.velocity.y-=9.81*dt;
      d.pos.addScaledVector(d.velocity,dt);
      return d.age<0.85;
    }
    const u=d.u, h=d.h;
    if (!this.surface.sample(d) || d.bind.y>s.getCutY()) return false;
    if (d.flight>0) {
      d.flight=Math.max(0,d.flight-dt);
      if (d.flight>0) return true;
      d.speed=(0.07+0.105*d.r/d.base)/drag;
    }
    if (s.isInHole(d.bind,d.side) || d.bind.y<s.info.footY) {
      this._detach(d);
      return true;
    }
    // Solve the tangent metric for gravity projected onto this deformed
    // triangle. This keeps the slide vertical even along a tilted leg axis.
    const U=d.du, H=d.dh;
    const a=U.lengthSq(), b=U.dot(H), c=H.lengthSq();
    const det=a*c-b*b;
    if (det<1e-10*L**4) return false;
    const gu=(H.y*b-U.y*c)*L/det, gh=(U.y*b-H.y*a)*L/det;
    // Local variation in yarn grip arrests a small bead, while a larger
    // one can carry on through the same patch. Keep the field in bind space.
    const weave = 2*Math.PI*u;
    const track = 7*Math.sin(5*weave)+2*Math.cos(11*weave);
    const grip = 0.5 + 0.5*Math.sin(97*h + track);
    const ease=clamp((d.r/d.base-PIN-0.17*grip)/0.56,0,1.45);
    const pulse=Math.sin(d.seed+d.age*4.2+18*h);
    // Alternating stick and slip is most visible for small, slow water beads.
    const slip=THREE.MathUtils.smoothstep(ease+0.19*pulse,0.015,0.38);
    const target=MOBILITY[d.kind]*0.225*ease*slip*(0.82+0.34*pulse)*this.options.speed/drag;
    d.speed+=(target-d.speed)*(1-Math.exp(-dt*drag*(target<d.speed ? 12 : 7)));
    const drift=0.07*Math.sin(53*h+track)+0.054*Math.cos(126*h-d.seed);
    d.slide+=(clamp(gu,-2.5,2.5)+drift/d.circ-d.slide)*(1-Math.exp(-dt*13));
    const du=d.slide*d.speed*dt, dh=clamp(gh,-1.3,1.3)*d.speed*dt;
    d.u+=du;
    d.u-=Math.floor(d.u);
    d.h+=dh;
    const dist=Math.hypot(du*d.circ,dh);
    if (dist>1e-7 && d.r>PIN*d.base) {
      const contour=s.cloth._sampleLegRadius(d.side>0 ? 1 : 0,d.bind.y,d.u*Math.PI*2);
      d.circ+=(clamp(2*Math.PI*contour/s.info.legLen,0.18,0.9)-d.circ)*dt*14;
      const width=d.r*(d.kind===0 ? 0.65 : 0.46)*(0.93+0.15*Math.sin(104*h+d.seed)+0.08*Math.cos(224*h-track));
      const flow=clamp(d.speed*drag*9,0,1);
      const uptake=clamp(this.options.absorption/50,0,2);
      const deposit=uptake*FILM[d.kind]*(0.45+0.55*flow)*(1+0.35*thickness);
      this.film.stroke(d,u,h,width*(1+0.15*thickness),Math.min(255,deposit+uptake*d.runoff));
      d.runoff*=Math.exp(-dist*40);
      d.r-=dist*uptake*d.base*(d.kind===0 ? 0.63 : 0.39);
    }
    d.r-=dt*d.base*0.012;
    return d.r>d.base*0.24 && d.age<35;
  }

  _merge() {
    const ds=this.drops;
    for (let i=0; i<ds.length; i++) {
      const a=ds[i];
      if (a.free || a.flight>0) continue;
      for (let j=ds.length-1; j>i; j--) {
        const b=ds[j];
        if (b.free || b.flight>0 || a.kind!==b.kind || a.side!==b.side) continue;
        const du=arcDelta(b.u-a.u), dh=b.h-a.h;
        if (Math.hypot(du*a.circ,dh)>0.93*(a.r+b.r)) continue;
        const volume=a.r**3+b.r**3, w=b.r**3/volume;
        a.u+=du*w;
        a.u-=Math.floor(a.u);
        a.h+=dh*w;
        // Limit the footprint of a merged drop. Excess liquid drains
        // into the wake instead of making a progressively larger sphere.
        const limit=Math.max(a.r,b.r,1.32*a.base);
        const spill=Math.max(0,volume-limit**3);
        a.runoff=Math.min(80,a.runoff+b.runoff+70*spill/a.base**3);
        a.r=Math.min(limit,Math.cbrt(volume));
        a.age=Math.min(a.age,b.age);
        a.speed=Math.max(a.speed,b.speed);
        ds.splice(j,1);
      }
    }
  }

  update(dt) {
    dt=clamp(dt,0,0.1);
    // Relative viscosity: the midpoint preserves the original material response.
    // Viscous drag acts only in contact, never on the free-flight gravity step.
    const thickness=clamp((this.options.viscosity-50)/50,-1,1);
    const drag=2**(thickness*(thickness>0 ? 2 : 1));
    const rain=this.options.auto && this.options.type!=='jade';
    this.dye?.dryContact(dt,this.options.lifetime);
    this.bodyUniforms.uInkPrint.value=this.dye?.contact ?? null;
    this.bodyUniforms.uHasPrint.value=this.dye?.marks?.size ? 1 : 0;
    this._updateDye(dt,drag);
    if (!rain && !this.drops.length && !this.film?.active.size && !this.film?.contacts.length) return;
    this._prepare();
    // The film moves with the knit. When a stretched patch snaps back,
    // loose beads on the lifted section keep their momentum.
    if (this.wasPulled && !this.sys.cloth.grab) {
      let thickest=null;
      for (const d of this.drops) {
        if (d.free || d.flight>0 || d.r<d.base*0.70 || d.lift<=this.sys.info.legLen*0.067) continue;
        this._detach(d);
        // A viscous bridge can survive on the largest bead. Smaller ones pinch off immediately.
        const cohesive=thickness>0.4 || (d.kind===2 && thickness>-0.6);
        if (cohesive && (!thickest || d.r>thickest.r)) thickest=d;
      }
      if (thickest) thickest.tether=true;
    }
    this.wasPulled=!!this.sys.cloth.grab;
    this.debt+=dt;
    while (this.debt+1e-10>=STEP) {
      this.debt-=STEP;
      if (rain && (this.timer-=STEP)<=0) {
        this._rain();
        this.timer=1/this.options.rate;
      }
      for (let i=this.drops.length-1;i>=0;i--) {
        if (!this._advance(this.drops[i],STEP,drag,thickness)) this.drops.splice(i,1);
      }
      this._merge();
    }
    for (const d of this.drops) {
      if (d.free) {
        // Follow the recoiling contact point only until the neck breaks.
        if (d.tether) {
          d.bridgeLife=0.16+0.12*thickness;
          if (d.age>=d.bridgeLife || this.sys.isInHole(d.bind,d.side)) {
            d.tether=false;
            continue;
          }
          const falling=d.pos;
          d.pos=d.anchor;
          if (!this.surface.sample(d) || d.anchor.distanceTo(falling)>(0.23+0.17*thickness)*this.length) d.tether=false;
          d.pos=falling;
        }
        continue;
      }
      if (!this.surface.sample(d)) continue;
      if (d.flight>0) {
        // Aim a short ballistic arc at the current surface, including a
        // moving cuff. At t=0 the bead is exactly at its contact point.
        d.pos.addScaledVector(d.normal,0.31*d.flight*this.length);
        d.pos.y+=4.905*(0.16**2-(0.16-d.flight)**2);
      }
    }
    this.film.update(dt,this.options.lifetime,this.drops);
    this.uniforms.uWet.value=this.film.active.size || this.film.contacts.length ? 1 : 0;
    this.beads.draw(this.drops,this.length,drag,thickness);
  }

  clear() {
    this.drops.length=0;
    this.debt=this.timer=0;
    this.wasPulled=false;
    this.options.auto=false;
    this.target=null;
    this.pourTime=this.dyeDebt=0;
    this.dye?.clear();
    this.bodyUniforms.uHasPrint.value=0;
    this.uniforms.uDye.value=0;
    if(this.jet) this.jet.mesh.visible=false;
    this.uniforms.uWet.value=0;
    this.film?.clear();
    if (this.beads) this.beads.mesh.count=0;
  }

  dispose() {
    this.clear();
    this.film?.map.dispose();
    this.beads?.dispose();
    this.dye?.map.dispose();
    this.dye?.contact?.dispose();
    this.bodyUniforms.uInkPrint.value=null;
    this.jet?.dispose();
    this.jet=this.dye=null;
    this.uniforms.uDyeMap.value=null;
    this.surface=this.film=this.beads=null;
    this.uniforms.uWetMap.value=null;
  }
}
