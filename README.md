# Stocking Sim

Real-time sheer nylon stocking shader, elastic cloth pull simulation, and progressive tear plugin for Three.js humanoids.

**[中文说明](#中文说明) · [English](#english)**

---

## 中文说明

基于 **Three.js** 的可复用实时丝袜材质与布料交互插件及演示场景，支持绑骨人物（`SkinnedMesh`）与无骨骼静态网格（`Mesh`）。

### 核心特性

- **法线焊接自适应 PN-Triangle 曲面细分（`tessellatePN`）**
  - 仅对腿部与胯部网格进行三次曲面细分（自动按原始面数预算安全倍率，默认约 5 万面），在保持上半身低面数的同时消除腿部轮廓折角与 UV 接缝裂口。
- **物理光学丝袜着色器**
  - **程序化硬件 Mipmap 编织贴图**：512×512 无缝互锁针织法线与孔隙贴图，双分支柱面采样消除 `-π/+π` 接缝；拉扯拉伸时织孔动态撑开变透。
  - **雾面与透肤（Frost & Beer-Lambert）**：正面自然透出暖肤色、边缘随视角平滑变浓；支持腿部/足部独立雾面覆盖、拉伸清除雾面以及边缘轮廓浓度控制。
  - **珠光与微闪点（Pearl & Glints）**：各向异性纤维丝光（Kajiya-Kay）+ 定向背光轮廓散射 + LOD 锁定像素级微闪点。
  - **细节与款式**：脚踝弯折处水平压缩褶皱、足尖加固；支持**长筒丝袜（小腿至大腿根无级长度调节 + 哑光罗纹袜口与同步勒肉凹陷）**与**连裤袜**，并内置黑丝、白丝、油亮黑丝、肉丝、灰丝 5 套预设。
- **局部弹性布料拉扯（`StockingCloth`）**
  - 测地线内凹悬链线弹性膜 + XPBD 局部松弛 + O(1) 极坐标腿面碰撞，严格局部化受力（不连带拉动对侧、膝盖小腿或袜口）。
  - `BackSide` + `FrontSide` 两遍双面半透明渲染，松手后弹性回弹贴肤。
- **连续弹性撕裂与大孔洞合并**
  - **三阶段连续拉扯**：0%–55% 弹性拉扯无损回弹；55%–99% 实时浮现横向勾丝条纹（预撕裂）；≥100% 从中心弹射向外崩开（阻尼过冲弹簧 + 随机错峰伴生小洞）。
  - **贴洞撑大与薄桥级联合并**：在已有破洞边缘拉扯时，破洞随局部张力实时拉宽；相邻多个破洞间丝膜变窄并再次受拉时，自动崩断隔膜级联合并为更大的光顺紧绷大孔洞。
- **自定义人物模型上传 & 腿部自动识别**
  - 支持点击上传或直接拖拽本地 **`.glb / .gltf / .vrm / .fbx / .obj`** 模型（内置离线 Draco 与 Meshopt 解码器）。
  - 兼容主流骨骼命名（Blender / Rigify / Auto-Rig Pro / Mixamo / VRM / Unity / UE / MMD），无骨骼模型自动启用几何裆部间隙与腿部包络识别，并支持一键切换目标网格与 180° 转身。
- **腰部以下镜头约束**
  - 按加载模型的实际腰线高度动态约束平移目标、俯仰极角与最远缩放距离，始终聚焦腿部与丝袜细节。

### 交互与快捷键

| 操作 / 按键 | 功能说明 |
| --- | --- |
| 左键拖动丝袜 | 按当前模式执行 **拉扯（PULL）** / **撕破（TEAR）** / **按压（PRESS）** |
| 左键空白处 / 右键 / 滚轮 | 旋转视角 / 平移 / 缩放（限制在腰部以下） |
| 拖入模型文件 | 直接加载本地 `.glb / .gltf / .vrm / .fbx / .obj` 并自动套上丝袜 |
| `1` / `2` / `3` | 切换 拉扯 / 撕破 / 按压 模式 |
| `R` | 清除所有破洞与勾丝 |
| `W` | 开关实时形变线框叠加 |
| `H` | 显示 / 隐藏左上角操作提示 |

### 快速启动

```bash
npm install
npm run dev
```

生产环境构建：

```bash
npm run build
```

### 插件集成示例

核心插件位于 `src/stocking/`，无外部贴图依赖，可直接复用到任意 Three.js 项目：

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
  length: 0.85,          // 0（小腿）-> 1（大腿根）
  subdivision: 'auto',   // 'auto' | 1..4
  renderer,
});

const interaction = new StockingInteraction(stockings, {
  camera,
  domElement: renderer.domElement,
  controls,
});

// 扩展自定义丝袜预设
registerPreset('burgundy', {
  label: '酒红丝袜 (25D)',
  color: '#3a0d16',
  frostColor: '#6e2a38',
  denier: 25,
});

// 渲染循环中更新
interaction.update(dt);
stockings.update(dt, elapsed, { key, fill, rim, hemi });
```

### 目录结构

```text
├── index.html                  # 演示页面与交互 HUD
├── src/
│   ├── main.js                 # 演示摄影棚、多格式上传与参数面板
│   └── stocking/               # 可复用丝袜插件核心模块
│       ├── index.js            # 统一导出入口
│       ├── StockingSystem.js   # 腿部识别、材质控制、破洞与合并系统
│       ├── StockingCloth.js    # 局部测地线弹性膜 + XPBD 碰撞解算器
│       ├── StockingInteraction.js # 鼠标拉扯 / 勾丝 / 撕破 / 按压控制器
│       ├── shaders.js          # 丝袜与皮肤同步形变 GLSL 着色器
│       ├── textures.js         # 程序化针织编织与褶皱法线贴图
│       ├── tessellate.js       # 法线焊接自适应 PN-Triangle 曲面细分
│       └── presets.js          # 内置预设与运行时扩展注册表
├── public/
│   ├── draco/                  # 离线 Draco 解码器
│   └── models/                 # 默认演示模型
└── scripts/
    ├── sanitize-check.ps1      # Windows 隐私与脱敏校验脚本
    └── sanitize-check.sh       # macOS / Linux 隐私与脱敏校验脚本
```

### 发布前脱敏校验

```powershell
# Windows (PowerShell)
powershell -ExecutionPolicy Bypass -File .\scripts\sanitize-check.ps1
```

```bash
# macOS / Linux
./scripts/sanitize-check.sh
```

---

## English

A reusable **Three.js** plugin and interactive demo for photorealistic sheer nylon stocking shading, localized elastic cloth deformation, and progressive elastic tearing on humanoid meshes (`SkinnedMesh` or static `Mesh`).

### Key Features

- **Welded-Normal Adaptive PN-Triangle Tessellation (`tessellatePN`)**
  - Selectively refines leg and hip geometry into smooth curved triangles (~50k tris at 4×, with automatic subdivision budgeting for custom uploads) without UV seam cracks or inflating upper-body triangle counts.
- **Physically-Inspired Sheer Nylon Shader**
  - **Procedural Hardware-Mipmapped Weave**: 512×512 seamless interlocking knit normal & pore texture with branch-cut-free cylindrical mapping; knit pores dynamically open under live cloth tension.
  - **Frost & Beer-Lambert Translucency**: Warm skin transmission at normal incidence with smooth grazing-angle darkening, independent leg/foot frost coverage, stretch-clearing frost haze, and silhouette boundary density.
  - **Pearl Sheen & Pinpoint Glints**: Anisotropic Kajiya-Kay nylon specular, directional rim backlight scatter, and LOD-locked crisp micro-glints.
  - **Anatomical Details & Styles**: Horizontal ankle compression folds, reinforced toes, adjustable **thigh-high length** (calf to upper thigh with matte ribbed welt cuff and synchronized flesh indentation), **pantyhose** mode, and 5 built-in presets (`black`, `white`, `oilBlack`, `nude`, `grey`).
- **Localized Elastic Cloth Simulation (`StockingCloth`)**
  - Geodesic concave elastic membrane + XPBD local edge relaxation + O(1) 2D polar leg-surface collision keeps deformation tightly localized without dragging the opposite side, calf, or welt cuff.
  - Two-pass (`BackSide` + `FrontSide`) translucent rendering for mid-air pulled cloth with snappy elastic recoil on release.
- **Progressive Elastic Tearing & Hole Coalescence**
  - **Three-Stage Continuous Pull**: `0–55%` stretch recoils cleanly; `55–99%` unravels a live horizontal snag ladder; `≥100%` snaps open from the center with damped spring-overshoot expansion and staggered varied companion micro-holes.
  - **Live Pull-Widening & Bridge Coalescence**: Pulling near an existing hole widens it dynamically under tension; repeated tearing across adjacent holes snaps their separating membranes and cascades them into a single clean, taut opening.
- **Custom Character Upload & Auto Leg Detection**
  - Load local **`.glb`, `.gltf`, `.vrm`, `.fbx`, or `.obj`** models via the upload button or drag-and-drop (bundled with offline Draco and Meshopt decoders).
  - Supports major rig conventions (Blender, Rigify, Auto-Rig Pro, Mixamo, VRM, Unity, UE, MMD) with automatic geometric crotch-gap & leg-envelope fallback for unrigged static meshes, plus 1-click target mesh switching and 180° flip.
- **Waist-Down Camera Bounds**
  - Dynamically calibrates orbit polar angles, vertical pan ceiling, and maximum zoom distance to each model's waist height to keep focus cleanly below the waist.

### Controls & Shortcuts

| Input / Key | Action |
| --- | --- |
| Left-drag on stocking | Apply active tool: **PULL** / **TEAR** / **PRESS** |
| Left-drag empty / Right-drag / Scroll | Orbit / Pan / Zoom (constrained below waist) |
| Drag & drop file onto viewport | Load `.glb / .gltf / .vrm / .fbx / .obj` and fit stockings automatically |
| `1` / `2` / `3` | Switch between Pull / Tear / Press modes |
| `R` | Clear all tears and snags |
| `W` | Toggle live-deforming wireframe overlay |
| `H` | Toggle help overlay |

### Quick Start

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
```

### Plugin Usage

The self-contained plugin lives in `src/stocking/` with zero external texture dependencies:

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
  length: 0.85,          // 0 (calf) -> 1 (upper thigh)
  subdivision: 'auto',   // 'auto' | 1..4
  renderer,
});

const interaction = new StockingInteraction(stockings, {
  camera,
  domElement: renderer.domElement,
  controls,
});

// Register a custom preset at runtime
registerPreset('burgundy', {
  label: 'Burgundy (25D)',
  color: '#3a0d16',
  frostColor: '#6e2a38',
  denier: 25,
});

// Per-frame update
interaction.update(dt);
stockings.update(dt, elapsed, { key, fill, rim, hemi });
```

### Pre-Publish Sanitization Check

Run the automated sanitization check before pushing or publishing:

```powershell
# Windows (PowerShell)
powershell -ExecutionPolicy Bypass -File .\scripts\sanitize-check.ps1
```

```bash
# macOS / Linux
./scripts/sanitize-check.sh
```
