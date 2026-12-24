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
let w = 0, h = 0, time = 0, palette = Math.floor(Math.random() * PALETTES.length);
const cue = Object.assign(document.createElement("button"), { id: "life-cue", type: "button", title: "Press R to cycle palette" });
document.body.append(cue);
const syncAccent = () => {
  const { name, accent } = PALETTES[palette];
  document.documentElement.style.setProperty("--life-accent", accent);
  document.documentElement.dataset.lifePalette = name;
  cue.innerHTML = `<kbd>R</kbd>${name}`;
};
syncAccent();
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
const lerpStop = (stops, t) => {
  const s = Math.min(1, Math.max(0, t)) * 2, i = s >= 1 ? 1 : 0, f = s - i;
  const a = stops[i], b = stops[i + 1];
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)},${Math.round(a[1] + (b[1] - a[1]) * f)},${Math.round(a[2] + (b[2] - a[2]) * f)})`;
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
    mask(i) { return b.heat[i]; },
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
// Minimal 3x5 pixel bitmap glyphs for palette names stamped into the Life board on R/C.
const GLYPHS = {
  A: [2, 5, 7, 5, 5], B: [6, 5, 6, 5, 6], C: [3, 4, 4, 4, 3], E: [7, 4, 6, 4, 7],
  G: [3, 4, 5, 5, 3], H: [5, 5, 7, 5, 5], I: [7, 2, 2, 2, 7], L: [4, 4, 4, 4, 7],
  M: [5, 7, 5, 5, 5], N: [6, 5, 5, 5, 5], O: [2, 5, 5, 5, 2], P: [6, 5, 6, 4, 4],
  R: [6, 5, 6, 5, 5], S: [3, 4, 2, 1, 6], T: [7, 2, 2, 2, 2],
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
  return {
    isAsleep() { return asleep; },
    stampWord(word) {
      if (!L.g) return;
      asleep = false; hold = 0.32; acc = 0;
      const chars = word.toUpperCase().split("").filter((ch) => GLYPHS[ch]);
      if (!chars.length) return;
      const wCols = chars.length * 4 - 1;
      const intro = document.querySelector(".intro");
      let c0, r0;
      if (intro) {
        const ir = intro.getBoundingClientRect();
        c0 = Math.max(2, Math.min(L.cols - wCols - 2, Math.floor(ir.right / CELL) - wCols));
        r0 = Math.max(2, Math.floor((ir.top + ir.height / 2) / CELL) - 2);
      } else {
        c0 = Math.max(2, L.cols - wCols - 8);
        r0 = Math.max(2, L.rows - 13);
      }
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
      if (step) {
        L.step();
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
      if (!onGraph && ptr.in && performance.now() - lastMove >= 90) L.quiet(ptr.x, ptr.y);
      // no afterimage: only live (and just-faded) squares are drawn. Warmth ≤ 0.001 is below every rule threshold and draws invisibly.
      if (!L.drawCells(0.45, dt, onGraph ? 0.5 : 1) && !hot) { L.heat.fill(0); asleep = true; }
    },
  };
}

const effect = windBlownLife();
const resize = () => {
  const dpr = Math.min(devicePixelRatio || 1, 2);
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
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  for (let n; (n = walker.nextNode());) { range.selectNodeContents(n); rects.push(...range.getClientRects()); }
  for (const el of document.querySelectorAll("input, button")) rects.push(el.getBoundingClientRect());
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
  return !!el?.closest?.("#ascii-rule, .search-r110, .rubik-mini, #life-cue");
};
new MutationObserver((records) => {
  if (records.every((r) => isWidgetNode(r.target))) return;
  markHoles();
  onGraph = !!document.querySelector("canvas[data-graph]");
}).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden", "class", "style"] });
document.fonts?.ready.then(markHoles);
const cyclePalette = () => {
  palette = (palette + 1) % PALETTES.length;
  fills = [];
  syncAccent();
  effect.stampWord(PALETTES[palette].name);
};
cue.addEventListener("click", cyclePalette);
addEventListener("keydown", (ev) => {
  if (ev.target.closest("input, textarea, select, [contenteditable]") || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (ev.key === "r") cyclePalette();
});
// Session storage survives native page navigation without changing the site's routing.
const memoryKey = "site-life-v1";
function save() {
  try {
    sessionStorage.setItem(memoryKey, JSON.stringify({ ...effect.snapshot(), time, palette }));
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
    time = saved.time; palette = saved.palette; fills = []; syncAccent();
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
if (!still && !onGraph && document.querySelector(".intro")) {
  requestAnimationFrame(() => effect.stampWord(PALETTES[palette].name));
}
addEventListener("pageshow", (ev) => {
  if (ev.persisted) {
    restore(false);
    wake();
  }
});
// Unified, leak-free SPA-safe page bindings + single shared 75ms ticker (survives all nav.js swaps).
const COARSE = matchMedia("(pointer: coarse)").matches;
const SHADES = " ··░▒▓";
let boundNav = null, prevNavX = null, prevNavW = null;
let asciiT = 0, tickerTick = 0;
let r110 = [0,0,0,1,0,0,1,1,0,1,0,0,0,1,0,1,1,0,0,1,0,0,1,0,1,1,0,0,1,0,0,0];
let rubikFace = [0,1,0,2,0,1,0,2,1];

const bindPage = () => {
  // 1. Sliding nav underline
  const nav = document.querySelector(".top nav");
  if (nav && nav !== boundNav) {
    boundNav = nav;
    const moveBar = (a) => {
      if (!a) return;
      prevNavX = `${a.offsetLeft}px`; prevNavW = `${a.offsetWidth}px`;
      nav.style.setProperty("--nav-x", prevNavX); nav.style.setProperty("--nav-w", prevNavW);
    };
    const active = () => nav.querySelector("a[aria-current]") || nav.querySelector("a");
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

  // 3. Flowing tree cursor spine (desktop, supports 1-col and 2-col grids)
  if (!COARSE) {
    document.querySelectorAll(".tree").forEach((tree) => {
      if (tree.dataset.fxBound) return;
      tree.dataset.fxBound = "1";
      const padTop = parseFloat(getComputedStyle(tree).paddingTop) || 0;
      tree.addEventListener("mouseover", (ev) => {
        const li = ev.target.closest(".tree > li");
        if (!li || li.parentElement !== tree) return;
        const tr = tree.getBoundingClientRect();
        const lr = li.getBoundingClientRect();
        const branchH = parseFloat(getComputedStyle(li, "::before").height) || 18;
        tree.style.setProperty("--trace-x", `${lr.left - tr.left}px`);
        tree.style.setProperty("--trace-y", `${Math.max(0, lr.top - tr.top - padTop + branchH)}px`);
        tree.style.setProperty("--trace-on", "1");
      });
      tree.addEventListener("mouseleave", () => {
        tree.style.setProperty("--trace-on", "0");
        tree.style.setProperty("--trace-y", "0px");
      });
    });
  }

  // 4. Home 1-line ASCII divider
  const split = document.querySelector(".split");
  if (split && !split.querySelector("#ascii-rule") && !still) {
    const rule = Object.assign(document.createElement("div"), { id: "ascii-rule" });
    rule.setAttribute("aria-hidden", "true");
    split.prepend(rule);
  }

  // 5. Home intro domain highlight ("systems, ml, quant") — driven by data-domains from build.py
  const introP = document.querySelector(".intro p");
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

  // 6. Blog automated 3x3 Rubik's pixel cube beside "10.5s" (bigger, spaced out, non-interactive)
  if (!still) {
    for (const p of document.querySelectorAll(".blog-head p, main p")) {
      if (!p.textContent.includes("10.5s") || p.querySelector(".rubik-mini")) continue;
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "rubik-mini");
      svg.setAttribute("width", "20"); svg.setAttribute("height", "20");
      svg.setAttribute("viewBox", "0 0 20 20"); svg.setAttribute("aria-hidden", "true");
      p.append(svg);
    }
  }

  // 7. Rule 110 underline on #directory-search and #blog-search
  for (const input of document.querySelectorAll("#directory-search, #blog-search")) {
    if (!input.parentElement.classList.contains("search-wrap") && !still) {
      const wrap = Object.assign(document.createElement("span"), { className: "search-wrap" });
      input.parentNode.insertBefore(wrap, input);
      wrap.append(input);
      const strip = Object.assign(document.createElement("span"), { className: "search-r110" });
      strip.setAttribute("aria-hidden", "true");
      wrap.append(strip);
    }
  }
};

// Single debounced MutationObserver + single shared ticker (zero timer/listener leaks).
let bindQueued = false;
const scheduleBind = () => {
  if (bindQueued) return;
  bindQueued = true;
  requestAnimationFrame(() => { bindQueued = false; bindPage(); });
};
bindPage();
new MutationObserver((records) => {
  if (records.every((r) => isWidgetNode(r.target))) return;
  scheduleBind();
}).observe(document.body, { childList: true, subtree: true });
addEventListener("resize", () => {
  if (!boundNav) return;
  const a = boundNav.querySelector("a[aria-current]") || boundNav.querySelector("a");
  if (a) { boundNav.style.setProperty("--nav-x", `${a.offsetLeft}px`); boundNav.style.setProperty("--nav-w", `${a.offsetWidth}px`); }
});

if (!still) {
  const tickWidgets = () => {
    if (document.hidden) return;
    tickerTick++;
    const rule = document.getElementById("ascii-rule");
    if (rule) {
      asciiT += 0.065;
      const cols = Math.max(20, Math.floor(rule.parentElement.clientWidth / 6.65));
      let row = "";
      for (let i = 0; i < cols; i++) {
        const x = i / cols;
        const v = 0.5 + 0.5 * Math.sin(x * 16 - asciiT * 1.1) * Math.cos(x * 6 + asciiT * 0.45);
        row += SHADES[Math.min(SHADES.length - 1, Math.floor(v * SHADES.length))];
      }
      rule.textContent = row;
    }
    if (tickerTick % 5 === 0) {
      const strip = document.querySelector(".search-r110");
      if (strip && !strip.parentElement.contains(document.activeElement)) {
        r110 = r110.map((_, i) => (110 >> ((r110[(i - 1 + r110.length) % r110.length] << 2) | (r110[i] << 1) | r110[(i + 1) % r110.length])) & 1);
        strip.textContent = r110.map((v) => (v ? "▪" : "·")).join("");
      }
    }
    if (tickerTick % 16 === 1) {
      const cube = document.querySelector(".rubik-mini");
      if (cube) {
        rubikFace = [rubikFace[6], rubikFace[3], rubikFace[0], rubikFace[7], rubikFace[4], rubikFace[1], rubikFace[8], rubikFace[5], rubikFace[2]];
        rubikFace[tickerTick % 9] = (rubikFace[0] + 1) % 3;
        cube.innerHTML = rubikFace.map((v, i) => `<rect x="${(i % 3) * 7}" y="${Math.floor(i / 3) * 7}" width="5.4" height="5.4" fill="${v === 0 ? "var(--accent)" : v === 1 ? "rgba(255,255,255,.35)" : "rgba(255,255,255,.12)"}"/>`).join("");
      }
    }
  };
  tickWidgets();
  setInterval(tickWidgets, 75);
}
wake();
