import { MathUtils, Quaternion, Vector3 } from 'three';

// Retarget the palm without stretching either arm segment. Preserve the
// animated elbow plane, forearm twist and wrist orientation.
export class ArmReach {
  constructor(hand, side) {
    this.hand = hand;
    this.elbow = hand.parent;
    this.arm = this.elbow.parent;
    this.side = side;
    this.shoulder = new Vector3();
    this.upper = new Vector3();
    this.lower = new Vector3();
    this.target = new Vector3();
    this.pole = new Vector3();
    this.delta = new Vector3();
    this.parentQ = new Quaternion();
    this.armQ = new Quaternion();
    this.elbowQ = new Quaternion();
    this.handQ = new Quaternion();
    this.turn = new Quaternion();
    this.original = [this.arm, this.elbow, hand].map(j => [j, new Quaternion()]);
    this.applied = false;
  }

  restore() {
    if (!this.applied) return;
    for (const [joint, q] of this.original) joint.quaternion.copy(q);
    this.arm.updateMatrixWorld(true);
    this.applied = false;
  }

  deflect(chest, distance) {
    if (!this.applied) {
      for (const [joint, q] of this.original) q.copy(joint.quaternion);
      this.applied = true;
    }
    const { arm, elbow, shoulder, upper, target } = this;
    shoulder.setFromMatrixPosition(arm.matrixWorld);
    upper.setFromMatrixPosition(elbow.matrixWorld).sub(shoulder);
    chest.getWorldQuaternion(this.parentQ);
    target.set(this.side * distance, 0, 0).applyQuaternion(this.parentQ).add(upper);
    arm.parent.getWorldQuaternion(this.parentQ);
    this.armQ.multiplyQuaternions(this.parentQ, arm.quaternion);
    this.elbowQ.multiplyQuaternions(this.armQ, elbow.quaternion);
    this.armQ.premultiply(this.turn.setFromUnitVectors(upper.normalize(), target.normalize()));
    arm.quaternion.multiplyQuaternions(this.parentQ.invert(), this.armQ);
    elbow.quaternion.multiplyQuaternions(this.armQ.invert(), this.elbowQ);
    arm.updateMatrixWorld(true);
  }

  fit(chest, amount, correction = 0) {
    if (!amount && !correction) return;
    for (const [joint, q] of this.original) q.copy(joint.quaternion);
    this.applied = true;
    const { arm, elbow, hand, shoulder, upper, lower, target, pole, delta } = this;
    shoulder.setFromMatrixPosition(arm.matrixWorld);
    upper.setFromMatrixPosition(elbow.matrixWorld).sub(shoulder);
    lower.setFromMatrixPosition(hand.matrixWorld).sub(shoulder).sub(upper);
    const a = upper.length(), b = lower.length();
    chest.getWorldQuaternion(this.parentQ);
    delta.set(this.side * 0.041, 0.004, 0.083).multiplyScalar(amount);
    delta.x += this.side * 0.735 * correction;
    delta.z += 0.678 * correction;
    delta.applyQuaternion(this.parentQ);
    target.addVectors(upper, lower).add(delta);
    const d = MathUtils.clamp(target.length(), Math.abs(a - b) + 1e-5, a + b - 1e-5);
    target.normalize();
    pole.copy(upper).addScaledVector(target, -upper.dot(target));
    if (pole.lengthSq() < 1e-10) return;
    const along = (a*a - b*b + d*d) / (2*d);
    pole.setLength(Math.sqrt(Math.max(0, a*a - along*along))).addScaledVector(target, along);
    arm.parent.getWorldQuaternion(this.parentQ);
    this.armQ.multiplyQuaternions(this.parentQ, arm.quaternion);
    this.elbowQ.multiplyQuaternions(this.armQ, elbow.quaternion);
    this.handQ.multiplyQuaternions(this.elbowQ, hand.quaternion);
    target.multiplyScalar(d).sub(pole);
    this.armQ.premultiply(this.turn.setFromUnitVectors(upper.normalize(), pole.normalize()));
    this.elbowQ.premultiply(this.turn.setFromUnitVectors(lower.normalize(), target.normalize()));
    arm.quaternion.multiplyQuaternions(this.parentQ.invert(), this.armQ);
    elbow.quaternion.multiplyQuaternions(this.armQ.invert(), this.elbowQ);
    hand.quaternion.multiplyQuaternions(this.elbowQ.invert(), this.handQ);
    arm.updateMatrixWorld(true);
  }
}
