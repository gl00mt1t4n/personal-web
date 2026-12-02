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
addEventListener("pointermove", (ev) => {
  const x = ev.clientX, y = ev.clientY;
  if (ptr.in && Math.hypot(x - ptr.x, y - ptr.y) > 1) {
    effect.move(ptr.x, ptr.y, x, y);
    lastMove = performance.now();
  }
  ptr.x = x; ptr.y = y; ptr.in = true;
}, { passive: true });
document.addEventListener("pointerout", (ev) => { if (!ev.relatedTarget) ptr.in = false; });
const near = (x, y, r) => (ptr.in && performance.now() - lastMove < 90 ? smooth(1 - Math.hypot(x - ptr.x, y - ptr.y) / r) : 0);
// Shared palette: muted when colour is on, grey when off. a = alpha, l = lightness.
const paint = (hue, a, l = 62) => (colour ? `hsla(${(hue + hueOffset) % 360},55%,${l}%,${a})` : `hsla(0,0%,${l + 8}%,${a})`);
const fade = (alpha) => { ctx.fillStyle = `rgba(0,0,0,${alpha})`; ctx.fillRect(0, 0, w, h); };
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
    S, cols: 0, rows: 0, g: null, age: null, heat: null,
    build() {
      b.cols = Math.ceil(w / S); b.rows = Math.ceil(h / S); const n = b.cols * b.rows;
      b.g = new Uint8Array(n); b.age = new Uint16Array(n); b.heat = new Float32Array(n);
    },
    stamp(x, y, rad, into, amount) {
      const c0 = Math.floor(x / S), r0 = Math.floor(y / S);
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        const c = c0 + dx, r = r0 + dy, d = Math.hypot(dx, dy) / rad; if (c < 0 || r < 0 || c >= b.cols || r >= b.rows || d > 1) continue;
        const i = r * b.cols + c; into[i] = Math.max(into[i], amount * (1 - d * d));
      }
    },
    warm(dt) {
      const k = Math.exp(-dt / (ptr.in && performance.now() - lastMove < 90 ? 1.2 : 2.0));
      for (let i = 0; i < b.heat.length; i++) b.heat[i] *= k;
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
    drawCells(alpha) {
      for (let i = 0; i < b.g.length; i++) if (b.g[i]) {
        const x = (i % b.cols) * S, y = Math.floor(i / b.cols) * S, m = Math.min(1, b.mask(i) * 1.5);
        ctx.fillStyle = paint(Math.min(b.age[i], 30) * 9, (alpha + 0.18 * m) * m, 55); ctx.fillRect(x + 2, y + 2, S - 4, S - 4);
      }
    },
  };
  return b;
}

// After each generation the board moves one cell downwind, so colonies drift and smear along the flow.
function windBlownLife() {
  const L = lifeBoard(11); let acc = 0;
  return {
    build() { L.build(); ctx.clearRect(0, 0, w, h); },
    move(x0, y0, x1, y1) {
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (L.S * 1.25)));
      for (let i = 0; i <= steps; i++) {
        const x = x0 + (x1 - x0) * i / steps, y = y0 + (y1 - y0) * i / steps;
        L.stamp(x, y, 4, L.heat, 1); L.seed(x, y);
      }
    },
    draw(dt) {
      L.warm(dt); acc += dt;
      if (acc > 0.12 && !still) {
        acc = 0; L.step();
        const { cols, rows, g } = L, moved = new Uint8Array(g.length), age = new Uint16Array(g.length);
        for (let i = 0; i < g.length; i++) if (g[i]) {
          const c = i % cols, r = Math.floor(i / cols), a = windAngle((c + 0.5) * L.S, (r + 0.5) * L.S);
          const go = Math.random() < 0.5, nc = (c + (go ? Math.round(Math.cos(a)) : 0) + cols) % cols, nr = (r + (go ? Math.round(Math.sin(a)) : 0) + rows) % rows;
          moved[nr * cols + nc] = 1; age[nr * cols + nc] = L.age[i];
        }
        L.g = moved; L.age = age;
      }
      if (ptr.in && performance.now() - lastMove >= 90) L.quiet(ptr.x, ptr.y);
      fade(0.06); L.drawCells(0.09);
    },
  };
}

const effect = windBlownLife();
const hint = Object.assign(document.createElement("p"), { className: "lab-hint" });
document.body.append(hint);
const label = () => { hint.textContent = `Wind-blown restricted Life · colour ${colour ? "on" : "off"}   (C colour · R new hue)`; };
const resize = () => {
  const dpr = devicePixelRatio || 1;
  w = innerWidth; h = innerHeight;
  canvas.width = w * dpr; canvas.height = h * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  effect.build();
};
addEventListener("resize", resize);
addEventListener("keydown", (ev) => {
  if (ev.target.closest("input, textarea, select, [contenteditable]") || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (ev.key === "c") { colour = !colour; label(); }
  else if (ev.key === "r") hueOffset = Math.random() * 360;
});
resize(); label();
let last = performance.now();
(function loop(now) {
  const dt = Math.min(0.033, (now - last) / 1000); last = now; time += dt;
  effect.draw(dt);
  requestAnimationFrame(loop);
})(last);
