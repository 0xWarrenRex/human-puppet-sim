import * as THREE from 'three';

/**
 * Welded-normal adaptive PN-Triangle (Vlachos 2001) tessellation for skinned meshes.
 *
 * Improvements over naive subdivision:
 *  - Welds vertex normals across UV seams (identical 3D positions) before computing
 *    cubic Bézier patches, eliminating seam cracks and faceted shading creases.
 *  - Supports selective subdivision (e.g. tessellate only legs/hips at level 3-4 while
 *    leaving head/arms untouched) with crack-free T-junction-free transition strips.
 *  - Corrects quadratic normal weights (2*u*v) and recomputes smooth welded surface
 *    normals so specular highlights across curved legs are completely smooth.
 *
 * @param {THREE.BufferGeometry} geo
 * @param {number} level                       edge subdivisions for selected triangles (1..5)
 * @param {(a:number,b:number,c:number)=>boolean} [triFilter] returns true for triangles to subdivide
 */
export function tessellatePN(geo, level = 3, triFilter = null) {
  const n = Math.max(1, Math.min(5, level | 0));
  const P = geo.attributes.position;
  const N = geo.attributes.normal;
  const UV = geo.attributes.uv;
  const SI = geo.attributes.skinIndex;
  const SW = geo.attributes.skinWeight;
  const src = geo.index ? geo.index.array : Uint32Array.from({ length: P.count }, (_, i) => i);
  const vCount = P.count;
  const triCount = src.length / 3;

  // 1. Weld identical 3D positions to unify normals across UV seams
  const posHash = new Map();
  const posId = new Int32Array(vCount);
  let uniquePos = 0;
  for (let i = 0; i < vCount; i++) {
    const k = `${Math.round(P.getX(i) * 1e5)}_${Math.round(P.getY(i) * 1e5)}_${Math.round(P.getZ(i) * 1e5)}`;
    let id = posHash.get(k);
    if (id === undefined) {
      id = uniquePos++;
      posHash.set(k, id);
    }
    posId[i] = id;
  }

  // Smooth area-weighted welded normals from the source topology
  const smoothNx = new Float32Array(uniquePos);
  const smoothNy = new Float32Array(uniquePos);
  const smoothNz = new Float32Array(uniquePos);
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3();

  for (let t = 0; t < src.length; t += 3) {
    const a = src[t], b = src[t + 1], c = src[t + 2];
    v0.fromBufferAttribute(P, a);
    v1.fromBufferAttribute(P, b);
    v2.fromBufferAttribute(P, c);
    e1.subVectors(v1, v0);
    e2.subVectors(v2, v0);
    fn.crossVectors(e1, e2); // magnitude = 2 * area
    const pa = posId[a], pb = posId[b], pc = posId[c];
    smoothNx[pa] += fn.x; smoothNy[pa] += fn.y; smoothNz[pa] += fn.z;
    smoothNx[pb] += fn.x; smoothNy[pb] += fn.y; smoothNz[pb] += fn.z;
    smoothNx[pc] += fn.x; smoothNy[pc] += fn.y; smoothNz[pc] += fn.z;
  }
  for (let i = 0; i < uniquePos; i++) {
    const len = Math.hypot(smoothNx[i], smoothNy[i], smoothNz[i]);
    if (len > 1e-12) {
      smoothNx[i] /= len; smoothNy[i] /= len; smoothNz[i] /= len;
    } else {
      smoothNy[i] = 1;
    }
  }

  // 2. Determine per-triangle subdivision & per-position-edge max subdivision
  const triSub = new Uint8Array(triCount);
  const edgeSubMap = new Map();
  const pEdgeId = (pa, pb) => (pa < pb ? `${pa}_${pb}` : `${pb}_${pa}`);

  for (let t = 0; t < triCount; t++) {
    const a = src[t * 3], b = src[t * 3 + 1], c = src[t * 3 + 2];
    const sub = (!triFilter || triFilter(a, b, c)) ? n : 1;
    triSub[t] = sub;
    if (sub > 1) {
      const pa = posId[a], pb = posId[b], pc = posId[c];
      for (const ek of [pEdgeId(pa, pb), pEdgeId(pb, pc), pEdgeId(pc, pa)]) {
        if ((edgeSubMap.get(ek) || 1) < sub) edgeSubMap.set(ek, sub);
      }
    }
  }

  // 3. Emit tessellated geometry
  const pos = [], nor = [], uv = [], si = [], sw = [], idx = [];
  const keyMap = new Map();
  let count = 0;

  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const q = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  const b300 = new THREE.Vector3(), b030 = new THREE.Vector3(), b003 = new THREE.Vector3();
  const b210 = new THREE.Vector3(), b120 = new THREE.Vector3(), b021 = new THREE.Vector3();
  const b012 = new THREE.Vector3(), b102 = new THREE.Vector3(), b201 = new THREE.Vector3();
  const b111 = new THREE.Vector3();
  const n200 = new THREE.Vector3(), n020 = new THREE.Vector3(), n002 = new THREE.Vector3();
  const n110 = new THREE.Vector3(), n011 = new THREE.Vector3(), n101 = new THREE.Vector3();
  const outPos = new THREE.Vector3(), outNor = new THREE.Vector3();
  const wmap = new Map();

  function setCtrl(out, i, j) {
    const wij = tmp.subVectors(p[j], p[i]).dot(q[i]);
    out.copy(p[i]).multiplyScalar(2).add(p[j]).addScaledVector(q[i], -wij).multiplyScalar(1 / 3);
  }
  function setNCtrl(out, i, j) {
    tmp2.subVectors(p[j], p[i]);
    const dd = tmp2.dot(tmp2) || 1e-12;
    const v = 2 * tmp2.dot(tmp.addVectors(q[i], q[j])) / dd;
    out.addVectors(q[i], q[j]).addScaledVector(tmp2, -v).normalize();
  }

  // Evaluate a cubic PN curve along a single edge (ia -> ib) at parameter s in [0, 1]
  function evalEdge(outP, outN, ia, ib, s) {
    const pa = posId[ia], pb = posId[ib];
    v0.fromBufferAttribute(P, ia);
    v1.fromBufferAttribute(P, ib);
    e1.set(smoothNx[pa], smoothNy[pa], smoothNz[pa]);
    e2.set(smoothNx[pb], smoothNy[pb], smoothNz[pb]);
    const w01 = tmp.subVectors(v1, v0).dot(e1);
    const w10 = tmp.subVectors(v0, v1).dot(e2);
    const c0 = b210.copy(v0).multiplyScalar(2).add(v1).addScaledVector(e1, -w01).multiplyScalar(1 / 3);
    const c1 = b120.copy(v1).multiplyScalar(2).add(v0).addScaledVector(e2, -w10).multiplyScalar(1 / 3);
    const t = 1 - s;
    outP.set(0, 0, 0)
      .addScaledVector(v0, t * t * t)
      .addScaledVector(c0, 3 * t * t * s)
      .addScaledVector(c1, 3 * t * s * s)
      .addScaledVector(v1, s * s * s);
    tmp2.subVectors(v1, v0);
    const dd = tmp2.dot(tmp2) || 1e-12;
    const vv = 2 * tmp2.dot(tmp.addVectors(e1, e2)) / dd;
    fn.addVectors(e1, e2).addScaledVector(tmp2, -vv).normalize();
    outN.set(0, 0, 0)
      .addScaledVector(e1, t * t)
      .addScaledVector(fn, 2 * t * s)
      .addScaledVector(e2, s * s)
      .normalize();
  }

  function pushSkinAndUV(tri, u, v, wv) {
    const bc = [u, v, wv];
    if (UV) {
      let ua = 0, ub = 0;
      for (let k = 0; k < 3; k++) {
        ua += UV.getX(tri[k]) * bc[k];
        ub += UV.getY(tri[k]) * bc[k];
      }
      uv.push(ua, ub);
    }
    if (SI && SW) {
      wmap.clear();
      for (let k = 0; k < 3; k++) {
        if (bc[k] <= 1e-6) continue;
        for (let c = 0; c < 4; c++) {
          const wt = SW.getComponent(tri[k], c);
          if (wt <= 0) continue;
          const j = SI.getComponent(tri[k], c);
          wmap.set(j, (wmap.get(j) || 0) + wt * bc[k]);
        }
      }
      const top = [...wmap.entries()].sort((A, B) => B[1] - A[1]).slice(0, 4);
      const sum = top.reduce((A, e) => A + e[1], 0) || 1;
      for (let c = 0; c < 4; c++) {
        si.push(top[c] ? top[c][0] : 0);
        sw.push(top[c] ? top[c][1] / sum : 0);
      }
    }
  }

  function emitPatchVertex(key, tri, u, v, wv) {
    if (key && keyMap.has(key)) return keyMap.get(key);
    const uu = u * u, vv = v * v, ww = wv * wv;
    outPos.set(0, 0, 0)
      .addScaledVector(b300, uu * u).addScaledVector(b030, vv * v).addScaledVector(b003, ww * wv)
      .addScaledVector(b210, 3 * uu * v).addScaledVector(b120, 3 * u * vv)
      .addScaledVector(b201, 3 * uu * wv).addScaledVector(b021, 3 * vv * wv)
      .addScaledVector(b102, 3 * u * ww).addScaledVector(b012, 3 * v * ww)
      .addScaledVector(b111, 6 * u * v * wv);
    outNor.set(0, 0, 0)
      .addScaledVector(n200, uu).addScaledVector(n020, vv).addScaledVector(n002, ww)
      .addScaledVector(n110, 2 * u * v).addScaledVector(n011, 2 * v * wv).addScaledVector(n101, 2 * u * wv)
      .normalize();
    pos.push(outPos.x, outPos.y, outPos.z);
    nor.push(outNor.x, outNor.y, outNor.z);
    pushSkinAndUV(tri, u, v, wv);
    const id = count++;
    if (key) keyMap.set(key, id);
    return id;
  }

  function emitRawVertex(vi) {
    const key = 'v' + vi;
    if (keyMap.has(key)) return keyMap.get(key);
    const pid = posId[vi];
    pos.push(P.getX(vi), P.getY(vi), P.getZ(vi));
    if (N) nor.push(N.getX(vi), N.getY(vi), N.getZ(vi));
    else nor.push(smoothNx[pid], smoothNy[pid], smoothNz[pid]);
    if (UV) uv.push(UV.getX(vi), UV.getY(vi));
    if (SI && SW) {
      for (let c = 0; c < 4; c++) {
        si.push(SI.getComponent(vi, c));
        sw.push(SW.getComponent(vi, c));
      }
    }
    const id = count++;
    keyMap.set(key, id);
    return id;
  }

  function edgeKey(a, b, k, sub) {
    return a < b ? `e${a}_${b}_${k}:${sub}` : `e${b}_${a}_${sub - k}:${sub}`;
  }

  for (let t = 0; t < triCount; t++) {
    const tri = [src[t * 3], src[t * 3 + 1], src[t * 3 + 2]];
    const sub = triSub[t];

    if (sub === 1) {
      // Check if any edge borders a subdivided triangle (crack-free transition)
      const pa = posId[tri[0]], pb = posId[tri[1]], pc = posId[tri[2]];
      const s01 = edgeSubMap.get(pEdgeId(pa, pb)) || 1;
      const s12 = edgeSubMap.get(pEdgeId(pb, pc)) || 1;
      const s20 = edgeSubMap.get(pEdgeId(pc, pa)) || 1;
      if (s01 === 1 && s12 === 1 && s20 === 1) {
        idx.push(emitRawVertex(tri[0]), emitRawVertex(tri[1]), emitRawVertex(tri[2]));
        continue;
      }
      // Transition triangle: build ordered perimeter vertices along all 3 edges and fan from centroid
      const ring = [];
      const addEdge = (i0, i1, s, bc0, bc1) => {
        ring.push(emitRawVertex(tri[i0]));
        for (let k = 1; k < s; k++) {
          const f = k / s;
          const ek = edgeKey(tri[i0], tri[i1], k, s);
          if (keyMap.has(ek)) {
            ring.push(keyMap.get(ek));
          } else {
            evalEdge(outPos, outNor, tri[i0], tri[i1], f);
            pos.push(outPos.x, outPos.y, outPos.z);
            nor.push(outNor.x, outNor.y, outNor.z);
            const u = bc0[0] * (1 - f) + bc1[0] * f;
            const v = bc0[1] * (1 - f) + bc1[1] * f;
            const w = bc0[2] * (1 - f) + bc1[2] * f;
            pushSkinAndUV(tri, u, v, w);
            const id = count++;
            keyMap.set(ek, id);
            ring.push(id);
          }
        }
      };
      addEdge(0, 1, s01, [1, 0, 0], [0, 1, 0]);
      addEdge(1, 2, s12, [0, 1, 0], [0, 0, 1]);
      addEdge(2, 0, s20, [0, 0, 1], [1, 0, 0]);
      // Centroid vertex
      outPos.set(0, 0, 0);
      outNor.set(0, 0, 0);
      for (let k = 0; k < 3; k++) {
        outPos.x += P.getX(tri[k]) / 3; outPos.y += P.getY(tri[k]) / 3; outPos.z += P.getZ(tri[k]) / 3;
        const pid = posId[tri[k]];
        outNor.x += smoothNx[pid]; outNor.y += smoothNy[pid]; outNor.z += smoothNz[pid];
      }
      outNor.normalize();
      pos.push(outPos.x, outPos.y, outPos.z);
      nor.push(outNor.x, outNor.y, outNor.z);
      pushSkinAndUV(tri, 1 / 3, 1 / 3, 1 / 3);
      const cid = count++;
      for (let r = 0; r < ring.length; r++) {
        idx.push(cid, ring[r], ring[(r + 1) % ring.length]);
      }
      continue;
    }

    // Curved PN-triangle patch (using welded smooth normals!)
    for (let k = 0; k < 3; k++) {
      p[k].fromBufferAttribute(P, tri[k]);
      const pid = posId[tri[k]];
      q[k].set(smoothNx[pid], smoothNy[pid], smoothNz[pid]);
    }
    b300.copy(p[0]); b030.copy(p[1]); b003.copy(p[2]);
    setCtrl(b210, 0, 1); setCtrl(b120, 1, 0);
    setCtrl(b021, 1, 2); setCtrl(b012, 2, 1);
    setCtrl(b102, 2, 0); setCtrl(b201, 0, 2);
    tmp.set(0, 0, 0).add(b210).add(b120).add(b021).add(b012).add(b102).add(b201).multiplyScalar(1 / 6);
    tmp2.set(0, 0, 0).add(p[0]).add(p[1]).add(p[2]).multiplyScalar(1 / 3);
    b111.copy(tmp).addScaledVector(tmp.clone().sub(tmp2), 0.5);

    n200.copy(q[0]); n020.copy(q[1]); n002.copy(q[2]);
    setNCtrl(n110, 0, 1); setNCtrl(n011, 1, 2); setNCtrl(n101, 2, 0);

    const grid = [];
    for (let i = 0; i <= sub; i++) {
      grid[i] = [];
      for (let j = 0; j <= sub - i; j++) {
        const v = i / sub, wv = j / sub, u = 1 - v - wv;
        let key = null;
        if (i === 0 && j === 0) key = 'v' + tri[0];
        else if (i === sub) key = 'v' + tri[1];
        else if (j === sub) key = 'v' + tri[2];
        else if (j === 0) key = edgeKey(tri[0], tri[1], i, sub);
        else if (i === 0) key = edgeKey(tri[0], tri[2], j, sub);
        else if (i + j === sub) key = edgeKey(tri[1], tri[2], j, sub);
        grid[i][j] = emitPatchVertex(key, tri, u, v, wv);
      }
    }
    for (let i = 0; i < sub; i++) {
      for (let j = 0; j < sub - i; j++) {
        idx.push(grid[i][j], grid[i + 1][j], grid[i][j + 1]);
        if (j < sub - i - 1) idx.push(grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]);
      }
    }
  }

  // 4. Recompute smooth welded normals on the subdivided region so reflections have zero faceting
  const outP = new Float32Array(pos);
  const outN = new Float32Array(nor);
  const weldMap = new Map();
  const outPid = new Int32Array(count);
  let uOut = 0;
  for (let i = 0; i < count; i++) {
    const k = `${Math.round(outP[i * 3] * 1e5)}_${Math.round(outP[i * 3 + 1] * 1e5)}_${Math.round(outP[i * 3 + 2] * 1e5)}`;
    let id = weldMap.get(k);
    if (id === undefined) { id = uOut++; weldMap.set(k, id); }
    outPid[i] = id;
  }
  const accNx = new Float32Array(uOut);
  const accNy = new Float32Array(uOut);
  const accNz = new Float32Array(uOut);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const ax = outP[a * 3], ay = outP[a * 3 + 1], az = outP[a * 3 + 2];
    const bx = outP[b * 3] - ax, by = outP[b * 3 + 1] - ay, bz = outP[b * 3 + 2] - az;
    const cx = outP[c * 3] - ax, cy = outP[c * 3 + 1] - ay, cz = outP[c * 3 + 2] - az;
    const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx;
    const pa = outPid[a], pb = outPid[b], pc = outPid[c];
    accNx[pa] += nx; accNy[pa] += ny; accNz[pa] += nz;
    accNx[pb] += nx; accNy[pb] += ny; accNz[pb] += nz;
    accNx[pc] += nx; accNy[pc] += ny; accNz[pc] += nz;
  }
  // Blend smoothed area-weighted normal with PN normal on all subdivided vertices
  for (let i = 0; i < count; i++) {
    const pid = outPid[i];
    const lx = accNx[pid], ly = accNy[pid], lz = accNz[pid];
    const len = Math.hypot(lx, ly, lz);
    if (len > 1e-12) {
      const snx = lx / len, sny = ly / len, snz = lz / len;
      const pnx = outN[i * 3], pny = outN[i * 3 + 1], pnz = outN[i * 3 + 2];
      // Preserve sharp normals if raw mesh intentionally had a hard crease (e.g. lips/eyes),
      // otherwise use butter-smooth welded normal!
      if (snx * pnx + sny * pny + snz * pnz > 0.7) {
        const bx = snx * 0.8 + pnx * 0.2;
        const by = sny * 0.8 + pny * 0.2;
        const bz = snz * 0.8 + pnz * 0.2;
        const bl = Math.hypot(bx, by, bz) || 1;
        outN[i * 3] = bx / bl;
        outN[i * 3 + 1] = by / bl;
        outN[i * 3 + 2] = bz / bl;
      }
    }
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(outP, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(outN, 3));
  if (UV) out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (SI && SW) {
    out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    out.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  }
  out.setIndex(count > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}
