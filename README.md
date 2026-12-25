# Stocking Sim (Three.js Reusable Plugin + Interactive Demo)

High-resolution sheer nylon stocking & pantyhose material and interactive cloth simulation plugin for Three.js humanoids (supports both rigged `SkinnedMesh` and unrigged static `Mesh`).

## Features

- **Welded-Normal Adaptive PN-Triangle Tessellation (`tessellatePN`)**: Refines leg geometry into ~50k seamless curved triangles without UV seam cracks or inflating upper-body triangle counts, with automatic subdivision budgeting for custom uploaded models.
- **Universal Model Upload & Auto Leg Detection**:
  - Load local `.glb`, `.gltf`, `.vrm`, `.fbx`, and `.obj` characters via upload button or drag-and-drop (bundled with offline Draco and Meshopt decoders).
  - Automatic bone-weight leg detection across Blender/Rigify/Auto-Rig Pro/Mixamo/VRM/Unity/UE/MMD naming conventions, plus geometric crotch-gap fallback for unrigged static meshes.
  - 1-click target mesh selector, 180° model flip, and non-target clothing visibility toggle.
- **Localized Elastic Cloth Simulation (`StockingCloth`)**:
  - Geodesic concave elastic cone deformation + XPBD local relaxation + O(1) 2D polar leg-surface collision.
  - Two-pass double-sided (`BackSide` + `FrontSide`) translucent rendering with stretch-induced knit pore opening and snappy recoil upon release.
  - Pull beyond threshold distance to rupture into an organic tear.
- **Photorealistic Sheer Nylon Shader**:
  - Hardware-mipmapped procedural interlocking knit weave & ankle compression wrinkle textures (branch-cut-free cylindrical mapping).
  - Beer-Lambert grazing optical thickness, velvety frost/matte haze that clears under stretch, and dense silhouette boundary contour.
  - Anisotropic Kajiya-Kay nylon sheen, directional rim scatter, and LOD-locked crisp pinpoint pearl micro-glints.
  - Diverse randomized organic SDF tears (slits, ovals, peanuts, multi-hole clusters) with smooth-min merging, razor-thin silky rolled rims, and short wispy feathered vertical fiber runs.
- **Adjustable Length & Extensible Types**: Smoothly adjust thigh-high length from calf to upper thigh with ribbed matte welt cuff and synchronized flesh indentation, or switch to full pantyhose; register custom presets and cut types at runtime.

## Quick Start

```bash
npm install
npm run dev
```

Build production bundle:

```bash
npm run build
```

## Plugin Integration

```js
import {
  StockingSystem,
  StockingInteraction,
  registerPreset,
  registerType,
} from './src/stocking/index.js';

const stockings = new StockingSystem(bodyMesh, {
  preset: 'black',       // 'black' | 'white' | 'oilBlack' | 'nude' | 'grey'
  type: 'thighHigh',     // 'thighHigh' | 'pantyhose'
  length: 0.85,          // 0 (calf) -> 1 (upper thigh root)
  subdivision: 'auto',   // 'auto' | 1..4
  renderer,
});

const interaction = new StockingInteraction(stockings, {
  camera,
  domElement: renderer.domElement,
  controls,
});

// Register custom presets at runtime:
registerPreset('burgundy', {
  label: '酒红丝袜 (25D)',
  color: '#3a0d16',
  frostColor: '#6e2a38',
  denier: 25,
});

// In your animation loop:
interaction.update(dt);
stockings.update(dt, elapsed, { key, fill, rim, hemi });
```
