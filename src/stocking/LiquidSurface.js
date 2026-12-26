import * as THREE from 'three';

const TAU = 2 * Math.PI;
const wrap = x => x - Math.floor(x);
export const arcDelta = x => x - Math.round(x);
const NX = 64, NY = 96;
const cell = (x, y, side) => ((side > 0 ? NY : 0) + y) * NX + ((x % NX + NX) % NX);

export function coordinates(info, p, side) {
  const a = side > 0 ? info.axisL : info.axisR;
  return {
    u: wrap(Math.atan2(p.z - a.z - a.w*p.y, p.x - a.x - a.y*p.y) / TAU),
    h: (p.y - info.minY) / info.legLen,
  };
}

// Index the bind-space triangles once. Re-evaluate just the three vertices
// under each bead after cloth displacement and skinning, even at the UV seam.
export class LiquidSurface {
  constructor(system) {
    this.sys = system;
    const geo = this.geo = system.mesh.geometry;
    const { position, aSide } = geo.attributes;
    const idx = system.cloth.fullIndex || geo.index.array;
    const tmp = new THREE.Vector3();
    const uv = Array.from({ length: position.count }, (_, i) =>
      coordinates(system.info, tmp.fromBufferAttribute(position, i), aSide.getX(i)));
    this.cells = [];
    for (let k = 0; k < idx.length; k += 3) {
      const i = idx[k], j = idx[k+1], l = idx[k+2], side = aSide.getX(i);
      if (!side || side !== aSide.getX(j) || side !== aSide.getX(l)) continue;
      const { u, h } = uv[i];
      const du = arcDelta(uv[j].u-u), dv = arcDelta(uv[l].u-u);
      const dh = uv[j].h-h, dk = uv[l].h-h;
      const det = du*dk - dv*dh;
      if (Math.abs(det) < 1e-10 || Math.max(Math.abs(du), Math.abs(dv)) > 0.24) continue;
      const t = { i,j,l,u,h,du,dv,dh,dk,det };
      const x0 = Math.floor((u+Math.min(0,du,dv))*NX), x1 = Math.floor((u+Math.max(0,du,dv))*NX);
      const y0 = Math.max(0,Math.floor((h+Math.min(0,dh,dk))*NY));
      const y1 = Math.min(NY-1,Math.floor((h+Math.max(0,dh,dk))*NY));
      for (let y=y0; y<=y1; y++) for (let x=x0; x<=x1; x++) {
        (this.cells[cell(x,y,side)] ??= []).push(t);
      }
    }
    this.n = new THREE.Vector3();
    this.a = new THREE.Vector3();
    this.b = new THREE.Vector3();
    this.c = new THREE.Vector3();
  }

  vertex(i, v) {
    const { mesh, uniforms: U } = this.sys;
    const g = this.geo.attributes;
    v.fromBufferAttribute(g.position,i);
    const normal = this.n.fromBufferAttribute(g.normal,i);
    const lift = Math.min(1, g.aLift.getX(i)*3.5);
    let offset = U.uOffset.value * (1-0.35*lift);
    // Mirror the contact displacements in the stocking vertex shader.
    if (U.uPressDepth.value > 0) {
      const q = -v.distanceToSquared(U.uPressCenter.value) / U.uPressRadius.value**2;
      offset += (0.26*Math.exp(q/4.2)-Math.exp(q))*U.uPressDepth.value *
        THREE.MathUtils.smoothstep(normal.dot(U.uPressNormal.value),-0.05,0.55);
    }
    if (U.uBand.value && g.aIsLeg.getX(i)) {
      const q = (v.y-U.uCutY.value)/Math.max(U.uBandWidth.value*0.42,0.004);
      offset += (0.42*Math.exp(-(((q-0.65)/1.15)**2))-Math.exp(-((q+0.55)**2))) * U.uWeltIndent.value;
    }
    v.addScaledVector(normal,offset).add(this.n.fromBufferAttribute(g.aClothDisp,i));
    if (mesh.isSkinnedMesh) mesh.applyBoneTransform(i,v);
    return v.applyMatrix4(mesh.matrixWorld);
  }

  sample(d) {
    const list = this.cells[cell(Math.floor(wrap(d.u)*NX), Math.floor(d.h*NY), d.side)];
    if (!list || d.h <= 0 || d.h >= 1) return false;
    for (const t of list) {
      const x = arcDelta(d.u-t.u), y = d.h-t.h;
      const j = (x*t.dk-y*t.dv)/t.det, k = (y*t.du-x*t.dh)/t.det;
      if (Math.min(j,k,1-j-k) < -0.0001) continue;
      const p = this.geo.attributes.position;
      d.bind.fromBufferAttribute(p,t.i).multiplyScalar(1-j-k)
        .addScaledVector(this.b.fromBufferAttribute(p,t.j),j)
        .addScaledVector(this.c.fromBufferAttribute(p,t.l),k);
      const disp = this.geo.attributes.aClothDisp;
      d.lift = this.a.fromBufferAttribute(disp,t.i).multiplyScalar(1-j-k)
        .addScaledVector(this.b.fromBufferAttribute(disp,t.j),j)
        .addScaledVector(this.c.fromBufferAttribute(disp,t.l),k).length();
      const A = this.vertex(t.i,this.a);
      const B = this.vertex(t.j,this.b).sub(A), C = this.vertex(t.l,this.c).sub(A);
      d.pos.copy(A).addScaledVector(B,j).addScaledVector(C,k);
      d.du.copy(B).multiplyScalar(t.dk).addScaledVector(C,-t.dh).divideScalar(t.det);
      d.dh.copy(C).multiplyScalar(t.du).addScaledVector(B,-t.dv).divideScalar(t.det);
      d.normal.crossVectors(d.dh,d.du).normalize();
      return true;
    }
    return false;
  }
}
