import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { StockingSystem } from '../src/stocking/index.js';
import { MAX_DROPS } from '../src/stocking/LiquidRender.js';

const body = new THREE.Mesh(mergeGeometries([-1,1].map(side =>
  new THREE.CylinderGeometry(0.055,0.04,1,40,72,true).translate(side*0.075,0.5,0)
)),new THREE.MeshStandardMaterial());
new THREE.Group().add(body);
const s=new StockingSystem(body,{subdivision:1});
const l=s.liquid;
const defaults={...l.options};
const tick=(n,hz=60)=>{for(let i=0;i<n;i++) s.update(1/hz,i/hz)};
const position=(side=1,angle=0,h=0.68)=>{
  const y=s.info.minY+h*s.info.legLen;
  const a=side>0?s.info.axisL:s.info.axisR;
  return new THREE.Vector3(a.x+a.y*y+0.045*Math.cos(angle),y,a.z+a.w*y+0.045*Math.sin(angle));
};
test.beforeEach(()=>{
  s.clearHoles();
  s.cloth.reset();
  l.clear();
  l.serial=0;
  Object.assign(l.options,defaults);
});
test.after(()=>s.dispose());

test('a drop flows downhill at equivalent speed at 30, 60 and 120 Hz',()=>{
  const heights=[];
  for(const hz of [30,60,120]){
    l.clear();
    l.serial=0;
    const d=l.add(position(),1);
    const top=d.pos.y;
    tick(hz,hz);
    assert.ok(d.pos.y<top && !d.free && l.film.active.size);
    heights.push(d.h);
  }
  assert.ok(Math.max(...heights)-Math.min(...heights)<1e-6);
});

test('water crosses the angular seam and coalesces without crossing legs or dye channels',()=>{
  const a=l.add(position(1,0.003),1);
  const b=l.add(position(1,-0.003),1);
  const other=l.add(position(-1),-1);
  const dye=l.add(position(1),1,'red');
  const vol=a.r**3+b.r**3;
  tick(1);
  assert.equal(l.drops.length,3);
  assert.ok(l.drops.includes(other) && l.drops.includes(dye));
  assert.ok(Math.abs(a.r**3-vol)<1e-9);
});

test('the two film maps are isolated, periodic and dry independently of holes',()=>{
  l.add(position(),1,'milk',1.2);
  tick(3);
  const f=l.film;
  const {width,height}=f.map.image;
  assert.ok(f.active.size);
  const pixels=[...f.active];
  assert.ok(pixels.every(k=>k>=width*height*2 && k%4===2));
  for (const x of [0,width-1]) assert.ok(pixels.some(k=>Math.floor(k/4)%width===x));
  s.clearHoles();
  assert.equal(l.drops.length,1);
  l.drops.length=0;
  l.options.lifetime=3;
  tick(240);
  assert.equal(f.active.size,0);
  assert.equal(s.uniforms.uWet.value,0);
  assert.equal(l.beads.mesh.count,0);
});

test('opening a tear releases the bead and blocks deposits in the gap',()=>{
  const d=l.add(position(),1);
  const center=d.bind.clone();
  s.addHole(center,1,s.info.legLen*0.15);
  tick(2);
  assert.equal(d.free,true);
  assert.equal(l.add(center,1),null);
  const h=d.pos.y;
  tick(4);
  assert.ok(d.pos.y<h);
  tick(60);
  assert.equal(l.drops.length,0);
});

test('limits, mesh rebuild and clearing a running emitter leave no stale instances',()=>{
  for(let i=0;i<MAX_DROPS+8;i++) l.add(position(),1);
  assert.equal(l.drops.length,MAX_DROPS);
  tick(1);
  s.setSubdivision(2);
  l.options.auto=true;
  tick(30);
  assert.equal(l.surface.geo,s.mesh.geometry);
  assert.ok(l.beads.mesh.count>0);
  l.clear();
  tick(60);
  assert.deepEqual([l.drops.length,l.beads.mesh.count,l.film.active.size,l.options.auto],[0,0,0,false]);
});

test('overhead drops land before wetting the fabric and stop when cleared',()=>{
  l.options.auto=true;
  tick(1);
  const d=l.drops[0], start=d.pos.y;
  assert.ok(d.flight>0);
  assert.equal(l.film.active.size,0);
  tick(10);
  assert.equal(d.flight,0);
  assert.ok(d.pos.y<start && l.film.active.size>0);
  l.clear();
  tick(30);
  assert.equal(l.drops.length,0);
});

test('snap-back sheds lifted beads and leaves at most one short-lived viscous bridge',()=>{
  const center=position();
  l.add(center,1,'milk',1.25);
  l.add(position(1,0.18),1,'water',1.2);
  assert.ok(s.cloth.beginGrab(center,new THREE.Vector3(1,0,0),1,s.getCutY()));
  s.cloth.setGrabTarget(new THREE.Vector3(0.19*s.info.legLen,0,0));
  l.options.speed=0.2;
  tick(18);
  s.cloth.releaseGrab(1);
  tick(1);
  assert.ok(l.drops.some(d=>d.free));
  assert.ok(l.drops.filter(d=>d.tether).length<=1);
  assert.ok(l.drops.every(d=>!d.tether || d.kind===2));
  tick(14);
  assert.equal(l.beads.mesh.count,l.drops.length);
});

test('default droplets stay small even under a continuous feed at one point',()=>{
  for (const type of ['water','red','milk']) {
    l.clear();
    l.options.type=type;
    for(let n=0;n<30;n++) {
      const d=l.add(position(),1);
      assert.ok(d.r<0.0034 && d.r>0.002);
      tick(1);
    }
    // A sustained stream can leave several separated beads along the path.
    assert.ok(l.drops.every(d=>d.r<0.0041));
    const merged=l.drops.find(d=>d.runoff>0);
    assert.ok(merged);
    const start=merged.h;
    tick(30);
    assert.ok(merged.h<start-0.02 && l.film.active.size);
  }
});

test('a tiny bead pins, then runs when fed without leaving oversized drops',()=>{
  l.options.size=0.50;
  const d=l.add(position(),1);
  const original=d.h;
  tick(60);
  assert.equal(d.h,original);
  assert.equal(l.film.active.size,0);
  l.options.size=1;
  l.add(position(),1);
  tick(30);
  assert.equal(l.drops.length,1);
  assert.ok(d.h<original && d.r<0.0036 && l.film.active.size>0);
});

test('viscosity slows contact flow without changing the initial size of any liquid',()=>{
  assert.equal(l.options.viscosity,50);
  for(const type of ['water','red','milk']){
    const data=[10,50,90].map(viscosity=>{
      l.clear();
      l.serial=0;
      l.options.viscosity=viscosity;
      const d=l.add(position(),1,type,1.24);
      const radius=d.r, start=d.h;
      tick(50);
      return {radius, distance:start-d.h};
    });
    assert.equal(new Set(data.map(d=>d.radius)).size,1);
    const [thin,normal,thick]=data.map(d=>d.distance);
    assert.ok(thin>normal && normal>thick && thick>0, type);
  }
});

test('changing viscosity affects an existing bead and clear preserves the setting',()=>{
  const d=l.add(position(),1,'water',1.28);
  l.options.viscosity=100;
  tick(30);
  const slow=d.speed;
  l.options.viscosity=0;
  tick(15);
  assert.ok(d.speed>slow*2);
  l.clear();
  assert.equal(l.options.viscosity,0);
});

test('only a viscous drop forms a persistent filament on recoil',()=>{
  for(const viscosity of [0,100]){
    l.clear();
    s.cloth.reset();
    l.options.viscosity=viscosity;
    const p=position();
    const d=l.add(p,1,'milk',1.1);
    assert.ok(s.cloth.beginGrab(p,new THREE.Vector3(1,0,0),1,s.getCutY()));
    s.cloth.setGrabTarget(new THREE.Vector3(0.17*s.info.legLen,0,0));
    tick(12);
    s.cloth.releaseGrab(1);
    tick(3);
    assert.ok(d.free);
    assert.equal(d.tether,viscosity===100);
    const vy=d.velocity.y;
    tick(12);
    assert.ok(Math.abs(d.velocity.y-vy+9.81*0.2)<1e-6);
    tick(8);
    assert.equal(d.tether,false);
  }
});

test('jade wraps around a seam without staining the other leg, and clears with the beads',()=>{
  l.options.type='jade';
  const p=position(1,0);
  assert.ok(l.add(p,1));
  l.aim({bind:p,side:1});
  tick(12);
  const {width:w,height:h,data}=l.dye.map.image;
  const half=w*h;
  assert.equal(s.uniforms.uDye.value,1);
  assert.ok(l.jet.mesh.visible);
  assert.ok(!data.subarray(0,half).some(Boolean));
  for(const x of [0,w-1]) assert.ok(data.some((v,k)=>k>=half && k%(2*w)===2*x && v>0));
  l.aim(null);
  tick(2);
  assert.ok(!l.jet.mesh.visible && l.dye.active);
  l.options.type='water';
  assert.ok(l.add(position(),1));
  tick(2);
  assert.equal(l.drops.length,1);
  l.clear();
  assert.equal(s.uniforms.uDye.value,0);
  assert.ok(!l.dye.active && !data.some(Boolean) && !l.drops.length);
});

test('viscosity slows jade and absorption transfers mobile liquid into the knit',()=>{
  const run=(viscosity,absorption,hz=60)=>{
    l.clear();
    Object.assign(l.options,{type:'jade',viscosity,absorption});
    l.aim({bind:position(),side:1});
    for(let i=0;i<hz;i++) l.update(1/hz);
    const total=a=>a.reduce((sum,n)=>sum+n,0);
    return [l.dye.bounds[1].lo,total(l.dye.free),total(l.dye.bound)];
  };
  const thin=run(10,50), thick=run(90,50);
  assert.ok(thin[0]<thick[0]);
  const sealed=run(50,0), porous=run(50,100);
  assert.equal(sealed[2],0);
  assert.ok(porous[2]>0 && porous[1]<sealed[1]);
  assert.deepEqual(run(50,50,30),run(50,50,120));
});

test('jade cannot flow through a full cut or remain at the centre of a rupture',()=>{
  l.options.type='jade';
  const p=position();
  l.add(p,1);
  tick(6);
  s.addHole(p,1,s.info.legLen*0.065);
  tick(3);
  assert.equal(l.add(p,1),null);
  const film=l.dye;
  assert.ok(film.mask.some(Boolean));
  assert.ok(film.mask.every((blocked,i)=>!blocked || (!film.free[i] && !film.bound[i])));
  s.clearHoles();
  const y=position(1,0,0.64).y;
  s.cuts.push({side:1,low:y,high:y+0.001,done:true});
  Object.assign(l.options,{auto:true,speed:2.5,viscosity:0});
  for(let i=0;i<30;i++) l.update(1/60);
  assert.ok(film.active && film.bounds[1].lo>0.64*film.map.image.height/2);
});

test('new satin control resets with a preset, leaving knee folds opt-in',()=>{
  s.applyPreset('white');
  const white=s.uniforms.uSatin.value;
  assert.ok(white>0);
  s.setParams({satin:0});
  assert.equal(s.uniforms.uSatin.value,0);
  s.applyPreset('black');
  assert.ok(s.uniforms.uSatin.value<white);
  assert.equal(s.uniforms.uKneeWrinkle.value,0);
});

test('an automatic pour is deterministic across render rates and eventually dries',()=>{
  function pour(hz) {
    l.clear();
    Object.assign(l.options,{type:'jade',auto:true,lifetime:3});
    l.source={side:1,u:0.25};
    for(let i=0;i<hz;i++) l.update(1/hz);
    return l.dye.map.image.data.slice();
  }
  assert.deepEqual(pour(30),pour(120));
  l.options.auto=false;
  for(let i=0;i<360;i++) l.update(1/60);
  assert.ok(!l.dye.active && !s.uniforms.uDye.value && !l.jet.mesh.visible);
});

test('only absorbed dye leaves a temporary body imprint on rupture, even across u=0',()=>{
  const point=position(1,0);
  const pour=absorption=>{
    Object.assign(l.options,{type:'jade',absorption,lifetime:3});
    l.add(point,1);
    l.aim({bind:point,side:1});
    tick(24);
    l.aim(null);
    s.addHole(point,1,0.026*s.info.legLen);
    tick(2);
  };
  pour(0);
  assert.equal(l.bodyUniforms.uHasPrint.value,0);
  s.clearHoles();
  l.clear();
  pour(80);
  const dye=l.dye, {width:w,height:h}=dye.contact.image;
  assert.equal(l.bodyUniforms.uHasPrint.value,1);
  assert.ok([...dye.marks].every(i=>i>=w*h/2));
  for(const x of [0,w-1]) assert.ok([...dye.marks].some(i=>i%w===x));
  const original=dye.contact.image.data.slice();
  s.clearHoles();
  assert.ok(s.cloth.beginGrab(point,new THREE.Vector3(1,0,0),1,s.getCutY()));
  s.cloth.setGrabTarget(new THREE.Vector3(0.08,0,0));
  tick(12);
  // Marks can dry out during the pull. Each surviving texel must be in
  // the same place and fade by exactly 0.2 s / 3 s * 255.
  assert.ok(dye.marks.size);
  assert.ok(dye.contact.image.data.every((value,i)=>value===Math.max(0,original[i]-17)));
  s.cloth.releaseGrab();
  tick(180);
  assert.equal(dye.marks.size,0);
  assert.equal(l.bodyUniforms.uHasPrint.value,0);
  pour(100);
  l.clear();
  assert.ok(!dye.marks.size && !dye.contact.image.data.some(Boolean));
  assert.equal(l.bodyUniforms.uHasPrint.value,0);
});
