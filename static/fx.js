// Site effects, after React Bits (MIT + Commons Clause, David Haz), rewritten as plain JS / 2D canvas:
// ShapeGrid + Antigravity background, SpotlightCard glow on projects, DecryptedText on the name.
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const canvas = Object.assign(document.createElement("canvas"), { className: "bg" });
canvas.setAttribute("aria-hidden", "true");
document.body.prepend(canvas);
const ctx = canvas.getContext("2d");
let w = 0, h = 0, time = 0;
const ptr = { x: -1e4, y: -1e4, vx: 0, vy: 0, t: 0, in: false };
const clicks = []; // {x, y, t}
addEventListener("pointermove", (ev) => {
  if (ptr.in && ptr.t) {
    const el = Math.max(4, ev.timeStamp - ptr.t) / 1000;
    ptr.vx += ((ev.clientX - ptr.x) / el - ptr.vx) * 0.6; ptr.vy += ((ev.clientY - ptr.y) / el - ptr.vy) * 0.6;
  }
  Object.assign(ptr, { x: ev.clientX, y: ev.clientY, t: ev.timeStamp, in: true });
}, { passive: true });
document.addEventListener("pointerout", (ev) => { if (!ev.relatedTarget) { ptr.in = false; ptr.t = 0; } });
addEventListener("pointerdown", (ev) => {
  if (still || ev.target.closest("a, button, input")) return;
  clicks.push({ x: ev.clientX, y: ev.clientY, t: time }); if (clicks.length > 4) clicks.shift();
});
const near = (x, y, r) => (ptr.in ? smooth(1 - Math.hypot(x - ptr.x, y - ptr.y) / r) : 0);
// Strength of the click wave passing (x, y) right now: a ring expanding at 700px/s, fading by 600px.
const wave = (x, y) => {
  let s = 0;
  for (const c of clicks) {
    const front = (time - c.t) * 700, d = Math.hypot(x - c.x, y - c.y);
    if (front < 700) s = Math.max(s, Math.exp(-(((d - front) / 40) ** 2)) * (1 - front / 700));
  }
  return s;
};
const grey = (v, a = 1) => `rgba(${v},${v},${v},${a})`;

// ---- ShapeGrid: drifting outlined squares; cells under the cursor light up and leave a trail ----
function shapeGrid({ cell = 52, drift = 6, dim = 1 } = {}) {
  const heat = new Map();
  return {
    build() {},
    draw(dt) {
      const off = (time * drift) % cell;
      ctx.lineWidth = 1;
      for (let gy = -1; gy * cell < h + cell; gy++) for (let gx = -1; gx * cell < w + cell; gx++) {
        const x = gx * cell + off, y = gy * cell + off, cx = x + cell / 2, cy = y + cell / 2;
        const key = gx * 9973 + gy - Math.floor((time * drift) / cell) * 10000;
        const hit = Math.max(near(cx, cy, 130) * 0.7, wave(cx, cy) * 0.5);
        const hv = Math.max(hit, (heat.get(key) || 0) * Math.exp(-dt / 0.6)); // trail decays over ~0.6s
        if (hv > 0.005) heat.set(key, hv); else heat.delete(key);
        ctx.strokeStyle = grey(255, (0.03 + hv * 0.16) * dim);
        ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
        if (hv > 0.02) { ctx.fillStyle = grey(255, hv * 0.02 * dim); ctx.fillRect(x, y, cell, cell); }
      }
    },
  };
}

// ---- Antigravity: loose floating motes drawn toward the cursor into an uneven, drifting orbit ----
// Each mote has its own orbit radius and speed, so the gathering looks like a swarm rather than a drawn ring.
function antigravity({ count = 360, capture = 240 } = {}) {
  let ps = [];
  return {
    build() {
      ps = Array.from({ length: count }, () => {
        const hx = Math.random() * w, hy = Math.random() * h;
        return {
          hx, hy, x: hx, y: hy, vx: 0, vy: 0, phase: Math.random() * 6.28,
          slot: Math.random() * 6.2832, orbit: 45 + Math.random() * 90, spin: (Math.random() * 0.5 + 0.15) * (Math.random() < 0.5 ? -1 : 1),
          pull: 0.35 + Math.random() * 0.5,
        };
      });
    },
    draw(dt) {
      ctx.lineCap = "round"; ctx.lineWidth = 1.2;
      for (const p of ps) {
        const homeX = p.hx + Math.sin(time * 0.17 + p.phase) * 18, homeY = p.hy + Math.cos(time * 0.13 + p.phase) * 18;
        const n = near(homeX, homeY, capture) * p.pull; // never fully captured: motes only lean toward the cursor
        let tx = homeX, ty = homeY;
        if (n > 0) {
          const a = p.slot + time * p.spin, r = p.orbit + Math.sin(time * 0.7 + p.phase) * 12;
          tx = homeX + (ptr.x + Math.cos(a) * r - homeX) * n; ty = homeY + (ptr.y + Math.sin(a) * r - homeY) * n;
        }
        const pulse = wave(p.x, p.y);
        if (pulse > 0.05) { const dx = p.x - ptr.x, dy = p.y - ptr.y, d = Math.hypot(dx, dy) || 1; p.vx += (dx / d) * pulse * 500 * dt; p.vy += (dy / d) * pulse * 500 * dt; }
        p.vx += ((tx - p.x) * 14 - p.vx * 5) * dt; p.vy += ((ty - p.y) * 14 - p.vy * 5) * dt; // soft, floaty spring
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (still) { p.x = tx; p.y = ty; }
        const lit = Math.max(n, pulse * 0.6), sp = Math.hypot(p.vx, p.vy);
        const ang = sp > 1 ? Math.atan2(p.vy, p.vx) : p.phase, len = 0.6 + Math.min(3, sp * 0.02); // stretch with speed
        ctx.strokeStyle = grey(Math.round(120 + 80 * lit), 0.08 + lit * 0.35);
        ctx.beginPath(); ctx.moveTo(p.x - Math.cos(ang) * len, p.y - Math.sin(ang) * len);
        ctx.lineTo(p.x + Math.cos(ang) * len, p.y + Math.sin(ang) * len); ctx.stroke();
      }
    },
  };
}

const layers = (...ls) => ({ build: () => ls.forEach((l) => l.build()), draw: (dt) => ls.forEach((l) => l.draw(dt)) });

// Background: drifting shape grid + antigravity ring around the cursor.
const scene = layers(shapeGrid(), antigravity());
const resize = () => {
  const dpr = devicePixelRatio || 1;
  w = innerWidth; h = innerHeight; canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  scene.build();
};
addEventListener("resize", resize);
resize();
let last = performance.now();
(function loop(now) {
  const dt = Math.min(0.033, (now - last) / 1000); last = now; time += dt;
  ctx.clearRect(0, 0, w, h);
  scene.draw(dt);
  requestAnimationFrame(loop);
})(last);

// ---- Spotlight: projects get a soft light that follows the cursor (styling lives in CSS). ----
addEventListener("pointermove", (ev) => {
  for (const el of document.querySelectorAll(".project")) {
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${ev.clientX - r.left}px`);
    el.style.setProperty("--my", `${ev.clientY - r.top}px`);
  }
}, { passive: true });

// ---- Decrypted text: the name scrambles and resolves on hover. ----
for (const el of document.querySelectorAll("[data-decrypt]")) {
  const text = el.textContent, pool = "abcdefghijklmnopqrstuvwxyz0123456789";
  el.setAttribute("aria-label", text);
  let timer = 0;
  el.addEventListener("pointerenter", () => {
    if (still || timer) return;
    let step = 0;
    timer = setInterval(() => {
      step++;
      const done = Math.floor(step / 3); // reveal one character every third tick, left to right
      el.textContent = [...text].map((ch, i) => (i < done ? ch : pool[Math.floor(Math.random() * pool.length)])).join("");
      if (done >= text.length) { clearInterval(timer); timer = 0; el.textContent = text; }
    }, 40);
  });
}
