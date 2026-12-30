# 人体布偶模拟 · Human Puppet Simulation

基于 Three.js 的实时人体布偶模拟。切换待机、行走、力量猫步、小跳、前倾摆动和手部接触，调节体型与弹性，或用跟拍镜头观察动作。还可以试穿 100 款丝袜，拉扯布料、撕开织纹，观察液滴汇流和湿痕。

A real-time human puppet simulator built with Three.js. Switch between six looping motions, adjust body shape and spring response, and follow the character with a moving camera. Try 100 hosiery styles, stretch and tear the fabric, and watch droplets merge and leave wet trails.

**[手部接触](#手部接触) · [Hand contact](#hand-contact) · [动作与镜头](#动作与镜头) · [Motion and camera](#motion-and-camera) · [破洞特写](#织纹和破洞特写) · [Tear detail](#knit-and-tear-detail) · [液体演示](#液滴与湿痕) · [Liquid flow](#liquid-flow) · [中文说明](#中文说明) · [English](#english) · [插件集成](#插件集成示例) · [Plugin usage](#plugin-usage)**

| 待机 · Idle | 行走 · Walk | 力量猫步 · Catwalk | 前倾跟拍 · Sway |
| :---: | :---: | :---: | :---: |
| ![站立待机](docs/images/idle.jpg) | ![侧面步态](docs/images/walk.jpg) | ![力量猫步正面落脚](docs/images/catwalk.jpg) | ![俯拍视角与动态马赛克](docs/images/sway.jpg) |

| 纵向丝光 · Satin sheen | 浇注分流 · Rivulets | 吸收与破口 · Stained knit |
| :---: | :---: | :---: |
| ![白丝近景](docs/images/satin.jpg) | ![翡翠墨沿针列分流](docs/images/jade.jpg) | ![染色布面撕开后的近景](docs/images/ink-tear.jpg) |

| 黑丝侧拉 · Pull | 白丝透光 · Sheer knit | 膝后静态 · At rest |
| :---: | :---: | :---: |
| ![黑丝在大腿外侧拉伸](docs/images/peel.jpg) | ![白丝拉起后透光](docs/images/white-pull.jpg) | ![膝后默认关闭附加褶皱](docs/images/knee.jpg) |
| **勾丝 · Snag** | **撕裂 · Tear** | **分离回缩 · Recoil** |
| ![受力后出现纵向抽丝](docs/images/snag.jpg) | ![沿同列扩展的破口](docs/images/tear.jpg) | ![上下两段向各自方向收缩](docs/images/separation.jpg) |

[查看断开后的背面 · Rear view](docs/images/separation-back.jpg) · [打开样式库全图 · Style gallery](docs/images/gallery.jpg)

## 中文说明

### 快速启动

建议使用 Node.js 22、npm 和支持 WebGL 2 的桌面浏览器。进入仓库根目录运行下列命令，打开终端显示的本地地址。

```bash
npm ci
npm run dev
```

| 任务 | 命令 | 结果 |
| --- | --- | --- |
| 离线体验 | `npm run portable` | 打开 `dist/human-puppet-detail.html` 看破洞特写，`dist/human-puppet-ink.html` 看白丝浇墨，`dist/human-puppet-liquid.html` 看清水滴落，`dist/human-puppet-sim.html` 进入常规版。动作演示见下方，每个 HTML 文件均可独立运行 |
| 部署网站 | `npm run build` | 将整个 `dist/` 放到静态服务器，或用 `npm run preview` 在本地预览 |
| 回归测试 | `npm test` | 验证布面碰撞、撕裂与回弹、预设、液滴汇合、湿痕和脱落 |

离线文件更新后，请重新打开或刷新已有页面。右上角显示当前版本号。若看不到界面，按 `F` 退出净屏。

### 头颈接缝

默认模型保留了短发和面部贴图。颈部用两圈过渡网格连接头和身体，接缝两侧共享位置、法线和骨骼权重。查看接缝时，选 VIEW 07，在「头部动态马赛克」里关闭「启用遮挡」，拖动背景旋转到侧面，再切到前倾摆动检查后颈。网页默认开启遮挡，GLB 文件保留完整头部。

### 手部接触

打开 `dist/human-puppet-contact.html`，或选择顶部「手部接触 · Contact」。6.4 秒的循环动作中，先单手接触，接着双手合压，再松开。拖动「接触进度」会暂停在当前姿势。约三分之一处可观察左右受力差异，约八分之五处可查看双侧挤压。拖动背景旋转视角，点击「继续」播放。

| 单侧接触 · First contact | 双侧受压 · Compression | 松手 · Release |
| :---: | :---: | :---: |
| ![单手先接触](docs/images/contact-first.jpg) | ![双手合压](docs/images/contact-hold.jpg) | ![松开后回弹](docs/images/contact-release.jpg) |

求解器用掌根、指节和指端估计接触深度，分别计算两侧位移和相互挤压。前倾时还会检测肩膀到手肘的上臂内侧，接触后外缘向内压，离开后逐渐回弹。皮肤、衣料和包边共用八组局部变形。改变胸部大小后，网页会调整手腕目标并重新求解肘部角度。单独播放 GLB 时使用默认体型的烘焙动作。每根手指都有三节独立蒙皮骨骼，拇指单独做对掌。网页会按每根手指与衣料表面的距离调整屈伸，再用手臂逆向运动学修正残余穿插。手指有转速限制，松开时逐渐放松。接触使用局部投影，极端体型或姿势下仍可能出现间隙或穿插。

### 动作与镜头

**力量猫步**　打开 `dist/human-puppet-catwalk.html`，或从动作菜单选择「力量猫步 · Catwalk」。默认每分钟 125 步，左右各一步用时 0.96 秒。切到 0.5×，从正面看左脚承重时左髋抬高、左肩下沉，腰背侧弯让头部保持稳定。换脚后左右对调。从侧面看前腿伸展、着地缓冲和后脚蹬离。摆臂换向时，肩膀先转，手肘、手腕和指尖依次跟上。走路与猫步切换时保留当前支撑脚。动作原地循环，使用内置角色的平底脚型。

**行走**　打开 `dist/human-puppet-walk.html` 或选择 VIEW 06 和「原地行走」。切到 0.5×，拖动背景从侧面观察脚跟着地、重心移到前脚掌、脚趾弯曲蹬离。正面可以看到骨盆与肩带反向转动，肘、腕和手指稍后跟上。步态在制作动作时按两段腿骨和脚底网格求解，播放时原地循环，地面保持水平。

打开 `dist/human-puppet-sway.html`，或在本地地址后加 `?view=7&motion=Sway`。按 **F** 隐藏界面。16 秒循环中，角色前倾、移重和转肩，镜头正面俯拍，随动作推近和拉远，末段放慢。竖屏 9∶16 最接近预设构图。

选 0.25× 慢放，观察约 2 秒、7 秒和 12 秒时的换边。上臂向内靠近时，受力一侧先向内移动，接触后将一部分位移传给另一侧。约 8 秒时双臂放开，中间的接触线回到原位。两侧同时受压时，形变更多分配到高度和厚度。求解器保持两个椭球代理各自的体积，网格表面的实际体积仍为近似值。

**柔软度**　在「体型与动态 → 胸部」调节柔软度（0%–100%，默认 68%）。前倾时数值越大，下垂和前移越明显，松开后回弹也更慢。两侧分别响应上臂和手掌的压力。支撑控制承托强度，阻尼控制余振衰减。可以在 7 秒处暂停，对比 0% 和 100%，再慢放到 8 秒观察松开过程。柔软度设为 0% 仍保留基础碰撞。默认角色穿深蓝色分体装，保留浅蓝包边和宽肩带。腰腹使用原有皮肤材质。

**逐帧查看**　打开 `dist/human-puppet-frame.html` 会暂停在 9.37 秒。也可以在前倾摆动中拖动进度条，聚焦滑块后用左右方向键逐帧查看。按「继续」恢复播放。

**内缘接触**　左右内缘各有独立的蒙皮权重和闭合形变（`Medial_L`、`Medial_R` 和 `Close_L`、`Close_R`）。两边向同一个随受力移动的平面靠拢，各自保留上下和前后位移。默认体型下，可对照 8.00 秒松开与 9.37 秒受压的状态。回归测试每秒采样 60 帧，直接检查蒙皮后两排内缘顶点的横向间距和是否越过接触面。

| 想看什么 | 操作 |
| --- | --- |
| 全身步态与落地 | 打开 `human-puppet-motion.html` 或选 VIEW 06，在顶部选择站立待机、原地行走、力量猫步或原地小跳 |
| 胸部与臀部动态 | 在「体型与动态」分别调整大小（65%–145%）、幅度、支撑和阻尼。幅度降到 0 可关闭该部位的回弹。点「恢复默认」重置两组参数 |
| 检查局部变形 | 打开 `human-puppet-upper.html` 或选 VIEW 07，拖动背景绕到侧面或背面。可暂停后调大小，或选 0.5×、0.25× 慢放。暂停只冻结角色与跟拍镜头，丝袜交互仍然可用 |
| 切换跟拍 | 选「前倾摆动」或 VIEW 08 开启跟拍。选 VIEW 06 或 07 保持当前动作并恢复自由镜头 |
| 调整遮挡 | 右上角「头部动态马赛克」控制开关、轮廓外扩和横向格数。遮罩在网页渲染时逐帧采样，净屏时也会保留。单独打开 GLB 时不包含遮罩 |

内置角色有 59 根骨骼和 6 个循环动作。皮肤、衣料与包边各自使用独立的 PBR 材质，接缝共享蒙皮权重。衣物与身体连在同一表面。四根局部骨骼根据躯干和骨盆的加速度计算回弹。GLB 内保存默认回弹轨道，网页加载后用实时求解替换。自定义模型可播放自带动作，体型、跟拍和遮罩需要对应的骨骼标记。

### 织纹和破洞特写

打开 `human-puppet-detail.html`，或给本地演示页加上 `?preset=white&detail=1&view=4`。这个入口在默认模型上预设了几处破洞，方便直接观察。按 `F` 隐藏界面，拖动背景看丝光随角度变化，按 `R` 修复后再按 `2` 自己撕开。

| 白丝与松脱的针列 | 黑丝残线 | 湿布侧拉 |
| :---: | :---: | :---: |
| ![白丝洞缘与残丝](docs/images/knit-white.jpg) | ![黑丝近景](docs/images/knit-black.jpg) | ![湿布移开时染印留在皮肤上](docs/images/knit-pull.jpg) |

- `#06` 白丝默认使用「珍珠柔光」。在「摄影棚与显示」中切换布光，在「珠光与闪点」里调节「纵向丝光」。
- 「实时布料与撕破交互」里的「破洞残丝强度」调节小破口上的横丝和断头，范围 0–1.5，默认 1。使用 `stockings.setParams({ fray: 0 })` 可关闭这些残丝。它们由着色器绘制，跟随布面变形，不单独承力。整圈断开后上下两段之间不会留下连线。
- 先浇翡翠墨，等布面吸收后按 `2` 撕开，再按 `1` 从洞边提拉。布面染色随织物移动，开洞时留下的浅印固定在皮肤上并逐渐变淡。效果按破口内的已吸收量估算。按 `C` 同时清除液体和染印，`R` 只修复布料。

### 液滴与湿痕

**白丝浇墨**　打开离线版 `human-puppet-ink.html` 或在本地演示页地址后加 `?preset=white&liquid=jade&rain=1&view=1`。按 `L` 停浇，观察深色亮面逐渐流走，留下能透出织纹的绿色湿痕。按 `C` 清空，选「翡翠墨」后按住布面定点浇注，横向拖动可铺开多股细流。按 `2` 在湿痕上撕开，破口中心会排掉染液。

**丝光**　选 `#06` 经典丝光白丝，在空白处拖动旋转镜头，观察沿腿部移动的柔亮光带。展开「珠光与闪点」调整「纵向丝光」，或调用 `stockings.setParams({ satin: 0.95 })`。`#01` 雾面黑丝保留较弱的丝光。膝后附加褶皱默认关闭。

| 固定吸收 50%，调整粘稠度 | 固定粘稠度 50%，调整吸收 |
| :---: | :---: |
| ![粘稠度 10%、50%、90%](docs/images/ink-viscosity.jpg) | ![吸收 0%、50%、100%](docs/images/ink-absorption.jpg) |

两组图都浇注约 1.32 秒，停浇 0.35 秒后截图。粘稠度越高，液体流得越慢。吸收越高，表面积液越快浸入纱线。两个滑块均为相对值，范围 0–100。设 `stockings.liquid.options.absorption = 0` 可关闭新的吸收，已有湿痕会继续消退。清水、深红和乳白仍使用小液滴，吸收控制水珠沿途缩小和湿痕深浅。

翡翠墨在每条腿的 256 × 512 柱面网格上分开记录表面液膜与织物染色。染痕随布料变形，流动方向按直立腿部近似。破口中心排液，未计算穿过破口后的三维飞溅或皮肤上的二次流动。

**小液滴**

| 清水 · Water | 深红 · Red dye | 乳白 · Milky fluid |
| :---: | :---: | :---: |
| ![清水反光和微距湿痕](docs/images/water.jpg) | ![红色液滴接近破口](docs/images/red.jpg) | ![乳白液滴连续流下](docs/images/milk.jpg) |

1. 按 `4` 或点击「滴液 DROP」。在底部选清水、深红或乳白。点击丝袜放一滴，按住持续添加，拖动沿途洒落。用「VIEW 05 · 液滴微距」查看反光和湿痕。
2. 按 `L` 开关上方滴落。默认从画面右腿上方开始，点另一个位置可切换到对应腿和方向。切换颜色只影响新滴入的液体。
3. 切回 `1`，拉起沾有水珠的布面再松手。水珠随网格移动，大幅回弹时部分水珠会脱落。按 `2` 在水珠下方撕开破口，观察它滑到缺口后掉落。
4. 按 `C` 清空液体并停止滴落，按 `R` 单独修复破洞。右侧「液滴与湿痕」可调新液滴大小、流速、每秒滴数和湿痕消退时间。

**实时调整粘稠度**　按 `4` 后拖动底部「粘稠度」滑块，或展开右侧「液滴与湿痕」。两处同步，范围为 0%–100%。50% 保留原始设置，向左滑动时水珠流得更快，向右滑动时液体更稠，湿痕更集中，回弹时更容易出现拉丝。四种液体共用此设置，调整会即时影响布面上已有的水珠。按 `C` 清空液体会保留当前粘稠度。

![相同起点和液滴大小下的 10%、50%、90% 粘稠度对比](docs/images/viscosity.jpg)

插件使用 `stockings.liquid.options.viscosity = 80` 设置相对粘稠度。数值用于调节模拟效果，不对应物理单位。

「新液滴大小」为相对倍率。默认值 `1.0` 使用细小水珠，设为 `0.5` 可让小液滴附着在布面，再在同一位置补滴使其下滑。连续滴在同一点时，汇合后的液滴有大小上限，多余液体会加深湿痕。

在演示页地址后加 `?view=4&liquid=water&rain=1` 可直接进入清水微距。将 `water` 换成 `red` 或 `milk` 可改用深红或乳白液体。插件中设置 `interaction.mode = 'liquid'` 即可启用，使用 `stockings.liquid.options` 调参，调用 `stockings.liquid.clear()` 清空。

![液滴跟随侧拉的布料](docs/images/wet-pull.jpg)

小液滴使用表面粒子近似，在变形三角面上计算重力切向分量。相同液体接触后可汇合，两条腿的湿痕分开记录。最多同时模拟 96 滴。默认适配直立腿部，离开布面的液滴只做短时自由落体，未模拟地面积水、飞溅或不同液体的混合。

### 从轻拉到完全断开

1. **看透光和回弹**　按 `G` 选择 `#01` 经典雾面黑丝或 `#06` 经典丝光白丝。按 `1`，从大腿外侧轻轻向外拖动，松开后观察布料贴回腿面。
2. **看勾丝和破口**　先按住 `Shift`，再从正面拖动。默认撕裂距离为腿长的 24.5%，达到该距离的 55% 时开始勾丝。继续拉到阈值，主破口张开。空间足够时，同一针列约 110 毫秒后出现第二道窄口。将「抽丝裂口长度」调到 0.6 以下可关闭第二道破口。
3. **检查彻底断开**　按 `2`，在膝盖附近反复点击同一破口。破口足够大时，上段朝袜口、下段朝脚踝收缩。拖动空白处转到背面，按 `W` 查看断口，再按 `1` 分别拉动两段。按 `R` 恢复整片布面。
4. **调整膝后质感**　打开右侧「编织与褶皱 → 膝后褶皱」。所有内置款式默认设为 0，切换款式时恢复默认值。脚踝、拉扯和按压褶皱独立调节。

![样式库的蕾丝筛选与右侧参数面板](docs/images/gallery.jpg)

### 模拟范围

- 小洞由绑定空间的着色器遮罩表现，局部布料网格负责形变。侧拉和回弹时，极坐标碰撞与局部皮肤切平面共同限制布面位置。
- 足部以上、裆部以下的破口按局部腿围与破口尺寸判断是否环断。断开后，上下边缘分别用约 0.32 秒和 0.39 秒回缩，断口不再传递拉力。回缩结束后移除缺口内的绘制索引，原人物网格可恢复。
- 内置模型单独校准了肤色与粗糙度。自定义模型沿用原材质，建议优先使用资源内嵌的 GLB。若自动识别有误，请在「模型与穿袜目标」中手动选择身体网格，并检查正反面和膝踝贴合。

### 核心特性

- **100 款精选丝袜样式库（10 大分类 × 10 款）**
  - 内置可视化侧边样式画廊（支持关键词实时检索、分类筛选、色卡/织纹缩略图预览、随机切换与快捷键 `[` / `]` 翻款），所有款式均由 GPU 程序化实时渲染，无需外部贴图。

  | 编号范围 | 分类 | 代表款式 |
  | --- | --- | --- |
  | `#01 – #10` | **经典透肤** | 8D 空气极薄、15D 巴黎连裤、25D 经典雾面黑丝、50D 天鹅绒、80D 显瘦哑光、丝光白丝、奶白丝、光腿肉丝、炭灰丝、深咖丝 |
  | `#11 – #20` | **油亮珠光** | 15D 水光油亮黑丝、50D 漆光液态黑丝、冰丝油亮白/肉/灰/咖、香槟流沙、银线卢勒克斯、玫瑰金细闪、午夜蓝油亮 |
  | `#21 – #30` | **渔网镂空** | 中网/极细密网/欧美大网黑渔网、纯白/暗红渔网、蕾丝袜口渔网、后缝渔网、六角蜂巢黑网/星银网、黑金双色网 |
  | `#31 – #40` | **蕾丝洛丽塔** | 法式宽边花瓣蕾丝袜口（黑/白/肉/酒红）、全腿玫瑰藤蔓蕾丝（黑/白/樱粉）、缎面蝴蝶结袜口、哥特暗黑十字架蕾丝 |
  | `#41 – #50` | **复古后缝** | 1950s 经典后缝线、法式古巴跟+后缝（黑/肉黑）、绯红/鎏金后缝、波点串珠后缝、蕾丝古巴跟、外侧燕尾竖条 |
  | `#51 – #60` | **提花波点** | 法式微波点/复古大波点/瑞士白波点、黑/红/粉爱心提花、显瘦竖条纹、英伦菱格、人字鱼骨纹、法式千鸟格 |
  | `#61 – #70` | **假吊带拼接** | 单带/双带/纯白/黑红/渔网假吊带连裤袜、黑/炭灰/横条纹上下拼接假过膝（长度滑杆实时调节拼接线）、交叉绑带 |
  | `#71 – #80` | **渐变幻彩** | 墨黑烟灰、奶白樱粉、暗黑酒红、魅紫午夜、青碧人鱼、日落珊瑚渐变，极光贝母、黑曜极光、赛博镭射、人鱼姬偏光 |
  | `#81 – #90` | **学院JK针织** | JK 双杠/三杠过膝与及膝袜（黑/白/藏青/黑红）、烟灰竖坑条、立体麻花针织（奶油白/炭灰/燕麦）、黑白/粉白横条纹 |
  | `#91 – #100` | **星钻礼服彩丝** | 满钻水钻黑丝/红毯肉丝、星空银星/鎏金星芒、勃艮第/祖母绿/克莱因宝蓝彩丝、鱼嘴露趾（肉/黑）、九分无袜头踩脚丝 |

- **法线焊接自适应 PN-Triangle 曲面细分（`tessellatePN`）**
  - 仅对腿部与胯部网格进行三次曲面细分（自动按原始面数预算安全倍率，默认约 5 万面），在保持上半身低面数的同时消除腿部轮廓折角与 UV 接缝裂口。
- **物理光学丝袜着色器与程序化织纹引擎**
  - **程序化硬件 Mipmap 编织贴图**  512×512 无缝互锁针织法线与孔隙贴图，双分支柱面采样消除 `-π/+π` 接缝，拉扯拉伸时织孔动态撑开变透。
  - **雾面与透肤（Frost & Beer-Lambert）**  正面自然透出暖肤色、边缘随视角平滑变浓，支持腿部/足部独立雾面覆盖、拉伸清除雾面以及边缘轮廓浓度控制。
  - **珠光与微闪点（Pearl & Glints）**  各向异性纤维丝光（Kajiya-Kay）+ 定向背光轮廓散射 + LOD 锁定像素级微闪点 + 水钻折射星芒与极光薄膜干涉偏光。
  - **16 种织纹 × 6 种袜口/拼接 × 5 种缝线 × 3 种足部剪裁**  支持自由混搭渔网、蜂巢、波点、花瓣蕾丝、麻花针织、古巴跟、假吊带、鱼嘴露趾与无级长度调节。
- **局部弹性布料拉扯（`StockingCloth`）**
  - 测地线内凹悬链线弹性膜 + XPBD 局部松弛 + O(1) 极坐标腿面碰撞，严格局部化受力（不连带拉动对侧、膝盖小腿或袜口）。
  - `BackSide` + `FrontSide` 两遍双面半透明渲染，松手后弹性回弹贴肤。
- **连续弹性撕裂与大孔洞合并**
  - **三阶段连续拉扯**  0%–55% 弹性拉扯无损回弹，55%–99% 沿针列逐渐出现勾丝（预撕裂），≥100% 从中心弹射向外崩开（阻尼过冲弹簧 + 同列错峰破口）。
  - **贴洞撑大与薄桥级联合并**  在已有破洞边缘拉扯时，破洞随局部张力实时拉宽，相邻多个破洞间丝膜变窄并再次受拉时，自动崩断隔膜级联合并为更大的光顺紧绷大孔洞。
- **自定义人物模型上传 & 腿部自动识别**
  - 支持点击上传或直接拖拽本地 **`.glb / .gltf / .vrm / .fbx / .obj`** 模型（内置离线 Draco 与 Meshopt 解码器）。
  - 兼容主流骨骼命名（Blender / Rigify / Auto-Rig Pro / Mixamo / VRM / Unity / UE / MMD），无骨骼模型自动启用几何裆部间隙与腿部包络识别，并支持一键切换目标网格与 180° 转身。
- **腰部以下镜头约束**
  - 按加载模型的实际腰线高度动态约束平移目标、俯仰极角与最远缩放距离，在 VIEW 01–05 聚焦腿部与丝袜细节。

### 交互与快捷键

| 操作 / 按键 | 功能说明 |
| --- | --- |
| 左键拖动丝袜 | 按当前模式执行 **拉扯（PULL）** / **撕破（TEAR）** / **按压（PRESS）** |
| 左键空白处 / 右键 / 滚轮 | 旋转视角 / 平移 / 缩放（VIEW 01–05 限制在腰部以下，VIEW 08 自动跟随） |
| 拖入模型文件 | 直接加载本地 `.glb / .gltf / .vrm / .fbx / .obj` 并自动套上丝袜 |
| `G` | 打开 / 关闭 **100 款丝袜样式库** 侧边画廊（`Esc` 关闭） |
| `[` / `]` | 切换到上一款 / 下一款丝袜样式 |
| `1` / `2` / `3` / `4` | 切换拉扯、撕破、按压、滴液 |
| `L` / `C` | 开关上方滴落 / 清空液体 |
| `Shift` + 左键拖动 | 在拉扯模式向镜头提拉 |
| `F` | 切换净屏，适合截图和录屏 |
| `R` | 清除勾丝、破洞和断口，恢复网格 |
| `W` | 开关实时形变线框叠加 |
| `H` | 显示 / 隐藏左上角操作提示 |

### 插件集成示例

将插件接入现有 Three.js 场景时，先把身体网格 `bodyMesh` 加入场景。示例复用已有的相机、渲染器和轨道控制器。

```js
import {
  StockingSystem,
  StockingInteraction,
  STOCKING_CATALOG,
  STYLE_CATEGORIES,
  registerPreset,
} from './src/stocking/index.js';

const stockings = new StockingSystem(bodyMesh, {
  preset: 'lace_top_black', // 支持全部 100 款内置样式 ID（如 'black' | 'fishnet_medium_black' | 'faux_garter_black' 等）
  keepCut: true,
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

// 在渲染循环中调用，dt 和 elapsed 均以秒为单位
interaction.update(dt);
stockings.update(dt, elapsed);
```

用 `stockings.setParams({ kneeWrinkle: 0 })` 调整膝后褶皱。传入 `keepCut: true` 可保留初始化时指定的袜型和长度。卸载前依次调用 `interaction.dispose()` 和 `stockings.dispose()`。

### 目录结构

```text
├── index.html                    # 演示页面、交互 HUD 与 100 款样式画廊
├── src/
│   ├── main.js                   # 演示摄影棚、多格式上传与参数面板
│   ├── motion.js                 # 循环播放、变速与动作混合
│   ├── secondaryMotion.js        # 体型与弹性骨骼
│   ├── chestContact.js           # 手部接触与双侧挤压
│   ├── upperArmContact.js        # 上臂接触、侧压与释放
│   ├── armReach.js               # 肩肘逆运动学
│   ├── palmSurface.js            # 掌面与衣料间距采样
│   ├── headMosaic.js             # 头部二维马赛克
│   ├── followShot.js             # 俯拍镜头轨迹
│   ├── styleBrowser.js           # 100 款丝袜样式库搜索、分类与实时预览卡片
│   └── stocking/                 # 可复用丝袜插件核心模块
│       ├── index.js              # 统一导出入口
│       ├── StockingSystem.js     # 腿部识别、材质控制、破洞与合并系统
│       ├── StockingCloth.js      # 局部测地线弹性膜 + XPBD 碰撞解算器
│       ├── StockingLiquid.js     # 液滴流动、汇合与脱离
│       ├── DyeFilm.js            # 浇注、布面分流、吸收与染色扩散
│       ├── LiquidSurface.js      # 变形网格采样与接缝定位
│       ├── LiquidRender.js       # 实例化水珠与湿痕纹理
│       ├── StockingInteraction.js # 鼠标拉扯 / 勾丝 / 撕破 / 按压控制器
│       ├── shaders.js            # 丝袜光学、16种程序化织纹与皮肤同步形变 GLSL
│       ├── textures.js           # 程序化针织编织与褶皱法线贴图
│       ├── tessellate.js         # 法线焊接自适应 PN-Triangle 曲面细分
│       ├── catalog.js            # 100 款精选丝袜样式数据与 10 大分类定义
│       └── presets.js            # 预设映射与运行时扩展注册表
├── public/
│   ├── draco/                    # 离线 Draco 解码器
│   └── models/                   # 默认演示模型
├── docs/images/                  # 演示截图
├── tests/motion.test.js          # 蒙皮、动作和二次运动回归测试
├── tests/liquid.test.js          # 液体回归测试
├── tests/nylon.test.js           # 布料与材质回归测试
└── scripts/
    ├── portable.mjs              # 单文件离线打包
    ├── sanitize-check.ps1        # Windows 隐私与脱敏校验脚本
    └── sanitize-check.sh         # macOS / Linux 隐私与脱敏校验脚本
```

### 提交规范

提交标题须在同一行写明中文和英文摘要。正文如有也须双语。推送前检查每条新提交。

```text
修复侧拉时的布料穿模 | Fix cloth clipping during lateral pulls
```

### 发布前脱敏校验

先运行 `npm run portable`，将准备提交的文件加入 Git 暂存区，再按平台运行检查。确认源码、截图和离线包均不含本机路径或个人信息。

```powershell
# Windows (PowerShell)
powershell -ExecutionPolicy Bypass -File .\scripts\sanitize-check.ps1 -BinaryPath .\dist\human-puppet-sim.html
```

```bash
# macOS / Linux
bash scripts/sanitize-check.sh dist/human-puppet-sim.html
```

---

## English

### Quick Start

Use Node.js 22, npm and a desktop browser with WebGL 2. Run these commands from the project root and open the local URL printed by Vite.

```bash
npm ci
npm run dev
```

| Task | Command | Result |
| --- | --- | --- |
| Offline demo | `npm run portable` | Open `dist/human-puppet-detail.html` for the tear close-up, `dist/human-puppet-ink.html` for the jade pour, `dist/human-puppet-liquid.html` for water or `dist/human-puppet-sim.html` for the standard demo. Each runs offline. |
| Static site | `npm run build` | Serve the entire `dist/` directory. Run `npm run preview` for a local check. |
| Regression tests | `npm test` | Check cloth contact, recoil, tearing, presets, drop merging, drying and detachment. |

Reload an open offline demo after replacing the file. The upper-right panel shows the version. Press `F` to restore hidden controls.

### Head and neck

The default model retains the bob and facial texture. Two rings of triangles bridge the head and torso. Positions, normals and skin weights match across the material boundary. To inspect the join, choose VIEW 07, switch off 启用遮挡 under 头部动态马赛克 and drag the background to orbit. Check the nape during Sway. The browser enables masking by default. The GLB contains the complete head.

### Hand contact

Open `dist/human-puppet-contact.html` or select **Contact** in the motion menu. Drag the timeline to freeze the 6.4-second loop. Inspect one-sided contact about a third of the way through and bilateral compression near the five-eighths mark. Orbit by dragging the background and press 继续 to resume.

The solver samples the heel of the palm, knuckles and fingers. The two sides react separately and compress against each other. During Sway, contact along the inner upper arm compresses the outer edge and eases off as the arm moves away. Skin, fabric and trim share eight local morph targets. The browser retargets wrists and elbows for the current body shape. Standalone GLB players use the baked default pose sequence. Each digit has three independently skinned joints. The thumb has its own opposition track. The browser adjusts flexion per finger using the projected garment surface, limits rotation speed and corrects residual overlap with arm IK. Extreme proportions or poses can still leave gaps or intersections.

### Motion and camera

**Power catwalk**　Open `dist/human-puppet-catwalk.html` or select **力量猫步 · Catwalk**. The in-place loop takes 0.96 seconds for two steps at 125 steps per minute. At 0.5× speed, watch the left hip rise and the left shoulder drop as the left foot takes the weight. The waist bends to keep the head steady. The pattern reverses on the next step. From the side, watch the leading leg extend, cushion the landing and push off. The shoulders reverse first, followed by the elbows, wrists and fingertips. Switching between Walk and Catwalk preserves the supporting foot. Both use the character’s flat feet.

**Walking**　Open `dist/human-puppet-walk.html` or select VIEW 06 and Walk. At 0.5× speed, orbit to the side to watch heel strike, weight transfer and toe-off. From the front, watch the pelvis and shoulders counter-rotate as the elbows, wrists and fingers follow. The baked gait uses two-link leg IK and the sole mesh for an in-place loop on level ground.

Open `dist/human-puppet-sway.html` or append `?view=7&motion=Sway` to the local URL. Press **F** for a clean view. The 16-second loop follows a forward lean, weight shifts and shoulder turns from a high front angle. The camera pushes in and pulls back before the movement slows. Use a 9∶16 portrait window for the intended framing.

At 0.25× speed, watch the pressure change sides near 2, 7 and 12 seconds. As one arm comes in, the near side shifts inward and moves its neighbour after contact. Both arms release around 8 seconds and the centre line returns. When both sides are constrained, more of the displacement goes into height and depth. The two ellipsoid proxies preserve their individual volumes. The skinned surface approximates that response.

**Softness**　Open 体型与动态 → 胸部 and adjust 柔软度 from 0% to 100% (default 68%). Higher values increase downward and forward travel during a lean and slow the return after release. Each side responds separately to arm and palm pressure. Support resists movement, while damping controls how quickly oscillations fade. Pause at 7 seconds to compare the two extremes, then play through 8 seconds in slow motion. Basic collisions remain active at 0%. The default character wears the original navy two-piece with light blue trim and wide straps. The exposed waist uses the original skin material.

**Frame inspection**　Open `dist/human-puppet-frame.html` to pause at 9.37 seconds. Drag the Sway timeline to pause, then use the arrow keys while the slider has focus to step one frame at a time. Press 继续 to resume.

**Inner contact**　Each side has its own skin weights and closure target (`Medial_L`, `Medial_R`, `Close_L`, `Close_R`). Both sides approach a moving plane while retaining independent vertical and depth motion. Compare release at 8.00 s with compression at 9.37 s at the default size. A regression test samples the skinned inner ridges at 60 fps and checks that they close, release and stay on their own sides of the plane.

| Goal | Control |
| --- | --- |
| Check gait and landing | Open `human-puppet-motion.html` or VIEW 06. Select Idle, Walk, Catwalk or Jump. All clips loop in place. |
| Adjust shape and motion | Under 体型与动态, set size (65%–145%), strength, support and damping independently for the chest and glutes. Zero strength disables the selected response. 恢复默认 resets both groups. |
| Inspect deformation | Open `human-puppet-upper.html` or VIEW 07 and orbit to the side or back. Pause to edit size or use 0.5× and 0.25× playback. Pausing freezes the character and follow camera while keeping the fabric interactive. |
| Switch cameras | Sway or VIEW 08 starts the follow shot. VIEW 06 and 07 restore manual control while keeping the current clip. |
| Adjust head masking | Open 头部动态马赛克 in the inspector to adjust coverage and grid width. The browser samples a moving screen-space mosaic even in clean view. A standalone GLB viewer will show the unmasked model. |

The character uses 59 joints and six looping clips. Skin, fabric and piping have separate PBR materials and matching weights along shared seams. The garment forms part of the body surface. Four secondary joints respond to chest and pelvis acceleration. The browser replaces their baked GLB tracks with live simulation. Uploaded models can play their own clips. Shape controls, the follow camera and the mask depend on the bundled rig metadata.

### Knit and tear detail

Open `human-puppet-detail.html` or append `?preset=white&detail=1&view=4` to the local URL. The detail demo opens with sample tears on the bundled model. Press `F` to hide controls, orbit to see the sheen and press `R` to repair the sample. [White close-up](docs/images/knit-white.jpg) · [Black close-up](docs/images/knit-black.jpg) · [Wet pull](docs/images/knit-pull.jpg)

Style `#06` starts under the Pearl studio lights (珍珠柔光). Adjust 破洞残丝强度 from 0 to 1.5 to change loose filaments around openings. The default is 1. Set `stockings.setParams({ fray: 0 })` to hide them. The shader follows the knit as it deforms. These visual strands carry no load and never span a full break.

Let jade ink soak in, press `2` to tear a stained area and press `1` to lift its edge. The fabric stain moves with the knit. A fading imprint stays on the skin, estimated from absorbed pigment at rupture. Press `C` to clear both the liquid and the imprint. Press `R` to repair the fabric alone.

### Liquid flow

**Jade ink on sheer white** — Open the ink demo or append `?preset=white&liquid=jade&rain=1&view=1` to the local URL. Press `L` to stop pouring. The glossy film drains away, leaving the knit visible through the stain. Press `C` to clear. In Drop mode, hold to pour and drag sideways for multiple rivulets. Press `2` to tear the stained fabric.

**Sheen** — Orbit around style `#06` and adjust 纵向丝光 under 珠光与闪点, or call `stockings.setParams({ satin: 0.95 })`. Style `#01` keeps a softer matte finish. Extra knee wrinkles remain off by default.

Compare [viscosity at 10, 50 and 90%](docs/images/ink-viscosity.jpg) and [absorption at 0, 50 and 100%](docs/images/ink-absorption.jpg). Each shot follows a 1.32 s pour and a 0.35 s pause. The other slider stays at 50%. Higher absorption transfers more liquid into the fibers. Set `stockings.liquid.options.absorption = 0` to stop new uptake. Existing stains continue to fade. For the three bead types, absorption controls trail strength and volume loss during sliding.

Jade ink stores moving film and absorbed color separately on a 256 × 512 cylindrical grid per leg. Stains follow the deforming fabric. Downhill flow assumes upright legs. Tear centers drain the film without simulating secondary splashes or flow on the skin.

**Small drops**

[Water close-up](docs/images/water.jpg) · [Red dye](docs/images/red.jpg) · [Milky fluid](docs/images/milk.jpg) · [Pulled fabric](docs/images/wet-pull.jpg)

Press `4` and select a liquid in the bottom toolbar. Click the fabric to add a drop, hold to keep feeding it or drag to scatter drops. Use View 05 for a close-up. Press `L` for overhead flow near the last placement. Switch to `1` to pull the wet fabric or `2` to open a tear beneath a drop. Press `C` to clear liquid and stop the emitter. Press `R` to repair tears separately. The liquid panel (液滴与湿痕) controls size, speed, emission rate and drying time.

**Live viscosity** — Use the bottom slider in Drop mode or the synchronized liquid panel control. The relative scale runs from 0 to 100, with 50 matching the original response. Lower values flow faster. Higher values leave a denser trail and sustain a filament on recoil. The setting applies to all four liquid types and existing surface drops. Clearing the liquid preserves the setting. Use `stockings.liquid.options.viscosity = 80` in code. [Compare 10%, 50% and 90%](docs/images/viscosity.jpg).

The size control is a multiplier for new drops. Start at `1.0` for small running beads or `0.5` for pinned droplets. Feed the same spot to start a run. Merged drops have a size limit and excess liquid strengthens the wet trail.

Append `?view=4&liquid=water&rain=1` to the demo URL for a running close-up. Liquid IDs are `water`, `red`, `milk` and `jade`. For plugin use, set `interaction.mode = 'liquid'`, adjust `stockings.liquid.options` or call `stockings.liquid.clear()`. The usual system update advances the liquid.

The bead solver projects gravity onto the deformed surface and tracks up to 96 drops on upright legs. Like liquids merge and each leg has an independent wet film. Released drops follow a short ballistic path. Ground pooling, impact splashes and mixing across different liquid types are outside the simulation.

### From a light pull to a full break

1. Press `G` and pick `#01` or `#06`. Press `1` and drag outward from the side of the thigh. Release to see the fabric settle.
2. Hold `Shift` before dragging from the front to lift toward the camera. A snag begins at 55% of the tear distance, which defaults to 24.5% of leg length. At the threshold the first opening springs apart. Where space permits, a second slit follows on the same wale about 110 ms later. Set run length below 0.6 to disable it.
3. Press `2` and click the same opening near the knee repeatedly. Once the knit separates, the upper edge retracts toward the cuff and the lower edge toward the ankle. Orbit to the [rear](docs/images/separation-back.jpg), inspect the wireframe with `W`, then press `1` to pull each section independently. Press `R` to restore the fabric.
4. The knee fold control (`编织与褶皱 → 膝后褶皱`) defaults to zero on all built-in styles. Selecting a style resets it. Ankle and interaction folds have separate controls.

### Simulation scope

Small holes use a bind-space shader mask over a deformable mesh. Polar collision and local skin planes constrain oblique pulls and recoil. Between foot and crotch, large openings can trigger full separation based on local circumference and hole size. The two edges retract over 0.32 and 0.39 seconds. Forces cannot cross the gap. Once the edges settle, the solver trims the draw indices inside the gap.

The demo model has calibrated skin color and roughness. Uploaded characters keep their materials. Prefer a self-contained GLB. If detection picks the wrong mesh, select the body manually and check both sides of the knees and ankles.

### Key Features

- **100 Curated Hosiery Styles (10 Categories × 10 Styles)**
  - Includes a searchable, categorized visual **Style Gallery Drawer** (`G` to toggle, `[` / `]` to step through styles, plus live procedural CSS swatch thumbnails and randomizer). All 100 styles are rendered 100% procedurally on the GPU without external textures.

  | Range | Category | Representative Styles |
  | --- | --- | --- |
  | `#01 – #10` | **Classic Sheer** | 8D Ultra-Sheer Air Black, 15D Parisian Tights, 25D Classic Matte Black, 50D Velvet, 80D Opaque, Classic Silk White, Milky Ivory, Natural Nude, Charcoal Grey, Espresso Mocha |
  | `#11 – #20` | **Oil-Shine & Gloss** | 15D Oil-Shine Black, 50D Liquid Wet-Look Black, High-Gloss Ice White/Nude/Grey/Mocha, Champagne Shimmer, Silver Lurex, Rose-Gold Glint, Midnight Navy Gloss |
  | `#21 – #30` | **Fishnet & Net** | Medium / Micro-Mesh / Wide Fence-Net Black, White & Crimson Fishnet, Lace-Top Fishnet, Back-Seam Fishnet, Black & Silver Honeycomb Hex-Net, Black & Gold Lurex Net |
  | `#31 – #40` | **Lace & Lolita** | French Chantilly Scalloped Lace-Top (Black/Bridal White/Nude/Wine), Full-Leg Botanical Floral Lace (Black/White/Sakura), Satin-Bow Cuff, Gothic Cross Filigree Lace |
  | `#41 – #50` | **Vintage Seam** | 1950s Classic Back-Seam, Parisian Cuban Heel + Back-Seam (Black/Nude-Black), Scarlet & Gold Seams, Dotted Seam, Lace-Top Cuban Heel, Tuxedo Outer Side-Stripe |
  | `#51 – #60` | **Jacquard & Dots** | Parisian Micro & Retro Jumbo Polka Dots, Swiss White Dots, Black/Crimson/Pink Micro-Hearts, Slimming Pinstripe, British Argyle, Herringbone Chevron, Houndstooth |
  | `#61 – #70` | **Faux Garter** | Single-Strap / Double-Strap / White / Crimson / Fishnet Suspender Tights, Mock Thigh-High Illusion Tights (adjustable height via Length slider), Criss-Cross Spiral Ribbon |
  | `#71 – #80` | **Ombré & Aurora** | Black-Smoke, White-Sakura, Black-Burgundy, Violet-Midnight, Mermaid Teal, Sunset Coral Ombré. Aurora Pearl, Obsidian Aurora, Cyber Holographic & Mermaid Iridescence |
  | `#81 – #90` | **JK & Cable Knit** | JK Twin- & Triple-Stripe Over-Knee/Knee-Highs, Preppy Grey Ribbed Knit, 3D Sculptural Cable-Knit (Cream/Charcoal/Oatmeal), Gothic B&W & Sweet Pink-White Stripes |
  | `#91 – #100` | **Crystal & Editorial** | Crystal Rhinestone Studded (Black/Nude), Celestial Starry Silver & Gilded Gold, Burgundy/Emerald/Klein Blue Jewel Tones, Peep Open-Toe (Nude/Black), Footless Dance Tights |

- **Welded-Normal Adaptive PN-Triangle Tessellation (`tessellatePN`)**
  - Selectively refines leg and hip geometry into smooth curved triangles (~51k stocking triangles on the bundled model, with automatic subdivision for custom uploads) without UV seam cracks or inflating upper-body triangle counts.
- **Physically-Inspired Sheer Nylon Shader & Procedural Pattern Engine**
  - **Procedural Hardware-Mipmapped Weave**  512×512 seamless interlocking knit normal & pore texture with branch-cut-free cylindrical mapping. Knit pores dynamically open under live cloth tension.
  - **Frost & Beer-Lambert Translucency**  Warm skin transmission at normal incidence with smooth grazing-angle darkening, independent leg/foot frost coverage, stretch-clearing frost haze, and silhouette boundary density.
  - **Pearl Sheen & Pinpoint Glints**  Anisotropic Kajiya-Kay nylon specular, directional rim backlight scatter, LOD-locked crisp micro-glints, faceted rhinestone sparkles, and iridescent thin-film shift.
  - **16 Patterns × 6 Cuffs/Illusions × 5 Seams × 3 Foot Cuts**  Mix-and-match fishnets, Chantilly lace cuffs, cable knits, Cuban heels, faux garters, peep-toe cuts, and continuous thigh-high length in real time.
- **Localized Elastic Cloth Simulation (`StockingCloth`)**
  - Geodesic concave elastic membrane + XPBD local edge relaxation + O(1) 2D polar leg-surface collision keeps deformation tightly localized without dragging the opposite side, calf, or welt cuff.
  - Two-pass (`BackSide` + `FrontSide`) translucent rendering for mid-air pulled cloth with snappy elastic recoil on release.
- **Progressive Elastic Tearing & Hole Coalescence**
  - **Three-Stage Continuous Pull**  `0–55%` stretch recoils cleanly. `55–99%` unravels a vertical snag ladder. `≥100%` snaps open from the center with damped spring-overshoot expansion and a delayed secondary slit.
  - **Live Pull-Widening & Bridge Coalescence**  Pulling near an existing hole widens it dynamically under tension. Repeated tearing across adjacent holes snaps their separating membranes and cascades them into a single clean, taut opening.
- **Custom Character Upload & Auto Leg Detection**
  - Load local **`.glb`, `.gltf`, `.vrm`, `.fbx`, or `.obj`** models via the upload button or drag-and-drop (bundled with offline Draco and Meshopt decoders).
  - Supports major rig conventions (Blender, Rigify, Auto-Rig Pro, Mixamo, VRM, Unity, UE, MMD) with automatic geometric crotch-gap & leg-envelope fallback for unrigged static meshes, plus 1-click target mesh switching and 180° flip.
- **Waist-Down Camera Bounds**
  - Dynamically calibrates orbit polar angles, vertical pan ceiling, and maximum zoom distance to each model's waist height for the five waist-down views.

### Controls & Shortcuts

| Input / Key | Action |
| --- | --- |
| Left-drag on stocking | Use the selected tool **PULL** / **TEAR** / **PRESS** |
| Left-drag empty / Right-drag / Scroll | Orbit / Pan / Zoom (waist-down in VIEW 01–05, automated in VIEW 08) |
| Drag & drop file onto viewport | Load `.glb / .gltf / .vrm / .fbx / .obj` and fit stockings automatically |
| `G` | Toggle the **100-Style Visual Gallery** drawer (`Esc` to close) |
| `[` / `]` | Step to previous / next stocking style |
| `1` / `2` / `3` / `4` | Pull / Tear / Press / Drop |
| `L` / `C` | Toggle overhead drops / clear liquid |
| `Shift` + left-drag | Lift toward the camera in Pull mode |
| `F` | Toggle a clean view for screenshots |
| `R` | Clear snags, openings and breaks, then restore the mesh |
| `W` | Toggle live-deforming wireframe overlay |
| `H` | Toggle help overlay |

### Plugin Usage

Add the body mesh to your scene before creating the plugin. This example uses an existing camera, renderer and orbit controls.

```js
import {
  StockingSystem,
  StockingInteraction,
  STOCKING_CATALOG,
  STYLE_CATEGORIES,
  registerPreset,
} from './src/stocking/index.js';

const stockings = new StockingSystem(bodyMesh, {
  preset: 'lace_top_black', // Any of the 100 built-in style IDs (e.g. 'black', 'fishnet_medium_black', 'faux_garter_black')
  keepCut: true,
  type: 'thighHigh',        // 'thighHigh' | 'pantyhose'
  length: 0.85,             // 0 (calf) -> 1 (upper thigh), also adjusts faux-garter / mock thigh-high height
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

// Call each frame with dt and elapsed in seconds
interaction.update(dt);
stockings.update(dt, elapsed);
```

Use `stockings.setParams({ kneeWrinkle: 0 })` to adjust knee folds. Set `keepCut: true` to preserve the initial cut and length. On teardown call `interaction.dispose()` followed by `stockings.dispose()`.

### Commit guidelines

Include both Chinese and English on the subject line of every commit. Provide both languages in the body if present. Check each outgoing commit before pushing. See the [example](#提交规范).

### Pre-Publish Sanitization Check

Run `npm run portable`, stage the intended files and check the tracked sources, screenshots and standalone build before publishing.

```powershell
# Windows (PowerShell)
powershell -ExecutionPolicy Bypass -File .\scripts\sanitize-check.ps1 -BinaryPath .\dist\human-puppet-sim.html
```

```bash
# macOS / Linux
bash scripts/sanitize-check.sh dist/human-puppet-sim.html
```
