// Dimensionless pressure response. Keep the collision constraint immediate,
// but let the displaced tissue and garment settle on their own time scales.
export class Compliance {
  value = 0;
  velocity = 0;

  step(dt, target, { softness = 0.68, damping, support, strength }) {
    if (!(dt > 0 && dt <= 0.12 && strength && softness)) {
      this.velocity = 0;
      this.value = target;
      return target;
    }
    const omega = 2 * Math.PI * (3.8 - 2.15 * softness + 0.75 * support);
    const drag = 2 * omega * (0.24 + damping * 0.52 + support * 0.14 - softness * 0.12);
    const steps = Math.ceil(dt * 240);
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.velocity += ((target - this.value) * omega * omega - drag * this.velocity) * h;
      this.value += this.velocity * h;
    }
    if (Math.abs(this.value - target) + Math.abs(this.velocity) < 1e-5) {
      this.value = target;
      this.velocity = 0;
    }
    return target + (this.value - target) * Math.min(1, strength);
  }
}
