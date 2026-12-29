import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AnimationClip, Bone, Group, QuaternionKeyframeTrack, VectorKeyframeTrack } from 'three';
import { MotionPlayer } from '../src/motion.js';

// The bundled GLB uses packed float animation tracks. Exercise the actual clips
// without requiring WebGL, image decoders or a browser in the test runner.
const file = readFileSync(new URL('../public/models/character.glb', import.meta.url));
const length = file.readUInt32LE(12);
const asset = JSON.parse(file.toString('utf8', 20, 20 + length));
function values(index) {
  const a = asset.accessors[index];
  const view = asset.bufferViews[a.bufferView];
  const size = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
  const type = a.componentType === 5126 ? Float32Array : Uint16Array;
  return new type(file.buffer, file.byteOffset + 28 + length + view.byteOffset, a.count * size);
}
function character(clip) {
  const root = new Group();
  const nodes = asset.nodes.map(n => {
    const b = new Bone();
    b.name = n.name;
    if (n.mesh != null) {
      b.morphTargetDictionary = { Palm_L: 0, Palm_R: 1, CenterPress: 2 };
      b.morphTargetInfluences = [0, 0, 0];
      root.add(b);
    }
    if (n.translation) b.position.fromArray(n.translation);
    if (n.rotation) b.quaternion.fromArray(n.rotation);
    b.userData = n.extras || {};
    return b;
  });
  asset.nodes.forEach((n, i) => n.children?.forEach(j => nodes[i].add(nodes[j])));
  root.add(nodes[asset.skins[0].skeleton]);
  root.animations = asset.animations.map(a => new AnimationClip(a.name, -1, a.channels.map(c => {
    const { input, output } = a.samplers[c.sampler];
    const rotation = c.target.path === 'rotation';
    const Track = rotation ? QuaternionKeyframeTrack : VectorKeyframeTrack;
    const prop = { rotation: 'quaternion', translation: 'position', weights: 'morphTargetInfluences', scale: 'scale' };
    return new Track(nodes[c.target.node].name + '.' + prop[c.target.path],
      values(input), values(output));
  })));
  return new MotionPlayer(root, clip);
}

test('skin, trim and fabric share seam weights and all four spring joints', () => {
  assert.equal(asset.meshes.length, 3);
  assert.ok(asset.nodes.find(n => n.name === 'Head').extras.headMask);
  const joints = asset.skins[0].joints;
  const dynamic = joints.filter(i => asset.nodes[i].extras?.springRegion);
  assert.equal(dynamic.length, 4);
  const seen = new Map();
  let shared = 0;
  for (const mesh of asset.meshes) {
    const { attributes: attrs, material } = mesh.primitives[0];
    const p = values(attrs.POSITION), j = values(attrs.JOINTS_0), w = values(attrs.WEIGHTS_0);
    assert.ok(asset.materials[material].normalTexture);
    assert.ok(dynamic.every(id => j.includes(joints.indexOf(id))));
    for (let i = 0; i < p.length / 3; i++) {
      const key = p.subarray(i*3, i*3+3).join();
      const prev = seen.get(key);
      if (prev && prev.mesh !== mesh) {
        shared++;
        assert.deepEqual(prev.weights, w.subarray(i*4, i*4+4));
        assert.deepEqual(prev.joints, j.subarray(i*4, i*4+4));
      } else seen.set(key, { mesh, weights: w.subarray(i*4, i*4+4), joints: j.subarray(i*4, i*4+4) });
    }
  }
  assert.ok(shared > 100);
});

test('baked clips loop and the live solver replaces their spring tracks', () => {
  const player = character('Walk');
  assert.deepEqual(player.clips.map(c => c.name), ['Idle', 'Walk', 'Jump', 'Sway', 'Contact']);
  for (const [i, c] of player.root.animations.entries()) {
    assert.equal(player.clips[i].tracks.length, c.tracks.length - (c.name === 'Contact' ? 9 : 4));
    for (const track of c.tracks) {
      const n = track.getValueSize();
      const array = track.values;
      assert.deepEqual(array.slice(0,n), array.slice(-n));
    }
  }
});

test('crossfades can be interrupted, paused and resumed without a bind-pose flash', () => {
  const m = character('Idle');
  for (const i of [1, 0, 2, 1]) {
    m.select(i);
    m.update(0.07);
    const sum = [...m.active.values()].reduce((s, a) => s + a.action.getEffectiveWeight(), 0);
    assert.ok(Math.abs(sum - 1) < 1e-6);
  }
  m.paused = true;
  const pose = m.springs[0].bone.matrixWorld.clone();
  m.update(0.1);
  assert.deepEqual(m.springs[0].bone.matrixWorld, pose);
  m.paused = false;
  for (let i=0; i<5; i++) m.update(0.1);
  assert.equal(m.active.size, 1);
  m.dispose();
  assert.equal(m.active.size, 0);
  const empty = new MotionPlayer(new Group());
  empty.update(0.01);
  assert.equal(empty.index, -1);
});

function span(name, support, rate = 1, strength = 1) {
  const m = character(name);
  m.rate = rate;
  Object.assign(m.settings.chest, { support, strength });
  const displacements = [];
  for (let i = 0; i < 240/rate; i++) {
    m.update(1/60);
    const s = m.springs[0];
    if (i >= 120/rate) displacements.push((s.bone.position.y - s.rest.y)*1000);
  }
  return Math.max(...displacements) - Math.min(...displacements);
}
test('secondary motion is acceleration driven, bounded and consistent in slow motion', () => {
  const walk = span('Walk', 0.5);
  assert.ok(span('Idle', 0.5) < 1);
  assert.ok(walk > 11 && walk < 18);
  assert.ok(span('Walk', 0) > walk && walk > span('Walk', 1));
  assert.ok(Math.abs(walk - span('Walk', 0.5, 0.25)) < 1.5);
  const jump = span('Jump', 0.5);
  assert.ok(jump > 40 && jump < 65);
  assert.equal(span('Jump', 0.5, 1, 0), 0);
});

test('independent glute motion and shape adjustment work while playback is frozen', () => {
  const m = character('Walk');
  const hip = m.springs.find(s => s.region === 'glute');
  const chest = m.springs.find(s => s.region === 'chest');
  for (let i = 0; i < 45; i++) m.update(1/60);
  assert.ok(hip.displacement.length() > 0.001);
  m.paused = true;
  const original = chest.bone.position.clone();
  m.settings.glute.size = 1.35;
  m.settings.glute.strength = 0;
  m.refreshShape();
  assert.ok(hip.bone.position.z < hip.rest.z - 0.02);
  assert.deepEqual(chest.bone.position, original);
  m.settings.glute.size = 1;
  m.settings.chest.size = 1.3;
  m.refreshShape();
  assert.deepEqual(hip.bone.position, hip.rest);
  assert.ok(chest.bone.position.z > original.z + 0.018);
});


test('hand contact can be one-sided, bilateral and fully released', () => {
  const m = character('Contact');
  const c = m.contact;
  assert.equal(c.surfaces.length, 3);
  for (let i = 1; i <= 380; i++) {
    m.update(1/60);
    if (i === 60) assert.deepEqual(c.weights, [0,0,0]);
    if (i === 130) {
      assert.ok(c.weights[0] > 0.25);
      assert.equal(c.weights[1], 0);
    }
    if (i === 240) {
      assert.ok(c.weights.every(w => w > 0.65));
      for (const mesh of c.surfaces) assert.deepEqual(mesh.morphTargetInfluences, c.weights);
      const [a, b] = c.lobes.map(l => l.spring.bone);
      assert.ok(a.scale.x < 1 && b.scale.x < 1);
      assert.ok(a.position.x > 0 && b.position.x < 0);
    }
  }
  assert.deepEqual(c.weights, [0,0,0]);
});

test('retargeted wrists keep arm lengths and do not drift during paused shape edits', () => {
  const m = character('Contact');
  for (let i = 0; i < 240; i++) m.update(1/60);
  m.paused = true;
  const arm = m.contact.hands[0].reach;
  const lengths = [arm.elbow.position.length(), arm.hand.position.length()];
  for (const size of [0.65, 1.45, 1]) {
    m.settings.chest.size = size;
    m.refreshShape();
    const first = arm.hand.matrixWorld.clone();
    for (let i = 0; i < 6; i++) m.refreshShape();
    assert.deepEqual(arm.hand.matrixWorld, first);
    assert.deepEqual([arm.elbow.position.length(), arm.hand.position.length()], lengths);
    assert.ok(m.contact.lobes.every(l => l.depth > 0));
  }
  m.select(0);
  for (let i = 0; i < 120; i++) m.update(1/60);
  assert.deepEqual(m.contact.weights, [0,0,0]);
});

test('contact scrubbing overrides a fade, jumps to a stable pose and resumes', () => {
  const m = character('Walk');
  m.select(m.contactIndex);
  m.seekContact(0.625);
  assert.equal(m.paused, true);
  assert.equal(m.active.size, 1);
  assert.ok(m.contact.weights.every(v => v > 0.65));
  m.seekContact(0);
  assert.deepEqual(m.contact.weights, [0,0,0]);
  m.paused = false;
  m.update(0.05);
  assert.ok(m.active.get(m.index).action.time > 0);
});
