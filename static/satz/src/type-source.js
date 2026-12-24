import {
  DEFAULT_COPY,
  LOOP_SECONDS,
  POSTER_HEIGHT,
  POSTER_WIDTH,
  normalizeCopy,
  normalizeLoopTime,
} from './spec.js';

const W = POSTER_WIDTH;
const H = POSTER_HEIGHT;
const TAU = Math.PI * 2;

const DISPLAY_FONT = '"Geist", sans-serif';
const MONO_FONT = '"Geist Mono", monospace';

const VALID_LAYOUTS = new Set([
  'MONOLITH',
  'HIMAWARI',
  'ANTI_DESIGN',
  'A24_CINEMA',
  'ZINE_XEROX',
  'FORENSIC',
  'ACID_RING',
  'MARQUEE',
  'SWISS_GRID',
  'RAGE_COLLAGE',
  'SPIRAL_TYPE',
]);

const VALID_EMBLEMS = new Set([
  'WHALE_SHARK',
  'STARBURST',
  'EYE_IRIS',
  'HOURGLASS',
  'ORBIT_RINGS',
  'BARCODE_SEAL',
  'CROSSHAIR',
  'SPIKE_HALO',
  'SPIRAL_VORTEX',
  'NONE',
  'WIRE_GLOBE',
  'CHROME_HEART',
  'SKULL_GLITCH',
  'SUN_ECLIPSE',
  'CHECKER_WARP',
  'CYBER_SIGIL',
]);

const VALID_SUBTEXT_MODES = new Set(['STAMP', 'PUNCHLINE', 'OFF']);

function createOffscreenCanvas(width, height) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return new OffscreenCanvas(width, height);
}

function makeRng(seed) {
  let state = (Math.floor(Number(seed) || 1) * 2654435761) >>> 0;
  if (state === 0) state = 0x6d2b79f5;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MEASURE_CACHE_MAX = 512;
const trackedWidthCache = new Map();
const fitHeroLinesCache = new Map();
let cachedFontsReady = false;

function isFontSetReady() {
  if (cachedFontsReady) return true;
  if (
    typeof document === 'undefined' ||
    !document.fonts ||
    typeof document.fonts.check !== 'function'
  ) {
    cachedFontsReady = true;
    return true;
  }
  if (
    document.fonts.check('900 120px "Geist"') &&
    document.fonts.check('700 24px "Geist Mono"')
  ) {
    cachedFontsReady = true;
    trackedWidthCache.clear();
    fitHeroLinesCache.clear();
    return true;
  }
  return false;
}

function setBoundedCache(cache, key, value) {
  if (cache.size >= MEASURE_CACHE_MAX) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, value);
}

function measureTrackedWidth(ctx, text, trackingPx) {
  if (!text) return 0;
  const ready = isFontSetReady() ? '1' : '0';
  const key = `${ready}\u0001${ctx.font}\u0001${text}\u0001${trackingPx}`;
  const cached = trackedWidthCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  let total = 0;
  for (let i = 0; i < text.length; i += 1) {
    total += ctx.measureText(text[i]).width;
    if (i < text.length - 1) {
      total += trackingPx;
    }
  }
  setBoundedCache(trackedWidthCache, key, total);
  return total;
}

function drawTrackedText(ctx, text, x, y, trackingPx, align = 'left') {
  if (!text) return;
  const width = measureTrackedWidth(ctx, text, trackingPx);
  let cursorX = x;
  if (align === 'center') {
    cursorX = x - width * 0.5;
  } else if (align === 'right') {
    cursorX = x - width;
  }
  ctx.textAlign = 'left';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    ctx.fillText(ch, cursorX, y);
    cursorX += ctx.measureText(ch).width + trackingPx;
  }
}

function measureGlyphBox(ctx, text, fontSize) {
  const m = ctx.measureText(text || 'H');
  const ascent =
    Number.isFinite(m.actualBoundingBoxAscent) && m.actualBoundingBoxAscent > 0
      ? m.actualBoundingBoxAscent
      : fontSize * 0.72;
  const descent =
    Number.isFinite(m.actualBoundingBoxDescent) && m.actualBoundingBoxDescent >= 0
      ? m.actualBoundingBoxDescent
      : 0;
  return { ascent, descent, height: ascent + descent };
}

function truncateToWidth(ctx, text, maxWidth, trackingPx) {
  if (measureTrackedWidth(ctx, text, trackingPx) <= maxWidth) return text;
  const ellipsis = '…';
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    const candidate = text.slice(0, mid).trimEnd() + ellipsis;
    if (measureTrackedWidth(ctx, candidate, trackingPx) <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? text.slice(0, lo).trimEnd() + ellipsis : ellipsis;
}

function wrapTextLines(ctx, text, maxWidth, maxLines = 2, trackingPx = 0) {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const words = cleaned.split(' ');
  const lines = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (measureTrackedWidth(ctx, candidate, trackingPx) <= maxWidth) {
      current = candidate;
    } else if (!current) {
      lines.push(truncateToWidth(ctx, word, maxWidth, trackingPx));
      if (lines.length >= maxLines) return lines;
    } else {
      lines.push(current);
      if (lines.length >= maxLines - 1) {
        const rest = words.slice(i).join(' ');
        lines.push(truncateToWidth(ctx, rest, maxWidth, trackingPx));
        return lines;
      }
      current = word;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(truncateToWidth(ctx, current, maxWidth, trackingPx));
  }
  return lines.slice(0, maxLines);
}

function drawWrappedText(
  ctx,
  text,
  x,
  y,
  maxWidth,
  lineHeight,
  { maxLines = 2, tracking = 0.4, align = 'left' } = {},
) {
  const lines = wrapTextLines(ctx, text, maxWidth, maxLines, tracking);
  for (let i = 0; i < lines.length; i += 1) {
    drawTrackedText(ctx, lines[i], x, y + i * lineHeight, tracking, align);
  }
  return lines.length;
}

function formatStampText(text) {
  const cleaned = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
  if (!cleaned) return '';
  const firstSentence = cleaned.split(/[.!?]/)[0]?.trim() || cleaned;
  return firstSentence.length >= 10 ? firstSentence : cleaned;
}

function drawSubtextStampBadge(
  ctx,
  text,
  x,
  y,
  maxWidth,
  height,
  {
    align = 'left',
    fontSize = 18,
    tracking = 1.1,
    borderWidth = 2.5,
    padX = 18,
    pill = false,
    notch = false,
  } = {},
) {
  const label = formatStampText(text);
  if (!label) return;

  ctx.save();
  ctx.font = `700 ${fontSize}px ${MONO_FONT}`;
  const innerMaxW = Math.max(40, maxWidth - padX * 2 - 14);
  const fittedText = truncateToWidth(ctx, label, innerMaxW, tracking);
  const textW = measureTrackedWidth(ctx, fittedText, tracking);
  const boxW = Math.min(maxWidth, Math.ceil(textW + padX * 2 + 14));

  let boxX = x;
  if (align === 'center') {
    boxX = x - boxW * 0.5;
  } else if (align === 'right') {
    boxX = x - boxW;
  }

  // G channel: crisp bordered stamp/pill frame + micro accent pip
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = '#00FF00';
  ctx.fillStyle = '#00FF00';
  ctx.lineWidth = borderWidth;

  if (pill) {
    const r = Math.min(height * 0.5, 22);
    ctx.beginPath();
    ctx.moveTo(boxX + r, y);
    ctx.lineTo(boxX + boxW - r, y);
    ctx.arcTo(boxX + boxW, y, boxX + boxW, y + r, r);
    ctx.lineTo(boxX + boxW, y + height - r);
    ctx.arcTo(boxX + boxW, y + height, boxX + boxW - r, y + height, r);
    ctx.lineTo(boxX + r, y + height);
    ctx.arcTo(boxX, y + height, boxX, y + height - r, r);
    ctx.lineTo(boxX, y + r);
    ctx.arcTo(boxX, y, boxX + r, y, r);
    ctx.closePath();
    ctx.stroke();
  } else if (notch) {
    const n = 10;
    ctx.beginPath();
    ctx.moveTo(boxX + n, y);
    ctx.lineTo(boxX + boxW, y);
    ctx.lineTo(boxX + boxW, y + height - n);
    ctx.lineTo(boxX + boxW - n, y + height);
    ctx.lineTo(boxX, y + height);
    ctx.lineTo(boxX, y + n);
    ctx.closePath();
    ctx.stroke();
  } else {
    ctx.strokeRect(boxX, y, boxW, height);
  }

  // Leading square index pip inside badge
  const pipSize = Math.max(6, Math.round(height * 0.2));
  ctx.fillRect(boxX + padX * 0.65, y + (height - pipSize) * 0.5, pipSize, pipSize);

  // B channel: crisp 1-line uppercase stamp text
  ctx.fillStyle = '#0000FF';
  ctx.textBaseline = 'middle';
  drawTrackedText(ctx, fittedText, boxX + padX + 10, y + height * 0.5 + 1, tracking, 'left');
  ctx.restore();
}

function drawSubtextPunchline(
  ctx,
  text,
  x,
  y,
  maxWidth,
  lineHeight,
  { align = 'left', fontSize = 23, tracking = 0.35, accentBar = true } = {},
) {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.font = `500 ${fontSize}px ${MONO_FONT}`;
  const barReserve = accentBar ? (align === 'center' ? 16 : 18) : 0;
  const lines = wrapTextLines(ctx, cleaned, Math.max(40, maxWidth - barReserve), 2, tracking);

  let textX = x;
  if (accentBar && lines.length > 0) {
    const barH = Math.max(12, lines.length * lineHeight - 10);
    ctx.fillStyle = '#00FF00';
    if (align === 'right') {
      ctx.fillRect(x - 5, y + 3, 5, barH);
      textX = x - 18;
    } else if (align === 'center') {
      let widest = 0;
      for (let i = 0; i < lines.length; i += 1) {
        const w = measureTrackedWidth(ctx, lines[i], tracking);
        if (w > widest) widest = w;
      }
      ctx.fillRect(x - widest * 0.5 - 8, y + 3, 5, barH);
      textX = x + 8;
    } else {
      ctx.fillRect(x, y + 3, 5, barH);
      textX = x + 18;
    }
  }

  ctx.fillStyle = '#0000FF';
  ctx.textBaseline = 'top';
  for (let i = 0; i < lines.length; i += 1) {
    drawTrackedText(ctx, lines[i], textX, y + i * lineHeight, tracking, align);
  }
  ctx.restore();
}

function fitHeroLines(
  ctx,
  lines,
  targetWidth,
  targetStackHeight,
  minSize,
  maxSize,
  { weight = 900, trackingRatio = -0.045, gap = 28, maxScaleY = 1.6 } = {},
) {
  const ready = isFontSetReady() ? '1' : '0';
  const cacheKey = `${ready}\u0001${lines.join('\u0002')}\u0001${weight}\u0001${targetWidth}\u0001${targetStackHeight}\u0001${minSize}\u0001${maxSize}\u0001${trackingRatio}\u0001${gap}\u0001${maxScaleY}`;
  const cached = fitHeroLinesCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const refSize = 200;
  const fitted = [];

  for (let i = 0; i < lines.length; i += 1) {
    const text = lines[i];
    ctx.font = `${weight} ${refSize}px ${DISPLAY_FONT}`;
    const refTracking = refSize * trackingRatio;
    const refWidth = Math.max(1, measureTrackedWidth(ctx, text, refTracking));
    const rawSize = refSize * (targetWidth / refWidth);
    const fontSize = Math.max(minSize, Math.min(maxSize, rawSize));
    const tracking = fontSize * trackingRatio;

    ctx.font = `${weight} ${fontSize}px ${DISPLAY_FONT}`;
    const measuredWidth = Math.max(1, measureTrackedWidth(ctx, text, tracking));
    const scaleX = measuredWidth > targetWidth ? targetWidth / measuredWidth : 1;
    const box = measureGlyphBox(ctx, text, fontSize);

    fitted.push({
      text,
      fontSize,
      tracking,
      width: measuredWidth,
      scaleX,
      ascent: box.ascent,
      descent: box.descent,
      height: box.height,
      scaleY: 1,
      weight,
    });
  }

  const rawHeightSum = fitted.reduce((sum, item) => sum + item.height, 0);
  const availableTextHeight = Math.max(40, targetStackHeight - gap * Math.max(0, fitted.length - 1));

  if (rawHeightSum > 0) {
    const desiredRatio = availableTextHeight / rawHeightSum;
    const clampedRatio = Math.max(0.68, Math.min(maxScaleY, desiredRatio));
    for (let i = 0; i < fitted.length; i += 1) {
      const lineBoost =
        desiredRatio > 1.05
          ? Math.max(
              1.0,
              Math.min(
                maxScaleY,
                clampedRatio *
                  Math.pow(rawHeightSum / fitted.length / Math.max(1, fitted[i].height), 0.25),
              ),
            )
          : clampedRatio;
      fitted[i].scaleY = lineBoost;
    }

    const scaledSum = fitted.reduce((sum, item) => sum + item.height * item.scaleY, 0);
    if (scaledSum > 0) {
      const fineAdjust = Math.max(0.82, Math.min(1.15, availableTextHeight / scaledSum));
      for (let i = 0; i < fitted.length; i += 1) {
        fitted[i].scaleY = Math.max(0.68, Math.min(maxScaleY, fitted[i].scaleY * fineAdjust));
      }
    }
  }

  const totalHeight =
    fitted.reduce((sum, item) => sum + item.height * item.scaleY, 0) +
    gap * Math.max(0, fitted.length - 1);

  const result = { fitted, gap, totalHeight };
  setBoundedCache(fitHeroLinesCache, cacheKey, result);
  return result;
}

function drawFittedSingleLine(
  ctx,
  text,
  x,
  centerY,
  maxWidth,
  maxHeight,
  {
    weight = 900,
    trackingRatio = -0.04,
    align = 'center',
    minSize = 48,
    maxSize = 240,
    maxScaleY = 1.25,
  } = {},
) {
  const refSize = 180;
  ctx.font = `${weight} ${refSize}px ${DISPLAY_FONT}`;
  const refTrack = refSize * trackingRatio;
  const refW = Math.max(1, measureTrackedWidth(ctx, text, refTrack));
  const rawSize = refSize * (maxWidth / refW);
  const fontSize = Math.max(minSize, Math.min(maxSize, rawSize));
  const tracking = fontSize * trackingRatio;

  ctx.font = `${weight} ${fontSize}px ${DISPLAY_FONT}`;
  const measuredW = Math.max(1, measureTrackedWidth(ctx, text, tracking));
  const scaleX = measuredW > maxWidth ? maxWidth / measuredW : 1;
  const box = measureGlyphBox(ctx, text, fontSize);
  const scaleY = Math.max(0.65, Math.min(maxScaleY, maxHeight / Math.max(1, box.height)));

  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.translate(x, centerY);
  ctx.scale(scaleX, scaleY);
  const baselineY = (box.ascent - box.descent) * 0.5;
  drawTrackedText(ctx, text, 0, baselineY, tracking, align);
  ctx.restore();

  return {
    drawnWidth: measuredW * scaleX,
    drawnHeight: box.height * scaleY,
  };
}

function formatTimecode(timeSeconds) {
  const frameIndex = Math.floor(timeSeconds * 60) % (LOOP_SECONDS * 60);
  const wholeSec = Math.floor(timeSeconds);
  const fracFrames = Math.floor((timeSeconds - wholeSec) * 60);
  return {
    frameIndex,
    tc: `TC 00:${String(wholeSec).padStart(2, '0')}:${String(fracFrames).padStart(2, '0')}`,
    frameStr: String(frameIndex).padStart(3, '0'),
  };
}

// ============================================================================
// SHARED GRAPHIC PRIMITIVES (G CHANNEL ACCENTS)
// ============================================================================

function drawCrosshairMark(ctx, cx, cy, arm = 14, thickness = 2.5) {
  const half = thickness * 0.5;
  ctx.fillStyle = '#00FF00';
  ctx.fillRect(cx - arm, cy - half, arm * 2, thickness);
  ctx.fillRect(cx - half, cy - arm, thickness, arm * 2);
  ctx.strokeStyle = '#00FF00';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, arm * 0.48, 0, TAU);
  ctx.stroke();
}

function drawRegistrationMarks(ctx, inset = 32) {
  drawCrosshairMark(ctx, inset, inset);
  drawCrosshairMark(ctx, W - inset, inset);
  drawCrosshairMark(ctx, inset, H - inset);
  drawCrosshairMark(ctx, W - inset, H - inset);
}

function drawCornerBrackets(ctx, x, y, w, h, arm = 34, thickness = 4) {
  ctx.fillStyle = '#00FF00';
  ctx.fillRect(x, y, arm, thickness);
  ctx.fillRect(x, y, thickness, arm);
  ctx.fillRect(x + w - arm, y, arm, thickness);
  ctx.fillRect(x + w - thickness, y, thickness, arm);
  ctx.fillRect(x, y + h - thickness, arm, thickness);
  ctx.fillRect(x, y + h - arm, thickness, arm);
  ctx.fillRect(x + w - arm, y + h - thickness, arm, thickness);
  ctx.fillRect(x + w - thickness, y + h - arm, thickness, arm);
}

function drawBarcode(ctx, x, y, width, height, seed = 1, vertical = false) {
  const rng = makeRng(seed * 73 + 19);
  ctx.save();
  ctx.fillStyle = '#00FF00';

  if (vertical) {
    let cursor = y;
    const endY = y + height;
    let idx = 0;
    while (cursor < endY - 4) {
      const isGuard = idx < 2 || cursor > endY - 12;
      const barH = isGuard ? 3 : 2 + Math.floor(rng() * 5);
      const gap = isGuard ? 3 : 2 + Math.floor(rng() * 4);
      const inset = isGuard ? 0 : 8;
      if (cursor + barH <= endY) {
        ctx.fillRect(x + inset, cursor, width - inset * 2, barH);
      }
      cursor += barH + gap;
      idx += 1;
    }
  } else {
    let cursor = x;
    const endX = x + width;
    let idx = 0;
    while (cursor < endX - 4) {
      const isGuard =
        idx < 2 || Math.abs(cursor - (x + width * 0.5)) < 6 || cursor > endX - 12;
      const barW = isGuard ? 3 : 2 + Math.floor(rng() * 6);
      const gap = isGuard ? 3 : 2 + Math.floor(rng() * 5);
      const barH = isGuard ? height : height - 10;
      if (cursor + barW <= endX) {
        ctx.fillRect(cursor, y, barW, barH);
      }
      cursor += barW + gap;
      idx += 1;
    }
  }

  ctx.restore();
}

function drawHazardBar(ctx, x, y, width, height, stripeWidth = 18) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
  ctx.fillStyle = '#00FF00';
  const step = stripeWidth * 2;
  for (let sx = x - height - step; sx < x + width + height + step; sx += step) {
    ctx.beginPath();
    ctx.moveTo(sx, y + height);
    ctx.lineTo(sx + stripeWidth, y + height);
    ctx.lineTo(sx + stripeWidth + height, y);
    ctx.lineTo(sx + height, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = '#00FF00';
  ctx.lineWidth = 3;
  ctx.strokeRect(x + 1.5, y + 1.5, width - 3, height - 3);
  ctx.restore();
}

function drawMinimalRulerStrip(ctx, x, y, width, height, ticks = 16) {
  ctx.save();
  ctx.fillStyle = '#00FF00';
  ctx.fillRect(x, y, width, 2);
  ctx.fillRect(x, y + height - 2, width, 2);
  for (let i = 0; i <= ticks; i += 1) {
    const tx = x + (width * i) / ticks;
    const th = i % 4 === 0 ? height : height * 0.45;
    ctx.fillRect(tx - 1, y, 2, th);
  }
  ctx.restore();
}

// ============================================================================
// 15 PROCEDURAL VECTOR EMBLEMS (+ NONE = 16 TOTAL)
// Drawn with globalCompositeOperation = 'lighter' (R primary + G accent detail)
// ============================================================================

function drawWhaleShark(ctx, cx, cy, size, phase, primaryOnlyG = false) {
  const s = size * 0.5;
  const sway = Math.sin(phase) * 0.055;
  const tailWag = Math.sin(phase * 2) * 0.08 * s;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.14 + sway);

  ctx.fillStyle = primaryOnlyG ? '#00FF00' : '#FF0000';
  ctx.beginPath();
  ctx.moveTo(-0.88 * s, -0.06 * s);
  ctx.bezierCurveTo(-0.88 * s, -0.26 * s, -0.56 * s, -0.36 * s, -0.18 * s, -0.32 * s);
  ctx.lineTo(-0.04 * s, -0.54 * s);
  ctx.bezierCurveTo(0.05 * s, -0.52 * s, 0.10 * s, -0.36 * s, 0.14 * s, -0.24 * s);
  ctx.bezierCurveTo(0.32 * s, -0.20 * s, 0.44 * s, -0.18 * s, 0.54 * s, -0.26 * s);
  ctx.lineTo(0.58 * s, -0.14 * s);
  ctx.bezierCurveTo(0.70 * s, -0.12 * s, 0.80 * s, -0.36 * s + tailWag, 0.94 * s, -0.48 * s + tailWag);
  ctx.bezierCurveTo(0.88 * s, -0.22 * s + tailWag, 0.80 * s, -0.04 * s + tailWag * 0.5, 0.74 * s, 0.02 * s + tailWag * 0.4);
  ctx.bezierCurveTo(0.80 * s, 0.12 * s + tailWag * 0.6, 0.86 * s, 0.28 * s + tailWag, 0.90 * s, 0.36 * s + tailWag);
  ctx.bezierCurveTo(0.75 * s, 0.28 * s + tailWag * 0.5, 0.64 * s, 0.14 * s, 0.54 * s, 0.11 * s);
  ctx.bezierCurveTo(0.36 * s, 0.16 * s, 0.20 * s, 0.22 * s, 0.06 * s, 0.20 * s);
  ctx.bezierCurveTo(-0.04 * s, 0.36 * s, -0.16 * s, 0.56 * s, -0.32 * s, 0.60 * s);
  ctx.bezierCurveTo(-0.34 * s, 0.42 * s, -0.32 * s, 0.28 * s, -0.30 * s, 0.20 * s);
  ctx.bezierCurveTo(-0.56 * s, 0.22 * s, -0.84 * s, 0.16 * s, -0.88 * s, -0.06 * s);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-0.36 * s, -0.26 * s);
  ctx.bezierCurveTo(-0.28 * s, -0.44 * s, -0.18 * s, -0.52 * s, -0.10 * s, -0.48 * s);
  ctx.bezierCurveTo(-0.14 * s, -0.36 * s, -0.20 * s, -0.28 * s, -0.24 * s, -0.24 * s);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#00FF00';
  ctx.strokeStyle = '#00FF00';
  ctx.lineWidth = Math.max(2, s * 0.018);

  const spots = [
    [-0.58, -0.14, 0.028],
    [-0.44, -0.18, 0.032],
    [-0.30, -0.19, 0.030],
    [-0.16, -0.16, 0.034],
    [-0.02, -0.13, 0.028],
    [0.12, -0.10, 0.026],
    [0.26, -0.07, 0.022],
    [0.40, -0.04, 0.018],
    [-0.48, -0.04, 0.024],
    [-0.32, -0.05, 0.026],
    [-0.16, -0.03, 0.024],
    [0.00, 0.00, 0.022],
    [0.16, 0.02, 0.020],
    [-0.38, 0.08, 0.020],
    [-0.22, 0.09, 0.022],
  ];
  for (let i = 0; i < spots.length; i += 1) {
    const [sx, sy, sr] = spots[i];
    ctx.beginPath();
    ctx.arc(sx * s, sy * s, sr * s, 0, TAU);
    ctx.fill();
  }

  for (let g = 0; g < 4; g += 1) {
    const gx = (-0.56 + g * 0.045) * s;
    ctx.beginPath();
    ctx.moveTo(gx, 0.02 * s);
    ctx.lineTo(gx - 0.015 * s, 0.14 * s);
    ctx.stroke();
  }

  for (let w = 0; w < 2; w += 1) {
    const wy = (w === 0 ? -0.68 : 0.68) * s;
    const waveShift = Math.sin(phase + w * Math.PI) * 0.06 * s;
    ctx.beginPath();
    for (let k = 0; k <= 24; k += 1) {
      const u = k / 24;
      const wx = (-0.85 + u * 1.7) * s;
      const yOff = Math.sin(u * TAU * 2 + phase * 2 + w) * 0.04 * s;
      if (k === 0) ctx.moveTo(wx + waveShift, wy + yOff);
      else ctx.lineTo(wx + waveShift, wy + yOff);
    }
    ctx.stroke();
  }

  ctx.restore();
}

function drawStarburst(ctx, cx, cy, size, phase, primaryOnlyG = false) {
  const s = size * 0.5;
  const points = 12;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(phase * 0.5);

  ctx.fillStyle = primaryOnlyG ? '#00FF00' : '#FF0000';
  ctx.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const ang = (i * Math.PI) / points;
    const isOuter = i % 2 === 0;
    const radius = isOuter ? (i % 4 === 0 ? s * 0.98 : s * 0.78) : s * 0.24;
    const px = Math.cos(ang) * radius;
    const py = Math.sin(ang) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.moveTo(s * 0.16, 0);
  ctx.arc(0, 0, s * 0.16, 0, TAU, true);
  ctx.fill('evenodd');

  ctx.strokeStyle = '#00FF00';
  ctx.fillStyle = '#00FF00';
  ctx.lineWidth = Math.max(2.5, s * 0.024);
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.52, 0, TAU);
  ctx.stroke();

  ctx.lineWidth = Math.max(1.8, s * 0.015);
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.88, 0, TAU);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, s * 0.09, 0, TAU);
  ctx.fill();

  ctx.restore();
}

function drawEyeIris(ctx, cx, cy, size, phase, primaryOnlyG = false) {
  const s = size * 0.5;
  const gazeX = Math.sin(phase) * s * 0.06;
  const gazeY = Math.cos(phase * 2) * s * 0.03;

  ctx.save();
  ctx.translate(cx, cy);

  ctx.fillStyle = primaryOnlyG ? '#00FF00' : '#FF0000';
  ctx.beginPath();
  ctx.moveTo(-s * 0.96, 0);
  ctx.bezierCurveTo(-s * 0.48, -s * 0.62, s * 0.48, -s * 0.62, s * 0.96, 0);
  ctx.bezierCurveTo(s * 0.48, s * 0.62, -s * 0.48, s * 0.62, -s * 0.96, 0);
  ctx.closePath();
  ctx.moveTo(-s * 0.80, 0);
  ctx.bezierCurveTo(-s * 0.40, -s * 0.44, s * 0.40, -s * 0.44, s * 0.80, 0);
  ctx.bezierCurveTo(s * 0.40, s * 0.44, -s * 0.40, s * 0.44, -s * 0.80, 0);
  ctx.closePath();
  ctx.fill('evenodd');

  ctx.beginPath();
  ctx.arc(gazeX, gazeY, s * 0.34, 0, TAU);
  ctx.moveTo(gazeX + s * 0.22, gazeY);
  ctx.arc(gazeX, gazeY, s * 0.22, 0, TAU, true);
  ctx.fill('evenodd');

  ctx.beginPath();
  ctx.arc(gazeX, gazeY, s * 0.13, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = '#00FF00';
  ctx.fillStyle = '#00FF00';
  ctx.lineWidth = Math.max(2, s * 0.018);

  const ticks = 24;
  for (let i = 0; i < ticks; i += 1) {
    const a = (i / ticks) * TAU + phase * 0.25;
    const r0 = s * 0.21;
    const r1 = i % 3 === 0 ? s * 0.39 : s * 0.32;
    ctx.beginPath();
    ctx.moveTo(gazeX + Math.cos(a) * r0, gazeY + Math.sin(a) * r0);
    ctx.lineTo(gazeX + Math.cos(a) * r1, gazeY + Math.sin(a) * r1);
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.moveTo(-s * 1.08, 0);
  ctx.lineTo(-s * 0.96, 0);
  ctx.moveTo(s * 0.96, 0);
  ctx.lineTo(s * 1.08, 0);
  ctx.stroke();

  const gx = gazeX + s * 0.08;
  const gy = gazeY - s * 0.08;
  const gr = s * 0.045;
  ctx.beginPath();
  ctx.moveTo(gx, gy - gr);
  ctx.lineTo(gx + gr, gy);
  ctx.lineTo(gx, gy + gr);
  ctx.lineTo(gx - gr, gy);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawHourglass(ctx, cx, cy, size, phase, primaryOnlyG = false) {
  const s = size * 0.5;
  const fillRatio = 0.22 + 0.56 * (0.5 + 0.5 * Math.sin(phase));

  ctx.save();
  ctx.translate(cx, cy);

  ctx.fillStyle = primaryOnlyG ? '#00FF00' : '#FF0000';
  ctx.fillRect(-s * 0.72, -s * 0.94, s * 1.44, s * 0.14);
  ctx.fillRect(-s * 0.72, s * 0.80, s * 1.44, s * 0.14);

  ctx.beginPath();
  ctx.moveTo(-s * 0.62, -s * 0.76);
  ctx.lineTo(s * 0.62, -s * 0.76);
  ctx.lineTo(s * 0.10, 0);
  ctx.lineTo(s * 0.62, s * 0.76);
  ctx.lineTo(-s * 0.62, s * 0.76);
  ctx.lineTo(-s * 0.10, 0);
  ctx.closePath();

  ctx.moveTo(-s * 0.46, -s * 0.66);
  ctx.lineTo(s * 0.46, -s * 0.66);
  ctx.lineTo(0, -s * 0.08);
  ctx.closePath();

  ctx.moveTo(0, s * 0.08);
  ctx.lineTo(s * 0.46, s * 0.66);
  ctx.lineTo(-s * 0.46, s * 0.66);
  ctx.closePath();
  ctx.fill('evenodd');

  const topSandH = s * 0.50 * (1 - fillRatio * 0.75);
  const topSandW = (topSandH / (s * 0.58)) * s * 0.40;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.12);
  ctx.lineTo(-topSandW, -s * 0.12 - topSandH);
  ctx.lineTo(topSandW, -s * 0.12 - topSandH);
  ctx.closePath();
  ctx.fill();

  const botSandH = s * 0.46 * (0.25 + fillRatio * 0.75);
  ctx.beginPath();
  ctx.moveTo(-s * 0.40, s * 0.63);
  ctx.lineTo(s * 0.40, s * 0.63);
  ctx.lineTo(0, s * 0.63 - botSandH);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#00FF00';
  ctx.strokeStyle = '#00FF00';
  ctx.lineWidth = Math.max(2, s * 0.02);

  ctx.fillRect(-s * 0.68, -s * 0.78, s * 0.04, s * 1.56);
  ctx.fillRect(s * 0.64, -s * 0.78, s * 0.04, s * 1.56);

  for (let i = 0; i < 6; i += 1) {
    const frac = (((i / 6 + phase / TAU) % 1) + 1) % 1;
    const py = -s * 0.04 + frac * s * 0.56;
    ctx.fillRect(-s * 0.02, py, s * 0.04, s * 0.045);
  }

  ctx.beginPath();
  ctx.moveTo(-s * 0.36, 0);
  ctx.lineTo(-s * 0.18, 0);
  ctx.moveTo(s * 0.18, 0);
  ctx.lineTo(s * 0.36, 0);
  ctx.stroke();

  ctx.restore();
}

function drawOrbitRings(ctx, cx, cy, size, phase, primaryOnlyG = false) {
  const s = size * 0.5;

  ctx.save();
  ctx.translate(cx, cy);

  ctx.fillStyle = primaryOnlyG ? '#00FF00' : '#FF0000';
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.34, 0, TAU);
  ctx.moveTo(-s * 0.10 + s * 0.12, -s * 0.12);
  ctx.arc(-s * 0.10, -s * 0.12, s * 0.12, 0, TAU, true);
  ctx.fill('evenodd');

  ctx.save();
  ctx.rotate(-0.42);
  ctx.strokeStyle = primaryOnlyG ? '#00FF00' : '#FF0000';
  ctx.lineWidth = Math.max(4, s * 0.075);
  ctx.beginPath();
  ctx.ellipse(0, 0, s * 0.94, s * 0.30, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = '#00FF00';
  ctx.fillStyle = '#00FF00';
  ctx.lineWidth = Math.max(2, s * 0.02);

  const tilts = [0.46, -0.42, 1.15];
  const rxList = [s * 0.88, s * 0.72, s * 0.82];
  const ryList = [s * 0.26, s * 0.22, s * 0.34];

  for (let i = 0; i < tilts.length; i += 1) {
    ctx.save();
    ctx.rotate(tilts[i]);
    ctx.beginPath();
    ctx.ellipse(0, 0, rxList[i], ryList[i], 0, 0, TAU);
    ctx.stroke();

    const ang = phase * (i % 2 === 0 ? 1 : -1) + i * 2.1;
    const mx = Math.cos(ang) * rxList[i];
    const my = Math.sin(ang) * ryList[i];
    ctx.beginPath();
    ctx.arc(mx, my, s * 0.055, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function drawBarcodeSeal(ctx, cx, cy, size, phase, primaryOnlyG = false) {
  const s = size * 0.5;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-phase);

  ctx.fillStyle = primaryOnlyG ? '#00FF00' : '#FF0000';
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.86, 0, TAU);
  ctx.moveTo(s * 0.72, 0);
  ctx.arc(0, 0, s * 0.72, 0, TAU, true);
  ctx.fill('evenodd');

  ctx.beginPath();
  for (let i = 0; i < 16; i += 1) {
    const a = (i * Math.PI) / 8;
    const r = i % 2 === 0 ? s * 0.44 : s * 0.16;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#00FF00';
  ctx.fillStyle = '#00FF00';
  ctx.lineWidth = Math.max(2, s * 0.02);

  const ticks = 36;
  for (let i = 0; i < ticks; i += 1) {
    const a = (i / ticks) * TAU;
    const r0 = s * 0.88;
    const r1 = i % 3 === 0 ? s * 1.0 : s * 0.94;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(0, 0, s * 0.56, 0, TAU);
  ctx.stroke();

  for (let b = -4; b <= 4; b += 1) {
    const bw = Math.abs(b) % 2 === 0 ? s * 0.035 : s * 0.018;
    ctx.fillRect(b * s * 0.075 - bw * 0.5, s * 0.44, bw, s * 0.18);
  }

  ctx.restore();
}

function drawCrosshairEmblem(ctx, cx, cy, size, phase, primaryOnlyG = false) {
  const s = size * 0.5;

  ctx.save();
  ctx.translate(cx, cy);

  ctx.strokeStyle = primaryOnlyG ? '#00FF00' : '#FF0000';
  ctx.fillStyle = primaryOnlyG ? '#00FF00' : '#FF0000';
  ctx.lineWidth = Math.max(4, s * 0.055);

  for (let q = 0; q < 4; q += 1) {
    const a0 = q * (Math.PI * 0.5) + 0.22;
    const a1 = (q + 1) * (Math.PI * 0.5) - 0.22;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.72, a0, a1);
    ctx.stroke();
  }

  const armT = Math.max(4, s * 0.045);
  ctx.fillRect(-s * 0.96, -armT * 0.5, s * 0.66, armT);
  ctx.fillRect(s * 0.30, -armT * 0.5, s * 0.66, armT);
  ctx.fillRect(-armT * 0.5, -s * 0.96, armT, s * 0.66);
  ctx.fillRect(-armT * 0.5, s * 0.30, armT, s * 0.66);

  ctx.beginPath();
  ctx.arc(0, 0, s * 0.09, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = '#00FF00';
  ctx.fillStyle = '#00FF00';
  ctx.lineWidth = Math.max(2, s * 0.018);

  for (let i = -5; i <= 5; i += 1) {
    if (i === 0) continue;
    const pos = i * s * 0.14;
    const tl = i % 2 === 0 ? s * 0.09 : s * 0.05;
    ctx.beginPath();
    ctx.moveTo(pos, -tl);
    ctx.lineTo(pos, tl);
    ctx.moveTo(-tl, pos);
    ctx.lineTo(tl, pos);
    ctx.stroke();
  }

  ctx.save();
  ctx.rotate(phase);
  ctx.setLineDash([s * 0.12, s * 0.08]);
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.44, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  drawCornerBrackets(ctx, -s * 0.96, -s * 0.96, s * 1.92, s * 1.92, s * 0.28, Math.max(3, s * 0.025));

  ctx.restore();
}

function drawSpikeHalo(ctx, cx, cy, size, phase, primaryOnlyG = false) {
  const s = size * 0.5;
  const spikes = 16;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(phase * 0.5);

  ctx.fillStyle = primaryOnlyG ? '#00FF00' : '#FF0000';
  ctx.beginPath();
  for (let i = 0; i < spikes; i += 1) {
    const a0 = (i / spikes) * TAU;
    const aMid = ((i + 0.42) / spikes) * TAU;
    const aTip = ((i + 0.52) / spikes) * TAU;
    const aNext = ((i + 1) / spikes) * TAU;
    const rBase = s * 0.54;
    const rTip = i % 2 === 0 ? s * 0.98 : s * 0.78;
    const x0 = Math.cos(a0) * rBase;
    const y0 = Math.sin(a0) * rBase;
    const xTip = Math.cos(aTip) * rTip;
    const yTip = Math.sin(aTip) * rTip;
    const xCtrl = Math.cos(aMid) * (rBase * 1.12);
    const yCtrl = Math.sin(aMid) * (rBase * 1.12);
    const xNext = Math.cos(aNext) * rBase;
    const yNext = Math.sin(aNext) * rBase;

    if (i === 0) ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(xCtrl, yCtrl, xTip, yTip);
    ctx.quadraticCurveTo(
      Math.cos(aTip + 0.08) * (rBase * 1.05),
      Math.sin(aTip + 0.08) * (rBase * 1.05),
      xNext,
      yNext,
    );
  }
  ctx.closePath();
  ctx.moveTo(s * 0.40, 0);
  ctx.arc(0, 0, s * 0.40, 0, TAU, true);
  ctx.fill('evenodd');

  ctx.strokeStyle = '#00FF00';
  ctx.fillStyle = '#00FF00';
  ctx.lineWidth = Math.max(2, s * 0.018);

  ctx.beginPath();
  ctx.arc(0, 0, s * 0.30, 0, TAU);
  ctx.stroke();

  for (let k = 0; k < 4; k += 1) {
    ctx.save();
    ctx.rotate(k * Math.PI * 0.5);
    ctx.beginPath();
    ctx.moveTo(0, -s * 1.06);
    ctx.lineTo(s * 0.045, -s * 0.54);
    ctx.lineTo(-s * 0.045, -s * 0.54);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function drawSpiralVortex(ctx, cx, cy, size, phase, primaryOnlyG = false) {
  const s = size * 0.5;
  const arms = 3;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(phase);

  ctx.strokeStyle = primaryOnlyG ? '#00FF00' : '#FF0000';
  ctx.lineCap = 'round';
  for (let arm = 0; arm < arms; arm += 1) {
    const baseAngle = (arm / arms) * TAU;
    const steps = 42;
    for (let i = 0; i < steps; i += 1) {
      const u0 = i / steps;
      const u1 = (i + 1) / steps;
      const r0 = s * (0.08 + u0 * 0.86);
      const r1 = s * (0.08 + u1 * 0.86);
      const a0 = baseAngle + u0 * TAU * 1.45;
      const a1 = baseAngle + u1 * TAU * 1.45;
      ctx.lineWidth = Math.max(3, s * (0.025 + u0 * 0.075));
      ctx.beginPath();
      ctx.moveTo(Math.cos(a0) * r0, Math.sin(a0) * r0);
      ctx.lineTo(Math.cos(a1) * r1, Math.sin(a1) * r1);
      ctx.stroke();
    }
  }

  ctx.strokeStyle = '#00FF00';
  ctx.lineWidth = Math.max(1.8, s * 0.016);
  for (let r = 1; r <= 4; r += 1) {
    ctx.beginPath();
    ctx.arc(0, 0, s * (r * 0.23), 0, TAU);
    ctx.stroke();
  }

  ctx.rotate(-phase * 2);
  for (let k = 0; k < 6; k += 1) {
    const a = (k / 6) * TAU;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * s * 0.20, Math.sin(a) * s * 0.20);
    ctx.lineTo(Math.cos(a) * s * 0.96, Math.sin(a) * s * 0.96);
    ctx.stroke();
  }

  ctx.restore();
}

// 11. WIRE_GLOBE: 3D projected latitude/longitude wireframe sphere + tilted orbit ring
function drawWireGlobe(ctx, cx, cy, size, phase, primaryOnlyG = false) {
  const s = size * 0.5;
  const r = s * 0.78;
  const tiltX = 0.34;
  const cosX = Math.cos(tiltX);
  const sinX = Math.sin(tiltX);

  function project(lat, lon) {
    const cl = Math.cos(lat);
    const x0 = cl * Math.cos(lon + phase);
    const y0 = Math.sin(lat);
    const z0 = cl * Math.sin(lon + phase);
    const y1 = y0 * cosX - z0 * sinX;
    const z1 = y0 * sinX + z0 * cosX;
    return { x: x0 * r, y: -y1 * r, z: z1 };
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.22);

  // Primary R channel: outer sphere ring + meridians + parallels
  ctx.strokeStyle = primaryOnlyG ? '#00FF00' : '#FF0000';
  ctx.lineWidth = Math.max(3.5, s * 0.042);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.stroke();

  // 6 Longitude meridians (front hemisphere bold, full loop clean)
  const meridians = 6;
  ctx.lineWidth = Math.max(2.4, s * 0.026);
  for (let m = 0; m < meridians; m += 1) {
    const lon = (m / meridians) * Math.PI;
    ctx.beginPath();
    const steps = 48;
    for (let k = 0; k <= steps; k += 1) {
      const lat = -Math.PI * 0.5 + (k / steps) * Math.PI;
      const p = project(lat, lon);
      if (k === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();

    ctx.beginPath();
    for (let k = 0; k <= steps; k += 1) {
      const lat = -Math.PI * 0.5 + (k / steps) * Math.PI;
      const p = project(lat, lon + Math.PI);
      if (k === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }

  // 5 Latitude parallels
  const lats = [-1.05, -0.52, 0, 0.52, 1.05];
  for (let i = 0; i < lats.length; i += 1) {
    const lat = lats[i];
    ctx.lineWidth = lat === 0 ? Math.max(3.2, s * 0.036) : Math.max(2, s * 0.022);
    ctx.beginPath();
    const steps = 48;
    for (let k = 0; k <= steps; k += 1) {
      const lon = (k / steps) * TAU;
      const p = project(lat, lon);
      if (k === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }

  // Accent G channel: tilted equatorial orbit ring, satellite dot & polar axis needle
  ctx.strokeStyle = '#00FF00';
  ctx.fillStyle = '#00FF00';
  ctx.lineWidth = Math.max(2.4, s * 0.025);

  // Polar axis needle
  const north = project(Math.PI * 0.5, 0);
  const south = project(-Math.PI * 0.5, 0);
  ctx.beginPath();
  ctx.moveTo(north.x * 1.24, north.y * 1.24);
  ctx.lineTo(north.x * 1.02, north.y * 1.02);
  ctx.moveTo(south.x * 1.24, south.y * 1.24);
  ctx.lineTo(south.x * 1.02, south.y * 1.02);
  ctx.stroke();

  // Tilted orbital ring
  ctx.save();
  ctx.rotate(0.42);
  ctx.beginPath();
  ctx.ellipse(0, 0, s * 1.02, s * 0.30, 0, 0, TAU);
  ctx.stroke();

  const satX = Math.cos(phase * 2) * s * 1.02;
  const satY = Math.sin(phase * 2) * s * 0.30;
  ctx.beginPath();
  ctx.arc(satX, satY, s * 0.06, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

// 12. CHROME_HEART: Sharp Y2K neo-tribal spiked symmetrical heart with metallic facets
function drawChromeHeart(ctx, cx, cy, size, phase, primaryOnlyG = false) {
  const s = size * 0.5;
  const pulse = 1 + 0.04 * Math.sin(phase * 2);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(pulse, pulse);

  // Primary R channel: sharp neo-tribal spiked heart with hollow inner contour facet
  ctx.fillStyle = primaryOnlyG ? '#00FF00' : '#FF0000';
  ctx.beginPath();
  // Start at top cleft spike
  ctx.moveTo(0, -s * 0.44);
  // Right upper lobe sweeping into aggressive wing spike
  ctx.bezierCurveTo(s * 0.22, -s * 0.88, s * 0.72, -s * 0.84, s * 0.98, -s * 0.38);
  // Wing barb notch
  ctx.bezierCurveTo(s * 0.76, -s * 0.26, s * 0.74, -s * 0.08, s * 0.88, s * 0.06);
  // Lower flank sweeping to sharp razor bottom tip
  ctx.bezierCurveTo(s * 0.56, s * 0.24, s * 0.24, s * 0.58, 0, s * 0.98);
  // Left mirror back up
  ctx.bezierCurveTo(-s * 0.24, s * 0.58, -s * 0.56, s * 0.24, -s * 0.88, s * 0.06);
  ctx.bezierCurveTo(-s * 0.74, -s * 0.08, -s * 0.76, -s * 0.26, -s * 0.98, -s * 0.38);
  ctx.bezierCurveTo(-s * 0.72, -s * 0.84, -s * 0.22, -s * 0.88, 0, -s * 0.44);
  ctx.closePath();

  // Inner metallic heart cutout (evenodd)
  ctx.moveTo(0, -s * 0.16);
  ctx.bezierCurveTo(s * 0.18, -s * 0.48, s * 0.48, -s * 0.44, s * 0.48, -s * 0.12);
  ctx.bezierCurveTo(s * 0.46, s * 0.16, s * 0.18, s * 0.38, 0, s * 0.62);
  ctx.bezierCurveTo(-s * 0.18, s * 0.38, -s * 0.46, s * 0.16, -s * 0.48, -s * 0.12);
  ctx.bezierCurveTo(-s * 0.48, -s * 0.44, -s * 0.18, -s * 0.48, 0, -s * 0.16);
  ctx.closePath();
  ctx.fill('evenodd');

  // Accent G channel: metallic contour lines, vertical chrome spear, inner diamond core, sparks
  ctx.strokeStyle = '#00FF00';
  ctx.fillStyle = '#00FF00';
  ctx.lineWidth = Math.max(2.2, s * 0.022);

  // Vertical symmetry spear
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.94);
  ctx.lineTo(s * 0.045, -s * 0.42);
  ctx.lineTo(0, s * 0.36);
  ctx.lineTo(-s * 0.045, -s * 0.42);
  ctx.closePath();
  ctx.fill();

  // Metallic highlight contour curves on left & right lobes
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * s * 0.24, -s * 0.56);
    ctx.bezierCurveTo(dir * s * 0.52, -s * 0.62, dir * s * 0.68, -s * 0.38, dir * s * 0.62, -s * 0.08);
    ctx.stroke();

    // Flanking spark diamond
    const sx = dir * s * 0.84;
    const sy = -s * 0.66;
    const sr = s * 0.085;
    ctx.beginPath();
    ctx.moveTo(sx, sy - sr);
    ctx.lineTo(sx + sr * 0.6, sy);
    ctx.lineTo(sx, sy + sr);
    ctx.lineTo(sx - sr * 0.6, sy);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

// 13. SKULL_GLITCH: Bold geometric minimalist skull with offset glitch slice bands
function drawSkullGlitch(ctx, cx, cy, size, phase, primaryOnlyG = false) {
  const s = size * 0.5;
  const glitchShift = Math.sin(phase * 2) * s * 0.07;

  ctx.save();
  ctx.translate(cx, cy);

  // Primary R channel: geometric cranium + jaw with hollow eyes, nose & teeth via evenodd
  ctx.fillStyle = primaryOnlyG ? '#00FF00' : '#FF0000';
  ctx.beginPath();
  // Outer skull silhouette
  ctx.moveTo(-s * 0.68, -s * 0.16);
  ctx.bezierCurveTo(-s * 0.72, -s * 0.78, -s * 0.36, -s * 0.94, 0, -s * 0.94);
  ctx.bezierCurveTo(s * 0.36, -s * 0.94, s * 0.72, -s * 0.78, s * 0.68, -s * 0.16);
  // Right cheekbone notch down to jaw
  ctx.lineTo(s * 0.74, s * 0.10);
  ctx.lineTo(s * 0.50, s * 0.32);
  ctx.lineTo(s * 0.44, s * 0.86);
  ctx.lineTo(-s * 0.44, s * 0.86);
  ctx.lineTo(-s * 0.50, s * 0.32);
  ctx.lineTo(-s * 0.74, s * 0.10);
  ctx.closePath();

  // Left geometric octagonal eye socket cutout
  ctx.rect(-s * 0.48, -s * 0.24, s * 0.34, s * 0.30);
  // Right geometric eye socket cutout
  ctx.rect(s * 0.14, -s * 0.24, s * 0.34, s * 0.30);

  // Inverted triangle nasal cavity cutout
  ctx.moveTo(0, s * 0.06);
  ctx.lineTo(s * 0.11, s * 0.32);
  ctx.lineTo(-s * 0.11, s * 0.32);
  ctx.closePath();

  // 3 vertical teeth gap cutouts along jaw
  ctx.rect(-s * 0.24, s * 0.54, s * 0.07, s * 0.34);
  ctx.rect(-s * 0.035, s * 0.54, s * 0.07, s * 0.34);
  ctx.rect(s * 0.17, s * 0.54, s * 0.07, s * 0.34);

  ctx.fill('evenodd');

  // Accent G channel: offset horizontal glitch slice bands + crosshair eye pupils + temple ticks
  ctx.fillStyle = '#00FF00';
  ctx.strokeStyle = '#00FF00';
  ctx.lineWidth = Math.max(2, s * 0.02);

  // 3 Offset glitch slice bars cutting across skull
  ctx.fillRect(-s * 0.92 + glitchShift, -s * 0.52, s * 1.84, s * 0.055);
  ctx.fillRect(-s * 0.86 - glitchShift * 1.3, s * 0.02, s * 1.72, s * 0.045);
  ctx.fillRect(-s * 0.72 + glitchShift * 0.9, s * 0.44, s * 1.44, s * 0.045);

  // Flanking micro glitch fragments
  ctx.fillRect(s * 0.72 + glitchShift, -s * 0.36, s * 0.24, s * 0.04);
  ctx.fillRect(-s * 0.96 - glitchShift, s * 0.24, s * 0.26, s * 0.04);

  // Geometric cross pupils inside hollow eye sockets
  for (const ex of [-s * 0.31, s * 0.31]) {
    const ey = -s * 0.09;
    ctx.fillRect(ex - s * 0.08, ey - s * 0.018, s * 0.16, s * 0.036);
    ctx.fillRect(ex - s * 0.018, ey - s * 0.08, s * 0.036, s * 0.16);
  }

  ctx.restore();
}

// 14. SUN_ECLIPSE: Brutalist total solar eclipse with 24 spike rays & lunar phase strip
function drawSunEclipse(ctx, cx, cy, size, phase, primaryOnlyG = false) {
  const s = size * 0.5;
  const eclipseCy = -s * 0.12;

  ctx.save();
  ctx.translate(cx, cy);

  // Primary R channel: glowing corona ring (hollow stark dark disc) + 24 geometric spike rays
  ctx.save();
  ctx.translate(0, eclipseCy);
  ctx.rotate(phase);

  ctx.fillStyle = primaryOnlyG ? '#00FF00' : '#FF0000';
  // Corona ring via evenodd
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.52, 0, TAU);
  ctx.moveTo(s * 0.36, 0);
  ctx.arc(0, 0, s * 0.36, 0, TAU, true);
  ctx.fill('evenodd');

  // 24 alternating sharp geometric spike rays
  const rays = 24;
  for (let i = 0; i < rays; i += 1) {
    const a = (i / rays) * TAU;
    const halfSpan = (0.28 / rays) * TAU;
    const r0 = s * 0.50;
    const r1 = i % 2 === 0 ? s * 0.86 : s * 0.68;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a - halfSpan) * r0, Math.sin(a - halfSpan) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.lineTo(Math.cos(a + halfSpan) * r0, Math.sin(a + halfSpan) * r0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Accent G channel: outer halo ring, diamond flare burst, and 5-icon lunar phase strip underneath
  ctx.strokeStyle = '#00FF00';
  ctx.fillStyle = '#00FF00';
  ctx.lineWidth = Math.max(2, s * 0.02);

  ctx.beginPath();
  ctx.arc(0, eclipseCy, s * 0.60, 0, TAU);
  ctx.stroke();

  // Diamond ring flare at upper-right rim of totality
  const flareAng = -0.65 + Math.sin(phase) * 0.18;
  const fx = Math.cos(flareAng) * s * 0.44;
  const fy = eclipseCy + Math.sin(flareAng) * s * 0.44;
  ctx.beginPath();
  ctx.moveTo(fx, fy - s * 0.16);
  ctx.lineTo(fx + s * 0.045, fy - s * 0.045);
  ctx.lineTo(fx + s * 0.16, fy);
  ctx.lineTo(fx + s * 0.045, fy + s * 0.045);
  ctx.lineTo(fx, fy + s * 0.16);
  ctx.lineTo(fx - s * 0.045, fy + s * 0.045);
  ctx.lineTo(fx - s * 0.16, fy);
  ctx.lineTo(fx - s * 0.045, fy - s * 0.045);
  ctx.closePath();
  ctx.fill();

  // Lunar phase strip underneath (5 moons along y = +s * 0.84)
  const stripY = s * 0.84;
  const moonR = s * 0.085;
  ctx.beginPath();
  ctx.moveTo(-s * 0.78, stripY);
  ctx.lineTo(s * 0.78, stripY);
  ctx.stroke();

  for (let m = -2; m <= 2; m += 1) {
    const mx = m * s * 0.30;
    ctx.beginPath();
    ctx.arc(mx, stripY, moonR, 0, TAU);
    if (m === 0) {
      ctx.fill();
    } else {
      ctx.stroke();
      ctx.beginPath();
      if (m < 0) {
        ctx.arc(mx, stripY, moonR, Math.PI * 0.5, Math.PI * 1.5);
      } else {
        ctx.arc(mx, stripY, moonR, -Math.PI * 0.5, Math.PI * 0.5);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.restore();
}

// 15. CHECKER_WARP: Op-art Vasarely spherically warped checkerboard disc portal
function drawCheckerWarp(ctx, cx, cy, size, phase, primaryOnlyG = false) {
  const s = size * 0.5;
  const rDisc = s * 0.86;
  const bulge = 0.52 + 0.18 * Math.sin(phase * 2);

  function warpPoint(u, v) {
    const r = Math.hypot(u, v);
    const clampedR = Math.min(1.4, r);
    const factor = 1 / (1 + bulge * Math.max(0, 1 - clampedR * clampedR * 0.75));
    const scale = 1 + bulge * 0.65;
    return {
      x: u * factor * scale * rDisc,
      y: v * factor * scale * rDisc,
    };
  }

  ctx.save();
  ctx.translate(cx, cy);

  // Clip warped checkerboard strictly inside circular portal
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, rDisc, 0, TAU);
  ctx.clip();

  ctx.rotate(Math.sin(phase) * 0.18);

  const cells = 8;
  const step = 2 / cells;
  ctx.fillStyle = primaryOnlyG ? '#00FF00' : '#FF0000';

  for (let iy = 0; iy < cells; iy += 1) {
    for (let ix = 0; ix < cells; ix += 1) {
      if ((ix + iy) % 2 !== 0) continue;
      const u0 = -1 + ix * step;
      const v0 = -1 + iy * step;
      const u1 = u0 + step;
      const v1 = v0 + step;
      const p00 = warpPoint(u0, v0);
      const p10 = warpPoint(u1, v0);
      const p11 = warpPoint(u1, v1);
      const p01 = warpPoint(u0, v1);

      ctx.beginPath();
      ctx.moveTo(p00.x, p00.y);
      ctx.lineTo(p10.x, p10.y);
      ctx.lineTo(p11.x, p11.y);
      ctx.lineTo(p01.x, p01.y);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();

  // Accent G channel: crisp outer double portal ring + cardinal calibration ticks
  ctx.strokeStyle = '#00FF00';
  ctx.fillStyle = '#00FF00';
  ctx.lineWidth = Math.max(3, s * 0.032);
  ctx.beginPath();
  ctx.arc(0, 0, rDisc, 0, TAU);
  ctx.stroke();

  ctx.lineWidth = Math.max(1.8, s * 0.016);
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.96, 0, TAU);
  ctx.stroke();

  for (let k = 0; k < 4; k += 1) {
    const a = k * Math.PI * 0.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * rDisc, Math.sin(a) * rDisc);
    ctx.lineTo(Math.cos(a) * s * 1.04, Math.sin(a) * s * 1.04);
    ctx.stroke();
  }

  ctx.restore();
}

// 16. CYBER_SIGIL: Symmetrical neo-tribal cyber-sigilism thorn-wing glyph
function drawCyberSigil(ctx, cx, cy, size, phase, primaryOnlyG = false) {
  const s = size * 0.5;
  const wingSpread = 1 + 0.05 * Math.sin(phase * 2);

  ctx.save();
  ctx.translate(cx, cy);

  // Primary R channel: symmetrical sweeping Bezier thorn-wings + vertical spine + hollow diamond core
  ctx.fillStyle = primaryOnlyG ? '#00FF00' : '#FF0000';

  // Central hollow diamond core + vertical spear spine
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.96);
  ctx.lineTo(s * 0.12, -s * 0.28);
  ctx.lineTo(s * 0.28, 0);
  ctx.lineTo(s * 0.12, s * 0.28);
  ctx.lineTo(0, s * 0.96);
  ctx.lineTo(-s * 0.12, s * 0.28);
  ctx.lineTo(-s * 0.28, 0);
  ctx.lineTo(-s * 0.12, -s * 0.28);
  ctx.closePath();

  // Inner diamond cutout
  ctx.moveTo(0, -s * 0.22);
  ctx.lineTo(s * 0.13, 0);
  ctx.lineTo(0, s * 0.22);
  ctx.lineTo(-s * 0.13, 0);
  ctx.closePath();
  ctx.fill('evenodd');

  // Mirrored sweeping thorn-wings (left & right)
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.scale(dir * wingSpread, 1);

    // Upper sweeping razor blade
    ctx.beginPath();
    ctx.moveTo(s * 0.14, -s * 0.14);
    ctx.bezierCurveTo(s * 0.36, -s * 0.56, s * 0.72, -s * 0.72, s * 0.98, -s * 0.44);
    ctx.bezierCurveTo(s * 0.72, -s * 0.42, s * 0.50, -s * 0.28, s * 0.34, -s * 0.04);
    ctx.closePath();
    ctx.fill();

    // Mid-wing sweeping hook blade
    ctx.beginPath();
    ctx.moveTo(s * 0.24, 0);
    ctx.bezierCurveTo(s * 0.54, -s * 0.12, s * 0.80, -s * 0.02, s * 0.94, s * 0.24);
    ctx.bezierCurveTo(s * 0.70, s * 0.14, s * 0.48, s * 0.12, s * 0.24, s * 0.16);
    ctx.closePath();
    ctx.fill();

    // Lower trailing barb
    ctx.beginPath();
    ctx.moveTo(s * 0.10, s * 0.24);
    ctx.bezierCurveTo(s * 0.32, s * 0.36, s * 0.52, s * 0.58, s * 0.58, s * 0.80);
    ctx.bezierCurveTo(s * 0.40, s * 0.62, s * 0.24, s * 0.48, s * 0.08, s * 0.42);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  // Accent G channel: filigree mirror arcs + pulsing core diamond + horizontal needle
  ctx.strokeStyle = '#00FF00';
  ctx.fillStyle = '#00FF00';
  ctx.lineWidth = Math.max(2, s * 0.018);

  const coreScale = 1 + 0.14 * Math.sin(phase * 2);
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.11 * coreScale);
  ctx.lineTo(s * 0.065 * coreScale, 0);
  ctx.lineTo(0, s * 0.11 * coreScale);
  ctx.lineTo(-s * 0.065 * coreScale, 0);
  ctx.closePath();
  ctx.fill();

  // Horizontal filigree axis
  ctx.beginPath();
  ctx.moveTo(-s * 0.98, 0);
  ctx.lineTo(-s * 0.32, 0);
  ctx.moveTo(s * 0.32, 0);
  ctx.lineTo(s * 0.98, 0);
  ctx.stroke();

  // Thin sweeping mirror filigree arcs
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * s * 0.18, -s * 0.48);
    ctx.bezierCurveTo(dir * s * 0.48, -s * 0.82, dir * s * 0.84, -s * 0.78, dir * s * 0.96, -s * 0.62);
    ctx.stroke();
  }

  ctx.restore();
}

function drawEmblem(ctx, emblem, cx, cy, size, phase, { primaryOnlyG = false } = {}) {
  const key = VALID_EMBLEMS.has(emblem) ? emblem : 'NONE';
  if (key === 'NONE' || size <= 4) return;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  switch (key) {
    case 'WHALE_SHARK':
      drawWhaleShark(ctx, cx, cy, size, phase, primaryOnlyG);
      break;
    case 'STARBURST':
      drawStarburst(ctx, cx, cy, size, phase, primaryOnlyG);
      break;
    case 'EYE_IRIS':
      drawEyeIris(ctx, cx, cy, size, phase, primaryOnlyG);
      break;
    case 'HOURGLASS':
      drawHourglass(ctx, cx, cy, size, phase, primaryOnlyG);
      break;
    case 'ORBIT_RINGS':
      drawOrbitRings(ctx, cx, cy, size, phase, primaryOnlyG);
      break;
    case 'BARCODE_SEAL':
      drawBarcodeSeal(ctx, cx, cy, size, phase, primaryOnlyG);
      break;
    case 'CROSSHAIR':
      drawCrosshairEmblem(ctx, cx, cy, size, phase, primaryOnlyG);
      break;
    case 'SPIKE_HALO':
      drawSpikeHalo(ctx, cx, cy, size, phase, primaryOnlyG);
      break;
    case 'SPIRAL_VORTEX':
      drawSpiralVortex(ctx, cx, cy, size, phase, primaryOnlyG);
      break;
    case 'WIRE_GLOBE':
      drawWireGlobe(ctx, cx, cy, size, phase, primaryOnlyG);
      break;
    case 'CHROME_HEART':
      drawChromeHeart(ctx, cx, cy, size, phase, primaryOnlyG);
      break;
    case 'SKULL_GLITCH':
      drawSkullGlitch(ctx, cx, cy, size, phase, primaryOnlyG);
      break;
    case 'SUN_ECLIPSE':
      drawSunEclipse(ctx, cx, cy, size, phase, primaryOnlyG);
      break;
    case 'CHECKER_WARP':
      drawCheckerWarp(ctx, cx, cy, size, phase, primaryOnlyG);
      break;
    case 'CYBER_SIGIL':
      drawCyberSigil(ctx, cx, cy, size, phase, primaryOnlyG);
      break;
    default:
      break;
  }
  ctx.restore();
}

// ============================================================================
// 11 DISTINCT GENERATIVE POSTER LAYOUTS
// ============================================================================

// 1. MONOLITH: Giant edge-to-edge 3-line Geist 900 stack + G emblem watermark + subtext footer
function drawMonolithLayout(ctx, copy, mode, emblem, subtextMode, timeSeconds, beatProgress, seed) {
  const lines = [copy.line1, copy.line2, copy.line3];
  const loopPhase = (timeSeconds / LOOP_SECONDS) * TAU;
  const heroTop = 118;
  const heroBottom = 1044;
  const heroCenterY = (heroTop + heroBottom) * 0.5;
  const targetWidth = mode === 'ECHO' ? W * 0.86 : W * 0.91;
  const targetHeight = heroBottom - heroTop - 28;
  const { fitted, gap, totalHeight } = fitHeroLines(
    ctx,
    lines,
    targetWidth,
    targetHeight,
    130,
    340,
    { gap: 26, maxScaleY: 1.55 },
  );

  if (emblem !== 'NONE') {
    drawEmblem(ctx, emblem, W * 0.5, heroCenterY, 440, loopPhase, { primaryOnlyG: true });
  }

  // RED channel: monumental 3-line display stack
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#FF0000';
  ctx.textBaseline = 'alphabetic';

  let cursorY = heroCenterY - totalHeight * 0.5;
  for (let i = 0; i < fitted.length; i += 1) {
    const item = fitted[i];
    const lineHeight = item.height * item.scaleY;
    const centerY = cursorY + lineHeight * 0.5;

    let dx = 0;
    let dy = 0;
    let bx = 1;
    let by = 1;

    if (mode === 'ECHO') {
      const sweep = loopPhase * 2;
      dx = Math.sin(sweep + i * 1.25) * (54 + i * 6);
      dy = Math.cos(sweep + i * 1.4) * 20;
      bx = 1 + 0.025 * Math.sin(sweep + i * 0.9);
      by = bx;
    } else if (mode === 'FLUID') {
      dx = Math.sin(loopPhase * 3 + i * 1.15) * 18;
      dy = Math.cos(loopPhase * 2 + i * 0.95) * 12;
      bx = 1 + 0.018 * Math.sin(loopPhase * 2 + i * 0.8);
      by = 1 + 0.022 * Math.cos(loopPhase * 2 + i * 1.1);
    } else if (mode === 'CRT' || mode === 'STEPPRINT') {
      const stepPhase = Math.floor(timeSeconds * 12) / 12;
      const stepAngle = (stepPhase / LOOP_SECONDS) * TAU;
      dx = Math.sin(stepAngle * 4 + i * 1.7) * 10;
      dy = Math.cos(stepAngle * 2 + i * 1.2) * 5;
      by = 1 + 0.012 * Math.sin(loopPhase * 4 + i);
    } else {
      dx = Math.sin(loopPhase * 2 + i * 1.05) * 12;
      dy = Math.sin(loopPhase + i * 0.85) * 9;
      bx = 1 + 0.014 * Math.sin(loopPhase * 2 + i * 0.6);
      by = 1 + 0.018 * Math.cos(loopPhase * 2 + i * 0.7);
    }

    ctx.save();
    ctx.translate(W * 0.5 + dx, centerY + dy);
    ctx.scale(item.scaleX * bx, item.scaleY * by);
    ctx.font = `900 ${item.fontSize}px ${DISPLAY_FONT}`;
    const baselineY = (item.ascent - item.descent) * 0.5;
    drawTrackedText(ctx, item.text, 0, baselineY, item.tracking, 'center');
    ctx.restore();

    cursorY += lineHeight + gap;
  }
  ctx.restore();

  // GREEN channel: Swiss architectural rules, kinetic accent bar, registration marks
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#00FF00';
  drawRegistrationMarks(ctx, 32);

  ctx.fillRect(48, 84, W - 96, 3);
  ctx.fillRect(48, 1068, W - 96, 3);
  ctx.fillRect(48, 1264, W - 96, 3);

  const barSlide = Math.sin(loopPhase) * 26;
  ctx.fillRect(48, 136 + barSlide, 14, 380);
  ctx.fillRect(W - 210, 94, 162, 10);

  const clamped = Math.max(0, Math.min(1, beatProgress));
  const totalMarkers = 8;
  const filledMarkers = Math.max(1, Math.round(clamped * totalMarkers));
  for (let i = 0; i < totalMarkers; i += 1) {
    const mx = W - 48 - (totalMarkers - i) * 22 + 10;
    const my = 1094;
    if (i < filledMarkers) {
      ctx.fillRect(mx, my, 12, 12);
    } else {
      ctx.strokeStyle = '#00FF00';
      ctx.lineWidth = 2;
      ctx.strokeRect(mx + 1, my + 1, 10, 10);
    }
  }

  if (subtextMode === 'OFF') {
    drawBarcode(ctx, 64, 1114, 340, 88, seed + 17, false);
    drawMinimalRulerStrip(ctx, 434, 1152, 340, 26, 12);
  }
  ctx.restore();

  // Subtext band (STAMP or PUNCHLINE only)
  if (subtextMode === 'STAMP') {
    drawSubtextStampBadge(ctx, copy.manifesto, 64, 1136, W - 340, 52, {
      align: 'left',
      fontSize: 19,
      tracking: 1.0,
      pill: true,
    });
  } else if (subtextMode === 'PUNCHLINE') {
    drawSubtextPunchline(ctx, copy.manifesto, 64, 1122, W - 340, 40, {
      align: 'left',
      fontSize: 24,
      tracking: 0.35,
      accentBar: true,
    });
  }

  // BLUE channel: metadata header & timecode
  const { tc, frameStr } = formatTimecode(timeSeconds);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#0000FF';
  ctx.textBaseline = 'middle';

  ctx.font = `600 21px ${MONO_FONT}`;
  const monolithTag = `[${mode} · MONOLITH]`;
  const monolithMetaMaxW = W - 128 - measureTrackedWidth(ctx, monolithTag, 0.8) - 24;
  drawTrackedText(ctx, truncateToWidth(ctx, copy.meta, monolithMetaMaxW, 0.8), 64, 48, 0.8, 'left');
  drawTrackedText(ctx, monolithTag, W - 64, 48, 0.8, 'right');

  ctx.font = `600 20px ${MONO_FONT}`;
  drawTrackedText(ctx, `FRM ${frameStr}/900`, 64, 1300, 0.8, 'left');
  drawTrackedText(ctx, tc, W - 64, 1300, 0.8, 'right');
  ctx.restore();
}

// 2. HIMAWARI: Japanese bootleg poster (top headline, framed emblem, bottom punchline, serial rail + subtext)
function drawHimawariLayout(ctx, copy, mode, emblem, subtextMode, timeSeconds, beatProgress, seed) {
  const loopPhase = (timeSeconds / LOOP_SECONDS) * TAU;
  const activeEmblem = emblem === 'NONE' ? 'NONE' : emblem;

  // RED channel: giant bold top headline (line1 + line2) & bottom punchline (line3)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#FF0000';

  drawFittedSingleLine(ctx, copy.line1, W * 0.5, 148, W - 112, 118, {
    weight: 900,
    trackingRatio: -0.045,
    maxSize: 168,
    maxScaleY: 1.25,
  });
  drawFittedSingleLine(ctx, copy.line2, W * 0.5, 276, W - 112, 118, {
    weight: 900,
    trackingRatio: -0.045,
    maxSize: 168,
    maxScaleY: 1.25,
  });
  drawFittedSingleLine(ctx, copy.line3, W * 0.5, 982, W - 112, 136, {
    weight: 900,
    trackingRatio: -0.045,
    maxSize: 184,
    maxScaleY: 1.28,
  });
  ctx.restore();

  const winX = 56;
  const winY = 366;
  const winW = 876;
  const winH = 516;
  drawEmblem(ctx, activeEmblem, winX + winW * 0.5, winY + winH * 0.5, 450, loopPhase);

  // GREEN channel: geometric window frame, vertical serial rail, barcode, lower panel
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#00FF00';
  ctx.strokeStyle = '#00FF00';

  drawRegistrationMarks(ctx, 28);
  ctx.fillRect(56, 68, W - 112, 4);
  ctx.fillRect(56, 1272, W - 112, 4);

  ctx.lineWidth = 4;
  ctx.strokeRect(winX, winY, winW, winH);
  ctx.lineWidth = 2;
  ctx.strokeRect(winX + 12, winY + 12, winW - 24, winH - 24);
  drawCornerBrackets(ctx, winX + 20, winY + 20, winW - 40, winH - 40, 26, 3);

  ctx.fillRect(winX + 14, winY + winH * 0.5 - 1, 24, 2);
  ctx.fillRect(winX + winW - 38, winY + winH * 0.5 - 1, 24, 2);

  const railX = 952;
  const railW = 72;
  ctx.lineWidth = 3;
  ctx.strokeRect(railX, winY, railW, winH);
  for (let i = 0; i < 6; i += 1) {
    const by = winY + 16 + i * 28;
    const bw = i % 2 === 0 ? railW - 24 : (railW - 24) * 0.6;
    ctx.fillRect(railX + 12, by, bw, 14);
  }
  drawBarcode(ctx, railX + 10, winY + 210, railW - 20, winH - 226, seed + 11, true);

  // Right-side serial barcode block (x: 800..1024, y: 1084..1246)
  ctx.lineWidth = 3;
  ctx.strokeRect(800, 1084, 224, 162);
  drawBarcode(ctx, 816, 1102, 192, 104, seed + 37, false);

  // Lower-left panel graphics based on subtextMode
  if (subtextMode === 'OFF') {
    drawMinimalRulerStrip(ctx, 56, 1112, 720, 32, 16);
    drawBarcode(ctx, 56, 1164, 420, 74, seed + 71, false);
    drawCrosshairMark(ctx, 738, 1200, 22, 3);
  } else if (subtextMode === 'PUNCHLINE') {
    ctx.lineWidth = 3;
    ctx.strokeRect(56, 1084, 720, 162);
    ctx.fillRect(56, 1084, 16, 162);
  } else {
    // STAMP: clean top/bottom hairline tracks framing the badge
    ctx.fillRect(56, 1094, 720, 2);
    ctx.fillRect(56, 1236, 720, 2);
  }
  ctx.restore();

  if (subtextMode === 'STAMP') {
    drawSubtextStampBadge(ctx, copy.manifesto, 56, 1138, 720, 56, {
      align: 'left',
      fontSize: 20,
      tracking: 1.0,
      notch: true,
    });
  } else if (subtextMode === 'PUNCHLINE') {
    drawSubtextPunchline(ctx, copy.manifesto, 92, 1122, 660, 42, {
      align: 'left',
      fontSize: 24,
      tracking: 0.3,
      accentBar: false,
    });
  }

  // BLUE channel: header metadata, serial label, footer timecode
  const { tc, frameStr } = formatTimecode(timeSeconds);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#0000FF';

  ctx.font = `600 20px ${MONO_FONT}`;
  ctx.textBaseline = 'middle';
  const himawariTag = `BOOTLEG // ${mode}`;
  const himawariMetaMaxW = W - 112 - measureTrackedWidth(ctx, himawariTag, 0.8) - 24;
  drawTrackedText(ctx, truncateToWidth(ctx, copy.meta, himawariMetaMaxW, 0.8), 56, 42, 0.8, 'left');
  drawTrackedText(ctx, himawariTag, W - 56, 42, 0.8, 'right');

  ctx.font = `600 18px ${MONO_FONT}`;
  drawTrackedText(ctx, `SN-${String(seed).padStart(2, '0')}94-SATZ`, 912, 1232, 1.0, 'center');

  ctx.font = `600 20px ${MONO_FONT}`;
  const phasePct = String(Math.round(Math.max(0, Math.min(1, beatProgress)) * 100)).padStart(3, '0');
  drawTrackedText(ctx, `FRM ${frameStr}/900 · PHASE ${phasePct}%`, 56, 1304, 0.8, 'left');
  drawTrackedText(ctx, tc, W - 56, 1304, 0.8, 'right');
  ctx.restore();
}

// 3. ANTI_DESIGN: David Carson / Ray Gun chaotic rotated editorial
function drawAntiDesignLayout(ctx, copy, mode, emblem, subtextMode, timeSeconds, beatProgress, seed) {
  const loopPhase = (timeSeconds / LOOP_SECONDS) * TAU;
  const angles = [-0.072, 0.055, -0.036];
  const centers = [
    { x: W * 0.44, y: 270 },
    { x: W * 0.56, y: 550 },
    { x: W * 0.46, y: 830 },
  ];
  const lines = [copy.line1, copy.line2, copy.line3];

  // GREEN channel: diagonal slash, overlapping crop bars, lower-right graphic/subtext frame
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#00FF00';
  ctx.strokeStyle = '#00FF00';

  drawRegistrationMarks(ctx, 26);

  ctx.beginPath();
  ctx.moveTo(W * 0.82, 48);
  ctx.lineTo(W * 0.90, 48);
  ctx.lineTo(W * 0.16, H - 56);
  ctx.lineTo(W * 0.08, H - 56);
  ctx.closePath();
  ctx.fill();

  ctx.fillRect(36, 146, 360, 12);
  ctx.fillRect(W - 440, 424, 404, 16);
  ctx.fillRect(48, 704, 280, 10);
  ctx.fillRect(W - 310, 948, 262, 14);

  const boxX = 410;
  const boxY = 1044;
  const boxW = 610;
  const boxH = 152;
  if (subtextMode === 'OFF') {
    drawHazardBar(ctx, boxX, 1084, boxW, 42, 18);
    drawMinimalRulerStrip(ctx, boxX, 1146, boxW, 24, 14);
  } else if (subtextMode === 'PUNCHLINE') {
    ctx.lineWidth = 4;
    ctx.strokeRect(boxX, boxY, boxW, boxH);
    ctx.fillRect(boxX - 10, boxY - 10, 24, 24);
    ctx.fillRect(boxX + boxW - 14, boxY + boxH - 14, 24, 24);
  }

  drawBarcode(ctx, 56, 1140, 290, 80, seed + 53, false);
  ctx.restore();

  drawEmblem(ctx, emblem, 210, 1015, 220, loopPhase);

  // RED channel: colliding slightly rotated giant display blocks
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#FF0000';
  for (let i = 0; i < 3; i += 1) {
    const jitterX = Math.sin(loopPhase * 2 + i * 2.1) * 14;
    const jitterY = Math.cos(loopPhase + i * 1.7) * 8;
    const rot = angles[i] + Math.sin(loopPhase + i) * 0.012;
    ctx.save();
    ctx.translate(centers[i].x + jitterX, centers[i].y + jitterY);
    ctx.rotate(rot);
    drawFittedSingleLine(ctx, lines[i], 0, 0, W * 0.84, 210, {
      weight: 900,
      trackingRatio: -0.055,
      maxSize: 235,
      maxScaleY: 1.35,
    });
    ctx.restore();
  }
  ctx.restore();

  if (subtextMode === 'STAMP') {
    drawSubtextStampBadge(ctx, copy.manifesto, boxX, 1094, boxW, 56, {
      align: 'left',
      fontSize: 20,
      tracking: 1.1,
      borderWidth: 3.5,
      notch: true,
    });
  } else if (subtextMode === 'PUNCHLINE') {
    drawSubtextPunchline(ctx, copy.manifesto, boxX + 26, boxY + 34, boxW - 52, 42, {
      align: 'left',
      fontSize: 24,
      tracking: 0.4,
      accentBar: false,
    });
  }

  // BLUE channel: fragmented metadata & timecode
  const { tc, frameStr } = formatTimecode(timeSeconds);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#0000FF';

  ctx.font = `600 20px ${MONO_FONT}`;
  ctx.textBaseline = 'middle';
  drawTrackedText(ctx, copy.meta, 56, 54, 1.0, 'left');
  drawTrackedText(ctx, `ERR//${mode}·ANTI`, W - 56, 94, 0.8, 'right');

  ctx.font = `600 19px ${MONO_FONT}`;
  drawTrackedText(ctx, `CUT ${frameStr}/900`, 56, 1296, 1.2, 'left');
  drawTrackedText(ctx, tc, W - 56, 1296, 0.8, 'right');
  ctx.restore();
}

// 4. A24_CINEMA: Ultra-minimalist melancholic film title card
function drawA24CinemaLayout(ctx, copy, mode, emblem, subtextMode, timeSeconds, beatProgress) {
  const loopPhase = (timeSeconds / LOOP_SECONDS) * TAU;
  const lines = [copy.line1, copy.line2, copy.line3];

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = '#00FF00';
  ctx.fillStyle = '#00FF00';
  ctx.lineWidth = 2;
  ctx.strokeRect(64, 64, W - 128, H - 128);

  ctx.fillRect(W * 0.5 - 74, 858, 148, 2);
  ctx.fillRect(W * 0.5 - 1, 64, 2, 16);
  ctx.fillRect(W * 0.5 - 1, H - 80, 2, 16);

  if (subtextMode === 'OFF') {
    // Minimalist centered diamond punctuation in breathing negative space
    ctx.beginPath();
    ctx.moveTo(W * 0.5, 926);
    ctx.lineTo(W * 0.5 + 8, 934);
    ctx.lineTo(W * 0.5, 942);
    ctx.lineTo(W * 0.5 - 8, 934);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  drawEmblem(ctx, emblem, W * 0.5, 316, 180, loopPhase);

  // RED channel: refined medium-weight wide-tracked centered title stack
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#FF0000';
  const baseY = 510;
  const rowStep = 104;
  for (let i = 0; i < 3; i += 1) {
    const floatY = Math.sin(loopPhase + i * 0.7) * 4;
    drawFittedSingleLine(ctx, lines[i], W * 0.5, baseY + i * rowStep + floatY, W - 240, 74, {
      weight: 500,
      trackingRatio: 0.16,
      minSize: 38,
      maxSize: 78,
      maxScaleY: 1.0,
    });
  }
  ctx.restore();

  if (subtextMode === 'STAMP') {
    drawSubtextStampBadge(ctx, copy.manifesto, W * 0.5, 916, 680, 46, {
      align: 'center',
      fontSize: 17,
      tracking: 1.6,
      borderWidth: 1.8,
      pill: true,
    });
  } else if (subtextMode === 'PUNCHLINE') {
    drawSubtextPunchline(ctx, copy.manifesto, W * 0.5, 912, 720, 42, {
      align: 'center',
      fontSize: 23,
      tracking: 0.6,
      accentBar: false,
    });
  }

  // BLUE channel: subtle top credit & reel timecode
  const { tc, frameStr } = formatTimecode(timeSeconds);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#0000FF';

  ctx.font = `500 18px ${MONO_FONT}`;
  ctx.textBaseline = 'middle';
  drawTrackedText(ctx, copy.meta, W * 0.5, 118, 2.4, 'center');

  const reelPct = String(Math.round(Math.max(0, Math.min(1, beatProgress)) * 100)).padStart(3, '0');
  drawTrackedText(ctx, `REEL 01 // ${mode} · ${frameStr} · ${reelPct}% · ${tc}`, W * 0.5, 1226, 1.4, 'center');
  ctx.restore();
}

// 5. ZINE_XEROX: Punk photocopy manifesto
function drawZineXeroxLayout(ctx, copy, mode, emblem, subtextMode, timeSeconds, beatProgress, seed) {
  const loopPhase = (timeSeconds / LOOP_SECONDS) * TAU;
  const lines = [copy.line1, copy.line2, copy.line3];

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#00FF00';
  ctx.strokeStyle = '#00FF00';

  ctx.beginPath();
  ctx.rect(48, 44, W - 96, 92);
  ctx.rect(60, 56, W - 120, 68);
  ctx.fill('evenodd');
  ctx.fillRect(48, 144, W - 96, 6);

  ctx.fillRect(48, 360, W - 96, 4);
  ctx.fillRect(48, 566, W - 96, 4);
  ctx.fillRect(48, 774, W - 96, 8);

  if (subtextMode === 'OFF') {
    drawHazardBar(ctx, 52, 852, 636, 56, 20);
    drawMinimalRulerStrip(ctx, 52, 938, 636, 36, 16);
    drawCrosshairMark(ctx, 112, 1044, 24, 3);
    drawCrosshairMark(ctx, 628, 1044, 24, 3);
    ctx.fillRect(160, 1042, 420, 4);
  } else if (subtextMode === 'PUNCHLINE') {
    ctx.lineWidth = 3;
    ctx.strokeRect(52, 868, 636, 174);
    ctx.fillRect(68, 954, 604, 2);
  } else {
    ctx.fillRect(52, 876, 636, 3);
    ctx.fillRect(52, 1036, 636, 3);
  }

  ctx.fillRect(48, 1134, W - 96, 4);
  drawBarcode(ctx, 52, 1158, 320, 108, seed + 89, false);
  ctx.restore();

  // RED channel: giant compressed headline lines (periodic 8fps step jitter)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#FF0000';
  const stepAngle = (Math.floor((timeSeconds / LOOP_SECONDS) * 120) / 120) * TAU;
  const rowYs = [258, 464, 670];
  for (let i = 0; i < 3; i += 1) {
    const stepShift = Math.sin(stepAngle * 6 + i * 2) * 5;
    drawFittedSingleLine(ctx, lines[i], 56 + stepShift, rowYs[i], W - 112, 168, {
      weight: 900,
      trackingRatio: -0.055,
      align: 'left',
      maxSize: 215,
      maxScaleY: 1.48,
    });
  }
  ctx.restore();

  ctx.save();
  ctx.translate(868, 958);
  ctx.rotate(-0.19);
  drawEmblem(ctx, emblem === 'NONE' ? 'NONE' : emblem, 0, 0, 260, loopPhase);
  ctx.restore();

  if (subtextMode === 'STAMP') {
    drawSubtextStampBadge(ctx, copy.manifesto, 52, 924, 636, 64, {
      align: 'left',
      fontSize: 21,
      tracking: 1.0,
      borderWidth: 3.5,
    });
  } else if (subtextMode === 'PUNCHLINE') {
    drawSubtextPunchline(ctx, copy.manifesto, 74, 898, 592, 56, {
      align: 'left',
      fontSize: 24,
      tracking: 0.3,
      accentBar: false,
    });
  }

  // BLUE channel: top banner copy, issue metadata & timecode
  const { tc, frameStr } = formatTimecode(timeSeconds);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#0000FF';

  ctx.font = `700 24px ${MONO_FONT}`;
  ctx.textBaseline = 'middle';
  const zineTag = `[${mode}]`;
  const zineLeftText = `ZINE #${String(seed).padStart(2, '0')} // ${copy.meta}`;
  const zineMaxW = W - 160 - measureTrackedWidth(ctx, zineTag, 0.8) - 24;
  drawTrackedText(ctx, truncateToWidth(ctx, zineLeftText, zineMaxW, 0.8), 80, 90, 0.8, 'left');
  drawTrackedText(ctx, zineTag, W - 80, 90, 0.8, 'right');

  ctx.font = `600 21px ${MONO_FONT}`;
  drawTrackedText(ctx, `COPY ${frameStr}/900 · XEROX EDITION`, W - 56, 1188, 0.8, 'right');
  drawTrackedText(ctx, `${tc} · DO NOT DISTRIBUTE`, W - 56, 1236, 0.8, 'right');
  ctx.restore();
}

// 6. FORENSIC: Post-internet surveillance/dossier
function drawForensicLayout(ctx, copy, mode, emblem, subtextMode, timeSeconds, beatProgress, seed) {
  const loopPhase = (timeSeconds / LOOP_SECONDS) * TAU;
  const lines = [copy.line1, copy.line2, copy.line3];

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#00FF00';
  ctx.strokeStyle = '#00FF00';

  drawCornerBrackets(ctx, 36, 36, W - 72, H - 72, 46, 5);
  drawHazardBar(ctx, 56, 56, W - 112, 38, 18);

  const boxX = 56;
  const boxY = 520;
  const boxW = W - 112;
  const boxH = 460;
  ctx.lineWidth = 3;
  ctx.strokeRect(boxX, boxY, boxW, boxH);

  const cx = boxX + boxW * 0.5;
  const cy = boxY + boxH * 0.5;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(boxX + 16, cy);
  ctx.lineTo(boxX + boxW - 16, cy);
  ctx.moveTo(cx, boxY + 16);
  ctx.lineTo(cx, boxY + boxH - 16);
  ctx.stroke();

  for (let i = 1; i < 10; i += 1) {
    const ty = boxY + (boxH * i) / 10;
    ctx.fillRect(boxX, ty - 1, 14, 2);
    ctx.fillRect(boxX + boxW - 14, ty - 1, 14, 2);
  }

  ctx.lineWidth = 3;
  ctx.strokeRect(56, 1006, W - 112, 260);
  ctx.fillRect(688, 1006, 3, 260);
  drawBarcode(ctx, 712, 1172, 288, 72, seed + 131, false);

  if (subtextMode === 'OFF') {
    // Signal spectrum bars & ruler in left telemetry box
    drawMinimalRulerStrip(ctx, 78, 1084, 584, 34, 18);
    for (let b = 0; b < 24; b += 1) {
      const bh = 16 + Math.round(52 * (0.5 + 0.5 * Math.sin(loopPhase * 2 + b * 0.55 + seed)));
      ctx.fillRect(78 + b * 24, 1228 - bh, 14, bh);
    }
  }
  ctx.restore();

  drawEmblem(ctx, emblem, W * 0.5, 750, 365, loopPhase);

  // RED channel: bold left-aligned dossier title stack
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#FF0000';
  const rowYs = [226, 336, 446];
  for (let i = 0; i < 3; i += 1) {
    drawFittedSingleLine(ctx, lines[i], 60, rowYs[i], W - 120, 96, {
      weight: 900,
      trackingRatio: -0.04,
      align: 'left',
      maxSize: 130,
      maxScaleY: 1.18,
    });
  }
  ctx.restore();

  if (subtextMode === 'STAMP') {
    drawSubtextStampBadge(ctx, copy.manifesto, 78, 1104, 586, 54, {
      align: 'left',
      fontSize: 19,
      tracking: 1.0,
      notch: true,
    });
  } else if (subtextMode === 'PUNCHLINE') {
    drawSubtextPunchline(ctx, copy.manifesto, 78, 1094, 586, 42, {
      align: 'left',
      fontSize: 23,
      tracking: 0.3,
      accentBar: true,
    });
  }

  // BLUE channel: classification strip & live telemetry log
  const { tc, frameStr } = formatTimecode(timeSeconds);
  const phasePct = String(Math.round(Math.max(0, Math.min(1, beatProgress)) * 100)).padStart(3, '0');
  const rng = makeRng(seed * 17 + 3);
  const lat = (35.6 + rng() * 0.25).toFixed(4);
  const lon = (139.6 + rng() * 0.25).toFixed(4);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#0000FF';

  ctx.font = `600 20px ${MONO_FONT}`;
  ctx.textBaseline = 'middle';
  const forensicTag = `REC ● ${tc}`;
  const forensicMaxW = W - 120 - measureTrackedWidth(ctx, forensicTag, 0.8) - 24;
  drawTrackedText(
    ctx,
    truncateToWidth(ctx, `DOSSIER // ${copy.meta}`, forensicMaxW, 0.8),
    60,
    128,
    0.8,
    'left',
  );
  drawTrackedText(ctx, forensicTag, W - 60, 128, 0.8, 'right');

  ctx.font = `600 18px ${MONO_FONT}`;
  ctx.textBaseline = 'top';
  const leftLabel =
    subtextMode === 'OFF'
      ? 'SIGNAL LOCK // NOMINAL'
      : subtextMode === 'STAMP'
        ? 'SUBJECT TAG //'
        : 'SUBJECT KICKER //';
  drawTrackedText(ctx, leftLabel, 78, 1028, 1.0, 'left');

  ctx.font = `600 19px ${MONO_FONT}`;
  drawTrackedText(ctx, `MODE   : ${mode}`, 712, 1028, 0.6, 'left');
  drawTrackedText(ctx, `FRAME  : ${frameStr} / 900`, 712, 1060, 0.6, 'left');
  drawTrackedText(ctx, `PHASE  : ${phasePct}%`, 712, 1092, 0.6, 'left');
  drawTrackedText(ctx, `COORD  : ${lat}N ${lon}E`, 712, 1124, 0.6, 'left');
  ctx.restore();
}

// 7. ACID_RING: Tadanori Yokoo / Y2K Metalheart
function drawAcidRingLayout(ctx, copy, mode, emblem, subtextMode, timeSeconds, beatProgress, seed) {
  const loopPhase = (timeSeconds / LOOP_SECONDS) * TAU;
  const lines = [copy.line1, copy.line2, copy.line3];
  const sunCx = W * 0.5;
  const sunCy = 570;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#00FF00';
  ctx.strokeStyle = '#00FF00';

  ctx.save();
  ctx.beginPath();
  ctx.rect(44, 86, W - 88, 868);
  ctx.clip();

  const rays = 24;
  const rayRadius = 760;
  // 24-fold symmetry: rotating by loopPhase / 4 is 6/24 of a turn (exact seamless closure)
  const rayRot = loopPhase * 0.25;
  for (let i = 0; i < rays; i += 1) {
    const a0 = (i / rays) * TAU + rayRot;
    const a1 = ((i + 0.38) / rays) * TAU + rayRot;
    ctx.beginPath();
    ctx.moveTo(sunCx, sunCy);
    ctx.lineTo(sunCx + Math.cos(a0) * rayRadius, sunCy + Math.sin(a0) * rayRadius);
    ctx.lineTo(sunCx + Math.cos(a1) * rayRadius, sunCy + Math.sin(a1) * rayRadius);
    ctx.closePath();
    ctx.fill();
  }

  ctx.lineWidth = 4;
  for (let r = 1; r <= 4; r += 1) {
    ctx.beginPath();
    ctx.arc(sunCx, sunCy, 120 * r, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();

  ctx.lineWidth = 3;
  ctx.strokeRect(44, 86, W - 88, 868);
  ctx.fillRect(44, 1054, 340, 4);
  ctx.fillRect(W - 384, 1054, 340, 4);
  ctx.fillRect(44, 1270, W - 88, 3);

  const starCorners = [
    [92, 134],
    [W - 92, 134],
    [92, 906],
    [W - 92, 906],
  ];
  for (let c = 0; c < starCorners.length; c += 1) {
    const [sx, sy] = starCorners[c];
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(loopPhase * (c % 2 === 0 ? 1 : -1));
    ctx.beginPath();
    for (let p = 0; p < 8; p += 1) {
      const a = (p * Math.PI) / 4;
      const rad = p % 2 === 0 ? 28 : 8;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (p === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  if (subtextMode === 'OFF') {
    drawBarcode(ctx, W * 0.5 - 210, 1172, 420, 64, seed + 101, false);
    drawCrosshairMark(ctx, 118, 1204, 18, 2.5);
    drawCrosshairMark(ctx, W - 118, 1204, 18, 2.5);
  }
  ctx.restore();

  // RED channel: massive stacked display typography centered over sunburst
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#FF0000';
  const { fitted, gap, totalHeight } = fitHeroLines(ctx, lines, W * 0.88, 720, 125, 300, {
    gap: 24,
    maxScaleY: 1.45,
  });
  let cursorY = sunCy - totalHeight * 0.5;
  for (let i = 0; i < fitted.length; i += 1) {
    const item = fitted[i];
    const lineH = item.height * item.scaleY;
    const cy = cursorY + lineH * 0.5;
    const waveX = Math.sin(loopPhase * 2 + i * 1.4) * 16;
    ctx.save();
    ctx.translate(W * 0.5 + waveX, cy);
    ctx.scale(item.scaleX, item.scaleY);
    ctx.font = `900 ${item.fontSize}px ${DISPLAY_FONT}`;
    const baselineY = (item.ascent - item.descent) * 0.5;
    drawTrackedText(ctx, item.text, 0, baselineY, item.tracking, 'center');
    ctx.restore();
    cursorY += lineH + gap;
  }
  ctx.restore();

  drawEmblem(ctx, emblem, W * 0.5, 1054, 164, loopPhase);

  if (subtextMode === 'STAMP') {
    drawSubtextStampBadge(ctx, copy.manifesto, W * 0.5, 1182, 820, 50, {
      align: 'center',
      fontSize: 19,
      tracking: 1.1,
      pill: true,
    });
  } else if (subtextMode === 'PUNCHLINE') {
    drawSubtextPunchline(ctx, copy.manifesto, W * 0.5, 1168, 860, 38, {
      align: 'center',
      fontSize: 23,
      tracking: 0.4,
      accentBar: false,
    });
  }

  // BLUE channel: header metadata & footer timecode
  const { tc, frameStr } = formatTimecode(timeSeconds);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#0000FF';

  ctx.font = `600 20px ${MONO_FONT}`;
  ctx.textBaseline = 'middle';
  const acidTag = `[ACID_RING // ${mode}]`;
  const acidMaxW = W - 96 - measureTrackedWidth(ctx, acidTag, 0.8) - 24;
  drawTrackedText(ctx, truncateToWidth(ctx, copy.meta, acidMaxW, 0.8), 48, 48, 0.8, 'left');
  drawTrackedText(ctx, acidTag, W - 48, 48, 0.8, 'right');

  ctx.font = `600 19px ${MONO_FONT}`;
  const phasePct = String(Math.round(Math.max(0, Math.min(1, beatProgress)) * 100)).padStart(3, '0');
  drawTrackedText(ctx, `FRM ${frameStr}/900 · ${phasePct}%`, 48, 1304, 0.8, 'left');
  drawTrackedText(ctx, tc, W - 48, 1304, 0.8, 'right');
  ctx.restore();
}

// 8. MARQUEE: Seamless integer-tiled counter-scrolling bands
function fitTorusBandUnit(ctx, unit) {
  const refSize = 160;
  const minFontSize = 108;
  const maxFontSize = 176;
  const trackingRatio = -0.04;

  ctx.font = `900 ${refSize}px ${DISPLAY_FONT}`;
  const refTracking = refSize * trackingRatio;
  const refAdvance = Math.max(1, measureTrackedWidth(ctx, unit, refTracking) + refTracking);

  const approxRepeats = W / refAdvance;
  const candidates = new Set([
    1,
    Math.max(1, Math.floor(approxRepeats)),
    Math.max(1, Math.ceil(approxRepeats)),
  ]);

  let best = null;
  for (const repeats of candidates) {
    const tileWidth = W / repeats;
    const idealSize = refSize * (tileWidth / refAdvance);
    const fontSize = Math.max(minFontSize, Math.min(maxFontSize, idealSize));
    const approxScaleX = idealSize / fontSize;
    const score = Math.abs(Math.log(approxScaleX)) - (fontSize / maxFontSize) * 0.02;
    if (!best || score < best.score) {
      best = { repeats, tileWidth, fontSize, score };
    }
  }

  const { repeats, tileWidth, fontSize } = best;
  const tracking = fontSize * trackingRatio;
  ctx.font = `900 ${fontSize}px ${DISPLAY_FONT}`;
  const unitAdvance = Math.max(1, measureTrackedWidth(ctx, unit, tracking) + tracking);
  const scaleX = tileWidth / unitAdvance;
  const scaleY = Math.max(1, Math.min(1.15, 148 / fontSize));
  const box = measureGlyphBox(ctx, 'HAMBURGEVONS', fontSize);
  const baselineOffset = (box.ascent - box.descent) * 0.5;

  return {
    repeats,
    tileWidth,
    fontSize,
    tracking,
    scaleX,
    scaleY,
    baselineOffset,
  };
}

function drawMarqueeLayout(ctx, copy, mode, emblem, subtextMode, timeSeconds, beatProgress, seed) {
  const bands = 6;
  const topRuleY = 84;
  const bottomRuleY = H - 144;
  const topY = topRuleY + 14;
  const bottomY = bottomRuleY - 14;
  const bandHeight = (bottomY - topY) / bands;
  const loopPhase = (timeSeconds / LOOP_SECONDS) * TAU;
  const lines = [copy.line1, copy.line2, copy.line3];

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#FF0000';
  ctx.textBaseline = 'alphabetic';

  const rowLayouts = lines.map((line) => {
    const unit = `${line} · `;
    return { unit, ...fitTorusBandUnit(ctx, unit) };
  });

  for (let i = 0; i < bands; i += 1) {
    const layout = rowLayouts[i % rowLayouts.length];
    const { unit, repeats, tileWidth, fontSize, tracking, scaleX, scaleY, baselineOffset } = layout;
    const bandTop = topY + i * bandHeight;
    const bandCenterY = bandTop + bandHeight * 0.5;
    const dir = i % 2 === 0 ? 1 : -1;
    const targetSpeed = 220 + (i % 3) * 48;
    const cyclesPerLoop = Math.max(1, Math.round((targetSpeed * LOOP_SECONDS) / tileWidth));
    const rawPhase = (timeSeconds / LOOP_SECONDS) * cyclesPerLoop * dir + i * 0.27;
    const scroll = (((rawPhase % 1) + 1) % 1) * tileWidth;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, bandTop, W, bandHeight);
    ctx.clip();
    ctx.font = `900 ${fontSize}px ${DISPLAY_FONT}`;

    for (let k = -1; k <= repeats; k += 1) {
      const tileX = scroll + k * tileWidth;
      ctx.save();
      ctx.translate(tileX, bandCenterY);
      ctx.scale(scaleX, scaleY);
      drawTrackedText(ctx, unit, 0, baselineOffset, tracking, 'left');
      ctx.restore();
    }
    ctx.restore();
  }
  ctx.restore();

  if (emblem !== 'NONE') {
    drawEmblem(ctx, emblem, W * 0.5, (topY + bottomY) * 0.5, 320, loopPhase, { primaryOnlyG: true });
  }

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#00FF00';

  drawRegistrationMarks(ctx, 30);
  ctx.fillRect(0, topRuleY, W, 3);
  ctx.fillRect(0, bottomRuleY, W, 3);

  for (let i = 0; i <= bands; i += 1) {
    const y = Math.round(topY + i * bandHeight);
    const h = i === 0 || i === bands ? 4 : 3;
    ctx.fillRect(0, y - Math.floor(h * 0.5), W, h);
  }

  const activeBand = Math.floor((((beatProgress % 1) + 1) % 1) * bands) % bands;
  for (let i = 0; i < bands; i += 1) {
    const by = topY + i * bandHeight + 16;
    const bh = bandHeight - 32;
    const barW = i === activeBand ? 14 : 6;
    ctx.fillRect(24, by, barW, bh);
    ctx.fillRect(W - 24 - barW, by, barW, bh);
  }

  if (subtextMode === 'OFF') {
    drawBarcode(ctx, 64, bottomRuleY + 24, 380, 56, seed + 149, false);
  }
  ctx.restore();

  if (subtextMode === 'STAMP') {
    drawSubtextStampBadge(ctx, copy.manifesto, 64, bottomRuleY + 28, W - 380, 46, {
      align: 'left',
      fontSize: 18,
      tracking: 0.9,
      pill: true,
    });
  } else if (subtextMode === 'PUNCHLINE') {
    drawSubtextPunchline(ctx, copy.manifesto, 64, bottomRuleY + 20, W - 360, 32, {
      align: 'left',
      fontSize: 21,
      tracking: 0.3,
      accentBar: true,
    });
  }

  // BLUE channel: header metadata & timecode
  const { tc, frameStr } = formatTimecode(timeSeconds);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#0000FF';

  ctx.font = `600 20px ${MONO_FONT}`;
  ctx.textBaseline = 'middle';
  const marqueeTag = `[${mode} · MARQUEE]`;
  const marqueeMaxW = W - 128 - measureTrackedWidth(ctx, marqueeTag, 0.8) - 24;
  drawTrackedText(ctx, truncateToWidth(ctx, copy.meta, marqueeMaxW, 0.8), 64, 44, 0.8, 'left');
  drawTrackedText(ctx, marqueeTag, W - 64, 44, 0.8, 'right');

  ctx.font = `600 19px ${MONO_FONT}`;
  drawTrackedText(ctx, `FRM ${frameStr}/900`, W - 64, bottomRuleY + 34, 0.8, 'right');
  drawTrackedText(ctx, tc, W - 64, bottomRuleY + 66, 0.8, 'right');
  ctx.restore();
}

// 9. SWISS_GRID: Josef Müller-Brockmann International Typographic Style
function drawSwissGridLayout(ctx, copy, mode, emblem, subtextMode, timeSeconds, beatProgress, seed) {
  const loopPhase = (timeSeconds / LOOP_SECONDS) * TAU;
  const lines = [copy.line1, copy.line2, copy.line3];
  const margin = 56;
  const gutter = 16;
  const cols = 6;
  const innerW = W - margin * 2;
  const colW = (innerW - gutter * (cols - 1)) / cols;
  const colX = (c) => margin + c * (colW + gutter);

  const indexNum = String(((Math.abs(Math.floor(seed)) * 17 + 7) % 99) + 1).padStart(2, '0');

  // BLUE channel: crisp 6-column modular grid hairlines + horizontal row tracks
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = '#0000FF';
  ctx.lineWidth = 1.5;

  const gridTop = 88;
  const gridBottom = 1256;
  for (let c = 0; c < cols; c += 1) {
    const xL = colX(c);
    const xR = xL + colW;
    ctx.beginPath();
    ctx.moveTo(xL, gridTop);
    ctx.lineTo(xL, gridBottom);
    ctx.moveTo(xR, gridTop);
    ctx.lineTo(xR, gridBottom);
    ctx.stroke();
  }

  const rowTracks = [88, 326, 514, 702, 890, 1256];
  for (let r = 0; r < rowTracks.length; r += 1) {
    ctx.beginPath();
    ctx.moveTo(margin, rowTracks[r]);
    ctx.lineTo(W - margin, rowTracks[r]);
    ctx.stroke();
  }
  ctx.restore();

  // GREEN channel: giant diagonal Constructivist accent block, oversized index numeral, emblem cell frame
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#00FF00';
  ctx.strokeStyle = '#00FF00';

  drawRegistrationMarks(ctx, 28);

  // Clipped diagonal Swiss geometric accent block in upper-right (cols 3..6)
  ctx.save();
  ctx.beginPath();
  ctx.rect(colX(2), gridTop, W - margin - colX(2), 238);
  ctx.clip();
  const diagShift = Math.sin(loopPhase) * 18;
  ctx.beginPath();
  ctx.moveTo(colX(3) - 24 + diagShift, gridTop);
  ctx.lineTo(W - margin + 20, gridTop);
  ctx.lineTo(W - margin - 80 + diagShift, 326);
  ctx.lineTo(colX(2) + 40 + diagShift, 326);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Massive oversized Swiss index numeral in top-left (cols 1..2)
  ctx.font = `900 228px ${DISPLAY_FONT}`;
  ctx.textBaseline = 'alphabetic';
  drawTrackedText(ctx, indexNum, colX(0) - 8, 296, -12, 'left');

  // Thick structural Swiss bars
  ctx.fillRect(margin, 324, innerW, 5);
  ctx.fillRect(margin, 888, innerW, 5);
  ctx.fillRect(margin, 1254, innerW, 4);

  // Dedicated clean emblem cell frame in lower-right (cols 5..6)
  const cellX = colX(4);
  const cellY = 916;
  const cellW = colW * 2 + gutter;
  const cellH = 312;
  ctx.lineWidth = 3;
  ctx.strokeRect(cellX, cellY, cellW, cellH);
  drawCornerBrackets(ctx, cellX + 10, cellY + 10, cellW - 20, cellH - 20, 20, 2.5);

  if (subtextMode === 'OFF') {
    const leftSpanW = colW * 4 + gutter * 3;
    drawMinimalRulerStrip(ctx, colX(0), 948, leftSpanW, 34, 16);
    drawBarcode(ctx, colX(0), 1020, colW * 2 + gutter, 108, seed + 211, false);
    drawCrosshairMark(ctx, colX(3) + colW * 0.5, 1074, 26, 3);
  }
  ctx.restore();

  // Emblem framed cleanly inside the 2-column grid cell
  drawEmblem(ctx, emblem, colX(4) + (colW * 2 + gutter) * 0.5, 916 + 156, 236, loopPhase);

  // RED channel: razor left-aligned stacked Swiss grotesque hero lines
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#FF0000';
  const heroYs = [422, 610, 798];
  for (let i = 0; i < 3; i += 1) {
    const breathX = Math.sin(loopPhase + i * 1.1) * 6;
    drawFittedSingleLine(ctx, lines[i], colX(0) + breathX, heroYs[i], innerW, 152, {
      weight: 900,
      trackingRatio: -0.048,
      align: 'left',
      minSize: 72,
      maxSize: 196,
      maxScaleY: 1.32,
    });
  }
  ctx.restore();

  // Subtext in lower-left grid cells (cols 1..4)
  const subSpanW = colW * 4 + gutter * 3;
  if (subtextMode === 'STAMP') {
    drawSubtextStampBadge(ctx, copy.manifesto, colX(0), 988, subSpanW, 56, {
      align: 'left',
      fontSize: 20,
      tracking: 1.0,
      borderWidth: 3,
    });
  } else if (subtextMode === 'PUNCHLINE') {
    drawSubtextPunchline(ctx, copy.manifesto, colX(0), 968, subSpanW, 44, {
      align: 'left',
      fontSize: 25,
      tracking: 0.35,
      accentBar: true,
    });
  }

  // BLUE channel: Swiss header & colophon metadata
  const { tc, frameStr } = formatTimecode(timeSeconds);
  const phasePct = String(Math.round(Math.max(0, Math.min(1, beatProgress)) * 100)).padStart(3, '0');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#0000FF';

  ctx.font = `600 20px ${MONO_FONT}`;
  ctx.textBaseline = 'middle';
  const swissTag = `[SWISS_GRID // ${mode}]`;
  const swissMaxW = innerW - measureTrackedWidth(ctx, swissTag, 0.8) - 24;
  drawTrackedText(ctx, truncateToWidth(ctx, copy.meta, swissMaxW, 0.8), margin, 48, 0.8, 'left');
  drawTrackedText(ctx, swissTag, W - margin, 48, 0.8, 'right');

  ctx.font = `600 18px ${MONO_FONT}`;
  drawTrackedText(ctx, `NO.${indexNum} · 6×8 MODULAR · ${phasePct}%`, margin, 1188, 0.9, 'left');

  ctx.font = `600 20px ${MONO_FONT}`;
  drawTrackedText(ctx, `FRM ${frameStr}/900`, margin, 1296, 0.8, 'left');
  drawTrackedText(ctx, tc, W - margin, 1296, 0.8, 'right');
  ctx.restore();
}

// 10. RAGE_COLLAGE: Punk/zine ransom-cut & brutalist collage
function drawRageCollageLayout(ctx, copy, mode, emblem, subtextMode, timeSeconds, beatProgress, seed) {
  const loopPhase = (timeSeconds / LOOP_SECONDS) * TAU;
  const lines = [copy.line1, copy.line2, copy.line3];
  const rotations = [-0.061, 0.056, -0.048]; // ~ -3.5deg, +3.2deg, -2.75deg
  const rowYs = [278, 542, 804];
  const rowXs = [W * 0.48, W * 0.53, W * 0.47];

  // RED channel FIRST (so source-over #000000 knockouts create true inverted ransom-cut strips!)
  for (let i = 0; i < 3; i += 1) {
    const isInverted = i !== 1;
    const rot = rotations[i] + Math.sin(loopPhase * 2 + i * 2) * 0.008;
    const shiftX = Math.sin(loopPhase + i * 1.9) * 10;

    ctx.save();
    ctx.translate(rowXs[i] + shiftX, rowYs[i]);
    ctx.rotate(rot);

    if (isInverted) {
      // Solid R-channel tape strip with torn/notched ends
      const stripW = W * 0.86;
      const stripH = 192;
      const hw = stripW * 0.5;
      const hh = stripH * 0.5;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#FF0000';
      ctx.beginPath();
      ctx.moveTo(-hw + 14, -hh);
      ctx.lineTo(hw, -hh);
      ctx.lineTo(hw - 10, -hh * 0.35);
      ctx.lineTo(hw + 4, 0);
      ctx.lineTo(hw - 12, hh * 0.45);
      ctx.lineTo(hw - 4, hh);
      ctx.lineTo(-hw, hh);
      ctx.lineTo(-hw + 10, hh * 0.32);
      ctx.lineTo(-hw - 4, -hh * 0.2);
      ctx.closePath();
      ctx.fill();

      // Knock out giant hero text to pure #000000 inside the R strip
      ctx.fillStyle = '#000000';
      drawFittedSingleLine(ctx, lines[i], 0, 0, stripW - 64, stripH - 40, {
        weight: 900,
        trackingRatio: -0.05,
        align: 'center',
        minSize: 64,
        maxSize: 192,
        maxScaleY: 1.28,
      });
    } else {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = '#FF0000';
      drawFittedSingleLine(ctx, lines[i], 0, 0, W * 0.86, 186, {
        weight: 900,
        trackingRatio: -0.05,
        align: 'center',
        minSize: 68,
        maxSize: 215,
        maxScaleY: 1.35,
      });
    }
    ctx.restore();
  }

  // GREEN channel: heavy cross-slash bar, notched sticker badges, off-axis emblem double-border
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#00FF00';
  ctx.strokeStyle = '#00FF00';

  drawRegistrationMarks(ctx, 28);

  // Heavy cross-slash bar
  ctx.beginPath();
  ctx.moveTo(48, 128);
  ctx.lineTo(106, 128);
  ctx.lineTo(W - 48, 956);
  ctx.lineTo(W - 106, 956);
  ctx.closePath();
  ctx.fill();

  // Accent tape underline beneath middle hero line
  ctx.save();
  ctx.translate(rowXs[1], rowYs[1] + 92);
  ctx.rotate(rotations[1]);
  ctx.fillRect(-W * 0.40, 0, W * 0.80, 14);
  ctx.restore();

  // Top-right notched punk sticker badge
  ctx.save();
  ctx.translate(W - 156, 122);
  ctx.rotate(0.08);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-98, -28);
  ctx.lineTo(108, -28);
  ctx.lineTo(108, 16);
  ctx.lineTo(94, 30);
  ctx.lineTo(-108, 30);
  ctx.lineTo(-108, -16);
  ctx.closePath();
  ctx.stroke();
  ctx.fillRect(-94, -14, 14, 28);
  ctx.restore();

  // Off-axis double-bordered emblem frame in lower-right
  ctx.save();
  ctx.translate(842, 1084);
  ctx.rotate(0.14);
  ctx.lineWidth = 5;
  ctx.strokeRect(-144, -144, 288, 288);
  ctx.lineWidth = 2.5;
  ctx.strokeRect(-130, -130, 260, 260);
  // Corner tape strips holding the stamp
  ctx.fillRect(-158, -152, 48, 14);
  ctx.fillRect(110, 138, 48, 14);
  ctx.restore();

  // Bottom divider rule
  ctx.fillRect(48, 1268, W - 96, 4);

  if (subtextMode === 'OFF') {
    drawHazardBar(ctx, 56, 1024, 570, 44, 18);
    drawBarcode(ctx, 56, 1094, 360, 114, seed + 241, false);
    // Bold graphic X marks
    ctx.lineWidth = 5;
    for (let k = 0; k < 3; k += 1) {
      const kx = 468 + k * 54;
      const ky = 1152;
      ctx.beginPath();
      ctx.moveTo(kx - 14, ky - 14);
      ctx.lineTo(kx + 14, ky + 14);
      ctx.moveTo(kx + 14, ky - 14);
      ctx.lineTo(kx - 14, ky + 14);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Off-axis emblem stamped inside double border
  ctx.save();
  ctx.translate(842, 1084);
  ctx.rotate(0.14);
  drawEmblem(ctx, emblem, 0, 0, 220, loopPhase);
  ctx.restore();

  // Subtext in lower-left collage zone
  if (subtextMode === 'STAMP') {
    ctx.save();
    ctx.translate(56, 1106);
    ctx.rotate(-0.025);
    drawSubtextStampBadge(ctx, copy.manifesto, 0, 0, 580, 62, {
      align: 'left',
      fontSize: 20,
      tracking: 1.0,
      borderWidth: 4,
      notch: true,
    });
    ctx.restore();
  } else if (subtextMode === 'PUNCHLINE') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#00FF00';
    ctx.lineWidth = 3;
    ctx.strokeRect(56, 1044, 580, 152);
    ctx.restore();
    drawSubtextPunchline(ctx, copy.manifesto, 80, 1082, 532, 42, {
      align: 'left',
      fontSize: 24,
      tracking: 0.35,
      accentBar: true,
    });
  }

  // BLUE channel: raw header, sticker tag, footer timecode
  const { tc, frameStr } = formatTimecode(timeSeconds);
  const phasePct = String(Math.round(Math.max(0, Math.min(1, beatProgress)) * 100)).padStart(3, '0');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#0000FF';

  ctx.font = `700 20px ${MONO_FONT}`;
  ctx.textBaseline = 'middle';
  drawTrackedText(ctx, truncateToWidth(ctx, copy.meta, 660, 0.9), 56, 52, 0.9, 'left');

  // Text inside top-right sticker
  ctx.save();
  ctx.translate(W - 156, 122);
  ctx.rotate(0.08);
  ctx.font = `700 18px ${MONO_FONT}`;
  drawTrackedText(ctx, `RAGE//${mode.slice(0, 6)}`, 14, 1, 0.8, 'center');
  ctx.restore();

  ctx.font = `600 20px ${MONO_FONT}`;
  drawTrackedText(ctx, `CUT ${frameStr}/900 · ${phasePct}%`, 56, 1304, 0.9, 'left');
  drawTrackedText(ctx, tc, W - 56, 1304, 0.8, 'right');
  ctx.restore();
}

// 11. SPIRAL_TYPE: Kinetic radial/orbital typography wrapping a central large emblem
function drawSpiralTypeLayout(ctx, copy, mode, emblem, subtextMode, timeSeconds, beatProgress, seed) {
  const loopPhase = (timeSeconds / LOOP_SECONDS) * TAU;
  const cx = W * 0.5;
  const cy = 672;
  const ringR = 258;

  // GREEN channel: corner telemetry crosshairs, orbital guide circles, degree ticks & rotating orbital ring type
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = '#00FF00';
  ctx.fillStyle = '#00FF00';

  // Precision corner telemetry crosshairs
  const corners = [
    [68, 68],
    [W - 68, 68],
    [68, H - 68],
    [W - 68, H - 68],
  ];
  for (let i = 0; i < corners.length; i += 1) {
    drawCrosshairMark(ctx, corners[i][0], corners[i][1], 22, 2.5);
  }
  drawCornerBrackets(ctx, 36, 36, W - 72, H - 72, 42, 3);

  // Concentric orbital guide circles
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, ringR + 36, 0, TAU);
  ctx.stroke();

  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, ringR - 34, 0, TAU);
  ctx.stroke();

  // Cardinal orbital ticks & subtle horizontal wing rules
  for (let k = 0; k < 12; k += 1) {
    const a = (k / 12) * TAU;
    const r0 = ringR + 36;
    const r1 = k % 3 === 0 ? ringR + 58 : ringR + 46;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }
  ctx.fillRect(56, cy - 1.5, 130, 3);
  ctx.fillRect(W - 186, cy - 1.5, 130, 3);

  // Kinetic circular orbital typography ring (exact TAU * 1 rotation per loop -> seamless t=0 === t=15)
  const rawPhrase = `${copy.line1} · ${copy.line2} · ${copy.line3} · `.toUpperCase();
  const minChars = 36;
  let ringPhrase = rawPhrase;
  while (ringPhrase.length < minChars) {
    ringPhrase += rawPhrase;
  }
  // Cap length so glyphs remain bold and crisp around circumference
  if (ringPhrase.length > 54) {
    ringPhrase = `${copy.line1} · ${copy.line3} · `.toUpperCase();
    while (ringPhrase.length < 32) {
      ringPhrase += `${copy.line1} · ${copy.line3} · `.toUpperCase();
    }
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.font = `800 32px ${MONO_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const charCount = ringPhrase.length;
  for (let i = 0; i < charCount; i += 1) {
    const angle = (i / charCount) * TAU + loopPhase;
    ctx.save();
    ctx.rotate(angle);
    ctx.translate(0, -ringR);
    ctx.fillText(ringPhrase[i], 0, 0);
    ctx.restore();
  }
  ctx.restore();

  if (subtextMode === 'OFF') {
    drawMinimalRulerStrip(ctx, W * 0.5 - 260, 1206, 520, 26, 16);
    drawBarcode(ctx, W * 0.5 - 120, 1240, 240, 24, seed + 277, false);
  }
  ctx.restore();

  // Central large emblem inside orbital ring
  drawEmblem(ctx, emblem, cx, cy, 340, loopPhase);

  // RED channel: giant high-impact hero slogan stacked boldly across upper & lower focal bands
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#FF0000';

  const driftTop = Math.sin(loopPhase) * 10;
  const driftBot = Math.sin(loopPhase + Math.PI) * 10;
  drawFittedSingleLine(ctx, copy.line1, cx + driftTop, 156, W - 124, 114, {
    weight: 900,
    trackingRatio: -0.045,
    align: 'center',
    maxSize: 162,
    maxScaleY: 1.24,
  });
  drawFittedSingleLine(ctx, copy.line2, cx - driftTop * 0.7, 274, W - 124, 110, {
    weight: 900,
    trackingRatio: -0.045,
    align: 'center',
    maxSize: 156,
    maxScaleY: 1.22,
  });
  drawFittedSingleLine(ctx, copy.line3, cx + driftBot, 1088, W - 124, 134, {
    weight: 900,
    trackingRatio: -0.045,
    align: 'center',
    maxSize: 184,
    maxScaleY: 1.28,
  });
  ctx.restore();

  // Subtext in clean footer band
  if (subtextMode === 'STAMP') {
    drawSubtextStampBadge(ctx, copy.manifesto, cx, 1188, 760, 48, {
      align: 'center',
      fontSize: 18,
      tracking: 1.1,
      pill: true,
    });
  } else if (subtextMode === 'PUNCHLINE') {
    drawSubtextPunchline(ctx, copy.manifesto, cx, 1178, 780, 36, {
      align: 'center',
      fontSize: 22,
      tracking: 0.4,
      accentBar: false,
    });
  }

  // BLUE channel: orbital telemetry metadata & timecode
  const { tc, frameStr } = formatTimecode(timeSeconds);
  const phasePct = String(Math.round(Math.max(0, Math.min(1, beatProgress)) * 100)).padStart(3, '0');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#0000FF';

  ctx.font = `600 19px ${MONO_FONT}`;
  ctx.textBaseline = 'middle';
  const spiralTag = `[SPIRAL_TYPE // ${mode}]`;
  const spiralMaxW = W - 220 - measureTrackedWidth(ctx, spiralTag, 0.8) - 24;
  drawTrackedText(ctx, truncateToWidth(ctx, copy.meta, spiralMaxW, 0.8), 112, 68, 0.8, 'left');
  drawTrackedText(ctx, spiralTag, W - 112, 68, 0.8, 'right');

  drawTrackedText(ctx, `ORB ${frameStr}/900 · ${phasePct}%`, 112, H - 68, 0.8, 'left');
  drawTrackedText(ctx, tc, W - 112, H - 68, 0.8, 'right');
  ctx.restore();
}

// ============================================================================
// PUBLIC FACTORY
// ============================================================================

export function createTypeSource() {
  const canvas = createOffscreenCanvas(W, H);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('SATZ type-source failed to acquire 2D canvas context');
  }

  function render({
    copy,
    mode = 'LIQUID',
    layout,
    emblem = 'NONE',
    subtextMode = 'STAMP',
    timeSeconds,
    time,
    beatProgress = 0,
    seed = 1,
  } = {}) {
    const normalized = normalizeCopy(copy || DEFAULT_COPY);
    const safeCopy = {
      line1: normalized.line1 || DEFAULT_COPY.line1,
      line2: normalized.line2 || DEFAULT_COPY.line2,
      line3: normalized.line3 || DEFAULT_COPY.line3,
      manifesto:
        (typeof normalized.manifesto === 'string' && normalized.manifesto.trim()) ||
        (typeof copy?.manifesto === 'string' && copy.manifesto.trim()) ||
        DEFAULT_COPY.manifesto ||
        'DEADLINES ARE JUST ARTIFICIAL GRAVITY.',
      meta: normalized.meta || DEFAULT_COPY.meta,
    };

    const safeMode = String(mode || 'LIQUID').toUpperCase();
    const rawLayout = layout ? String(layout).toUpperCase() : '';
    const safeLayout = VALID_LAYOUTS.has(rawLayout)
      ? rawLayout
      : safeMode === 'TORUS'
        ? 'MARQUEE'
        : 'MONOLITH';
    const rawEmblem = emblem ? String(emblem).toUpperCase() : 'NONE';
    const safeEmblem = VALID_EMBLEMS.has(rawEmblem) ? rawEmblem : 'NONE';
    const rawSubtext = subtextMode ? String(subtextMode).toUpperCase() : 'STAMP';
    const safeSubtextMode = VALID_SUBTEXT_MODES.has(rawSubtext) ? rawSubtext : 'STAMP';

    const rawTime = Number.isFinite(timeSeconds)
      ? timeSeconds
      : Number.isFinite(time)
        ? time
        : 0;
    const t = normalizeLoopTime(rawTime);
    const progress = Number.isFinite(beatProgress) ? beatProgress : 0;
    const safeSeed = Number.isFinite(Number(seed)) ? Number(seed) : 1;

    // Reset transform and clear to pure black (#000000, A=255)
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H);

    switch (safeLayout) {
      case 'HIMAWARI':
        drawHimawariLayout(ctx, safeCopy, safeMode, safeEmblem, safeSubtextMode, t, progress, safeSeed);
        break;
      case 'ANTI_DESIGN':
        drawAntiDesignLayout(ctx, safeCopy, safeMode, safeEmblem, safeSubtextMode, t, progress, safeSeed);
        break;
      case 'A24_CINEMA':
        drawA24CinemaLayout(ctx, safeCopy, safeMode, safeEmblem, safeSubtextMode, t, progress);
        break;
      case 'ZINE_XEROX':
        drawZineXeroxLayout(ctx, safeCopy, safeMode, safeEmblem, safeSubtextMode, t, progress, safeSeed);
        break;
      case 'FORENSIC':
        drawForensicLayout(ctx, safeCopy, safeMode, safeEmblem, safeSubtextMode, t, progress, safeSeed);
        break;
      case 'ACID_RING':
        drawAcidRingLayout(ctx, safeCopy, safeMode, safeEmblem, safeSubtextMode, t, progress, safeSeed);
        break;
      case 'MARQUEE':
        drawMarqueeLayout(ctx, safeCopy, safeMode, safeEmblem, safeSubtextMode, t, progress, safeSeed);
        break;
      case 'SWISS_GRID':
        drawSwissGridLayout(ctx, safeCopy, safeMode, safeEmblem, safeSubtextMode, t, progress, safeSeed);
        break;
      case 'RAGE_COLLAGE':
        drawRageCollageLayout(ctx, safeCopy, safeMode, safeEmblem, safeSubtextMode, t, progress, safeSeed);
        break;
      case 'SPIRAL_TYPE':
        drawSpiralTypeLayout(ctx, safeCopy, safeMode, safeEmblem, safeSubtextMode, t, progress, safeSeed);
        break;
      case 'MONOLITH':
      default:
        drawMonolithLayout(ctx, safeCopy, safeMode, safeEmblem, safeSubtextMode, t, progress, safeSeed);
        break;
    }

    return canvas;
  }

  return {
    canvas,
    render,
    draw: render,
  };
}
