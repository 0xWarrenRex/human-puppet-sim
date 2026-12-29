import { Vector3, MathUtils } from 'three';

// Half-second composition keys for the portrait take. X, top and head width
// use a 202 by 360 framing guide. The last column is camera pitch in degrees.
const keys = [
  [116,5,109,29],[114,6,105,30],[94,28,85,31],[72,41,78,33],
  [72,46,77,33],[84,41,78,32],[87,38,86,31],[78,18,97,30],
  [68,12,100,29],[85,7,102,29],[104,8,101,28],[104,7,96,29],
  [87,25,82,30],[90,30,82,32],[94,35,79,32],[78,30,79,33],
  [66,37,75,33],[78,32,83,32],[90,31,87,31],[87,27,86,31],
  [83,24,83,30],[84,23,85,30],[82,9,97,29],[87,6,106,28],
  [96,6,106,28],[105,6,108,28],[95,10,104,29],[96,6,105,29],
  [86,6,103,30],[79,13,99,30],[81,6,104,30],[94,9,102,29],
];
const head = new Vector3();
const offset = new Vector3();

function cubic(t, a, b, c, d) {
  const v = 0.5 * (c - a), w = 0.5 * (d - b);
  return b + t * (v + t * (3*(c-b)-2*v-w + t*(2*(b-c)+v+w)));
}

export function followShot(camera, target, mask, time) {
  const frame = time * 2;
  const index = Math.floor(frame);
  const at = n => keys[(index + n + keys.length) % keys.length];
  const [x, top, width, pitch] = at(0).map((v, i) =>
    cubic(frame-index, at(-1)[i], v, at(1)[i], at(2)[i]));
  head.copy(mask.local).applyMatrix4(mask.bone.matrixWorld);
  const height = 0.162 * 360 / width;
  const distance = height * 0.5 / Math.tan(MathUtils.degToRad(camera.fov / 2));
  camera.rotation.set(-MathUtils.degToRad(pitch - 10), 0, 0);
  // Keep the same vertical framing on wide screens. Leave room for the HUD.
  const y = (top + width * 0.79) / 360 + 0.043 * MathUtils.smoothstep(102 - width, 0, 26);
  // Re-centre the lower hanging pose as the shot moves in.
  const lift = 0.037 * MathUtils.smoothstep(width, 79, 87);
  offset.set((x - 101) / 360 * height, (0.5 - y + lift) * height, -distance);
  camera.position.copy(head).sub(offset.applyQuaternion(camera.quaternion));
  target.copy(camera.position).add(offset.set(0,0,-distance).applyQuaternion(camera.quaternion));
  camera.updateMatrixWorld();
}
