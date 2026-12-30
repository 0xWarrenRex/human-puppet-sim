import { FingerContact } from './fingerContact.js';
import { Compliance } from './compliance.js';
import { UpperArmContact } from './upperArmContact.js';
import { PalmSurface } from './palmSurface.js';
import { ArmReach } from './armReach.js';
import { Matrix4, Vector3, MathUtils } from 'three';

const { clamp } = MathUtils;

// Local metres. The spring pivot is close to the front of the fitted garment,
// so the centre of its supporting ellipsoid is behind the pivot.
function lobe(spring) {
  return { spring, side: Math.sign(spring.rest.x), center: new Vector3(), radii: new Vector3(),
    response: new Compliance(), volume: 1, push: new Vector3(), load: new Vector3(), depth: 0, compression: 0 };
}

export class ChestContact {
  static create(root, springs) {
    const pair = springs.filter(s => s.region === 'chest');
    const hands = ['L', 'R'].map(side => [root.getObjectByName('Hand_' + side),
      root.getObjectByName('Fingers_' + side)]);
    if (pair.length !== 2 || hands.flat().some(b => !b?.isBone)) return null;
    const contact = new ChestContact(pair, hands);
    const rims = ['Medial_L', 'Medial_R'].map(name => root.getObjectByName(name));
    if (rims.every(b => b?.isBone && b.userData.medialContact && b.parent === contact.parent)) {
      contact.rims = rims.map(bone => ({ bone, rest: bone.position.clone() }));
    }
    root.traverse(node => {
      const dict = node.morphTargetDictionary;
      if (dict?.Palm_L === 0 && dict.Palm_R === 1 && dict.CenterPress === 2) {
        contact.surfaces.push(node);
      }
    });
    if (contact.surfaces.length) contact.surface = new PalmSurface(contact.surfaces);
    return contact;
  }

  constructor(pair, hands) {
    this.lobes = pair.map(lobe).sort((a, b) => b.side - a.side);
    this.parent = pair[0].bone.parent;
    this.inverse = new Matrix4();
    this.surfaces = [];
    this.drape = 0;
    this.fabric = new Compliance();
    this.rims = [];
    this.closeWeights = [0, 0];
    this.shiftWeights = [0, 0];
    this.armWeights = [0, 0];
    this.weights = [0, 0, 0];
    this.hands = hands.map(([wrist, fingers], i) => ({ wrist, fingers,
      fingerContact: new FingerContact(wrist, i ? -1 : 1),
      upper: new UpperArmContact(),
      reach: new ArmReach(wrist, i ? -1 : 1),
      heel: new Vector3(), knuckle: new Vector3(), tip: new Vector3() }));
    this.normal = new Vector3();
    this.delta = new Vector3();
    this.overlap = 0;
  }

  fitSurface(dt = 0) {
    if (!this.surface) return;
    for (const [i, hand] of this.hands.entries()) {
      const { depth, compression } = this.lobes[i];
      if (!this.reachWeight || hand.heel.y < -0.13) {
        hand.fingerContact.release();
        continue;
      }
      // A finger can reach the fabric before the palm proxy touches it.
      // Push out immediately but ease into the conforming pose with pressure.
      const clearance = this.surface.clearance(i, this.inverse);
      const blend = MathUtils.smoothstep(Math.max(depth, compression), 0, 0.014);
      const shift = clearance * this.reachWeight * (clearance > 0 ? 1 : blend);
      hand.fingerContact.fit(this.surface, shift, blend * this.reachWeight, dt);
      if (!blend && !shift) continue;
      hand.reach.restore();
      hand.reach.fit(this.parent, hand.amount, shift);
      // Reuse the same cloth projection after curling the fingers. Correct
      // any new overlap with one arm IK pass, preserving all joint lengths.
      if (blend && hand.fingerContact.digits.length) {
        const residual = this.surface.clearance(i, this.inverse, true);
        if (residual > 0) {
          hand.reach.restore();
          hand.reach.fit(this.parent, hand.amount, shift + residual * this.reachWeight);
        }
      }
    }
  }

  restoreArms() {
    for (const h of this.hands) {
      h.fingerContact.restore();
      h.reach.restore();
    }
  }

  // Two independently bound inner surfaces share a moving contact plane.
  // Their local shape keys stop short of that plane to avoid crossed faces.
  fitRims(loadA, loadB) {
    if (!this.rims.length) return;
    const [a, b] = this.lobes;
    const A = a.spring.bone, B = b.spring.bone;
    const centre = (A.position.x + B.position.x) * 0.5;
    const lift = (A.position.y + B.position.y - a.spring.rest.y - b.spring.rest.y) * 0.5;
    const front = (A.position.z + B.position.z - a.spring.rest.z - b.spring.rest.z) * 0.5;
    // Account for the overlap already present in the adjusted resting pose.
    const natural = Math.max(0, a.radii.x + b.radii.x - (a.spring.base.x - b.spring.base.x));
    const engagement = MathUtils.smoothstep(this.overlap - 0.8 * natural, 0, 0.015);
    for (const [i, {bone, rest}] of this.rims.entries()) {
      const load = i ? loadB : loadA;
      const other = i ? loadA : loadB;
      const approach = this.drape * 0.32 + 0.70 * load + 0.26 * other;
      this.closeWeights[i] = Math.max(engagement, MathUtils.smoothstep(approach, 0.14, 0.84));
      // Constrain only the normal direction. Each rim follows the vertical
      // motion and depth of its own side, with limited slip along the fold.
      const { spring } = this.lobes[i];
      const delta = spring.bone.position;
      const slide = clamp(delta.y - spring.rest.y - lift, -0.009, 0.009);
      const depth = clamp(delta.z - spring.rest.z - front, -0.009, 0.009);
      bone.position.set(rest.x + centre, rest.y + lift + 0.55 * slide,
        rest.z + front + 0.45 * depth);
      bone.updateMatrixWorld(true);
    }
  }

  // Solve in the moving rib cage frame. Both hands can contact either side.
  sample(l, point, radius) {
    const d = this.delta.subVectors(point, l.center);
    if (d.z < -0.025 || d.lengthSq() > 0.018) return;
    const n = this.normal.copy(d).divide(l.radii);
    const distance = n.length();
    n.divide(l.radii);
    const length = n.length();
    if (length < 1e-6) return;
    n.divideScalar(length);
    const penetration = radius + (1 - distance) * distance / length;
    if (penetration <= l.depth) return;
    l.depth = penetration;
    l.push.copy(n).multiplyScalar(-Math.min(0.034, penetration));
  }

  solve(dt, settings, reachWeight, swayWeight = 0) {
    this.reachWeight = reachWeight;
    this.inverse.copy(this.parent.matrixWorld).invert();
    for (const h of this.hands) {
      if (reachWeight) {
        h.heel.setFromMatrixPosition(h.wrist.matrixWorld).applyMatrix4(this.inverse);
        const near = MathUtils.smoothstep(h.heel.y, -0.18, -0.04);
        h.amount = near * reachWeight * (settings.size - 1);
        h.reach.fit(this.parent, h.amount);
      }
      h.heel.setFromMatrixPosition(h.wrist.matrixWorld).applyMatrix4(this.inverse);
      h.knuckle.setFromMatrixPosition(h.fingers.matrixWorld).applyMatrix4(this.inverse);
      if (h.fingerContact.digits.length) h.fingerContact.sample(this.inverse);
      else h.tip.set(0, 0.049, 0).applyMatrix4(h.fingers.matrixWorld).applyMatrix4(this.inverse);
      h.heel.lerp(h.knuckle, 0.52);
    }
    // Gravity projects forward as the torso leans. Normalize the world
    // basis so viewer scale does not change the amount of garment shear.
    const e = this.parent.matrixWorld.elements;
    const lean = -e[9] / Math.max(1e-6, Math.hypot(e[8], e[9], e[10]));
    const softness = settings.softness ?? 0.68;
    const give = softness * (1.25 - settings.support * 0.5);
    const gravity = swayWeight * MathUtils.smoothstep(lean, 0.025, 0.43) * (1 - settings.support * 0.28);
    const hanging = this.fabric.step(dt, gravity, settings);
    this.drape = clamp(gravity + softness * (hanging - gravity), 0, 1);
    for (const [i, l] of this.lobes.entries()) {
      const { bone } = l.spring;
      l.volume = bone.scale.x * bone.scale.y * bone.scale.z;
      bone.position.z += (0.009 + 0.012 * give) * this.drape;
      bone.position.y -= (0.003 + 0.016 * give) * this.drape;
      l.center.copy(bone.position);
      l.center.z -= 0.034 * bone.scale.z;
      l.radii.set(0.061, 0.056, 0.051).multiply(bone.scale);
      l.depth = 0;
      l.push.setScalar(0);
      for (const h of this.hands) {
        this.sample(l, h.heel, 0.024);
        this.sample(l, h.knuckle, 0.021);
        if (h.fingerContact.digits.length) {
          for (const { point } of h.fingerContact.digits) this.sample(l, point, 0.009);
        } else this.sample(l, h.tip, 0.016);
      }
      const hand = this.hands[i];
      this.armWeights[i] = hand.upper.solve(hand.reach, l, this.inverse, this.parent, dt, settings.support, softness);
      // Immediate resistance on approach, slower release after the palm lifts.
      const tau = l.push.lengthSq() > l.load.lengthSq() ? 0.019 : 0.085;
      l.load.lerp(l.push, dt > 0 ? 1 - Math.exp(-dt / tau) : 1);
      if (l.load.lengthSq() < 1e-12) l.load.setScalar(0);
      l.compression = l.load.length();
      const gain = 1.04 - 0.38 * settings.support;
      bone.position.x += l.load.x * gain - l.side * l.compression * 0.28 * reachWeight;
      bone.position.z += l.load.z * gain * 0.70;
      bone.position.y += l.load.y * 0.48 + l.compression * 0.18;
      bone.scale.z *= 1 - 2.8 * l.compression;
      bone.scale.y *= 1 + 2.2 * l.compression;
    }

    // A lateral load displaces material down and forward, while palm
    // pressure lifts it. The free side follows part of the opposite load.
    for (const [i, l] of this.lobes.entries()) {
      const bone = l.spring.bone;
      const lateral = this.armWeights[i];
      const transmitted = Math.max(0, this.armWeights[1 - i] - lateral);
      const target = lateral + 0.16 * transmitted - 0.55 * Math.min(1, l.compression / 0.026);
      const response = clamp(l.response.step(dt, target, settings), -0.7, 1.25);
      const shear = give * response;
      bone.position.y -= 0.014 * shear;
      bone.position.z += 0.010 * shear;
      bone.position.x -= l.side * 0.005 * shear;
      bone.scale.y *= 1 + 0.065 * shear;
      bone.scale.z /= 1 + 0.065 * shear;
    }

    // Resolve overlap along the lateral axis. A pinned
    // side has less mobility, so its neighbour takes more of the travel.
    const [a, b] = this.lobes;
    const A = a.spring.bone, B = b.spring.bone;
    const dy = (A.position.y - B.position.y) / (a.radii.y + b.radii.y);
    const dz = (A.position.z - B.position.z) / (a.radii.z + b.radii.z);
    const span = (a.radii.x + b.radii.x) * Math.sqrt(Math.max(0, 1 - dy*dy - dz*dz));
    this.overlap = Math.max(0, span - (A.position.x - B.position.x));
    const loadA = clamp(this.armWeights[0] + a.compression / 0.026, 0, 1);
    const loadB = clamp(this.armWeights[1] + b.compression / 0.026, 0, 1);
    const freeA = 1 / (1 + 2.6 * loadA);
    const freeB = 1 / (1 + 2.6 * loadB);
    // A free pair translates together. When both sides are restrained,
    // more of the load stays at the contact patch and redistributes locally.
    const strain = 0.23 + 0.32 * Math.min(loadA, loadB);
    const flatten = Math.min(0.14, strain * this.overlap / Math.max(span, 1e-6));
    const travel = this.overlap - flatten * span;
    const share = travel / (freeA + freeB);
    A.position.x += freeA * share;
    B.position.x -= freeB * share;
    // Move the front crease with the pair but leave the sternum anchored.
    const shift = clamp((A.position.x + B.position.x) / 0.026, -1, 1)
      * MathUtils.smoothstep(this.overlap, 0, 0.008);
    this.shiftWeights[0] = Math.max(0, shift);
    this.shiftWeights[1] = Math.max(0, -shift);
    for (const l of this.lobes) {
      const bone = l.spring.bone;
      bone.scale.x *= 1 - flatten;
      // Preserve the pre-contact ellipsoid volume, including shape edits.
      // Distribute the lateral loss across height and depth.
      const ratio = l.volume / (bone.scale.x * bone.scale.y * bone.scale.z);
      bone.scale.y *= Math.sqrt(ratio);
      bone.scale.z *= Math.sqrt(ratio);
      bone.position.z += flatten * 0.012;
      bone.updateMatrixWorld(true);
    }

    this.fitRims(loadA, loadB);
    // The same pressure fields span the garment, its trim and the skin.
    this.weights[0] = clamp(a.compression / 0.019, 0, 1);
    this.weights[1] = clamp(b.compression / 0.019, 0, 1);
    this.weights[2] = MathUtils.smoothstep(this.overlap, 0, 0.023);
    for (const mesh of this.surfaces) {
      for (let i = 0; i < 3; i++) mesh.morphTargetInfluences[i] = this.weights[i];
      const dict = mesh.morphTargetDictionary;
      if (dict.Drape != null) mesh.morphTargetInfluences[dict.Drape] = this.drape;
      if (dict.Close_L != null && dict.Close_R != null) {
        mesh.morphTargetInfluences[dict.Close_L] = this.closeWeights[0];
        mesh.morphTargetInfluences[dict.Close_R] = this.closeWeights[1];
      }
      if (dict.Shift_L != null && dict.Shift_R != null) {
        mesh.morphTargetInfluences[dict.Shift_L] = this.shiftWeights[0];
        mesh.morphTargetInfluences[dict.Shift_R] = this.shiftWeights[1];
      }
      if (dict.UpperArm_L != null && dict.UpperArm_R != null) {
        mesh.morphTargetInfluences[dict.UpperArm_L] = this.armWeights[0];
        mesh.morphTargetInfluences[dict.UpperArm_R] = this.armWeights[1];
      }
    }
  }
}
