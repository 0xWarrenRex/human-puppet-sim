import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STOCKING_CATALOG, StockingInteraction, StockingSystem } from '../src/stocking/index.js';
import { HOLE_TEXELS, MAX_HOLES } from '../src/stocking/shaders.js';

// Two static legs isolate the solver and run propagation from the demo asset.
const body = new THREE.Mesh(mergeGeometries([-1, 1].map(side =>
  new THREE.CylinderGeometry(0.055, 0.04, 1, 40, 72, true).translate(side * 0.075, 0.5, 0)
)), new THREE.MeshStandardMaterial());
new THREE.Group().add(body);
const system = new StockingSystem(body, { subdivision: 1 });
const { info, cloth } = system;
const L = info.legLen;
const point = (height, angle = 0) => {
  const y = info.minY + L * height;
  const axis = info.axisL;
  return new THREE.Vector3(axis.x + axis.y*y + 0.045*Math.cos(angle), y,
    axis.z + axis.w*y + 0.045*Math.sin(angle));
};
const tick = (frames, interaction) => {
  for (let n = 0; n < frames; n++) {
    interaction?.update(1/60);
    system.update(1/60, n/60);
  }
};
test.beforeEach(() => {
  system.clearHoles();
  cloth.reset();
  system.runSpeed = 1;
});
test.after(() => system.dispose());

test('fixed-step recoil settles at 30, 60 and 120 Hz without moving the opposite leg', () => {
  for (const fps of [30, 60, 120]) {
    assert.ok(cloth.beginGrab(point(0.55), new THREE.Vector3(1,0,0), 1, system.getCutY()));
    cloth.setGrabTarget(new THREE.Vector3(L * 0.1, 0, 0));
    for (let i = 0; i < fps/2; i++) cloth.update(1/fps);
    assert.ok(Math.abs(cloth.getGrabStretch()/L - 0.1) < 0.002);
    assert.ok(cloth.activeParticles.every(i => cloth.pSide[i] >= 0));
    cloth.releaseGrab();
    for (let i = 0; i < fps; i++) cloth.update(1/fps);
    assert.equal(cloth.isActive, false);
    assert.deepEqual(cloth.pos, cloth.restPos);
  }
});

test('light pull, snag, rupture and delayed second opening on the same wale', () => {
  const dom = new EventTarget();
  dom.style = {};
  globalThis.window = new EventTarget();
  const input = new StockingInteraction(system, { domElement: dom });
  try {
    const pull = amount => new THREE.Vector3(L * input.params.tearDistance * amount, 0, 0);
    input.startPull(point(0.55), new THREE.Vector3(1,0,0), 1, pull(0.4));
    tick(18, input);
    assert.equal(system.holes.length, 0);
    cloth.setGrabTarget(pull(0.85));
    tick(18, input);
    assert.equal(system.holes.length, 1);
    assert.equal(system.holes[0].ruptured, false);
    cloth.setGrabTarget(pull(1.2));
    for (let i = 0; !input.state.torn && i < 20; i++) tick(1, input);
    assert.ok(input.state.torn);
    assert.equal(system.holes.length, 2);
    assert.equal(system.holes[1].ruptured, false);
    tick(70, input);
    assert.ok(system.holes.every(h => h.ruptured && h.openPos > 0.98));
    assert.ok(system.holes[0].links.some(x => x > 0));
    assert.equal(cloth.isActive, false);
  } finally {
    input.releasePull();
    input.dispose();
    delete globalThis.window;
  }
});

test('link takes the short way across the cylindrical seam and packs both directions', () => {
  const lower = system.addHole(point(0.42, Math.PI - 0.05), 1, L*0.02);
  const upper = system.addHole(point(0.58, -Math.PI + 0.05), 1, L*0.02);
  assert.ok(Math.abs(lower.links[1] - 0.1) < 1e-5);
  assert.ok(Math.abs(upper.links[3] + 0.1) < 1e-5);
  assert.ok(Math.abs(system.holeData[HOLE_TEXELS * 4 + 14]/L - 0.16) < 1e-5);
  system.runSpeed = 0;
  tick(15);
  assert.equal(lower.up, 0);
  system.runSpeed = 1;
  tick(120);
  assert.ok(lower.up + upper.down > 0.16 * L);
});

test('reset cancels a pending split and clears GPU data', () => {
  system.splitRun(system.addHole(point(0.53), 1, L*0.021), 0);
  assert.equal(system.holes.length, 2);
  system.clearHoles();
  tick(30);
  assert.equal(system.uniforms.uHoleCount.value, 0);
  assert.ok(system.holeData.every(v => v === 0));
});

test('merges adjacent holes, keeps sides separate and bounds the texture', () => {
  system.addHole(point(0.55), 1, L*0.023);
  system.addHole(point(0.56), 1, L*0.023);
  system.addHole(point(0.55), -1, L*0.023);
  assert.equal(system.holes.length, 2);
  for (let n=0; n<MAX_HOLES+3; n++) system.beginSnag(point(0.64), 1, L*0.01);
  assert.equal(system.uniforms.uHoleCount.value, MAX_HOLES);
  assert.ok(system.holeData.every(Number.isFinite));
});

test('oblique drag and recoil keep the cloth outside the local skin plane', () => {
  const normal = new THREE.Vector3(0,0,1);
  assert.ok(cloth.beginGrab(point(0.61, Math.PI / 2), normal, 1, system.getCutY()));
  cloth.setGrabTarget(new THREE.Vector3(0.20, -0.045, 0.08).multiplyScalar(L));
  for (let n = 0; n < 42; n++) {
    if (n === 20) cloth.releaseGrab(0.48);
    tick(1);
    for (const id of cloth.activeParticles) {
      let distance = 0;
      for (let k = id * 3; k < id * 3 + 3; k++) {
        distance += (cloth.pos[k] - cloth.restPos[k]) * cloth.restNor[k];
      }
      assert.ok(distance >= -1e-6 * L, 'skin intersection during frame ' + n);
    }
  }
});

test('a circumferential break retracts both lips, isolates force and restores the index on reset', () => {
  const original = cloth.geo.index.array.slice();
  const center = point(0.53);
  system.addHole(center, 1, L * 0.025);
  assert.equal(system.cuts.length, 0);
  for (let n = 0; n < 14 && !system.cuts.length; n++) system.expandNearbyHole(center, 1);
  assert.equal(system.cuts.length, 1);
  const cut = system.cuts[0];
  const { low, high } = cut;
  tick(5);
  assert.ok(cut.low < low && cut.high > high && !cut.done);
  tick(30);
  assert.ok(cut.done && system.isInHole(center, 1));
  assert.ok(!system.isInHole(center, -1));
  assert.equal(system.holes.length, 0);
  assert.ok(cloth.geo.drawRange.count < original.length);
  const normal = new THREE.Vector3(1,0,0);
  assert.equal(cloth.beginGrab(center, normal, 1, system.getCutY()), false);
  for (const sign of [1, -1]) {
    const edge = sign > 0 ? cut.high : cut.low;
    const pick = center.clone();
    pick.y = edge + sign * L * 0.014;
    assert.ok(cloth.beginGrab(pick, normal, 1, system.getCutY()));
    cloth.setGrabTarget(normal.clone().multiplyScalar(0.1 * L));
    tick(12);
    assert.ok(cloth.activeParticles.every(id => sign * (cloth.restPos[3*id+1] - edge) >= 0));
    cloth.reset();
  }
  system.clearHoles();
  assert.equal(system.uniforms.uCutCount.value, 0);
  assert.deepEqual(cloth.geo.index.array, original);
  assert.equal(cloth.geo.drawRange.count, original.length);
  assert.ok(cloth.beginGrab(center, normal, 1, system.getCutY()));
});

test('two legs separate independently, and reset during recoil cancels both breaks', () => {
  system.addHole(point(0.49), 1, L * 0.15);
  system.addHole(point(0.56), -1, L * 0.15);
  tick(4);
  assert.equal(system.cuts.length, 2);
  system.clearHoles();
  tick(60);
  assert.equal(system.cuts.length, 0);
  assert.equal(system.uniforms.uCutCount.value, 0);
  assert.equal(system.uniforms.uHoleCount.value, 0);
});

test('back-of-knee folds are opt-in for every style and independent of ankle and tension folds', () => {
  const u = system.uniforms;
  for (const style of STOCKING_CATALOG) {
    system.applyPreset(style.id);
    assert.equal(u.uKneeWrinkle.value, 0, style.id);
    const ankle = u.uAnkleWrinkle.value, tension = u.uWrinkleStrength.value;
    system.setParams({ kneeWrinkle: 0.5 });
    assert.equal(u.uKneeWrinkle.value, 0.5);
    assert.equal(u.uAnkleWrinkle.value, ankle);
    assert.equal(u.uWrinkleStrength.value, tension);
  }
  system.applyPreset('black');
});

test('fray shading is shared by both passes and does not alter rupture or recoil',()=>{
  system.applyPreset('white');
  const h=system.addHole(point(0.62),1,L*0.023);
  tick(48);
  const geometry=system.holeData.slice();
  system.setParams({fray:0});
  assert.equal(system.backMaterial.uniforms.uFray.value,0);
  assert.equal(system.material.uniforms.uFray.value,0);
  assert.deepEqual(system.holeData,geometry);
  assert.ok(system.isInHole(h.center,1));
  system.applyPreset('black');
  assert.equal(system.uniforms.uFray.value,1);
  system.clearHoles();
  assert.ok(!system.isInHole(h.center,1));
});
