// Stocking appearance presets & cut styles (Weave, Tension/Wrinkles, Pearl/Glints, Frost/Sheer,
// plus 100 curated real-world hosiery styles across 10 categories).
// Supports runtime extension via registerPreset() / registerType().

import { STOCKING_CATALOG, STYLE_CATEGORIES, getStyleById } from './catalog.js';

export { STOCKING_CATALOG, STYLE_CATEGORIES, getStyleById };

export const STOCKING_PRESETS = Object.fromEntries(
  STOCKING_CATALOG.map((item) => [item.id, item])
);

// Stocking cut types. Easy to extend with kneeHigh, calfSock, openToe, etc.
export const STOCKING_TYPES = {
  thighHigh: { label: '长筒丝袜 (可调长度)', band: true, panty: false, adjustable: true },
  pantyhose: { label: '连裤袜 (全包腰部)', band: false, panty: true, adjustable: false },
};

/** Register a custom stocking material preset at runtime. */
export function registerPreset(key, config) {
  STOCKING_PRESETS[key] = { ...STOCKING_PRESETS.black, ...config };
}

/** Register a custom stocking cut type at runtime. */
export function registerType(key, config) {
  STOCKING_TYPES[key] = config;
}

// Physically-calibrated denier -> normal-incidence optical yarn coverage.
// 10D≈0.23, 15D≈0.32, 20D≈0.40, 28D≈0.51, 40D≈0.64, 80D≈0.87
export function denierToOpacity(d) {
  return 1 - Math.exp(-Math.max(1, d) / 39);
}
