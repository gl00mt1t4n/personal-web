const LOCK_DEFS = [
  { key: 'copy', label: 'COPY', title: 'Lock copy & subtext during mutate' },
  { key: 'layout', label: 'LAY', title: 'Lock layout during mutate' },
  { key: 'mode', label: 'MODE', title: 'Lock shader modes & fusion during mutate' },
  { key: 'palette', label: 'PAL', title: 'Lock color palette during mutate' },
  { key: 'emblem', label: 'EMB', title: 'Lock emblem during mutate' },
  { key: 'fx', label: 'FX', title: 'Lock FX sliders during mutate' },
];

const BLEND_OP_LABELS = {
  CROSSFADE: 'CROSSFADE',
  SPLIT: 'SPLIT',
  LUMA_MASK: 'LUMA MASK',
  SCREEN: 'SCREEN',
  DIFFERENCE: 'DIFF',
  CHROMA_SPLIT: 'CHROMA',
};

const TEXT_FIELDS = [
  ['input-line1', 'line1'],
  ['input-line2', 'line2'],
  ['input-line3', 'line3'],
  ['input-manifesto', 'manifesto'],
  ['input-meta', 'meta'],
];

const SLIDER_DEFS = [
  { id: 'input-mode-mix', readoutId: 'mode-mix-readout', field: 'modeMix', min: 0, max: 1.0 },
  { id: 'input-intensity', readoutId: 'intensity-readout', field: 'intensity', min: 0, max: 1.5 },
  { id: 'input-dispersion', readoutId: 'dispersion-readout', field: 'dispersion', min: 0, max: 1.5 },
  { id: 'input-grain', readoutId: 'grain-readout', field: 'grain', min: 0, max: 1.0 },
  { id: 'input-dither', readoutId: 'dither-readout', field: 'ditherMix', min: 0, max: 1.0 },
  { id: 'input-halation', readoutId: 'halation-readout', field: 'halation', min: 0, max: 1.0 },
  { id: 'input-scanlines', readoutId: 'scanlines-readout', field: 'scanlines', min: 0, max: 1.0 },
  { id: 'input-speed', readoutId: 'speed-readout', field: 'speed', min: 0.25, max: 2.0, suffix: '×' },
];

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function formatLabel(key) {
  return String(key || '').replace(/_/g, ' ');
}

function formatBlendOpLabel(op) {
  return BLEND_OP_LABELS[op] || formatLabel(op);
}

function setText(el, text) {
  if (el) el.textContent = text;
}

function setPressed(el, pressed) {
  if (el) el.setAttribute('aria-pressed', String(Boolean(pressed)));
}

function setDisabled(el, disabled) {
  if (el) el.disabled = Boolean(disabled);
}

function setValueIfUnfocused(el, value) {
  if (el && document.activeElement !== el) {
    el.value = value;
  }
}

function makeButton({ className = 'hud-btn', text = '', title = '', dataset = {}, pressed = false }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  if (text) btn.textContent = text;
  if (title) btn.title = title;
  for (const [k, v] of Object.entries(dataset)) {
    btn.dataset[k] = v;
  }
  btn.setAttribute('aria-pressed', String(Boolean(pressed)));
  return btn;
}

export function createStudioUi({ spec, actions }) {
  const {
    LOOP_SECONDS,
    MODES,
    BLEND_OPS,
    LAYOUTS,
    EMBLEMS,
    SUBTEXT_MODES,
    PALETTE_KEYS,
    PALETTES,
    PACKS,
    PRESETS,
    FUSION_RECIPES,
  } = spec;

  const dom = {
    hud: document.getElementById('hud'),
    hudToggle: document.getElementById('hud-toggle'),
    cornerControls: document.querySelector('.corner-controls'),
    btnUndoCorner: document.getElementById('btn-undo'),
    btnRecCorner: document.getElementById('btn-rec-corner'),
    statusMode: document.getElementById('status-mode'),
    statusLayout: document.getElementById('status-layout'),
    statusPalette: document.getElementById('status-palette'),
    hudSeed: document.getElementById('hud-seed'),
    btnHudUndo: document.getElementById('btn-hud-undo'),
    btnHudRedo: document.getElementById('btn-hud-redo'),
    lockBar: document.getElementById('lock-bar'),
    packFilters: document.getElementById('pack-filters'),
    presetList: document.getElementById('preset-list'),
    fusionRecipes: document.getElementById('fusion-recipes'),
    modeGrid: document.getElementById('mode-grid'),
    modeBGrid: document.getElementById('mode-b-grid'),
    blendOpGrid: document.getElementById('blend-op-grid'),
    layoutGrid: document.getElementById('layout-grid'),
    emblemGrid: document.getElementById('emblem-grid'),
    paletteGrid: document.getElementById('palette-grid'),
    subtextModeGrid: document.getElementById('subtext-mode-grid'),
    inputTime: document.getElementById('input-time'),
    timeReadout: document.getElementById('time-readout'),
    btnInvert: document.getElementById('btn-invert'),
    btnPlay: document.getElementById('btn-play'),
    btnAudio: document.getElementById('btn-audio'),
    btnRecord: document.getElementById('btn-record'),
  };

  const textInputs = TEXT_FIELDS.map(([id, field]) => ({
    el: document.getElementById(id),
    field,
  })).filter((item) => item.el);

  const sliders = SLIDER_DEFS.map((def) => ({
    ...def,
    el: document.getElementById(def.id),
    readout: document.getElementById(def.readoutId),
  })).filter((item) => item.el);

  let activePackFilter = 'ALL';
  const cleanups = [];
  const flashTimers = new Map();

  function flashButton(btn, message, durationMs = 1100) {
    if (!btn) return;
    if (!btn.dataset.defaultLabel) {
      btn.dataset.defaultLabel = btn.textContent;
    }
    const existing = flashTimers.get(btn);
    if (existing) clearTimeout(existing);
    btn.textContent = message;
    btn.classList.add('is-confirmed');
    const timerId = setTimeout(() => {
      btn.textContent = btn.dataset.defaultLabel || btn.textContent;
      btn.classList.remove('is-confirmed');
      flashTimers.delete(btn);
    }, durationMs);
    flashTimers.set(btn, timerId);
  }

  function handleExportClick(btn, format) {
    const label = String(format || 'png').toUpperCase();
    Promise.resolve(actions.exportImage?.(format)).then((ok) => {
      flashButton(btn, ok === false ? 'EXPORT FAIL' : `SAVED ${label}`);
    });
  }

  function listen(target, type, handler, options) {
    if (!target) return;
    target.addEventListener(type, handler, options);
    cleanups.push(() => target.removeEventListener(type, handler, options));
  }

  function getFilteredPresets() {
    return activePackFilter === 'ALL'
      ? PRESETS
      : PRESETS.filter((p) => p.pack === activePackFilter);
  }

  function renderPresetList(currentPresetId) {
    if (!dom.presetList) return;
    const frag = document.createDocumentFragment();
    for (const preset of getFilteredPresets()) {
      const btn = makeButton({
        className: 'hud-preset-btn',
        dataset: { preset: preset.id },
        pressed: currentPresetId === preset.id,
      });
      const title = document.createElement('span');
      title.textContent = preset.label;

      const meta = document.createElement('span');
      meta.className = 'hud-preset-meta';
      const hasFusion = preset.modeB && preset.modeB !== 'NONE' && (preset.modeMix ?? 0) > 0.005;
      meta.textContent = hasFusion
        ? `${preset.mode}+${preset.modeB} · ${preset.palette}`
        : `${preset.mode} · ${preset.palette}`;

      btn.append(title, meta);
      frag.appendChild(btn);
    }
    dom.presetList.replaceChildren(frag);
  }

  function build(initialState) {
    if (dom.lockBar) {
      const frag = document.createDocumentFragment();
      for (const def of LOCK_DEFS) {
        frag.appendChild(makeButton({
          className: 'hud-lock-btn',
          text: def.label,
          title: def.title,
          dataset: { lock: def.key },
          pressed: initialState.locks[def.key],
        }));
      }
      dom.lockBar.replaceChildren(frag);
    }

    if (dom.packFilters) {
      const frag = document.createDocumentFragment();
      for (const pack of ['ALL', ...PACKS]) {
        frag.appendChild(makeButton({
          className: 'hud-pack-btn',
          text: pack === 'ALL' ? `ALL (${PRESETS.length})` : formatLabel(pack),
          dataset: { pack },
          pressed: activePackFilter === pack,
        }));
      }
      dom.packFilters.replaceChildren(frag);
    }

    renderPresetList(initialState.presetId);

    if (dom.fusionRecipes) {
      const frag = document.createDocumentFragment();
      for (let i = 0; i < FUSION_RECIPES.length; i += 1) {
        const recipe = FUSION_RECIPES[i];
        frag.appendChild(makeButton({
          className: 'hud-btn hud-recipe-btn',
          text: recipe.label || `${recipe.mode} × ${recipe.modeB}`,
          dataset: { recipe: recipe.id, recipeIndex: String(i) },
        }));
      }
      dom.fusionRecipes.replaceChildren(frag);
    }

    if (dom.modeGrid) {
      const frag = document.createDocumentFragment();
      for (const mode of ['AUTO', ...MODES]) {
        frag.appendChild(makeButton({
          className: mode === 'AUTO' ? 'hud-btn hud-btn-span3' : 'hud-btn',
          text: mode === 'AUTO' ? 'AUTO TIMELINE' : mode,
          dataset: { mode },
          pressed: initialState.mode === mode,
        }));
      }
      dom.modeGrid.replaceChildren(frag);
    }

    if (dom.modeBGrid) {
      const frag = document.createDocumentFragment();
      for (const modeB of ['NONE', ...MODES]) {
        frag.appendChild(makeButton({
          className: modeB === 'NONE' ? 'hud-btn hud-btn-span3' : 'hud-btn',
          text: modeB === 'NONE' ? 'NONE (SINGLE SHADER)' : modeB,
          dataset: { modeB },
          pressed: initialState.modeB === modeB,
        }));
      }
      dom.modeBGrid.replaceChildren(frag);
    }

    if (dom.blendOpGrid) {
      const frag = document.createDocumentFragment();
      for (const op of BLEND_OPS) {
        frag.appendChild(makeButton({
          className: 'hud-btn',
          text: formatBlendOpLabel(op),
          dataset: { blendOp: op },
          pressed: initialState.blendOp === op,
        }));
      }
      dom.blendOpGrid.replaceChildren(frag);
    }

    if (dom.layoutGrid) {
      const frag = document.createDocumentFragment();
      for (const layout of ['AUTO', ...LAYOUTS]) {
        frag.appendChild(makeButton({
          className: 'hud-btn',
          text: formatLabel(layout),
          dataset: { layout },
          pressed: initialState.layout === layout,
        }));
      }
      dom.layoutGrid.replaceChildren(frag);
    }

    if (dom.emblemGrid) {
      const frag = document.createDocumentFragment();
      for (const emblem of ['AUTO', ...EMBLEMS]) {
        frag.appendChild(makeButton({
          className: emblem === 'AUTO' ? 'hud-btn hud-btn-span2' : 'hud-btn',
          text: formatLabel(emblem),
          dataset: { emblem },
          pressed: initialState.emblem === emblem,
        }));
      }
      dom.emblemGrid.replaceChildren(frag);
    }

    if (dom.paletteGrid) {
      const frag = document.createDocumentFragment();
      frag.appendChild(makeButton({
        className: 'hud-btn hud-btn-span2',
        text: 'AUTO (FOLLOW BEATS)',
        dataset: { palette: 'AUTO' },
        pressed: !initialState.paletteLocked,
      }));
      for (const key of PALETTE_KEYS) {
        const pal = PALETTES[key];
        if (!pal) continue;
        const btn = makeButton({
          className: 'hud-btn hud-palette-btn',
          dataset: { palette: key },
          pressed: initialState.paletteLocked && initialState.palette === key,
        });
        const swatch = document.createElement('span');
        swatch.className = 'swatch';
        swatch.setAttribute('aria-hidden', 'true');
        swatch.style.setProperty('--swatch-bg', pal.bg);
        swatch.style.setProperty('--swatch-accent', pal.accent);

        const label = document.createElement('span');
        label.textContent = formatLabel(pal.name || key);

        btn.append(swatch, label);
        frag.appendChild(btn);
      }
      dom.paletteGrid.replaceChildren(frag);
    }

    if (dom.subtextModeGrid) {
      const frag = document.createDocumentFragment();
      for (const subMode of SUBTEXT_MODES) {
        frag.appendChild(makeButton({
          className: 'hud-btn',
          text: formatLabel(subMode),
          dataset: { subtextMode: subMode },
          pressed: initialState.subtextMode === subMode,
        }));
      }
      dom.subtextModeGrid.replaceChildren(frag);
    }
  }

  function setHudOpen(open) {
    if (!dom.hud) return;
    const isOpen = Boolean(open);
    dom.hud.hidden = !isOpen;
    if (dom.hudToggle) {
      dom.hudToggle.setAttribute('aria-expanded', String(isOpen));
    }
  }

  function isHudOpen() {
    return Boolean(dom.hud && !dom.hud.hidden);
  }

  function toggleHud() {
    setHudOpen(!isHudOpen());
  }

  function setActivePack(pack, currentPresetId) {
    activePackFilter = pack;
    if (dom.packFilters) {
      for (const btn of dom.packFilters.querySelectorAll('[data-pack]')) {
        setPressed(btn, btn.dataset.pack === activePackFilter);
      }
    }
    renderPresetList(currentPresetId);
  }

  function applyTheme(desc) {
    const palette = PALETTES[desc.paletteKey] || PALETTES.HIMAWARI || PALETTES[PALETTE_KEYS[0]];
    if (!palette) return;

    const root = document.documentElement;
    root.dataset.palette = palette.id;
    root.dataset.light = String(Boolean(palette.isLight));
    root.style.setProperty('--bg', palette.bg);
    root.style.setProperty('--fg', palette.fg);
    root.style.setProperty('--accent', palette.accent);
    root.style.setProperty('--accent2', palette.accent2);
    if (!palette.isLight) {
      root.style.setProperty('--studio-bg', '#070709');
    } else {
      root.style.removeProperty('--studio-bg');
    }

    const fusionActive = desc.modeB && desc.modeB !== 'NONE' && (desc.modeMix ?? 0) > 0.005;
    setText(dom.statusMode, fusionActive ? `${desc.mode} + ${desc.modeB}` : desc.mode);
    setText(dom.statusLayout, formatLabel(desc.layout));
    setText(dom.statusPalette, formatLabel(palette.name || palette.id));
  }

  function updateTime(seconds) {
    const display = clamp(seconds, 0, LOOP_SECONDS);
    setValueIfUnfocused(dom.inputTime, display.toFixed(2));
    setText(dom.timeReadout, `${display.toFixed(2).padStart(5, '0')} / ${LOOP_SECONDS.toFixed(2)}s`);
  }

  function sync(state, meta) {
    for (const { el, field } of textInputs) {
      setValueIfUnfocused(el, state[field]);
    }
    for (const { el, readout, field, suffix } of sliders) {
      const val = state[field];
      setValueIfUnfocused(el, val.toFixed(2));
      setText(readout, suffix ? `${val.toFixed(2)}${suffix}` : val.toFixed(2));
    }

    setText(dom.hudSeed, `SEED #${String(state.seed).padStart(2, '0')}`);

    setDisabled(dom.btnUndoCorner, !meta.canUndo);
    setDisabled(dom.btnHudUndo, !meta.canUndo);
    setDisabled(dom.btnHudRedo, !meta.canRedo);

    if (dom.lockBar) {
      for (const btn of dom.lockBar.querySelectorAll('[data-lock]')) {
        setPressed(btn, state.locks[btn.dataset.lock]);
      }
    }
    if (dom.presetList) {
      for (const btn of dom.presetList.querySelectorAll('[data-preset]')) {
        setPressed(btn, btn.dataset.preset === state.presetId);
      }
    }
    if (dom.fusionRecipes) {
      for (const btn of dom.fusionRecipes.querySelectorAll('[data-recipe]')) {
        const recipe = FUSION_RECIPES.find((r) => r.id === btn.dataset.recipe);
        const active = Boolean(
          recipe
          && state.mode === recipe.mode
          && state.modeB === recipe.modeB
          && state.blendOp === recipe.blendOp
          && state.modeMix > 0.005,
        );
        setPressed(btn, active);
      }
    }
    if (dom.modeGrid) {
      for (const btn of dom.modeGrid.querySelectorAll('[data-mode]')) {
        setPressed(btn, btn.dataset.mode === state.mode);
      }
    }
    if (dom.modeBGrid) {
      for (const btn of dom.modeBGrid.querySelectorAll('[data-mode-b]')) {
        setPressed(btn, btn.dataset.modeB === state.modeB);
      }
    }
    if (dom.blendOpGrid) {
      for (const btn of dom.blendOpGrid.querySelectorAll('[data-blend-op]')) {
        setPressed(btn, btn.dataset.blendOp === state.blendOp);
      }
    }
    if (dom.layoutGrid) {
      for (const btn of dom.layoutGrid.querySelectorAll('[data-layout]')) {
        setPressed(btn, btn.dataset.layout === state.layout);
      }
    }
    if (dom.emblemGrid) {
      for (const btn of dom.emblemGrid.querySelectorAll('[data-emblem]')) {
        setPressed(btn, btn.dataset.emblem === state.emblem);
      }
    }
    if (dom.paletteGrid) {
      for (const btn of dom.paletteGrid.querySelectorAll('[data-palette]')) {
        const isAuto = btn.dataset.palette === 'AUTO';
        setPressed(btn, isAuto ? !state.paletteLocked : state.paletteLocked && btn.dataset.palette === state.palette);
      }
    }
    if (dom.subtextModeGrid) {
      for (const btn of dom.subtextModeGrid.querySelectorAll('[data-subtext-mode]')) {
        setPressed(btn, btn.dataset.subtextMode === state.subtextMode);
      }
    }

    setPressed(dom.btnInvert, state.invert);
    setText(dom.btnInvert, state.invert ? 'Invert: ON [I]' : 'Invert Polarity [I]');

    setPressed(dom.btnPlay, meta.playing);
    setText(dom.btnPlay, meta.playing ? 'Pause [Space]' : 'Play/Pause [Space]');

    setPressed(dom.btnAudio, state.audioReactive);
    setText(
      dom.btnAudio,
      state.audioReactive ? (meta.audioUsingSynth ? 'Audio: Pulse [A]' : 'Audio: Mic [A]') : 'Audio [A]',
    );

    setPressed(dom.btnRecord, meta.recording);
    setText(dom.btnRecord, meta.recording ? 'Stop Rec [V]' : 'Record WebM [V]');
    setPressed(dom.btnRecCorner, meta.recording);
    setText(dom.btnRecCorner, meta.recording ? 'STOP [V]' : 'REC [V]');

    updateTime(meta.time);
  }

  // --- Event delegation for HUD & corner controls ---
  listen(dom.cornerControls, 'click', (event) => {
    const btn = event.target.closest('button');
    if (!btn || btn.disabled) return;
    actions.onUserInteract?.();
    if (btn.dataset.exportFormat) {
      handleExportClick(btn, btn.dataset.exportFormat);
      return;
    }
    switch (btn.id) {
      case 'btn-mutate': actions.mutate(); break;
      case 'btn-undo': actions.undo(); break;
      case 'btn-palette-quick': actions.cyclePalette(); break;
      case 'hud-toggle': toggleHud(); break;
      case 'btn-rec-corner': actions.toggleRecording(); break;
      default: break;
    }
  });

  listen(dom.hud, 'click', (event) => {
    const btn = event.target.closest('button');
    if (!btn || btn.disabled) return;
    actions.onUserInteract?.();

    const { dataset, id } = btn;
    if (dataset.lock) { actions.toggleLock(dataset.lock); return; }
    if (dataset.pack) { actions.selectPack(dataset.pack); return; }
    if (dataset.preset) { actions.applyPreset(dataset.preset); return; }
    if (dataset.recipe) {
      const idx = Number(dataset.recipeIndex);
      actions.applyFusionRecipe(dataset.recipe, Number.isFinite(idx) ? idx : -1);
      return;
    }
    if (dataset.mode) { actions.setMode(dataset.mode); return; }
    if (dataset.modeB) { actions.setModeB(dataset.modeB); return; }
    if (dataset.blendOp) { actions.setBlendOp(dataset.blendOp); return; }
    if (dataset.layout) { actions.setLayout(dataset.layout); return; }
    if (dataset.emblem) { actions.setEmblem(dataset.emblem); return; }
    if (dataset.palette) { actions.setPalette(dataset.palette); return; }
    if (dataset.subtextMode) { actions.setSubtextMode(dataset.subtextMode); return; }
    if (dataset.exportFormat) {
      handleExportClick(btn, dataset.exportFormat);
      return;
    }

    switch (id) {
      case 'btn-hud-mutate': actions.mutate(); break;
      case 'btn-hud-undo': actions.undo(); break;
      case 'btn-hud-redo': actions.redo(); break;
      case 'btn-invert': actions.toggleInvert(); break;
      case 'btn-play': actions.togglePlayback(); break;
      case 'btn-audio': actions.toggleAudio(); break;
      case 'btn-record': actions.toggleRecording(); break;
      case 'btn-copy-image':
        Promise.resolve(actions.copyImage?.()).then((ok) => {
          flashButton(btn, ok ? 'COPIED' : 'COPY FAIL');
        });
        break;
      case 'btn-reset': actions.reset(); break;
      default: break;
    }
  });

  for (const { el, field } of textInputs) {
    let pendingSnapshot = false;
    listen(el, 'focus', () => { pendingSnapshot = true; });
    listen(el, 'input', () => {
      actions.onUserInteract?.();
      actions.editText(field, el.value, pendingSnapshot);
      pendingSnapshot = false;
    });
    listen(el, 'blur', () => { pendingSnapshot = false; });
  }

  for (const { el, readout, field, min, max, suffix } of sliders) {
    let pendingSnapshot = false;
    const arm = () => { pendingSnapshot = true; };
    listen(el, 'pointerdown', arm);
    listen(el, 'focus', arm);
    listen(el, 'input', () => {
      actions.onUserInteract?.();
      const parsed = parseFloat(el.value);
      const val = clamp(Number.isFinite(parsed) ? parsed : min, min, max);
      setText(readout, suffix ? `${val.toFixed(2)}${suffix}` : val.toFixed(2));
      actions.editSlider(field, val, pendingSnapshot);
      pendingSnapshot = false;
    });
    listen(el, 'change', () => {
      pendingSnapshot = false;
      actions.onSliderCommit?.();
    });
  }

  listen(dom.inputTime, 'input', () => {
    actions.onUserInteract?.();
    const t = clamp(parseFloat(dom.inputTime.value) || 0, 0, LOOP_SECONDS);
    actions.scrubTime(t);
  });

  listen(window, 'keydown', (event) => {
    if (event.key === 'Escape' && isHudOpen()) {
      event.preventDefault();
      setHudOpen(false);
      dom.hudToggle?.focus();
    }
  });

  return {
    build,
    sync,
    updateTime,
    applyTheme,
    setHudOpen,
    isHudOpen,
    toggleHud,
    setActivePack,
    getFilteredPresets,
    flashExport(format = 'png', ok = true) {
      const label = ok ? `SAVED ${String(format).toUpperCase()}` : 'EXPORT FAIL';
      flashButton(document.getElementById('btn-save-corner'), label);
      flashButton(document.getElementById('btn-export'), label);
    },
    dispose() {
      for (const timerId of flashTimers.values()) {
        clearTimeout(timerId);
      }
      flashTimers.clear();
      while (cleanups.length) {
        cleanups.pop()();
      }
    },
  };
}
