import {
  POSTER_WIDTH,
  POSTER_HEIGHT,
  LOOP_SECONDS,
  MODES,
  BLEND_OPS,
  LAYOUTS,
  EMBLEMS,
  SUBTEXT_MODES,
  PALETTES,
  createDefaultState,
  normalizeCopy,
  normalizeLoopTime,
  getBeatAt,
  getAutoPointer,
  getPresetById,
} from './spec.js';
import { createTypeSource } from './type-source.js';
import { VERT_SRC, MODE_SHADERS, BLEND_FRAG, POST_FRAG } from './shaders.js';

const MODE_UNIFORMS = [
  'uTypeTex',
  'uPrevTex',
  'uResolution',
  'uTime',
  'uLoopPhase',
  'uBeatProgress',
  'uIntensity',
  'uDispersion',
  'uAudio',
  'uPointer',
  'uPointerDown',
  'uBg',
  'uFg',
  'uAccent',
  'uAccent2',
  'uIsLight',
  'uSeed',
];

const BLEND_UNIFORMS = [
  'uTexA',
  'uTexB',
  'uMix',
  'uBlendOp',
  'uTime',
  'uLoopPhase',
  'uResolution',
];

const POST_UNIFORMS = [
  'uSceneTex',
  'uResolution',
  'uTime',
  'uLoopPhase',
  'uDispersion',
  'uGrain',
  'uDitherMix',
  'uHalation',
  'uScanlines',
  'uInvert',
  'uImpact',
  'uStrobe',
  'uBg',
  'uFg',
  'uAccent',
  'uIsLight',
];

function compileShader(gl, type, source, label) {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error(`Failed to create WebGL shader for ${label}`);
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'No shader info log';
    gl.deleteShader(shader);
    throw new Error(`Shader compile error (${label}):\n${info}`);
  }
  return shader;
}

function createProgram(gl, vertShader, fragSource, label, uniformNames) {
  const fragShader = compileShader(gl, gl.FRAGMENT_SHADER, fragSource, label);
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(fragShader);
    throw new Error(`Failed to create WebGL program for ${label}`);
  }

  gl.attachShader(program, vertShader);
  gl.attachShader(program, fragShader);
  gl.linkProgram(program);
  gl.detachShader(program, fragShader);
  gl.deleteShader(fragShader);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program) || 'No program info log';
    gl.deleteProgram(program);
    throw new Error(`Program link error (${label}):\n${info}`);
  }

  const uniforms = Object.create(null);
  for (const name of uniformNames) {
    uniforms[name] = gl.getUniformLocation(program, name);
  }

  return { program, uniforms };
}

function createTexture(gl, width, height) {
  const tex = gl.createTexture();
  if (!tex) {
    throw new Error('Failed to create WebGL texture');
  }
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA8,
    width,
    height,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    null
  );
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}

function createFramebufferTarget(gl, width, height, label) {
  const tex = createTexture(gl, width, height);
  const fbo = gl.createFramebuffer();
  if (!fbo) {
    gl.deleteTexture(tex);
    throw new Error(`Failed to create framebuffer (${label})`);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(
    gl.FRAMEBUFFER,
    gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D,
    tex,
    0
  );
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    throw new Error(`Incomplete framebuffer (${label}): 0x${status.toString(16)}`);
  }
  return { fbo, tex };
}

function resolveBeat(wrapped, out) {
  const info = getBeatAt(wrapped);
  const beat = info && info.beat ? info.beat : info;
  let progress = 0;
  if (info && typeof info.progress === 'number') {
    progress = info.progress;
  } else if (info && typeof info.beatProgress === 'number') {
    progress = info.beatProgress;
  } else if (
    beat &&
    typeof beat.start === 'number' &&
    typeof beat.end === 'number' &&
    beat.end > beat.start
  ) {
    progress = (wrapped - beat.start) / (beat.end - beat.start);
  }
  const localTime =
    info && typeof info.localTime === 'number'
      ? info.localTime
      : beat && typeof beat.start === 'number'
        ? Math.max(0, wrapped - beat.start)
        : 0;
  const target = out || { beat: null, progress: 0, localTime: 0 };
  target.beat = beat;
  target.progress = Math.min(1, Math.max(0, progress));
  target.localTime = Math.max(0, localTime);
  return target;
}

function resolvePointer(timeSeconds, useAuto, pointer, out) {
  const target = out || { x: 0.5, y: 0.5, vx: 0, vy: 0, down: 0 };
  const src = useAuto && !pointer?.active ? getAutoPointer(timeSeconds) : pointer;
  if (!src) {
    target.x = 0.5;
    target.y = 0.5;
    target.vx = 0;
    target.vy = 0;
    target.down = 0;
    return target;
  }
  if (Array.isArray(src)) {
    target.x = Number.isFinite(src[0]) ? src[0] : 0.5;
    target.y = Number.isFinite(src[1]) ? src[1] : 0.5;
    target.vx = Number.isFinite(src[2]) ? src[2] : 0;
    target.vy = Number.isFinite(src[3]) ? src[3] : 0;
    target.down = src[4] ? 1 : 0;
    return target;
  }
  target.x = Number.isFinite(src.x) ? src.x : 0.5;
  target.y = Number.isFinite(src.y) ? src.y : 0.5;
  target.vx = Number.isFinite(src.vx)
    ? src.vx
    : Number.isFinite(src.dx)
      ? src.dx
      : 0;
  target.vy = Number.isFinite(src.vy)
    ? src.vy
    : Number.isFinite(src.dy)
      ? src.dy
      : 0;
  target.down = src.down ? 1 : 0;
  return target;
}

export function createGLEngine(canvas) {
  if (!canvas) {
    throw new Error('createGLEngine requires a canvas element');
  }

  if (canvas.width !== POSTER_WIDTH) {
    canvas.width = POSTER_WIDTH;
  }
  if (canvas.height !== POSTER_HEIGHT) {
    canvas.height = POSTER_HEIGHT;
  }

  const gl = canvas.getContext('webgl2', {
    antialias: false,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });

  if (!gl) {
    throw new Error('WebGL2 context unavailable');
  }

  let renderer = String(gl.getParameter(gl.RENDERER) || 'WebGL2');
  const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
  if (debugInfo) {
    const unmasked = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
    if (unmasked) {
      renderer = String(unmasked);
    }
  }

  let vertShader = null;
  let modePrograms = Object.create(null);
  let blendProgram = null;
  let postProgram = null;
  let vao = null;
  let typeTex = null;
  let pingFbos = [];
  let sceneFbo = null;
  let sceneFboB = null;
  let blendFbo = null;
  let contextLost = false;

  const typeSource = createTypeSource();
  const defaultState = createDefaultState();

  function cleanupGLResources() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.useProgram(null);

    if (typeTex) {
      gl.deleteTexture(typeTex);
      typeTex = null;
    }
    if (sceneFbo) {
      gl.deleteFramebuffer(sceneFbo.fbo);
      gl.deleteTexture(sceneFbo.tex);
      sceneFbo = null;
    }
    if (sceneFboB) {
      gl.deleteFramebuffer(sceneFboB.fbo);
      gl.deleteTexture(sceneFboB.tex);
      sceneFboB = null;
    }
    if (blendFbo) {
      gl.deleteFramebuffer(blendFbo.fbo);
      gl.deleteTexture(blendFbo.tex);
      blendFbo = null;
    }
    for (const target of pingFbos) {
      if (target) {
        gl.deleteFramebuffer(target.fbo);
        gl.deleteTexture(target.tex);
      }
    }
    pingFbos = [];
    for (const key of Object.keys(modePrograms)) {
      if (modePrograms[key]) {
        gl.deleteProgram(modePrograms[key].program);
      }
    }
    modePrograms = Object.create(null);
    if (blendProgram) {
      gl.deleteProgram(blendProgram.program);
      blendProgram = null;
    }
    if (postProgram) {
      gl.deleteProgram(postProgram.program);
      postProgram = null;
    }
    if (vertShader) {
      gl.deleteShader(vertShader);
      vertShader = null;
    }
    if (vao) {
      gl.deleteVertexArray(vao);
      vao = null;
    }
  }

  function initResources() {
    modePrograms = Object.create(null);
    vertShader = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC, 'VERT_SRC');
    blendProgram = createProgram(
      gl,
      vertShader,
      BLEND_FRAG,
      'BLEND_FRAG',
      BLEND_UNIFORMS
    );
    postProgram = createProgram(
      gl,
      vertShader,
      POST_FRAG,
      'POST_FRAG',
      POST_UNIFORMS
    );

    vao = gl.createVertexArray();
    if (!vao) {
      throw new Error('Failed to create WebGL2 VertexArrayObject');
    }

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    typeTex = createTexture(gl, POSTER_WIDTH, POSTER_HEIGHT);
    pingFbos = [
      createFramebufferTarget(gl, POSTER_WIDTH, POSTER_HEIGHT, 'echo-ping-0'),
      createFramebufferTarget(gl, POSTER_WIDTH, POSTER_HEIGHT, 'echo-ping-1'),
    ];
    sceneFbo = createFramebufferTarget(
      gl,
      POSTER_WIDTH,
      POSTER_HEIGHT,
      'scene'
    );
    sceneFboB = createFramebufferTarget(
      gl,
      POSTER_WIDTH,
      POSTER_HEIGHT,
      'scene-b'
    );
    blendFbo = createFramebufferTarget(
      gl,
      POSTER_WIDTH,
      POSTER_HEIGHT,
      'blend'
    );
  }

  try {
    initResources();
  } catch (err) {
    cleanupGLResources();
    throw err;
  }

  function getModeProgram(mode) {
    let entry = modePrograms[mode];
    if (entry) {
      return entry;
    }
    const fragSrc = MODE_SHADERS[mode];
    if (!fragSrc) {
      throw new Error(`Missing fragment shader for mode "${mode}"`);
    }
    entry = createProgram(
      gl,
      vertShader,
      fragSrc,
      `MODE_SHADERS.${mode}`,
      MODE_UNIFORMS
    );
    modePrograms[mode] = entry;
    return entry;
  }

  const defaultPaletteKey = PALETTES.HIMAWARI
    ? 'HIMAWARI'
    : PALETTES.OBSIDIAN
      ? 'OBSIDIAN'
      : Object.keys(PALETTES)[0];
  const defaultBlendOp =
    Array.isArray(BLEND_OPS) && BLEND_OPS.includes('CROSSFADE')
      ? 'CROSSFADE'
      : (BLEND_OPS && BLEND_OPS[0]) || 'CROSSFADE';
  const defaultSubtextMode =
    Array.isArray(SUBTEXT_MODES) && SUBTEXT_MODES.includes('STAMP')
      ? 'STAMP'
      : (SUBTEXT_MODES && SUBTEXT_MODES[0]) || 'STAMP';

  let pingIndex = 0;
  let lastMode = null;
  let lastModeB = 'NONE';
  let lastModeMix = 0;
  let lastBlendOp = defaultBlendOp;
  let lastSubtextMode = defaultSubtextMode;
  let lastLayout = LAYOUTS[0];
  let lastPalette = defaultPaletteKey;
  let lastPaletteObj = PALETTES[defaultPaletteKey];
  let lastEmblem = EMBLEMS[0];
  let lastSeed = 1;
  let lastInvert = false;
  let lastTime = null;
  let lastCopySig = null;
  let lastTypeKey = null;
  let lastGlError = gl.NO_ERROR;
  let pixelBuffer = null;
  let disposed = false;
  let fontsReady = false;

  const beatInfoBuf = { beat: null, progress: 0, localTime: 0 };
  const stepBeatInfoBuf = { beat: null, progress: 0, localTime: 0 };
  const pointerBuf = { x: 0.5, y: 0.5, vx: 0, vy: 0, down: 0 };
  const stepPointerBuf = { x: 0.5, y: 0.5, vx: 0, vy: 0, down: 0 };
  const passParams = {
    time: 0,
    loopPhase: 0,
    beatProgress: 0,
    intensity: 0,
    dispersion: 0,
    audio: 0,
    pointer: pointerBuf,
    palette: null,
    seed: 1,
  };

  function handleContextLost(ev) {
    ev.preventDefault();
    contextLost = true;
  }

  function handleContextRestored() {
    if (disposed) return;
    contextLost = false;
    modePrograms = Object.create(null);
    vertShader = null;
    blendProgram = null;
    postProgram = null;
    vao = null;
    typeTex = null;
    pingFbos = [];
    sceneFbo = null;
    sceneFboB = null;
    blendFbo = null;
    pingIndex = 0;
    lastTime = null;
    lastTypeKey = null;
    lastCopySig = null;
    try {
      initResources();
    } catch {
      contextLost = true;
    }
  }

  canvas.addEventListener('webglcontextlost', handleContextLost, false);
  canvas.addEventListener('webglcontextrestored', handleContextRestored, false);

  function checkFontsReady() {
    if (fontsReady) return true;
    if (
      typeof document === 'undefined' ||
      !document.fonts ||
      typeof document.fonts.check !== 'function'
    ) {
      fontsReady = true;
      return true;
    }
    if (
      document.fonts.check('900 120px "Geist"') &&
      document.fonts.check('700 24px "Geist Mono"')
    ) {
      fontsReady = true;
      return true;
    }
    return false;
  }

  function clearFbo(target, bgRgb) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.clearColor(bgRgb[0], bgRgb[1], bgRgb[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  function uploadTypeSource(
    copy,
    mode,
    layout,
    emblem,
    subtextMode,
    timeSeconds,
    beatProgress,
    seed
  ) {
    const ready = checkFontsReady();
    const typeKey =
      (ready ? '1' : '0') +
      '\u0001' +
      mode +
      '\u0001' +
      layout +
      '\u0001' +
      emblem +
      '\u0001' +
      subtextMode +
      '\u0001' +
      seed +
      '\u0001' +
      timeSeconds +
      '\u0001' +
      beatProgress +
      '\u0001' +
      copy.line1 +
      '\u0001' +
      copy.line2 +
      '\u0001' +
      copy.line3 +
      '\u0001' +
      copy.manifesto +
      '\u0001' +
      copy.meta;

    if (typeKey === lastTypeKey) {
      return;
    }
    lastTypeKey = typeKey;

    const drawFn =
      typeof typeSource.draw === 'function'
        ? typeSource.draw
        : typeSource.render;
    drawFn({
      copy,
      mode,
      layout,
      emblem,
      subtextMode,
      timeSeconds,
      beatProgress,
      seed,
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, typeTex);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      typeSource.canvas
    );
  }

  function drawModePass(mode, targetFbo, prevTex, params) {
    const entry = getModeProgram(mode);
    const u = entry.uniforms;

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
    gl.useProgram(entry.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, typeTex);
    if (u.uTypeTex !== null) gl.uniform1i(u.uTypeTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, prevTex);
    if (u.uPrevTex !== null) gl.uniform1i(u.uPrevTex, 1);

    if (u.uResolution !== null) {
      gl.uniform2f(u.uResolution, POSTER_WIDTH, POSTER_HEIGHT);
    }
    if (u.uTime !== null) gl.uniform1f(u.uTime, params.time);
    if (u.uLoopPhase !== null) gl.uniform1f(u.uLoopPhase, params.loopPhase);
    if (u.uBeatProgress !== null) {
      gl.uniform1f(u.uBeatProgress, params.beatProgress);
    }
    if (u.uIntensity !== null) gl.uniform1f(u.uIntensity, params.intensity);
    if (u.uDispersion !== null) gl.uniform1f(u.uDispersion, params.dispersion);
    if (u.uAudio !== null) gl.uniform1f(u.uAudio, params.audio);
    if (u.uPointer !== null) {
      gl.uniform4f(
        u.uPointer,
        params.pointer.x,
        params.pointer.y,
        params.pointer.vx,
        params.pointer.vy
      );
    }
    if (u.uPointerDown !== null) {
      gl.uniform1f(u.uPointerDown, params.pointer.down);
    }
    if (u.uBg !== null) {
      gl.uniform3f(
        u.uBg,
        params.palette.bgRgb[0],
        params.palette.bgRgb[1],
        params.palette.bgRgb[2]
      );
    }
    if (u.uFg !== null) {
      gl.uniform3f(
        u.uFg,
        params.palette.fgRgb[0],
        params.palette.fgRgb[1],
        params.palette.fgRgb[2]
      );
    }
    if (u.uAccent !== null) {
      gl.uniform3f(
        u.uAccent,
        params.palette.accentRgb[0],
        params.palette.accentRgb[1],
        params.palette.accentRgb[2]
      );
    }
    if (u.uAccent2 !== null) {
      gl.uniform3f(
        u.uAccent2,
        params.palette.accent2Rgb[0],
        params.palette.accent2Rgb[1],
        params.palette.accent2Rgb[2]
      );
    }
    if (u.uIsLight !== null) {
      gl.uniform1f(u.uIsLight, params.palette.isLight ? 1.0 : 0.0);
    }
    if (u.uSeed !== null) {
      gl.uniform1f(u.uSeed, params.seed);
    }

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function render(timeSeconds, rawState, pointer, audioLevel = 0, options = {}) {
    if (disposed) {
      throw new Error('GLEngine has been disposed');
    }

    const wrapped = normalizeLoopTime(timeSeconds);
    const hasRaw = rawState && typeof rawState === 'object';
    const s = hasRaw ? rawState : defaultState;

    const beatInfo = resolveBeat(wrapped, beatInfoBuf);
    const beat = beatInfo.beat;
    const beatProgress = beatInfo.progress;

    const rawMode = s.mode !== undefined ? s.mode : defaultState.mode;
    const isAuto = rawMode === 'AUTO' || !MODES.includes(rawMode);

    const activeMode = isAuto
      ? beat && MODES.includes(beat.mode)
        ? beat.mode
        : MODES[0]
      : rawMode;

    const paletteLocked =
      s.paletteLocked !== undefined
        ? Boolean(s.paletteLocked)
        : Boolean(defaultState.paletteLocked);
    const rawPalette =
      s.palette !== undefined ? s.palette : defaultState.palette;
    const candidatePalette =
      paletteLocked || !isAuto
        ? rawPalette
        : beat && beat.palette
          ? beat.palette
          : rawPalette;
    const activePalette = PALETTES[candidatePalette]
      ? candidatePalette
      : defaultPaletteKey;
    const palette = PALETTES[activePalette];

    const rawModeB = s.modeB !== undefined ? s.modeB : defaultState.modeB;
    const rawBlendOp =
      s.blendOp !== undefined ? s.blendOp : defaultState.blendOp;
    const userModeBExplicit =
      typeof rawModeB === 'string' &&
      rawModeB !== 'NONE' &&
      MODES.includes(rawModeB);

    let activeModeB = 'NONE';
    let activeModeMix = 0;
    let activeBlendOp = BLEND_OPS.includes(rawBlendOp)
      ? rawBlendOp
      : defaultBlendOp;

    if (userModeBExplicit) {
      activeModeB = rawModeB;
      const rawMix = Number.isFinite(s.modeMix)
        ? s.modeMix
        : Number.isFinite(defaultState.modeMix)
          ? defaultState.modeMix
          : 0;
      activeModeMix = Math.min(1, Math.max(0, rawMix));
    } else if (isAuto) {
      const beatModeB = beat && beat.modeB ? beat.modeB : 'NONE';
      activeModeB =
        beatModeB !== 'NONE' && MODES.includes(beatModeB) ? beatModeB : 'NONE';
      const beatMix =
        beat && Number.isFinite(beat.modeMix) ? beat.modeMix : 0;
      activeModeMix =
        activeModeB !== 'NONE' ? Math.min(1, Math.max(0, beatMix)) : 0;
      activeBlendOp =
        beat && BLEND_OPS.includes(beat.blendOp)
          ? beat.blendOp
          : defaultBlendOp;
    }

    const rawLayout = s.layout !== undefined ? s.layout : defaultState.layout;
    const activeLayout =
      rawLayout !== 'AUTO' && LAYOUTS.includes(rawLayout)
        ? rawLayout
        : activeMode === 'TORUS'
          ? 'MARQUEE'
          : beat && LAYOUTS.includes(beat.layout)
            ? beat.layout
            : LAYOUTS[0];

    const rawEmblem = s.emblem !== undefined ? s.emblem : defaultState.emblem;
    const activeEmblem =
      rawEmblem !== 'AUTO' && EMBLEMS.includes(rawEmblem)
        ? rawEmblem
        : beat && EMBLEMS.includes(beat.emblem)
          ? beat.emblem
          : EMBLEMS[0];

    const copyLocked =
      s.copyLocked !== undefined
        ? Boolean(s.copyLocked)
        : Boolean(defaultState.copyLocked);
    const beatPreset =
      beat && beat.presetId && typeof getPresetById === 'function'
        ? getPresetById(beat.presetId)
        : null;
    const activeCopy =
      copyLocked || !isAuto
        ? normalizeCopy(s)
        : normalizeCopy(beatPreset || s);

    const subtextLocked =
      s.subtextLocked !== undefined
        ? Boolean(s.subtextLocked)
        : Boolean(defaultState.subtextLocked);
    const hasExplicitSubtextOverride =
      subtextLocked ||
      Boolean(
        hasRaw &&
          typeof rawState.subtextMode === 'string' &&
          rawState.subtextLocked !== false &&
          Array.isArray(SUBTEXT_MODES) &&
          SUBTEXT_MODES.includes(rawState.subtextMode)
      );
    const stateSubtextMode =
      s.subtextMode !== undefined ? s.subtextMode : defaultState.subtextMode;
    const rawSubtextMode =
      hasExplicitSubtextOverride || copyLocked || !isAuto
        ? stateSubtextMode || 'STAMP'
        : (beat && beat.subtextMode) || stateSubtextMode || 'STAMP';
    const activeSubtextMode =
      Array.isArray(SUBTEXT_MODES) && SUBTEXT_MODES.includes(rawSubtextMode)
        ? rawSubtextMode
        : defaultSubtextMode;

    const intensity = Number.isFinite(s.intensity)
      ? s.intensity
      : defaultState.intensity;
    const dispersion = Number.isFinite(s.dispersion)
      ? s.dispersion
      : defaultState.dispersion;
    const grain = Number.isFinite(s.grain) ? s.grain : defaultState.grain;
    const ditherMix = Number.isFinite(s.ditherMix)
      ? s.ditherMix
      : defaultState.ditherMix;
    const halation = Number.isFinite(s.halation)
      ? s.halation
      : defaultState.halation;
    const scanlines = Number.isFinite(s.scanlines)
      ? s.scanlines
      : defaultState.scanlines;
    const invert =
      s.invert !== undefined ? Boolean(s.invert) : Boolean(defaultState.invert);
    const seed = Number.isFinite(s.seed) ? s.seed : defaultState.seed;
    const audio = Number.isFinite(audioLevel) ? Math.max(0, audioLevel) : 0;
    const loopPhase = wrapped / LOOP_SECONDS;

    // Beat-cut impact envelope (exact 0 at t=0 and t=15 for bit-exact loop closure)
    let impactVal = 0.0;
    let strobeVal = 0.0;
    if (isAuto && beat && beat.impact > 0) {
      const localTime = beatInfo.localTime;
      if (localTime < 0.16 && wrapped > 0.001) {
        impactVal = beat.impact * Math.pow(1 - localTime / 0.16, 2.2);
      }
      if (beat.strobe && localTime < 0.045 && wrapped > 0.001) {
        strobeVal = 1.0;
      }
    }

    if (contextLost) {
      return {
        mode: activeMode,
        activeModeB,
        activeModeMix,
        activeBlendOp,
        activeSubtextMode,
        layout: activeLayout,
        palette: activePalette,
        emblem: activeEmblem,
        time: wrapped,
        beatProgress,
        impact: impactVal,
        strobe: strobeVal,
        glError: gl.CONTEXT_LOST_WEBGL,
      };
    }

    gl.viewport(0, 0, POSTER_WIDTH, POSTER_HEIGHT);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(vao);

    const copySig =
      activeCopy.line1 +
      '\u0001' +
      activeCopy.line2 +
      '\u0001' +
      activeCopy.line3 +
      '\u0001' +
      activeCopy.manifesto +
      '\u0001' +
      activeCopy.meta;

    const effectivePointer = resolvePointer(wrapped, isAuto, pointer, pointerBuf);
    let sceneTexA;

    passParams.intensity = intensity;
    passParams.dispersion = dispersion;
    passParams.audio = audio;
    passParams.palette = palette;
    passParams.seed = seed;

    if (activeMode === 'ECHO') {
      const needsPrewarm =
        options.deterministic === true ||
        lastMode !== 'ECHO' ||
        lastLayout !== activeLayout ||
        lastEmblem !== activeEmblem ||
        lastSubtextMode !== activeSubtextMode ||
        lastPalette !== activePalette ||
        lastSeed !== seed ||
        lastCopySig !== copySig ||
        lastTime === null ||
        Math.abs(wrapped - lastTime) > 0.25;

      if (needsPrewarm) {
        pingIndex = 0;
        clearFbo(pingFbos[0], palette.bgRgb);
        clearFbo(pingFbos[1], palette.bgRgb);

        for (let step = 7; step >= 0; step--) {
          const stepTime = normalizeLoopTime(wrapped - step / 60);
          const stepBeatInfo =
            step === 0 ? beatInfo : resolveBeat(stepTime, stepBeatInfoBuf);
          const stepBeatProgress = stepBeatInfo.progress;
          const stepPointer = resolvePointer(
            stepTime,
            isAuto,
            pointer,
            stepPointerBuf
          );

          uploadTypeSource(
            activeCopy,
            'ECHO',
            activeLayout,
            activeEmblem,
            activeSubtextMode,
            stepTime,
            stepBeatProgress,
            seed
          );

          const readIdx = pingIndex;
          const writeIdx = 1 - pingIndex;
          passParams.time = stepTime;
          passParams.loopPhase = stepTime / LOOP_SECONDS;
          passParams.beatProgress = stepBeatProgress;
          passParams.pointer = stepPointer;
          drawModePass(
            'ECHO',
            pingFbos[writeIdx].fbo,
            pingFbos[readIdx].tex,
            passParams
          );
          pingIndex = writeIdx;
        }
      } else {
        uploadTypeSource(
          activeCopy,
          'ECHO',
          activeLayout,
          activeEmblem,
          activeSubtextMode,
          wrapped,
          beatProgress,
          seed
        );

        const readIdx = pingIndex;
        const writeIdx = 1 - pingIndex;
        passParams.time = wrapped;
        passParams.loopPhase = loopPhase;
        passParams.beatProgress = beatProgress;
        passParams.pointer = effectivePointer;
        drawModePass(
          'ECHO',
          pingFbos[writeIdx].fbo,
          pingFbos[readIdx].tex,
          passParams
        );
        pingIndex = writeIdx;
      }

      sceneTexA = pingFbos[pingIndex].tex;
    } else {
      uploadTypeSource(
        activeCopy,
        activeMode,
        activeLayout,
        activeEmblem,
        activeSubtextMode,
        wrapped,
        beatProgress,
        seed
      );
      passParams.time = wrapped;
      passParams.loopPhase = loopPhase;
      passParams.beatProgress = beatProgress;
      passParams.pointer = effectivePointer;
      drawModePass(activeMode, sceneFbo.fbo, pingFbos[pingIndex].tex, passParams);
      sceneTexA = sceneFbo.tex;
    }

    // Dual-shader fusion pass
    let finalSceneTex = sceneTexA;
    if (
      activeModeB &&
      activeModeB !== 'NONE' &&
      MODES.includes(activeModeB) &&
      activeModeMix > 0.005
    ) {
      passParams.time = wrapped;
      passParams.loopPhase = loopPhase;
      passParams.beatProgress = beatProgress;
      passParams.pointer = effectivePointer;
      drawModePass(
        activeModeB,
        sceneFboB.fbo,
        pingFbos[pingIndex].tex,
        passParams
      );

      gl.bindFramebuffer(gl.FRAMEBUFFER, blendFbo.fbo);
      gl.useProgram(blendProgram.program);

      const bu = blendProgram.uniforms;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneTexA);
      if (bu.uTexA !== null) gl.uniform1i(bu.uTexA, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, sceneFboB.tex);
      if (bu.uTexB !== null) gl.uniform1i(bu.uTexB, 1);

      if (bu.uMix !== null) gl.uniform1f(bu.uMix, activeModeMix);
      if (bu.uBlendOp !== null) {
        const blendOpIndex = Math.max(0, BLEND_OPS.indexOf(activeBlendOp));
        gl.uniform1i(bu.uBlendOp, blendOpIndex);
      }
      if (bu.uTime !== null) gl.uniform1f(bu.uTime, wrapped);
      if (bu.uLoopPhase !== null) gl.uniform1f(bu.uLoopPhase, loopPhase);
      if (bu.uResolution !== null) {
        gl.uniform2f(bu.uResolution, POSTER_WIDTH, POSTER_HEIGHT);
      }

      gl.drawArrays(gl.TRIANGLES, 0, 3);
      finalSceneTex = blendFbo.tex;
    }

    // Post-processing pass to default framebuffer
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(postProgram.program);

    const pu = postProgram.uniforms;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, finalSceneTex);
    if (pu.uSceneTex !== null) gl.uniform1i(pu.uSceneTex, 0);
    if (pu.uResolution !== null) {
      gl.uniform2f(pu.uResolution, POSTER_WIDTH, POSTER_HEIGHT);
    }
    if (pu.uTime !== null) gl.uniform1f(pu.uTime, wrapped);
    if (pu.uLoopPhase !== null) gl.uniform1f(pu.uLoopPhase, loopPhase);
    if (pu.uDispersion !== null) gl.uniform1f(pu.uDispersion, dispersion);
    if (pu.uGrain !== null) gl.uniform1f(pu.uGrain, grain);
    if (pu.uDitherMix !== null) gl.uniform1f(pu.uDitherMix, ditherMix);
    if (pu.uHalation !== null) gl.uniform1f(pu.uHalation, halation);
    if (pu.uScanlines !== null) gl.uniform1f(pu.uScanlines, scanlines);
    if (pu.uInvert !== null) gl.uniform1f(pu.uInvert, invert ? 1.0 : 0.0);
    if (pu.uImpact !== null) gl.uniform1f(pu.uImpact, impactVal);
    if (pu.uStrobe !== null) gl.uniform1f(pu.uStrobe, strobeVal);
    if (pu.uBg !== null) {
      gl.uniform3f(pu.uBg, palette.bgRgb[0], palette.bgRgb[1], palette.bgRgb[2]);
    }
    if (pu.uFg !== null) {
      gl.uniform3f(pu.uFg, palette.fgRgb[0], palette.fgRgb[1], palette.fgRgb[2]);
    }
    if (pu.uAccent !== null) {
      gl.uniform3f(
        pu.uAccent,
        palette.accentRgb[0],
        palette.accentRgb[1],
        palette.accentRgb[2]
      );
    }
    if (pu.uIsLight !== null) {
      gl.uniform1f(pu.uIsLight, palette.isLight ? 1.0 : 0.0);
    }

    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);

    lastMode = activeMode;
    lastModeB = activeModeB;
    lastModeMix = activeModeMix;
    lastBlendOp = activeBlendOp;
    lastSubtextMode = activeSubtextMode;
    lastLayout = activeLayout;
    lastPalette = activePalette;
    lastPaletteObj = palette;
    lastEmblem = activeEmblem;
    lastSeed = seed;
    lastInvert = invert;
    lastCopySig = copySig;
    lastTime = wrapped;
    if (options && options.deterministic === true) {
      gl.finish();
    }
    if (options && options.debug === true) {
      lastGlError = gl.getError();
    }

    return {
      mode: activeMode,
      activeModeB,
      activeModeMix,
      activeBlendOp,
      activeSubtextMode,
      layout: activeLayout,
      palette: activePalette,
      emblem: activeEmblem,
      time: wrapped,
      beatProgress,
      impact: impactVal,
      strobe: strobeVal,
      glError: lastGlError,
    };
  }

  function inspect() {
    if (disposed || contextLost) {
      return {
        width: POSTER_WIDTH,
        height: POSTER_HEIGHT,
        webgl2: false,
        renderer,
        glError: lastGlError,
        activeMode: lastMode,
        activeModeB: lastModeB,
        activeModeMix: lastModeMix,
        activeBlendOp: lastBlendOp,
        activeSubtextMode: lastSubtextMode,
        activeLayout: lastLayout,
        activePalette: lastPalette,
        activeEmblem: lastEmblem,
        fallbackFontUsed: false,
        nonBackgroundPixels: 0,
      };
    }

    if (!pixelBuffer) {
      pixelBuffer = new Uint8Array(POSTER_WIDTH * POSTER_HEIGHT * 4);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(
      0,
      0,
      POSTER_WIDTH,
      POSTER_HEIGHT,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      pixelBuffer
    );

    const bgRgb = (lastPaletteObj || PALETTES[defaultPaletteKey]).bgRgb;
    const bgR = Math.round((lastInvert ? 1 - bgRgb[0] : bgRgb[0]) * 255);
    const bgG = Math.round((lastInvert ? 1 - bgRgb[1] : bgRgb[1]) * 255);
    const bgB = Math.round((lastInvert ? 1 - bgRgb[2] : bgRgb[2]) * 255);

    let nonBackgroundPixels = 0;
    const len = pixelBuffer.length;
    for (let i = 0; i < len; i += 4) {
      if (
        Math.abs(pixelBuffer[i] - bgR) > 10 ||
        Math.abs(pixelBuffer[i + 1] - bgG) > 10 ||
        Math.abs(pixelBuffer[i + 2] - bgB) > 10
      ) {
        nonBackgroundPixels++;
      }
    }

    const fallbackFontUsed = !checkFontsReady();

    const currentError =
      lastGlError !== gl.NO_ERROR ? lastGlError : gl.getError();

    return {
      width: POSTER_WIDTH,
      height: POSTER_HEIGHT,
      webgl2: true,
      renderer,
      glError: currentError,
      activeMode: lastMode || MODES[0],
      activeModeB: lastModeB,
      activeModeMix: lastModeMix,
      activeBlendOp: lastBlendOp,
      activeSubtextMode: lastSubtextMode,
      activeLayout: lastLayout || LAYOUTS[0],
      activePalette: lastPalette,
      activeEmblem: lastEmblem || EMBLEMS[0],
      fallbackFontUsed,
      nonBackgroundPixels,
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;

    canvas.removeEventListener('webglcontextlost', handleContextLost, false);
    canvas.removeEventListener('webglcontextrestored', handleContextRestored, false);

    if (!contextLost) {
      cleanupGLResources();
    }
    pixelBuffer = null;
    lastTypeKey = null;
    lastCopySig = null;
  }

  return {
    render,
    inspect,
    dispose,
  };
}
