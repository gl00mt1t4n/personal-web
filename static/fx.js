// Site-wide wind-blown Life. C toggles colour; R rerolls the hue offset.
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const canvas = Object.assign(document.createElement("canvas"), { className: "bg" });
canvas.setAttribute("aria-hidden", "true");
document.body.prepend(canvas);
const ctx = canvas.getContext("2d");
let w = 0, h = 0, time = 0, colour = true, hueOffset = Math.random() * 360;
const ptr = { x: -1e4, y: -1e4, in: false };
let lastMove = -Infinity;
const CELL = 11; // Life grid size in CSS px; text cutouts snap to it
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
// Palette: muted when colour is on, grey when off. One opaque fill per hue, cached until C/R or a restore changes it;
// each square's alpha goes through globalAlpha instead of a fresh colour string.
let fills = [];
const fill = (hue) => (fills[hue] ??= colour ? `hsl(${(hue + hueOffset) % 360},55%,55%)` : "hsl(0,0%,63%)");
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
        ctx.globalAlpha = base * Math.round(Math.min(1, (alpha + 0.55 * m) * m * glow) * 255) / 255; ctx.fillStyle = fill(b.hue[i]); ctx.fillRect(x + 2, y + 2, S - 4, S - 4);
        canvas.painted = true;
      }
      return lit;
    },
  };
  return b;
}

// After each generation the board moves one cell downwind, so colonies drift and smear along the flow.
// With no live or fading squares and no warmth left, the board sleeps: nothing can change until the next stamp.
function windBlownLife() {
  const L = lifeBoard(CELL); let acc = 0, asleep = false;
  return {
    // Resizes keep the trail: mobile browsers resize the viewport whenever the address bar hides or shows during a scroll.
    build() { if (L.g) this.restore(this.snapshot()); else L.build(); ctx.clearRect(0, 0, w, h); },
    snapshot() {
      const cells = [];
      for (let i = 0; i < L.g.length; i++) {
        if (L.g[i] || L.heat[i] > 0.001) cells.push([i % L.cols, Math.floor(i / L.cols), L.g[i], L.age[i], L.heat[i]]);
      }
      return { cells, acc };
    },
    restore({ cells, acc: elapsed }) {
      L.build(); acc = elapsed; asleep = false;
      for (const [c, r, alive, age, heat] of cells) {
        if (c >= L.cols || r >= L.rows) continue;
        const i = r * L.cols + c;
        L.g[i] = alive; L.age[i] = age; L.heat[i] = heat; L.glow[i] = alive; L.hue[i] = Math.min(age, 30) * 9;
      }
    },
    move(x0, y0, x1, y1) {
      asleep = false;
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (L.S * 1.25)));
      for (let i = 0; i <= steps; i++) {
        const x = x0 + (x1 - x0) * i / steps, y = y0 + (y1 - y0) * i / steps;
        L.stamp(x, y, 4, L.heat, 1); L.seed(x, y);
      }
    },
    draw(dt) {
      acc += dt;
      const step = acc > 0.12 && !still;
      if (step) acc = 0;
      if (asleep) return;
      const hot = L.warm(dt);
      if (step) {
        L.step();
        const { cols, rows, g } = L, moved = new Uint8Array(g.length), age = new Uint16Array(g.length);
        for (let i = 0; i < g.length; i++) if (g[i]) {
          const c = i % cols, r = Math.floor(i / cols), a = windAngle((c + 0.5) * L.S, (r + 0.5) * L.S);
          const go = Math.random() < 0.5, nc = (c + (go ? Math.round(Math.cos(a)) : 0) + cols) % cols, nr = (r + (go ? Math.round(Math.sin(a)) : 0) + rows) % rows;
          moved[nr * cols + nc] = 1; age[nr * cols + nc] = L.age[i];
        }
        L.g = moved; L.age = age;
      }
      if (!onGraph && ptr.in && performance.now() - lastMove >= 90) L.quiet(ptr.x, ptr.y);
      // no afterimage: only live (and just-faded) squares are drawn. Warmth ≤ 0.001 is below every rule threshold and draws invisibly.
      if (!L.drawCells(0.45, dt, onGraph ? 0.5 : 1) && !hot) { L.heat.fill(0); asleep = true; }
    },
  };
}

const effect = windBlownLife();
const resize = () => {
  const dpr = devicePixelRatio || 1;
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
new MutationObserver(() => { markHoles(); onGraph = !!document.querySelector("canvas[data-graph]"); })
  .observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden", "class", "style"] });
document.fonts?.ready.then(markHoles);
addEventListener("keydown", (ev) => {
  if (ev.target.closest("input, textarea, select, [contenteditable]") || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (ev.key === "c") { colour = !colour; fills = []; }
  else if (ev.key === "r") { hueOffset = Math.random() * 360; fills = []; }
});
// Session storage survives native page navigation without changing the site's routing.
const memoryKey = "site-life-v1";
addEventListener("pagehide", () => {
  try {
    sessionStorage.setItem(memoryKey, JSON.stringify({ ...effect.snapshot(), time, colour, hueOffset }));
  } catch (error) {
    console.warn("Life trail could not be saved.", error);
  }
});
function restore() {
  try {
    const raw = sessionStorage.getItem(memoryKey);
    if (!raw) return;
    sessionStorage.removeItem(memoryKey);
    const saved = JSON.parse(raw);
    if (![saved.time, saved.hueOffset, saved.acc].every(Number.isFinite) || typeof saved.colour !== "boolean"
      || !Array.isArray(saved.cells) || !saved.cells.every(cell => Array.isArray(cell) && cell.length === 5
        && cell.every(Number.isFinite) && cell[0] >= 0 && cell[1] >= 0
        && Number.isInteger(cell[0]) && Number.isInteger(cell[1])
        && (cell[2] === 0 || cell[2] === 1) && cell[3] >= 0 && cell[4] >= 0)) return;
    effect.restore(saved);
    time = saved.time; colour = saved.colour; hueOffset = saved.hueOffset; fills = [];
    ptr.in = false; lastMove = -Infinity;
  } catch (error) {
    console.warn("Life trail could not be restored.", error);
  }
}
resize();
restore();
addEventListener("pageshow", (ev) => { if (ev.persisted) restore(); });
let last = performance.now();
(function loop(now) {
  const dt = Math.min(0.033, (now - last) / 1000); last = now;
  time += dt; effect.draw(dt);
  requestAnimationFrame(loop);
})(last);
