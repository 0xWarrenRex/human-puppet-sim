import { UpperArmContact } from './upperArmContact.js';
import { PalmSurface } from './palmSurface.js';
import { ArmReach } from './armReach.js';
import { Matrix4, Vector3, MathUtils } from 'three';

const { clamp } = MathUtils;

// Local metres. The spring pivot is close to the front of the fitted garment,
// so the centre of its supporting ellipsoid is behind the pivot.
function lobe(spring) {
  return { spring, side: Math.sign(spring.rest.x), center: new Vector3(), radii: new Vector3(),
    push: new Vector3(), load: new Vector3(), depth: 0, compression: 0 };
}

export class ChestContact {
  static create(root, springs) {
    const pair = springs.filter(s => s.region === 'chest');
    const hands = ['L', 'R'].map(side => [root.getObjectByName('Hand_' + side),
      root.getObjectByName('Fingers_' + side)]);
    if (pair.length !== 2 || hands.flat().some(b => !b?.isBone)) return null;
    const contact = new ChestContact(pair, hands);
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
    this.armWeights = [0, 0];
    this.weights = [0, 0, 0];
    this.hands = hands.map(([wrist, fingers], i) => ({ wrist, fingers,
      upper: new UpperArmContact(),
      reach: new ArmReach(wrist, i ? -1 : 1),
      heel: new Vector3(), knuckle: new Vector3(), tip: new Vector3() }));
    this.normal = new Vector3();
    this.delta = new Vector3();
    this.overlap = 0;
  }

  fitSurface() {
    if (!this.surface || !this.reachWeight) return;
    for (const [i, hand] of this.hands.entries()) {
      const { depth } = this.lobes[i];
      const blend = MathUtils.smoothstep(depth, 0, 0.004);
      if (!blend) continue;
      const shift = this.surface.clearance(i, this.inverse) * blend * this.reachWeight;
      hand.reach.restore();
      hand.reach.fit(this.parent, hand.amount, shift);
    }
  }

  restoreArms() {
    for (const h of this.hands) h.reach.restore();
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

  solve(dt, settings, reachWeight) {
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
      h.tip.set(0, 0.049, 0).applyMatrix4(h.fingers.matrixWorld).applyMatrix4(this.inverse);
      h.heel.lerp(h.knuckle, 0.52);
    }
    for (const [i, l] of this.lobes.entries()) {
      const { bone } = l.spring;
      l.center.copy(bone.position);
      l.center.z -= 0.034 * bone.scale.z;
      l.radii.set(0.061, 0.056, 0.051).multiply(bone.scale);
      l.depth = 0;
      l.push.setScalar(0);
      for (const h of this.hands) {
        this.sample(l, h.heel, 0.024);
        this.sample(l, h.knuckle, 0.021);
        this.sample(l, h.tip, 0.016);
      }
      const hand = this.hands[i];
      this.armWeights[i] = hand.upper.solve(hand.reach, l, this.inverse, this.parent, dt, settings.support);
      // Immediate resistance on approach, slower release after the palm lifts.
      const tau = l.push.lengthSq() > l.load.lengthSq() ? 0.019 : 0.085;
      l.load.lerp(l.push, dt > 0 ? 1 - Math.exp(-dt / tau) : 1);
      if (l.load.lengthSq() < 1e-12) l.load.setScalar(0);
      l.compression = l.load.length();
      const gain = 1.04 - 0.38 * settings.support;
      bone.position.x += l.load.x * gain;
      bone.position.z += l.load.z * gain * 0.70;
      bone.position.y += l.load.y * 0.48 + l.compression * 0.18;
      bone.scale.z *= 1 - 2.8 * l.compression;
      bone.scale.y *= 1 + 2.2 * l.compression;
    }

    // Equal and opposite reactions. Account for vertical and depth offsets
    // before splitting overlap between translation and transverse compression.
    const [a, b] = this.lobes;
    const A = a.spring.bone, B = b.spring.bone;
    const dy = (A.position.y - B.position.y) / (a.radii.y + b.radii.y);
    const dz = (A.position.z - B.position.z) / (a.radii.z + b.radii.z);
    const span = (a.radii.x + b.radii.x) * Math.sqrt(Math.max(0, 1 - dy*dy - dz*dz));
    this.overlap = Math.max(0, span - (A.position.x - B.position.x));
    for (const l of this.lobes) {
      const bone = l.spring.bone;
      const flatten = clamp(0.78 * this.overlap / Math.max(0.001, span), 0, 0.27);
      bone.position.x += l.side * (this.overlap - flatten * span) / 2;
      bone.scale.x *= 1 - flatten;
      bone.scale.y *= 1 + flatten * 0.28;
      bone.scale.z *= 1 + flatten * 0.16;
      bone.position.z += flatten * 0.012;
      bone.updateMatrixWorld(true);
    }

    // The same pressure fields span the garment, its trim and the skin.
    this.weights[0] = clamp(a.compression / 0.019, 0, 1);
    this.weights[1] = clamp(b.compression / 0.019, 0, 1);
    this.weights[2] = MathUtils.smoothstep(this.overlap, 0, 0.023);
    for (const mesh of this.surfaces) {
      for (let i = 0; i < 3; i++) mesh.morphTargetInfluences[i] = this.weights[i];
      const dict = mesh.morphTargetDictionary;
      if (dict.UpperArm_L != null && dict.UpperArm_R != null) {
        mesh.morphTargetInfluences[dict.UpperArm_L] = this.armWeights[0];
        mesh.morphTargetInfluences[dict.UpperArm_R] = this.armWeights[1];
      }
    }
  }
}
