import { Matrix4, Vector3, MathUtils } from 'three';

// Resolve the last few millimetres after the soft volumes have responded.
// Sample the actual skinned garment and hand in an oblique, chest-local frame.
// Only the Contact reach uses this IK correction. Other clips keep their poses.
const N = 48;
const CELL = 0.005;
const sideX = 0.735;
const frontZ = Math.sqrt(1 - sideX * sideX);

export class PalmSurface {
  constructor(meshes) {
    this.parts = [];
    this.gaps = new Map();
    this.grid = new Float32Array(N*N);
    this.frame = new Matrix4();
    this.point = new Vector3();
    for (const mesh of meshes) {
      if (!mesh.isSkinnedMesh) continue;
      const p = mesh.geometry.attributes.position;
      const fingers = new Map();
      const { skinIndex } = mesh.geometry.attributes;
      const pads = mesh.skeleton.bones.map(bone => bone.userData.fingerPad ? bone
        : bone.children.find(child => child.userData.fingerPad));
      const hands = [[], []], torso = [[], []];
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), side = x > 0 ? 0 : 1;
        if (Math.abs(x) > 0.59) {
          hands[side].push(i);
          // The asset stores the strongest skin influence first.
          const pad = pads[skinIndex.getX(i)];
          if (pad) fingers.set(i, pad);
        }
        if (Math.abs(x) < 0.15 && p.getY(i) > 1.13 && p.getY(i) < 1.34 && p.getZ(i) > 0.01) {
          torso[side].push(i);
        }
      }
      this.parts.push({ mesh, hands, torso, fingers });
    }
  }

  clearance(index, inverse, reuseGrid = false) {
    const grid = this.grid, p = this.point;
    const sign = index === 0 ? 1 : -1;
    this.gaps.clear();
    if (!reuseGrid) grid.fill(-Infinity);
    let excess = -Infinity;
    // First project the outer surface, then find the closest palmar point.
    for (const hand of [false, true]) {
      if (reuseGrid && !hand) continue;
      for (const part of this.parts) {
        const mesh = part.mesh;
        this.frame.multiplyMatrices(inverse, mesh.matrixWorld);
        for (const id of (hand ? part.hands : part.torso)[index]) {
          mesh.getVertexPosition(id, p).applyMatrix4(this.frame);
          const x = p.x * sign;
          const i = Math.floor((frontZ*x - sideX*p.z) / CELL + N/2);
          const j = Math.floor((p.y - 0.06) / CELL + N/2);
          if (i < 1 || i >= N-1 || j < 1 || j >= N-1) continue;
          const key = i + j*N, depth = sideX*x + frontZ*p.z;
          if (!hand) grid[key] = Math.max(grid[key], depth);
          else {
            let local = -Infinity;
            for (let dy = -1; dy <= 1; dy++) {
              for (let dx = -1; dx <= 1; dx++) {
                const gap = grid[key + dx + dy*N] - depth;
                local = Math.max(local, gap - 0.003 * (dx*dx + dy*dy));
              }
            }
            excess = Math.max(excess, local);
            const finger = part.fingers.get(id);
            if (finger) this.gaps.set(finger, Math.max(local, this.gaps.get(finger) ?? -Infinity));
          }
        }
      }
    }
    return Number.isFinite(excess) ? MathUtils.clamp(excess, -0.016, 0.025) : 0;
  }
}
