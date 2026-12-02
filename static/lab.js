// Throwaway lab, not linked from the site. Keys 1–5 switch effects; C toggles colour; R rerolls the hue offset.
// Colour is never decoration: each effect derives hue from its own math (heading, phase, sign, index × golden angle…).
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const TAU = Math.PI * 2;
const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const canvas = Object.assign(document.createElement("canvas"), { className: "bg" });
document.body.prepend(canvas);
const ctx = canvas.getContext("2d");
let w = 0, h = 0, time = 0, colour = true, hueOffset = Math.random() * 360;
const ptr = { x: -1e4, y: -1e4, in: false, down: false };
const clicks = [];
addEventListener("pointermove", (ev) => Object.assign(ptr, { x: ev.clientX, y: ev.clientY, in: true }), { passive: true });
document.addEventListener("pointerout", (ev) => { if (!ev.relatedTarget) ptr.in = false; });
addEventListener("pointerdown", (ev) => { if (!ev.target.closest("a, button, input")) { ptr.down = true; clicks.push({ x: ev.clientX, y: ev.clientY, t: time }); } });
addEventListener("pointerup", () => { ptr.down = false; });
const near = (x, y, r) => (ptr.in ? smooth(1 - Math.hypot(x - ptr.x, y - ptr.y) / r) : 0);
// Shared palette: muted when colour is on, grey when off. a = alpha, l = lightness.
const paint = (hue, a, l = 62) => (colour ? `hsla(${(hue + hueOffset) % 360},55%,${l}%,${a})` : `hsla(0,0%,${l + 8}%,${a})`);
const fade = (alpha) => { ctx.fillStyle = `rgba(0,0,0,${alpha})`; ctx.fillRect(0, 0, w, h); };
const noise = (x, y, t) => Math.sin(x * 0.004 + t * 0.2) + Math.sin(y * 0.005 - t * 0.15) + Math.sin((x + y) * 0.003 + t * 0.1);

// 2 · Flow field. Particles ride a smooth noise wind; the cursor adds a vortex. Hue = flow direction.
function flow() {
  let ps = [];
  return {
    build() { ps = Array.from({ length: 1400 }, () => ({ x: Math.random() * w, y: Math.random() * h })); ctx.clearRect(0, 0, w, h); },
    draw(dt) {
      fade(0.06); ctx.lineWidth = 1;
      for (const p of ps) {
        let a = noise(p.x, p.y, time) * 1.6;
        const dx = p.x - ptr.x, dy = p.y - ptr.y, n = near(p.x, p.y, 220);
        if (n) a = a * (1 - n) + (Math.atan2(dy, dx) + Math.PI / 2) * n; // swirl around the cursor
        const nx = p.x + Math.cos(a) * 40 * dt * (1 + n * 2), ny = p.y + Math.sin(a) * 40 * dt * (1 + n * 2);
        ctx.strokeStyle = paint((a * 180) / Math.PI, 0.12 + n * 0.3);
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(nx, ny); ctx.stroke();
        p.x = nx; p.y = ny;
        if (p.x < 0 || p.y < 0 || p.x > w || p.y > h || Math.random() < 0.002) { p.x = Math.random() * w; p.y = Math.random() * h; }
      }
    },
  };
}

// ---- Life × flow combinations ----
// Shared: a Life board and the same wind as the flow field (noise + a swirl around the cursor).
const windAngle = (x, y) => {
  let a = noise(x, y, time) * 1.6;
  const n = near(x, y, 220);
  if (n) a = a * (1 - n) + (Math.atan2(y - ptr.y, x - ptr.x) + Math.PI / 2) * n;
  return a;
};
// Life lives only inside a "warm" region: a mask stamped by the cursor and by clicks that cools over a few seconds.
// Births need a warm cell, survival needs a slightly warm one, so colonies die out where you have not been recently.
function lifeBoard(S, { cool = 2.5, clickCool = 6 } = {}) {
  const b = {
    S, cols: 0, rows: 0, g: null, age: null, heat: null, hot: null,
    build() {
      b.cols = Math.ceil(w / S); b.rows = Math.ceil(h / S); const n = b.cols * b.rows;
      b.g = new Uint8Array(n); b.age = new Uint16Array(n); b.heat = new Float32Array(n); b.hot = new Float32Array(n);
    },
    stamp(x, y, rad, into, amount) {
      const c0 = Math.floor(x / S), r0 = Math.floor(y / S);
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        const c = c0 + dx, r = r0 + dy, d = Math.hypot(dx, dy) / rad; if (c < 0 || r < 0 || c >= b.cols || r >= b.rows || d > 1) continue;
        const i = r * b.cols + c; into[i] = Math.max(into[i], amount * (1 - d * d));
      }
    },
    warm(dt) {
      // Two layers: the cursor trail cools fast, click spots linger longer.
      const kc = Math.exp(-dt / cool), kk = Math.exp(-dt / clickCool);
      for (let i = 0; i < b.heat.length; i++) { b.heat[i] *= kc; b.hot[i] *= kk; }
      if (ptr.in) b.stamp(ptr.x, ptr.y, 5, b.heat, 1);
      for (const k of clicks) if (k.t > time - dt * 1.5) b.stamp(k.x, k.y, 8, b.hot, 1);
    },
    mask(i) { return Math.max(b.heat[i], b.hot[i]); },
    set(x, y) { const c = Math.floor(x / S), r = Math.floor(y / S); if (c >= 0 && r >= 0 && c < b.cols && r < b.rows) b.g[r * b.cols + c] = 1; },
    seedCursor(k = 3) { if (ptr.in) for (let i = 0; i < k; i++) b.set(ptr.x + (Math.random() - 0.5) * 5 * S, ptr.y + (Math.random() - 0.5) * 5 * S); },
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

// 1 · restricted Life: only where the cursor has been or clicked recently.
function lifeRestricted() {
  const L = lifeBoard(13); let acc = 0;
  return {
    build() { L.build(); },
    draw(dt) {
      L.warm(dt); L.seedCursor(); acc += dt; if (acc > 0.12 && !still) { acc = 0; L.step(); }
      ctx.clearRect(0, 0, w, h); L.drawCells(0.06);
    },
  };
}

// 3 · living wind, residue on cells only: restricted Life whose living cells shed particles that drift off on the wind.
// Particles leave no trails (the canvas is cleared each frame; they are short dashes that fade with age).
// Cells keep a per-cell ghost value that decays over ~4s, so only squares leave residue. (A per-cell buffer rather
// than fading the canvas: canvas fades never quite reach black and leave permanent grey marks.)
function lifeResidue() {
  const L = lifeBoard(12, { cool: 1.2, clickCool: 3 }); let acc = 0, ghost, ps = []; // warmth fades ~2x faster, so colonies die sooner
  return {
    build() { L.build(); ghost = new Float32Array(L.g.length); ps = []; },
    draw(dt) {
      L.warm(dt); if (Math.random() < 0.3) L.seedCursor(1); // ~0.3 seeds/frame
      acc += dt; if (acc > 0.18 && !still) { acc = 0; L.step(); }
      ctx.clearRect(0, 0, w, h);
      const k = Math.exp(-dt / 2); // residue ~2s
      for (let i = 0; i < L.g.length; i++) {
        if (L.g[i]) { ghost[i] = 1; if (Math.random() < 0.02 && ps.length < 600) ps.push({ x: (i % L.cols + 0.5) * L.S, y: (Math.floor(i / L.cols) + 0.5) * L.S, life: 1, hue: Math.min(L.age[i], 30) * 9 }); }
        else ghost[i] *= k;
        if (ghost[i] < 0.02) { ghost[i] = 0; continue; }
        const x = (i % L.cols) * L.S, y = Math.floor(i / L.cols) * L.S;
        if (L.g[i]) { const m = Math.min(1, L.mask(i) * 1.5); ctx.fillStyle = paint(Math.min(L.age[i], 30) * 9, 0.06 + 0.1 * m, 55); }
        else ctx.fillStyle = `rgba(200,200,200,${ghost[i] * 0.05})`;
        ctx.fillRect(x + 2, y + 2, L.S - 4, L.S - 4);
      }
      ctx.lineWidth = 1.2; ctx.lineCap = "round";
      ps = ps.filter((p) => {
        const a = windAngle(p.x, p.y), vx = Math.cos(a) * 45, vy = Math.sin(a) * 45;
        p.x += vx * dt; p.y += vy * dt; p.life -= dt * 0.6; // ~1.7s
        ctx.strokeStyle = paint(p.hue, p.life * 0.3);
        ctx.beginPath(); ctx.moveTo(p.x - vx * 0.06, p.y - vy * 0.06); ctx.lineTo(p.x, p.y); ctx.stroke(); // short dash, no trail
        return p.life > 0;
      });
    },
  };
}

// B · wind-blown Life: after each generation the board is carried one cell downwind, so colonies drift and smear along the flow.
function windBlownLife() {
  const L = lifeBoard(12); let acc = 0;
  return {
    build() { L.build(); ctx.clearRect(0, 0, w, h); },
    draw(dt) {
      L.warm(dt); L.seedCursor(); acc += dt;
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
      fade(0.18); L.drawCells(0.09);
    },
  };
}

// C · particles feed Life: wind particles deposit as they pass; where enough have passed, a cell is born and Life takes over.
function particlesFeedLife() {
  const L = lifeBoard(12); let ps = [], dep, acc = 0;
  return {
    build() { L.build(); L.g.fill(0); dep = new Float32Array(L.g.length); ps = Array.from({ length: 900 }, () => ({ x: Math.random() * w, y: Math.random() * h })); ctx.clearRect(0, 0, w, h); },
    draw(dt) {
      fade(0.08); ctx.lineWidth = 1;
      for (const p of ps) {
        const a = windAngle(p.x, p.y), nx = p.x + Math.cos(a) * 50 * dt, ny = p.y + Math.sin(a) * 50 * dt;
        ctx.strokeStyle = paint((a * 180) / Math.PI, 0.1 + near(p.x, p.y, 220) * 0.25); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(nx, ny); ctx.stroke();
        p.x = nx; p.y = ny;
        const c = Math.floor(p.x / L.S), r = Math.floor(p.y / L.S);
        if (c >= 0 && r >= 0 && c < L.cols && r < L.rows) { const i = r * L.cols + c; dep[i] += 0.02; if (dep[i] > 1 && L.mask(i) > 0.3 && Math.random() < 0.3) { L.g[i] = 1; dep[i] = 0; } }
        if (p.x < 0 || p.y < 0 || p.x > w || p.y > h || Math.random() < 0.002) { p.x = Math.random() * w; p.y = Math.random() * h; }
      }
      for (let i = 0; i < dep.length; i++) dep[i] *= 0.995;
      L.warm(dt); acc += dt; if (acc > 0.14 && !still) { acc = 0; L.step(); }
      L.drawCells(0.08);
    },
  };
}

const MODES = [["1 · Life, only where the cursor has been / clicked", lifeRestricted()], ["2 · flow field (base for the combos)", flow()],
  ["3 · living wind: particles without trails, residue on cells only", lifeResidue()], ["4 · wind-blown restricted Life", windBlownLife()],
  ["5 · flow feeds Life where the cursor warmed it", particlesFeedLife()]];
const KEYS = "12345";
let mode = 0;
const hint = Object.assign(document.createElement("p"), { className: "lab-hint" });
document.body.append(hint);
const label = () => { hint.textContent = `${MODES[mode][0]} · colour ${colour ? "on" : "off"}   (1–5 switch · C colour · R new hue)`; };
const setMode = (m) => { mode = m; MODES[m][1].build(); label(); };
const resize = () => {
  const dpr = devicePixelRatio || 1;
  w = innerWidth; h = innerHeight; canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  MODES[mode][1].build();
};
addEventListener("resize", resize);
addEventListener("keydown", (ev) => {
  const i = KEYS.indexOf(ev.key);
  if (i >= 0) setMode(i);
  else if (ev.key === "c") { colour = !colour; label(); }
  else if (ev.key === "r") hueOffset = Math.random() * 360;
});
resize(); setMode(0);
let last = performance.now();
(function loop(now) {
  const dt = Math.min(0.033, (now - last) / 1000); last = now; time += dt;
  if (clicks.length > 4) clicks.splice(0, clicks.length - 4);
  MODES[mode][1].draw(dt);
  requestAnimationFrame(loop);
})(last);
