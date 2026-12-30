import { ChestContact } from './chestContact.js';
import { TissueSpring } from './secondaryMotion.js';
import { AnimationMixer, AnimationClip } from 'three';

// Rebase each fade on the live weights, including when a switch interrupts a fade.
export class MotionPlayer {
  constructor(root, initial = 'Idle') {
    this.root = root;
    this.clips = root.animations.filter(c => c.duration > 0 && c.tracks.length);
    this.rate = 1;
    this.settings = {
      chest: { size: 1, softness: 0.68, support: 0.5, damping: 0.45, strength: 1 },
      glute: { size: 1, support: 0.5, damping: 0.45, strength: 1 },
    };
    this.springs = [];
    root.traverse(node => {
      if (node.isBone && Object.hasOwn(this.settings, node.userData.springRegion)) this.springs.push(new TissueSpring(node));
    });
    this.contact = ChestContact.create(root, this.springs);
    if (this.springs.length) {
      // External viewers use baked motion and pressure. Replace only those tracks here.
      const baked = new Set(this.springs.flatMap(s => [s.bone.name + '.position', s.bone.name + '.scale']));
      for (const rim of this.contact?.rims ?? []) baked.add(rim.bone.name + '.position');
      for (const surface of this.contact?.surfaces ?? []) baked.add(surface.name + '.morphTargetInfluences');
      this.clips = this.clips.map(c => new AnimationClip(c.name, c.duration,
        c.tracks.filter(track => !baked.has(track.name)), c.blendMode));
    }
    this.swayIndex = this.clips.findIndex(c => c.name === 'Sway');
    this.contactIndex = this.clips.findIndex(c => c.name === 'Contact');
    this.mixer = new AnimationMixer(root);
    this.active = new Map();
    this.index = -1;
    this.paused = false;
    if (this.clips.length) {
      this.select(Math.max(0, this.clips.findIndex(c => c.name === initial)));
    }
  }

  select(index) {
    if (!this.clips[index] || this.index === index) return;
    this.paused = false;
    this.fade = this.index < 0 ? 1 : 0;
    const previous = this.index;
    this.index = index;
    if (!this.active.has(index)) {
      const action = this.mixer.clipAction(this.clips[index]).reset().setEffectiveWeight(0).play();
      this.active.set(index, { action });
    }
    for (const { action } of this.active.values()) action.setEffectiveTimeScale(1);
    // Both gaits start on the same heel strike. Match the supporting foot
    // and keep both phases together through the fade, even on quick reversals.
    const from = this.clips[previous], to = this.clips[index];
    if ((from?.name === 'Walk' && to.name === 'Catwalk') ||
        (from?.name === 'Catwalk' && to.name === 'Walk')) {
      const outgoing = this.active.get(previous).action;
      this.active.get(index).action.time = outgoing.time * to.duration / from.duration;
      outgoing.setEffectiveTimeScale(from.duration / to.duration);
    }
    for (const entry of this.active.values()) entry.from = entry.action.getEffectiveWeight();
    if (this.fade === 1) this.update(0);
  }

  update(dt) {
    if (this.paused || this.index < 0) return;
    const elapsed = Math.min(dt, 0.1) * this.rate;
    const count = this.springs.length ? Math.max(1, Math.ceil(elapsed * 90)) : 1;
    for (let n = 0; n < count; n++) this.advance(elapsed / count);
    this.contact?.fitSurface(elapsed);
  }

  advance(dt) {
    this.fade = Math.min(1, this.fade + dt / 0.28);
    const k = this.fade * this.fade * (3 - 2 * this.fade);
    for (const [i, { action, from }] of this.active) {
      if (i !== this.index && this.fade === 1) {
        action.stop();
        this.active.delete(i);
      } else {
        action.setEffectiveWeight(from * (1 - k) + (i === this.index ? k : 0));
      }
    }
    this.contact?.restoreArms();
    this.mixer.update(dt);
    // Picking and surface-bound droplets read bone matrices before the render pass.
    this.root.updateMatrixWorld(true);
    for (const spring of this.springs) spring.step(dt, this.settings[spring.region]);
    this.solveContact(dt);
  }

  // Scrubbing evaluates the requested pose without treating the time jump
  // as an impulse. Resume regular time integration on the next Play.
  seekContact(fraction) {
    if (this.index < 0 || this.index !== this.contactIndex) return;
    this.paused = true;
    this.fade = 1;
    const duration = this.clips[this.index].duration;
    this.active.get(this.index).action.time = Math.min(duration - 1e-6, Math.max(0, duration * fraction));
    this.advance(0);
    this.contact?.fitSurface();
  }

  // Replay a short lead-in so the spring and pressure history follows the
  // requested frame, independent of the direction of the scrub.
  seekSwayFrame(frame) {
    if (this.index < 0 || this.index !== this.swayIndex || !Number.isFinite(frame)) return;
    const last = Math.max(0, Math.round(this.clips[this.index].duration * 60) - 1);
    const end = Math.min(last, Math.max(0, Math.round(frame)));
    const steps = Math.min(end, 36);
    this.paused = true;
    this.fade = 1;
    this.active.get(this.index).action.time = (end - steps) / 60;
    this.advance(0);
    for (let i = 0; i < steps * 2; i++) this.advance(1/120);
    this.contact?.fitSurface();
  }

  solveContact(dt) {
    const weight = this.active.get(this.contactIndex)?.action.getEffectiveWeight() || 0;
    const sway = this.active.get(this.swayIndex)?.action.getEffectiveWeight() || 0;
    this.contact?.solve(dt, this.settings.chest, weight, sway);
  }

  refreshShape() {
    if (this.paused && this.index >= 0 && this.index === this.swayIndex) {
      this.seekSwayFrame(this.active.get(this.index).action.time * 60);
      return;
    }
    this.contact?.restoreArms();
    for (const spring of this.springs) spring.pose(this.settings[spring.region]);
    this.solveContact(0);
    this.contact?.fitSurface();
  }

  dispose() {
    this.contact?.restoreArms();
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
    this.active.clear();
  }
}
