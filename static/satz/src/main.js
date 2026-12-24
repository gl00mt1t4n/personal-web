import {
  POSTER_WIDTH, POSTER_HEIGHT, LOOP_SECONDS, MODES, BLEND_OPS, LAYOUTS, EMBLEMS,
  SUBTEXT_MODES, PALETTE_KEYS, PALETTES, PACKS, DEFAULT_COPY, PRESETS, FUSION_RECIPES,
  createDefaultState, normalizeLoopTime, getBeatAt, getAutoPointer, getPresetById,
  createMutatedState,
} from './spec.js';
import { createPosterRenderer } from './poster.js';
import { createHistory } from './history.js';
import { createPointerController } from './pointer.js';
import { createAudioController } from './audio.js';
import { createRecorderController } from './recorder.js';
import { createStudioUi } from './ui.js';

const SHOWCASE_PRESETS = Object.freeze([
  'exist-pressure', 'transcend-horizon', 'avant-klein',
  'latenight-3am', 'unhinged-static', 'transcend-bloom',
]);
const SHOWCASE_INTERVAL_MS = 3200;

const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
const clamp01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const cycleFrom = (list, current) => list[(list.indexOf(current) + 1) % list.length];

function normalizeLocks(locks) {
  const src = locks && typeof locks === 'object' ? locks : {};
  return {
    copy: Boolean(src.copy), layout: Boolean(src.layout), mode: Boolean(src.mode),
    palette: Boolean(src.palette), emblem: Boolean(src.emblem), fx: Boolean(src.fx),
  };
}

const cloneState = (s) => ({ ...s, locks: normalizeLocks(s?.locks) });
const makeInitialState = () => {
  const base = createDefaultState();
  return { ...base, modeMix: clamp01(base.modeMix ?? 0), locks: normalizeLocks(base.locks) };
};

function applyFx(target, fx) {
  if (!fx || typeof fx !== 'object') return;
  if (typeof fx.intensity === 'number') target.intensity = clamp(fx.intensity, 0, 1.5);
  if (typeof fx.dispersion === 'number') target.dispersion = clamp(fx.dispersion, 0, 1.5);
  if (typeof fx.grain === 'number') target.grain = clamp01(fx.grain);
  if (typeof fx.ditherMix === 'number') target.ditherMix = clamp01(fx.ditherMix);
  if (typeof fx.halation === 'number') target.halation = clamp01(fx.halation);
  if (typeof fx.scanlines === 'number') target.scanlines = clamp01(fx.scanlines);
  if (typeof fx.invert === 'boolean') target.invert = fx.invert;
  if (typeof fx.speed === 'number') target.speed = clamp(fx.speed, 0.25, 2.0);
}

const canvas = document.getElementById('poster');
canvas.width = POSTER_WIDTH;
canvas.height = POSTER_HEIGHT;

let state = makeInitialState();
let lastRenderedState = state;
let mutationCounter = 0;
let fusionRecipeIndex = -1;
let currentTime = 0;
let playing = false;
let rafId = null;
let lastRafMs = null;
let fontsLoadedOk = false;

let showcaseActive = false;
let showcaseIndex = 0;
let showcaseLastSwitchMs = 0;

const history = createHistory(30, cloneState);
const renderer = createPosterRenderer(canvas);

function resolveActiveDescriptors(seconds, activeState, inspected) {
  const beat = getBeatAt(seconds);
  const isAuto = activeState.mode === 'AUTO';
  const mode = inspected?.activeMode || (isAuto ? beat.mode : activeState.mode);
  const hasStateModeB = activeState.modeB && activeState.modeB !== 'NONE' && MODES.includes(activeState.modeB);
  const modeB = inspected?.activeModeB || (hasStateModeB ? activeState.modeB : (isAuto ? (beat.modeB || 'NONE') : 'NONE'));
  const modeMix = typeof inspected?.activeModeMix === 'number'
    ? inspected.activeModeMix
    : (hasStateModeB ? (activeState.modeMix ?? 0) : (isAuto ? (beat.modeMix || 0) : 0));
  const blendOp = inspected?.activeBlendOp
    || (hasStateModeB ? activeState.blendOp : (isAuto ? beat.blendOp : activeState.blendOp))
    || BLEND_OPS[0];

  return {
    mode, modeB, modeMix, blendOp,
    layout: inspected?.activeLayout || (activeState.layout === 'AUTO' ? beat.layout : activeState.layout),
    emblem: inspected?.activeEmblem || (activeState.emblem === 'AUTO' ? beat.emblem : activeState.emblem),
    paletteKey: inspected?.activePalette || (activeState.paletteLocked ? activeState.palette : beat.palette),
    subtextMode: inspected?.activeSubtextMode
      || (activeState.copyLocked ? activeState.subtextMode : (beat.subtextMode || activeState.subtextMode)),
  };
}

const stopShowcaseIntro = () => { showcaseActive = false; };

function syncUi() {
  ui.sync(state, {
    canUndo: history.canUndo(),
    canRedo: history.canRedo(),
    playing,
    recording: recorder.isRecording(),
    audioUsingSynth: audio.isUsingSynth(),
    time: currentTime,
  });
}

function renderFrame(seconds, activeState, pointerSample, audioLevel, options) {
  lastRenderedState = activeState;
  const t0 = performance.now();
  renderer.render(seconds, activeState, pointerSample, audioLevel, options);
  const durationMs = performance.now() - t0;
  ui.applyTheme(resolveActiveDescriptors(seconds, activeState, renderer.inspect()));
  return durationMs;
}

function renderInteractiveFrame(seconds, options = { deterministic: false }) {
  return renderFrame(
    seconds,
    state,
    pointer.sample(seconds, performance.now()),
    audio.sample(seconds, state.audioReactive),
    options,
  );
}

function stopPlayback() {
  playing = false;
  lastRafMs = null;
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  syncUi();
}

function applyPresetToState(preset) {
  state.presetId = preset.id;
  state.line1 = preset.line1 ?? DEFAULT_COPY.line1;
  state.line2 = preset.line2 ?? DEFAULT_COPY.line2;
  state.line3 = preset.line3 ?? DEFAULT_COPY.line3;
  state.manifesto = preset.manifesto ?? DEFAULT_COPY.manifesto;
  state.meta = preset.meta ?? DEFAULT_COPY.meta;
  state.copyLocked = true;
  if (preset.layout && (preset.layout === 'AUTO' || LAYOUTS.includes(preset.layout))) state.layout = preset.layout;
  if (preset.mode && (preset.mode === 'AUTO' || MODES.includes(preset.mode))) state.mode = preset.mode;
  state.modeB = preset.modeB && MODES.includes(preset.modeB) ? preset.modeB : 'NONE';
  state.modeMix = typeof preset.modeMix === 'number' ? clamp01(preset.modeMix) : 0;
  state.blendOp = preset.blendOp && BLEND_OPS.includes(preset.blendOp) ? preset.blendOp : BLEND_OPS[0];
  if (preset.emblem && (preset.emblem === 'AUTO' || EMBLEMS.includes(preset.emblem))) state.emblem = preset.emblem;
  if (preset.subtextMode && SUBTEXT_MODES.includes(preset.subtextMode)) state.subtextMode = preset.subtextMode;
  if (preset.palette && PALETTES[preset.palette]) {
    state.palette = preset.palette;
    state.paletteLocked = true;
  }
  applyFx(state, preset.fx);
}

function tick(nowMs) {
  if (!playing) return;
  const dt = lastRafMs === null ? 1 / 60 : clamp((nowMs - lastRafMs) / 1000, 0, 0.1);
  lastRafMs = nowMs;

  if (showcaseActive && nowMs - showcaseLastSwitchMs >= SHOWCASE_INTERVAL_MS) {
    showcaseLastSwitchMs = nowMs;
    showcaseIndex = (showcaseIndex + 1) % SHOWCASE_PRESETS.length;
    const nextPreset = getPresetById(SHOWCASE_PRESETS[showcaseIndex]);
    if (nextPreset) {
      applyPresetToState(nextPreset);
      syncUi();
    }
  }

  currentTime = normalizeLoopTime(currentTime + dt * state.speed);
  renderFrame(
    currentTime,
    state,
    pointer.step(dt, currentTime, nowMs),
    audio.sample(currentTime, state.audioReactive),
    { deterministic: false },
  );
  ui.updateTime(currentTime);
  rafId = requestAnimationFrame(tick);
}

function startPlayback() {
  if (playing) return;
  playing = true;
  lastRafMs = null;
  syncUi();
  rafId = requestAnimationFrame(tick);
}

const togglePlayback = () => (playing ? stopPlayback() : startPlayback());

function commitChange(mutateFn, { deterministic } = {}) {
  history.push(state);
  mutateFn();
  syncUi();
  renderInteractiveFrame(currentTime, { deterministic: deterministic ?? !playing });
}

function undoState() {
  const prev = history.undo(state);
  if (!prev) return false;
  state = prev;
  syncUi();
  renderInteractiveFrame(currentTime, { deterministic: !playing });
  return true;
}

function redoState() {
  const next = history.redo(state);
  if (!next) return false;
  state = next;
  syncUi();
  renderInteractiveFrame(currentTime, { deterministic: !playing });
  return true;
}

function applyPreset(presetKey, { deterministic } = {}) {
  const preset = getPresetById(presetKey) || PRESETS[0];
  if (!preset) return null;
  commitChange(() => applyPresetToState(preset), { deterministic });
  return preset;
}

function applyFusionRecipe(recipeOrId, idx = -1, { deterministic } = {}) {
  const recipe = typeof recipeOrId === 'string'
    ? FUSION_RECIPES.find((r) => r.id === recipeOrId)
    : recipeOrId;
  if (!recipe || typeof recipe !== 'object') return null;
  if (idx >= 0) fusionRecipeIndex = idx;

  commitChange(() => {
    if (recipe.mode && MODES.includes(recipe.mode)) state.mode = recipe.mode;
    if (recipe.modeB && (recipe.modeB === 'NONE' || MODES.includes(recipe.modeB))) state.modeB = recipe.modeB;
    if (typeof recipe.modeMix === 'number') state.modeMix = clamp01(recipe.modeMix);
    if (recipe.blendOp && BLEND_OPS.includes(recipe.blendOp)) state.blendOp = recipe.blendOp;
    if (recipe.palette && PALETTES[recipe.palette]) {
      state.palette = recipe.palette;
      state.paletteLocked = true;
    }
    applyFx(state, recipe.fx);
  }, { deterministic });
  return recipe;
}

function mutatePoster(seedOverride, options = {}) {
  const prevLocks = normalizeLocks(state.locks);
  const nextSeed = Number.isFinite(seedOverride)
    ? Math.floor(seedOverride)
    : ((mutationCounter += 1), (state.seed || 1) + 1 + mutationCounter);

  commitChange(() => {
    const mutated = createMutatedState(nextSeed, state);
    state = {
      ...state,
      ...mutated,
      locks: prevLocks,
      paletteLocked: prevLocks.palette ? state.paletteLocked : true,
      copyLocked: prevLocks.copy ? state.copyLocked : true,
      audioReactive: state.audioReactive,
      seed: typeof mutated.seed === 'number' ? mutated.seed : nextSeed,
    };
  }, { deterministic: options.deterministic });
}

const cyclePalette = () => commitChange(() => {
  state.palette = cycleFrom(PALETTE_KEYS, resolveActiveDescriptors(currentTime, state, null).paletteKey);
  state.paletteLocked = true;
});
const cycleLayout = () => commitChange(() => {
  state.layout = cycleFrom(LAYOUTS, resolveActiveDescriptors(currentTime, state, null).layout);
});
const cycleEmblem = () => commitChange(() => {
  state.emblem = cycleFrom(EMBLEMS, resolveActiveDescriptors(currentTime, state, null).emblem);
});
const cycleSubtextMode = () => commitChange(() => {
  state.subtextMode = cycleFrom(SUBTEXT_MODES, resolveActiveDescriptors(currentTime, state, null).subtextMode);
  state.copyLocked = true;
});
function cyclePreset() {
  const list = ui.getFilteredPresets();
  if (!list.length) return;
  const idx = list.findIndex((p) => p.id === state.presetId);
  applyPreset(list[(idx + 1) % list.length].id);
}
function applyNextFusionRecipe() {
  if (!FUSION_RECIPES.length) return;
  fusionRecipeIndex = (fusionRecipeIndex + 1) % FUSION_RECIPES.length;
  applyFusionRecipe(FUSION_RECIPES[fusionRecipeIndex], fusionRecipeIndex);
}
function slugToken(value, fallback) {
  const slug = String(value || fallback)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || fallback;
}

function buildExportBaseName() {
  const desc = resolveActiveDescriptors(currentTime, state, renderer.inspect());
  const paletteSlug = slugToken(desc.paletteKey, 'poster');
  const modeSlug = slugToken(desc.mode, 'mode');
  return `satz-${paletteSlug}-${modeSlug}-${POSTER_WIDTH}x${POSTER_HEIGHT}`;
}

function exportImage(format = 'png') {
  renderInteractiveFrame(currentTime, { deterministic: true });
  return recorder.exportImage(format, buildExportBaseName());
}

function copyImage() {
  renderInteractiveFrame(currentTime, { deterministic: true });
  return recorder.copyToClipboard();
}

function exportPng() {
  return exportImage('png');
}
function resetInstrument() {
  stopShowcaseIntro();
  history.push(state);
  if (recorder.isRecording()) recorder.stop();
  audio.dispose();
  state = makeInitialState();
  fusionRecipeIndex = -1;
  currentTime = 0;
  pointer.reset();
  ui.setActivePack('ALL', state.presetId);
  syncUi();
  renderInteractiveFrame(currentTime, { deterministic: true });
}

// --- Controllers ---
const pointer = createPointerController({
  canvas,
  getAutoPointer,
  onInteract: stopShowcaseIntro,
  onMoveFrame: () => { if (!playing) renderInteractiveFrame(currentTime, { deterministic: false }); },
});

const audio = createAudioController({
  onChange({ enabled }) {
    state.audioReactive = enabled;
    syncUi();
    if (!playing) renderInteractiveFrame(currentTime, { deterministic: true });
  },
});

const recorder = createRecorderController({
  canvas,
  onEnsurePlayback: () => { if (!playing) startPlayback(); },
  onStatusChange: syncUi,
});

const ui = createStudioUi({
  spec: {
    LOOP_SECONDS, MODES, BLEND_OPS, LAYOUTS, EMBLEMS,
    SUBTEXT_MODES, PALETTE_KEYS, PALETTES, PACKS, PRESETS, FUSION_RECIPES,
  },
  actions: {
    onUserInteract: stopShowcaseIntro,
    mutate: () => mutatePoster(),
    undo: undoState,
    redo: redoState,
    cyclePalette,
    toggleRecording: () => recorder.toggle(),
    toggleInvert: () => commitChange(() => { state.invert = !state.invert; }),
    togglePlayback,
    toggleAudio: () => audio.setEnabled(!state.audioReactive),
    exportImage,
    copyImage,
    exportPng,
    reset: resetInstrument,
    toggleLock: (key) => { state.locks[key] = !state.locks[key]; syncUi(); },
    selectPack: (pack) => ui.setActivePack(pack, state.presetId),
    applyPreset: (id) => applyPreset(id),
    applyFusionRecipe: (id, idx) => applyFusionRecipe(id, idx),
    setMode: (mode) => commitChange(() => { state.mode = mode; }),
    setModeB: (modeB) => commitChange(() => {
      state.modeB = modeB;
      if (modeB === 'NONE') state.modeMix = 0;
      else if (state.modeMix < 0.05) state.modeMix = 0.45;
    }),
    setBlendOp: (op) => commitChange(() => { state.blendOp = op; }),
    setLayout: (layout) => commitChange(() => { state.layout = layout; }),
    setEmblem: (emblem) => commitChange(() => { state.emblem = emblem; }),
    setPalette: (key) => commitChange(() => {
      state.paletteLocked = key !== 'AUTO';
      if (key !== 'AUTO') state.palette = key;
    }),
    setSubtextMode: (subMode) => commitChange(() => { state.subtextMode = subMode; state.copyLocked = true; }),
    editText(field, value, pushSnapshot) {
      if (pushSnapshot) history.push(state);
      state[field] = value;
      state.copyLocked = true;
      syncUi();
      renderInteractiveFrame(currentTime, { deterministic: !playing });
    },
    editSlider(field, value, pushSnapshot) {
      if (pushSnapshot) history.push(state);
      state[field] = value;
      if (field === 'modeMix') syncUi();
      if (field !== 'speed') renderInteractiveFrame(currentTime, { deterministic: !playing });
    },
    onSliderCommit: syncUi,
    scrubTime(t) {
      stopPlayback();
      currentTime = t;
      ui.updateTime(t);
      renderInteractiveFrame(t, { deterministic: true });
    },
  },
});

// --- Keyboard shortcuts ---
function handleKeydown(event) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const target = event.target;
  if (target instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) {
    return;
  }

  const { key, code } = event;
  const lower = key.toLowerCase();
  const keyActions = {
    ' ': togglePlayback,
    '[': undoState,
    ']': redoState,
    h: () => ui.toggleHud(),
    x: () => mutatePoster(),
    p: cyclePalette,
    l: cycleLayout,
    m: cycleEmblem,
    s: cycleSubtextMode,
    c: cyclePreset,
    f: applyNextFusionRecipe,
    i: () => commitChange(() => { state.invert = !state.invert; }),
    a: () => audio.setEnabled(!state.audioReactive),
    v: () => recorder.toggle(),
    k: () => Promise.resolve(exportImage('png')).then((ok) => ui.flashExport('png', ok)),
    r: resetInstrument,
  };

  const action = code === 'Space' ? togglePlayback : keyActions[lower];
  if (action) {
    event.preventDefault();
    stopShowcaseIntro();
    action();
    return;
  }

  if ((key >= '1' && key <= '9') || key === '0') {
    const idx = key === '0' ? 9 : Number(key) - 1;
    if (MODES[idx]) {
      event.preventDefault();
      stopShowcaseIntro();
      commitChange(() => { state.mode = MODES[idx]; });
    }
  }
}

window.addEventListener('keydown', handleKeydown);

// --- Automation probe ---
const probe = {
  ready: false,
  presets: PRESETS, modes: MODES, layouts: LAYOUTS, palettes: PALETTE_KEYS,
  emblems: EMBLEMS, subtextModes: SUBTEXT_MODES, fusionRecipes: FUSION_RECIPES, packs: PACKS,

  setTime(seconds) {
    stopShowcaseIntro();
    stopPlayback();
    const t = Number.isFinite(seconds) ? seconds : 0;
    currentTime = t;
    const durationMs = renderFrame(
      t, state, pointer.resolveAuto(t),
      state.audioReactive ? audio.syntheticLevel(t) : 0,
      { deterministic: true },
    );
    ui.updateTime(t);
    return { time: t, durationMs };
  },

  render(seconds, overrides) {
    stopShowcaseIntro();
    stopPlayback();
    const t = Number.isFinite(seconds) ? seconds : 0;
    const ov = overrides && typeof overrides === 'object' ? overrides : null;
    const merged = ov
      ? { ...state, ...ov, locks: ov.locks ? normalizeLocks({ ...state.locks, ...ov.locks }) : normalizeLocks(state.locks) }
      : cloneState(state);
    currentTime = t;
    const durationMs = renderFrame(
      t, merged, ov?.pointer ?? pointer.resolveAuto(t),
      typeof ov?.audioLevel === 'number' ? ov.audioLevel : (merged.audioReactive ? audio.syntheticLevel(t) : 0),
      { deterministic: !ov?.sequential },
    );
    ui.updateTime(t);
    return { time: t, durationMs };
  },

  canvasDataUrl: () => canvas.toDataURL('image/png'),
  inspect: () => renderer.inspect(),

  metrics() {
    const inspected = renderer.inspect();
    const desc = resolveActiveDescriptors(currentTime, lastRenderedState, inspected);
    const fontsReady = fontsLoadedOk || Boolean(
      document.fonts?.check('700 120px "Geist"') && document.fonts?.check('400 24px "Geist Mono"'),
    );
    return {
      ...inspected,
      width: inspected.width ?? canvas.width,
      height: inspected.height ?? canvas.height,
      webgl2: Boolean(inspected.webgl2),
      renderer: inspected.renderer ?? '',
      glError: inspected.glError ?? 0,
      activeMode: inspected.activeMode ?? desc.mode,
      activeModeB: inspected.activeModeB ?? desc.modeB,
      activeModeMix: typeof inspected.activeModeMix === 'number' ? inspected.activeModeMix : desc.modeMix,
      activeBlendOp: inspected.activeBlendOp ?? desc.blendOp,
      activeSubtextMode: inspected.activeSubtextMode ?? desc.subtextMode,
      activeLayout: inspected.activeLayout ?? desc.layout,
      activePalette: inspected.activePalette ?? desc.paletteKey,
      activeEmblem: inspected.activeEmblem ?? desc.emblem,
      fallbackFontUsed: typeof inspected.fallbackFontUsed === 'boolean' ? inspected.fallbackFontUsed : !fontsReady,
      nonBackgroundPixels: typeof inspected.nonBackgroundPixels === 'number' ? inspected.nonBackgroundPixels : 0,
    };
  },

  setState(partialState) {
    stopShowcaseIntro();
    if (!partialState || typeof partialState !== 'object') return probe.getState();
    const { time, locks, ...rest } = partialState;
    state = { ...state, ...rest, locks: locks ? normalizeLocks({ ...state.locks, ...locks }) : normalizeLocks(state.locks) };
    if (Number.isFinite(time)) currentTime = clamp(time, 0, LOOP_SECONDS);
    syncUi();
    renderFrame(
      currentTime, state, pointer.resolveAuto(currentTime),
      state.audioReactive ? audio.syntheticLevel(currentTime) : 0,
      { deterministic: true },
    );
    return probe.getState();
  },

  getState: () => ({ ...cloneState(state), time: currentTime, playing, recording: recorder.isRecording() }),
  mutate(seed) { stopShowcaseIntro(); stopPlayback(); mutatePoster(seed, { deterministic: true }); return probe.getState(); },
  undo() { stopShowcaseIntro(); stopPlayback(); return undoState(); },
  redo() { stopShowcaseIntro(); stopPlayback(); return redoState(); },
  applyPreset(id) { stopShowcaseIntro(); stopPlayback(); applyPreset(id, { deterministic: true }); return probe.getState(); },
  applyFusionRecipe(r) { stopShowcaseIntro(); stopPlayback(); applyFusionRecipe(r, -1, { deterministic: true }); return probe.getState(); },
  setLocks(locks) { stopShowcaseIntro(); state.locks = normalizeLocks({ ...state.locks, ...(locks || {}) }); syncUi(); return probe.getLocks(); },
  getLocks: () => normalizeLocks(state.locks),
};

globalThis.satzProbe = probe;

// --- Cleanup on pagehide ---
window.addEventListener('pagehide', () => {
  stopShowcaseIntro();
  stopPlayback();
  audio.dispose();
  recorder.dispose();
  pointer.dispose();
  ui.dispose();
  window.removeEventListener('keydown', handleKeydown);
});

// --- Non-blocking boot ---
async function loadFonts() {
  if (!document.fonts) return false;
  const descriptors = [
    '400 48px "Geist"', '700 120px "Geist"', '900 180px "Geist"',
    '400 24px "Geist Mono"', '700 24px "Geist Mono"',
  ];
  try {
    await Promise.all(descriptors.map((d) => document.fonts.load(d)));
    await document.fonts.ready;
    return document.fonts.check('700 120px "Geist"') && document.fonts.check('400 24px "Geist Mono"');
  } catch (err) {
    console.warn('[satz] Font loading failed:', err);
    return false;
  }
}

ui.build(state);
syncUi();

const fontsPromise = loadFonts();
renderFrame(0, state, pointer.resolveAuto(0), 0, { deterministic: true });

requestAnimationFrame(() => document.documentElement.classList.add('satz-ready'));

const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
if (!reducedMotion) {
  showcaseActive = true;
  showcaseIndex = 0;
  showcaseLastSwitchMs = performance.now();
  startPlayback();
}

fontsPromise.then((loaded) => {
  fontsLoadedOk = loaded;
  if (loaded) {
    renderFrame(
      currentTime,
      lastRenderedState,
      playing ? pointer.sample(currentTime, performance.now()) : pointer.resolveAuto(currentTime),
      state.audioReactive ? audio.sample(currentTime, true) : 0,
      { deterministic: !playing },
    );
  }
  probe.ready = true;
});
