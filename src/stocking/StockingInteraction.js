import * as THREE from 'three';

/**
 * Interactive pointer controller for StockingSystem:
 *   pull  – grab and stretch the sheer elastic cloth smoothly off the leg using real-time
 *           XPBD cloth simulation (wraps around the leg curve, opens weave pores, recoils
 *           elastically on release, and rips open with a ladder if pulled past tearDistance).
 *   tear  – click to snag/rip, drag vertically to tear open holes and run ladders.
 *   liquid – click to seed a bead, hold to feed it or drag to scatter drops.
 *   press – push into the leg (synchronized flesh + fabric dent with radiating folds).
 */
export class StockingInteraction {
  constructor(system, { camera, domElement, controls = null }) {
    this.sys = system;
    this.camera = camera;
    this.dom = domElement;
    this.controls = controls;
    this.mode = 'pull';
    this.enabled = true;

    this._L = system.info.legLen;
    this.params = {
      autoTear: true,
      tearDistance: 0.245,    // fraction of legLen before pulling snaps into a tear
      pullRadius: 0.19,     // localized force radius (fraction of legLen)
      elasticity: 0.72,      // local XPBD edge relaxation stiffness
      skinCling: 0.22,       // concave cone sharpness (higher = tighter local cone)
      returnSpeed: 0.28,     // snappy recoil speed on release
      pressRadius: 0.052,
      pressDepth: 0.036,
      holeSize: 1.0,
      runLength: 1.0,
      runSpeed: 1.0,
    };

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.state = null;
    this.pressVel = 0;
    this.pressTarget = 0;
    this.onTear = null;

    this._onDown = this._onDown.bind(this);
    this._onMove = this._onMove.bind(this);
    this._onUp = this._onUp.bind(this);
    domElement.addEventListener('pointerdown', this._onDown, { capture: true });
    domElement.addEventListener('pointermove', this._onMove);
    window.addEventListener('pointerup', this._onUp);
    window.addEventListener('pointercancel', this._onUp);
    window.addEventListener('blur', this._onUp);
  }

  dispose() {
    this.dom.removeEventListener('pointerdown', this._onDown, { capture: true });
    this.dom.removeEventListener('pointermove', this._onMove);
    window.removeEventListener('pointerup', this._onUp);
    window.removeEventListener('pointercancel', this._onUp);
    window.removeEventListener('blur', this._onUp);
    this._onUp();
  }

  _ray(e) {
    const r = this.dom.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    return this.raycaster;
  }

  _pick(e) {
    const hits = this._ray(e).intersectObject(this.sys.proxy, false);
    if (!hits.length) return null;
    const h = hits[0];
    return { hit: h, ...this.sys.bindHit(h) };
  }

  _onDown(e) {
    if (!this.enabled || this.state || e.button !== 0) return;
    const pk = this._pick(e);
    if (!pk) return;
    const u = this.sys.deformUniforms;

    if (this.mode === 'liquid') {
      if (!pk.covered || !this.sys.liquid.add(pk.bind,pk.side)) return;
      if(this.sys.liquid.options.type==='jade') this.sys.liquid.aim(pk);
      this.state = { kind:'liquid', last:pk, timer:0.22 };
    } else if (this.mode === 'pull') {
      if (!pk.covered) return;
      const cloth = this.sys.cloth;
      if (!cloth) return;
      this._syncClothParams();
      if (!cloth.beginGrab(pk.bind, pk.normal, pk.side, this.sys.getCutY())) return;

      const camDir = this.camera.getWorldDirection(new THREE.Vector3());
      this.sys.uniforms.uPullCenter.value.copy(pk.bind);
      this.state = {
        kind: 'pull',
        bind: pk.bind,
        normal: pk.normal,
        side: pk.side,
        w2b: pk.worldToBind,
        origin: pk.hit.point.clone(),
        depthPull: e.shiftKey,
        towardCamera: camDir.clone().negate().applyMatrix3(pk.worldToBind).normalize(),
        plane: new THREE.Plane().setFromNormalAndCoplanarPoint(camDir.negate(), pk.hit.point),
        snag: null,
        torn: false,
      };
    } else if (this.mode === 'press') {
      this.state = { kind: 'press', startY: e.clientY, bind: pk.bind };
      u.uPressCenter.value.copy(pk.bind);
      u.uPressNormal.value.copy(pk.normal);
      u.uPressRadius.value = this._L * this.params.pressRadius;
      u.uPressDepth.value = 0;
      this.pressVel = 0;
      this.pressTarget = this._L * this.params.pressDepth;
    } else if (this.mode === 'tear') {
      if (!pk.covered && !this.sys.expandNearbyHole(pk.bind, pk.side, 1.0)) return;
      if (pk.covered) {
        // Click creates a full tear or escalates a nearby snag
        if (!this.sys.expandNearbyHole(pk.bind, pk.side, 1.0)) {
          this._tearAt(pk, 1.0);
        }
      }
      this.state = { kind: 'tear', last: pk.bind.clone(), steps: 0 };
    }

    if (this.state) {
      this.state.pointerId = e.pointerId;
      e.stopImmediatePropagation();
      if (this.controls) this.controls.enabled = false;
      try { this.dom.setPointerCapture?.(e.pointerId); } catch {}
      this.dom.style.cursor = (this.mode === 'tear' || this.mode === 'liquid') ? 'crosshair' : 'grabbing';
    }
  }

  /** Programmatically grab & pull a point on the stocking in bind space (useful for scripts/VR/tests). */
  startPull(bindPos, normal, side, deltaBind) {
    const cloth = this.sys.cloth;
    if (!cloth) return false;
    this._syncClothParams();
    if (!cloth.beginGrab(bindPos, normal, side, this.sys.getCutY())) return false;
    this.sys.uniforms.uPullCenter.value.copy(bindPos);
    cloth.setGrabTarget(deltaBind);
    this.state = {
      kind: 'pull', bind: bindPos.clone(), normal: normal.clone(), side,
      torn: false, programmatic: true,
    };
    return true;
  }

  /** Release a programmatic pull so the cloth snaps back elastically. */
  releasePull() {
    if (this.state?.kind === 'pull') {
      if (this.state.snag && !this.state.torn) this.sys.cancelSnag(this.state.snag);
      this.sys.cloth?.releaseGrab(0);
      this.state = null;
    }
  }

  _tearAt(pk, stage = 1.0) {
    const r = this._L * THREE.MathUtils.randFloat(0.017, 0.030) * this.params.holeSize;
    this.sys.addHole(pk.bind, pk.side, r, stage);
    this.onTear?.(pk);
  }

  _syncClothParams() {
    const cloth = this.sys.cloth;
    if (!cloth) return;
    cloth.params.activeRadius = this.params.pullRadius;
    cloth.params.elasticity = this.params.elasticity;
    cloth.params.skinCling = this.params.skinCling;
    cloth.params.returnSpeed = this.params.returnSpeed;
  }

  _onMove(e) {
    if (!this.enabled) return;
    const s = this.state;
    if (!s) {
      if (e.buttons) return;
      const pk = this._pick(e);
      this.dom.style.cursor = pk && (pk.covered || this.mode === 'press')
        ? ((this.mode === 'tear' || this.mode === 'liquid') ? 'crosshair' : 'grab')
        : '';
      return;
    }

    if (s.programmatic || e.pointerId !== s.pointerId) return;
    if (s.kind === 'pull' && !s.torn) {
      const p = this._ray(e).ray.intersectPlane(s.plane, new THREE.Vector3());
      if (!p) return;
      const dWorld = p.sub(s.origin);
      const d = dWorld.applyMatrix3(s.w2b);

      // Cap pull distance to realistic local nylon stretch
      const maxPull = this._L * Math.max(0.42, this.params.tearDistance * 1.08);
      if (d.length() > maxPull) d.setLength(maxPull);

      // Project grazing drags into an outward peel before the membrane can
      // invert across the skin. Retain the gesture length for tear thresholds.
      const distance = d.length();
      const outward = d.dot(s.normal);
      const lift = Math.max(0, distance * 0.53 - outward);
      d.addScaledVector(s.normal, lift).setLength(distance);
      // Shift at pickup maps planar travel to depth. The ladder stays in
      // view when inspecting the front of a leg, including after orbiting.
      if (s.depthPull) d.lerp(s.towardCamera.clone().multiplyScalar(distance), 0.84).setLength(distance);

      this.sys.cloth?.setGrabTarget(d);
    } else if (s.kind === 'liquid') {
      const pk = this._pick(e);
      if(this.sys.liquid.options.type==='jade') {
        s.last=pk?.covered ? pk : null;
        this.sys.liquid.aim(s.last);
        return;
      }
      if (!pk?.covered) { s.last=null; return; }
      if (!s.last || pk.bind.distanceTo(s.last.bind)>0.026*this._L) {
        this.sys.liquid.add(pk.bind,pk.side);
        s.last=pk;
        s.timer=0.22;
      }
    } else if (s.kind === 'press') {
      const extra = (e.clientY - s.startY) * this._L * 0.00045;
      this.pressTarget = THREE.MathUtils.clamp(
        this._L * this.params.pressDepth + extra,
        this._L * 0.005,
        this._L * 0.11
      );
    } else if (s.kind === 'tear') {
      const pk = this._pick(e);
      if (pk && pk.bind.distanceTo(s.last) > this._L * 0.036 * this.params.holeSize) {
        s.steps++;
        // Alternate full rips & snag ladders along a drag stroke for organic variety
        if (!this.sys.expandNearbyHole(pk.bind, pk.side, 0.7)) {
          if (pk.covered) this._tearAt(pk, s.steps % 3 === 1 ? 0.25 : 1.0);
        }
        s.last.copy(pk.bind);
      }
    }
  }

  _onUp(e) {
    if (e?.pointerId != null && e.pointerId !== this.state?.pointerId) return;
    if (!this.state || this.state.programmatic) return;
    if (this.state.kind === 'pull') {
      if (this.state.snag && !this.state.torn) {
        this.sys.cancelSnag(this.state.snag);
      }
      this.sys.cloth?.releaseGrab(0);
    }
    if (this.state.kind === 'liquid') this.sys.liquid.aim(null);
    if (this.state.kind === 'press') {
      this.pressTarget = 0;
    }
    this.state = null;
    if (this.controls) this.controls.enabled = true;
    this.dom.style.cursor = '';
  }

  update(dt) {
    dt = Math.min(dt, 1 / 30);
    const u = this.sys.deformUniforms;
    const P = this.params;
    this.sys.runSpeed = P.runSpeed;
    this.sys.runLengthScale = P.runLength;
    this._syncClothParams();

    const state = this.state;
    if (state?.kind === 'liquid' && this.sys.liquid.options.type!=='jade' && state.last && (state.timer-=dt)<=0) {
      this.sys.liquid.add(state.last.bind,state.last.side);
      state.timer=1/this.sys.liquid.options.rate;
    }

    // Progressive 3-stage pull physics:
    //   0..55%  -> pure elastic cloth pull (nearby holes stretch live!)
    //   55..99% -> live vertical snag ladder unravels under increasing strain
    //   >=100%  -> SNAP! Center breaks & elastically expands outward + cloth recoils
    if (this.state && this.state.kind === 'pull' && !this.state.torn && P.autoTear) {
      if (this.state.snag && !this.sys.holes.includes(this.state.snag)) this.state.snag = null;
      const stretch = this.sys.cloth?.getGrabStretch() || 0;
      const limit = Math.max(this._L * P.tearDistance, 1e-4);
      const ratio = stretch / limit;

      if (ratio >= 0.55 && ratio < 1.0) {
        if (!this.state.snag) {
          const r = this._L * THREE.MathUtils.randFloat(0.018, 0.026) * P.holeSize;
          this.state.snag = this.sys.beginSnag(this.state.bind, this.state.side, r);
        }
        this.sys.updateSnag(this.state.snag, (ratio - 0.55) / 0.45);
      } else if (ratio >= 1.0) {
        this.state.torn = true;
        // If pulling near existing torn hole(s), snap their fragile membranes and merge/enlarge into a big opening!
        let opening;
        if (this.state.snag) {
          opening = this.sys.ruptureSnag(this.state.snag);
        } else if (!this.sys.expandNearbyHole(this.state.bind, this.state.side, 1.25)) {
          const r = this._L * THREE.MathUtils.randFloat(0.018, 0.026) * P.holeSize;
          opening = this.sys.addHole(this.state.bind, this.state.side, r, 1.0);
        }
        if (opening) this.sys.splitRun(opening, this.sys.cloth.grab?.delta.y ?? 0);
        this.onTear?.(this.state);
        // Elastic recoil snap-back when the taut nylon ruptures!
        this.sys.cloth?.releaseGrab(0.48);
      }
    }

    // Press dent spring dynamics
    const k = 220, c = 16;
    const acc = (this.pressTarget - u.uPressDepth.value) * k - this.pressVel * c;
    this.pressVel += acc * dt;
    u.uPressDepth.value = Math.max(0, u.uPressDepth.value + this.pressVel * dt);
    if (!this.state && this.pressTarget === 0 && u.uPressDepth.value < this._L * 1e-4 && Math.abs(this.pressVel) < 1e-3) {
      u.uPressDepth.value = 0;
      this.pressVel = 0;
    }
  }
}
