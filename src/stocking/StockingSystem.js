import * as THREE from 'three';
import { MAX_CUTS, MAX_HOLES, HOLE_TEXELS, HOLE_TEX_W, deformPars, stockingVertex, stockingFragment } from './shaders.js';
import { STOCKING_PRESETS, STOCKING_TYPES, denierToOpacity } from './presets.js';
import { tessellatePN } from './tessellate.js';
import { createWeaveTexture, createWrinkleTexture } from './textures.js';
import { StockingLiquid } from './StockingLiquid.js';
import { StockingCloth } from './StockingCloth.js';

// Broad cross-ecosystem bone name matchers:
// Blender Rigify / Auto-Rig Pro / Tripo / Mixamo / VRM / Unity Humanoid / Unreal / MMD (JP/CN)
const LEG_RE = /(thigh|upleg|upper_?leg|lower_?leg|calf|shin|knee|foot|ankle|toe|(?<![a-z])leg(?![a-z])|leg[._\- ]|左足|右足|ひざ|足首|つま先|大腿|小腿|脚|膝)/i;
const LEG_EXCLUDE_RE = /(ik|pole|ref|fk_pole|arm|hand|finger|wrist|elbow|shoulder|clavicle|head|neck|hair|breast|skirt|cloth|weapon)/i;
const THIGH_RE = /(thigh|upleg|upper_?leg|大腿|太もも|左足(?!首)|右足(?!首))/i;
const SHIN_RE = /(lower_?leg|calf|shin|knee|(?<![a-z])leg[._\- ]|ひざ|小腿|膝)/i;
const FOOT_RE = /(foot|ankle|toe|足首|つま先|脚)/i;
const HIP_RE = /(^(root|hips?|pelvis|mixamorig:?hips|j_bip_c_hips)(\.x)?$|spine_?0?1|pelvis|hips|腰|下半身|胯|臀)/i;

/**
 * Reusable high-resolution stocking / pantyhose plugin for ANY humanoid mesh
 * (supports both THREE.SkinnedMesh and static unrigged THREE.Mesh, with automatic
 * bone-based + geometric crotch-gap fallback leg detection).
 */
export class StockingSystem {
  constructor(body, options = {}) {
    if (!body || !body.isMesh) throw new Error('StockingSystem needs a THREE.Mesh or THREE.SkinnedMesh');
    this.body = body;
    this.isSkinned = !!body.isSkinnedMesh && !!body.skeleton && !!body.geometry.attributes.skinIndex;
    this.options = Object.assign({
      preset: 'black',
      type: 'thighHigh',
      length: 0.82,
      offset: null,
      subdivision: 'auto',
      renderer: null,
    }, options);

    this.holes = [];
    this.cuts = [];
    this.type = this.options.type;
    this.length = this.options.length;
    this.params = {};
    this.runSpeed = 1.0;
    this.runLengthScale = 1.0;

    // Ensure geometry has smooth normals
    if (!body.geometry.attributes.normal) {
      body.geometry.computeVertexNormals();
    }

    const maxAniso = this.options.renderer ? Math.min(16, this.options.renderer.capabilities.getMaxAnisotropy()) : 8;
    this.weaveTex = createWeaveTexture(512, maxAniso);
    this.wrinkleTex = createWrinkleTexture(512, Math.min(8, maxAniso));

    // Save original geometry & materials so dispose() restores the model cleanly
    this._origGeometry = body.geometry;
    this._origMaterial = body.material;

    // Low-poly invisible raycast proxy
    this.proxy = this._makeSiblingMesh(this._origGeometry, new THREE.MeshBasicMaterial(), 'StockingRaycastProxy', 0);
    this.proxy.visible = false;

    const pa = this._analyze(this._origGeometry);
    this.proxyKeep = pa.keep;
    this.proxySide = pa.side;
    this.rawLegTris = Math.round(pa.idx.length / 3);
    this.detectionMode = pa.mode;

    // Choose safe subdivision level based on raw leg triangle count (prevents freezing on already high-poly models)
    this.subdivision = this._resolveSubdivision(this.options.subdivision);
    this._applyGeometry();
    this.liquid = new StockingLiquid(this);
    this._createUniforms();
    this._createMeshes();
    this._patchBodyMaterial();
    this.setType(this.type);
    this.applyPreset(this.options.preset, { applyCut: !this.options.keepCut });
  }

  _makeSiblingMesh(geo, mat, name, renderOrder) {
    let m;
    if (this.isSkinned) {
      m = new THREE.SkinnedMesh(geo, mat);
      m.bindMode = this.body.bindMode;
      m.bind(this.body.skeleton, this.body.bindMatrix);
    } else {
      m = new THREE.Mesh(geo, mat);
    }
    m.name = name;
    m.position.copy(this.body.position);
    m.quaternion.copy(this.body.quaternion);
    m.scale.copy(this.body.scale);
    m.frustumCulled = false;
    m.renderOrder = renderOrder;
    this.body.parent.add(m);
    return m;
  }

  _resolveSubdivision(req) {
    const raw = Math.max(1, this.rawLegTris);
    if (req === 'auto' || req == null) {
      if (raw < 4200) return 4;
      if (raw < 11000) return 3;
      if (raw < 26000) return 2;
      return 1;
    }
    let lvl = Math.max(1, Math.min(4, req | 0));
    // Safety cap: keep stocking mesh under ~140k triangles so browser stays smooth
    while (lvl > 1 && raw * lvl * lvl > 140000) lvl--;
    return lvl;
  }

  // ------------------------------------------------------------------ geometry & analysis
  _applyGeometry() {
    const old = this.body.geometry;
    const lvl = this._resolveSubdivision(this.subdivision);
    this.subdivision = lvl;
    if (lvl > 1) {
      const keep = this.proxyKeep;
      this.body.geometry = tessellatePN(
        this._origGeometry,
        lvl,
        (a, b, c) => !!(keep[a] || keep[b] || keep[c])
      );
    } else {
      this.body.geometry = this._origGeometry;
    }
    if (old !== this._origGeometry && old !== this.body.geometry) old.dispose();

    const r = this._analyze(this.body.geometry);
    this.info = r.info;
    this.keep = r.keep;
    this.side = r.side;
    this.stockingIndex = r.idx;
  }

  /** Rebuild leg + stocking mesh at a new PN-subdivision level (1..4 or 'auto'). */
  setSubdivision(level) {
    this.subdivision = this._resolveSubdivision(level);
    this._applyGeometry();
    if (this.mesh) {
      const oldGeo = this.mesh.geometry;
      const newGeo = this._buildStockingGeometry();
      this.cloth = new StockingCloth(newGeo, this.info);
      this.cloth.cuts = this.cuts;
      this.cloth.trimCuts();
      this.mesh.geometry = newGeo;
      this.backMesh.geometry = newGeo;
      oldGeo.dispose();
    }
  }

  getStats() {
    const idx = this.mesh?.geometry?.index;
    return {
      subdivision: this.subdivision,
      rawLegTris: this.rawLegTris,
      stockingTris: idx ? Math.round(idx.count / 3) : 0,
      stockingVerts: this.mesh?.geometry?.attributes?.position?.count || 0,
      clothParticles: this.cloth?.pCount || 0,
      detectionMode: this.detectionMode,
    };
  }

  /**
   * Analyzes a mesh to locate legs, hips, anatomical landmarks, axes, and static stretch.
   * Uses skin bone weights when recognizable leg bones exist; automatically falls back
   * to geometric crotch-gap & silhouette envelope detection for unrigged or non-standard rigs!
   */
  _analyze(geo) {
    const pos = geo.attributes.position;
    const n = pos.count;

    let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
    const xs = [];
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
    }
    const H = Math.max(maxY - minY, 1e-4);
    for (let i = 0; i < n; i++) {
      if (pos.getY(i) < minY + H * 0.55) xs.push(pos.getX(i));
    }
    xs.sort((a, b) => a - b);
    const cx = xs.length ? xs[xs.length >> 1] : (minX + maxX) * 0.5;

    let keep = new Uint8Array(n);
    let isLeg = new Float32Array(n);
    let legW = new Float32Array(n);
    let crotchY, footY, kneeY, waistY, legLen;
    let mode = 'geometry';

    // -------- Strategy 1: Bone-weight analysis (for skinned models with recognizable leg bones)
    if (this.isSkinned && geo.attributes.skinIndex && geo.attributes.skinWeight) {
      const si = geo.attributes.skinIndex;
      const sw = geo.attributes.skinWeight;
      const bones = this.body.skeleton.bones;
      const isLegBone = bones.map((b) => {
        const clean = b.name.replace(/twist|stretch/gi, '');
        return LEG_RE.test(b.name) && !LEG_EXCLUDE_RE.test(clean);
      });
      const isHipBone = bones.map((b) => !isLegBone[bones.indexOf(b)] && HIP_RE.test(b.name));
      const groupOf = bones.map((b, bi) => {
        if (!isLegBone[bi]) return isHipBone[bi] ? 'hip' : 'other';
        if (FOOT_RE.test(b.name)) return 'foot';
        if (THIGH_RE.test(b.name)) return 'thigh';
        if (SHIN_RE.test(b.name)) return 'shin';
        return 'leg';
      });

      const hipW = new Float32Array(n);
      const dom = new Array(n);
      let legVerts = 0;
      for (let i = 0; i < n; i++) {
        let best = -1, bw = -1;
        for (let k = 0; k < 4; k++) {
          const j = si.getComponent(i, k), w = sw.getComponent(i, k);
          if (w <= 0 || j >= bones.length) continue;
          if (isLegBone[j]) legW[i] += w;
          if (isHipBone[j] || bones[j].userData.springRegion === 'glute') hipW[i] += w;
          if (w > bw) { bw = w; best = j; }
        }
        dom[i] = best >= 0 ? groupOf[best] : 'other';
        if (legW[i] > 0.5) legVerts++;
      }

      if (legVerts >= Math.min(80, n * 0.08)) {
        mode = 'skeleton';
        const stat = {
          thigh: [Infinity, -Infinity],
          shin: [Infinity, -Infinity],
          foot: [Infinity, -Infinity],
          hip: [Infinity, -Infinity],
          leg: [Infinity, -Infinity],
        };
        for (let i = 0; i < n; i++) {
          const s = stat[dom[i]];
          if (!s) continue;
          const y = pos.getY(i);
          if (y < s[0]) s[0] = y;
          if (y > s[1]) s[1] = y;
        }
        // Derive crotch height reliably even when hip bone spans lower or higher
        const thighTop = isFinite(stat.thigh[1]) ? stat.thigh[1] : (isFinite(stat.leg[1]) ? stat.leg[1] : minY + H * 0.52);
        crotchY = isFinite(stat.hip[0]) && stat.hip[0] > minY + H * 0.35 && stat.hip[0] < minY + H * 0.65
          ? stat.hip[0]
          : thighTop - H * 0.025;
        footY = isFinite(stat.foot[1]) && stat.foot[1] < crotchY ? stat.foot[1] : minY + (crotchY - minY) * 0.16;
        kneeY = isFinite(stat.thigh[0]) && isFinite(stat.shin[1])
          ? (stat.thigh[0] + stat.shin[1]) * 0.5
          : minY + (crotchY - minY) * 0.54;
        legLen = Math.max(crotchY - minY, H * 0.25);
        waistY = crotchY + legLen * 0.17;

        for (let i = 0; i < n; i++) {
          const y = pos.getY(i);
          if (legW[i] > 0.5 || (legW[i] + hipW[i] > 0.6 && y < waistY + legLen * 0.03)) {
            keep[i] = 1;
            isLeg[i] = legW[i] > 0.35 ? 1.0 : 0.0;
          }
        }
      }
    }

    // -------- Strategy 2: Universal geometric crotch-gap & leg-envelope detector
    // Works on unrigged static meshes, legs-only meshes, or non-standard bone names!
    if (mode === 'geometry') {
      const bins = 36;
      const yScanLo = minY + H * 0.12;
      const yScanHi = minY + H * 0.64;
      const leftMin = new Float32Array(bins).fill(Infinity);
      const rightMax = new Float32Array(bins).fill(-Infinity);
      const outerAbs = new Float32Array(bins).fill(0);

      for (let i = 0; i < n; i++) {
        const y = pos.getY(i);
        if (y < yScanLo || y > yScanHi) continue;
        const b = Math.min(bins - 1, Math.floor(((y - yScanLo) / (yScanHi - yScanLo)) * bins));
        const dx = pos.getX(i) - cx;
        // Ignore far-out hanging hands/arms during thigh width measurement (arms > 0.17*H away)
        if (Math.abs(dx) < H * 0.18) {
          if (dx > 0 && dx < leftMin[b]) leftMin[b] = dx;
          if (dx < 0 && dx > rightMax[b]) rightMax[b] = dx;
          if (Math.abs(dx) > outerAbs[b]) outerAbs[b] = Math.abs(dx);
        }
      }

      // Find the highest slice where a gap still exists between left and right inner thighs
      let gapTopBin = -1;
      for (let b = Math.floor(bins * 0.25); b < bins; b++) {
        if (isFinite(leftMin[b]) && isFinite(rightMax[b])) {
          const gap = leftMin[b] - rightMax[b];
          if (gap > H * 0.005) gapTopBin = b;
        }
      }
      // If mesh is a full humanoid, crotch sits right above gapTopBin; if mesh is legs-only, near top!
      const isLegsOnly = (maxX - minX) < H * 0.55 && gapTopBin > bins * 0.78;
      crotchY = isLegsOnly
        ? maxY - H * 0.08
        : (gapTopBin >= 0
          ? yScanLo + ((gapTopBin + 1) / bins) * (yScanHi - yScanLo)
          : minY + H * 0.50);
      crotchY = THREE.MathUtils.clamp(crotchY, minY + H * 0.34, minY + H * 0.62);
      legLen = Math.max(crotchY - minY, H * 0.25);
      footY = minY + legLen * 0.16;
      kneeY = minY + legLen * 0.54;
      waistY = Math.min(maxY, crotchY + legLen * 0.17);

      // Estimate tight leg/hip envelope from mid-leg slices below hanging hands (0.14..0.44 * H)
      const wSamples = [];
      for (let b = 2; b < Math.floor(bins * 0.56); b++) if (outerAbs[b] > 0) wSamples.push(outerAbs[b]);
      wSamples.sort((a, b) => a - b);
      const legEnvHalfW = (wSamples.length ? wSamples[Math.floor(wSamples.length * 0.85)] : H * 0.11) * 1.12;

      for (let i = 0; i < n; i++) {
        const y = pos.getY(i);
        const adx = Math.abs(pos.getX(i) - cx);
        if (y <= waistY + legLen * 0.03 && adx <= legEnvHalfW) {
          keep[i] = 1;
          isLeg[i] = y <= crotchY + legLen * 0.02 ? 1.0 : 0.0;
          legW[i] = isLeg[i];
        }
      }
    }

    // Side attribute (+1 left / -1 right / 0 center seam)
    const side = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const dx = pos.getX(i) - cx;
      side[i] = Math.abs(dx) < H * 0.004 && pos.getY(i) > crotchY - legLen * 0.02 ? 0 : Math.sign(dx) || 1;
    }

    // Fit smooth leg axis per side
    const fitAxis = (s) => {
      const bins = 24, y0 = footY + legLen * 0.05, y1 = crotchY - legLen * 0.04;
      const bb = Array.from({ length: bins }, () => [Infinity, -Infinity, Infinity, -Infinity]);
      for (let i = 0; i < n; i++) {
        if (!keep[i] || side[i] !== s || legW[i] < 0.5) continue;
        const y = pos.getY(i);
        if (y < y0 || y > y1) continue;
        const b = Math.min(bins - 1, Math.floor(((y - y0) / (y1 - y0)) * bins));
        const x = pos.getX(i), z = pos.getZ(i);
        bb[b][0] = Math.min(bb[b][0], x); bb[b][1] = Math.max(bb[b][1], x);
        bb[b][2] = Math.min(bb[b][2], z); bb[b][3] = Math.max(bb[b][3], z);
      }
      const pts = [];
      bb.forEach((v, b) => {
        if (isFinite(v[0])) pts.push([y0 + ((b + 0.5) / bins) * (y1 - y0), (v[0] + v[1]) / 2, (v[2] + v[3]) / 2]);
      });
      const lin = (k) => {
        const m = pts.length; let sy = 0, sv = 0, syy = 0, syv = 0;
        pts.forEach((p) => { sy += p[0]; sv += p[k]; syy += p[0] * p[0]; syv += p[0] * p[k]; });
        const d = m * syy - sy * sy;
        const a = d ? (m * syv - sy * sv) / d : 0;
        return [(sv - a * sy) / m, a];
      };
      if (pts.length < 2) return new THREE.Vector4(cx + s * H * 0.05, 0, 0, 0);
      const [x0, xa] = lin(1), [z0, za] = lin(2);
      return new THREE.Vector4(x0, xa, z0, za);
    };
    const axisL = fitAxis(1), axisR = fitAxis(-1);

    // Anatomical stretch from leg cross-section radius
    const radius = new Float32Array(n);
    const ankleR = [], thighR = [], allR = [];
    for (let i = 0; i < n; i++) {
      if (!keep[i]) continue;
      const ax = side[i] >= 0 ? axisL : axisR;
      const y = pos.getY(i);
      const r = Math.hypot(pos.getX(i) - (ax.x + ax.y * y), pos.getZ(i) - (ax.z + ax.w * y));
      radius[i] = r;
      if (y > footY && y < footY + legLen * 0.12) ankleR.push(r);
      if (y > crotchY - legLen * 0.15 && y < crotchY - legLen * 0.03) thighR.push(r);
      if (y > footY && y < crotchY) allR.push(r);
    }
    const median = (a) => { if (!a.length) return H * 0.035; a.sort((x, y) => x - y); return a[a.length >> 1]; };
    const rA = median(ankleR), rT = median(thighR);
    const stretch = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      stretch[i] = keep[i] ? THREE.MathUtils.clamp((radius[i] - rA) / Math.max(rT - rA, 1e-5), 0, 1.15) : 0;
    }

    geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    geo.setAttribute('aStretch', new THREE.BufferAttribute(stretch, 1));
    geo.setAttribute('aIsLeg', new THREE.BufferAttribute(isLeg, 1));

    const src = geo.index ? geo.index.array : Array.from({ length: n }, (_, i) => i);
    const idx = [];
    for (let t = 0; t < src.length; t += 3) {
      const a = src[t], b = src[t + 1], c = src[t + 2];
      if (keep[a] && keep[b] && keep[c]) idx.push(a, b, c);
    }

    const info = {
      minY, maxY, H, crotchY, footY, kneeY, waistY, legLen, centerX: cx,
      axisL, axisR, refRadius: median(allR), ankleR: rA, thighR: rT,
    };
    return { info, keep, side, idx, mode };
  }

  // ------------------------------------------------------------------ uniforms & meshes
  _createUniforms() {
    const I = this.info;
    this.holeData = new Float32Array(HOLE_TEX_W * 4);
    this.holeTex = new THREE.DataTexture(this.holeData, HOLE_TEX_W, 1, THREE.RGBAFormat, THREE.FloatType);
    this.holeTex.minFilter = this.holeTex.magFilter = THREE.NearestFilter;
    this.holeTex.needsUpdate = true;

    this.deformUniforms = {
      uPressCenter: { value: new THREE.Vector3() },
      uPressNormal: { value: new THREE.Vector3(0, 0, 1) },
      uPressDepth: { value: 0 },
      uPressRadius: { value: I.legLen * 0.05 },
      uCutY: { value: I.waistY },
      uBand: { value: 1 },
      uBandWidth: { value: I.legLen * 0.068 },
      uWeltIndent: { value: I.H * 0.0014 },
    };

    this.uniforms = {
      ...this.deformUniforms,
      ...this.liquid.uniforms,
      uIsBack: { value: 0 },
      uOffset: { value: this.options.offset ?? I.H * 0.0008 },

      uColor: { value: new THREE.Color() },
      uDenier: { value: 0.4 },
      uFresnelPower: { value: 0.92 },
      uStretchFade: { value: 0.44 },
      uStretchLighten: { value: 0.03 },
      uReinforce: { value: 0.80 },
      uKneeWrinkle: { value: 0 },
      uSatin: { value: 0.1 },
      uFray: { value: 1 },
      uAnkleWrinkle: { value: 0.85 },

      uWeaveMap: { value: this.weaveTex },
      uWrinkleMap: { value: this.wrinkleTex },
      uWeaveTiling: { value: 56 },
      uWeaveNormalStr: { value: 0.90 },
      uWeaveContrast: { value: 0.038 },

      uWrinkleStrength: { value: 9.0 },
      uTensionNormalBoost: { value: 1.5 },

      uSheenColor: { value: new THREE.Color() },
      uSpecular: { value: 0.16 },
      uGloss: { value: 48 },
      uPearlStrength: { value: 0.28 },
      uPearlGrainScale: { value: 580 },
      uPearlEdgeStrength: { value: 0.08 },
      uPearlEdgePower: { value: 0.50 },
      uPearlPullEdge: { value: 0.014 },
      uPearlGlintStrength: { value: 0.95 },
      uPearlGlintDensity: { value: 0.14 },

      uFrostBody: { value: 0.72 },
      uFrostFoot: { value: 0.84 },
      uFrostClearAtStretch: { value: 1.0 },
      uFrostSmoothness: { value: 0.84 },
      uFrostColor: { value: new THREE.Color() },
      uFrostBoundary: { value: 1.05 },

      uFootY: { value: I.footY },
      uToeY: { value: I.minY + (I.footY - I.minY) * 0.45 },
      uBandOpacity: { value: 0.92 },
      uPanty: { value: 0 },
      uCrotchY: { value: I.crotchY },
      uKneeY: { value: I.kneeY },
      uAxisL: { value: I.axisL },
      uAxisR: { value: I.axisR },
      uRefRadius: { value: I.refRadius },
      uLegLen: { value: I.legLen },

      uPullCenter: { value: new THREE.Vector3() },
      uPullActive: { value: 0 },

      uHoleTex: { value: this.holeTex },
      uHoleCount: { value: 0 },
      uCutCount: { value: 0 },
      uCuts: { value: Array.from({ length: MAX_CUTS }, () => new THREE.Vector4()) },
      uTime: { value: 0 },

      // Pattern, cuff, seam, gradient, iridescence & cut style uniforms
      uPatternType: { value: 0 },
      uPatternScale: { value: 18 },
      uPatternStrength: { value: 0.6 },
      uPatternColor: { value: new THREE.Color('#090708') },
      uCuffType: { value: 0 },
      uBandColor: { value: new THREE.Color('#090708') },
      uStyleLineY: { value: I.crotchY - I.legLen * 0.1 },
      uSeamType: { value: 0 },
      uSeamColor: { value: new THREE.Color('#050405') },
      uGradient: { value: 0 },
      uColorTop: { value: new THREE.Color('#090708') },
      uIridescent: { value: 0 },
      uCutStyle: { value: 0 },

      uKeyDir: { value: new THREE.Vector3(0.4, 0.8, 0.6) },
      uKeyColor: { value: new THREE.Color(1.4, 1.35, 1.3) },
      uFillDir: { value: new THREE.Vector3(-0.5, 0.4, 0.7) },
      uFillColor: { value: new THREE.Color(0.35, 0.38, 0.45) },
      uRimDir: { value: new THREE.Vector3(-0.6, 0.3, -0.8) },
      uRimColor: { value: new THREE.Color(0.35, 0.78, 0.95) },
      uSkyColor: { value: new THREE.Color(0.35, 0.40, 0.48) },
      uGroundColor: { value: new THREE.Color(0.14, 0.12, 0.11) },
    };
  }

  _buildStockingGeometry() {
    const bg = this.body.geometry;
    const oldIdx = this.stockingIndex;
    const remap = new Int32Array(bg.attributes.position.count).fill(-1);
    const used = [];
    const newIdx = new Uint32Array(oldIdx.length);

    for (let i = 0; i < oldIdx.length; i++) {
      const ov = oldIdx[i];
      let nv = remap[ov];
      if (nv < 0) {
        nv = used.length;
        remap[ov] = nv;
        used.push(ov);
      }
      newIdx[i] = nv;
    }

    const geo = new THREE.BufferGeometry();
    const vc = used.length;
    const attrs = this.isSkinned
      ? ['position', 'normal', 'uv', 'skinIndex', 'skinWeight', 'aSide', 'aStretch', 'aIsLeg']
      : ['position', 'normal', 'uv', 'aSide', 'aStretch', 'aIsLeg'];
    for (const name of attrs) {
      const src = bg.attributes[name];
      if (!src) continue;
      const itemSize = src.itemSize;
      const Ctor = src.array.constructor;
      const arr = new Ctor(vc * itemSize);
      const sArr = src.array;
      for (let i = 0; i < vc; i++) {
        const so = used[i] * itemSize;
        const doff = i * itemSize;
        for (let k = 0; k < itemSize; k++) arr[doff + k] = sArr[so + k];
      }
      geo.setAttribute(name, new THREE.BufferAttribute(arr, itemSize, src.normalized));
    }
    geo.setIndex(vc > 65535 ? new THREE.Uint32BufferAttribute(newIdx, 1) : new THREE.Uint16BufferAttribute(newIdx, 1));
    geo.computeBoundingSphere();
    return geo;
  }

  _createMeshes() {
    const geo = this._buildStockingGeometry();
    this.cloth = new StockingCloth(geo, this.info);
    this.cloth.cuts = this.cuts;

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: stockingVertex,
      fragmentShader: stockingFragment,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: THREE.FrontSide,
    });

    this.backMaterial = new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, uIsBack: { value: 1 } },
      vertexShader: stockingVertex,
      fragmentShader: stockingFragment,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: THREE.BackSide,
    });

    this.backMesh = this._makeSiblingMesh(geo, this.backMaterial, 'StockingBack', 2);
    this.backMesh.visible = false;
    this.mesh = this._makeSiblingMesh(geo, this.material, 'Stocking', 3);
  }

  _patchBodyMaterial() {
    const origMats = Array.isArray(this.body.material) ? this.body.material : [this.body.material];
    const patched = origMats.map((m) => {
      if (!m || typeof m.clone !== 'function') return m;
      const mat = m.clone();
      mat.onBeforeCompile = (shader) => {
        const {uAxisL,uAxisR,uWetMinY,uLegLen}=this.uniforms;
        Object.assign(shader.uniforms, this.deformUniforms,this.liquid.bodyUniforms,
          {uAxisL,uAxisR,uWetMinY,uLegLen});
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>\nattribute float aIsLeg, aSide;\nvarying float vStkSide;\nvarying vec3 vStkBind;\nvarying float vStkIsLeg;\n${deformPars}`
          )
          .replace(
            '#include <beginnormal_vertex>',
            `#include <beginnormal_vertex>
  float stkSlope; vec3 stkDirR;
  float stkHP = stk_pressHeight(position, normalize(normal), stkSlope, stkDirR);
  float stkWSlope;
  float stkHW = stk_weltHeight(position, aIsLeg, stkWSlope);
  objectNormal = normalize(objectNormal - stkSlope * stkDirR - vec3(0.0, stkWSlope, 0.0));`
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
  transformed += normalize(normal) * (stkHP + stkHW);
  vStkBind = position;
  vStkIsLeg = aIsLeg;
  vStkSide = aSide;`
          );

        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
uniform float uCutY;
uniform float uBand;
uniform float uWeltIndent;
varying vec3 vStkBind;
varying float vStkIsLeg;
varying float vStkSide;
uniform vec4 uAxisL, uAxisR;
uniform float uWetMinY, uLegLen, uHasPrint;
uniform sampler2D uInkPrint;`
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
  float stkInk = 0.0;
  if (uHasPrint > 0.5 && vStkIsLeg > 0.5) {
    vec4 a = vStkSide > 0.0 ? uAxisL : uAxisR;
    vec2 rel = vStkBind.xz - a.xz - a.yw*vStkBind.y;
    float h = clamp((vStkBind.y-uWetMinY)/uLegLen,0.001,0.999);
    vec2 uv = vec2(atan(rel.y,rel.x)/6.2831853,0.5*h+step(0.0,vStkSide)*0.5);
    vec2 texel = 1.0/vec2(textureSize(uInkPrint,0));
    vec2 dx = vec2(texel.x,0.0);
    float ink = 0.6*texture2D(uInkPrint,uv).r
              + 0.2*(texture2D(uInkPrint,uv-dx).r+texture2D(uInkPrint,uv+dx).r);
    vec2 cell = floor(uv*vec2(870.0,3600.0));
    float pores = fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453);
    stkInk = smoothstep(0.01,0.94,ink)*(0.80+0.14*pores);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.004,0.245,0.105),stkInk);
  }`
          )
          .replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
  totalEmissiveRadiance *= 1.0-0.85*stkInk;`
          )
          .replace(
            '#include <dithering_fragment>',
            `if (uBand > 0.5 && vStkIsLeg > 0.5 && uWeltIndent > 1e-6) {
    float dy = vStkBind.y - uCutY;
    float edgeShadow = exp(-pow((dy - 0.0012) / 0.0035, 2.0)) * 0.16;
    gl_FragColor.rgb *= (1.0 - edgeShadow);
  }
  #include <dithering_fragment>`
          );
      };
      mat.customProgramCacheKey = () => 'stocking-body-v3';
      return mat;
    });
    this._patchedMaterials = patched;
    this.body.material = Array.isArray(this._origMaterial) ? patched : patched[0];
  }

  // ------------------------------------------------------------------ public API
  applyPreset(name, { applyCut = true } = {}) {
    const p = STOCKING_PRESETS[name];
    if (!p) return;
    this.presetName = name;
    const baseColor = p.color || '#090708';
    const clean = {
      kneeWrinkle: 0,
      satin: 0.1,
      fray: 1,
      patternType: 0,
      patternScale: 18,
      patternStrength: 0.6,
      patternColor: baseColor,
      cuffType: 0,
      bandColor: baseColor,
      bandWidth: 0.068,
      bandOpacity: 0.92,
      seamType: 0,
      seamColor: baseColor,
      gradient: 0,
      colorTop: baseColor,
      iridescent: 0,
      cutStyle: 0,
      ...p,
    };
    this.setParams(clean);
    if (applyCut) {
      if (p.type && STOCKING_TYPES[p.type]) {
        this.setType(p.type);
      }
      if (p.length !== undefined) {
        this.setLength(p.length);
      }
    }
  }

  setParams(p) {
    Object.assign(this.params, p);
    const u = this.uniforms;
    const map = {
      fresnelPower: 'uFresnelPower',
      stretchFade: 'uStretchFade',
      stretchLighten: 'uStretchLighten',
      reinforce: 'uReinforce',
      kneeWrinkle: 'uKneeWrinkle',
      satin: 'uSatin',
      fray: 'uFray',
      ankleWrinkle: 'uAnkleWrinkle',
      weaveTiling: 'uWeaveTiling',
      weaveNormalStr: 'uWeaveNormalStr',
      weaveContrast: 'uWeaveContrast',
      wrinkleStrength: 'uWrinkleStrength',
      tensionNormalBoost: 'uTensionNormalBoost',
      specular: 'uSpecular',
      gloss: 'uGloss',
      pearlStrength: 'uPearlStrength',
      pearlGrainScale: 'uPearlGrainScale',
      pearlEdgeStrength: 'uPearlEdgeStrength',
      pearlEdgePower: 'uPearlEdgePower',
      pearlPullEdge: 'uPearlPullEdge',
      pearlGlintStrength: 'uPearlGlintStrength',
      pearlGlintDensity: 'uPearlGlintDensity',
      frostBody: 'uFrostBody',
      frostFoot: 'uFrostFoot',
      frostClearAtStretch: 'uFrostClearAtStretch',
      frostSmoothness: 'uFrostSmoothness',
      frostBoundary: 'uFrostBoundary',
      bandOpacity: 'uBandOpacity',
      patternType: 'uPatternType',
      patternScale: 'uPatternScale',
      patternStrength: 'uPatternStrength',
      cuffType: 'uCuffType',
      seamType: 'uSeamType',
      gradient: 'uGradient',
      iridescent: 'uIridescent',
      cutStyle: 'uCutStyle',
    };
    for (const k in p) {
      if (map[k]) u[map[k]].value = p[k];
    }
    if (p.color !== undefined) u.uColor.value.set(p.color);
    if (p.sheenColor !== undefined) u.uSheenColor.value.set(p.sheenColor);
    if (p.frostColor !== undefined) u.uFrostColor.value.set(p.frostColor);
    if (p.patternColor !== undefined) u.uPatternColor.value.set(p.patternColor);
    if (p.bandColor !== undefined) u.uBandColor.value.set(p.bandColor);
    if (p.seamColor !== undefined) u.uSeamColor.value.set(p.seamColor);
    if (p.colorTop !== undefined) u.uColorTop.value.set(p.colorTop);
    if (p.denier !== undefined) u.uDenier.value = denierToOpacity(p.denier);
    if (p.bandWidth !== undefined) u.uBandWidth.value = this.info.legLen * p.bandWidth;
    if (p.offset !== undefined) u.uOffset.value = this.info.H * p.offset;
    if (p.weltIndent !== undefined) u.uWeltIndent.value = this.info.H * p.weltIndent;
  }

  setType(type) {
    const t = STOCKING_TYPES[type];
    if (!t) return;
    this.type = type;
    this.uniforms.uBand.value = t.band ? 1 : 0;
    this.uniforms.uPanty.value = t.panty ? 1 : 0;
    this._updateCut();
  }

  setLength(t) {
    this.length = THREE.MathUtils.clamp(t, 0, 1);
    this._updateCut();
  }

  getCutY() { return this.uniforms.uCutY.value; }

  _updateCut() {
    const I = this.info;
    const t = STOCKING_TYPES[this.type];
    const lo = I.footY + I.legLen * 0.14;
    const hi = I.crotchY - I.legLen * 0.015;
    const targetY = THREE.MathUtils.lerp(lo, hi, this.length);
    this.uniforms.uStyleLineY.value = targetY;
    this.uniforms.uCutY.value = (t && !t.adjustable) ? I.waistY : targetY;
  }

  setVisible(v) {
    this.mesh.visible = v;
    if (!v) this.backMesh.visible = false;
  }

  // ------------------------------------------------------------------ tears, progressive snags & elastic expansion
  _pickSatMode() {
    const u = Math.random();
    if (u < 0.19) return 0; // clean single taut oval / almond
    if (u < 0.60) return 1; // 1 asymmetric companion hole (top OR bottom)
    if (u < 0.90) return 2; // 2 varied companion holes (split poles OR staggered pair)
    return 3;               // vertical figure-8 double-rupture
  }

  /**
   * Compute cylindrical surface delta (arcX, dy, dist) between two bind-space points on a leg.
   */
  _legDelta(a, b, side) {
    const I = this.info;
    const ax = side >= 0 ? I.axisL : I.axisR;
    const angA = Math.atan2(a.z - (ax.z + ax.w * a.y), a.x - (ax.x + ax.y * a.y));
    const angB = Math.atan2(b.z - (ax.z + ax.w * b.y), b.x - (ax.x + ax.y * b.y));
    let da = angB - angA;
    da = ((da + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    const rA = Math.hypot(a.x - (ax.x + ax.y * a.y), a.z - (ax.z + ax.w * a.y));
    const rB = Math.hypot(b.x - (ax.x + ax.y * b.y), b.z - (ax.z + ax.w * b.y));
    const arcX = da * ((rA + rB) * 0.5);
    const dy = b.y - a.y;
    return { arcX, dy, dist: Math.hypot(arcX, dy), angA, angB, da, rMid: (rA + rB) * 0.5 };
  }

  _crossesCut(side, a, b) {
    return this.cuts.some(c => c.side === side && Math.min(a, b) <= c.high && Math.max(a, b) >= c.low);
  }

  // Once the remaining circumferential bridge is too narrow to carry
  // tension, release both ends. Use the local radius, not a fixed screen size.
  _checkSeparation(h) {
    const I = this.info, L = I.legLen, y = h.center.y;
    if (h.severed || h.r < L * 0.078 || y <= I.footY || y >= I.crotchY) return;
    const ax = h.side > 0 ? I.axisL : I.axisR;
    const radius = Math.hypot(h.center.x - ax.x - ax.y*y, h.center.z - ax.z - ax.w*y);
    const width = h.r * h.aspect * 0.92;
    if (width < Math.PI * radius * 0.77 && h.r < L * 0.145) return;
    const reach = h.r * THREE.MathUtils.clamp(0.84 / Math.sqrt(0.92 * h.aspect), 0.78, 1.25);
    let lower = Math.max(I.minY, y - reach - L * 0.061);
    let upper = Math.min(this.getCutY() + L * 0.015, y + reach + L * 0.049);
    // Coalesce nearby gaps so a couple of loose rows can't form a floating ring.
    let low = y - L * 0.012, high = y + L * 0.012;
    for (let k = this.cuts.length - 1; k >= 0; k--) {
      const c = this.cuts[k];
      if (c.side !== h.side || c.upper + L*0.025 < lower || c.lower - L*0.025 > upper) continue;
      lower = Math.min(lower, c.lower);
      upper = Math.max(upper, c.upper);
      low = Math.min(low, c.low);
      high = Math.max(high, c.high);
      this.cuts.splice(k, 1);
    }
    if (this.cuts.length >= MAX_CUTS) return;
    h.severed = true;
    this.cuts.push({ side: h.side, low, high, fromLow: low, fromHigh: high, lower, upper, age: 0, done: false });
    // A grab made before the break has constraints spanning the new gap.
    if (this.cloth.grab?.side === h.side) this.cloth.reset();
    this._retract(0);
  }

  _retract(dt) {
    this.uniforms.uCutCount.value = this.cuts.length;
    let finished = false;
    for (let i = 0; i < this.cuts.length; i++) {
      const c = this.cuts[i];
      if (!c.done) {
        c.age += dt;
        // Fast initial recoil with a soft stop. The lower end lags slightly.
        const ease = t => 1 - Math.pow(1 - Math.min(t, 1), 3);
        c.low = THREE.MathUtils.lerp(c.fromLow, c.lower, ease(c.age / 0.39));
        c.high = THREE.MathUtils.lerp(c.fromHigh, c.upper, ease(c.age / 0.32));
        if (c.age >= 0.39) { c.done = true; finished = true; }
      }
      this.uniforms.uCuts.value[i].set(c.low, c.high, c.side, Math.min(1, c.age / 0.32));
    }
    if (finished) {
      this.cloth.trimCuts();
      for (let j = this.holes.length - 1; j >= 0; j--) {
        const h = this.holes[j];
        if (this.cuts.some(c => c.done && c.side === h.side && h.center.y >= c.low && h.center.y <= c.high)) {
          this.holes.splice(j, 1);
        }
      }
      this._linkSameWale();
      this._writeHoles();
    }
  }

  /**
   * Coalesce nearby holes whose separating nylon bridge is too thin to survive hoop tension!
   * Cascades iteratively so clusters of 3–4 adjacent holes snap their thin membranes and merge
   * smoothly into ONE larger, taut elastic opening (also absorbing trapped snag ladders inside).
   */
  _coalesceHoles(seedHole) {
    if (!seedHole || !seedHole.ruptured) return seedHole;
    const I = this.info;
    const s = seedHole.side >= 0 ? 1 : -1;
    const ax = s >= 0 ? I.axisL : I.axisR;
    const maxMergedR = I.legLen * 0.165;
    let cur = seedHole;
    let mergedAny = true;

    while (mergedAny) {
      mergedAny = false;
      for (let i = this.holes.length - 1; i >= 0; i--) {
        const other = this.holes[i];
        if (other === cur || other.severed || this._crossesCut(s, cur.center.y, other.center.y)) continue;
        if ((other.side >= 0 ? 1 : -1) !== s) continue;

        const d = this._legDelta(cur.center, other.center, s);

        // Absorb un-ruptured snag ladders that fall right inside or adjacent to the expanding big tear
        if (!other.ruptured) {
          if (Math.abs(d.arcX) < cur.r * 1.45 && Math.abs(d.dy) < cur.r * 2.1 + other.up) {
            cur.upMax = Math.max(cur.upMax, Math.max(0, d.dy) + other.up * 0.55);
            cur.downMax = Math.max(cur.downMax, Math.max(0, -d.dy) + other.down * 0.55);
            this.holes.splice(i, 1);
            mergedAny = true;
          }
          continue;
        }

        // Ruptured-to-ruptured bridge rupture threshold:
        // Thin nylon bridge (< ~0.68 * max(rA, rB)) snaps under circumferential tension!
        const rA = cur.r, rB = other.r;
        const bridgeLimit = (rA + rB) * 1.38 + Math.min(rA, rB) * 0.25;
        if (d.dist < bridgeLimit) {
          const wA = rA * rA, wB = rB * rB;
          const tB = wB / Math.max(wA + wB, 1e-8);

          // New merged center along the cylindrical leg surface
          const newY = cur.center.y + d.dy * tB;
          const newAng = d.angA + d.da * tB;
          const newX = ax.x + ax.y * newY + Math.cos(newAng) * d.rMid;
          const newZ = ax.z + ax.w * newY + Math.sin(newAng) * d.rMid;
          cur.center.set(newX, newY, newZ);

          // Merged taut opening spans both holes cleanly with elastic expansion
          const areaR = Math.sqrt(rA * rA + rB * rB) * 1.06;
          const spanR = (d.dist + rA + rB) * 0.48;
          const prevR = Math.max(rA, rB);
          cur.r = Math.min(maxMergedR, Math.max(areaR, spanR));

          // Orient aspect ratio & tilt gently along the axis connecting the two merged holes
          const pairRatio = Math.abs(d.arcX) / Math.max(Math.abs(d.dy), 1e-4);
          const targetAspect = THREE.MathUtils.clamp(0.58 + pairRatio * 0.34, 0.52, 1.18);
          cur.aspect = THREE.MathUtils.lerp((cur.aspect * wA + other.aspect * wB) / (wA + wB), targetAspect, 0.55);
          const mergeTilt = Math.atan2(d.arcX, Math.abs(d.dy) + 1e-4) * (d.dy >= 0 ? -0.35 : 0.35);
          cur.tilt = THREE.MathUtils.clamp(THREE.MathUtils.lerp(cur.tilt, mergeTilt, 0.5), -0.32, 0.32);

          // Preserve vertical feathered runs from both holes
          cur.upMax = Math.max(cur.upMax, other.upMax + Math.max(0, d.dy * 0.35));
          cur.downMax = Math.max(cur.downMax, other.downMax + Math.max(0, -d.dy * 0.35));
          cur.up = Math.max(cur.up, other.up * 0.7);
          cur.down = Math.max(cur.down, other.down * 0.7);
          cur.speed = Math.max(cur.speed, I.legLen * 0.24);

          // Large merged openings stay clean (drop noisy multi-dots; keep at most 0 or 1 subtle edge dot)
          if (cur.r > I.legLen * 0.055) {
            cur.satMode = Math.random() < 0.72 ? 0 : 1;
            cur.satOpen = cur.satMode ? 0.99 : 0;
          }

          // Smooth elastic pop-open kick from the pre-merge size to the new combined big opening!
          const preRatio = THREE.MathUtils.clamp(prevR / Math.max(cur.r, 1e-5), 0.55, 0.90);
          cur.openPos = 0.45 + 0.55 * preRatio;
          cur.openVel = Math.max(cur.openVel, 4.4);

          this.holes.splice(i, 1);
          mergedAny = true;
          break; // restart pass with newly enlarged `cur` to cascade into any 3rd/4th touching holes!
        }
      }
    }
    return cur;
  }

  /**
   * Link two tears on the same vertical knit wale with a silky connecting run.
   */
  _linkSameWale() {
    // Link the nearest surviving opening above/below each rupture. Rebuild only
    // when damage changes, never in the render loop. Store angular drift so
    // different leg radii and the +/- pi seam don't split a run in the middle.
    for (const a of this.holes) {
      a.links = [0, 0, 0, 0];
      if (!a.ruptured || a.severed) continue;
      for (const b of this.holes) {
        if (a === b || !b.ruptured || b.severed || a.side !== b.side || this._crossesCut(a.side, a.center.y, b.center.y)) continue;
        const { arcX, dy, da } = this._legDelta(a.center, b.center, a.side);
        const gap = Math.abs(dy);
        const k = dy > 0 ? 0 : 2;
        if (gap < 1e-6 || gap > this.info.legLen * 0.25 ||
            Math.abs(arcX) > Math.min(Math.max(a.r, b.r) * 1.38, gap * 0.46) ||
            (a.links[k] && gap >= a.links[k])) continue;
        a.links[k] = gap;
        a.links[k + 1] = da;
      }
      a.upMax = Math.max(a.upMax, a.links[0] * 0.8);
      a.downMax = Math.max(a.downMax, a.links[2] * 0.8);
      if (a.links[0] || a.links[2]) a.speed = Math.max(a.speed, this.info.legLen * 0.32);
    }
  }

  // A hard pull can free a second group of loops on the same wale. Keep it
  // independently grabbable, and never start inside the cuff or below the ankle.
  splitRun(hole, pullY) {
    const I = this.info;
    if (!hole?.ruptured || hole.r > I.legLen * 0.043 || this.runLengthScale < 0.6) return;
    const y = hole.center.y;
    const top = this.getCutY() - this.uniforms.uBand.value * this.uniforms.uBandWidth.value;
    const bottom = I.footY;
    const gap = Math.max(3.15 * hole.r, 0.087 * I.legLen) * Math.min(1.42, this.runLengthScale);
    const sign = Math.abs(pullY) > I.legLen * 0.045 ? Math.sign(pullY) : (top-y > y-bottom ? 1 : -1);
    const ax = hole.side > 0 ? I.axisL : I.axisR;
    for (const dir of [sign, -sign]) {
      const dy = dir * gap;
      if (this._crossesCut(hole.side, y, y + dy)) continue;
      if (y + dy > top - hole.r || y + dy < bottom + hole.r) continue;
      const c = hole.center.clone();
      c.y += dy;
      c.x += ax.y * dy;
      c.z += ax.w * dy;
      if (this.holes.some(h => h !== hole && h.side === hole.side &&
          this._legDelta(h.center, c, h.side).dist < h.r + hole.r * 1.3)) continue;
      // Keep one short broken course at the main lip after a cascading tear.
      if (!hole.satMode) hole.satMode = 1;
      const split = this.beginSnag(c, hole.side, hole.r * 0.68);
      split.aspect = 0.54;
      split.tilt = -hole.tilt * 0.6;
      split.satMode = 0;
      split.openPos = 0.26;
      split.delay = 0.11;
      split.up = split.down = gap * 0.28;
      if (dir > 0) hole.upMax = Math.max(hole.upMax, gap);
      else hole.downMax = Math.max(hole.downMax, gap);
      this._writeHoles();
      break;
    }
  }

  /** Start a progressive pre-rupture snag during continuous pulling. */
  beginSnag(center, side, radius) {
    const I = this.info;
    if (this.holes.length >= MAX_HOLES) {
      this.holes.shift();
      this._linkSameWale();
    }
    const r = radius ?? I.legLen * THREE.MathUtils.randFloat(0.018, 0.030);
    const ls = this.runLengthScale ?? 1.0;
    const hole = {
      center: center.clone(),
      r,
      side: side || 1,
      seed: Math.random() * 100,
      ruptured: false,
      openPos: 0.06,          // <=0.45: progressive snag; >0.45: elastic hole opening
      openVel: 0,
      satMode: this._pickSatMode(),
      satOpen: 0,
      satDelay: THREE.MathUtils.randFloat(0.05, 0.13),
      tilt: THREE.MathUtils.randFloat(-0.28, 0.28),
      aspect: THREE.MathUtils.randFloat(0.63, 1.08),
      up: 0,
      down: 0,
      upMax: I.legLen * THREE.MathUtils.randFloat(0.044, 0.097) * ls,
      downMax: I.legLen * THREE.MathUtils.randFloat(0.048, 0.11) * ls,
      speed: I.legLen * THREE.MathUtils.randFloat(0.16, 0.34),
    };
    this.holes.push(hole);
    this._writeHoles();
    return hole;
  }

  /** Advance a live snag as the user pulls harder (progress in 0..1). */
  updateSnag(hole, progress) {
    if (!hole || hole.ruptured) return;
    const p = THREE.MathUtils.clamp(progress, 0.04, 1.0);
    hole.openPos = Math.max(hole.openPos, 0.05 + p * 0.39);
    const span = this.info.legLen * (0.025 + p * 0.075) * (this.runLengthScale ?? 1.0);
    hole.up = Math.max(hole.up, span * 0.7);
    hole.down = Math.max(hole.down, span * 0.9);
    this._writeHoles();
  }

  /** Snap a snag open from its center with taut elastic outward overshoot + bridge coalescence! */
  ruptureSnag(hole) {
    if (!hole || hole.ruptured) return hole;
    hole.ruptured = true;
    hole.delay = 0;
    hole.upMax = Math.max(hole.upMax, hole.up);
    hole.downMax = Math.max(hole.downMax, hole.down);
    hole.openPos = 0.48;   // starts at tiny pinpoint center
    hole.openVel = 6.2;    // rapid elastic snap outward (overshoots ~1.09 then settles at 1.0!)
    hole.satOpen = 0;
    hole.speed = Math.max(hole.speed, this.info.legLen * 0.28);
    const finalHole = this._coalesceHoles(hole);
    this._checkSeparation(finalHole);
    this.liquid.dye?.transfer(this.info,finalHole);
    this._linkSameWale();
    this._writeHoles();
    return finalHole;
  }

  /** Cancel a very faint snag if user released gently before fibers permanently slipped. */
  cancelSnag(hole, forceRemove = false) {
    if (!hole || hole.ruptured) return;
    if (forceRemove || hole.openPos < 0.16) {
      const idx = this.holes.indexOf(hole);
      if (idx >= 0) this.holes.splice(idx, 1);
      this._writeHoles();
    }
  }

  /** Create a tear directly (snaps open from center with elastic expansion & merges adjacent bridges!). */
  addHole(center, side, radius, stage = 1.0) {
    const hole = this.beginSnag(center, side, radius);
    if (stage > 0.5) {
      return this.ruptureSnag(hole);
    } else {
      this.updateSnag(hole, 0.75);
      return hole;
    }
  }

  /** Expand / pop open a nearby tear or snag when pulled or dragged over again, merging adjacent holes! */
  expandNearbyHole(center, side, boost = 1.0) {
    const I = this.info;
    const s = side >= 0 ? 1 : -1;
    const ls = this.runLengthScale ?? 1.0;
    let best = null, bestD = Infinity;
    for (let i = this.holes.length - 1; i >= 0; i--) {
      const h = this.holes[i];
      if ((h.side >= 0 ? 1 : -1) !== s) continue;
      if (h.severed || this._crossesCut(s, center.y, h.center.y)) continue;
      const d = this._legDelta(center, h.center, s).dist;
      const reach = Math.max(h.r * 2.1, I.legLen * 0.048);
      if (d < reach && d < bestD) { best = h; bestD = d; }
    }
    if (!best) return false;
    if (!best.ruptured) {
      this.ruptureSnag(best);
    } else {
      best.r = Math.min(I.legLen * 0.165, best.r * (1.0 + 0.22 * boost));
      best.openVel = Math.max(best.openVel, 3.4 * boost); // fresh elastic kick outward!
      best.upMax = Math.min(I.legLen * 0.18 * ls, best.upMax + I.legLen * 0.022 * boost * ls);
      best.downMax = Math.min(I.legLen * 0.20 * ls, best.downMax + I.legLen * 0.025 * boost * ls);
      best.speed = Math.max(best.speed, I.legLen * 0.24);
      this._coalesceHoles(best);
      this._checkSeparation(best);
      this._linkSameWale();
      this._writeHoles();
    }
    return true;
  }

  clearHoles() {
    this.holes.length = 0;
    if (this.cuts.length) {
      this.cuts.length = 0;
      this.uniforms.uCutCount.value = 0;
      this.cloth.trimCuts();
    }
    this._writeHoles();
  }

  _writeHoles() {
    const d = this.holeData;
    d.fill(0);
    this.holes.forEach((h, i) => {
      const o = i * HOLE_TEXELS * 4;
      // Texel 0: (cx, cy, cz, r)
      d[o] = h.center.x; d[o + 1] = h.center.y; d[o + 2] = h.center.z; d[o + 3] = h.r;
      // Texel 1: (seed, runUp, runDown, side)
      d[o + 4] = h.seed; d[o + 5] = h.up; d[o + 6] = h.down; d[o + 7] = h.side >= 0 ? 1 : -1;
      // Texel 2: (openAmt, tilt, aspect, satMode + satOpen * 0.99)
      const packedSat = h.satMode + Math.min(0.99, Math.max(0, h.satOpen));
      d[o + 8] = h.openPos; d[o + 9] = h.tilt; d[o + 10] = h.aspect; d[o + 11] = packedSat;
      // Texel 3: positive vertical lengths and signed angular deltas, up then down
      if (h.links) d.set(h.links, o + 12);
    });
    this.uniforms.uHoleCount.value = this.holes.length;
    this.holeTex.needsUpdate = true;
  }

  isInHole(p, side) {
    if (this._crossesCut(side, p.y, p.y)) return true;
    const I = this.info;
    const ax = (y, s) => { const a = s >= 0 ? I.axisL : I.axisR; return [a.x + a.y * y, a.z + a.w * y]; };
    const [px, pz] = ax(p.y, side);
    const ang = Math.atan2(p.z - pz, p.x - px);
    for (const h of this.holes) {
      if (!h.ruptured) continue;
      if ((h.side >= 0) !== (side >= 0)) continue;
      const [cx, cz] = ax(h.center.y, side);
      const angC = Math.atan2(h.center.z - cz, h.center.x - cx);
      let da = ang - angC;
      da = ((da + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      const qx = da * Math.hypot(h.center.x - cx, h.center.z - cz);
      const qy = p.y - h.center.y;
      // Only treat the inner empty center as bare skin, so user can still grab right along the torn rim!
      if (Math.hypot(qx / (h.r * 0.58), qy / (h.r * 0.85)) < 0.72) return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ raycast hit helpers
  bindHit(hit) {
    const body = this.proxy;
    const geo = body.geometry;
    const f = hit.face;
    const ids = [f.a, f.b, f.c];
    const P = geo.attributes.position, N = geo.attributes.normal;
    const vs = ids.map((i) =>
      this.isSkinned
        ? body.getVertexPosition(i, new THREE.Vector3())
        : new THREE.Vector3().fromBufferAttribute(P, i)
    );
    const pl = body.worldToLocal(hit.point.clone());
    const bary = new THREE.Vector3();
    THREE.Triangle.getBarycoord(pl, vs[0], vs[1], vs[2], bary);
    const bind = new THREE.Vector3(), normal = new THREE.Vector3(), tmp = new THREE.Vector3();
    const b = [bary.x, bary.y, bary.z];
    ids.forEach((i, k) => {
      bind.addScaledVector(tmp.fromBufferAttribute(P, i), b[k]);
      normal.addScaledVector(tmp.fromBufferAttribute(N, i), b[k]);
    });
    normal.normalize();
    const nearest = ids[b.indexOf(Math.max(...b))];
    const side = this.proxySide[nearest] || Math.sign(bind.x - this.info.centerX) || 1;
    const covered = ids.every((i) => this.proxyKeep[i]) && bind.y <= this.getCutY() && this.mesh.visible && !this.isInHole(bind, side);
    return { bind, normal, side, covered, vertex: nearest, worldToBind: this.worldToBindMatrix(nearest) };
  }

  worldToBindMatrix(vi) {
    const body = this.proxy;
    if (!this.isSkinned) {
      return new THREE.Matrix3().setFromMatrix4(body.matrixWorld).invert();
    }
    const sk = body.skeleton;
    const si = body.geometry.attributes.skinIndex, sw = body.geometry.attributes.skinWeight;
    const acc = new Array(16).fill(0);
    const m = new THREE.Matrix4();
    for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(vi, k); if (!w) continue;
      const j = si.getComponent(vi, k);
      m.multiplyMatrices(sk.bones[j].matrixWorld, sk.boneInverses[j]);
      for (let e = 0; e < 16; e++) acc[e] += m.elements[e] * w;
    }
    const S = new THREE.Matrix4().fromArray(acc);
    const M = new THREE.Matrix4().copy(body.matrixWorld).multiply(body.bindMatrixInverse).multiply(S).multiply(body.bindMatrix);
    return new THREE.Matrix3().setFromMatrix4(M).invert();
  }

  // ------------------------------------------------------------------ per frame
  update(dt, time, lights) {
    this.uniforms.uTime.value = time;

    if (this.cloth) {
      this.cloth.update(dt);
      this.backMesh.visible = this.mesh.visible && this.cloth.isActive;
      this.uniforms.uPullActive.value = this.cloth.isActive ? 1.0 : 0.0;
    }

    // Animate damped spring-overshoot elastic hole expansion + staggered companion pops + vertical runs
    let dirty = false;
    const cdt = Math.min(dt, 1 / 30);
    if (this.cuts.some(c => !c.done)) this._retract(Math.min(dt, 0.1));
    // Resolve delayed splits separately: rupture can merge and remove neighbors.
    let due;
    for (const h of this.holes) {
      if (!(h.delay > 0)) continue;
      h.delay -= cdt;
      if (h.delay <= 0) (due ??= []).push(h);
    }
    if (due) {
      for (const h of due) if (this.holes.includes(h)) this.ruptureSnag(h);
    }
    for (const h of this.holes) {
      if (h.ruptured) {
        if (Math.abs(1.0 - h.openPos) > 0.002 || Math.abs(h.openVel) > 0.005) {
          const acc = (1.0 - h.openPos) * 145 - h.openVel * 14.5;
          h.openVel += acc * cdt;
          h.openPos = Math.max(0.46, h.openPos + h.openVel * cdt);
          if (Math.abs(1.0 - h.openPos) < 0.002 && Math.abs(h.openVel) < 0.005) {
            h.openPos = 1.0;
            h.openVel = 0;
          }
          dirty = true;
        }
        if (h.satMode > 0 && h.satOpen < 0.99) {
          if (h.satDelay > 0) {
            h.satDelay -= cdt;
          } else {
            h.satOpen = Math.min(0.99, h.satOpen + cdt * 5.2);
          }
          dirty = true;
        }
        if (this.runSpeed > 0 && (h.up < h.upMax || h.down < h.downMax)) {
          const s = h.speed * cdt * (this.runSpeed ?? 1);
          h.up = Math.min(h.upMax, h.up + s * (1.0 + 0.18 * Math.sin(h.seed)));
          h.down = Math.min(h.downMax, h.down + s * (1.0 - 0.18 * Math.sin(h.seed)));
          h.speed = Math.max(this.info.legLen * 0.08, h.speed * Math.pow(0.36, cdt));
          dirty = true;
        }
      }
    }
    if (dirty) this._writeHoles();
    if (lights) this.setLights(lights);
    this.liquid.update(dt);
  }

  setLights({ key, fill, rim, hemi }) {
    const u = this.uniforms;
    const dir = (l, out) => out.copy(l.position).sub(l.target.position).normalize();
    if (key) { dir(key, u.uKeyDir.value); u.uKeyColor.value.copy(key.color).multiplyScalar(key.intensity * 0.52); }
    if (fill) { dir(fill, u.uFillDir.value); u.uFillColor.value.copy(fill.color).multiplyScalar(fill.intensity * 0.52); }
    if (rim) { dir(rim, u.uRimDir.value); u.uRimColor.value.copy(rim.color).multiplyScalar(rim.intensity * 0.62); }
    if (hemi) {
      u.uSkyColor.value.copy(hemi.color).multiplyScalar(hemi.intensity * 0.48);
      u.uGroundColor.value.copy(hemi.groundColor).multiplyScalar(hemi.intensity * 0.48);
    }
  }

  /** Cleanly remove stockings and restore the original body mesh geometry & material. */
  dispose() {
    if (this.body.geometry !== this._origGeometry) {
      this.body.geometry.dispose();
      this.body.geometry = this._origGeometry;
    }
    if (this._patchedMaterials) {
      this._patchedMaterials.forEach((m) => m?.dispose?.());
      this._patchedMaterials = null;
    }
    this.body.material = this._origMaterial;

    this.mesh.parent?.remove(this.mesh);
    this.backMesh.parent?.remove(this.backMesh);
    this.proxy.parent?.remove(this.proxy);
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.backMaterial.dispose();
    this.proxy.material.dispose();
    this.liquid.dispose();
    this.holeTex.dispose();
    this.weaveTex.dispose();
    this.wrinkleTex.dispose();
  }
}
