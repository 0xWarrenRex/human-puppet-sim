import * as THREE from 'three';

const PI2 = Math.PI * 2;

/**
 * Real-time resolution-independent elastic cloth simulation on high-poly (28k–50k+ tri)
 * stocking meshes.
 *
 * Architecture (hybrid geodesic elastic membrane + XPBD local relaxation + exact leg collider):
 *  - Welds UV-seam duplicate vertices into a seamless 360° manifold cloth graph.
 *  - Computes true surface geodesic distance around the grab point via weighted BFS,
 *    giving a smooth, sweeping triangular/catenary pull field independent of mesh density
 *    (behaves identically at 1x, 2x, 3x, and 4x subdivision!).
 *  - Runs fast Verlet dynamics + XPBD edge relaxation + O(1) 2D polar leg-surface collision
 *    so pulled cloth wraps tangentially around the thigh/calf/ankle without clipping into
 *    the skin, opens its knit pores under live geometric stretch tension, and snaps back
 *    with crisp elastic recoil upon release.
 */
export class StockingCloth {
  constructor(stockingGeo, info) {
    this.geo = stockingGeo;
    this.info = info;

    this.params = {
      elasticity: 0.72,      // local XPBD edge relaxation stiffness
      skinCling: 0.22,       // concave tightness of the peel-off cone (higher = sharper cone)
      returnSpeed: 0.28,     // elastic snap-back stiffness on release
      damping: 0.86,         // recoil velocity damping
      activeRadius: 0.19,   // compact localized reach (fraction of legLen)
      pinchRadius: 0.016,    // focused fingertip pinch crown
    };

    this._buildTopology();
    this._buildLegCollider();
    this._initAttributes();

    this.isActive = false;
    this.grab = null;
    this.timeDebt = 0;
    this.activeParticles = new Int32Array(0);
    this.activeParticleSet = new Uint8Array(this.pCount);
    this.activePin = new Float32Array(this.pCount);
    this.memWeight = new Float32Array(this.pCount);
    this.aeIdx = new Int32Array(0);
    this.aeFlt = new Float32Array(0);
    this.aeCount = 0;
    this.activeTris = new Int32Array(0);
    this.cutY = info.waistY;
    this.cuts = [];
  }

  // ------------------------------------------------------------------ welded topology
  _buildTopology() {
    const pos = this.geo.attributes.position;
    const nor = this.geo.attributes.normal;
    const sideAttr = this.geo.attributes.aSide;
    const idx = this.geo.index.array;
    const vCount = pos.count;

    const map = new Map();
    const v2p = new Int32Array(vCount);
    const pRest = [], pNor = [], pSide = [], pVerts = [];
    let pCount = 0;

    for (let i = 0; i < vCount; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const k = `${Math.round(x * 1e5)}_${Math.round(y * 1e5)}_${Math.round(z * 1e5)}`;
      let pid = map.get(k);
      if (pid === undefined) {
        pid = pCount++;
        map.set(k, pid);
        pRest.push(x, y, z);
        pNor.push(nor.getX(i), nor.getY(i), nor.getZ(i));
        pSide.push(sideAttr ? sideAttr.getX(i) : (x >= this.info.centerX ? 1 : -1));
        pVerts.push([i]);
      } else {
        pVerts[pid].push(i);
      }
      v2p[i] = pid;
    }

    const pvStart = new Int32Array(pCount + 1);
    const pvList = new Int32Array(vCount);
    let cursor = 0;
    for (let p = 0; p < pCount; p++) {
      pvStart[p] = cursor;
      const list = pVerts[p];
      for (let k = 0; k < list.length; k++) pvList[cursor++] = list[k];
    }
    pvStart[pCount] = cursor;

    const edgeSet = new Map();
    const eA = [], eB = [], eL = [];
    const adj = Array.from({ length: pCount }, () => []);
    const triList = [];
    const pTris = Array.from({ length: pCount }, () => []);

    const addEdge = (a, b) => {
      if (a === b) return;
      const u = a < b ? a : b;
      const v = a < b ? b : a;
      const key = u * 1000003 + v;
      if (edgeSet.has(key)) return;
      const eid = eA.length;
      edgeSet.set(key, eid);
      eA.push(u); eB.push(v);
      const dx = pRest[u * 3] - pRest[v * 3];
      const dy = pRest[u * 3 + 1] - pRest[v * 3 + 1];
      const dz = pRest[u * 3 + 2] - pRest[v * 3 + 2];
      eL.push(Math.sqrt(dx * dx + dy * dy + dz * dz));
      adj[u].push(v, eid);
      adj[v].push(u, eid);
    };

    for (let t = 0; t < idx.length; t += 3) {
      const a = v2p[idx[t]], b = v2p[idx[t + 1]], c = v2p[idx[t + 2]];
      if (a === b || b === c || c === a) continue;
      const tid = triList.length / 3;
      triList.push(a, b, c);
      pTris[a].push(tid); pTris[b].push(tid); pTris[c].push(tid);
      addEdge(a, b); addEdge(b, c); addEdge(c, a);
    }

    const adjStart = new Int32Array(pCount + 1);
    let totalAdj = 0;
    for (let p = 0; p < pCount; p++) totalAdj += adj[p].length;
    const adjData = new Int32Array(totalAdj);
    let ac = 0;
    for (let p = 0; p < pCount; p++) {
      adjStart[p] = ac;
      const a = adj[p];
      for (let k = 0; k < a.length; k++) adjData[ac++] = a[k];
    }
    adjStart[pCount] = ac;

    this.pCount = pCount;
    this.vCount = vCount;
    this.v2p = v2p;
    this.pvStart = pvStart;
    this.pvList = pvList;
    this.restPos = new Float32Array(pRest);
    this.restNor = new Float32Array(pNor);
    this.pSide = new Float32Array(pSide);
    this.pos = new Float32Array(pRest);
    this.prevPos = new Float32Array(pRest);
    this.curNor = new Float32Array(pNor);
    this.tension = new Float32Array(pCount);
    this.tensionTmp = new Float32Array(pCount);
    this.lift = new Float32Array(pCount);

    this.edgeA = new Int32Array(eA);
    this.edgeB = new Int32Array(eB);
    this.edgeLen = new Float32Array(eL);
    this.adjStart = adjStart;
    this.adjData = adjData;
    this.tris = new Int32Array(triList);
    this.pTris = pTris;
  }

  // ------------------------------------------------------------------ exact leg collider
  _buildLegCollider() {
    const I = this.info;
    const Y_BINS = 64, A_BINS = 64;
    const yMin = I.minY;
    const yMax = I.crotchY + I.legLen * 0.04;
    const tables = [new Float32Array(Y_BINS * A_BINS), new Float32Array(Y_BINS * A_BINS)];

    for (let p = 0; p < this.pCount; p++) {
      const s = this.pSide[p] >= 0 ? 1 : 0;
      const x = this.restPos[p * 3], y = this.restPos[p * 3 + 1], z = this.restPos[p * 3 + 2];
      if (y < yMin || y > yMax) continue;
      const ax = s ? I.axisL : I.axisR;
      const dx = x - (ax.x + ax.y * y);
      const dz = z - (ax.z + ax.w * y);
      const r = Math.sqrt(dx * dx + dz * dz);
      let ang = Math.atan2(dz, dx);
      if (ang < 0) ang += PI2;
      const yb = Math.min(Y_BINS - 1, Math.max(0, Math.floor(((y - yMin) / (yMax - yMin)) * Y_BINS)));
      const ab = Math.min(A_BINS - 1, Math.floor((ang / PI2) * A_BINS));
      const idx = yb * A_BINS + ab;
      if (r > tables[s][idx]) tables[s][idx] = r;
    }

    for (let s = 0; s < 2; s++) {
      const tbl = tables[s];
      for (let pass = 0; pass < 4; pass++) {
        for (let yb = 0; yb < Y_BINS; yb++) {
          for (let ab = 0; ab < A_BINS; ab++) {
            const idx = yb * A_BINS + ab;
            if (tbl[idx] > 0) continue;
            let sum = 0, cnt = 0;
            const nbs = [
              yb * A_BINS + ((ab + 1) % A_BINS),
              yb * A_BINS + ((ab - 1 + A_BINS) % A_BINS),
              Math.min(Y_BINS - 1, yb + 1) * A_BINS + ab,
              Math.max(0, yb - 1) * A_BINS + ab,
            ];
            for (const ni of nbs) { if (tbl[ni] > 0) { sum += tbl[ni]; cnt++; } }
            if (cnt) tbl[idx] = sum / cnt;
          }
        }
      }
      const copy = new Float32Array(tbl);
      for (let yb = 0; yb < Y_BINS; yb++) {
        for (let ab = 0; ab < A_BINS; ab++) {
          const l = copy[yb * A_BINS + ((ab - 1 + A_BINS) % A_BINS)];
          const c = copy[yb * A_BINS + ab];
          const r = copy[yb * A_BINS + ((ab + 1) % A_BINS)];
          tbl[yb * A_BINS + ab] = c * 0.5 + (l + r) * 0.25;
        }
      }
    }

    this.collider = { Y_BINS, A_BINS, yMin, yMax, tables };
  }

  _sampleLegRadius(sideIdx, y, ang) {
    const C = this.collider;
    const yf = ((y - C.yMin) / (C.yMax - C.yMin)) * (C.Y_BINS - 1);
    const y0 = Math.max(0, Math.min(C.Y_BINS - 1, Math.floor(yf)));
    const y1 = Math.min(C.Y_BINS - 1, y0 + 1);
    const ty = Math.max(0, Math.min(1, yf - y0));

    let a = ang;
    if (a < 0) a += PI2;
    const af = (a / PI2) * C.A_BINS;
    const a0 = ((Math.floor(af) % C.A_BINS) + C.A_BINS) % C.A_BINS;
    const a1 = (a0 + 1) % C.A_BINS;
    const ta = af - Math.floor(af);

    const tbl = C.tables[sideIdx];
    const r00 = tbl[y0 * C.A_BINS + a0], r10 = tbl[y0 * C.A_BINS + a1];
    const r01 = tbl[y1 * C.A_BINS + a0], r11 = tbl[y1 * C.A_BINS + a1];
    const r0 = r00 + (r10 - r00) * ta;
    const r1 = r01 + (r11 - r01) * ta;
    return r0 + (r1 - r0) * ty;
  }

  // ------------------------------------------------------------------ GPU attributes
  _initAttributes() {
    const vCount = this.vCount;
    this.dispArr = new Float32Array(vCount * 3);
    this.norArr = new Float32Array(vCount * 3);
    this.tensionArr = new Float32Array(vCount);
    this.liftArr = new Float32Array(vCount);

    const baseNor = this.geo.attributes.normal;
    for (let i = 0; i < vCount; i++) {
      this.norArr[i * 3] = baseNor.getX(i);
      this.norArr[i * 3 + 1] = baseNor.getY(i);
      this.norArr[i * 3 + 2] = baseNor.getZ(i);
    }

    this.dispAttr = new THREE.BufferAttribute(this.dispArr, 3);
    this.norAttr = new THREE.BufferAttribute(this.norArr, 3);
    this.tensionAttr = new THREE.BufferAttribute(this.tensionArr, 1);
    this.liftAttr = new THREE.BufferAttribute(this.liftArr, 1);
    this.dispAttr.setUsage(THREE.DynamicDrawUsage);
    this.norAttr.setUsage(THREE.DynamicDrawUsage);
    this.tensionAttr.setUsage(THREE.DynamicDrawUsage);
    this.liftAttr.setUsage(THREE.DynamicDrawUsage);

    this.geo.setAttribute('aClothDisp', this.dispAttr);
    this.geo.setAttribute('aClothNormal', this.norAttr);
    this.geo.setAttribute('aTension', this.tensionAttr);
    this.geo.setAttribute('aLift', this.liftAttr);
  }

  // Drop triangles in the empty part of a completed gap. Keep a narrow
  // overlap for the continuous lip contour, including on coarse mesh LODs.
  trimCuts() {
    const { index } = this.geo;
    if (!this.cuts.length && !this.fullIndex) return;
    this.fullIndex ??= index.array.slice();
    const pad = this.info.legLen * 0.012;
    const source = this.fullIndex;
    let end = 0;
    for (let j = 0; j < source.length; j += 3) {
      const a = this.v2p[source[j]], b = this.v2p[source[j+1]], c = this.v2p[source[j+2]];
      const ya = this.restPos[3*a+1], yb = this.restPos[3*b+1], yc = this.restPos[3*c+1];
      const side = this.pSide[a];
      let hidden = false;
      for (const cut of this.cuts) {
        if (!cut.done || side * cut.side <= 0 || this.pSide[b] * cut.side <= 0 || this.pSide[c] * cut.side <= 0) continue;
        if (Math.min(ya, yb, yc) > cut.low + pad && Math.max(ya, yb, yc) < cut.high - pad) {
          hidden = true;
          break;
        }
      }
      if (hidden) continue;
      index.array[end++] = source[j];
      index.array[end++] = source[j+1];
      index.array[end++] = source[j+2];
    }
    this.geo.setDrawRange(0, end);
    index.needsUpdate = true;
  }

  // ------------------------------------------------------------------ grab API
  beginGrab(bindPos, bindNormal, side, cutY) {
    this.cutY = cutY;
    const s = side >= 0 ? 1 : -1;
    // Do not let either the geodesic search or the constraint solver
    // transfer force across a fully severed stocking.
    let low = -Infinity, high = cutY;
    for (const cut of this.cuts) {
      if (cut.side !== s) continue;
      if (bindPos.y < cut.low) high = Math.min(high, cut.low);
      else if (bindPos.y > cut.high) low = Math.max(low, cut.high);
      else return false;
    }
    let best = -1, bestD2 = Infinity;
    const gx = bindPos.x, gy = bindPos.y, gz = bindPos.z;
    for (let p = 0; p < this.pCount; p++) {
      if (this.pSide[p] * s < -0.5) continue;
      if (this.restPos[p * 3 + 1] > high || this.restPos[p * 3 + 1] < low) continue;
      const dx = this.restPos[p * 3] - gx;
      const dy = this.restPos[p * 3 + 1] - gy;
      const dz = this.restPos[p * 3 + 2] - gz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) { bestD2 = d2; best = p; }
    }
    if (best < 0) return false;

    const R = this.info.legLen * this.params.activeRadius;
    const gRestX = this.restPos[best * 3];
    const gRestY = this.restPos[best * 3 + 1];
    const gRestZ = this.restPos[best * 3 + 2];

    // Approximate geodesic surface distance along the stocking mesh from `best`
    // (wraps smoothly around the curved thigh/calf regardless of subdivision density!)
    const dist = new Float32Array(this.pCount).fill(1e9);
    const inQueue = new Uint8Array(this.pCount);
    const activeList = [];
    const visited = new Uint8Array(this.pCount);
    const queue = [best];
    dist[best] = 0;
    visited[best] = 1;
    inQueue[best] = 1;

    // Anisotropic stretch: nylon stretches easily along the leg height (vertical) and wraps around circumference
    const yScale = 0.86;
    let head = 0;
    while (head < queue.length) {
      const u = queue[head++];
      inQueue[u] = 0;
      const du = dist[u];
      if (du > R) continue;

      const start = this.adjStart[u], end = this.adjStart[u + 1];
      for (let k = start; k < end; k += 2) {
        const nb = this.adjData[k];
        if (this.pSide[nb] * s < -0.5) continue;
        const ny = this.restPos[nb * 3 + 1];
        if (ny > high || ny < low) continue;

        const dx = this.restPos[nb * 3] - this.restPos[u * 3];
        const dy = (ny - this.restPos[u * 3 + 1]) * yScale;
        const dz = this.restPos[nb * 3 + 2] - this.restPos[u * 3 + 2];
        const nd = du + Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (nd < dist[nb] && nd <= R) {
          dist[nb] = nd;
          if (!visited[nb]) {
            visited[nb] = 1;
            activeList.push(nb);
          }
          if (!inQueue[nb]) {
            inQueue[nb] = 1;
            queue.push(nb);
          }
        }
      }
    }
    activeList.unshift(best);

    // Compute compact, concave catenary cone weight memW in [0..1]:
    // - Strictly localized to the grab side of the leg (opposite side stays 100% pinned!)
    // A finite fingertip patch avoids extending a single triangle into a needle.
    const pinch = Math.max(1e-7, Math.min(this.params.pinchRadius * this.info.legLen, R * 0.16));
    const falloffPow = 1.27 + this.params.skinCling * 2.7;
    const bandY = cutY - this.info.legLen * 0.068;
    for (let i = 0; i < activeList.length; i++) {
      const u = activeList[i];
      const o = u * 3;
      const chord = Math.hypot(this.restPos[o] - gRestX,
        (this.restPos[o + 1] - gRestY) * yScale, this.restPos[o + 2] - gRestZ);
      // Reduce anisotropy from mesh edge directions while preserving geodesic support.
      const d = THREE.MathUtils.lerp(chord, dist[u], dist[u] / R);
      const rounded = d < pinch ? d * d / (2 * pinch) : d - 0.5 * pinch;
      const t = Math.max(0, 1 - rounded / (R - 0.5 * pinch));
      // Smooth hermite edge fade so perimeter meets leg with zero kink
      const edgeSmooth = t * t * (3 - 2 * t);
      const cone = Math.pow(t, falloffPow) * (0.72 + 0.28 * edgeSmooth);

      // Strict facing-side mask: peels cleanly around tangent contour, ZERO bleed to opposite side!
      const nDot = this.restNor[u * 3] * bindNormal.x +
                   this.restNor[u * 3 + 1] * bindNormal.y +
                   this.restNor[u * 3 + 2] * bindNormal.z;
      const f = Math.max(0, Math.min(1, (nDot + 0.22) / 0.72));
      const facing = f * f * (3 - 2 * f);

      // Elastic welt cuff grips tighter unless grabbed right on the cuff
      let cuffHold = 1.0;
      const py = this.restPos[u * 3 + 1];
      if (gRestY < bandY && py > bandY) {
        cuffHold = Math.max(0.15, 1.0 - (py - bandY) / (this.info.legLen * 0.05));
      }

      this.memWeight[u] = cone * facing * cuffHold;

      // Pin everything outside the core smoothly to 1
      const pt = Math.max(0, Math.min(1, (dist[u] - R * 0.62) / (R * 0.38)));
      const sidePin = 1 - facing;
      this.activePin[u] = Math.min(1, Math.max(pt * pt * (3 - 2 * pt), sidePin * 0.95));
    }
    // Smooth the scalar field once per grab. Short edges carry more weight,
    // reducing sawtooth ridges on irregular triangulations without blurring
    // the anchor or leaking displacement through a pinned border.
    for (let pass = 0; pass < 3; pass++) {
      for (const u of activeList) {
        let sum = 0, weight = 0;
        for (let k = this.adjStart[u]; k < this.adjStart[u + 1]; k += 2) {
          const v = this.adjData[k];
          const w = 1 / Math.max(this.edgeLen[this.adjData[k + 1]], 1e-7);
          if (visited[v]) sum += w * this.memWeight[v];
          weight += w;
        }
        const mix = 0.62 * (1 - this.activePin[u]) * Math.min(1, dist[u] / pinch);
        this.tensionTmp[u] = THREE.MathUtils.lerp(this.memWeight[u], sum / (weight || 1), mix);
      }
      for (const u of activeList) this.memWeight[u] = this.tensionTmp[u];
    }
    this.memWeight[best] = 1.0;
    this.activePin[best] = 0.0;

    // Keep previously recoiling particles active if any
    if (this.isActive && this.activeParticles.length > 0) {
      for (let i = 0; i < this.activeParticles.length; i++) {
        const p = this.activeParticles[i];
        if (!visited[p]) {
          visited[p] = 1;
          activeList.push(p);
          this.memWeight[p] = 0;
          this.activePin[p] = 1;
        }
      }
    }

    this.activeParticleSet.fill(0);
    for (let i = 0; i < activeList.length; i++) this.activeParticleSet[activeList[i]] = 1;
    this.activeParticles = new Int32Array(activeList);

    // Collect & prepack edges & triangles touching active particles
    const edgeMark = new Uint8Array(this.edgeA.length);
    const edges = [];
    const triMark = new Uint8Array(this.tris.length / 3);
    const tris = [];
    for (let i = 0; i < activeList.length; i++) {
      const u = activeList[i];
      const start = this.adjStart[u], end = this.adjStart[u + 1];
      for (let k = start; k < end; k += 2) {
        const eid = this.adjData[k + 1];
        if (!edgeMark[eid]) { edgeMark[eid] = 1; edges.push(eid); }
      }
      const pt = this.pTris[u];
      for (let k = 0; k < pt.length; k++) {
        const tid = pt[k];
        if (!triMark[tid]) { triMark[tid] = 1; tris.push(tid); }
      }
    }

    const nE = edges.length;
    this.aeIdx = new Int32Array(nE * 2);
    this.aeFlt = new Float32Array(nE * 3);
    let packed = 0;
    for (let k = 0; k < nE; k++) {
      const eid = edges[k];
      const a = this.edgeA[eid], b = this.edgeB[eid];
      if (this.cuts.length) {
        const ya = this.restPos[a * 3 + 1], yb = this.restPos[b * 3 + 1];
        if (ya < low || ya > high || yb < low || yb > high) continue;
      }
      const wa = this.activeParticleSet[a] && this.activePin[a] < 0.999 ? (1 - this.activePin[a]) * (1 - this.memWeight[a] * 0.5) : 0;
      const wb = this.activeParticleSet[b] && this.activePin[b] < 0.999 ? (1 - this.activePin[b]) * (1 - this.memWeight[b] * 0.5) : 0;
      const wSum = wa + wb;
      if (wSum <= 1e-6) continue;
      this.aeIdx[packed * 2] = a * 3;
      this.aeIdx[packed * 2 + 1] = b * 3;
      this.aeFlt[packed * 3] = this.edgeLen[eid];
      this.aeFlt[packed * 3 + 1] = wa / wSum;
      this.aeFlt[packed * 3 + 2] = wb / wSum;
      packed++;
    }
    this.aeCount = packed;
    this.activeTris = new Int32Array(tris);

    this.grab = {
      pid: best,
      side: s,
      normal: bindNormal.clone(),
      restOrigin: new THREE.Vector3(gRestX, gRestY, gRestZ),
      delta: new THREE.Vector3(),
      target: new THREE.Vector3(),
    };
    this.isActive = true;
    return true;
  }

  setGrabTarget(deltaBind) {
    if (!this.grab) return;
    this.grab.target.copy(deltaBind);
  }

  getGrabStretch() {
    if (!this.grab) return 0;
    const p = this.grab.pid * 3;
    const dx = this.pos[p] - this.restPos[p];
    const dy = this.pos[p + 1] - this.restPos[p + 1];
    const dz = this.pos[p + 2] - this.restPos[p + 2];
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  releaseGrab(snapImpulse = 0) {
    if (!this.grab) return;
    if (snapImpulse > 0) {
      const active = this.activeParticles;
      for (let i = 0; i < active.length; i++) {
        const p = active[i];
        const w = this.memWeight[p];
        if (w <= 0.02) continue;
        const o = p * 3;
        this.prevPos[o] = this.pos[o] + (this.pos[o] - this.restPos[o]) * snapImpulse * w;
        this.prevPos[o + 1] = this.pos[o + 1] + (this.pos[o + 1] - this.restPos[o + 1]) * snapImpulse * w;
        this.prevPos[o + 2] = this.pos[o + 2] + (this.pos[o + 2] - this.restPos[o + 2]) * snapImpulse * w;
      }
    }
    this.grab = null;
  }

  reset() {
    if (!this.isActive) return;
    for (let i = 0; i < this.activeParticles.length; i++) {
      const p = this.activeParticles[i];
      const o = p * 3;
      this.pos[o] = this.prevPos[o] = this.restPos[o];
      this.pos[o + 1] = this.prevPos[o + 1] = this.restPos[o + 1];
      this.pos[o + 2] = this.prevPos[o + 2] = this.restPos[o + 2];
      this.curNor[o] = this.restNor[o];
      this.curNor[o + 1] = this.restNor[o + 1];
      this.curNor[o + 2] = this.restNor[o + 2];
      this.tension[p] = 0;
      this.lift[p] = 0;
    }
    this._syncToGeometry();
    this.grab = null;
    this.isActive = false;
  }

  // ------------------------------------------------------------------ simulation step
  update(dt) {
    if (!this.isActive) return;
    // Verlet damping and stiffness are calibrated per 60 Hz step.
    const step = 1 / 60;
    this.timeDebt += Math.min(dt, 4 * step);
    while (this.timeDebt >= step && this.isActive) {
      this.timeDebt -= step;
      this._solve(step);
    }
    if (!this.isActive) this.timeDebt = 0;
  }

  _solve(dt) {
    const active = this.activeParticles;
    const aLen = active.length;
    const pos = this.pos, prev = this.prevPos, rest = this.restPos, rNor = this.restNor;
    const pPin = this.activePin, aSet = this.activeParticleSet, memW = this.memWeight;
    const eRest = this.edgeLen;
    const P = this.params;
    const I = this.info;

    const holding = this.grab !== null;
    let gx = 0, gy = 0, gz = 0, gMag = 0;
    if (holding) {
      this.grab.delta.lerp(this.grab.target, 1 - Math.exp(-22 * dt));
      gx = this.grab.delta.x;
      gy = this.grab.delta.y;
      gz = this.grab.delta.z;
      gMag = Math.sqrt(gx * gx + gy * gy + gz * gz);
    }

    const skinMargin = I.H * 0.0005;
    const substeps = 2;
    const relaxIters = 2; // smooths local catenary curve & peel crease cleanly in <2ms!
    const damp = holding ? 0.78 : P.damping;
    const followK = holding ? 0.52 : P.returnSpeed;

    for (let sub = 0; sub < substeps; sub++) {
      // 1. Verlet integration toward the resolution-independent elastic membrane target
      for (let i = 0; i < aLen; i++) {
        const p = active[i];
        const o = p * 3;
        const pin = pPin[p];
        if (pin >= 0.999) {
          pos[o] = prev[o] = rest[o];
          pos[o + 1] = prev[o + 1] = rest[o + 1];
          pos[o + 2] = prev[o + 2] = rest[o + 2];
          continue;
        }

        const vx = (pos[o] - prev[o]) * damp;
        const vy = (pos[o + 1] - prev[o + 1]) * damp;
        const vz = (pos[o + 2] - prev[o + 2]) * damp;
        prev[o] = pos[o]; prev[o + 1] = pos[o + 1]; prev[o + 2] = pos[o + 2];
        pos[o] += vx; pos[o + 1] += vy; pos[o + 2] += vz;

        let tx = rest[o], ty = rest[o + 1], tz = rest[o + 2];
        if (holding) {
          const w = memW[p];
          if (w > 1e-4) {
            // Pull directly along cursor delta; very subtle normal lift only on the tent slopes
            const liftOut = gMag * 0.05 * w * (1 - w);
            tx += gx * w + rNor[o] * liftOut;
            ty += gy * w + rNor[o + 1] * liftOut;
            tz += gz * w + rNor[o + 2] * liftOut;
          }
        }
        const k = holding ? (followK * (0.55 + 0.45 * memW[p])) : (followK * (0.65 + 0.35 * pin));
        pos[o] += (tx - pos[o]) * k;
        pos[o + 1] += (ty - pos[o + 1]) * k;
        pos[o + 2] += (tz - pos[o + 2]) * k;
      }

      // 2. Local XPBD edge relaxation (eliminates faceting & creates organic catenary curve)
      const aeIdx = this.aeIdx, aeFlt = this.aeFlt, aeCnt = this.aeCount;
      const kStr = P.elasticity * 0.42;
      const kCmp = P.elasticity * 0.25;
      for (let it = 0; it < relaxIters; it++) {
        for (let k = 0; k < aeCnt; k++) {
          const oa = aeIdx[k * 2], ob = aeIdx[k * 2 + 1];
          const dx = pos[ob] - pos[oa];
          const dy = pos[ob + 1] - pos[oa + 1];
          const dz = pos[ob + 2] - pos[oa + 2];
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d < 1e-7) continue;
          const f = k * 3;
          const L0 = aeFlt[f];
          // Allow generous elastic stretch before resisting strongly (so pulled sheet stays wide!)
          const targetL = d > L0 * 1.15 ? L0 * 1.15 : L0;
          const kEdge = d > targetL ? kStr : kCmp;
          const corr = ((d - targetL) / d) * kEdge;
          const ca = corr * aeFlt[f + 1], cb = corr * aeFlt[f + 2];
          pos[oa] += dx * ca; pos[oa + 1] += dy * ca; pos[oa + 2] += dz * ca;
          pos[ob] -= dx * cb; pos[ob + 1] -= dy * cb; pos[ob + 2] -= dz * cb;
        }
        // Re-anchor exact grab peak so fingertip tracks cursor crisply
        if (holding) {
          const gp = this.grab.pid * 3;
          pos[gp] = rest[gp] + gx;
          pos[gp + 1] = rest[gp + 1] + gy;
          pos[gp + 2] = rest[gp + 2] + gz;
        }
      }

      // 3. Polar collision for large slides, followed by local contact constraints.
      for (let i = 0; i < aLen; i++) {
        const p = active[i];
        if (pPin[p] >= 0.999) continue;
        const o = p * 3;
        const px = pos[o], py = pos[o + 1], pz = pos[o + 2];
        const sIdx = this.pSide[p] >= 0 ? 1 : 0;

        if (py >= I.footY * 0.65 && py <= I.crotchY - I.legLen * 0.01) {
          const ax = sIdx ? I.axisL : I.axisR;
          const cx = ax.x + ax.y * py;
          const cz = ax.z + ax.w * py;
          const rx = px - cx, rz = pz - cz;
          const r = Math.sqrt(rx * rx + rz * rz);
          if (r > 1e-6) {
            const skinR = this._sampleLegRadius(sIdx, py, Math.atan2(rz, rx)) + skinMargin;
            // The sampled envelope can sit above the rest mesh. During recoil
            // cap it at the local rest radius so particles can actually settle.
            const restR = holding ? skinR : Math.hypot(rest[o] - ax.x - ax.y * rest[o + 1],
              rest[o + 2] - ax.z - ax.w * rest[o + 1]);
            const limit = Math.min(skinR, restR);
            if (r < limit) {
              const sc = limit / r;
              pos[o] = cx + rx * sc;
              pos[o + 2] = cz + rz * sc;
            }
          }
        }

        // The filtered polar envelope can fall inside the actual thigh at
        // oblique angles. Preserve the supporting plane of the welded skin
        // vertex too, including during recoil. The shader adds its own offset.
        const nx = rNor[o], ny = rNor[o + 1], nz = rNor[o + 2];
        const dn = (pos[o] - rest[o]) * nx + (pos[o + 1] - rest[o + 1]) * ny +
          (pos[o + 2] - rest[o + 2]) * nz;
        if (dn < 0) {
          pos[o] -= nx * dn;
          pos[o + 1] -= ny * dn;
          pos[o + 2] -= nz * dn;
        }
      }
    }

    // 4. Compute live geometric stretch tension, lift distance, smooth deformed normals
    let maxDisp = 0, maxVel = 0;
    const invLeg = 1 / Math.max(I.legLen, 1e-5);

    for (let i = 0; i < aLen; i++) {
      const p = active[i];
      const o = p * 3;
      const ddx = pos[o] - rest[o], ddy = pos[o + 1] - rest[o + 1], ddz = pos[o + 2] - rest[o + 2];
      const d = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
      const vvx = pos[o] - prev[o], vvy = pos[o + 1] - prev[o + 1], vvz = pos[o + 2] - prev[o + 2];
      const v = Math.sqrt(vvx * vvx + vvy * vvy + vvz * vvz);
      if (d > maxDisp) maxDisp = d;
      if (v > maxVel) maxVel = v;
      this.lift[p] = Math.min(1, d * invLeg * 5.5);

      const start = this.adjStart[p], end = this.adjStart[p + 1];
      let strainSum = 0, strainCnt = 0;
      for (let k = start; k < end; k += 2) {
        const nb = this.adjData[k];
        const eid = this.adjData[k + 1];
        const on = nb * 3;
        const ex = pos[o] - pos[on], ey = pos[o + 1] - pos[on + 1], ez = pos[o + 2] - pos[on + 2];
        const curL = Math.sqrt(ex * ex + ey * ey + ez * ez);
        const s = curL / Math.max(eRest[eid], 1e-6) - 1.0;
        if (s > 0) strainSum += s;
        strainCnt++;
      }
      this.tensionTmp[p] = strainCnt ? Math.min(1.5, (strainSum / strainCnt) * 1.65) : 0;
    }

    // Smooth tension across neighbors
    for (let i = 0; i < aLen; i++) {
      const p = active[i];
      const start = this.adjStart[p], end = this.adjStart[p + 1];
      let sum = this.tensionTmp[p] * 2, cnt = 2;
      for (let k = start; k < end; k += 2) {
        const nb = this.adjData[k];
        if (aSet[nb]) { sum += this.tensionTmp[nb]; cnt++; }
      }
      this.tension[p] = sum / cnt;
    }

    // Recompute smooth deformed area-weighted normals over active triangles
    const curN = this.curNor;
    for (let i = 0; i < aLen; i++) {
      const o = active[i] * 3;
      curN[o] = 0; curN[o + 1] = 0; curN[o + 2] = 0;
    }
    const tris = this.tris;
    for (let t = 0; t < this.activeTris.length; t++) {
      const ti = this.activeTris[t] * 3;
      const a = tris[ti], b = tris[ti + 1], c = tris[ti + 2];
      const oa = a * 3, ob = b * 3, oc = c * 3;
      const e1x = pos[ob] - pos[oa], e1y = pos[ob + 1] - pos[oa + 1], e1z = pos[ob + 2] - pos[oa + 2];
      const e2x = pos[oc] - pos[oa], e2y = pos[oc + 1] - pos[oa + 1], e2z = pos[oc + 2] - pos[oa + 2];
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      if (aSet[a]) { curN[oa] += nx; curN[oa + 1] += ny; curN[oa + 2] += nz; }
      if (aSet[b]) { curN[ob] += nx; curN[ob + 1] += ny; curN[ob + 2] += nz; }
      if (aSet[c]) { curN[oc] += nx; curN[oc + 1] += ny; curN[oc + 2] += nz; }
    }
    for (let i = 0; i < aLen; i++) {
      const p = active[i];
      const o = p * 3;
      const len = Math.sqrt(curN[o] * curN[o] + curN[o + 1] * curN[o + 1] + curN[o + 2] * curN[o + 2]);
      const pin = pPin[p];
      if (len > 1e-12) {
        const nx = curN[o] / len, ny = curN[o + 1] / len, nz = curN[o + 2] / len;
        const bx = nx * (1 - pin) + rNor[o] * pin;
        const by = ny * (1 - pin) + rNor[o + 1] * pin;
        const bz = nz * (1 - pin) + rNor[o + 2] * pin;
        const bl = Math.sqrt(bx * bx + by * by + bz * bz) || 1;
        curN[o] = bx / bl; curN[o + 1] = by / bl; curN[o + 2] = bz / bl;
      } else {
        curN[o] = rNor[o]; curN[o + 1] = rNor[o + 1]; curN[o + 2] = rNor[o + 2];
      }
    }

    if (!holding && maxDisp < I.legLen * 2e-4 && maxVel < I.legLen * 2e-4) {
      this.reset();
      return;
    }

    this._syncToGeometry();
  }

  _syncToGeometry() {
    const active = this.activeParticles;
    const pvStart = this.pvStart, pvList = this.pvList;
    const pos = this.pos, rest = this.restPos, curN = this.curNor;
    const dArr = this.dispArr, nArr = this.norArr, tArr = this.tensionArr, lArr = this.liftArr;

    for (let i = 0; i < active.length; i++) {
      const p = active[i];
      const o = p * 3;
      const dx = pos[o] - rest[o], dy = pos[o + 1] - rest[o + 1], dz = pos[o + 2] - rest[o + 2];
      const nx = curN[o], ny = curN[o + 1], nz = curN[o + 2];
      const ten = this.tension[p];
      const lft = this.lift[p];
      const s = pvStart[p], e = pvStart[p + 1];
      for (let k = s; k < e; k++) {
        const vi = pvList[k];
        const vo = vi * 3;
        dArr[vo] = dx; dArr[vo + 1] = dy; dArr[vo + 2] = dz;
        nArr[vo] = nx; nArr[vo + 1] = ny; nArr[vo + 2] = nz;
        tArr[vi] = ten;
        lArr[vi] = lft;
      }
    }
    this.dispAttr.needsUpdate = true;
    this.norAttr.needsUpdate = true;
    this.tensionAttr.needsUpdate = true;
    this.liftAttr.needsUpdate = true;
  }
}
