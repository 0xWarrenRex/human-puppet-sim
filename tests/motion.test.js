import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AnimationClip, Bone, Group, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from 'three';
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
    if (n.mesh != null && asset.meshes[n.mesh].weights) {
      b.morphTargetDictionary = Object.fromEntries(asset.meshes[n.mesh].extras.targetNames.map((name,i) => [name,i]));
      b.morphTargetInfluences = asset.meshes[n.mesh].weights.slice();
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
  assert.equal(asset.meshes.length, 4);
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
    if (mesh.weights) assert.ok(dynamic.every(id => j.includes(joints.indexOf(id))));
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
  assert.deepEqual(player.clips.map(c => c.name), ['Idle', 'Walk', 'Jump', 'Sway', 'Contact', 'Catwalk']);
  for (const [i, c] of player.root.animations.entries()) {
    assert.equal(player.clips[i].tracks.length, c.tracks.length - (['Sway', 'Contact'].includes(c.name) ? 11 : 6));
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
      for (const mesh of c.surfaces) assert.deepEqual(mesh.morphTargetInfluences, [...c.weights, ...c.armWeights, ...c.closeWeights, c.drape]);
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

test('the neck is closed across material splits and uses one set of skinning data', () => {
  const skin = asset.nodes.find(n => n.name === 'Body_Skin');
  const face = asset.nodes.find(n => n.extras?.integratedHead);
  assert.equal(face.skin, skin.skin);
  const seams = new Map(), edges = new Map();
  let shared = 0;
  for (const node of [skin, face]) {
    const {attributes, indices} = asset.meshes[node.mesh].primitives[0];
    const p = values(attributes.POSITION), normals = values(attributes.NORMAL);
    const w = values(attributes.WEIGHTS_0), joints = values(attributes.JOINTS_0);
    const keys = new Map();
    for (let i = 0; i < p.length/3; i++) {
      const [x,y,z] = p.subarray(i*3,i*3+3);
      // Inspect the join around the original 1.40 m neck, excluding the bob.
      if (Math.abs(y - 1.40) > 0.012 || Math.hypot(x, z + 0.031) > 0.053) continue;
      const key = [x,y,z].join();
      keys.set(i, key);
      const data = [...normals.subarray(i*3,i*3+3), ...w.subarray(i*4,i*4+4), ...joints.subarray(i*4,i*4+4)];
      if (node === skin) seams.set(key, data);
      else if (seams.has(key)) {
        assert.deepEqual(data, seams.get(key));
        shared++;
      }
    }
    const faces = values(indices);
    for (let i = 0; i < faces.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const a = keys.get(faces[i+j]), b = keys.get(faces[i+(j+1)%3]);
        if (!a || !b) continue;
        assert.notEqual(a,b);
        const key = a + '/' + b;
        assert.ok(!edges.has(key), 'duplicate or flipped triangle at the neck');
        edges.set(key, b + '/' + a);
      }
    }
  }
  assert.ok(shared >= 60 && edges.size > 1000);
  for (const opposite of edges.values()) assert.ok(edges.has(opposite), 'open boundary at the neck');
});

test('Sway compresses the outer garment without palm contact and releases on return to Idle', () => {
  const m = character('Sway');
  const c = m.contact;
  assert.ok(c.armWeights[1] > 0.4);
  assert.ok(c.armWeights[1] > c.armWeights[0]);
  assert.deepEqual(c.weights.slice(0,2), [0,0]);
  assert.ok(c.lobes[1].spring.bone.position.x > c.lobes[1].spring.rest.x);
  const peak = [0,0];
  for (let frame = 0; frame < 16*60; frame++) {
    m.update(1/60);
    for (const [i, load] of c.armWeights.entries()) {
      assert.ok(load >= 0 && load <= 1);
      peak[i] = Math.max(peak[i], load);
    }
    for (const mesh of c.surfaces) assert.deepEqual(mesh.morphTargetInfluences.slice(3), [...c.armWeights, ...c.closeWeights, c.drape]);
  }
  assert.ok(peak.every(load => load > 0.4));
  m.paused = true;
  for (const size of [0.65, 1.45, 1]) {
    m.settings.chest.size = size;
    m.refreshShape();
    const elbow = c.hands[0].reach.elbow;
    const pose = elbow.matrixWorld.clone();
    m.refreshShape();
    assert.deepEqual(elbow.matrixWorld, pose);
  }
  m.select(0);
  for (let i = 0; i < 120; i++) m.update(1/60);
  assert.deepEqual(c.armWeights, [0,0]);
  m.dispose();
});

test('unilateral pressure moves both sides together, switches direction and releases', () => {
  const m = character('Sway');
  const c = m.contact;
  const offsets = () => c.lobes.map(({spring}) => spring.bone.position.x - spring.rest.x);
  for (let i = 1; i <= 12*60; i++) {
    m.update(1/60);
    for (const {spring, volume} of c.lobes) {
      const {x,y,z} = spring.bone.scale;
      assert.ok(Math.abs(x*y*z - volume) < 1e-6);
      assert.ok(x > 0.82);
    }
    if (i === 2*60 || i === 12*60) {
      const [a,b] = offsets();
      assert.ok(a < -0.012 && b < -0.006);
      assert.ok(c.shiftWeights[1] > 0.6);
    }
    if (i === 7*60) {
      const [a,b] = offsets();
      assert.ok(a > 0.006 && b > 0.012);
      assert.ok(c.shiftWeights[0] > 0.6);
    }
    if (i === 8*60) {
      assert.ok(offsets().every(x => Math.abs(x) < 0.002));
      assert.equal(c.overlap, 0);
    }
  }
  m.select(0);
  for (let i = 0; i < 120; i++) m.update(1/60);
  assert.equal(c.drape, 0);
  assert.deepEqual(c.shiftWeights, [0,0]);
  m.dispose();
});

test('shape changes preserve each proxy volume during two-sided contact', () => {
  const m = character('Contact');
  m.seekContact(0.625);
  for (const size of [0.65, 1, 1.45]) {
    m.settings.chest.size = size;
    m.refreshShape();
    const d = size - 1;
    const volume = (1+0.64*d)*(1+0.44*d)*(1+0.58*d);
    for (const {spring} of m.contact.lobes) {
      const {x,y,z} = spring.bone.scale;
      assert.ok(Math.abs(x*y*z - volume) < 1e-6);
    }
  }
  m.dispose();
});

async function skinnedCharacter(clip) {
  // Load the real sparse morph targets and skin matrices without browser image decoders.
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const json = structuredClone(asset);
  delete json.images;
  delete json.textures;
  delete json.materials;
  for (const mesh of json.meshes) for (const part of mesh.primitives) delete part.material;
  const data = Uint8Array.from(file);
  data.fill(32, 20, 20 + length);
  data.set(new TextEncoder().encode(JSON.stringify(json)), 20);
  const { scene, animations } = await new GLTFLoader().parseAsync(data.buffer, '');
  scene.animations = animations;
  return new MotionPlayer(scene, clip);
}

test('inner surfaces close in Sway, remain independently weighted and reopen', async () => {
  const player = await skinnedCharacter('Sway');
  const scene = player.root;
  const contact = player.contact;
  const p = new Vector3();
  const probes = [];
  const skin = scene.getObjectByName('Body_Skin');
  const { position, skinIndex, skinWeight } = skin.geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    const side = Math.sign(p.x);
    if (p.y < 1.22 || p.y > 1.254 || p.z < 0.063 || Math.abs(p.x) > 0.050) continue;
    for (let j = 0; j < 4; j++) {
      if (!skinWeight.getComponent(i, j)) continue;
      const name = skin.skeleton.bones[skinIndex.getComponent(i, j)].name;
      if (side && /^(Medial|Bust)_/.test(name)) assert.ok(name.endsWith(side > 0 ? '_L' : '_R'));
    }
    // Probe the two inner ridges at their bind coordinates, 14.85 mm from centre.
    if (Math.abs(Math.abs(p.x) - 0.01485) < 1e-6) probes.push({i, side});
  }
  for (const sign of [1, -1]) assert.ok(probes.filter(v => v.side === sign).length > 5);
  const offsets = () => {
    const mid = contact.rims[0].bone.position.x;
    return probes.map(({i, side}) => {
      skin.getVertexPosition(i, p).applyMatrix4(skin.matrixWorld).applyMatrix4(contact.inverse);
      return (p.x - mid) * side;
    });
  };
  for (let frame = 0; frame < 960; frame++) {
    const distances = offsets();
    assert.ok(Math.min(...distances) > 0, 'a ridge passed the contact plane');
    if (frame === 480) assert.ok(Math.min(...distances) > 0.013);
    if (frame === 562) assert.ok(Math.max(...distances) < 0.0002);
    player.update(1/60);
  }
  player.dispose();
});

test('Sway frame selection restores contact history and supports single-frame stepping', () => {
  const m = character('Idle');
  m.select(m.swayIndex);
  const pose = () => m.contact.rims.map(({bone}) => bone.matrixWorld.toArray());
  m.seekSwayFrame(562);
  const first = pose();
  assert.deepEqual(m.contact.closeWeights, [1, 1]);
  assert.equal(m.paused, true);
  m.seekSwayFrame(480);
  assert.deepEqual(m.contact.closeWeights, [0, 0]);
  m.seekSwayFrame(563);
  assert.notDeepEqual(first, pose());
  m.seekSwayFrame(562);
  assert.deepEqual(first, pose());
  m.seekSwayFrame(0);
  assert.equal(m.active.get(m.index).action.time, 0);
  m.dispose();
});

test('softness changes loaded travel independently and preserves the paused frame', () => {
  const m = character('Sway');
  m.seekSwayFrame(420);
  const measure = softness => {
    m.settings.chest.softness = softness;
    m.refreshShape();
    assert.equal(m.paused, true);
    assert.equal(Math.round(m.active.get(m.index).action.time * 60), 420);
    return m.contact.lobes.map(({ spring }) => spring.rest.y - spring.bone.position.y);
  };
  const firm = measure(0);
  const mid = measure(0.68);
  const soft = measure(1);
  assert.ok(firm[1] < mid[1] && mid[1] < soft[1]);
  assert.ok(soft[1] - firm[1] > 0.012);
  assert.ok(soft[1] > soft[0] + 0.008);
  assert.deepEqual(measure(0.68), mid);
  m.seekSwayFrame(480);
  assert.deepEqual(m.contact.closeWeights, [0, 0]);
  m.dispose();
});

test('pressure response lags on approach, rebounds on release and resets without a kick', async () => {
  const { Compliance } = await import('../src/compliance.js');
  const settings = { softness: 0.68, strength: 1, support: 0.5, damping: 0.45 };
  const trace = fps => {
    const response = new Compliance();
    const result = [];
    for (let i = 0; i < 2 * fps; i++) {
      const x = response.step(1/fps, i < fps/2 ? 1 : 0, settings);
      if ((i+1) % (fps/30) === 0) result.push(x);
    }
    return result;
  };
  const slow = trace(30), fast = trace(120);
  assert.ok(slow[0] > 0 && slow[0] < 0.5);
  assert.ok(slow[15] > 0.5 && Math.min(...slow.slice(15)) < -0.05);
  assert.ok(Math.abs(slow.at(-1)) < 0.001);
  assert.ok(slow.every((x, i) => Math.abs(fast[i] - x) < 1e-6));
  const response = new Compliance();
  response.step(1/60, 1, settings);
  assert.equal(response.step(0, 0, settings), 0);
  assert.equal(response.step(1/60, 0, settings), 0);
  assert.equal(response.step(1/60, 1, { ...settings, strength: 0 }), 1);
  assert.equal(response.step(1/60, 0, { ...settings, softness: 0 }), 0);
});

test('each of ten separately skinned digits flexes through a chain of three joints', async () => {
  const m = await skinnedCharacter('Walk');
  const { skinIndex, skinWeight } = m.root.getObjectByName('Body_Skin').geometry.attributes;
  const used = new Set();
  for (let i = 0; i < skinIndex.count; i++) {
    if (skinWeight.getX(i) > 0.5) used.add(skinIndex.getX(i));
  }
  const skeleton = m.root.getObjectByName('Body_Skin').skeleton;
  const start = new Map();
  for (const hand of m.contact.hands) {
    assert.equal(hand.fingerContact.digits.length, 5);
    for (const { bones } of hand.fingerContact.digits) {
      assert.equal(bones.length, 3);
      for (const [i, bone] of bones.entries()) {
        assert.ok(bone.parent === (i ? bones[i-1] : hand.wrist));
        assert.ok(used.has(skeleton.bones.indexOf(bone)), bone.name);
        start.set(bone, bone.quaternion.clone());
      }
    }
  }
  assert.equal(start.size, 30);
  for (let i = 0; i < 28; i++) m.update(0.01);
  for (const [joint, q] of start) assert.ok(q.angleTo(joint.quaternion) > 0.0001, joint.name);
  m.dispose();
});

test('walking alternates planted feet, toe roll and opposing arm swing', async () => {
  const m = await skinnedCharacter('Walk');
  const skin = m.root.getObjectByName('Body_Skin');
  const pos = skin.geometry.attributes.position;
  const feet = [[], []], p = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) < 0.063) feet[Number(pos.getX(i) < 0)].push(i);
  }
  const joint = name => m.root.getObjectByName(name);
  const toe = joint('Toe_L'), neutral = toe.quaternion.clone();
  let roll = 0;
  for (let frame = 0; frame < 112; frame++) {
    const heights = feet.map(ids => {
      let min = Infinity;
      for (const id of ids) min = Math.min(min, skin.getVertexPosition(id, p).applyMatrix4(skin.matrixWorld).y);
      return min;
    });
    assert.ok(Math.abs(Math.min(...heights)) < 0.0003, 'unplanted stance');
    if (frame === 28 || frame === 84) assert.ok(heights[Number(frame === 28)] > 0.02);
    if (frame === 0 || frame === 56) {
      const lead = name => joint(name + '_L').matrixWorld.elements[14] - joint(name + '_R').matrixWorld.elements[14];
      assert.ok(lead('Foot') * lead('Hand') < 0);
    }
    roll = Math.max(roll, neutral.angleTo(toe.quaternion));
    m.update(0.01);
  }
  assert.ok(roll > 0.3);
  m.dispose();
});

test('finger fitting follows pressure, respects limb length and releases without a pose jump', async () => {
  const m = await skinnedCharacter('Contact');
  const hands = m.contact.hands;
  const joints = hands.flatMap(h => h.fingerContact.digits.flatMap(d => d.bones));
  const lengths = joints.map(b => b.position.length());
  const previous = joints.map(b => b.quaternion.clone());
  for (let frame = 1; frame <= 384; frame++) {
    m.update(1/60);
    joints.forEach((b, i) => {
      assert.ok(previous[i].angleTo(b.quaternion) < 0.05, b.name);
      previous[i].copy(b.quaternion);
      assert.equal(b.position.length(), lengths[i]);
    });
    if (frame === 240) {
      for (const [side, hand] of hands.entries()) {
        const bends = hand.fingerContact.digits.map(d => d.angle);
        assert.ok(Math.max(...bends) - Math.min(...bends) > 0.05);
        assert.ok(Math.abs(m.contact.surface.clearance(side, m.contact.inverse)) < 0.001);
      }
    }
  }
  for (const h of hands) assert.ok(h.fingerContact.digits.every(d => d.angle === 0));
  for (const size of [0.65, 1, 1.45]) {
    m.settings.chest.size = size;
    m.seekContact(0.625);
    const pose = joints.map(b => b.quaternion.toArray());
    m.refreshShape();
    m.refreshShape();
    assert.deepEqual(joints.map(b => b.quaternion.toArray()), pose);
  }
  m.dispose();
});

test('Catwalk plants on a narrow line and clears the support foot during the pass', async () => {
  const m = await skinnedCharacter('Catwalk');
  const skin = m.root.getObjectByName('Body_Skin');
  const pos = skin.geometry.attributes.position;
  const soles = [[], []], p = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) < 0.09) soles[Number(pos.getX(i) < 0)].push(i);
  }
  const joint = name => m.root.getObjectByName(name);
  const duration = m.clips[m.index].duration;
  assert.ok(duration < m.clips.find(c => c.name === 'Walk').duration);
  const head = joint('Head').quaternion.clone();
  for (let frame = 0; frame < 120; frame++) {
    const passing = frame === 30 || frame === 90;
    const feet = soles.map(ids => {
      const points = [];
      let y = Infinity;
      for (const id of ids) {
        skin.getVertexPosition(id, p).applyMatrix4(skin.matrixWorld);
        y = Math.min(y, p.y);
        if (passing) points.push(p.clone());
      }
      return { y, points };
    });
    assert.ok(Math.abs(Math.min(feet[0].y, feet[1].y)) < 0.0005);
    if (frame === 0 || frame === 60) {
      const left = joint('Foot_L').matrixWorld.elements;
      const right = joint('Foot_R').matrixWorld.elements;
      assert.ok(Math.abs(left[12] - right[12]) < 0.015);
      assert.ok(Math.abs(left[14] - right[14]) > 0.5);
      const armLead = joint('Hand_L').matrixWorld.elements[14] - joint('Hand_R').matrixWorld.elements[14];
      assert.ok((left[14] - right[14]) * armLead < 0);
    }
    if (passing) {
      // The toe and instep overlap in front view at different heights.
      // Check actual skinned samples in 3D at the closest part of the stride.
      let clearance = Infinity;
      for (const a of feet[0].points) {
        for (const b of feet[1].points) clearance = Math.min(clearance, a.distanceToSquared(b));
      }
      assert.ok(clearance > 0.008 ** 2);
      assert.ok(feet[Number(frame === 30)].y > 0.025);
    }
    assert.ok(head.angleTo(joint('Head').quaternion) < 0.15);
    m.update(duration / 120);
  }
  m.dispose();
});

test('changing between Walk and Catwalk preserves gait phase even if a fade reverses', () => {
  const m = character('Walk');
  const phase = i => m.active.get(i).action.time / m.clips[i].duration;
  const walk = m.index, cat = m.clips.findIndex(c => c.name === 'Catwalk');
  for (let frame = 0; frame < 42; frame++) m.update(1/60);
  for (const i of [cat, walk, cat]) {
    m.select(i);
    for (let frame = 0; frame < 11; frame++) {
      assert.ok(Math.abs(phase(walk) - phase(cat)) < 1e-6);
      m.update(1/60);
    }
  }
  for (let frame = 0; frame < 12; frame++) m.update(1/60);
  assert.equal(m.active.size, 1);
  assert.equal(m.active.get(cat).action.getEffectiveTimeScale(), 1);
  m.dispose();
});

test('Catwalk transfers weight through the waist and leads the hands with the shoulders', () => {
  const m = character('Catwalk');
  const steps = 120;
  const dt = m.clips[m.index].duration / steps;
  const at = name => m.root.getObjectByName(name).matrixWorld.elements;
  const across = (name, axis) => at(name + '_L')[axis] - at(name + '_R')[axis];
  const chain = ['UpperArm', 'Forearm', 'Hand', 'Middle_3'];
  const swing = chain.map(() => []);
  for (let i = 0; i < steps; i++) {
    // The planted hip rises while the same shoulder drops. The lumbar
    // bend keeps the upper body from translating rigidly with the hips.
    if (i === 30 || i === 90) {
      const side = i === 30 ? 1 : -1;
      const shift = side * at('Hips')[12];
      assert.ok(shift > 0.028 && shift < 0.05);
      assert.ok(side * across('Thigh', 13) > 0.015);
      assert.ok(side * across('UpperArm', 13) < -0.018);
      assert.ok(Math.abs(at('Chest')[12]) < shift * 0.55);
      assert.ok(Math.abs(at('Head')[12]) < shift * 0.75);
    }
    chain.forEach((name, j) => swing[j].push(across(name, 14)));
    m.update(dt);
  }
  // Compare the opposing arms to cancel torso translation. Distal
  // joints must reverse later on both halves of a stride.
  for (const sign of [1, -1]) {
    const peaks = swing.map(values => values.indexOf(sign * Math.max(...values.map(v => sign * v))));
    for (let j = 1; j < peaks.length; j++) {
      const lag = (peaks[j] - peaks[j - 1] + steps) % steps;
      assert.ok(lag > 0 && lag <= 6, chain[j] + ' lag ' + lag);
    }
  }
  m.dispose();
});

test('the original navy two-piece and its trim leave the waist uncovered', () => {
  for (const [name, color] of [
    ['Midnight_Jersey', [0.021, 0.043, 0.091, 1]],
    ['Cobalt_Piping', [0.138, 0.31, 0.45, 1]],
  ]) {
    const mesh = asset.meshes.find(m => m.name === name).primitives[0];
    assert.deepEqual(asset.materials[mesh.material].pbrMetallicRoughness.baseColorFactor, color);
    const pos = values(mesh.attributes.POSITION);
    const indices = values(mesh.indices);
    const upper = i => pos[3 * i + 1] > 1.16;
    const pieces = new Set();
    for (let i = 0; i < indices.length; i += 3) {
      const top = upper(indices[i]);
      pieces.add(top);
      for (let k = i; k < i + 3; k++) {
        const y = pos[3 * indices[k] + 1];
        assert.ok(top ? y > 1.16 : y < 1.05, name + ' crosses the waist');
      }
    }
    assert.equal(pieces.size, 2);
  }
});

test('the exposed abdomen bends smoothly through a full catwalk stride', async () => {
  const m = await skinnedCharacter('Catwalk');
  const skin = m.root.getObjectByName('Body_Skin');
  const { position } = skin.geometry.attributes;
  // Track two strips either side of the navel in the rest pose. Give each
  // side equal weight so the torso turn cancels even on an asymmetric mesh.
  const bands = Array.from({ length: 12 }, () => [[], []]);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    if (Math.abs(Math.abs(x) - 0.029) > 0.006 || position.getZ(i) < 0.05) continue;
    const index = Math.floor((position.getY(i) - 1) / 0.013);
    bands[index]?.[Number(x > 0)].push(i);
  }
  assert.ok(bands.flat().every(ids => ids.length > 0));
  const p = new Vector3();
  const displacement = ids => {
    let total = 0;
    for (const i of ids) total += skin.getVertexPosition(i, p).applyMatrix4(skin.matrixWorld).z - position.getZ(i);
    return total / ids.length;
  };
  for (let frame = 0; frame < 120; frame++) {
    const depth = bands.map(([l, r]) => (displacement(l) + displacement(r)) / 2);
    // The animation must not introduce short ridges over 1 mm.
    for (let i = 1; i < depth.length - 1; i++) {
      const baseline = (depth[i - 1] + depth[i + 1]) / 2;
      assert.ok(Math.abs(depth[i] - baseline) < 0.001, 'frame ' + frame + ', band ' + i);
    }
    m.update(m.clips[m.index].duration / 120);
  }
  m.dispose();
});
