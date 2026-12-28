// Site-wide wind-blown Life. R cycles curated palettes (including mono).
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const canvas = Object.assign(document.createElement("canvas"), { className: "bg" });
canvas.setAttribute("aria-hidden", "true");
document.body.prepend(canvas);
const ctx = canvas.getContext("2d");
const PALETTES = [
  { name: "cobalt", accent: "#60a5fa", stops: [[59, 130, 246], [96, 165, 250], [103, 232, 249]] },
  { name: "phosphor", accent: "#4fd1a5", stops: [[16, 185, 129], [79, 209, 165], [153, 246, 228]] },
  { name: "amber", accent: "#ffb547", stops: [[245, 158, 11], [251, 191, 36], [251, 113, 133]] },
  { name: "iris", accent: "#b48cff", stops: [[99, 102, 241], [167, 139, 250], [244, 114, 182]] },
  { name: "signal", accent: "#ff6fae", stops: [[244, 63, 94], [251, 113, 133], [253, 164, 175]] },
  { name: "mono", accent: "#e6e6e6", stops: [[113, 113, 122], [196, 196, 204], [244, 244, 245]] },
];
let w = 0, h = 0, time = 0, palette = PALETTES.findIndex((p) => p.name === "mono");
let trailOn = false; // whether the cursor trail is drawn. Life always runs underneath, because the horizon shows its cell counts
const cue = Object.assign(document.createElement("div"), { id: "life-cue" });
const lifeCue = Object.assign(document.createElement("button"), { type: "button", title: "Show or hide the Game of Life cursor trail (L)" });
const paletteCue = Object.assign(document.createElement("button"), { type: "button", title: "Change the accent colour (R)" });
cue.append(lifeCue, paletteCue);
document.body.append(cue);
const syncCues = () => {
  const { name, accent } = PALETTES[palette];
  document.documentElement.style.setProperty("--life-accent", accent);
  document.documentElement.dataset.lifePalette = name;
  lifeCue.innerHTML = `<kbd>L</kbd>life: ${trailOn ? "on" : "off"}`;
  lifeCue.ariaPressed = String(trailOn);
  paletteCue.innerHTML = `<kbd>R</kbd>${name}`;
};
syncCues();
const ptr = { x: -1e4, y: -1e4, in: false };
let lastMove = -Infinity;
const CELL = 7; // Life grid size in CSS px; text cutouts snap to it
// Graph page: Life is muted and painted only by dragged nodes (graph.js sends "fx:trail"), not by the cursor.
// Checked live: nav.js swaps pages in place, so this module outlives the page it started on; the DOM observer below keeps onGraph current.
let onGraph = !!document.querySelector("canvas[data-graph]");
let trail = null;
addEventListener("fx:trail", (ev) => {
  const { x, y, end } = ev.detail;
  if (trail && Math.hypot(x - trail.x, y - trail.y) > 1) { effect.move(trail.x, trail.y, x, y); lastMove = performance.now(); }
  trail = end ? null : { x, y };
});
const track = (x, y) => {
  if (!onGraph && ptr.in && Math.hypot(x - ptr.x, y - ptr.y) > 1) {
    effect.move(ptr.x, ptr.y, x, y);
    lastMove = performance.now();
  }
  ptr.x = x; ptr.y = y; ptr.in = true;
};
addEventListener("pointermove", (ev) => track(ev.clientX, ev.clientY), { passive: true });
// Touch: once the page starts scrolling the browser cancels pointer events, but touchmove keeps coming, so the finger leaves a trail while scrolling.
addEventListener("touchmove", (ev) => track(ev.touches[0].clientX, ev.touches[0].clientY), { passive: true });
addEventListener("touchend", () => { ptr.in = false; });
document.addEventListener("pointerout", (ev) => { if (!ev.relatedTarget) ptr.in = false; });
const near = (x, y, r) => (ptr.in && performance.now() - lastMove < 90 ? smooth(1 - Math.hypot(x - ptr.x, y - ptr.y) / r) : 0);
// Curated 3-stop palettes tuned for #000. One opaque fill per age bucket, cached until C/R or restore;
// each square's alpha goes through globalAlpha instead of a fresh colour string.
let fills = [];
// Stops blend in OKLab, so the midtones between two hues stay bright instead of greying out.
const toLab = (rgb) => {
  const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const toRgb = ([L, a, b]) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((v) => { v = Math.min(1, Math.max(0, v)); return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });
};
const lerpStop = (stops, t) => {
  const s = Math.min(1, Math.max(0, t)) * 2, i = s >= 1 ? 1 : 0, f = s - i;
  const a = toLab(stops[i]), b = toLab(stops[i + 1]);
  return `rgb(${toRgb(a.map((v, k) => v + (b[k] - v) * f)).join()})`;
};
const fill = (hue) => (fills[hue] ??= lerpStop(PALETTES[palette].stops, hue / 270));
const noise = (x, y, t) => Math.sin(x * 0.004 + t * 0.2) + Math.sin(y * 0.005 - t * 0.15) + Math.sin((x + y) * 0.003 + t * 0.1);

// Wind steers living cells around the cursor.
const windAngle = (x, y) => {
  let a = noise(x, y, time) * 1.6;
  const n = near(x, y, 220);
  if (n) a = a * (1 - n) + (Math.atan2(y - ptr.y, x - ptr.x) + Math.PI / 2) * n;
  return a;
};
// Life lives only along the cursor's travelled path; older parts cool faster while moving.
function lifeBoard(S) {
  const b = {
    S, cols: 0, rows: 0, g: null, age: null, heat: null, glow: null, hue: null,
    pure: 0, // generations left of plain B3/S23: no warmth limits, no wind (the 404 digits)
    build() {
      b.cols = Math.ceil(w / S); b.rows = Math.ceil(h / S); const n = b.cols * b.rows;
      b.g = new Uint8Array(n); b.age = new Uint16Array(n); b.heat = new Float32Array(n);
      b.glow = new Float32Array(n); b.hue = new Float32Array(n);
    },
    stamp(x, y, rad, into, amount) {
      const c0 = Math.floor(x / S), r0 = Math.floor(y / S);
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        const c = c0 + dx, r = r0 + dy, d = Math.hypot(dx, dy) / rad; if (c < 0 || r < 0 || c >= b.cols || r >= b.rows || d > 1) continue;
        const i = r * b.cols + c; into[i] = Math.max(into[i], amount * (1 - d * d));
      }
    },
    // Returns whether any warmth above 0.001 is left.
    warm(dt) {
      const k = Math.exp(-dt / (ptr.in && performance.now() - lastMove < 90 ? 1.2 : 2.0));
      let hot = false;
      for (let i = 0; i < b.heat.length; i++) if ((b.heat[i] *= k) > 0.001) hot = true;
      return hot;
    },
    mask(i) { return b.pure ? 1 : b.heat[i]; },
    set(x, y) { const c = Math.floor(x / S), r = Math.floor(y / S); if (c >= 0 && r >= 0 && c < b.cols && r < b.rows) b.g[r * b.cols + c] = 1; },
    seed(x, y) { for (let i = 0, n = 2 + (Math.random() < 0.5); i < n; i++) b.set(x + (Math.random() - 0.5) * 4 * S, y + (Math.random() - 0.5) * 4 * S); },
    quiet(x, y) {
      const c0 = Math.floor(x / S), r0 = Math.floor(y / S);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const c = c0 + dx, r = r0 + dy;
        if (c < 0 || r < 0 || c >= b.cols || r >= b.rows) continue;
        const i = r * b.cols + c; b.g[i] = 0; b.heat[i] = 0; b.age[i] = 0;
      }
    },
    step() {
      const { cols, rows, g } = b, n = new Uint8Array(g.length);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const i = r * cols + c, m = b.mask(i);
        if (m < 0.05 && !g[i]) continue;
        let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) s += g[((r + dy + rows) % rows) * cols + ((c + dx + cols) % cols)];
        n[i] = (s === 3 && m > 0.3) || (s === 2 && g[i] && m > 0.08) || (s === 3 && g[i] && m > 0.08) ? 1 : 0;
        b.age[i] = n[i] ? b.age[i] + 1 : 0;
      }
      b.g = n;
    },
    // Each square eases toward lit/unlit instead of popping: ~120ms in, ~250ms out, so hops read as short glides.
    // A fading square keeps the hue it had while alive. Squares under text are not drawn (hard stop below).
    // The canvas is cleared only if the last frame drew something. Returns how many squares are alive or fading.
    drawCells(alpha, dt, base) {
      if (canvas.painted) { ctx.clearRect(0, 0, w, h); canvas.painted = false; }
      const kIn = 1 - Math.exp(-dt / 0.12), kOut = 1 - Math.exp(-dt / 0.25);
      let lit = 0;
      for (let i = 0; i < b.g.length; i++) {
        const on = b.g[i], v = b.glow[i];
        if (!on && v < 0.01) { b.glow[i] = 0; continue; }
        lit++;
        if (on) b.hue[i] = Math.min(b.age[i], 30) * 9;
        const glow = (b.glow[i] = v + ((on ? 1 : 0) - v) * (on ? kIn : kOut));
        if (!trailOn && !b.pure) continue;
        if (holesDirty) measureHoles();
        if (blocked[i]) continue;
        const x = (i % b.cols) * S, y = Math.floor(i / b.cols) * S, m = Math.min(1, b.mask(i) * 1.5);
        ctx.globalAlpha = base * Math.round(Math.min(1, (alpha + 0.55 * m) * m * glow) * 255) / 255; ctx.fillStyle = fill(b.hue[i]); ctx.fillRect(x + 1, y + 1, S - 2, S - 2);
        canvas.painted = true;
      }
      return lit;
    },
  };
  return b;
}

// After each generation the board moves one cell downwind, so colonies drift and smear along the flow.
// With no live or fading squares and no warmth left, the board sleeps: nothing can change until the next stamp.
// Minimal 3x5 pixel bitmap glyphs for palette names stamped into the Life board on R.
const GLYPHS = {
  A: [2, 5, 7, 5, 5], B: [6, 5, 6, 5, 6], C: [3, 4, 4, 4, 3], E: [7, 4, 6, 4, 7],
  G: [3, 4, 5, 5, 3], H: [5, 5, 7, 5, 5], I: [7, 2, 2, 2, 7], L: [4, 4, 4, 4, 7],
  M: [5, 7, 5, 5, 5], N: [6, 5, 5, 5, 5], O: [2, 5, 5, 5, 2], P: [6, 5, 6, 4, 4],
  R: [6, 5, 6, 5, 5], S: [3, 4, 2, 1, 6], T: [7, 2, 2, 2, 2],
};
// The 404 digits, each pixel 3x2 cells. Found by search: with these shapes and this gap, plain Conway rules
// leave no live cell after exactly 41 generations. Changing any of it usually leaves survivors.
const EPITAPH = {
  glyphs: [["#.#", "#.#", "#.#", "###", "..#"], [".##.", "#..#", "#..#", "#..#", ".##."], ["#.#", "#.#", "#.#", "###", "..#"]],
  sx: 3, sy: 2, gap: 7, generations: 41,
};

function windBlownLife() {
  const L = lifeBoard(CELL); let acc = 0, hold = 0, asleep = false, lastBox = null;
  let scratchG = new Uint8Array(0), scratchAge = new Uint16Array(0);
  const ensureScratch = () => {
    if (scratchG.length !== L.g.length) {
      scratchG = new Uint8Array(L.g.length);
      scratchAge = new Uint16Array(L.g.length);
    }
  };
  const wipeBox = (b) => {
    if (!b) return;
    const x0 = Math.max(0, b.c0 - 3), x1 = Math.min(L.cols, b.c1 + 3);
    const y0 = Math.max(0, b.r0 - 3), y1 = Math.min(L.rows, b.r1 + 3);
    for (let r = y0; r < y1; r++) for (let c = x0; c < x1; c++) {
      const idx = r * L.cols + c;
      L.g[idx] = 0; L.age[idx] = 0; L.heat[idx] = 0; L.glow[idx] = 0;
    }
  };
  // The horizon is a histogram: under each Life column the dither reaches one row deeper per living cell.
  const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]; // 4x4 Bayer
  let rule = null, drawn = "", first = 0, n = 0; // measured by placeRule, so that drawing never forces a layout
  const placeRule = () => {
    rule = document.getElementById("horizon");
    if (!rule) return;
    const box = rule.parentElement.getBoundingClientRect();
    first = Math.round(box.left / L.S); n = Math.floor(box.width / L.S);
    rule.width = n * L.S; rule.height = 14; drawn = "";
    drawRule();
  };
  const drawRule = () => {
    if (!rule?.isConnected) return;
    const alive = new Uint16Array(n); // stays flat while the 404 digits run just below it
    if (!L.pure) for (let r = 0; r < L.rows; r++) for (let c = 0; c < n; c++) alive[c] += L.g[r * L.cols + first + c] || 0;
    const accent = PALETTES[palette].accent, key = accent + alive.join();
    if (key === drawn) return;
    drawn = key;
    const c = rule.getContext("2d");
    c.clearRect(0, 0, rule.width, rule.height);
    for (let x = 0; x < rule.width; x += 2) {
      const count = Math.min(6, alive[Math.floor(x / L.S)]);
      c.fillStyle = count ? accent : "#5c5c60";
      c.fillRect(x, 0, 2, 2);
      for (let j = 1; j <= Math.max(1, count); j++) if ((count ? 0.6 : 0.3) > (DITHER[(j % 4) * 4 + (x / 2) % 4] + 0.5) / 16) c.fillRect(x, j * 2, 2, 2);
    }
  };
  return {
    placeRule,
    isAsleep() { return asleep; },
    stampEpitaph(box) {
      asleep = false; hold = 1.2; acc = 0; L.pure = EPITAPH.generations;
      let c0 = Math.max(4, Math.round(box.left / L.S));
      const r0 = Math.round(box.top / L.S) + 2;
      for (const glyph of EPITAPH.glyphs) {
        glyph.forEach((row, y) => [...row].forEach((ch, x) => {
          if (ch !== "#") return;
          for (let dy = 0; dy < EPITAPH.sy; dy++) for (let dx = 0; dx < EPITAPH.sx; dx++) {
            const c = c0 + x * EPITAPH.sx + dx, r = r0 + y * EPITAPH.sy + dy;
            if (c < L.cols && r < L.rows) L.g[r * L.cols + c] = L.glow[r * L.cols + c] = 1;
          }
        }));
        c0 += glyph[0].length * EPITAPH.sx + EPITAPH.gap;
      }
      wake();
    },
    stampWord(word) {
      if (!L.g) return;
      asleep = false; hold = 0.32; acc = 0;
      const chars = word.toUpperCase().split("").filter((ch) => GLYPHS[ch]);
      if (!chars.length) return;
      const wCols = chars.length * 4 - 1;
      const c0 = Math.max(2, L.cols - wCols - 8), r0 = Math.max(2, L.rows - 13);
      const box = { c0, r0, c1: c0 + wCols, r1: r0 + 5 };
      wipeBox(lastBox);
      wipeBox(box);
      lastBox = box;
      for (let ci = 0; ci < chars.length; ci++) {
        const rows = GLYPHS[chars[ci]];
        for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
          if (!(rows[r] & (4 >> c))) continue;
          const gc = c0 + ci * 4 + c, gr = r0 + r;
          if (gc < 0 || gr < 0 || gc >= L.cols || gr >= L.rows) continue;
          const idx = gr * L.cols + gc;
          L.g[idx] = 1; L.age[idx] = 0; L.heat[idx] = 1; L.glow[idx] = 1;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const nc = gc + dx, nr = gr + dy;
            if (nc >= 0 && nr >= 0 && nc < L.cols && nr < L.rows) {
              const ni = nr * L.cols + nc;
              L.heat[ni] = Math.max(L.heat[ni], 0.45);
            }
          }
        }
      }
      L.drawCells(0.45, 0, onGraph ? 0.5 : 1);
      if (!still) drawRule();
      wake();
    },
    // Resizes keep the trail: mobile browsers resize the viewport whenever the address bar hides or shows during a scroll.
    build() { if (L.g) this.restore(this.snapshot()); else L.build(); ensureScratch(); ctx.clearRect(0, 0, w, h); },
    snapshot() {
      const cells = [];
      for (let i = 0; i < L.g.length; i++) {
        if (L.g[i] || L.heat[i] > 0.001) cells.push([i % L.cols, Math.floor(i / L.cols), L.g[i], L.age[i], L.heat[i]]);
      }
      return { cells, acc };
    },
    restore({ cells, acc: elapsed }) {
      L.build(); ensureScratch(); acc = elapsed; asleep = false; wake();
      for (const [c, r, alive, age, heat] of cells) {
        if (c >= L.cols || r >= L.rows) continue;
        const i = r * L.cols + c;
        L.g[i] = alive; L.age[i] = age; L.heat[i] = heat; L.glow[i] = alive; L.hue[i] = Math.min(age, 30) * 9;
      }
    },
    move(x0, y0, x1, y1) {
      if (!trailOn && L.pure) return; // hidden trail: keep it out of the 404 digits, which are drawn
      asleep = false; wake();
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (L.S * 1.25)));
      for (let i = 0; i <= steps; i++) {
        const x = x0 + (x1 - x0) * i / steps, y = y0 + (y1 - y0) * i / steps;
        L.stamp(x, y, 4, L.heat, 1); L.seed(x, y);
      }
    },
    draw(dt) {
      if (asleep) return;
      let step = false;
      if (hold > 0) { hold -= dt; }
      else { acc += dt; step = acc > 0.12 && !still; if (step) acc = 0; }
      const hot = L.warm(dt);
      if (step) L.step();
      if (step && L.pure) L.pure--;
      else if (step) {
        const { cols, rows, g } = L;
        scratchG.fill(0); scratchAge.fill(0);
        for (let i = 0; i < g.length; i++) if (g[i]) {
          const c = i % cols, r = Math.floor(i / cols), a = windAngle((c + 0.5) * L.S, (r + 0.5) * L.S);
          const go = Math.random() < 0.5, nc = (c + (go ? Math.round(Math.cos(a)) : 0) + cols) % cols, nr = (r + (go ? Math.round(Math.sin(a)) : 0) + rows) % rows;
          const ni = nr * cols + nc;
          scratchG[ni] = 1; scratchAge[ni] = L.age[i];
        }
        L.g = scratchG; scratchG = g;
        const oldAge = L.age; L.age = scratchAge; scratchAge = oldAge;
      }
      if (step) drawRule();
      if (!onGraph && !L.pure && ptr.in && performance.now() - lastMove >= 90) L.quiet(ptr.x, ptr.y);
      // no afterimage: only live (and just-faded) squares are drawn. Warmth ≤ 0.001 is below every rule threshold and draws invisibly.
      if (!L.drawCells(0.45, dt, onGraph ? 0.5 : 1) && !hot) { L.heat.fill(0); L.pure = 0; asleep = true; }
      if (still && L.pure) asleep = true; // reduced motion: the 404 digits stay put
    },
  };
}

const effect = windBlownLife();
const resize = () => {
  // Squares sit on whole CSS pixels, so on whole-number screen scales a 1x canvas scaled up without smoothing looks identical.
  const whole = Number.isInteger(devicePixelRatio), dpr = whole ? 1 : Math.min(devicePixelRatio, 2);
  canvas.style.imageRendering = whole ? "pixelated" : "";
  w = innerWidth; h = innerHeight;
  canvas.width = w * dpr; canvas.height = h * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  effect.build();
};
addEventListener("resize", resize);

// Hard stop around text: cells are never drawn under a line of text, input, or button.
// Cutouts snap outward to whole Life cells, so a cell is either fully blocked or untouched.
// Only drawing is affected; the simulation keeps running underneath. Measured lazily, when a square is about to be drawn.
const PAD = 3;
let blocked = new Uint8Array(0), holesDirty = true;
const markHoles = () => { holesDirty = true; };
function measureHoles() {
  holesDirty = false;
  const rects = [], range = document.createRange();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      if (n.nodeType === 3) return n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      if (n.hidden || n.matches(".sprite, script")) return NodeFilter.FILTER_REJECT;
      if (n.matches(".project")) { // most of the Projects page is off screen
        const r = n.getBoundingClientRect();
        if (r.bottom < 0 || r.top > h) return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_SKIP;
    },
  });
  for (let n; (n = walker.nextNode());) { range.selectNodeContents(n); rects.push(...range.getClientRects()); }
  for (const el of document.querySelectorAll("input, button")) rects.push(el.getBoundingClientRect());
  const sprite = document.querySelector(".sprite:not([hidden])");
  if (sprite?.textContent) { // block the drawing's ink, not its box, so cells run right up to the silhouette
    const r = sprite.getBoundingClientRect(), lines = sprite.textContent.split("\n"), size = parseFloat(getComputedStyle(sprite).fontSize);
    lines.forEach((line, y) => {
      for (const m of line.matchAll(/\S+(?: \S+)*/g)) rects.push(new DOMRect(r.left + m.index * size * 0.6, r.top + y * size, m[0].length * size * 0.6, size));
    });
  }
  for (const ul of document.querySelectorAll(".points, .prose ul")) { // list bullets are markers, not text: block their gutter
    const r = ul.getBoundingClientRect(), li = ul.firstElementChild?.getBoundingClientRect();
    if (li) rects.push(new DOMRect(r.left, r.top, li.left - r.left, r.height));
  }
  const cols = Math.ceil(w / CELL), rows = Math.ceil(h / CELL);
  blocked = new Uint8Array(cols * rows);
  for (const r of rects) {
    if (!r.width || !r.height || r.bottom < 0 || r.top > h || r.right < 0 || r.left > w) continue;
    const c0 = Math.max(0, Math.floor((r.left - PAD) / CELL)), c1 = Math.min(cols, Math.ceil((r.right + PAD) / CELL));
    const r1 = Math.min(rows, Math.ceil((r.bottom + PAD) / CELL));
    for (let y = Math.max(0, Math.floor((r.top - PAD) / CELL)); y < r1; y++) blocked.fill(1, y * cols + c0, y * cols + c1);
  }
}
addEventListener("resize", markHoles);
addEventListener("scroll", markHoles, { passive: true });
const isWidgetNode = (n) => {
  const el = n?.nodeType === 1 ? n : n?.parentElement;
  return !!el?.closest?.("#horizon, .search-wrap, .rubik-mini, #life-cue");
};
new MutationObserver((records) => {
  if (records.every((r) => isWidgetNode(r.target))) return;
  markHoles();
  onGraph = !!document.querySelector("canvas[data-graph]");
}).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden"] });
document.fonts?.ready.then(markHoles);
const cyclePalette = () => {
  palette = (palette + 1) % PALETTES.length;
  fills = [];
  syncCues();
  effect.stampWord(PALETTES[palette].name);
};
const toggleLife = () => {
  trailOn = !trailOn;
  syncCues();
};
paletteCue.addEventListener("click", cyclePalette);
lifeCue.addEventListener("click", toggleLife);
addEventListener("keydown", (ev) => {
  if (ev.target.closest("input, textarea, select, [contenteditable]") || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (ev.key === "r") cyclePalette();
  if (ev.key === "l") toggleLife();
});
// Session storage survives native page navigation without changing the site's routing.
const memoryKey = "site-life-v1";
function save() {
  try {
    sessionStorage.setItem(memoryKey, JSON.stringify({ ...effect.snapshot(), time, palette, trailOn }));
  } catch (error) {
    console.warn("Life trail could not be saved.", error);
  }
}
addEventListener("pagehide", save);
function restore(consume = true) {
  try {
    const raw = sessionStorage.getItem(memoryKey);
    if (!raw) return;
    if (consume) sessionStorage.removeItem(memoryKey);
    const saved = JSON.parse(raw);
    if (![saved.time, saved.acc].every(Number.isFinite)
      || !Number.isInteger(saved.palette) || saved.palette < 0 || saved.palette >= PALETTES.length
      || !Array.isArray(saved.cells) || !saved.cells.every(cell => Array.isArray(cell) && cell.length === 5
        && cell.every(Number.isFinite) && cell[0] >= 0 && cell[1] >= 0
        && Number.isInteger(cell[0]) && Number.isInteger(cell[1])
        && (cell[2] === 0 || cell[2] === 1) && cell[3] >= 0 && cell[4] >= 0)) return;
    effect.restore(saved);
    time = saved.time; palette = saved.palette; trailOn = saved.trailOn === true; fills = []; syncCues();
    ptr.in = false; lastMove = -Infinity;
  } catch (error) {
    console.warn("Life trail could not be restored.", error);
  }
}
let raf = 0, last = 0;
function loop(now) {
  const dt = Math.min(0.033, (now - last) / 1000); last = now;
  time += dt; effect.draw(dt);
  raf = effect.isAsleep() ? 0 : requestAnimationFrame(loop);
}
function wake() {
  if (raf) return;
  last = performance.now();
  raf = requestAnimationFrame(loop);
}
resize();
restore(true);
const epitaph = document.querySelector(".epitaph");
if (epitaph) effect.stampEpitaph(epitaph.getBoundingClientRect());
addEventListener("pageshow", (ev) => {
  if (ev.persisted) {
    restore(false);
    wake();
  }
});
// Unified, leak-free SPA-safe page bindings (survive all nav.js swaps).
let boundNav = null, prevNavX = null, prevNavW = null;
let r110 = [];

// One generation of Rule 110 on a ring as wide as the input, in the same 5px squares as Life.
const drawR110 = (strip) => {
  const n = Math.floor(strip.parentElement.clientWidth / CELL);
  r110 = r110.length === n
    ? r110.map((v, i) => (110 >> ((r110[(i - 1 + n) % n] << 2) | (v << 1) | r110[(i + 1) % n])) & 1)
    : Array.from({ length: n }, () => +(Math.random() < 0.5));
  strip.innerHTML = `<path d="${r110.map((v, i) => (v ? `M${i * CELL + 1} 0h5v5h-5z` : "")).join("")}"/>`;
};

const bindPage = () => {
  // 1. Sliding nav underline
  const nav = document.querySelector(".top nav");
  if (nav && nav !== boundNav) {
    boundNav = nav;
    const moveBar = (a) => {
      if (a) prevNavX = `${a.offsetLeft}px`;
      prevNavW = `${a ? a.offsetWidth : 0}px`; // no current page (404): the bar only shows on hover
      nav.style.setProperty("--nav-x", prevNavX); nav.style.setProperty("--nav-w", prevNavW);
    };
    const active = () => nav.querySelector("a[aria-current]");
    if (prevNavX !== null) {
      nav.style.setProperty("--nav-x", prevNavX); nav.style.setProperty("--nav-w", prevNavW);
      nav.classList.add("has-slider");
      requestAnimationFrame(() => moveBar(active()));
    } else {
      moveBar(active());
      requestAnimationFrame(() => nav.classList.add("has-slider"));
    }
    nav.addEventListener("mouseover", (ev) => { const a = ev.target.closest("a"); if (a) moveBar(a); });
    nav.addEventListener("mouseleave", () => moveBar(active()));
  }

  // 2. gl00m binary flip on hover
  const brand = document.querySelector(".brand");
  if (brand && !brand.dataset.fxBound && brand.textContent.trim() === "gl00m" && !still) {
    brand.dataset.fxBound = "1";
    let flipTimer = 0;
    brand.addEventListener("mouseenter", () => {
      clearTimeout(flipTimer);
      const seq = ["01", "10", "00"];
      let i = 0;
      const step = () => {
        if (i < seq.length - 1) { brand.innerHTML = `gl<span class="brand-bits">${seq[i++]}</span>m`; flipTimer = setTimeout(step, 65); }
        else brand.textContent = "gl00m";
      };
      step();
    });
  }

  // 3. Horizon: live-cell count per Life column
  const horizon = document.getElementById("horizon");
  if (horizon && !horizon.dataset.fxBound) {
    horizon.dataset.fxBound = "1";
    effect.placeRule();
  }

  // 4. Home intro domain highlight ("systems, ml, quant") — driven by data-domains from build.py
  const introP = document.querySelector(".home .lede p");
  if (introP && !introP.dataset.fxBound) {
    introP.dataset.fxBound = "1";
    introP.innerHTML = introP.textContent.replace(/\b(systems|ml|quant)\b/gi, (m) => `<span class="intro-tag" data-domain="${m.toLowerCase()}">${m}</span>`);
    introP.querySelectorAll(".intro-tag").forEach((tag) => {
      const domain = tag.dataset.domain;
      const toggle = (on) => document.querySelectorAll(".tree > li[data-domains]").forEach((li) => {
        const hit = on && (li.dataset.domains || "").split(" ").includes(domain);
        li.classList.toggle("domain-hit", hit);
      });
      tag.addEventListener("mouseenter", () => toggle(true));
      tag.addEventListener("mouseleave", () => toggle(false));
    });
  }

  // 5. Rule 110 underline on #directory-search and #blog-search
  for (const input of document.querySelectorAll("#directory-search, #blog-search")) {
    if (!input.parentElement.classList.contains("search-wrap") && !still) {
      const wrap = Object.assign(document.createElement("span"), { className: "search-wrap" });
      input.parentNode.insertBefore(wrap, input);
      wrap.append(input);
      const strip = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      strip.setAttribute("class", "search-r110");
      strip.setAttribute("aria-hidden", "true");
      wrap.append(strip);
      drawR110(strip);
    }
  }
};

// Single debounced MutationObserver (zero timer/listener leaks).
let bindQueued = false;
const scheduleBind = () => {
  if (bindQueued) return;
  bindQueued = true;
  requestAnimationFrame(() => { bindQueued = false; bindPage(); });
};
bindPage();
new MutationObserver((records) => {
  if (records.every((r) => isWidgetNode(r.target) || r.target.matches(".sprite"))) return;
  scheduleBind();
}).observe(document.body, { childList: true, subtree: true });
const remeasure = () => {
  effect.placeRule();
  const a = boundNav?.querySelector("a[aria-current]");
  if (a) { boundNav.style.setProperty("--nav-x", `${a.offsetLeft}px`); boundNav.style.setProperty("--nav-w", `${a.offsetWidth}px`); }
};
addEventListener("resize", remeasure);
document.fonts?.ready.then(remeasure); // link widths change once Geist loads

if (!still) {
  setInterval(() => {
    const strip = document.querySelector(".search-r110");
    if (!document.hidden && strip && !strip.parentElement.contains(document.activeElement)) drawR110(strip);
  }, 375);
}
wake();
