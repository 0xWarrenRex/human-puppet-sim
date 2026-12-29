import {
  FramebufferTexture, LinearFilter, Matrix4, Mesh, NoBlending, OrthographicCamera,
  PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3,
} from 'three';

// A final screen-space pass. Only the visible region around the head is copied.
// The source is the already tone-mapped, premultiplied drawing buffer.
export class HeadMosaic {
  constructor(bone) {
    this.bone = bone;
    const { center, radius } = bone.userData.headMask;
    this.local = new Vector3().fromArray(center);
    this.radii = new Vector3().fromArray(radius);
    this.enabled = true;
    this.padding = 1.16;
    this.columns = 10;
    this.camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.scene = new Scene();
    this.modelView = new Matrix4();
    this.viewPoint = new Vector3();
    this.u = {
      frame: { value: null }, size: { value: new Vector2() },
      origin: { value: new Vector2() }, extent: { value: new Vector2() },
      center: { value: new Vector2() }, radius: { value: new Vector2() },
      block: { value: 0 },
    };
    this.quad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
      uniforms: this.u, depthTest: false, depthWrite: false, blending: NoBlending,
      toneMapped: false,
      vertexShader: `
        uniform vec2 center, size, radius;
        uniform float block;
        void main() {
          vec2 pixel = center + position.xy * (radius + block);
          gl_Position = vec4(2.0 * pixel / size - 1.0, 0.0, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D frame;
        uniform vec2 origin, extent, center, radius;
        uniform float block;
        void main() {
          // Anchor the grid to the projected head so cells follow a moving face.
          vec2 tile = (floor((gl_FragCoord.xy - center) / block) + 0.5) * block;
          if (length(tile / radius) > 1.0) discard;
          vec4 color = vec4(0.0);
          for (int j = 0; j < 4; j++) {
            for (int i = 0; i < 4; i++) {
              vec2 offset = ((vec2(float(i),float(j)) + 0.5) / 4.0 - 0.5) * block;
              color += texture2D(frame, (center + tile + offset - origin) / extent);
            }
          }
          gl_FragColor = color / 16.0;
        }`,
    }));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  render(renderer, camera) {
    if (!this.enabled) return;
    const u = this.u;
    const { x: w, y: h } = renderer.getDrawingBufferSize(u.size.value);
    const mv = this.modelView.multiplyMatrices(camera.matrixWorldInverse, this.bone.matrixWorld);
    const p = this.viewPoint.copy(this.local).applyMatrix4(mv);
    if (p.z >= -camera.near) return;
    const focal = h * camera.projectionMatrix.elements[5] * 0.5 / -p.z;
    const center = u.center.value.set(w/2 + p.x*focal, h/2 + p.y*focal);
    // Project the rig's head ellipsoid, including rotation and model scale.
    const e = mv.elements, r = this.radii;
    const axis = (i, offset) => focal * Math.hypot(
      (e[i] - offset * e[2]) * r.x, (e[i+4] - offset * e[6]) * r.y,
      (e[i+8] - offset * e[10]) * r.z);
    const radius = u.radius.value.set(axis(0, p.x/p.z), axis(1, p.y/p.z));
    const block = u.block.value = Math.max(2, radius.x * 2 / this.columns);
    radius.multiplyScalar(this.padding).addScalar(block * 0.5);
    if (center.x + radius.x < 0 || center.y + radius.y < 0 ||
        center.x - radius.x > w || center.y - radius.y > h) return;

    // Grow in powers of two to avoid reallocating every time the camera moves.
    const side = 2 ** Math.ceil(Math.log2(2 * (Math.max(radius.x, radius.y) + block)));
    const extent = u.extent.value;
    if (extent.x < Math.min(w,side) || extent.y < Math.min(h,side) || extent.x > w || extent.y > h) {
      u.frame.value?.dispose();
      extent.set(Math.min(w,side), Math.min(h,side));
      const texture = new FramebufferTexture(extent.x, extent.y);
      texture.magFilter = texture.minFilter = LinearFilter;
      u.frame.value = texture;
    }
    const origin = u.origin.value.set(
      Math.min(w - extent.x, Math.max(0, Math.floor(center.x - extent.x/2))),
      Math.min(h - extent.y, Math.max(0, Math.floor(center.y - extent.y/2))));
    renderer.copyFramebufferToTexture(u.frame.value, origin);
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    try { renderer.render(this.scene, this.camera); }
    finally { renderer.autoClear = clear; }
  }

  dispose() {
    this.u.frame.value?.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}
