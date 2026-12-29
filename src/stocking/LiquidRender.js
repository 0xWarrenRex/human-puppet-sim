import * as THREE from 'three';
import { arcDelta } from './LiquidSurface.js';

const W = 448, H = 1024;
export const MAX_DROPS = 96;

// Two stacked cylindrical maps. RGB store independent film thicknesses for
// water, red dye and milky fluid. Only touched texels need to dry.
export class WetFilm {
  constructor() {
    this.bytes = new Uint8Array(W * H * 2 * 4);
    this.active = new Set();
    this.contacts = [];
    this.map = new THREE.DataTexture(this.bytes,W,H*2);
    this.map.wrapS = THREE.RepeatWrapping;
    this.map.minFilter = this.map.magFilter = THREE.LinearFilter;
    this.elapsed = 0;
  }

  stroke(d, u, h, width, amount) {
    const dx = arcDelta(d.u-u)*W, dy = (d.h-h)*H;
    const rx = Math.max(1.1,width*W/d.circ), ry = Math.max(1.1,width*H);
    const steps = Math.max(1,Math.ceil(Math.hypot(dx/rx,dy/ry)*1.7));
    for (let i=0; i<=steps; i++) {
      const cx = u*W+dx*i/steps-0.5, cy = h*H+dy*i/steps-0.5;
      for (let y=Math.max(0,Math.ceil(cy-ry)); y<=Math.min(H-1,cy+ry); y++) {
        const yy = ((y-cy)/ry)**2;
        for (let x=Math.ceil(cx-rx); x<=cx+rx; x++) {
          const f = 1-yy-((x-cx)/rx)**2;
          if (f<=0) continue;
          const k = ((y+(d.side>0 ? H : 0))*W+(x+W)%W)*4+d.kind;
          const a = Math.round(amount*f*(1.6-0.6*f));
          if (a>this.bytes[k]) {
            this.bytes[k]=a;
            this.active.add(k);
            this.dirty=true;
          }
        }
      }
    }
  }

  // Alpha holds a transient meniscus shadow, independent of the drying film.
  update(dt, lifetime, drops) {
    for (const k of this.contacts) this.bytes[k]=0;
    this.dirty ||= !!this.contacts.length;
    this.contacts.length=0;
    for (const d of drops) {
      if (d.free || d.flight>0) continue;
      const x0=d.u*W-0.5, y0=d.h*H-0.5-d.r*H*0.28;
      const rx=d.r*W*1.42/d.circ, ry=d.r*H*(1.55+d.speed);
      for (let y=Math.max(0,Math.ceil(y0-ry)); y<=Math.min(H-1,y0+ry); y++) {
        const yy=((y-y0)/ry)**2;
        for (let x=Math.ceil(x0-rx); x<=x0+rx; x++) {
          const q=yy+((x-x0)/rx)**2;
          if (q>=1) continue;
          const k=((y+(d.side>0 ? H : 0))*W+(x+W)%W)*4+3;
          this.bytes[k]=Math.max(this.bytes[k],Math.round(255*(1-q)));
          this.contacts.push(k);
        }
      }
    }
    this.dirty ||= !!this.contacts.length;
    this.elapsed+=dt;
    const dry = Math.floor(this.elapsed*255/lifetime);
    if (dry>=3) {
      this.elapsed=0;
      for (const k of this.active) {
        if (this.bytes[k]<=dry) this.active.delete(k);
        this.bytes[k]=Math.max(0,this.bytes[k]-dry);
        this.dirty=true;
      }
    }
    if (this.dirty) this.map.needsUpdate=true;
    this.dirty=false;
  }

  clear() {
    this.bytes.fill(0);
    this.active.clear();
    this.contacts.length=0;
    this.elapsed=0;
    this.dirty=true;
  }
}

// Rounded leading edge, narrowing tail. Normals include the derivative of
// the taper and the inverse scale of each instance's ellipsoid.
const vertexShader = /* glsl */ `
attribute vec2 liquid;
varying float kind;
varying vec3 normalW, world;
void main() {
  kind = liquid.x;
  float t = liquid.y<0.0 ? 0.48 : liquid.y;
  float y = position.y;
  float width = 1.0 - t * (0.5*y + 0.5)*(0.5*y + 0.5);
  vec3 p = position * vec3(width,1.0,width);
  vec3 n = vec3(position.x, y*width + t*0.5*(1.0+y)*(1.0-y*y),position.z);
  mat4 transform = modelMatrix * instanceMatrix;
  normalW = normalize(transpose(inverse(mat3(transform))) * n);
  world = (transform * vec4(p,1.0)).xyz;
  if (liquid.y<0.0) world.y += liquid.y * (1.0-y*y);
  gl_Position = projectionMatrix * viewMatrix * vec4(world,1.0);
}`;

const fragmentShader = /* glsl */ `
varying float kind;
varying vec3 normalW, world;
uniform vec3 uKeyDir, uRimColor;
void main() {
  vec3 N = normalize(normalW), V = normalize(cameraPosition-world);
  vec3 R = reflect(-V,N);
  float nv = clamp(dot(N,V),0.0,1.0);
  float edge = pow(1.0-nv,3.5);
  float red = step(0.5,kind)*(1.0-step(1.5,kind));
  float milk = step(1.5,kind);
  float diffuse = max(0.0,0.45+0.55*dot(N,normalize(uKeyDir)));
  vec3 tint = mix(vec3(0.039,0.031,0.036),vec3(0.096,0.0018,0.0006),red);
  tint = mix(tint,vec3(0.51,0.49,0.45),milk);
  vec3 c = tint * (0.44+diffuse*0.56);
  // The dark refracted centre stays transparent. Softbox, rim strip and
  // lower caustic move independently over the surface as the camera orbits.
  vec3 K = normalize(normalize(uKeyDir)+V*0.30+vec3(-0.56,0.09,0.0));
  float spot = pow(max(dot(R,K),0.0),8.0);
  spot = max(spot,pow(max(dot(R,normalize(K+vec3(-0.26,0.0,0.0))),0.0),18.0));
  float strip = smoothstep(0.70,0.96,R.x)*(1.0-smoothstep(0.14,0.85,abs(R.y)));
  float focus = pow(max(0.0,dot(N,normalize(V*0.72-vec3(-0.25,0.86,0.0)))),12.0);
  float gloss = 1.0-0.82*milk-0.82*red;
  c += gloss*(vec3(0.75,0.72,0.67)*smoothstep(0.12,0.63,spot)
       + strip*(vec3(0.07,0.22,0.30)+0.12*uRimColor)
       + focus*mix(vec3(0.17,0.12,0.095),vec3(0.55,0.022,0.0),red));
  c += vec3(0.08,0.14,0.21)*edge + (1.0-red)*0.035*pow(max(0.0,R.y),2.0);
  float opacity = 0.23+0.42*(1.0-nv)+0.68*red+0.48*milk+spot+0.42*strip;
  gl_FragColor = vec4(c,clamp(opacity,0.0,1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Beads {
  constructor(system) {
    const geometry = new THREE.SphereGeometry(1,20,16);
    this.params = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DROPS*4),2);
    geometry.setAttribute('liquid',this.params);
    const {uKeyDir,uRimColor} = system.uniforms;
    const material = new THREE.ShaderMaterial({
      uniforms: {uKeyDir,uRimColor},vertexShader,fragmentShader,transparent:true,depthWrite:false,
    });
    this.mesh = new THREE.InstancedMesh(geometry,material,MAX_DROPS*2);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count=0;
    this.mesh.renderOrder=5;
    this.mesh.frustumCulled=false;
    this.mesh.name='Surface droplets';
    system.mesh.add(this.mesh);
    this.inverse = new THREE.Matrix4();
    this.m = new THREE.Matrix4();
    this.x = new THREE.Vector3();
    this.y = new THREE.Vector3();
    this.z = new THREE.Vector3();
    this.p = new THREE.Vector3();
  }

  draw(drops, length, drag, thickness) {
    const mesh=this.mesh;
    this.inverse.copy(mesh.parent.matrixWorld).invert();
    let i=0;
    for (const d of drops) {
      const r = d.r*length;
      // A viscous neck elongates as the liquid slides. The bead radius
      // stays independent of the viscosity setting.
      const flow = Math.min(1,d.speed*drag*4*(1+0.45*thickness));
      const p=this.p.copy(d.pos);
      const x=this.x, y=this.y, z=this.z;
      if (d.free || d.flight>0) {
        x.set(r,0,0); y.set(0,1.6*r,0); z.set(0,0,r);
      } else {
        z.copy(d.normal);
        x.crossVectors(THREE.Object3D.DEFAULT_UP,z);
        if (x.lengthSq()<1e-6) x.copy(d.du);
        x.normalize();
        y.crossVectors(z,x).multiplyScalar(r*(1.21+flow*(d.kind===0 ? 0.43 : 1.18)));
        p.addScaledVector(z,r*0.15);
        x.multiplyScalar(r); z.multiplyScalar(r*0.72);
      }
      this.m.makeBasis(x,y,z).setPosition(p).premultiply(this.inverse);
      mesh.setMatrixAt(i,this.m);
      this.params.setXY(i++,d.kind,d.free || d.flight>0 ? 0.65 : 0.16+(d.kind===0 ? 0.38 : 0.76)*flow);
      if (d.tether && d.age>0.001) {
        const w=r*(0.15+0.09*thickness)*(1-d.age/d.bridgeLife);
        y.subVectors(d.anchor,p).multiplyScalar(0.52);
        if (y.lengthSq()<1e-10) continue;
        x.set(0,0,1);
        if (Math.abs(y.z)>0.9*y.length()) x.set(1,0,0);
        x.cross(y).setLength(w);
        z.crossVectors(x,y).setLength(w);
        p.lerp(d.anchor,0.5);
        this.m.makeBasis(x,y,z).setPosition(p).premultiply(this.inverse);
        mesh.setMatrixAt(i,this.m);
        this.params.setXY(i++,d.kind,-Math.min(0.023*length,1.1*d.age*d.age));
      }
    }
    mesh.count=i;
    mesh.instanceMatrix.needsUpdate=true;
    this.params.needsUpdate=true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}

// A short falling filament. Keep the contact end on the deformed triangle
// and the upper end outside the stocking, including on the back of the leg.
export class PourJet {
  constructor(system) {
    const curve=new THREE.QuadraticBezierCurve3(new THREE.Vector3(),
      new THREE.Vector3(0.035,0.093,0.050),new THREE.Vector3(0.16,0.19,0.21));
    const segments=24, sides=12;
    const geometry=new THREE.TubeGeometry(curve,segments,0.0021,sides,false);
    this.offsets=geometry.attributes.position.array.slice();
    this.centers=geometry.attributes.position.clone();
    for(let i=0;i<this.centers.count;i++) {
      const p=curve.getPointAt(Math.floor(i/(sides+1))/segments);
      this.centers.setXYZ(i,p.x,p.y,p.z);
      this.offsets[3*i]-=p.x;
      this.offsets[3*i+1]-=p.y;
      this.offsets[3*i+2]-=p.z;
    }
    const material=new THREE.MeshPhysicalMaterial({color:0x023523,roughness:0.16,
      clearcoat:1,clearcoatRoughness:0.09,transparent:true,depthWrite:false});
    this.mesh=new THREE.Mesh(geometry,material);
    this.mesh.matrixAutoUpdate=false;
    this.mesh.renderOrder=6;
    this.mesh.visible=false;
    system.mesh.add(this.mesh);
    this.local=new THREE.Matrix4();
    this.scale=new THREE.Vector3();
  }

  draw(hit,length,size) {
    const mesh=this.mesh;
    mesh.visible=!!hit;
    if(!hit) return;
    if(size!==this.size) {
      const pos=mesh.geometry.attributes.position;
      for(let i=0;i<pos.array.length;i++) pos.array[i]=this.centers.array[i]+size*this.offsets[i];
      pos.needsUpdate=true;
      this.size=size;
    }
    const angle=Math.atan2(hit.normal.x,hit.normal.z);
    this.local.makeRotationY(angle);
    this.local.scale(this.scale.setScalar(length));
    this.local.setPosition(hit.pos);
    mesh.matrix.copy(mesh.parent.matrixWorld).invert().multiply(this.local);
    mesh.matrixWorldNeedsUpdate=true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
