import { Vector3, Quaternion, MathUtils } from 'three';

// The rest pose already includes gravity. Measure changes in anchor velocity
// in world space, then resolve the inertial response in the parent frame.
export class TissueSpring {
  constructor(bone) {
    this.bone = bone;
    this.region = bone.userData.springRegion;
    this.rest = bone.position.clone();
    this.base = this.rest.clone();
    this.displacement = new Vector3();
    this.anchor = new Vector3();
    this.prev = new Vector3();
    this.velocity = new Vector3();
    this.delta = new Vector3();
    this.previousVelocity = new Vector3();
    this.offset = new Vector3();
    this.speed = new Vector3();
    this.rotation = new Quaternion();
    this.lastDt = 0;
    this.started = false;
  }

  // Scale around the local tissue attachment, not the torso or entire pelvis.
  // The same joint drives the skin, trim, clothing and any overlaid hosiery.
  pose({ size, strength }) {
    const d = size - 1;
    const hip = this.region === 'glute';
    this.bone.scale.set(1 + d * (hip ? 0.57 : 0.64), 1 + d * 0.44, 1 + d * 0.58);
    this.base.copy(this.rest);
    this.base.z += d * (hip ? -0.061 : 0.065);
    this.base.x += d * Math.sign(this.rest.x) * (hip ? 0.021 : 0.009);
    this.bone.position.copy(this.base);
    if (strength) this.bone.position.add(this.displacement);
    this.bone.updateMatrixWorld(true);
  }

  step(dt, settings) {
    const { support, damping, strength } = settings;
    const hip = this.region === 'glute';
    const parent = this.bone.parent;
    this.anchor.copy(this.rest).applyMatrix4(parent.matrixWorld);
    this.delta.subVectors(this.anchor, this.prev);
    this.prev.copy(this.anchor);
    // Teleports and facing changes must not kick the springs.
    if (!this.started || dt <= 0 || dt > 0.12 || this.delta.length() > 0.12 || !strength) {
      this.started = true;
      this.velocity.setScalar(0);
      this.offset.setScalar(0);
      this.speed.setScalar(0);
      this.lastDt = 0;
      this.displacement.setScalar(0);
      this.pose(settings);
      return;
    }
    this.delta.divideScalar(dt);
    this.previousVelocity.copy(this.velocity);
    // A short velocity filter suppresses acceleration spikes at linear GLB
    // keyframes, especially when slow playback samples a key many times.
    if (this.lastDt) {
      const interval = (dt + this.lastDt) * 0.5;
      this.velocity.lerp(this.delta, 1 - Math.exp(-interval / 0.017));
      this.delta.subVectors(this.velocity, this.previousVelocity).divideScalar(dt);
    } else {
      this.velocity.copy(this.delta);
      this.delta.setScalar(0);
    }
    this.lastDt = dt;
    this.delta.applyQuaternion(parent.getWorldQuaternion(this.rotation).invert());
    const stiffness = hip ? 1 : 1.17 - 0.31 * (settings.softness ?? 0.68);
    const omega = 2 * Math.PI * ((hip ? 2.72 : 2.59) + 1.95 * support) * stiffness;
    const drag = 2 * omega * (0.18 + damping * 0.54 + support * 0.12);
    // Stiffer across the body than along the direction of gravity.
    for (const axis of ['x', 'y', 'z']) {
      const vertical = axis === 'y';
      const k = omega * omega * (vertical ? 1 : 1.45);
      const limit = (vertical ? (hip ? 0.033 : 0.038) : 0.016) * (1 - support * 0.39);
      const force = -MathUtils.clamp(this.delta[axis], -28, 28) * (vertical ? 1.60 : (hip ? 1.04 : 0.74));
      let x = this.offset[axis], v = this.speed[axis];
      const steps = Math.ceil(dt * 240);
      const h = dt / steps;
      for (let n = 0; n < steps; n++) {
        v += (force - drag * v - k * x) * h;
        x += v * h;
      }
      this.offset[axis] = x;
      this.speed[axis] = v;
      this.displacement[axis] = limit * Math.tanh(strength * x / limit);
    }
    this.pose(settings);
  }
}
