import { followShot } from './followShot.js';
import { HeadMosaic } from './headMosaic.js';
import { MotionPlayer } from './motion.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import GUI from 'lil-gui';
import { StockingSystem, StockingInteraction, STOCKING_PRESETS, STOCKING_TYPES, getStyleById } from './stocking/index.js';
import { stockingVertex, cutPars } from './stocking/shaders.js';
import { createStyleBrowser } from './styleBrowser.js';

import { LIQUID_TYPES } from './stocking/StockingLiquid.js';
import { version } from '../package.json';

const appTitle = `${document.title} · v${version}`;
document.title = appTitle;
const qs = new URLSearchParams(location.search || document.body.dataset.demo || '');
const DEFAULT_MODEL_URL = qs.get('model') || './models/character.glb';
const TARGET_HEIGHT = 1.65;

// ------------------------------------------------------------------ loaders (offline Draco + Meshopt + FBX + OBJ)
// The portable build embeds these four assets. The normal Vite build still
// streams them from public/ and keeps the initial JavaScript bundle small.
const manager = new THREE.LoadingManager();
const embedded = document.getElementById('portable-assets');
if (embedded) {
  const files = JSON.parse(embedded.textContent);
  const urls = new Map();
  manager.setURLModifier(url => {
    if (!Object.hasOwn(files, url)) return url;
    if (!urls.has(url)) {
      const { base64, type } = files[url];
      // Portable files use the URL-safe alphabet. Also accept older bundles.
      const encoded = base64.replace(/-/g, '+').replace(/_/g, '/');
      const bytes = Uint8Array.from(atob(encoded), ch => ch.charCodeAt(0));
      urls.set(url, URL.createObjectURL(new Blob([bytes], { type })));
      files[url] = null;
    }
    return urls.get(url);
  });
  embedded.remove();
}
const dracoLoader = new DRACOLoader(manager);
dracoLoader.setDecoderPath('./draco/');

const gltfLoader = new GLTFLoader(manager);
gltfLoader.setDRACOLoader(dracoLoader);
gltfLoader.setMeshoptDecoder(MeshoptDecoder);

const fbxLoader = new FBXLoader();
const objLoader = new OBJLoader();

// ------------------------------------------------------------------ renderer / scene
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: qs.has('test'),
});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.42;

const camera = new THREE.PerspectiveCamera(28, innerWidth / innerHeight, 0.02, 50);
camera.position.set(0.06, 0.64, 1.55);

// Studio 3-point + hemisphere rig
const hemi = new THREE.HemisphereLight(0xa8becf, 0x302925, 0.72);
scene.add(hemi);

const key = new THREE.DirectionalLight(0xfff4ea, 2.35);
key.position.set(1.15, 2.3, 2.1);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = key.shadow.camera.bottom = -1.2;
key.shadow.camera.right = key.shadow.camera.top = 1.2;
key.shadow.camera.far = 6;
key.shadow.bias = -0.00016;
key.shadow.normalBias = 0.002;
scene.add(key, key.target);

const fill = new THREE.DirectionalLight(0xc2d5e8, 0.72);
fill.position.set(-1.3, 1.1, 1.4);
scene.add(fill, fill.target);

const rim = new THREE.DirectionalLight(0x4be0ff, 2.1);
rim.position.set(-1.35, 1.15, -1.65);
scene.add(rim, rim.target);

const groundMat = new THREE.MeshStandardMaterial({ color: 0x3b4852, roughness: 0.85, metalness: 0.04 });
const ground = new THREE.Mesh(new THREE.CircleGeometry(3.2, 64), groundMat);
// Fade the distant floor into the studio so there is no horizon through the shins.
groundMat.transparent = true;
groundMat.depthWrite = false;
groundMat.onBeforeCompile = shader => {
  shader.vertexShader = 'varying vec2 floorPos;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>', '#include <begin_vertex>\n floorPos = position.xy;');
  shader.fragmentShader = 'varying vec2 floorPos;\n' + shader.fragmentShader.replace(
    '#include <opaque_fragment>',
    'diffuseColor.a *= 1.0 - smoothstep(0.38, 1.50, length(floorPos));\n#include <opaque_fragment>');
};
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const STUDIOS = {
  slate: {
    bodyClass: 'studio-slate',
    keyColor: 0xfff4ea, keyInt: 2.35,
    fillColor: 0xc2d5e8, fillInt: 0.75,
    rimColor: 0x62c9de, rimInt: 1.35,
    hemiSky: 0xa8becf, hemiGround: 0x302925, hemiInt: 0.72,
    envInt: 0.42, exposure: 1.08, ground: 0x344150,
  },
  pearl: {
    bodyClass: 'studio-dark',
    keyColor: 0xfff4ed, keyInt: 1.47,
    fillColor: 0xd1d9f5, fillInt: 0.27,
    rimColor: 0xd1deff, rimInt: 1.16,
    hemiSky: 0x8a90ab, hemiGround: 0x392730, hemiInt: 0.34,
    envInt: 0.18, exposure: 0.71, ground: 0x292835,
  },
  dark: {
    bodyClass: 'studio-dark',
    keyColor: 0xfff7f0, keyInt: 2.55,
    fillColor: 0xd8dce4, fillInt: 0.55,
    rimColor: 0xdceeff, rimInt: 1.75,
    hemiSky: 0x6c727a, hemiGround: 0x161414, hemiInt: 0.48,
    envInt: 0.30, exposure: 1.04, ground: 0x262224,
  },
};
let currentStudio = 'slate';

function applyStudio(name) {
  const s = STUDIOS[name];
  if (!s) return;
  currentStudio = name;
  document.body.classList.remove('studio-slate', 'studio-dark');
  document.body.classList.add(s.bodyClass);
  key.color.setHex(s.keyColor); key.intensity = s.keyInt;
  fill.color.setHex(s.fillColor); fill.intensity = s.fillInt;
  rim.color.setHex(s.rimColor); rim.intensity = s.rimInt;
  hemi.color.setHex(s.hemiSky); hemi.groundColor.setHex(s.hemiGround); hemi.intensity = s.hemiInt;
  scene.environmentIntensity = s.envInt;
  renderer.toneMappingExposure = s.exposure;
  groundMat.color.setHex(s.ground);
}

let waistWorldY = 1.02;

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0.0, 0.56, 0);
controls.enableDamping = true;
controls.minDistance = 0.24;
controls.maxDistance = 1.92;
controls.minPolarAngle = Math.PI * 0.36; // keep camera below waist height
controls.maxPolarAngle = Math.PI * 0.56; // prevent tilting up to look above the waist
controls.update();

let fullBody = false;
function clampCameraBelowWaist() {
  if (fullBody || viewAnim) return;
  controls.maxDistance = 1.92;
  const dist = camera.position.distanceTo(controls.target);
  const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
  const maxTargetY = Math.max(0.14, waistWorldY - dist * tanHalfFov * 0.92);

  const prevX = controls.target.x;
  const prevY = controls.target.y;
  const prevZ = controls.target.z;
  controls.target.x = THREE.MathUtils.clamp(prevX, -0.32, 0.32);
  controls.target.y = THREE.MathUtils.clamp(prevY, 0.06, maxTargetY);
  controls.target.z = THREE.MathUtils.clamp(prevZ, -0.32, 0.32);

  camera.position.x += controls.target.x - prevX;
  camera.position.y += controls.target.y - prevY;
  camera.position.z += controls.target.z - prevZ;
  camera.position.y = THREE.MathUtils.clamp(camera.position.y, 0.06, waistWorldY);
}

const VIEWS = [
  { pos: [0.06, 0.60, 1.48], target: [0.0, 0.55, 0.0] },
  { pos: [0.22, 0.65, 0.78], target: [0.04, 0.62, 0.0] },
  { pos: [0.16, 0.24, 0.78], target: [0.02, 0.16, 0.0] },
  { pos: [0.0, 0.52, 1.88], target: [0.0, 0.49, 0.0] },
  { pos: [0.10, 0.60, 0.50], target: [0.084, 0.594, 0.0] },
  { pos: [0.24, 0.94, 4.50], target: [0, 0.94, 0] },
  { pos: [0.48, 1.37, 2.36], target: [0, 1.34, 0] },
];
let viewAnim = null;
let following = false;
let swayIndex = -1;
function setView(i, instant = false) {
  const v = VIEWS[i] || VIEWS[0];
  following = i === 7 && swayIndex >= 0 && !!mosaic;
  if (following) {
    motion.select(swayIndex);
    clipSelect.selectedIndex = swayIndex;
    syncPlayback();
    viewAnim = null;
  }
  fullBody = i === 5 || i === 6 || following;
  if (fullBody) {
    document.getElementById('help').style.display = 'none';
    gui?.close();
  }
  document.body.classList.toggle('full-body', fullBody);
  if (fullBody) controls.maxDistance = 5.5;
  document.querySelectorAll('#views button').forEach((b) => b.classList.toggle('active', +b.dataset.view === i));
  if (following) return;
  const to = { pos: new THREE.Vector3(...v.pos), target: new THREE.Vector3(...v.target) };
  if (instant) {
    viewAnim = null;
    camera.position.copy(to.pos);
    controls.target.copy(to.target);
    clampCameraBelowWaist();
    controls.update();
    return;
  }
  viewAnim = { from: { pos: camera.position.clone(), target: controls.target.clone() }, to, t: 0 };
}

// ------------------------------------------------------------------ UI feedback helpers
const loadingEl = document.getElementById('loading');
const toastEl = document.getElementById('toast');
let toastTimer = null;

function setLoading(msg) {
  if (msg) {
    loadingEl.textContent = msg;
    loadingEl.classList.remove('hidden');
  } else {
    loadingEl.classList.add('hidden');
  }
}

function showToast(msg, ms = 3600) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

// ------------------------------------------------------------------ model & stocking lifecycle
let currentRoot = null;
let currentModelName = '默认模型';
let currentBlobUrl = null;
let allMeshes = [];
let selectedMeshIdx = 0;
let stockings = null;
let interaction = null;
let wireMesh = null;
let gui = null;
let guiState = null;
let guiLenCtrl = null;
let styleBrowser = null;

// Persisted user preferences carried across newly uploaded models
const initPreset = STOCKING_PRESETS[qs.get('preset')] ? qs.get('preset') : 'black';
const initStyleObj = getStyleById(initPreset);
const appState = {
  preset: initPreset,
  type: qs.get('type') || initStyleObj.type || 'thighHigh',
  length: qs.has('length') ? +qs.get('length') : (initStyleObj.length ?? 0.85),
  subdivision: qs.has('sub') ? +qs.get('sub') : 'auto',
  mode: 'pull',
  studio: qs.get('studio') || initStyleObj.studio || 'slate',
  showStocking: true,
  showOthers: true,
  showWire: qs.has('wire'),
  bandWidth: initStyleObj.bandWidth ?? 0.068,
  bandOpacity: initStyleObj.bandOpacity ?? 0.92,
  weltIndent: 0.0014,
  offset: 0.0008,
  customParams: {},
  interactionParams: {},
};

function isLengthAdjustable(type, cuffType) {
  return STOCKING_TYPES[type]?.adjustable !== false || cuffType === 4 || cuffType === 5;
}

function selectStyle(id, { announce = true } = {}) {
  const s = getStyleById(id);
  if (!s) return;
  appState.preset = s.id;
  appState.customParams = {};
  if (stockings) {
    stockings.applyPreset(s.id, { applyCut: true });
    appState.type = stockings.type;
    appState.length = stockings.length;
    appState.bandWidth = stockings.params.bandWidth ?? 0.068;
    appState.bandOpacity = stockings.params.bandOpacity ?? 0.92;
  }
  if (s.studio) {
    appState.studio = s.studio;
    applyStudio(s.studio);
  }
  if (gui && guiState && stockings) {
    Object.assign(guiState, stockings.params, {
      preset: stockings.presetName,
      type: stockings.type,
      length: stockings.length,
      studio: currentStudio,
      bandWidth: appState.bandWidth,
      bandOpacity: appState.bandOpacity,
    });
    if (guiLenCtrl) {
      guiLenCtrl.enable(isLengthAdjustable(stockings.type, stockings.params.cuffType || 0));
    }
    gui.controllersRecursive().forEach((c) => c.updateDisplay());
  }
  styleBrowser?.setActive(s.id, { scroll: true });
  if (announce) {
    showToast(`#${String(s.num).padStart(2, '0')} ${s.name} · ${s.en}`, 2200);
  }
}

/** Score candidate meshes in any uploaded character to automatically pick the body/legs mesh. */
function pickBestBodyMesh(meshes, rootBox) {
  const rootH = Math.max(rootBox.max.y - rootBox.min.y, 1e-4);
  const NEG_RE = /(hair|头发|eye|眼|lash|brow|眉|睫|teeth|牙|tongue|舌|mouth|lip|skirt|裙|dress|shirt|top|coat|jacket|bikini|bra|panty|underwear|shoe|boot|heel|sandal|hat|cap|glass|acc|weapon|tripo_node)/i;
  const POS_RE = /(body|人体|素体|skin|皮肤|leg|腿|thigh|base|avatar|nude|girl|woman|female|char)/i;

  let bestIdx = 0, bestScore = -1e9;
  const box = new THREE.Box3();
  meshes.forEach((m, i) => {
    const pos = m.geometry?.attributes?.position;
    if (!pos || pos.count < 30) return;
    box.setFromObject(m);
    const minFrac = (box.min.y - rootBox.min.y) / rootH;
    const maxFrac = (box.max.y - rootBox.min.y) / rootH;
    const span = maxFrac - minFrac;
    let score = 0;

    // Must cover lower-body leg region
    if (minFrac < 0.25 && maxFrac > 0.42) score += 50;
    else if (minFrac < 0.35 && maxFrac > 0.35) score += 20;
    else score -= 45;

    score += span * 30;
    if (m.isSkinnedMesh) score += 18;
    if (POS_RE.test(m.name)) score += 35;
    if (NEG_RE.test(m.name)) score -= 55;
    // Slight preference for substantial vertex count (body > small accessory)
    score += Math.min(20, Math.log10(Math.max(10, pos.count)) * 5);

    if (score > bestScore) { bestScore = score; bestIdx = i; }
  });
  return bestIdx;
}

function disposeStockingsOnly() {
  if (wireMesh) {
    wireMesh.parent?.remove(wireMesh);
    wireMesh.material?.dispose?.();
    wireMesh = null;
  }
  if (interaction) {
    Object.assign(appState.interactionParams, interaction.params);
    appState.mode = interaction.mode;
    interaction.dispose();
    interaction = null;
  }
  if (stockings) {
    stockings.dispose();
    stockings = null;
  }
}

let motion = null;
let mosaic = null;
const motionControls = document.getElementById('motionControls');
const clipSelect = document.getElementById('clipSelect');
const playback = document.getElementById('playback');

const contactTime = document.getElementById('contactTime');
const contactSeek = document.getElementById('contactSeek');
const seekLabel = document.getElementById('seekLabel');
function updateTimeline() {
  if (contactTime.hidden) return;
  const clip = motion.clips[motion.index];
  const t = motion.active.get(motion.index).action.time;
  const sway = motion.index === motion.swayIndex;
  const frame = Math.min(Math.round(t * 60), Math.round(clip.duration * 60) - 1);
  contactSeek.value = sway ? frame : Math.round(1000 * t / clip.duration);
  seekLabel.textContent = sway ? (frame / 60).toFixed(2) + ' 秒' : '接触进度';
}
contactSeek.oninput = () => {
  const value = contactSeek.valueAsNumber;
  if (motion.index === motion.swayIndex) motion.seekSwayFrame(value);
  else motion.seekContact(value / 1000);
  syncPlayback();
};

function syncPlayback() {
  const sway = motion.index >= 0 && motion.index === motion.swayIndex;
  contactTime.hidden = !sway && (motion.contactIndex < 0 || motion.index !== motion.contactIndex);
  contactSeek.max = sway ? Math.max(0, Math.round(motion.clips[motion.index].duration * 60) - 1) : 1000;
  contactSeek.setAttribute('aria-label', sway ? '前倾摆动帧序号' : '接触进度');
  updateTimeline();
  playback.textContent = motion.paused ? '▶ 继续' : 'Ⅱ 暂停';
}
clipSelect.addEventListener('change', () => {
  motion.select(clipSelect.selectedIndex);
  if (motion.index === swayIndex) setView(7);
  else if (motion.clips[motion.index].name === 'Catwalk') {
    // Preserve a manually chosen full-body angle for gait comparisons.
    if (!document.querySelector('#views [data-view="5"].active')) setView(5);
  } else if (following || motion.clips[motion.index].name === 'Contact') setView(6);
  syncPlayback();
  clipSelect.blur();
});
playback.addEventListener('click', () => {
  motion.paused = !motion.paused;
  syncPlayback();
});

const speedSelect = document.getElementById('motionSpeed');
const springPanel = document.getElementById('springPanel');
speedSelect.onchange = () => {
  motion.rate = Number(speedSelect.value);
  speedSelect.blur();
};
function mountMotion(root) {
  motion = new MotionPlayer(root, qs.get('motion') || 'Idle');
  swayIndex = mosaic ? motion.clips.findIndex(c => c.name === 'Sway') : -1;
  document.querySelector('[data-view="7"]').hidden = swayIndex < 0;
  if (following && swayIndex < 0) setView(0, true);
  else if (following) motion.select(swayIndex);
  motionControls.hidden = !motion.clips.length;
  speedSelect.value = '1';
  springPanel.hidden = !motion.springs.length;
  springPanel.open = false;
  const defaults = [];
  for (const input of springPanel.querySelectorAll('input')) {
    const settings = motion.settings[input.closest('[data-region]').dataset.region];
    const key = input.dataset.param;
    input.value = Math.round(settings[key] * 100);
    defaults.push([input, input.value]);
    input.oninput = () => {
      settings[key] = Number(input.value) / 100;
      // Live playback applies settings on the next simulation step. Avoid
      // resetting pressure velocity on every pointer event during a drag.
      if (motion.paused || motion.index < 0) motion.refreshShape();
      input.nextElementSibling.textContent = input.value + '%';
    };
    input.oninput();
  }
  document.getElementById('resetShape').onclick = () => {
    for (const [input, value] of defaults) {
      input.value = value;
      input.oninput();
    }
  };
  const labels = new Map([['Idle', '站立待机 · Idle'], ['Walk', '原地行走 · Walk'], ['Catwalk', '力量猫步 · Catwalk'], ['Jump', '原地小跳 · Jump'], ['Sway', '前倾摆动 · Sway'], ['Contact', '手部接触 · Contact']]);
  clipSelect.replaceChildren(...motion.clips.map((c, i) =>
    new Option(labels.get(c.name) || c.name || '动画 ' + (i + 1), String(i))));
  clipSelect.selectedIndex = motion.index;
  syncPlayback();
}

function disposeCurrentModel() {
  mosaic?.dispose();
  mosaic = null;
  motion?.dispose();
  motion = null;
  motionControls.hidden = true;
  disposeStockingsOnly();
  if (currentRoot) {
    scene.remove(currentRoot);
    currentRoot.traverse((o) => {
      if (o.isMesh) {
        o.geometry?.dispose?.();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => m?.dispose?.());
      }
    });
    currentRoot = null;
  }
  allMeshes = [];
  if (currentBlobUrl) {
    URL.revokeObjectURL(currentBlobUrl);
    currentBlobUrl = null;
  }
}

function attachStockingToMesh(meshIdx, preserveCustom = true) {
  disposeStockingsOnly();
  selectedMeshIdx = Math.max(0, Math.min(allMeshes.length - 1, meshIdx));
  const body = allMeshes[selectedMeshIdx];
  if (!body) return;

  // Toggle visibility of non-target meshes (clothes/shoes/accessories)
  allMeshes.forEach((m, i) => {
    if (i === selectedMeshIdx) {
      m.visible = true;
    } else if (!appState.showOthers && !/(hair|头发|eye|眼|brow|眉|lash|睫|head|头|face|脸)/i.test(m.name)) {
      m.visible = false;
    } else {
      m.visible = true;
    }
  });

  stockings = new StockingSystem(body, {
    preset: appState.preset,
    type: appState.type,
    length: appState.length,
    keepCut: true,
    subdivision: appState.subdivision,
    renderer,
  });

  // Restore any user-tweaked material sliders
  stockings.setParams({
    bandWidth: appState.bandWidth,
    bandOpacity: appState.bandOpacity,
    weltIndent: appState.weltIndent,
    offset: appState.offset,
    ...(preserveCustom ? appState.customParams : {}),
  });
  stockings.setVisible(appState.showStocking);

  interaction = new StockingInteraction(stockings, { camera, domElement: renderer.domElement, controls });
  interaction.mode = appState.mode;
  Object.assign(interaction.params, appState.interactionParams);

  // Live-deforming wireframe overlay
  const wireMat = new THREE.ShaderMaterial({
    uniforms: stockings.uniforms,
    vertexShader: stockingVertex,
    fragmentShader: `
      ${cutPars}
      uniform float uCutY, uLegLen;
      uniform vec4 uAxisL, uAxisR;
      varying float vSide;
      varying vec3 vBind;
      void main() {
        if (vBind.y > uCutY) discard;
        vec4 axis = vSide >= 0.0 ? uAxisL : uAxisR;
        vec2 radial = vBind.xz - axis.xz - axis.yw * vBind.y;
        float direction;
        if (cutDistance(vBind.y, vSide, atan(radial.y, radial.x), uLegLen, direction) < 0.0) discard;
        gl_FragColor = vec4(0.05, 0.06, 0.08, 0.28);
      }
    `,
    wireframe: true,
    transparent: true,
    depthWrite: false,
  });
  wireMesh = stockings._makeSiblingMesh(stockings.mesh.geometry, wireMat, 'StockingWire', 4);
  wireMesh.visible = appState.showWire;

  // Dynamically calibrate camera waist ceiling to the loaded model's true waist height
  const I = stockings.info;
  const waistPt = new THREE.Vector3(I.centerX, I.waistY, 0).applyMatrix4(body.matrixWorld);
  waistWorldY = THREE.MathUtils.clamp(waistPt.y, 0.80, 1.08);
  clampCameraBelowWaist();

  updateStats();
  buildGUI();
  syncModeButtons();
  styleBrowser?.setActive(stockings.presetName, { scroll: false });
  window.__demo = {
    stockings, interaction, motion, mosaic, camera, controls, setView, applyStudio, scene, THREE,
    loadModelFile, attachStockingToMesh, selectStyle, styleBrowser,
  };
}

function mountSceneRoot(root, displayName, isCustom) {
  // Normalize scale to TARGET_HEIGHT (1.65m), centered horizontally on X/Z, standing on y=0
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const height = Math.max(size.y, 1e-4);
  const scale = TARGET_HEIGHT / height;
  root.scale.multiplyScalar(scale);
  root.updateMatrixWorld(true);

  const box2 = new THREE.Box3().setFromObject(root);
  const center = box2.getCenter(new THREE.Vector3());
  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= box2.min.y;
  scene.add(root);
  root.updateMatrixWorld(true);

  const meshes = [];
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
      // Ensure static OBJ/FBX meshes without materials still get warm readable skin-neutral PBR material
      if (!o.material) {
        o.material = new THREE.MeshStandardMaterial({ color: 0xe6c2b0, roughness: 0.55, metalness: 0.0 });
      }
      // The garment replaces body faces. It must stay visible and keep its own PBR maps.
      if (o.userData.integratedGarment === true || o.userData.integratedHead === true) return;
      if (!o.name) o.name = `Mesh_${meshes.length}`;
      meshes.push(o);
    }
  });

  if (!meshes.length) {
    scene.remove(root);
    throw new Error('模型中未找到任何网格 (Mesh)');
  }

  // Bake non-identity local rotation into static meshes whose local Y is not vertical UP (e.g. Z-up OBJ/GLB)
  for (const m of meshes) {
    if (!m.isSkinnedMesh && !m.geometry.attributes.skinIndex) {
      m.geometry.computeBoundingBox();
      const lb = m.geometry.boundingBox;
      const ls = lb.getSize(new THREE.Vector3());
      const wb = new THREE.Box3().setFromObject(m);
      const ws = wb.getSize(new THREE.Vector3());
      if (ws.y > ws.z * 1.25 && ls.z > ls.y * 1.25) {
        // Local Z was UP; bake rotation so local Y becomes UP cleanly
        const q = new THREE.Quaternion();
        m.getWorldQuaternion(q);
        const rotMat = new THREE.Matrix4().makeRotationFromQuaternion(q);
        m.geometry = m.geometry.clone();
        m.geometry.applyMatrix4(rotMat);
        m.quaternion.identity();
        m.updateMatrixWorld(true);
      }
    }
  }

  currentRoot = root;
  currentModelName = displayName;
  allMeshes = meshes;

  const finalBox = new THREE.Box3().setFromObject(root);
  const bestIdx = pickBestBodyMesh(meshes, finalBox);
  document.getElementById('btnResetModel').style.display = isCustom ? '' : 'none';

  // Auto-select safe subdivision on custom uploads unless explicitly overridden via query string
  if (isCustom) appState.subdivision = 'auto';
  const head = root.getObjectByName('Head');
  if (head?.isBone && head.userData.headMask) mosaic = new HeadMosaic(head);
  mountMotion(root);
  attachStockingToMesh(bestIdx, true);

  applyStudio(appState.studio);
  setLoading(null);

  const s = stockings.getStats();
  if (isCustom) {
    const modeLabel = s.detectionMode === 'skeleton' ? '骨骼自动识别' : '几何腿型自动识别';
    showToast(`已载入「${displayName}」→ 目标网格：${allMeshes[bestIdx].name}（${modeLabel}，${s.stockingTris.toLocaleString()} 面）`, 4500);
  }
}

async function loadModelFromUrl(url, displayName = '默认模型', isCustom = false, extHint = 'glb') {
  setLoading(`正在加载「${displayName}」并计算高面数细分…`);
  try {
    const ext = extHint.toLowerCase();
    let root = null;
    if (ext === 'fbx') {
      root = await fbxLoader.loadAsync(url);
    } else if (ext === 'obj') {
      root = await objLoader.loadAsync(url);
    } else {
      const gltf = await gltfLoader.loadAsync(url);
      root = gltf.scene || gltf.scenes?.[0];
      if (root) root.animations = gltf.animations;
    }
    if (!root) throw new Error('未能解析出有效的 3D 场景');

    disposeCurrentModel();
    mountSceneRoot(root, displayName, isCustom);
    return true;
  } catch (err) {
    console.error('Model load failed:', err);
    setLoading(null);
    showToast(`模型加载失败：${err.message || err}`, 5000);
    return false;
  }
}

async function loadModelFile(file) {
  if (!file) return;
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!['glb', 'gltf', 'vrm', 'fbx', 'obj'].includes(ext)) {
    showToast('暂不支持该格式，请上传 .glb / .gltf / .vrm / .fbx / .obj 文件', 4000);
    return;
  }
  const url = URL.createObjectURL(file);
  const ok = await loadModelFromUrl(url, file.name, true, ext);
  if (ok) {
    currentBlobUrl = url;
    setView(0, false);
  } else {
    URL.revokeObjectURL(url);
  }
}

function flipModel180() {
  if (!currentRoot) return;
  currentRoot.rotation.y += Math.PI;
  currentRoot.updateMatrixWorld(true);
  showToast('已将人物模型旋转 180°', 1800);
}

function updateStats() {
  if (!stockings) return;
  const s = stockings.getStats();
  const el = document.getElementById('stats');
  const tag = s.detectionMode === 'skeleton' ? '骨骼匹配' : '几何识别';
  if (el) {
    el.textContent = `丝袜面数: ${s.stockingTris.toLocaleString()} tris (${s.subdivision}× 细分 · ${tag}) · 布料质点: ${s.clothParticles.toLocaleString()}`;
  }
}

// ------------------------------------------------------------------ GUI
const liquidBar = document.getElementById('liquidBar');
const sliders = {};
function syncSliders() {
  for(const [key,{input,output}] of Object.entries(sliders)) {
    input.value=stockings.liquid.options[key];
    output.value=input.value+'%';
  }
}
for(const key of ['viscosity','absorption']) {
  const input=document.getElementById(key);
  sliders[key]={input,output:document.getElementById(key+'Value')};
  input.addEventListener('input',()=>{
    stockings.liquid.options[key]=input.valueAsNumber;
    sliders[key].control.updateDisplay();
    syncSliders();
  });
}

const topbar = document.getElementById('topbar');
new ResizeObserver(() => {
  document.getElementById('help').style.top = (topbar.getBoundingClientRect().bottom+10)+'px';
}).observe(topbar);

function syncLiquidBar() {
  const o = stockings.liquid.options;
  const show = interaction.mode === 'liquid' || o.auto;
  document.body.classList.toggle('liquid-tools',show);
  liquidBar.hidden = !show;
  syncSliders();
  for (const b of liquidBar.querySelectorAll('[data-fluid]')) {
    b.setAttribute('aria-pressed',String(o.type===b.dataset.fluid));
  }
  const rain=document.getElementById('rain');
  rain.textContent=o.type==='jade' ? '持续浇注' : '上方滴落';
  rain.title=rain.textContent+' (L)';
  rain.setAttribute('aria-pressed',String(o.auto));
}

function toggleRain() {
  if (!stockings) return;
  const o=stockings.liquid.options;
  o.auto=!o.auto;
  syncLiquidBar();
}

function dry() {
  if (!stockings) return;
  if (interaction.state?.kind==='liquid') interaction._onUp();
  stockings.liquid.clear();
  syncLiquidBar();
}

liquidBar.querySelectorAll('[data-fluid]').forEach(b=>b.addEventListener('click',()=>{
  if (interaction.state?.kind==='liquid') interaction._onUp();
  stockings.liquid.options.type=b.dataset.fluid;
  syncLiquidBar();
}));
document.getElementById('rain').addEventListener('click',toggleRain);
document.getElementById('dry').addEventListener('click',dry);

function syncModeButtons() {
  if (!interaction) return;
  syncLiquidBar();
  document.querySelectorAll('#modes button').forEach((b) => b.classList.toggle('active', b.dataset.mode === interaction.mode));
}

function buildGUI() {
  if (gui) gui.destroy();
  gui = new GUI({ title: appTitle, width: 288 });

  const st = {
    targetMesh: selectedMeshIdx,
    preset: stockings.presetName,
    type: stockings.type,
    length: stockings.length,
    subdivision: stockings.subdivision,
    studio: currentStudio,
    bandWidth: appState.bandWidth,
    bandOpacity: appState.bandOpacity,
    weltIndent: appState.weltIndent,
    offset: appState.offset,
    showStocking: appState.showStocking,
    showOthers: appState.showOthers,
    showWire: appState.showWire,
    patternType: 0,
    patternScale: 18,
    patternStrength: 0.6,
    patternColor: '#090708',
    cuffType: 0,
    bandColor: '#090708',
    seamType: 0,
    seamColor: '#050405',
    gradient: 0,
    colorTop: '#090708',
    iridescent: 0,
    cutStyle: 0,
    ...stockings.params,
  };
  guiState = st;
  const set = (k) => (v) => {
    appState.customParams[k] = v;
    if (k in appState) appState[k] = v;
    stockings.setParams({ [k]: v });
    if (k === 'cuffType' && guiLenCtrl) {
      guiLenCtrl.enable(isLengthAdjustable(stockings.type, v));
    }
  };

  // 0. Model & Target Mesh
  const gm = gui.addFolder('模型与穿袜目标');
  gm.add({ upload: () => document.getElementById('fileInput').click() }, 'upload').name('⬆ 上传人物模型 (GLB/VRM/FBX/OBJ)');
  gm.add({ flip: flipModel180 }, 'flip').name('↻ 人物转身 180°');
  if (allMeshes.length > 1) {
    const meshOpts = {};
    allMeshes.forEach((m, i) => {
      const tris = Math.round((m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3);
      meshOpts[`${m.name} (${tris.toLocaleString()}面)`] = i;
    });
    gm.add(st, 'targetMesh', meshOpts).name('穿袜目标网格').onChange((idx) => attachStockingToMesh(idx, true));
  }
  gm.add(st, 'showOthers').name('显示衣物/鞋等其他部件').onChange((v) => {
    appState.showOthers = v;
    allMeshes.forEach((m, i) => {
      if (i !== selectedMeshIdx && !/(hair|头发|eye|眼|brow|眉|lash|睫|head|头|face|脸)/i.test(m.name)) {
        m.visible = v;
      }
    });
  });
  gm.add({ reset: () => loadModelFromUrl(DEFAULT_MODEL_URL, '默认模型', false, 'glb') }, 'reset').name('恢复内置默认模型');

  if (mosaic) {
    const mask = gui.addFolder('头部动态马赛克');
    mask.add(mosaic, 'enabled').name('启用遮挡');
    mask.add(mosaic, 'padding', 1, 1.6, 0.01).name('轮廓外扩');
    mask.add(mosaic, 'columns', 5, 18, 1).name('横向格数');
  }

  // 1. Type, Preset & Adjustable Length
  const g0 = gui.addFolder('款式 / 长度 / 细分');
  g0.add({ openGallery: () => styleBrowser?.setOpen(true) }, 'openGallery').name('✦ 打开 100 款丝袜样式库 (G)');
  g0.add(st, 'preset', Object.fromEntries(Object.entries(STOCKING_PRESETS).map(([k, v]) => [v.label, k])))
    .name('丝袜预设 (100款)')
    .onChange((v) => selectStyle(v, { announce: false }));
  g0.add(st, 'type', Object.fromEntries(Object.entries(STOCKING_TYPES).map(([k, v]) => [v.label, k])))
    .name('款式')
    .onChange((v) => {
      appState.type = v;
      stockings.setType(v);
      lenCtrl.enable(isLengthAdjustable(v, stockings.params.cuffType || 0));
    });
  const lenCtrl = g0.add(st, 'length', 0, 1, 0.001).name('丝袜/假过膝长度').onChange((v) => {
    appState.length = v;
    stockings.setLength(v);
  });
  guiLenCtrl = lenCtrl;
  lenCtrl.enable(isLengthAdjustable(st.type, st.cuffType || 0));

  const raw = Math.max(1, stockings.rawLegTris);
  const subOpts = {};
  for (const lvl of [1, 2, 3, 4]) {
    const est = raw * lvl * lvl;
    if (lvl > 1 && est > 140000) continue;
    subOpts[`${lvl}× (~${est >= 10000 ? (est / 10000).toFixed(1) + '万' : est}面)`] = lvl;
  }
  g0.add(st, 'subdivision', subOpts).name('丝袜面数精度').onChange((v) => {
    appState.subdivision = v;
    stockings.setSubdivision(v);
    if (wireMesh) wireMesh.geometry = stockings.mesh.geometry;
    const I = stockings.info;
    const waistPt = new THREE.Vector3(I.centerX, I.waistY, 0).applyMatrix4(stockings.body.matrixWorld);
    waistWorldY = THREE.MathUtils.clamp(waistPt.y, 0.80, 1.08);
    clampCameraBelowWaist();
    updateStats();
  });
  g0.add(st, 'bandWidth', 0, 0.16, 0.001).name('袜口宽度').onChange(set('bandWidth'));
  g0.add(st, 'bandOpacity', 0.4, 1.0, 0.01).name('袜口厚度').onChange(set('bandOpacity'));
  g0.add(st, 'weltIndent', 0, 0.0035, 0.0001).name('袜口勒肉感').onChange(set('weltIndent'));

  // 1b. Procedural Pattern, Cuff, Seam, Gradient & Toe Cut
  const gp = gui.addFolder('图案 / 袜口 / 缝线 / 渐变');
  gp.add(st, 'patternType', {
    '纯色无纹': 0, '菱形渔网': 1, '六角蜂巢网': 2, '法式波点': 3,
    '竖条/坑条': 4, '横条纹': 5, '英伦菱格': 6, '人字鱼骨纹': 7,
    '爱心提花': 8, '全腿玫瑰蕾丝': 9, '星空星芒': 10, '千鸟格': 11,
    '麻花针织': 12, '满钻水钻': 13, '哥特十字': 14, '交叉绑带': 15,
  }).name('织纹图案').onChange(set('patternType'));
  gp.add(st, 'patternScale', 6, 48, 1).name('图案密度').onChange(set('patternScale'));
  gp.add(st, 'patternStrength', 0, 1.2, 0.02).name('图案强度/线宽').onChange(set('patternStrength'));
  gp.addColor(st, 'patternColor').name('图案配色').onChange(set('patternColor'));
  gp.add(st, 'cuffType', {
    '常规防滑袜口': 0, '宽边花瓣蕾丝': 1, 'JK 学院条纹杠': 2,
    '缎带蝴蝶结': 3, '假吊带连裤袜': 4, '上下拼接假过膝': 5,
  }).name('袜口/拼接款型').onChange(set('cuffType'));
  gp.addColor(st, 'bandColor').name('袜口/吊带配色').onChange(set('bandColor'));
  gp.add(st, 'seamType', {
    '无后缝': 0, '1950s 后缝线': 1, '古巴跟+后缝': 2, '波点串珠后缝': 3, '外侧燕尾竖条': 4,
  }).name('复古缝线').onChange(set('seamType'));
  gp.addColor(st, 'seamColor').name('缝线配色').onChange(set('seamColor'));
  gp.add(st, 'gradient', 0, 1, 0.02).name('上下渐变强度').onChange(set('gradient'));
  gp.addColor(st, 'colorTop').name('大腿渐变色').onChange(set('colorTop'));
  gp.add(st, 'iridescent', 0, 1, 0.02).name('极光幻彩偏光').onChange(set('iridescent'));
  gp.add(st, 'cutStyle', { '常规包趾': 0, '鱼嘴露趾': 1, '九分无袜头/踩脚': 2 }).name('足部剪裁').onChange(set('cutStyle'));
  gp.close();

  // 2. Frost & Sheer
  const g1 = gui.addFolder('雾面与透肤');
  g1.addColor(st, 'color').name('丝袜底色').onChange(set('color'));
  g1.add(st, 'denier', 5, 100, 1).name('丹尼数 (D)').onChange(set('denier'));
  g1.add(st, 'fresnelPower', 0.5, 1.4, 0.01).name('边缘轮廓变浓').onChange(set('fresnelPower'));
  g1.add(st, 'frostBody', 0, 1, 0.01).name('雾面覆盖 (腿部)').onChange(set('frostBody'));
  g1.add(st, 'frostFoot', 0, 1, 0.01).name('雾面覆盖 (足部)').onChange(set('frostFoot'));
  g1.add(st, 'frostClearAtStretch', 0, 1, 0.01).name('拉伸清除雾面').onChange(set('frostClearAtStretch'));
  g1.add(st, 'frostSmoothness', 0, 1, 0.01).name('雾面柔和度').onChange(set('frostSmoothness'));
  g1.add(st, 'frostBoundary', 0, 1.5, 0.01).name('边缘轮廓浓度').onChange(set('frostBoundary'));
  g1.addColor(st, 'frostColor').name('雾面散射色').onChange(set('frostColor'));
  g1.add(st, 'reinforce', 0, 1, 0.01).name('足尖加固').onChange(set('reinforce'));
  g1.add(st, 'stretchFade', 0, 1, 0.01).name('腿型拉伸透肉').onChange(set('stretchFade'));

  // 3. Pearl & Glints
  const g2 = gui.addFolder('珠光与闪点');
  g2.add(st, 'satin', 0, 1.2, 0.01).name('纵向丝光').onChange(set('satin'));
  g2.add(st, 'pearlStrength', 0, 1.5, 0.01).name('珠光强度').onChange(set('pearlStrength'));
  g2.add(st, 'pearlGrainScale', 180, 1000, 1).name('珠光颗粒度').onChange(set('pearlGrainScale'));
  g2.add(st, 'pearlEdgeStrength', 0, 0.8, 0.01).name('边缘珠光').onChange(set('pearlEdgeStrength'));
  g2.add(st, 'pearlEdgePower', 0, 1, 0.01).name('边缘珠光宽度').onChange(set('pearlEdgePower'));
  g2.add(st, 'pearlGlintStrength', 0, 2.5, 0.01).name('闪点强度').onChange(set('pearlGlintStrength'));
  g2.add(st, 'pearlGlintDensity', 0, 0.45, 0.005).name('闪点密度').onChange(set('pearlGlintDensity'));
  g2.add(st, 'specular', 0, 1.2, 0.01).name('丝光高光').onChange(set('specular'));
  g2.add(st, 'gloss', 8, 120, 1).name('丝光锐度').onChange(set('gloss'));
  g2.addColor(st, 'sheenColor').name('丝光颜色').onChange(set('sheenColor'));
  g2.close();

  // 4. Weave & Wrinkles
  const g3 = gui.addFolder('编织与褶皱');
  g3.add(st, 'weaveTiling', 20, 110, 1).name('编织密度').onChange(set('weaveTiling'));
  g3.add(st, 'weaveNormalStr', 0, 1.5, 0.01).name('编织法线强度').onChange(set('weaveNormalStr'));
  g3.add(st, 'weaveContrast', 0, 0.12, 0.002).name('编织对比度').onChange(set('weaveContrast'));
  g3.add(st, 'kneeWrinkle', 0, 1, 0.01).name('膝后褶皱').onChange(set('kneeWrinkle'));
  g3.add(st, 'ankleWrinkle', 0, 1.5, 0.01).name('脚踝褶皱').onChange(set('ankleWrinkle'));
  g3.add(st, 'wrinkleStrength', 0, 15, 0.1).name('拉扯/按压褶皱').onChange(set('wrinkleStrength'));
  g3.add(st, 'tensionNormalBoost', 0, 3, 0.05).name('张力法线增强').onChange(set('tensionNormalBoost'));
  g3.close();

  // 5. Interaction & Cloth Physics
  const P = interaction.params;
  const fluid = gui.addFolder('液滴与湿痕');
  const o = stockings.liquid.options;
  sliders.viscosity.control = fluid.add(o,'viscosity',0,100,1).name('粘稠度 (%)').onChange(syncSliders);
  sliders.absorption.control = fluid.add(o,'absorption',0,100,1).name('吸收 (%)').onChange(syncSliders);
  fluid.add(o,'size',0.45,2.0,0.05).name('新液滴大小');
  fluid.add(o,'speed',0.2,2.5,0.05).name('流动速度');
  fluid.add(o,'rate',1,15,1).name('每秒滴数 / 浇注量');
  fluid.add(o,'lifetime',3,45,1).name('湿痕消退时间 (秒)');
  fluid.add({dry},'dry').name('清空液体 (C)');
  fluid.close();

  const g4 = gui.addFolder('实时布料与撕破交互');
  const modeObj = { mode: interaction.mode };
  const modeCtrl = g4.add(modeObj, 'mode', { '拉扯 PULL': 'pull', '撕破 TEAR': 'tear', '按压 PRESS': 'press', '滴液 DROP': 'liquid' })
    .name('交互模式')
    .onChange((m) => setInteractionMode(m, modeObj, modeCtrl));
  g4.add(P, 'autoTear').name('过度拉扯自动撕破');
  g4.add(P, 'tearDistance', 0.12, 0.50, 0.01).name('撕裂阈值距离');
  g4.add(P, 'pullRadius', 0.08, 0.32, 0.005).name('拉扯受力范围');
  g4.add(P, 'skinCling', 0.06, 0.48, 0.01).name('锥形收束度');
  g4.add(P, 'elasticity', 0.2, 0.95, 0.01).name('布料弹性松弛');
  g4.add(P, 'returnSpeed', 0.1, 0.65, 0.01).name('松手回弹速度');
  g4.add(P, 'holeSize', 0.4, 2.2, 0.05).name('破洞大小');
  g4.add(st, 'fray', 0, 1.5, 0.01).name('破洞残丝强度').onChange(set('fray'));
  g4.add(P, 'runLength', 0.3, 2.5, 0.05).name('抽丝裂口长度');
  g4.add(P, 'runSpeed', 0, 3, 0.05).name('抽丝蔓延速度');
  g4.add({ clear: () => stockings.clearHoles() }, 'clear').name('清除所有破洞 (R)');

  // 6. Studio & Display
  const g5 = gui.addFolder('摄影棚与显示');
  g5.add(st, 'studio', { '蓝灰棚拍': 'slate', '暗调聚光': 'dark', '珍珠柔光': 'pearl' })
    .name('布光风格')
    .onChange((v) => { appState.studio = v; applyStudio(v); });
  g5.add(st, 'showStocking').name('显示丝袜').onChange((v) => { appState.showStocking = v; stockings.setVisible(v); });
  g5.add(st, 'showWire').name('显示丝袜线框 (W)').onChange((v) => { appState.showWire = v; if (wireMesh) wireMesh.visible = v; });
  g5.add(st, 'offset', 0.0004, 0.004, 0.0001).name('贴肤法线偏移').onChange(set('offset'));
  g5.close();

  if (innerWidth < 900) gui.close();
}

function setInteractionMode(m) {
  if (!interaction) return;
  interaction.mode = m;
  appState.mode = m;
  syncModeButtons();
  if (gui) {
    gui.controllersRecursive().forEach((c) => {
      if (c.property === 'mode') { c.object.mode = m; c.updateDisplay(); }
    });
  }
}

// ------------------------------------------------------------------ DOM events (buttons, upload, drag&drop, hotkeys)
document.querySelectorAll('#modes button').forEach((b) => b.addEventListener('click', () => setInteractionMode(b.dataset.mode)));
document.querySelectorAll('#views button').forEach((b) => b.addEventListener('click', () => setView(+b.dataset.view)));

const fileInput = document.getElementById('fileInput');
document.getElementById('btnUpload').addEventListener('click', () => fileInput.click());
document.getElementById('btnFlip').addEventListener('click', flipModel180);
document.getElementById('btnResetModel').addEventListener('click', () => {
  appState.subdivision = 'auto';
  loadModelFromUrl(DEFAULT_MODEL_URL, '默认模型', false, 'glb');
});
fileInput.addEventListener('change', (e) => {
  const f = e.target.files?.[0];
  fileInput.value = '';
  if (f) loadModelFile(f);
});

// Drag-and-drop onto viewport
const dropOverlay = document.getElementById('dropOverlay');
let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  if (e.dataTransfer?.types?.includes('Files')) {
    e.preventDefault();
    dragDepth++;
    dropOverlay.classList.add('visible');
  }
});
window.addEventListener('dragover', (e) => {
  if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.classList.remove('visible');
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.classList.remove('visible');
  const f = e.dataTransfer?.files?.[0];
  if (f) loadModelFile(f);
});

addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && styleBrowser?.isOpen()) {
    styleBrowser.setOpen(false);
    return;
  }
  if (e.target && !liquidBar.contains(e.target) && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
  if (e.key === '1') setInteractionMode('pull');
  if (e.key === '2') setInteractionMode('tear');
  if (e.key === '3') setInteractionMode('press');
  if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) {
    if (e.key === '4') setInteractionMode('liquid');
    if (e.key.toLowerCase() === 'l') toggleRain();
    if (e.key.toLowerCase() === 'c') dry();
  }
  if (e.key === 'g' || e.key === 'G') styleBrowser?.toggle();
  if (e.key === '[') styleBrowser?.step(-1);
  if (e.key === ']') styleBrowser?.step(1);
  if ((e.key === 'r' || e.key === 'R') && stockings) stockings.clearHoles();
  if ((e.key === 'w' || e.key === 'W') && wireMesh) {
    appState.showWire = !appState.showWire;
    wireMesh.visible = appState.showWire;
    gui?.controllersRecursive().forEach((c) => {
      if (c.property === 'showWire') { c.object.showWire = appState.showWire; c.updateDisplay(); }
    });
  }
  if (e.key.toLowerCase() === 'f' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    styleBrowser?.setOpen(false);
    document.body.classList.toggle('clean-view');
  }
  if (e.key === 'h' || e.key === 'H') {
    const h = document.getElementById('help');
    h.style.display = h.style.display === 'none' ? '' : 'none';
  }
});

// Initialize the 100-Style Visual Gallery Drawer
styleBrowser = createStyleBrowser({
  initialId: initPreset,
  onSelect: (id) => selectStyle(id, { announce: true }),
});

// Reproducible close-up of the bundled model, using the same snag and
// rupture paths as a pointer gesture. R clears the sample just like any tear.
function showKnitDetail() {
  const {info,cloth}=stockings;
  const a=info.axisL;
  for(const [u,h,r,aspect,tilt,seed,mode] of [
    [0.274,0.686,0.020,1.08,0.087,5.32,1],
    [0.157,0.718,0.008,0.85,0.17,6.12,0],
    [0.258,0.591,0.015,0.935,-0.113,41.3,0],
  ]) {
    const y=info.minY+h*info.legLen, angle=u*Math.PI*2;
    const radius=cloth._sampleLegRadius(1,y,angle);
    const point=new THREE.Vector3(a.x+a.y*y+radius*Math.cos(angle),y,a.z+a.w*y+radius*Math.sin(angle));
    const snag=stockings.beginSnag(point,1,r*info.legLen);
    Object.assign(snag,{aspect,tilt,seed,satMode:mode,
      upMax:info.legLen*0.045,downMax:info.legLen*0.052});
    stockings.ruptureSnag(snag);
  }
  setInteractionMode('pull');
  document.getElementById('help').style.display='none';
}

// ------------------------------------------------------------------ automated verification helper (?test=...)
function runTest(kind) {
  setTimeout(() => {
    if (!stockings || !interaction) return;
    const I = stockings.info;
    const samplePt = (side, yFrac, ang) => {
      const y = I.minY + I.legLen * yFrac;
      const ax = side > 0 ? I.axisL : I.axisR;
      const rad = I.refRadius * 1.05;
      return new THREE.Vector3(ax.x + ax.y * y + Math.cos(ang) * rad, y, ax.z + ax.w * y + Math.sin(ang) * rad);
    };
    if (kind === 'tear') {
      // Connected vertical wale sequence (right leg) + independent tears (left leg) + live snag!
      stockings.addHole(samplePt(1, 0.69, Math.PI * 0.48), 1, I.legLen * 0.026, 1.0);
      setTimeout(() => stockings.addHole(samplePt(1, 0.54, Math.PI * 0.49), 1, I.legLen * 0.028, 1.0), 220);
      setTimeout(() => stockings.addHole(samplePt(1, 0.40, Math.PI * 0.48), 1, I.legLen * 0.020, 1.0), 420);
      stockings.addHole(samplePt(-1, 0.66, Math.PI * 0.52), -1, I.legLen * 0.022, 0.35); // live pre-rupture snag ladder!
      stockings.addHole(samplePt(-1, 0.45, Math.PI * 0.50), -1, I.legLen * 0.025, 1.0);
    } else if (kind === 'tear_pull') {
      // Existing knee/thigh tears + live sideways cloth pull stretching the hole open
      interaction.params.autoTear = false;
      stockings.addHole(samplePt(-1, 0.72, Math.PI * 0.62), -1, I.legLen * 0.028, 1.0);
      stockings.addHole(samplePt(-1, 0.54, Math.PI * 0.58), -1, I.legLen * 0.024, 1.0);
      setTimeout(() => {
        const y = I.minY + I.legLen * 0.69;
        const ax = I.axisR;
        const bindPt = new THREE.Vector3(ax.x + ax.y * y - I.thighR * 1.02, y, ax.z + ax.w * y + I.thighR * 0.14);
        const norm = new THREE.Vector3(-1, 0, 0.14).normalize();
        const delta = new THREE.Vector3(-I.legLen * 0.22, -I.legLen * 0.02, I.legLen * 0.01);
        interaction.startPull(bindPt, norm, -1, delta);
      }, 350);
    } else if (kind === 'merge') {
      // Clustered adjacent tears + snag coalescing into a single large taut opening
      stockings.addHole(samplePt(1, 0.72, Math.PI * 0.47), 1, I.legLen * 0.032, 1.0);
      stockings.addHole(samplePt(1, 0.61, Math.PI * 0.43), 1, I.legLen * 0.028, 1.0);
      stockings.addHole(samplePt(1, 0.65, Math.PI * 0.56), 1, I.legLen * 0.025, 1.0);
      stockings.addHole(samplePt(1, 0.66, Math.PI * 0.50), 1, I.legLen * 0.022, 0.35);
      setTimeout(() => {
        stockings.expandNearbyHole(samplePt(1, 0.66, Math.PI * 0.48), 1, 1.3);
      }, 350);
    } else if (kind === 'pull') {
      interaction.params.autoTear = false;
      const y = I.minY + I.legLen * 0.72;
      const ax = I.axisR;
      const bindPt = new THREE.Vector3(ax.x + ax.y * y - I.thighR * 1.02, y, ax.z + ax.w * y + I.thighR * 0.12);
      const norm = new THREE.Vector3(-1, 0, 0.12).normalize();
      const delta = new THREE.Vector3(-I.legLen * 0.24, -I.legLen * 0.02, I.legLen * 0.01);
      interaction.startPull(bindPt, norm, -1, delta);
    }
    setTimeout(() => (document.title = 'READY'), 1600);
  }, 450);
}

// ------------------------------------------------------------------ initial load & animation loop
loadModelFromUrl(DEFAULT_MODEL_URL, '默认模型', false, 'glb').then((ok) => {
  if (ok) {
    setView(+(qs.get('view') ?? (qs.get('motion') === 'Catwalk' ? 5 : 0)), true);
    if (following && qs.has('frame')) {
      motion.seekSwayFrame(Number(qs.get('frame')));
      syncPlayback();
    }
    if (LIQUID_TYPES.includes(qs.get('liquid'))) {
      stockings.liquid.options.type=qs.get('liquid');
      stockings.liquid.options.auto=qs.get('rain')==='1';
      setInteractionMode('liquid');
    }
    if (qs.get('detail')==='1' && !qs.has('model')) showKnitDetail();
    if (qs.has('test')) runTest(qs.get('test'));
  }
});

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  const t = clock.elapsedTime;
  if (viewAnim) {
    viewAnim.t = Math.min(1, viewAnim.t + dt * 1.8);
    const k = 1 - Math.pow(1 - viewAnim.t, 3);
    camera.position.lerpVectors(viewAnim.from.pos, viewAnim.to.pos, k);
    controls.target.lerpVectors(viewAnim.from.target, viewAnim.to.target, k);
    if (viewAnim.t >= 1) viewAnim = null;
  }
  motion?.update(dt);
  if (motion && !motion.paused) updateTimeline();
  if (following && motion && mosaic) {
    followShot(camera, controls.target, mosaic, motion.active.get(swayIndex).action.time);
  } else {
    controls.update();
    clampCameraBelowWaist();
  }
  if (interaction) interaction.update(dt);
  document.body.classList.toggle('pulling', interaction?.state?.kind === 'pull');
  if (stockings) stockings.update(dt, t, { key, fill, rim, hemi });
  renderer.render(scene, camera);
  mosaic?.render(renderer, camera);
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
