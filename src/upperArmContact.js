import { MathUtils, Vector3 } from 'three';

// All distances in metres in the moving chest frame. Project the nearest
// point on the upper arm, excluding the shoulder joint and elbow crease.
export class UpperArmContact {
  constructor() {
    this.start = new Vector3();
    this.axis = new Vector3();
    this.delta = new Vector3();
    this.load = 0;
  }

  solve(reach, lobe, inverse, chest, dt, support, softness = 0.68) {
    const { start, axis, delta } = this;
    const { side, center, radii, spring } = lobe;
    start.setFromMatrixPosition(reach.arm.matrixWorld).applyMatrix4(inverse);
    axis.setFromMatrixPosition(reach.elbow.matrixWorld).applyMatrix4(inverse).sub(start);
    const lengthSq = Math.max(1e-8, axis.lengthSq());
    const t = MathUtils.clamp(delta.subVectors(center, start).dot(axis) / lengthSq, 0.18, 0.92);
    delta.multiplyScalar(-1).addScaledVector(axis, t);
    const distance = delta.length();
    const radius = 0.037 - 0.009 * t;
    const supportRadius = delta.multiply(radii).length() / Math.max(distance, 1e-6);
    // The outer fold below the shoulder moves less than the front pivot.
    // A second contact patch catches high reaches and smaller body sizes.
    delta.set(0.088 * side, 0.092, 0.054).sub(start);
    const u = MathUtils.clamp(delta.dot(axis) / lengthSq, 0.2, 0.8);
    const outer = 0.075 - 0.009 * u - delta.addScaledVector(axis, -u).length();
    const depth = Math.max(0, radius + supportRadius - distance, outer);
    const target = Math.tanh(depth / 0.027);
    this.load += (target - this.load) * (dt ? 1 - Math.exp(-dt / (target > this.load ? 0.02 : 0.085)) : 1);
    if (this.load < 0.0001) this.load = 0;
    if (!this.load) return 0;

    const bone = spring.bone;
    const amount = this.load * (1.15 - 0.3 * support);
    bone.position.x -= side * 0.024 * amount;
    bone.position.y -= 0.004 * amount;
    bone.position.z += 0.009 * amount;
    bone.scale.x *= 1 - 0.026 * amount;
    bone.scale.y *= 1 + 0.012 * amount;
    bone.scale.z *= 1 + 0.014 * amount;
    // The tissue yields first. Rotate the shoulder to resolve excess travel
    // without lengthening the upper arm or changing the forearm direction.
    const excess = Math.max(0, depth - amount * (0.027 + 0.011 * softness));
    if (excess > 0) reach.deflect(chest, Math.min(0.108, excess / t));
    return this.load;
  }
}
