import * as THREE from 'three';

const PI2 = Math.PI * 2;

function fract(x) { return x - Math.floor(x); }

/**
 * Procedurally generates a seamlessly tileable, hardware-mipmapped nylon tricot/jersey
 * knit texture (512x512 RGBA):
 *   R, G: tangent-space yarn micro-normal (encoded 0..255, 128 = 0)
 *   B:    yarn density / height (1 = thread core, 0 = open knit pore)
 *   A:    micro-filament sheen phase per loop
 */
export function createWeaveTexture(size = 512, anisotropy = 16) {
  const loops = 4; // 4x4 interlocking knit stitches per tile
  const height = new Float32Array(size * size);
  const sheen = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = (y / size) * loops;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * loops;

      // Interlocking jersey/tricot knit: two shifted diamond/V-loop sub-grids
      // Row-offset brick phase gives the iconic diagonal micro-mesh of sheer nylon
      const row = Math.floor(v);
      const fu = fract(u + (row & 1) * 0.5) - 0.5;
      const fv = fract(v) - 0.5;

      // Left and right V-legs of the knit loop (symmetric curved yarn strands)
      const curve = 0.12 * Math.cos(fv * Math.PI);
      const dLeft = Math.abs(fu + 0.23 - 0.22 * fv - curve * 0.35);
      const dRight = Math.abs(fu - 0.23 + 0.22 * fv + curve * 0.35);

      // Horizontal sinker / interlock bar connecting adjacent loops
      const sinker = Math.abs(fv + 0.18 * Math.cos(fu * PI2));

      // Cylindrical rounded cross-section of nylon multifilament yarn
      const yarnProfile = (d, rad) => {
        const t = Math.min(1, d / rad);
        return Math.sqrt(Math.max(0, 1 - t * t));
      };

      const hL = yarnProfile(dLeft, 0.165);
      const hR = yarnProfile(dRight, 0.165);
      const hS = yarnProfile(sinker, 0.155) * 0.82;

      // Smooth max blending where yarns cross over/under each other
      const overUnder = 0.5 + 0.5 * Math.sin((fu * 2 + fv * 2) * Math.PI);
      const hCross = Math.max(hL * (0.85 + 0.15 * overUnder), hR * (1.0 - 0.15 * overUnder));
      const h = Math.max(hCross, hS * 0.9);

      // Subtle micro-twist along each strand
      const twist = 0.04 * Math.sin((u * 3 + v * 5) * PI2);
      const idx = y * size + x;
      height[idx] = Math.max(0, Math.min(1, h + twist * h));
      sheen[idx] = Math.max(0, Math.min(1, 0.5 + 0.5 * Math.sin((u - v) * PI2) * h));
    }
  }

  const data = new Uint8Array(size * size * 4);
  const strength = 2.6;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const hL = height[y * size + xm], hR = height[y * size + xp];
      const hD = height[ym * size + x], hU = height[yp * size + x];
      let nx = (hL - hR) * strength;
      let ny = (hD - hU) * strength;
      const nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv;

      const idx = y * size + x;
      const o = idx * 4;
      data[o] = Math.round((nx * 0.5 + 0.5) * 255);
      data[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round(height[idx] * 255);
      data[o + 3] = Math.round(sheen[idx] * 255);
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Seamless tileable horizontal compression wrinkle map (for ankle creases & pull folds):
 *   R, G: tangent-space normal
 *   B:    wrinkle height (0.5 = neutral)
 *   A:    bunching/AO factor (1 = deep crease trough)
 */
export function createWrinkleTexture(size = 512, anisotropy = 8) {
  // Periodic hash-based value noise so the tile wraps seamlessly in both X and Y
  const hash = (ix, iy, px, py) => {
    const x = ((ix % px) + px) % px;
    const y = ((iy % py) + py) % py;
    const n = Math.sin(x * 127.1 + y * 311.7 + px * 17.3) * 43758.5453123;
    return fract(n);
  };
  const pnoise = (u, v, px, py) => {
    const x = u * px, y = v * py;
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy, px, py), b = hash(ix + 1, iy, px, py);
    const c = hash(ix, iy + 1, px, py), d = hash(ix + 1, iy + 1, px, py);
    return (a + (b - a) * ux) + ((c + (d - c) * ux) - (a + (b - a) * ux)) * uy;
  };

  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Anisotropic horizontal folds: low freq in U, high freq in V
      const warp = (pnoise(u, v, 4, 8) - 0.5) * 0.08 + (pnoise(u, v, 8, 16) - 0.5) * 0.03;
      const vw = v + warp;
      // Sharp-trough fabric folds (abs(sin) creates realistic pinched crease valleys!)
      const f1 = Math.pow(Math.abs(Math.sin(vw * Math.PI * 10)), 0.65);
      const f2 = Math.pow(Math.abs(Math.sin(vw * Math.PI * 22 + pnoise(u, v, 6, 6) * 3.1)), 0.75);
      const env = 0.45 + 0.55 * pnoise(u, v, 3, 6);
      const h = (f1 * 0.62 + f2 * 0.38) * env;
      height[y * size + x] = h;
    }
  }

  const data = new Uint8Array(size * size * 4);
  const strength = 3.2;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const hL = height[y * size + xm], hR = height[y * size + xp];
      const hD = height[ym * size + x], hU = height[yp * size + x];
      let nx = (hL - hR) * strength;
      let ny = (hD - hU) * strength;
      const inv = 1 / Math.hypot(nx, ny, 1);
      nx *= inv; ny *= inv;

      const h = height[y * size + x];
      const creaseAO = Math.max(0, Math.min(1, 1 - h * 1.35));
      const o = (y * size + x) * 4;
      data[o] = Math.round((nx * 0.5 + 0.5) * 255);
      data[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round(h * 255);
      data[o + 3] = Math.round(creaseAO * 255);
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}
