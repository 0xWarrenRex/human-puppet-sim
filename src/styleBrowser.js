import { STOCKING_CATALOG, STYLE_CATEGORIES, getStyleById } from './stocking/index.js';

function hexToRgba(hex, alpha) {
  const clean = (hex || '#111111').replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
}

/**
 * Generates an accurate layered CSS visual thumbnail preview for each of the 100 hosiery styles.
 */
function buildSwatchStyle(s) {
  const denierAlpha = Math.min(0.96, Math.max(0.24, 1 - Math.exp(-Math.max(6, s.denier || 25) / 36)));
  const isNet = s.patternType === 1 || s.patternType === 2;
  const baseA = isNet ? 0.10 : denierAlpha;
  const c0 = hexToRgba(s.color, baseA);
  const cTop = s.gradient > 0.05 ? hexToRgba(s.colorTop || s.color, baseA) : c0;
  const pc = s.patternColor || s.color || '#111';
  const bc = s.bandColor || s.color || '#111';
  const sc = s.seamColor || s.color || '#111';

  const layers = [];

  // 1. Cuff / top trim accent (lace scallops, JK stripes, bow, faux garter / thigh-high)
  if (s.cuffType === 1) {
    layers.push(`radial-gradient(circle at 6px 8px, ${hexToRgba(bc, 0.92)} 3.2px, transparent 3.6px) top / 12px 14px repeat-x`);
    layers.push(`linear-gradient(180deg, ${hexToRgba(bc, 0.62)} 0 11px, transparent 13px)`);
  } else if (s.cuffType === 2) {
    const s3 = s.patternStrength > 0.65
      ? `, ${hexToRgba(bc, 0.96)} 13px 15px, transparent 15px`
      : '';
    layers.push(`linear-gradient(180deg, transparent 0 3px, ${hexToRgba(bc, 0.96)} 3px 5.5px, transparent 5.5px 8px, ${hexToRgba(bc, 0.96)} 8px 10.5px, transparent 10.5px${s3})`);
  } else if (s.cuffType === 3) {
    layers.push(`linear-gradient(180deg, transparent 0 5px, ${hexToRgba(bc, 0.95)} 5px 8.5px, transparent 8.5px)`);
  } else if (s.cuffType === 4) {
    layers.push(`linear-gradient(90deg, transparent 0 26%, ${hexToRgba(bc, 0.92)} 26% 31%, transparent 31% 69%, ${hexToRgba(bc, 0.92)} 69% 74%, transparent 74%) top / 100% 42% no-repeat`);
    layers.push(`linear-gradient(180deg, transparent 0 40%, ${hexToRgba(bc, 0.95)} 40% 48%, transparent 48%)`);
  } else if (s.cuffType === 5) {
    layers.push(`linear-gradient(180deg, ${hexToRgba(s.color, 0.20)} 0 44%, ${hexToRgba(bc, 0.94)} 44% 50%, ${hexToRgba(s.color, 0.92)} 50% 100%)`);
  }

  // 2. Vintage back-seam / Cuban heel / outer tuxedo stripe
  if (s.seamType === 1 || s.seamType === 2) {
    layers.push(`linear-gradient(90deg, transparent 0 47.5%, ${hexToRgba(sc, 0.95)} 47.5% 52.5%, transparent 52.5%)`);
    if (s.seamType === 2) {
      layers.push(`linear-gradient(0deg, ${hexToRgba(sc, 0.88)} 0 12px, transparent 12px) center bottom / 24% 14px no-repeat`);
    }
  } else if (s.seamType === 3) {
    layers.push(`radial-gradient(circle, ${hexToRgba(sc, 0.95)} 2px, transparent 2.4px) center / 10px 9px repeat-y`);
    layers.push(`linear-gradient(90deg, transparent 0 48.5%, ${hexToRgba(sc, 0.85)} 48.5% 51.5%, transparent 51.5%)`);
  } else if (s.seamType === 4) {
    layers.push(`linear-gradient(90deg, transparent 0 80%, ${hexToRgba(sc, 0.95)} 80% 87%, transparent 87%)`);
  }

  // 3. Procedural knit pattern preview
  const pt = s.patternType || 0;
  if (pt === 1) {
    const gap = Math.max(5, Math.min(14, Math.round(220 / (s.patternScale || 22))));
    const w = Math.max(1.1, Math.min(2.2, 0.8 + (s.patternStrength || 0.4) * 1.8));
    layers.push(`repeating-linear-gradient(45deg, ${hexToRgba(pc, 0.92)} 0 ${w}px, transparent ${w}px ${gap}px)`);
    layers.push(`repeating-linear-gradient(-45deg, ${hexToRgba(pc, 0.92)} 0 ${w}px, transparent ${w}px ${gap}px)`);
  } else if (pt === 2) {
    const g = 9;
    layers.push(`repeating-linear-gradient(60deg, ${hexToRgba(pc, 0.88)} 0 1.4px, transparent 1.4px ${g}px)`);
    layers.push(`repeating-linear-gradient(-60deg, ${hexToRgba(pc, 0.88)} 0 1.4px, transparent 1.4px ${g}px)`);
    layers.push(`repeating-linear-gradient(0deg, ${hexToRgba(pc, 0.72)} 0 1.2px, transparent 1.2px ${g}px)`);
  } else if (pt === 3) {
    const sz = s.patternScale < 16 ? 13 : 9;
    const r = s.patternScale < 16 ? 2.6 : 1.6;
    layers.push(`radial-gradient(circle, ${hexToRgba(pc, 0.92)} ${r}px, transparent ${r + 0.5}px) 0 0 / ${sz}px ${sz}px`);
    layers.push(`radial-gradient(circle, ${hexToRgba(pc, 0.92)} ${r}px, transparent ${r + 0.5}px) ${sz / 2}px ${sz / 2}px / ${sz}px ${sz}px`);
  } else if (pt === 4) {
    layers.push(`repeating-linear-gradient(90deg, ${hexToRgba(pc, 0.55)} 0 2px, transparent 2px 6px)`);
  } else if (pt === 5) {
    layers.push(`repeating-linear-gradient(0deg, ${hexToRgba(pc, 0.92)} 0 6px, transparent 6px 12px)`);
  } else if (pt === 6) {
    layers.push(`repeating-linear-gradient(60deg, ${hexToRgba(pc, 0.65)} 0 1.3px, transparent 1.3px 11px)`);
    layers.push(`repeating-linear-gradient(-60deg, ${hexToRgba(pc, 0.65)} 0 1.3px, transparent 1.3px 11px)`);
  } else if (pt === 7) {
    layers.push(`repeating-linear-gradient(135deg, ${hexToRgba(pc, 0.55)} 0 3px, transparent 3px 9px)`);
    layers.push(`repeating-linear-gradient(45deg, ${hexToRgba(pc, 0.35)} 0 3px, transparent 3px 9px)`);
  } else if (pt === 8) {
    layers.push(`radial-gradient(circle, ${hexToRgba(pc, 0.95)} 2.2px, transparent 2.8px) 0 0 / 12px 12px`);
    layers.push(`radial-gradient(circle, ${hexToRgba(pc, 0.95)} 2.2px, transparent 2.8px) 6px 6px / 12px 12px`);
  } else if (pt === 9) {
    layers.push(`radial-gradient(circle at 50% 50%, ${hexToRgba(pc, 0.85)} 2px, transparent 2.5px, ${hexToRgba(pc, 0.55)} 5px, transparent 6px) 0 0 / 15px 15px`);
  } else if (pt === 10 || pt === 13) {
    const col = hexToRgba(pc, 0.98);
    layers.push(`radial-gradient(circle, #fff 1px, ${col} 2.2px, transparent 3.4px) 0 0 / 13px 13px`);
    layers.push(`radial-gradient(circle, #fff 0.9px, ${col} 1.8px, transparent 2.8px) 6px 6px / 13px 13px`);
  } else if (pt === 11) {
    layers.push(`repeating-conic-gradient(${hexToRgba(pc, 0.72)} 0% 25%, transparent 0% 50%) 0 0 / 8px 8px`);
  } else if (pt === 12) {
    layers.push(`repeating-linear-gradient(90deg, rgba(255,255,255,0.22) 0 2px, rgba(0,0,0,0.24) 2px 5px, transparent 5px 10px)`);
  } else if (pt === 14) {
    layers.push(`linear-gradient(90deg, transparent 42%, ${hexToRgba(pc, 0.85)} 42% 58%, transparent 58%) 0 0 / 16px 18px`);
    layers.push(`linear-gradient(0deg, transparent 58%, ${hexToRgba(pc, 0.85)} 58% 72%, transparent 72%) 0 0 / 16px 18px`);
  } else if (pt === 15) {
    layers.push(`repeating-linear-gradient(32deg, transparent 0 11px, ${hexToRgba(pc, 0.92)} 11px 14px)`);
    layers.push(`repeating-linear-gradient(-32deg, transparent 0 11px, ${hexToRgba(pc, 0.92)} 11px 14px)`);
  }

  // 4. Gloss / oil-shine / iridescence vertical specular sheen band
  if (s.iridescent > 0.1) {
    layers.push(`linear-gradient(110deg, transparent 15%, rgba(120,240,255,0.42) 38%, rgba(255,145,235,0.42) 55%, rgba(255,235,140,0.34) 72%, transparent 88%)`);
  } else if ((s.specular || 0) >= 0.55) {
    layers.push(`linear-gradient(90deg, transparent 18%, rgba(255,255,255,0.46) 36%, rgba(255,255,255,0.12) 48%, transparent 64%)`);
  } else if ((s.pearlGlintStrength || 0) >= 1.45) {
    layers.push(`radial-gradient(circle, rgba(255,255,255,0.92) 0.9px, transparent 1.6px) 2px 3px / 11px 11px`);
  }

  // 5. Open-toe / footless bottom indicator
  if (s.cutStyle === 1 || s.cutStyle === 2) {
    layers.push(`linear-gradient(0deg, #deb49c 0 8px, rgba(0,0,0,0.35) 8px 9.5px, transparent 9.5px)`);
  }

  // 6. Main fabric body gradient over realistic cylindrical skin lighting
  if (s.cuffType !== 5) {
    layers.push(`linear-gradient(180deg, ${cTop} 0%, ${c0} 100%)`);
  }
  layers.push(`linear-gradient(90deg, #a77964 0%, #e4baa4 38%, #f0cbb7 55%, #b4846e 100%)`);

  return layers.join(', ');
}

/**
 * Interactive 100-Style Visual Gallery Drawer controller.
 */
export function createStyleBrowser({ onSelect, initialId = 'black' }) {
  const drawer = document.getElementById('styleDrawer');
  const toggleBtn = document.getElementById('btnGallery');
  const closeBtn = document.getElementById('btnCloseGallery');
  const randomBtn = document.getElementById('btnRandomStyle');
  const prevBtn = document.getElementById('btnPrevStyle');
  const nextBtn = document.getElementById('btnNextStyle');
  const activeChip = document.getElementById('activeStyleChip');
  const searchInput = document.getElementById('styleSearch');
  const catsEl = document.getElementById('styleCats');
  const gridEl = document.getElementById('styleGrid');
  const countEl = document.getElementById('styleCount');

  let activeId = initialId;
  let activeCategory = 'all';
  let searchQuery = '';
  let filteredList = STOCKING_CATALOG;
  let isOpen = false;

  // Count per category
  const catCounts = { all: STOCKING_CATALOG.length };
  for (const s of STOCKING_CATALOG) {
    catCounts[s.category] = (catCounts[s.category] || 0) + 1;
  }

  // Render category chips
  catsEl.innerHTML = '';
  for (const cat of STYLE_CATEGORIES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cat-pill' + (cat.id === 'all' ? ' active' : '');
    btn.dataset.cat = cat.id;
    btn.innerHTML = `${cat.name}<span>${catCounts[cat.id] || 0}</span>`;
    btn.addEventListener('click', () => {
      activeCategory = cat.id;
      catsEl.querySelectorAll('.cat-pill').forEach((b) => b.classList.toggle('active', b.dataset.cat === activeCategory));
      renderGrid();
      gridEl.scrollTop = 0;
    });
    catsEl.appendChild(btn);
  }

  // Pre-create all 100 card nodes once for instant 0ms filtering!
  const cardById = new Map();
  const frag = document.createDocumentFragment();
  for (const s of STOCKING_CATALOG) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'style-card';
    card.dataset.id = s.id;
    card.title = `#${String(s.num).padStart(2, '0')} ${s.name} · ${s.en}`;

    const swatch = document.createElement('div');
    swatch.className = 'style-swatch';
    swatch.style.background = buildSwatchStyle(s);

    const numTag = document.createElement('span');
    numTag.className = 'swatch-num';
    numTag.textContent = `#${String(s.num).padStart(2, '0')}`;
    swatch.appendChild(numTag);

    const badge = document.createElement('span');
    badge.className = 'swatch-badge';
    badge.textContent = s.badge;
    swatch.appendChild(badge);

    if (s.cuffType === 3) {
      const bow = document.createElement('span');
      bow.className = 'swatch-accent';
      bow.textContent = '🎀';
      swatch.appendChild(bow);
    }

    const meta = document.createElement('div');
    meta.className = 'style-meta';
    const title = document.createElement('div');
    title.className = 'style-name';
    title.textContent = s.name;
    const sub = document.createElement('div');
    sub.className = 'style-en';
    sub.textContent = s.en;
    meta.append(title, sub);

    card.append(swatch, meta);
    card.addEventListener('click', () => {
      onSelect?.(s.id);
    });

    cardById.set(s.id, card);
    frag.appendChild(card);
  }
  gridEl.appendChild(frag);

  function matches(s, q) {
    if (activeCategory !== 'all' && s.category !== activeCategory) return false;
    if (!q) return true;
    const hay = `#${s.num} ${String(s.num).padStart(2, '0')} ${s.id} ${s.name} ${s.en} ${s.badge} ${s.denier}d ${(s.tags || []).join(' ')}`.toLowerCase();
    return q.split(/\s+/).every((tok) => hay.includes(tok));
  }

  function renderGrid() {
    const q = searchQuery.trim().toLowerCase();
    filteredList = [];
    for (const s of STOCKING_CATALOG) {
      const ok = matches(s, q);
      const card = cardById.get(s.id);
      if (card) card.hidden = !ok;
      if (ok) filteredList.push(s);
    }
    countEl.textContent = `${filteredList.length} / ${STOCKING_CATALOG.length}`;
  }

  function setActive(id, { scroll = true } = {}) {
    activeId = id;
    const style = getStyleById(id);
    for (const [cid, card] of cardById) {
      const on = cid === style.id;
      card.classList.toggle('active', on);
      card.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (activeChip) {
      activeChip.textContent = `#${String(style.num).padStart(2, '0')} ${style.name}`;
      activeChip.title = `${style.name} (${style.en}) — 点击打开 100 款样式库`;
    }
    if (scroll && isOpen) {
      const activeCard = cardById.get(style.id);
      if (activeCard && !activeCard.hidden) {
        activeCard.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }

  function setOpen(open) {
    isOpen = !!open;
    drawer.classList.toggle('open', isOpen);
    document.body.classList.toggle('gallery-open', isOpen);
    toggleBtn?.classList.toggle('active', isOpen);
    toggleBtn?.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    if (isOpen) {
      setActive(activeId, { scroll: true });
    }
  }

  function step(delta) {
    const list = filteredList.length ? filteredList : STOCKING_CATALOG;
    let idx = list.findIndex((s) => s.id === activeId);
    if (idx < 0) idx = 0;
    else idx = (idx + delta + list.length) % list.length;
    onSelect?.(list[idx].id);
  }

  function pickRandom() {
    const list = filteredList.length > 1 ? filteredList : STOCKING_CATALOG;
    let pick = list[Math.floor(Math.random() * list.length)];
    if (pick.id === activeId && list.length > 1) {
      pick = list[(list.indexOf(pick) + 1) % list.length];
    }
    onSelect?.(pick.id);
  }

  toggleBtn?.addEventListener('click', () => setOpen(!isOpen));
  activeChip?.addEventListener('click', () => setOpen(!isOpen));
  closeBtn?.addEventListener('click', () => setOpen(false));
  randomBtn?.addEventListener('click', pickRandom);
  prevBtn?.addEventListener('click', () => step(-1));
  nextBtn?.addEventListener('click', () => step(1));

  searchInput?.addEventListener('input', () => {
    searchQuery = searchInput.value;
    renderGrid();
  });

  renderGrid();
  setActive(activeId, { scroll: false });

  return {
    setActive,
    setOpen,
    toggle: () => setOpen(!isOpen),
    isOpen: () => isOpen,
    step,
    pickRandom,
    setCategory: (catId) => {
      activeCategory = catId;
      catsEl.querySelectorAll('.cat-pill').forEach((b) => b.classList.toggle('active', b.dataset.cat === activeCategory));
      renderGrid();
    },
    setSearch: (text) => {
      searchQuery = text || '';
      if (searchInput) searchInput.value = searchQuery;
      renderGrid();
    },
  };
}
