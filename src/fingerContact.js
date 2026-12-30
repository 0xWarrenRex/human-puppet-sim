import { MathUtils, Quaternion, Vector3 } from 'three';

// A pad is stored in the distal joint's local frame. The authored rotations
// supply the reach, opposition and release. Fit only the remaining distance.
export class FingerContact {
  constructor(wrist, side) {
    this.side = side;
    this.digits = [];
    this.applied = false;
    wrist.traverse(tip => {
      if (!tip.userData.fingerPad || tip.parent?.parent?.parent !== wrist) return;
      const bones = [tip.parent.parent, tip.parent, tip];
      const pad = new Vector3().fromArray(tip.userData.fingerPad);
      const lengths = [bones[1].position.length(), tip.position.length(), pad.length()];
      // Relative rotations from base to tip. The leverage decreases distally.
      const ratios = tip.name.startsWith('Thumb') ? [0.36, 0.40, 0.24] : [0.44, 0.34, 0.22];
      const lever = lengths[0] * ratios[0] + lengths[1] * (ratios[0] + ratios[1]) + lengths[2];
      this.digits.push({ bones, pad, ratios, lever, angle: 0, point: new Vector3(),
        saved: bones.map(() => new Quaternion()) });
    });
  }

  sample(inverse) {
    for (const { bones, point, pad } of this.digits) {
      point.copy(pad).applyMatrix4(bones[2].matrixWorld).applyMatrix4(inverse);
    }
  }

  release() {
    for (const digit of this.digits) digit.angle = 0;
  }

  fit(surface, shift, blend, dt) {
    for (const digit of this.digits) {
      const { bones, saved, ratios, lever } = digit;
      const gap = surface.gaps.get(bones[2]);
      // Only curl toward nearby cloth. Never pull a digit across empty space.
      const distance = shift - gap;
      const near = Number.isFinite(distance) && lever > 0
        ? 1 - MathUtils.smoothstep(distance, 0.038, 0.063) : 0;
      const target = near ? MathUtils.clamp(1.55 * distance / lever, -0.12, 0.64) * blend * near : 0;
      // Limit the angular speed when the closest surface sample switches.
      // Seeking evaluates the target directly, without carrying stale pressure.
      const delta = (target - digit.angle) * (1 - Math.exp(-dt / 0.034));
      digit.angle = dt > 0 ? digit.angle + MathUtils.clamp(delta, -3.8 * dt, 3.8 * dt) : target;
      for (let i = 0; i < bones.length; i++) {
        saved[i].copy(bones[i].quaternion);
        bones[i].rotateZ(-this.side * digit.angle * ratios[i]);
      }
      bones[0].updateMatrixWorld(true);
    }
    this.applied = true;
  }

  restore() {
    if (!this.applied) return;
    for (const { bones, saved } of this.digits) {
      for (let i = 0; i < bones.length; i++) bones[i].quaternion.copy(saved[i]);
      bones[0].updateMatrixWorld(true);
    }
    this.applied = false;
  }
}
