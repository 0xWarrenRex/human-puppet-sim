import * as THREE from 'three';
import { coordinates } from './LiquidSurface.js';

// Two independent cylinders share one texture. R is mobile film thickness,
// G is dye held in the yarn. Never filter across the boundary between legs.
const W=256, H=512, N=W*H;
const wrap=x=>x&(W-1); // W is a power of two
const clamp=THREE.MathUtils.clamp;
export const DYE_STEP=1/60;
const lanes=Float32Array.from({length:W},(_,x)=>{
  const a=x*2*Math.PI/W;
  return 0.74+0.29*Math.sin(33*a)+0.16*Math.cos(53*a)+0.10*Math.sin(19*a);
});

export class DyeFilm {
  constructor() {
    this.free=new Float32Array(2*N);
    this.bound=new Float32Array(2*N);
    this.mask=new Uint8Array(2*N);
    this.map=new THREE.DataTexture(new Uint8Array(4*N),W,H*2,THREE.RGFormat);
    this.map.wrapS=THREE.RepeatWrapping;
    this.map.minFilter=this.map.magFilter=THREE.LinearFilter;
    this.bounds=[{lo:H,hi:-1},{lo:H,hi:-1}];
    this.serial=0;
  }

  get active() { return this.bounds.some(b=>b.hi>=b.lo); }

  clear() {
    for (const b of this.bounds) { b.lo=H; b.hi=-1; }
    this.free.fill(0);
    this.bound.fill(0);
    this.map.image.data.fill(0);
    this.contact?.image.data.fill(0);
    this.marks?.clear();
    this.fade=0;
    this.serial=0;
  }

  // At rupture, sample the old stain before the opening drains. Only
  // absorbed pigment can leave an imprint, anchored on the body surface.
  transfer(info,hole) {
    if(!this.active || hole.severed) return;
    const {side,center:p,r,aspect}=hole;
    const a=side>0?info.axisL:info.axisR;
    const radius=Math.hypot(p.x-a.x-a.y*p.y,p.z-a.z-a.w*p.y);
    const {u,h}=coordinates(info,p,side);
    const rx=Math.min(W/2,W*r*aspect/(2*Math.PI*radius)), ry=H*r/info.legLen;
    const base=side>0?N:0;
    for(let y=Math.max(0,Math.floor(h*H-ry));y<Math.min(H,h*H+ry);y++) {
      for(let x=Math.floor(u*W-rx);x<u*W+rx;x++) {
        const i=base+y*W+wrap(x);
        if(this.bound[i]<0.025) continue;
        const q=((x+0.5-u*W)/rx)**2+((y+0.5-h*H)/ry)**2;
        if(q>=1) continue;
        if(!this.contact) {
          this.contact=new THREE.DataTexture(new Uint8Array(2*N),W,H*2,THREE.RedFormat);
          this.contact.wrapS=THREE.RepeatWrapping;
          this.contact.minFilter=this.contact.magFilter=THREE.LinearFilter;
          this.marks=new Set();
          this.fade=0;
        }
        const data=this.contact.image.data;
        const noise=Math.sin(i*12.9898+0.31)*43758.5453;
        const speckle=0.67+0.30*(noise-Math.floor(noise));
        data[i]=Math.max(data[i],255*Math.min(1,this.bound[i]*1.7)*speckle*Math.min(1,(1-q)*2.5));
        this.marks.add(i);
      }
    }
    if(this.contact) this.contact.needsUpdate=true;
  }

  dryContact(dt,lifetime) {
    if(!this.marks?.size) return;
    this.fade+=dt*255/lifetime;
    if(this.fade<1) return;
    const step=Math.floor(this.fade), data=this.contact.image.data;
    this.fade-=step;
    for(const i of this.marks) {
      data[i]=Math.max(0,data[i]-step);
      if(!data[i]) this.marks.delete(i);
    }
    this.contact.needsUpdate=true;
  }

  stamp({u,h,side,circ},radius,amount) {
    const leg=side>0?1:0, b=this.bounds[leg];
    const cx=u*W-0.5, cy=h*H-0.5;
    const rx=radius*W/circ, ry=radius*H;
    const lo=Math.max(0,Math.ceil(cy-ry)), hi=Math.min(H-1,Math.floor(cy+ry));
    b.lo=Math.min(lo,b.lo);
    b.hi=Math.max(hi,b.hi);
    for (let y=lo;y<=hi;y++) {
      const q=1-((y-cy)/ry)**2;
      for (let x=Math.ceil(cx-rx);x<=cx+rx;x++) {
        const w=q-((x-cx)/rx)**2;
        if (w>0) this.free[leg*N+y*W+wrap(x)]+=amount*w;
      }
    }
  }

  // Drain through torn cores, including across the angular seam. Use the
  // same inner ellipse as StockingSystem.isInHole for the pickup test.
  updateMask(sys) {
    const {info}=sys;
    this.mask.fill(0);
    const row=y=>clamp(Math.floor(H*(y-info.minY)/info.legLen),0,H-1);
    for (const c of sys.cuts) {
      const start=c.side>0?N:0;
      this.mask.fill(1,start+W*row(c.low),start+W*(row(c.high)+1));
    }
    for (const hole of sys.holes) {
      if (!hole.ruptured) continue;
      const {side,center:p,r}=hole, a=side>0?info.axisL:info.axisR;
      const radius=Math.hypot(p.x-a.x-a.y*p.y,p.z-a.z-a.w*p.y);
      const {u,h}=coordinates(info,p,side);
      const rx=Math.min(W/2,W*r*0.58*0.72/(2*Math.PI*radius));
      const ry=H*r*0.85*0.72/info.legLen;
      for(let y=row(p.y-r);y<=row(p.y+r);y++) {
        const dx=rx*Math.sqrt(Math.max(0,1-((y+0.5-h*H)/ry)**2));
        for(let x=Math.ceil(u*W-dx-0.5);x<u*W+dx-0.5;x++)
          this.mask[(side>0?N:0)+y*W+wrap(x)]=1;
      }
    }
  }

  step(leg,options,drag) {
    const b=this.bounds[leg];
    if (b.lo>b.hi) return;
    const {free:f,bound:g,mask}=this;
    const absorption=clamp(options.absorption/100,0,1);
    const uptake=DYE_STEP*1.9*absorption;
    // A fully saturated texel dries within one lifetime after its last feed.
    const drying=DYE_STEP/options.lifetime;
    const travel=H*DYE_STEP*0.17*options.speed/drag;
    // Limit the distance of a substep so even the fastest thin streams
    // must pass through every row, including a one-row gap in the knit.
    const steps=Math.max(1,Math.ceil(travel*1.3));
    const wick=0.016*absorption;
    const lo=b.lo, hi=b.hi;
    for (let n=0;n<steps;n++) {
      const start=Math.max(0,lo-n);
      // Travel is downhill only. Read the lower rows first so a parcel
      // sent downhill cannot be advanced twice in the same substep.
      for (let y=start;y<=hi;y++) {
        const row=leg*N+y*W;
        const bend=0.135*Math.sin(y*0.071)+0.045*Math.cos(y*0.21);
        const phase=2.2*Math.sin(y*0.056)+0.58*Math.sin(y*0.119);
        const offset=Math.floor(phase), mix=phase-offset;
        for(let i=row;i<row+W;i++) {
          let m=f[i];
          if (mask[i]) { f[i]=g[i]=0; continue; }
          if(n===0) {
            const s=g[i];
            if (s+m<0.001) { g[i]=f[i]=0; continue; }
            const soak=Math.min(m,uptake*(1-s)*Math.min(1,6*m));
            g[i]=Math.max(0,s+soak-drying*Math.sqrt(s+soak)*2);
            m=f[i]=Math.max(0,m-soak-DYE_STEP*0.032);
          }
          if (m<=0) continue;
          const x=i-row;
          const lane=x+offset;
          const grip=lanes[wrap(lane)]*(1-mix)+lanes[wrap(lane+1)]*mix;
          const flow=m*(travel/steps)*grip*m/(0.39+m);
          f[i]=m-flow;
          if (y===0 || mask[i-W]) continue;
          // Lateral pressure in deep pools and varying grip across wales
          // split a single impact into winding, uneven streams.
          const drift=bend+0.32*(lanes[wrap(lane+1)]-lanes[wrap(lane-1)]);
          const spread=clamp(0.030*(m-2.3),0,0.15);
          const left=spread+Math.max(0,-drift), right=spread+Math.max(0,drift);
          f[i-W]+=flow*(1-left-right);
          f[row-W+wrap(x+1)]+=flow*right;
          f[row-W+wrap(x-1)]+=flow*left;
        }
      }
    }
    // Pairwise exchange keeps wicking local, even across u=0.
    if (wick>0) for(let y=lo;y<=Math.min(H-1,hi+1);y++) {
      const row=leg*N+y*W;
      for(let i=row;i<row+W;i++) {
        if(mask[i]) continue;
        const j=row+wrap(i+1);
        if(!mask[j]) {
          const d=(g[i]-g[j])*wick;
          g[i]-=d; g[j]+=d;
        }
        if(y>0 && !mask[i-W]) {
          const d=(g[i]-g[i-W])*wick*1.6;
          g[i]-=d; g[i-W]+=d;
        }
      }
    }
    b.lo=Math.max(0,lo-steps);
    b.hi=Math.min(H-1,b.hi+1);
  }

  advance(o,source,drag) {
    if(source) {
      const r=0.016*o.size;
      this.stamp(source,r,0.19*o.rate/5);
      if(++this.serial%7===1) {
        const angle=this.serial*2.39996, d=r*(1.32+0.45*Math.cos(angle*7.3));
        this.stamp({...source,u:source.u+d*Math.cos(angle)/source.circ,
          h:source.h+d*Math.sin(angle)},r*(0.145+0.05*Math.sin(angle*4)),0.56);
      }
    }
    this.step(0,o,drag);
    this.step(1,o,drag);
    // Trim dry rows on simulation ticks, independent of render cadence.
    const pixels=this.map.image.data;
    for(let leg=0;leg<2;leg++) {
      const b=this.bounds[leg], lo=b.lo, hi=b.hi;
      b.lo=H; b.hi=-1;
      for(let y=lo;y<=hi;y++) {
        const row=leg*N+y*W;
        let alive=false;
        for(let i=row;i<row+W;i++) {
          if(this.mask[i] || this.free[i]+this.bound[i]<0.001) this.free[i]=this.bound[i]=0;
          const m=this.free[i], s=this.bound[i];
          pixels[2*i]=255*m/(0.75+m);
          pixels[2*i+1]=255*s;
          if(m+s>=0.001) alive=true;
        }
        if(alive) { b.lo=Math.min(b.lo,y); b.hi=y; }
      }
    }
    this.map.needsUpdate=true;
  }
}
