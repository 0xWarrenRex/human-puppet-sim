# Stocking Sim

Real-time sheer nylon stocking shader, 100-style procedural hosiery catalog, localized elastic cloth pull simulation, and progressive tear plugin for Three.js humanoids.

**[中文说明](#中文说明) · [English](#english)**

---

## 中文说明

基于 **Three.js** 的可复用实时丝袜材质与布料交互插件及演示场景，内置 **100 款精选丝袜样式库**（10 大时尚分类），支持绑骨人物（`SkinnedMesh`）与无骨骼静态网格（`Mesh`）。

### 试用拉伸与抽丝

打开演示后选择 #01 经典雾面黑丝或 #06 经典丝光白丝。按 `F` 隐藏面板，再按一次恢复。

- 在腿的外侧水平拖动，观察抓点附近的透光、褶皱和回弹。
- 按住 `Shift` 再从腿的正面开始拖动，可向镜头方向提拉。达到阈值的 55% 后开始勾丝。轻微勾丝松手会消退，较深的勾丝会保留。
- 默认撕裂距离为腿长的 24.5%。达到阈值后主破口回缩张开。沿同列有足够空间时，约 110 毫秒后会再出现一个独立狭长破口。把「抽丝裂口长度」调到 0.6 以下可关闭这次延迟破裂。按 `R` 清除损伤。
- 撕裂使用绑定空间的着色器遮罩和抽丝数据，布面形变由局部网格求解。破洞没有切断底层网格拓扑。内置模型单独做了肤色和粗糙度校准，上传模型沿用其原材质。

运行 `npm ci` 后，`npm test` 检查回弹、破裂、接缝、合并和复原。`npm run portable` 生成可直接打开的 `dist/stocking-sim.html`，内含默认 GLB 和 Draco 解码器。

### 核心特性

- **100 款精选丝袜样式库（10 大分类 × 10 款）**
  - 内置可视化侧边样式画廊（支持关键词实时检索、分类筛选、色卡/织纹缩略图预览、随机切换与快捷键 `[` / `]` 翻款），所有款式均由 GPU 程序化实时渲染，无需外部贴图：

  | 编号范围 | 分类 | 代表款式 |
  | --- | --- | --- |
  | `#01 – #10` | **经典透肤** | 8D 空气极薄、15D 巴黎连裤、25D 经典雾面黑丝、50D 天鹅绒、80D 显瘦哑光、丝光白丝、奶白丝、光腿肉丝、炭灰丝、深咖丝 |
  | `#11 – #20` | **油亮珠光** | 15D 水光油亮黑丝、50D 漆光液态黑丝、冰丝油亮白/肉/灰/咖、香槟流沙、银线卢勒克斯、玫瑰金细闪、午夜蓝油亮 |
  | `#21 – #30` | **渔网镂空** | 中网/极细密网/欧美大网黑渔网、纯白/暗红渔网、蕾丝袜口渔网、后缝渔网、六角蜂巢黑网/星银网、黑金双色网 |
  | `#31 – #40` | **蕾丝洛丽塔** | 法式宽边花瓣蕾丝袜口（黑/白/肉/酒红）、全腿玫瑰藤蔓蕾丝（黑/白/樱粉）、缎面蝴蝶结袜口、哥特暗黑十字架蕾丝 |
  | `#41 – #50` | **复古后缝** | 1950s 经典后缝线、法式古巴跟+后缝（黑/肉黑）、绯红/鎏金后缝、波点串珠后缝、蕾丝古巴跟、外侧燕尾竖条 |
  | `#51 – #60` | **提花波点** | 法式微波点/复古大波点/瑞士白波点、黑/红/粉爱心提花、显瘦竖条纹、英伦菱格、人字鱼骨纹、法式千鸟格 |
  | `#61 – #70` | **假吊带拼接** | 单带/双带/纯白/黑红/渔网假吊带连裤袜、黑/炭灰/横条纹上下拼接假过膝（长度滑杆实时调节拼接线）、交叉绑带 |
  | `#71 – #80` | **渐变幻彩** | 墨黑烟灰、奶白樱粉、暗黑酒红、魅紫午夜、青碧人鱼、日落珊瑚渐变；极光贝母、黑曜极光、赛博镭射、人鱼姬偏光 |
  | `#81 – #90` | **学院JK针织** | JK 双杠/三杠过膝与及膝袜（黑/白/藏青/黑红）、烟灰竖坑条、立体麻花针织（奶油白/炭灰/燕麦）、黑白/粉白横条纹 |
  | `#91 – #100` | **星钻礼服彩丝** | 满钻水钻黑丝/红毯肉丝、星空银星/鎏金星芒、勃艮第/祖母绿/克莱因宝蓝彩丝、鱼嘴露趾（肉/黑）、九分无袜头踩脚丝 |

- **法线焊接自适应 PN-Triangle 曲面细分（`tessellatePN`）**
  - 仅对腿部与胯部网格进行三次曲面细分（自动按原始面数预算安全倍率，默认约 5 万面），在保持上半身低面数的同时消除腿部轮廓折角与 UV 接缝裂口。
- **物理光学丝袜着色器与程序化织纹引擎**
  - **程序化硬件 Mipmap 编织贴图**：512×512 无缝互锁针织法线与孔隙贴图，双分支柱面采样消除 `-π/+π` 接缝；拉扯拉伸时织孔动态撑开变透。
  - **雾面与透肤（Frost & Beer-Lambert）**：正面自然透出暖肤色、边缘随视角平滑变浓；支持腿部/足部独立雾面覆盖、拉伸清除雾面以及边缘轮廓浓度控制。
  - **珠光与微闪点（Pearl & Glints）**：各向异性纤维丝光（Kajiya-Kay）+ 定向背光轮廓散射 + LOD 锁定像素级微闪点 + 水钻折射星芒与极光薄膜干涉偏光。
  - **16 种织纹 × 6 种袜口/拼接 × 5 种缝线 × 3 种足部剪裁**：支持自由混搭渔网、蜂巢、波点、花瓣蕾丝、麻花针织、古巴跟、假吊带、鱼嘴露趾与无级长度调节。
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
| `G` | 打开 / 关闭 **100 款丝袜样式库** 侧边画廊（`Esc` 关闭） |
| `[` / `]` | 切换到上一款 / 下一款丝袜样式 |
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
  STOCKING_CATALOG,
  STYLE_CATEGORIES,
  registerPreset,
  registerType,
} from './src/stocking/index.js';

const stockings = new StockingSystem(bodyMesh, {
  preset: 'lace_top_black', // 支持全部 100 款内置样式 ID（如 'black' | 'fishnet_medium_black' | 'faux_garter_black' 等）
  type: 'thighHigh',        // 'thighHigh' | 'pantyhose'
  length: 0.85,             // 0（小腿）-> 1（大腿根），同时控制假吊带/假过膝高度
  subdivision: 'auto',      // 'auto' | 1..4
  renderer,
});

const interaction = new StockingInteraction(stockings, {
  camera,
  domElement: renderer.domElement,
  controls,
});

// 遍历全部 100 款内置样式或运行时注册自定义样式
console.log(`Loaded ${STOCKING_CATALOG.length} styles across ${STYLE_CATEGORIES.length - 1} categories`);
registerPreset('custom_ruby_lace', {
  label: '定制绯红蕾丝 (22D)',
  color: '#520c1a',
  denier: 22,
  cuffType: 1,
  bandWidth: 0.115,
});

// 渲染循环中更新
interaction.update(dt);
stockings.update(dt, elapsed, { key, fill, rim, hemi });
```

### 目录结构

```text
├── index.html                    # 演示页面、交互 HUD 与 100 款样式画廊
├── src/
│   ├── main.js                   # 演示摄影棚、多格式上传与参数面板
│   ├── styleBrowser.js           # 100 款丝袜样式库搜索、分类与实时预览卡片
│   └── stocking/                 # 可复用丝袜插件核心模块
│       ├── index.js              # 统一导出入口
│       ├── StockingSystem.js     # 腿部识别、材质控制、破洞与合并系统
│       ├── StockingCloth.js      # 局部测地线弹性膜 + XPBD 碰撞解算器
│       ├── StockingInteraction.js # 鼠标拉扯 / 勾丝 / 撕破 / 按压控制器
│       ├── shaders.js            # 丝袜光学、16种程序化织纹与皮肤同步形变 GLSL
│       ├── textures.js           # 程序化针织编织与褶皱法线贴图
│       ├── tessellate.js         # 法线焊接自适应 PN-Triangle 曲面细分
│       ├── catalog.js            # 100 款精选丝袜样式数据与 10 大分类定义
│       └── presets.js            # 预设映射与运行时扩展注册表
├── public/
│   ├── draco/                    # 离线 Draco 解码器
│   └── models/                   # 默认演示模型
└── scripts/
    ├── sanitize-check.ps1        # Windows 隐私与脱敏校验脚本
    └── sanitize-check.sh         # macOS / Linux 隐私与脱敏校验脚本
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

A reusable **Three.js** plugin and interactive demo for photorealistic sheer nylon stocking shading, a **100-style procedural hosiery catalog** across 10 categories, localized elastic cloth deformation, and progressive elastic tearing on humanoid meshes (`SkinnedMesh` or static `Mesh`).

### Inspecting the fabric

Use #01 or #06. Drag from the side to stretch, or hold `Shift` before dragging to lift toward the camera. Press `F` for a clean view and `R` to reset damage. The default tear threshold is 24.5% of leg length. A hard pull can open a second, narrower tear along the same wale after about 110 ms. Set run length below 0.6 to suppress this split. Openings are bind-space shader cutouts on a deformed mesh. The underlying topology remains connected.

After `npm ci`, run `npm test` for regression tests or `npm run portable` to build a standalone `dist/stocking-sim.html` with the default model and Draco decoders embedded.

### Key Features

- **100 Curated Hosiery Styles (10 Categories × 10 Styles)**
  - Includes a searchable, categorized visual **Style Gallery Drawer** (`G` to toggle, `[` / `]` to step through styles, plus live procedural CSS swatch thumbnails and randomizer). All 100 styles are rendered 100% procedurally on the GPU with zero external textures:

  | Range | Category | Representative Styles |
  | --- | --- | --- |
  | `#01 – #10` | **Classic Sheer** | 8D Ultra-Sheer Air Black, 15D Parisian Tights, 25D Classic Matte Black, 50D Velvet, 80D Opaque, Classic Silk White, Milky Ivory, Natural Nude, Charcoal Grey, Espresso Mocha |
  | `#11 – #20` | **Oil-Shine & Gloss** | 15D Oil-Shine Black, 50D Liquid Wet-Look Black, High-Gloss Ice White/Nude/Grey/Mocha, Champagne Shimmer, Silver Lurex, Rose-Gold Glint, Midnight Navy Gloss |
  | `#21 – #30` | **Fishnet & Net** | Medium / Micro-Mesh / Wide Fence-Net Black, White & Crimson Fishnet, Lace-Top Fishnet, Back-Seam Fishnet, Black & Silver Honeycomb Hex-Net, Black & Gold Lurex Net |
  | `#31 – #40` | **Lace & Lolita** | French Chantilly Scalloped Lace-Top (Black/Bridal White/Nude/Wine), Full-Leg Botanical Floral Lace (Black/White/Sakura), Satin-Bow Cuff, Gothic Cross Filigree Lace |
  | `#41 – #50` | **Vintage Seam** | 1950s Classic Back-Seam, Parisian Cuban Heel + Back-Seam (Black/Nude-Black), Scarlet & Gold Seams, Dotted Seam, Lace-Top Cuban Heel, Tuxedo Outer Side-Stripe |
  | `#51 – #60` | **Jacquard & Dots** | Parisian Micro & Retro Jumbo Polka Dots, Swiss White Dots, Black/Crimson/Pink Micro-Hearts, Slimming Pinstripe, British Argyle, Herringbone Chevron, Houndstooth |
  | `#61 – #70` | **Faux Garter** | Single-Strap / Double-Strap / White / Crimson / Fishnet Suspender Tights, Mock Thigh-High Illusion Tights (adjustable height via Length slider), Criss-Cross Spiral Ribbon |
  | `#71 – #80` | **Ombré & Aurora** | Black-Smoke, White-Sakura, Black-Burgundy, Violet-Midnight, Mermaid Teal, Sunset Coral Ombré; Aurora Pearl, Obsidian Aurora, Cyber Holographic & Mermaid Iridescence |
  | `#81 – #90` | **JK & Cable Knit** | JK Twin- & Triple-Stripe Over-Knee/Knee-Highs, Preppy Grey Ribbed Knit, 3D Sculptural Cable-Knit (Cream/Charcoal/Oatmeal), Gothic B&W & Sweet Pink-White Stripes |
  | `#91 – #100` | **Crystal & Editorial** | Crystal Rhinestone Studded (Black/Nude), Celestial Starry Silver & Gilded Gold, Burgundy/Emerald/Klein Blue Jewel Tones, Peep Open-Toe (Nude/Black), Footless Dance Tights |

- **Welded-Normal Adaptive PN-Triangle Tessellation (`tessellatePN`)**
  - Selectively refines leg and hip geometry into smooth curved triangles (~50k tris at 4×, with automatic subdivision budgeting for custom uploads) without UV seam cracks or inflating upper-body triangle counts.
- **Physically-Inspired Sheer Nylon Shader & Procedural Pattern Engine**
  - **Procedural Hardware-Mipmapped Weave**: 512×512 seamless interlocking knit normal & pore texture with branch-cut-free cylindrical mapping; knit pores dynamically open under live cloth tension.
  - **Frost & Beer-Lambert Translucency**: Warm skin transmission at normal incidence with smooth grazing-angle darkening, independent leg/foot frost coverage, stretch-clearing frost haze, and silhouette boundary density.
  - **Pearl Sheen & Pinpoint Glints**: Anisotropic Kajiya-Kay nylon specular, directional rim backlight scatter, LOD-locked crisp micro-glints, faceted rhinestone sparkles, and iridescent thin-film shift.
  - **16 Patterns × 6 Cuffs/Illusions × 5 Seams × 3 Foot Cuts**: Mix-and-match fishnets, Chantilly lace cuffs, cable knits, Cuban heels, faux garters, peep-toe cuts, and continuous thigh-high length in real time.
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
| `G` | Toggle the **100-Style Visual Gallery** drawer (`Esc` to close) |
| `[` / `]` | Step to previous / next stocking style |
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
  STOCKING_CATALOG,
  STYLE_CATEGORIES,
  registerPreset,
  registerType,
} from './src/stocking/index.js';

const stockings = new StockingSystem(bodyMesh, {
  preset: 'lace_top_black', // Any of the 100 built-in style IDs (e.g. 'black', 'fishnet_medium_black', 'faux_garter_black')
  type: 'thighHigh',        // 'thighHigh' | 'pantyhose'
  length: 0.85,             // 0 (calf) -> 1 (upper thigh); also adjusts faux-garter / mock thigh-high height
  subdivision: 'auto',      // 'auto' | 1..4
  renderer,
});

const interaction = new StockingInteraction(stockings, {
  camera,
  domElement: renderer.domElement,
  controls,
});

// Access the 100-style catalog or register a custom preset at runtime
console.log(`Loaded ${STOCKING_CATALOG.length} styles across ${STYLE_CATEGORIES.length - 1} categories`);
registerPreset('custom_ruby_lace', {
  label: 'Custom Ruby Lace (22D)',
  color: '#520c1a',
  denier: 22,
  cuffType: 1,
  bandWidth: 0.115,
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
