// 100 curated real-world hosiery & stocking styles across 10 fashion categories.
// Every style pairs physically calibrated nylon optics (denier, frost, sheen, pearl glints)
// with procedural knit patterns, cuffs, seams, gradients, iridescence, and toe/foot cuts.

export const STYLE_CATEGORIES = [
  { id: 'all',       name: '全部样式',     en: 'All Styles' },
  { id: 'classic',   name: '经典透肤',     en: 'Classic Sheer' },
  { id: 'gloss',     name: '油亮珠光',     en: 'Oil-Shine & Gloss' },
  { id: 'fishnet',   name: '渔网镂空',     en: 'Fishnet & Net' },
  { id: 'lace',      name: '蕾丝洛丽塔',   en: 'Lace & Lolita' },
  { id: 'vintage',   name: '复古后缝',     en: 'Vintage Seam' },
  { id: 'jacquard',  name: '提花波点',     en: 'Jacquard & Dots' },
  { id: 'illusion',  name: '假吊带拼接',   en: 'Faux Garter' },
  { id: 'gradient',  name: '渐变幻彩',     en: 'Ombré & Aurora' },
  { id: 'jk',        name: '学院JK针织',   en: 'JK & Cable Knit' },
  { id: 'editorial', name: '星钻礼服彩丝', en: 'Crystal & Editorial' },
];

// Clean physical baseline for dark/sheer, light/white, oil-gloss, and opaque knit profiles
const BASE_DARK = {
  studio: 'slate',
  type: 'thighHigh',
  length: 0.85,
  color: '#090708',
  denier: 25,
  fresnelPower: 0.92,
  stretchFade: 0.44,
  stretchLighten: 0.03,
  reinforce: 0.80,
  ankleWrinkle: 0.85,
  weaveTiling: 56,
  weaveNormalStr: 0.90,
  weaveContrast: 0.038,
  wrinkleStrength: 9.0,
  tensionNormalBoost: 1.5,
  sheenColor: '#8d9ca8',
  specular: 0.16,
  gloss: 48,
  pearlStrength: 0.28,
  pearlGrainScale: 580,
  pearlEdgeStrength: 0.08,
  pearlEdgePower: 0.50,
  pearlPullEdge: 0.014,
  pearlGlintStrength: 0.95,
  pearlGlintDensity: 0.14,
  frostBody: 0.72,
  frostFoot: 0.84,
  frostClearAtStretch: 1.0,
  frostSmoothness: 0.84,
  frostColor: '#241e21',
  frostBoundary: 1.05,
};

const BASE_WHITE = {
  ...BASE_DARK,
  studio: 'dark',
  color: '#f2ece9',
  denier: 28,
  stretchFade: 0.45,
  stretchLighten: 0.16,
  reinforce: 0.68,
  ankleWrinkle: 0.72,
  weaveTiling: 58,
  weaveNormalStr: 0.95,
  weaveContrast: 0.052,
  wrinkleStrength: 8.5,
  sheenColor: '#ffffff',
  specular: 0.28,
  gloss: 38,
  pearlStrength: 0.44,
  pearlGrainScale: 640,
  pearlEdgeStrength: 0.24,
  pearlEdgePower: 0.56,
  pearlPullEdge: 0.022,
  pearlGlintStrength: 1.35,
  pearlGlintDensity: 0.28,
  frostBody: 0.74,
  frostFoot: 0.84,
  frostClearAtStretch: 0.95,
  frostSmoothness: 0.86,
  frostColor: '#fffaf8',
  frostBoundary: 0.95,
};

const BASE_OIL = {
  ...BASE_DARK,
  studio: 'dark',
  color: '#0a080b',
  denier: 15,
  fresnelPower: 0.82,
  stretchFade: 0.52,
  stretchLighten: 0.06,
  reinforce: 0.72,
  ankleWrinkle: 0.75,
  weaveTiling: 58,
  weaveNormalStr: 0.65,
  weaveContrast: 0.025,
  wrinkleStrength: 8.0,
  tensionNormalBoost: 1.4,
  sheenColor: '#dce6f2',
  specular: 0.72,
  gloss: 76,
  pearlStrength: 0.62,
  pearlGrainScale: 640,
  pearlEdgeStrength: 0.28,
  pearlEdgePower: 0.60,
  pearlPullEdge: 0.016,
  pearlGlintStrength: 1.05,
  pearlGlintDensity: 0.15,
  frostBody: 0.32,
  frostFoot: 0.48,
  frostSmoothness: 0.92,
  frostColor: '#36323a',
  frostBoundary: 0.88,
};

const BASE_NUDE = {
  ...BASE_DARK,
  studio: 'slate',
  color: '#cf9e87',
  denier: 15,
  fresnelPower: 0.80,
  stretchFade: 0.45,
  stretchLighten: 0.08,
  reinforce: 0.55,
  ankleWrinkle: 0.60,
  weaveTiling: 58,
  weaveNormalStr: 0.70,
  weaveContrast: 0.022,
  wrinkleStrength: 7.5,
  tensionNormalBoost: 1.3,
  sheenColor: '#ffece0',
  specular: 0.42,
  gloss: 58,
  pearlStrength: 0.42,
  pearlEdgeStrength: 0.18,
  pearlEdgePower: 0.55,
  pearlGlintStrength: 0.65,
  pearlGlintDensity: 0.10,
  frostBody: 0.48,
  frostFoot: 0.60,
  frostSmoothness: 0.85,
  frostColor: '#e4bca8',
  frostBoundary: 0.65,
};

const BASE_KNIT = {
  ...BASE_DARK,
  studio: 'slate',
  denier: 82,
  fresnelPower: 0.78,
  stretchFade: 0.22,
  stretchLighten: 0.04,
  reinforce: 0.40,
  ankleWrinkle: 0.55,
  weaveTiling: 42,
  weaveNormalStr: 1.08,
  weaveContrast: 0.055,
  specular: 0.08,
  gloss: 22,
  pearlStrength: 0.10,
  pearlEdgeStrength: 0.04,
  pearlGlintStrength: 0.18,
  pearlGlintDensity: 0.04,
  frostBody: 0.82,
  frostFoot: 0.86,
  frostClearAtStretch: 0.35,
  frostBoundary: 0.72,
};

function make(num, id, category, name, en, base, overrides = {}, tags = []) {
  const merged = { ...base, ...overrides };
  const dTag = merged.patternType === 1 || merged.patternType === 2
    ? 'NET'
    : `${Math.round(merged.denier)}D`;
  return {
    num,
    id,
    category,
    name,
    en,
    label: `#${String(num).padStart(2, '0')} ${name}`,
    badge: overrides.badge || dTag,
    tags,
    ...merged,
  };
}

export const STOCKING_CATALOG = [
  // =========================================================================
  // 1. 经典纯色与透肤 (Classic Sheer & Velvet) #01 - #10
  // =========================================================================
  make(1,  'black', 'classic', '经典雾面黑丝', 'Classic Sheer Black', BASE_DARK, {
    satin: 0.035, color: '#111018', frostColor: '#302934', frostBody: 0.78,
    specular: 0.012, gloss: 15, pearlEdgeStrength: 0.036, pearlPullEdge: 0.005,
    pearlGlintStrength: 0.17, pearlGlintDensity: 0.10, weaveContrast: 0.025,
    weaveTiling: 74, weaveNormalStr: 0.58, stretchFade: 0.24, fresnelPower: 1.13,
  }, ['黑丝', '雾面', '珠光', '25D']),
  make(2,  'sheer_8d_black', 'classic', '8D 空气极薄黑丝', '8D Ultra-Sheer Black', BASE_DARK, {
    denier: 8, fresnelPower: 0.85, stretchFade: 0.58, frostBody: 0.45, frostFoot: 0.62, specular: 0.22,
  }, ['超薄', '空气感', '8D', '透肉']),
  make(3,  'sheer_15d_black', 'classic', '15D 巴黎透肉黑丝', '15D Parisian Sheer Tights', BASE_DARK, {
    denier: 15, type: 'pantyhose', fresnelPower: 0.90, stretchFade: 0.52, frostBody: 0.56,
  }, ['连裤袜', '15D', '透肤', '法式']),
  make(4,  'velvet_50d_black', 'classic', '50D 天鹅绒半透黑丝', '50D Velvet Semi-Opaque', BASE_DARK, {
    denier: 50, frostBody: 0.86, frostFoot: 0.92, frostSmoothness: 0.90, specular: 0.12, pearlGlintStrength: 0.45,
  }, ['天鹅绒', '50D', '哑光']),
  make(5,  'opaque_80d_black', 'classic', '80D 哑光显瘦连裤黑丝', '80D Matte Opaque Tights', BASE_DARK, {
    denier: 80, type: 'pantyhose', stretchFade: 0.28, frostBody: 0.92, frostFoot: 0.95, specular: 0.10, pearlGlintStrength: 0.25,
  }, ['加厚', '80D', '连裤袜', '显瘦']),
  make(6,  'white', 'classic', '经典丝光白丝', 'Classic Silk White', BASE_WHITE, {
    studio: 'pearl', satin: 0.95, color: '#aaaab4', frostColor: '#b9b8c8', frostBody: 0.28, specular: 0.095,
    pearlGrainScale: 900, pearlGlintDensity: 0.13,
    gloss: 24, pearlGlintStrength: 0.12, pearlPullEdge: 0.006, weaveTiling: 86,
    weaveNormalStr: 0.68, weaveContrast: 0.052, pearlEdgeStrength: 0.11,
  }, ['白丝', '丝光', '闪点', '28D']),
  make(7,  'milk_white_15d', 'classic', '15D 透肤奶白丝', '15D Sheer Milky Ivory', BASE_WHITE, {
    color: '#f8efe9', denier: 15, stretchFade: 0.52, frostColor: '#fff6f0', pearlGlintStrength: 1.05,
  }, ['奶白', '透肤', '15D', '少女']),
  make(8,  'nude', 'classic', '15D 光腿自然肉丝', '15D Natural Nude Sheer', BASE_NUDE, {}, ['肉丝', '光腿', '自然', '15D']),
  make(9,  'grey', 'classic', '35D 高级炭灰丝', '35D Charcoal Slate Grey', BASE_DARK, {
    color: '#46454d', denier: 35, fresnelPower: 0.88, stretchFade: 0.48, stretchLighten: 0.12,
    weaveTiling: 52, weaveNormalStr: 0.85, weaveContrast: 0.032, sheenColor: '#d6dde8',
    specular: 0.30, gloss: 44, pearlStrength: 0.40, pearlGrainScale: 572, pearlEdgeStrength: 0.16,
    pearlEdgePower: 0.54, pearlPullEdge: 0.013, pearlGlintStrength: 0.75, pearlGlintDensity: 0.11,
    frostBody: 0.75, frostColor: '#7a7882', frostBoundary: 0.90,
  }, ['灰丝', '炭灰', '35D', '高级感']),
  make(10, 'espresso_coffee', 'classic', '25D 意式深咖丝', '25D Espresso Mocha Sheer', BASE_DARK, {
    color: '#301d16', denier: 25, sheenColor: '#cfa690', frostColor: '#4a3126', specular: 0.24,
  }, ['咖丝', '咖啡色', '摩卡', '复古']),

  // =========================================================================
  // 2. 油亮水光与金属珠光 (Oil-Shine, Glossy & Metallic) #11 - #20
  // =========================================================================
  make(11, 'oilBlack', 'gloss', '15D 水光油亮黑丝', '15D Glossy Oil-Shine Black', BASE_OIL, {}, ['油亮', '黑丝', '水光', '15D']),
  make(12, 'liquid_latex_black', 'gloss', '50D 漆光液态黑丝', '50D Liquid Wet-Look Black', BASE_OIL, {
    color: '#070609', denier: 50, specular: 0.98, gloss: 96, pearlStrength: 0.78, pearlEdgeStrength: 0.36,
    frostBody: 0.16, frostFoot: 0.25, sheenColor: '#eaf2ff',
  }, ['液态', '漆光', '油亮', '50D']),
  make(13, 'oil_white', 'gloss', '20D 冰丝油亮白丝', '20D High-Gloss Ice White', BASE_OIL, {
    color: '#f4f2f5', denier: 20, specular: 0.76, gloss: 72, sheenColor: '#ffffff', frostColor: '#ffffff',
    stretchLighten: 0.18, pearlGlintStrength: 1.45, pearlGlintDensity: 0.24,
  }, ['油亮', '白丝', '冰丝', '高光']),
  make(14, 'oil_nude', 'gloss', '12D 水光裸感油亮肉丝', '12D Wet-Gloss Suntan Nude', BASE_OIL, {
    studio: 'slate', color: '#d8a283', denier: 12, specular: 0.82, gloss: 82, sheenColor: '#fff1e4',
    frostColor: '#ebc3aa', frostBody: 0.24,
  }, ['油亮', '肉丝', '水光', '光腿']),
  make(15, 'oil_grey', 'gloss', '20D 银雾油亮灰丝', '20D Silvery Oil-Shine Grey', BASE_OIL, {
    color: '#4c505d', denier: 20, specular: 0.78, gloss: 78, sheenColor: '#e6effc', frostColor: '#848a9a',
  }, ['油亮', '灰丝', '银灰', '丝光']),
  make(16, 'oil_coffee', 'gloss', '18D 焦糖油亮咖丝', '18D Caramel Gloss Mocha', BASE_OIL, {
    color: '#4e2c1e', denier: 18, specular: 0.74, gloss: 74, sheenColor: '#f5cfa8', frostColor: '#6d4430',
  }, ['油亮', '焦糖', '咖啡', '琥珀']),
  make(17, 'champagne_shimmer', 'gloss', '20D 香槟流沙珠光丝', '20D Champagne Shimmer Gold', BASE_OIL, {
    color: '#b89468', denier: 20, specular: 0.65, gloss: 62, sheenColor: '#ffebb8', frostColor: '#d9bc8e',
    pearlStrength: 0.82, pearlGlintStrength: 2.1, pearlGlintDensity: 0.34,
  }, ['香槟', '流沙', '金色', '细闪']),
  make(18, 'silver_lurex', 'gloss', '25D 银线卢勒克斯闪丝', '25D Silver Lurex Metallic', BASE_OIL, {
    color: '#6b7382', denier: 25, specular: 0.68, gloss: 66, sheenColor: '#f0f7ff', frostColor: '#a6b2c6',
    pearlStrength: 0.88, pearlGlintStrength: 2.2, pearlGlintDensity: 0.36,
  }, ['银线', '卢勒克斯', '金属', '闪点']),
  make(19, 'rose_gold_glint', 'gloss', '22D 玫瑰金细闪丝', '22D Rose-Gold Shimmer', BASE_OIL, {
    color: '#9e696d', denier: 22, specular: 0.62, gloss: 60, sheenColor: '#ffd9e0', frostColor: '#c99399',
    pearlStrength: 0.78, pearlGlintStrength: 1.95, pearlGlintDensity: 0.30,
  }, ['玫瑰金', '细闪', '珠光', '浪漫']),
  make(20, 'midnight_sapphire_gloss', 'gloss', '20D 午夜蓝油亮丝', '20D Midnight Navy Oil-Shine', BASE_OIL, {
    color: '#0e1834', denier: 20, specular: 0.80, gloss: 80, sheenColor: '#98c2ff', frostColor: '#24345c',
  }, ['午夜蓝', '藏蓝', '油亮', '深蓝']),

  // =========================================================================
  // 3. 渔网与镂空网眼 (Fishnet & Honeycomb Openwork) #21 - #30
  // =========================================================================
  make(21, 'fishnet_medium_black', 'fishnet', '经典中网黑渔网袜', 'Classic Medium Black Fishnet', BASE_DARK, {
    patternType: 1, patternScale: 22, patternStrength: 0.42, patternColor: '#070608',
    denier: 42, frostBody: 0.35, specular: 0.24, badge: '中网',
  }, ['渔网', '中网', '镂空', '黑丝']),
  make(22, 'fishnet_micro_black', 'fishnet', '极细密网黑渔网袜', 'Micro-Mesh Fine Black Fishnet', BASE_DARK, {
    patternType: 1, patternScale: 38, patternStrength: 0.34, patternColor: '#080709',
    denier: 35, frostBody: 0.38, badge: '密网',
  }, ['密网', '细网', '渔网', '性感']),
  make(23, 'fishnet_wide_black', 'fishnet', '欧美大网眼黑渔网', 'Wide Fence-Net Black', BASE_DARK, {
    patternType: 1, patternScale: 11, patternStrength: 0.62, patternColor: '#060507',
    denier: 52, frostBody: 0.28, badge: '大网',
  }, ['大网', '欧美', '朋克', '渔网']),
  make(24, 'fishnet_white', 'fishnet', '纯白中网渔网袜', 'Pure White Classic Fishnet', BASE_WHITE, {
    patternType: 1, patternScale: 22, patternStrength: 0.44, patternColor: '#f7f3f1',
    denier: 46, frostBody: 0.42, badge: '白网',
  }, ['白网', '渔网', '纯白', '中网']),
  make(25, 'fishnet_crimson', 'fishnet', '暗红哥特渔网袜', 'Crimson Red Fishnet', BASE_DARK, {
    studio: 'dark', color: '#780e1c', patternType: 1, patternScale: 20, patternStrength: 0.48,
    patternColor: '#961224', sheenColor: '#e8788a', frostColor: '#5c1420', denier: 48, badge: '红网',
  }, ['红网', '暗红', '哥特', '渔网']),
  make(26, 'fishnet_lace_black', 'fishnet', '蕾丝袜口黑渔网长筒', 'Lace-Top Black Fishnet Thigh-High', BASE_DARK, {
    patternType: 1, patternScale: 24, patternStrength: 0.42, patternColor: '#070608',
    cuffType: 1, bandColor: '#0c0a0d', bandWidth: 0.115, type: 'thighHigh', length: 0.85,
    denier: 42, badge: '蕾丝网',
  }, ['蕾丝边', '渔网', '长筒', '防滑']),
  make(27, 'fishnet_seam_black', 'fishnet', '复古后缝黑渔网', 'Back-Seam Black Fishnet', BASE_DARK, {
    patternType: 1, patternScale: 28, patternStrength: 0.38, patternColor: '#070608',
    seamType: 1, seamColor: '#040305', denier: 40, badge: '后缝网',
  }, ['后缝', '复古', '渔网', '细网']),
  make(28, 'hexnet_black', 'fishnet', '六角蜂巢镂空黑网', 'Black Honeycomb Hex-Net', BASE_DARK, {
    patternType: 2, patternScale: 18, patternStrength: 0.46, patternColor: '#080709',
    denier: 44, frostBody: 0.32, badge: '蜂巢',
  }, ['渔网', '蜂巢', '六边形', '网眼', '镂空']),
  make(29, 'hexnet_silver', 'fishnet', '星银金属蜂巢网袜', 'Metallic Silver Hex-Net', BASE_OIL, {
    color: '#aeb8c8', patternType: 2, patternScale: 20, patternStrength: 0.44, patternColor: '#dfe8f6',
    sheenColor: '#ffffff', specular: 0.72, pearlGlintStrength: 1.9, pearlGlintDensity: 0.30, denier: 46, badge: '银网',
  }, ['渔网', '银色', '金属', '蜂巢', '舞台']),
  make(30, 'fishnet_gold_black', 'fishnet', '黑金双色奢华网袜', 'Black & Gold Lurex Fishnet', BASE_OIL, {
    color: '#141112', patternType: 1, patternScale: 22, patternStrength: 0.46, patternColor: '#d9b55c',
    sheenColor: '#ffe7a6', pearlGlintStrength: 1.8, pearlGlintDensity: 0.28, denier: 44, badge: '黑金网',
  }, ['黑金', '金线', '奢华', '渔网']),

  // =========================================================================
  // 4. 蕾丝花边与洛丽塔 (Scalloped Lace & Lolita) #31 - #40
  // =========================================================================
  make(31, 'lace_top_black', 'lace', '经典黑丝宽蕾丝袜口', 'Classic Black Scalloped Lace-Top', BASE_DARK, {
    cuffType: 1, bandColor: '#0d0b0e', bandWidth: 0.118, type: 'thighHigh', length: 0.85,
    denier: 20, badge: '蕾丝边',
  }, ['蕾丝', '袜口', '黑丝', '长筒']),
  make(32, 'lace_top_white', 'lace', '新娘纯白蕾丝长筒袜', 'Bridal White Scalloped Lace-Top', BASE_WHITE, {
    cuffType: 1, bandColor: '#ffffff', bandWidth: 0.120, type: 'thighHigh', length: 0.85,
    denier: 24, badge: '新娘白',
  }, ['新娘', '婚纱', '白丝', '蕾丝']),
  make(33, 'lace_top_nude', 'lace', '肉丝白蕾丝防滑长筒', 'Nude Sheer w/ Ivory Lace Top', BASE_NUDE, {
    cuffType: 1, bandColor: '#f6efe9', bandWidth: 0.115, type: 'thighHigh', length: 0.85,
    denier: 14, badge: '肉丝蕾丝',
  }, ['肉丝', '白蕾丝', '长筒', '法式']),
  make(34, 'lace_top_wine', 'lace', '勃艮第酒红蕾丝长筒', 'Burgundy Wine Lace-Top', BASE_DARK, {
    studio: 'dark', color: '#4d0d1a', sheenColor: '#c96f80', frostColor: '#661828',
    cuffType: 1, bandColor: '#661224', bandWidth: 0.118, type: 'thighHigh', length: 0.85,
    denier: 26, badge: '酒红蕾丝',
  }, ['酒红', '勃艮第', '蕾丝', '复古']),
  make(35, 'full_floral_black', 'lace', '全腿法式黑玫瑰蕾丝', 'Full-Leg Black Rose Floral Lace', BASE_DARK, {
    patternType: 9, patternScale: 13, patternStrength: 0.86, patternColor: '#070508',
    cuffType: 1, bandColor: '#0c0a0d', bandWidth: 0.112, type: 'thighHigh', length: 0.85,
    denier: 30, badge: '玫瑰蕾丝',
  }, ['全蕾丝', '玫瑰', '法式', '花藤']),
  make(36, 'full_floral_white', 'lace', '洛丽塔纯白藤蔓蕾丝', 'Lolita White Botanical Lace', BASE_WHITE, {
    patternType: 9, patternScale: 14, patternStrength: 0.84, patternColor: '#ffffff',
    cuffType: 1, bandColor: '#ffffff', bandWidth: 0.115, type: 'thighHigh', length: 0.82,
    denier: 32, badge: '洛丽塔',
  }, ['洛丽塔', '白蕾丝', '藤蔓', '甜美']),
  make(37, 'full_floral_pink', 'lace', '樱花粉甜美花藤蕾丝', 'Sakura Pink Floral Lace', BASE_WHITE, {
    color: '#ebb8c6', frostColor: '#fce4ec', sheenColor: '#fff0f5',
    patternType: 9, patternScale: 14, patternStrength: 0.80, patternColor: '#fff2f7',
    cuffType: 1, bandColor: '#ffe8f0', bandWidth: 0.112, type: 'thighHigh', length: 0.80,
    denier: 28, badge: '樱粉蕾丝',
  }, ['樱花粉', '洛丽塔', '花藤', '少女']),
  make(38, 'bow_cuff_black', 'lace', '黑丝缎面蝴蝶结袜口', 'Black Sheer Satin-Bow Cuff', BASE_DARK, {
    cuffType: 3, bandColor: '#1f1b20', bandWidth: 0.100, type: 'thighHigh', length: 0.83,
    denier: 20, specular: 0.24, badge: '蝴蝶结',
  }, ['蝴蝶结', '缎带', '黑丝', '甜酷']),
  make(39, 'bow_cuff_white_pink', 'lace', '白丝粉缎蝴蝶结长筒', 'White Lolita Pink-Bow Cuff', BASE_WHITE, {
    cuffType: 3, bandColor: '#eb8eab', bandWidth: 0.100, type: 'thighHigh', length: 0.80,
    denier: 28, badge: '粉蝴蝶结',
  }, ['白丝', '蝴蝶结', '粉缎', '洛丽塔']),
  make(40, 'gothic_cross_lace', 'lace', '哥特暗黑十字架蕾丝', 'Gothic Cross Filigree Lace', BASE_DARK, {
    studio: 'dark', patternType: 14, patternScale: 11, patternStrength: 0.88, patternColor: '#050406',
    cuffType: 1, bandColor: '#0a080c', bandWidth: 0.112, type: 'thighHigh', length: 0.84,
    denier: 20, badge: '哥特十字',
  }, ['哥特', '十字架', '暗黑', '提花']),

  // =========================================================================
  // 5. 复古后缝与古巴跟 (1950s Back-Seam & Cuban Heel) #41 - #50
  // =========================================================================
  make(41, 'vintage_seam_black', 'vintage', '1950s 经典黑丝后缝线', '1950s Classic Black Back-Seam', BASE_DARK, {
    seamType: 1, seamColor: '#040304', denier: 15, stretchFade: 0.50, badge: '后缝线',
  }, ['复古', '后缝', '1950s', '黑丝']),
  make(42, 'cuban_heel_black', 'vintage', '法式复古古巴跟黑丝', 'Parisian Cuban Heel + Back-Seam', BASE_DARK, {
    seamType: 2, seamColor: '#040305', denier: 15, stretchFade: 0.50, badge: '古巴跟',
  }, ['古巴跟', '后缝', '法式', '复古']),
  make(43, 'cuban_heel_nude', 'vintage', '复古肉丝黑色古巴跟', 'Nude Sheer w/ Black Cuban Heel', BASE_NUDE, {
    seamType: 2, seamColor: '#0a080b', denier: 14, badge: '肉黑古巴',
  }, ['肉丝', '黑缝', '古巴跟', '港风']),
  make(44, 'red_seam_black', 'vintage', '黑丝绯红后缝线', 'Black Sheer Scarlet Red Seam', BASE_DARK, {
    studio: 'dark', seamType: 1, seamColor: '#c41628', denier: 18, badge: '红缝线',
  }, ['红缝', '绯红', '黑丝', '撞色']),
  make(45, 'gold_seam_black', 'vintage', '黑丝鎏金后缝线', 'Black Sheer Gold Lurex Seam', BASE_DARK, {
    studio: 'dark', seamType: 1, seamColor: '#deb860', denier: 18, pearlGlintStrength: 1.2, badge: '金缝线',
  }, ['金缝', '黑金', '礼服', '后缝']),
  make(46, 'dotted_seam_black', 'vintage', '复古波点串珠后缝黑丝', 'Dotted Seam Black Sheer', BASE_DARK, {
    seamType: 3, seamColor: '#050406', denier: 18, badge: '波点缝',
  }, ['串珠', '波点缝', '复古', '优雅']),
  make(47, 'dotted_seam_white', 'vintage', '纯白珍珠点后缝丝袜', 'White Pearl-Dotted Back-Seam', BASE_WHITE, {
    seamType: 3, seamColor: '#ffffff', denier: 22, badge: '珍珠缝',
  }, ['白丝', '珍珠', '后缝', '新娘']),
  make(48, 'lace_cuban_black', 'vintage', '蕾丝袜口古巴跟长筒', 'Lace-Top Cuban Heel Thigh-High', BASE_DARK, {
    cuffType: 1, bandColor: '#0b090c', bandWidth: 0.115, seamType: 2, seamColor: '#040305',
    type: 'thighHigh', length: 0.86, denier: 16, badge: '蕾丝古巴',
  }, ['蕾丝', '古巴跟', '长筒', '经典']),
  make(49, 'tuxedo_side_black', 'vintage', '外侧燕尾服竖条黑丝', 'Tuxedo Outer Side-Stripe Black', BASE_DARK, {
    seamType: 4, seamColor: '#040406', denier: 20, badge: '侧竖条',
  }, ['侧条纹', '燕尾服', '显瘦', '摩登']),
  make(50, 'tuxedo_silver_side', 'vintage', '银边秀场侧条黑丝', 'Silver Side-Stripe Sheer Black', BASE_DARK, {
    studio: 'dark', seamType: 4, seamColor: '#dde6f2', denier: 22, specular: 0.28, badge: '银侧条',
  }, ['银边', '侧条', '秀场', '未来感']),

  // =========================================================================
  // 6. 提花波点与经典纹样 (Polka Dots, Hearts & Jacquards) #51 - #60
  // =========================================================================
  make(51, 'polka_dot_black', 'jacquard', '法式微波点黑丝', 'Parisian Micro Polka-Dot Black', BASE_DARK, {
    patternType: 3, patternScale: 24, patternStrength: 0.42, patternColor: '#050406',
    denier: 16, badge: '微波点',
  }, ['波点', '法式', '甜美', '黑丝']),
  make(52, 'polka_jumbo_black', 'jacquard', '复古大波点透肤黑丝', 'Retro Jumbo Polka-Dot Black', BASE_DARK, {
    patternType: 3, patternScale: 12, patternStrength: 0.82, patternColor: '#050406',
    denier: 14, badge: '大波点',
  }, ['大波点', '复古', '俏皮', '法式']),
  make(53, 'polka_white', 'jacquard', '奶白瑞士微波点丝袜', 'Milky White Swiss-Dot Sheer', BASE_WHITE, {
    patternType: 3, patternScale: 22, patternStrength: 0.45, patternColor: '#ffffff',
    denier: 18, badge: '白波点',
  }, ['白丝', '波点', '少女', '瑞士点']),
  make(54, 'heart_black', 'jacquard', '甜酷黑色小爱心提花', 'Sheer Black Micro-Hearts', BASE_DARK, {
    patternType: 8, patternScale: 16, patternStrength: 0.85, patternColor: '#050406',
    denier: 16, badge: '黑爱心',
  }, ['爱心', '提花', '甜酷', '黑丝']),
  make(55, 'heart_red_black', 'jacquard', '黑丝绯红爱心提花', 'Black Sheer Crimson Hearts', BASE_DARK, {
    studio: 'dark', patternType: 8, patternScale: 15, patternStrength: 0.88, patternColor: '#bf162a',
    denier: 16, badge: '红爱心',
  }, ['红心', '黑丝', '撞色', '约会']),
  make(56, 'heart_white_pink', 'jacquard', '白丝甜心粉红爱心', 'White Sheer Pastel Pink Hearts', BASE_WHITE, {
    patternType: 8, patternScale: 16, patternStrength: 0.85, patternColor: '#ea7aa0',
    denier: 22, badge: '粉爱心',
  }, ['白丝', '粉心', '甜心', '日系']),
  make(57, 'pinstripe_black', 'jacquard', '显瘦竖条纹提花黑丝', 'Slimming Vertical Pinstripe', BASE_DARK, {
    patternType: 4, patternScale: 28, patternStrength: 0.78, patternColor: '#040406',
    denier: 18, badge: '竖条纹',
  }, ['竖条纹', '显瘦', '职场', '提花']),
  make(58, 'argyle_preppy', 'jacquard', '英伦菱格提花黑丝', 'British Argyle Lattice Black', BASE_DARK, {
    patternType: 6, patternScale: 10, patternStrength: 0.80, patternColor: '#070608',
    denier: 24, badge: '菱格纹',
  }, ['英伦', '菱格', '学院', '提花']),
  make(59, 'chevron_herringbone', 'jacquard', '人字纹鱼骨提花丝袜', 'Herringbone Chevron Jacquard', BASE_DARK, {
    patternType: 7, patternScale: 14, patternStrength: 0.82, patternColor: '#060508',
    denier: 24, badge: '人字纹',
  }, ['人字纹', '鱼骨', '法式', '提花']),
  make(60, 'houndstooth_chic', 'jacquard', '法式千鸟格提花黑丝', 'Parisian Houndstooth Jacquard', BASE_DARK, {
    patternType: 11, patternScale: 16, patternStrength: 0.84, patternColor: '#050406',
    denier: 20, badge: '千鸟格',
  }, ['千鸟格', '小香风', '法式', '提花']),

  // =========================================================================
  // 7. 假吊带与拼接假过膝 (Faux Garter & Illusion Tights) #61 - #70
  // =========================================================================
  make(61, 'faux_garter_black', 'illusion', '经典单带假吊带黑丝', 'Classic Single-Strap Faux Garter', BASE_DARK, {
    cuffType: 4, type: 'pantyhose', length: 0.72, bandColor: '#070608', bandWidth: 0.080,
    patternStrength: 0.45, denier: 44, badge: '假吊带',
  }, ['假吊带', '连裤袜', '拼接', '黑丝']),
  make(62, 'faux_garter_dual', 'illusion', '双带暗黑假吊带黑丝', 'Double-Strap Suspender Tights', BASE_DARK, {
    studio: 'dark', cuffType: 4, type: 'pantyhose', length: 0.70, bandColor: '#060508', bandWidth: 0.085,
    patternStrength: 0.88, denier: 48, badge: '双吊带',
  }, ['双吊带', '暗黑', '拼接', '连裤袜']),
  make(63, 'faux_garter_white', 'illusion', '纯白甜美假吊带连裤', 'Pure White Faux Garter Tights', BASE_WHITE, {
    cuffType: 4, type: 'pantyhose', length: 0.72, bandColor: '#ffffff', bandWidth: 0.082,
    patternStrength: 0.45, denier: 48, badge: '白吊带',
  }, ['白丝', '假吊带', '连裤袜', '纯欲']),
  make(64, 'faux_garter_crimson', 'illusion', '黑红撞色假吊带连裤', 'Black w/ Crimson Garter Straps', BASE_DARK, {
    studio: 'dark', cuffType: 4, type: 'pantyhose', length: 0.72, bandColor: '#a81226', bandWidth: 0.082,
    patternStrength: 0.50, denier: 44, badge: '黑红吊带',
  }, ['黑红', '假吊带', '暗黑', '哥特']),
  make(65, 'faux_thighhigh_black', 'illusion', '上下拼接假过膝黑丝', 'Black Mock Thigh-High Tights', BASE_DARK, {
    cuffType: 5, type: 'pantyhose', length: 0.68, bandColor: '#080609', bandWidth: 0.065,
    denier: 66, badge: '假过膝',
  }, ['假过膝', '上下拼接', '不掉筒', '黑丝']),
  make(66, 'faux_thighhigh_grey', 'illusion', '炭灰拼接假过膝连裤', 'Charcoal Mock Over-Knee Tights', BASE_DARK, {
    color: '#3f404a', frostColor: '#6d6f7b', sheenColor: '#cfd6e2',
    cuffType: 5, type: 'pantyhose', length: 0.62, bandColor: '#2d2e36', bandWidth: 0.065,
    denier: 68, badge: '灰假过膝',
  }, ['炭灰', '假过膝', '拼接', '秋冬']),
  make(67, 'faux_thighhigh_striped', 'illusion', '横条纹拼接假过膝连裤', 'Striped Mock Thigh-High Tights', BASE_DARK, {
    cuffType: 5, type: 'pantyhose', length: 0.64, bandColor: '#100e12', bandWidth: 0.060,
    patternType: 5, patternScale: 16, patternStrength: 0.90, patternColor: '#ebe8e4',
    denier: 62, badge: '条纹拼接',
  }, ['条纹', '假过膝', '原宿', '拼接']),
  make(68, 'faux_garter_fishnet', 'illusion', '渔网拼接假吊带连裤', 'Fishnet Suspender Faux Garter', BASE_DARK, {
    cuffType: 4, type: 'pantyhose', length: 0.72, bandColor: '#070608', bandWidth: 0.082,
    patternType: 1, patternScale: 24, patternStrength: 0.44, patternColor: '#070608',
    denier: 42, badge: '渔网吊带',
  }, ['渔网', '假吊带', '连裤袜', '暗黑']),
  make(69, 'spiral_ribbon_black', 'illusion', '暗黑交叉绑带丝袜', 'Black Criss-Cross Spiral Ribbon', BASE_DARK, {
    patternType: 15, patternScale: 10, patternStrength: 0.60, patternColor: '#060508',
    type: 'thighHigh', length: 0.84, denier: 14, badge: '交叉绑带',
  }, ['绑带', '交叉', '螺旋', '哥特']),
  make(70, 'spiral_ribbon_red_white', 'illusion', '白丝红绳交叉绑带袜', 'White w/ Scarlet Spiral Ribbon', BASE_WHITE, {
    patternType: 15, patternScale: 10, patternStrength: 0.64, patternColor: '#bd162a',
    type: 'thighHigh', length: 0.82, denier: 24, badge: '红绳白丝',
  }, ['白丝', '红绳', '绑带', '和风']),

  // =========================================================================
  // 8. 渐变与极光幻彩 (Ombré Gradients & Iridescent) #71 - #80
  // =========================================================================
  make(71, 'ombre_black_smoke', 'gradient', '墨黑转烟灰雾感渐变', 'Black-to-Smoke Ombré', BASE_DARK, {
    color: '#09080a', colorTop: '#808592', gradient: 1.0, denier: 34, badge: '烟灰渐变',
  }, ['渐变', '烟灰', '黑灰', '层次']),
  make(72, 'ombre_white_pink', 'gradient', '奶白转樱花粉渐变丝', 'Milk White to Sakura Ombré', BASE_WHITE, {
    color: '#f5efed', colorTop: '#e88fad', gradient: 1.0, denier: 38, frostColor: '#ffeef4', badge: '樱粉渐变',
  }, ['渐变', '樱花粉', '白丝', '甜美']),
  make(73, 'ombre_black_wine', 'gradient', '暗黑转酒红微醺渐变', 'Black to Burgundy Ombré', BASE_DARK, {
    studio: 'dark', color: '#0c080a', colorTop: '#84122b', gradient: 1.0, denier: 36,
    sheenColor: '#d97e92', badge: '酒红渐变',
  }, ['渐变', '酒红', '暗黑', '魅惑']),
  make(74, 'ombre_purple_midnight', 'gradient', '魅紫转午夜黑渐变丝', 'Violet to Midnight Ombré', BASE_DARK, {
    studio: 'dark', color: '#5b2284', colorTop: '#0b0a14', gradient: 1.0, denier: 38,
    sheenColor: '#c89eff', frostColor: '#4e286b', badge: '魅紫渐变',
  }, ['渐变', '紫色', '午夜', '梦幻']),
  make(75, 'ombre_teal_navy', 'gradient', '青碧转深蓝人鱼渐变', 'Mermaid Teal to Navy Ombré', BASE_DARK, {
    studio: 'dark', color: '#1e828c', colorTop: '#0e1836', gradient: 1.0, denier: 36,
    sheenColor: '#8eeaf2', frostColor: '#246672', badge: '人鱼渐变',
  }, ['人鱼', '青蓝', '渐变', '秀场']),
  make(76, 'ombre_sunset_coral', 'gradient', '日落珊瑚转琥珀渐变', 'Sunset Coral to Amber Ombré', BASE_DARK, {
    color: '#c44658', colorTop: '#e4a76d', gradient: 1.0, denier: 32,
    sheenColor: '#ffd4b8', frostColor: '#d47c78', badge: '日落渐变',
  }, ['日落', '珊瑚', '暖色', '渐变']),
  make(77, 'iridescent_pearl_white', 'gradient', '极光贝母幻彩白丝', 'Aurora Pearl Iridescent White', BASE_WHITE, {
    color: '#ece8f4', iridescent: 0.72, specular: 0.60, gloss: 64,
    pearlStrength: 0.75, pearlGlintStrength: 1.75, pearlGlintDensity: 0.30, denier: 24, badge: '贝母极光',
  }, ['极光', '贝母', '偏光', '白丝']),
  make(78, 'iridescent_oil_black', 'gradient', '黑曜极光油亮幻彩丝', 'Obsidian Aurora Oil-Shine', BASE_OIL, {
    color: '#0a0910', iridescent: 0.65, specular: 0.80, gloss: 86,
    pearlStrength: 0.72, denier: 18, badge: '黑曜极光',
  }, ['黑曜', '极光', '油亮', '幻彩']),
  make(79, 'iridescent_cyber_violet', 'gradient', '赛博镭射紫幻彩丝', 'Cyber Holographic Violet', BASE_OIL, {
    color: '#2a1a4a', iridescent: 0.88, specular: 0.72, gloss: 76,
    sheenColor: '#d9a8ff', denier: 28, badge: '赛博镭射',
  }, ['赛博', '镭射', '幻彩', '紫光']),
  make(80, 'iridescent_mermaid_blue', 'gradient', '人鱼姬蓝粉偏光丝袜', 'Mermaid Blue-Pink Shift', BASE_OIL, {
    color: '#346a90', iridescent: 0.80, specular: 0.65, gloss: 68,
    sheenColor: '#ffd2ec', denier: 26, badge: '人鱼姬',
  }, ['人鱼姬', '蓝粉', '偏光', '珠光']),

  // =========================================================================
  // 9. 学院JK与针织条纹 (JK Varsity, Ribbed & Cable Knits) #81 - #90
  // =========================================================================
  make(81, 'jk_black_2stripe', 'jk', 'JK 黑底白双杠过膝袜', 'JK Black Twin-White-Stripe', BASE_KNIT, {
    color: '#111014', frostColor: '#26242a', cuffType: 2, bandColor: '#f5f2ef', bandWidth: 0.115,
    patternStrength: 0.40, type: 'thighHigh', length: 0.65, denier: 82, badge: 'JK双杠',
  }, ['JK', '过膝袜', '双杠', '黑袜']),
  make(82, 'jk_white_2stripe', 'jk', 'JK 白底藏青双杠过膝', 'JK White Navy-Stripe Over-Knee', BASE_KNIT, {
    studio: 'dark', color: '#f3f0ec', frostColor: '#ffffff', sheenColor: '#ffffff',
    cuffType: 2, bandColor: '#1a2744', bandWidth: 0.115, patternStrength: 0.40,
    type: 'thighHigh', length: 0.65, denier: 84, badge: '白JK双杠',
  }, ['JK', '白袜', '藏青', '过膝']),
  make(83, 'jk_navy_3stripe', 'jk', 'JK 藏青三杠学院及膝', 'JK Navy Triple-Stripe Knee-High', BASE_KNIT, {
    color: '#16213c', frostColor: '#28365a', cuffType: 2, bandColor: '#f6f3ee', bandWidth: 0.118,
    patternStrength: 0.85, type: 'thighHigh', length: 0.44, denier: 86, badge: '三杠及膝',
  }, ['JK', '藏青', '三杠', '及膝袜']),
  make(84, 'jk_black_red_stripe', 'jk', 'JK 黑红三杠暗黑过膝', 'JK Black & Red Varsity', BASE_KNIT, {
    studio: 'dark', color: '#121014', frostColor: '#262228', cuffType: 2, bandColor: '#c2182b', bandWidth: 0.118,
    patternStrength: 0.85, type: 'thighHigh', length: 0.68, denier: 84, badge: '黑红JK',
  }, ['JK', '黑红', '三杠', '运动']),
  make(85, 'jk_grey_ribbed', 'jk', '学院烟灰竖坑条过膝', 'Preppy Grey Ribbed Over-Knee', BASE_KNIT, {
    color: '#626670', frostColor: '#888c98', patternType: 4, patternScale: 34, patternStrength: 0.78,
    patternColor: '#4c4f58', type: 'thighHigh', length: 0.62, denier: 82, badge: '竖坑条',
  }, ['坑条', '竖罗纹', '灰色', '学院']),
  make(86, 'knit_cable_cream', 'jk', '奶油白麻花针织过膝', 'Cream Ivory Cable-Knit', BASE_KNIT, {
    studio: 'dark', color: '#eee6d8', frostColor: '#faf4ea', sheenColor: '#fffbf2',
    patternType: 12, patternScale: 10, patternStrength: 0.94, patternColor: '#dfd4c2',
    type: 'thighHigh', length: 0.66, denier: 92, badge: '麻花针织',
  }, ['麻花', '毛线袜', '奶油白', '秋冬']),
  make(87, 'knit_cable_charcoal', 'jk', '深炭灰秋冬麻花针织', 'Charcoal Winter Cable-Knit', BASE_KNIT, {
    color: '#2d2f36', frostColor: '#4a4d57', patternType: 12, patternScale: 10, patternStrength: 0.94,
    patternColor: '#1d1e24', type: 'thighHigh', length: 0.68, denier: 92, badge: '炭灰麻花',
  }, ['麻花', '炭灰', '针织', '加厚']),
  make(88, 'knit_cable_oatmeal', 'jk', '燕麦驼色麻花及膝袜', 'Oatmeal Camel Cable Knee-High', BASE_KNIT, {
    color: '#b5967a', frostColor: '#cfb59c', sheenColor: '#f0dec8',
    patternType: 12, patternScale: 10, patternStrength: 0.90, patternColor: '#987a60',
    type: 'thighHigh', length: 0.45, denier: 90, badge: '燕麦麻花',
  }, ['燕麦', '驼色', '麻花', '森系']),
  make(89, 'stripe_bw_gothic', 'jk', '黑白斑马宽横条纹长筒', 'Gothic Black & White Stripes', BASE_KNIT, {
    color: '#111014', frostColor: '#25242a', patternType: 5, patternScale: 14, patternStrength: 0.96,
    patternColor: '#f2efec', type: 'thighHigh', length: 0.78, denier: 78, badge: '黑白条纹',
  }, ['横条纹', '黑白', '斑马', '哥特']),
  make(90, 'stripe_pink_white', 'jk', '粉白条纹二次元过膝袜', 'Sweet Pink & White Stripes', BASE_KNIT, {
    studio: 'dark', color: '#f7f2f4', frostColor: '#ffffff', sheenColor: '#fff5f8',
    patternType: 5, patternScale: 16, patternStrength: 0.95, patternColor: '#f298b6',
    type: 'thighHigh', length: 0.74, denier: 78, badge: '粉白条纹',
  }, ['粉白', '条纹', '二次元', '过膝']),

  // =========================================================================
  // 10. 星钻礼服与彩色时尚 (Crystal, Celestial, Jewel Tones & Open Cuts) #91 - #100
  // =========================================================================
  make(91, 'rhinestone_black', 'editorial', '奢华满钻水钻黑丝', 'Crystal Rhinestone Studded Black', BASE_DARK, {
    studio: 'dark', patternType: 13, patternScale: 16, patternStrength: 0.96, patternColor: '#f0f7ff',
    denier: 18, pearlGlintStrength: 1.8, pearlGlintDensity: 0.24, badge: '满钻黑丝',
  }, ['水钻', '满钻', '礼服', '奢华']),
  make(92, 'rhinestone_nude', 'editorial', '红毯裸肤满钻水钻丝', 'Red-Carpet Nude Crystal Tights', BASE_NUDE, {
    studio: 'dark', patternType: 13, patternScale: 16, patternStrength: 0.96, patternColor: '#ffffff',
    type: 'pantyhose', denier: 14, pearlGlintStrength: 1.6, badge: '红毯水钻',
  }, ['水钻', '肉丝', '红毯', '派对']),
  make(93, 'celestial_midnight', 'editorial', '星空银星亮片夜幕黑丝', 'Celestial Starry Night Black', BASE_DARK, {
    studio: 'dark', color: '#0a0b15', patternType: 10, patternScale: 12, patternStrength: 0.92,
    patternColor: '#edf3ff', denier: 20, pearlGlintStrength: 1.6, badge: '星空银星',
  }, ['星空', '星星', '亮片', '梦幻']),
  make(94, 'celestial_gold', 'editorial', '鎏金星芒宫廷黑丝', 'Gilded Gold Starburst Black', BASE_DARK, {
    studio: 'dark', color: '#0e0a0c', patternType: 10, patternScale: 12, patternStrength: 0.92,
    patternColor: '#f2cb68', sheenColor: '#ffe6a3', denier: 20, pearlGlintStrength: 1.6, badge: '鎏金星芒',
  }, ['鎏金', '星星', '宫廷', '黑金']),
  make(95, 'jewel_burgundy', 'editorial', '法式勃艮第酒红丝袜', 'Parisian Burgundy Wine Sheer', BASE_DARK, {
    color: '#5a0e1d', frostColor: '#751c2e', sheenColor: '#d97a8c', denier: 30, specular: 0.24, badge: '勃艮第',
  }, ['酒红', '勃艮第', '彩丝', '复古']),
  make(96, 'jewel_emerald', 'editorial', '复古祖母绿丝绒丝袜', 'Vintage Emerald Velvet Sheer', BASE_DARK, {
    color: '#0e4232', frostColor: '#1d5e4a', sheenColor: '#82d4b8', denier: 36, specular: 0.24, badge: '祖母绿',
  }, ['祖母绿', '墨绿', '宝石色', '彩丝']),
  make(97, 'jewel_cobalt', 'editorial', '克莱因宝蓝秀场丝袜', 'Runway Cobalt Klein Blue', BASE_DARK, {
    studio: 'dark', color: '#142f96', frostColor: '#2544b8', sheenColor: '#92b4ff', denier: 42, specular: 0.28, badge: '克莱因蓝',
  }, ['宝蓝', '克莱因蓝', '秀场', '彩丝']),
  make(98, 'open_toe_nude', 'editorial', '凉鞋鱼嘴露趾肉丝', 'Sandal-Ready Open-Toe Nude', BASE_NUDE, {
    cutStyle: 1, denier: 14, reinforce: 0.12, badge: '露趾肉丝',
  }, ['露趾', '鱼嘴', '凉鞋', '肉丝']),
  make(99, 'open_toe_black', 'editorial', '法式鱼嘴露趾超薄黑丝', 'Open-Toe Ultra-Sheer Black', BASE_DARK, {
    cutStyle: 1, denier: 15, reinforce: 0.12, badge: '露趾黑丝',
  }, ['露趾', '鱼嘴', '黑丝', '凉鞋']),
  make(100, 'stirrup_dance_black', 'editorial', '芭蕾九分无袜头踩脚丝', 'Footless / Stirrup Dance Black', BASE_DARK, {
    cutStyle: 2, type: 'pantyhose', denier: 55, frostBody: 0.84, badge: '九分无袜头',
  }, ['踩脚', '九分', '无袜头', '芭蕾']),
];

export const STOCKING_STYLE_MAP = Object.fromEntries(STOCKING_CATALOG.map((s) => [s.id, s]));

export function getStyleById(id) {
  return STOCKING_STYLE_MAP[id] || STOCKING_CATALOG[0];
}
