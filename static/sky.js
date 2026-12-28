// Header sky: the stars over Purdue right now, drawn in 2px dithered pixels, centred on the brightest one that is up.
// Drawn once per page, not animated. nav.js keeps this canvas across page swaps and sends "page:swap";
// blog.js sends "sprite:turn" when the guitar changes angle.
const LAT = 40.4237 * Math.PI / 180, LON = -86.9212;
const PX = 2; // screen pixels per art pixel
const DEG = 4; // art pixels per degree of sky
const INK = { bright: 214, faint: 104, cloudLit: 150, cloud: 58 };
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

const canvas = Object.assign(document.createElement("canvas"), { className: "sky" });
canvas.setAttribute("aria-hidden", "true");
document.body.prepend(canvas);
const ctx = canvas.getContext("2d");

const BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];
const threshold = (x, y) => (BAYER[(y & 7) * 8 + (x & 7)] + 0.5) / 64;
const random = (seed) => () => { // mulberry32: the same clouds and glow on every visit
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Stars above the horizon as offsets in degrees from the brightest of them (right, up), which comes first at 0, 0.
// stars.json is sorted by brightness.
function starsUp({ stars: flat, names }, now) {
  const days = now / 86400000 + 2440587.5 - 2451545;
  const sidereal = 280.46061837 + 360.98564736629 * days + LON;
  const up = [];
  for (let i = 0; i < flat.length; i += 3) {
    const hour = (sidereal - flat[i] / 100) * Math.PI / 180, dec = flat[i + 1] / 100 * Math.PI / 180;
    const v = [ // east, north, up
      -Math.cos(dec) * Math.sin(hour),
      Math.sin(dec) * Math.cos(LAT) - Math.cos(dec) * Math.sin(LAT) * Math.cos(hour),
      Math.sin(dec) * Math.sin(LAT) + Math.cos(dec) * Math.cos(LAT) * Math.cos(hour),
    ];
    if (v[2] > 0) up.push({ v, mag: flat[i + 2] / 100, name: names[i / 3] });
  }
  const [e, n, u] = up[0].v, flatLen = Math.hypot(e, n) || 1e-9;
  const right = [n / flatLen, -e / flatLen, 0], above = [-u * e / flatLen, -u * n / flatLen, flatLen];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return up.map(({ v, mag, name }, i) => {
    if (i === 0) return { mag, name, x: 0, y: 0 };
    const angle = Math.acos(Math.min(1, dot(v, up[0].v))), k = angle * 180 / Math.PI / Math.sin(angle);
    return { mag, name, x: dot(v, right) * k, y: dot(v, above) * k };
  });
}

// One greyscale picture, `put` keeping the brighter value.
function picture(w, h) {
  const grey = new Uint8ClampedArray(w * h);
  return {
    w, h, grey,
    put(x, y, v) { if (x >= 0 && y >= 0 && x < w && y < h && grey[y * w + x] < v) grey[y * w + x] = v; },
    image() {
      const im = new ImageData(w, h);
      for (let i = 0; i < grey.length; i++) if (grey[i]) { im.data.fill(grey[i], i * 4, i * 4 + 3); im.data[i * 4 + 3] = 255; }
      return im;
    },
  };
}

function drawStars(pic, stars, cx, cy) {
  for (const { mag, x: dx, y: dy } of stars.slice(1)) { // the first is the big star
    const x = Math.round(cx + dx * DEG), y = Math.round(cy - dy * DEG), arm = mag < 1.3 ? 3 : mag < 2.2 ? 2 : mag < 3.1 ? 1 : 0;
    if (x < -3 || y < -3 || x > pic.w + 3 || y > pic.h + 3) continue;
    pic.put(x, y, mag < 3.8 ? INK.bright : INK.faint);
    for (let d = 1; d <= arm; d++) for (const [a, b] of [[d, 0], [-d, 0], [0, d], [0, -d]]) pic.put(x + a, y + b, d === arm ? INK.faint : INK.bright);
  }
}

function drawBurst(pic, cx, cy, size) {
  if (size <= 0) return;
  const rnd = random(3), reach = Math.ceil(46 * size);
  for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) {
    const r = Math.hypot(x, y) / size, noise = rnd();
    if (r < 4.5 || 1.1 * Math.exp(-r / 9) > 0.12 + noise * 0.88) pic.put(cx + x, cy + y, r < 14 ? 244 : INK.bright);
  }
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8, long = i % 8 === 0 ? 92 : i % 4 === 0 ? 50 : i % 2 === 0 ? 34 : 22, len = long * size;
    for (let t = 0; t < len; t++) {
      const f = t / len, solid = i % 4 === 0 && f < 0.7;
      if (solid || t % 3 === 0) pic.put(Math.round(cx + Math.cos(a) * t), Math.round(cy + Math.sin(a) * t), f < 0.45 ? 244 : f < 0.75 ? INK.bright : INK.faint);
    }
  }
}

// A bank of overlapping round puffs, lit from the upper right, two greys dithered together.
function drawClouds(pic, x0, x1, top, count, seed) {
  const rnd = random(seed), base = pic.h + 3, puffs = [];
  for (let i = 0; i < count; i++) {
    const u = rnd(), low = rnd();
    puffs.push([x0 + (x1 - x0) * u, base - (base - top) * Math.sin(Math.PI * u) ** 0.8 * (1 - low), 3.5 + 10 * (0.35 + 0.65 * low) * (0.6 + 0.4 * rnd())]);
  }
  puffs.sort((a, b) => a[1] - b[1]);
  for (const [cx, cy, r] of puffs) {
    for (let y = Math.max(0, Math.floor(cy - r - 1)); y <= Math.min(pic.h - 1, cy + r + 1); y++) {
      for (let x = Math.max(0, Math.floor(cx - r - 1)); x <= Math.min(pic.w - 1, cx + r + 1); x++) {
        const dx = (x - cx) / r, dy = (y - cy) / r, d = Math.hypot(dx, dy) + Math.sin(x * 1.3 + y * 0.7) * Math.cos(y * 1.1) * 0.12;
        if (d >= 1) continue;
        const light = dx * 0.42 - dy * 0.72 + Math.sqrt(1 - Math.min(1, d * d)) * 0.42;
        pic.grey[y * pic.w + x] = light > 0.86 + 0.3 * (threshold(x, y) - 0.5) ? INK.cloudLit : INK.cloud;
      }
    }
  }
}

function show(target, c, pic) {
  target.width = pic.w; target.height = pic.h; // art pixels; CSS scales them up without smoothing
  target.style.width = `${pic.w * PX}px`; target.style.height = `${pic.h * PX}px`;
  c.putImageData(pic.image(), 0, 0);
}
function cut(c, r, pad) {
  const x = Math.floor((r.left - pad) / PX), y = Math.floor((r.top - 1) / PX);
  c.clearRect(x, y, Math.ceil((r.right + pad) / PX) - x, Math.ceil((r.bottom + 1) / PX) - y);
}

const catalogue = await fetch(new URL("stars.json", import.meta.url)).then((r) => r.json());
let stars = starsUp(catalogue, Date.now());

function header(burst = 1) {
  const horizon = document.getElementById("horizon");
  if (!horizon) return;
  const shift = scrollY, wide = innerWidth > 800;
  const height = horizon.getBoundingClientRect().top + shift;
  const pic = picture(Math.ceil(document.documentElement.clientWidth / PX), Math.round(height / PX));
  const brand = document.querySelector(".brand").getBoundingClientRect();
  const cx = Math.round((wide ? innerWidth * 0.655 : innerWidth - 56) / PX), cy = Math.round((brand.top + shift + brand.height * (wide ? 0.62 : 0.5)) / PX);
  drawStars(pic, stars, cx, cy);
  drawBurst(pic, cx, cy, (wide ? 0.56 : 0.34) * burst);
  if (wide) {
    drawClouds(pic, pic.w * 0.39, pic.w * 0.51, pic.h - 6, 16, 8);
    drawClouds(pic, pic.w - 138, pic.w - 20, pic.h - 21, 34, 3);
  }
  show(canvas, ctx, pic);
  const range = document.createRange(), cuts = [];
  for (const el of document.querySelectorAll(".top a, .lede h1, .lede p, .eggs")) {
    range.selectNodeContents(el);
    for (const r of range.getClientRects()) {
      const box = new DOMRect(r.left - 6, r.top + shift, r.width + 12, r.height);
      cut(ctx, box, 0);
      cuts.push(box);
    }
  }
  if (burst > 0) cuts.push(labelBigStar((cx + 0.5) * PX, (cy + 0.5) * PX, wide)); else lead.remove();
  // What can be pointed at: stars that are actually showing, not behind a cloud, a label or cut away for text.
  // Unnamed ones count too, so that pointing at one never names its neighbour.
  showing = stars.slice(1).map(({ name, x, y }) => ({ name, x: Math.round(cx + x * DEG), y: Math.round(cy - y * DEG) }))
    .filter((s) => s.x >= 0 && s.y >= 0 && s.x < pic.w && s.y < pic.h)
    .filter((s) => ![INK.cloudLit, INK.cloud].includes(pic.grey[s.y * pic.w + s.x]))
    .map((s) => ({ ...s, x: (s.x + 0.5) * PX, y: (s.y + 0.5) * PX }))
    .filter((s) => !cuts.some((c) => s.x > c.left && s.x < c.right && s.y > c.top && s.y < c.bottom));
  label.hidden = true;
}

// The big star is always labelled. Returns the label's box on the page.
const lead = Object.assign(document.createElement("div"), { className: "star-name star-lead" });
function labelBigStar(x, y, wide) {
  const { name } = stars[0];
  if (!lead.isConnected) document.body.append(lead); // page swaps clear it
  lead.textContent = wide ? `${name}, over Purdue now` : name;
  const nav = document.querySelector(".top nav").getBoundingClientRect().left;
  if (wide && x + 18 + lead.offsetWidth > nav - 14) lead.textContent = name;
  const left = wide ? x + 18 : x - 18 - lead.offsetWidth, top = y + 10;
  lead.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  return new DOMRect(left, top, lead.offsetWidth, lead.offsetHeight);
}

// Pointing at another star shows its name beside it. The label ignores the mouse, and links and buttons always win.
const label = Object.assign(document.createElement("div"), { className: "star-name", hidden: true });
let showing = [];
function point(ev) {
  const px = ev.pageX, py = ev.pageY;
  let best = null, near = Infinity;
  if (py < canvas.offsetHeight + 14 && !ev.target.closest?.("a, button, input, .intro-tag")) {
    for (const s of showing) {
      const d = Math.hypot(s.x - px, s.y - py);
      if (d < 14 && d < near) { near = d; best = s; }
    }
  }
  if (!best?.name) { label.hidden = true; return; }
  if (!label.isConnected) document.body.append(label); // page swaps clear it
  label.hidden = false;
  if (label.textContent !== best.name) label.textContent = best.name;
  const gap = 10, w = label.offsetWidth, h = label.offsetHeight;
  const left = best.x + gap + w > canvas.offsetWidth - 7 ? best.x - gap - w : best.x + gap;
  const top = Math.min(best.y - h / 2, canvas.offsetHeight - h - 3);
  label.style.transform = `translate(${Math.round(left)}px, ${Math.round(Math.max(0, top))}px)`;
}
for (const type of ["pointermove", "pointerdown"]) addEventListener(type, point, { passive: true });
document.addEventListener("pointerleave", () => { label.hidden = true; });

// Behind the guitar: the same sky without its big star, kept off the drawing itself so its characters stay readable.
let backdrop = null;
function behindGuitar() {
  const sprite = document.querySelector(".sprite"), el = document.querySelector(".sprite-sky");
  if (!el || !sprite.textContent || sprite.hidden || !el.offsetParent) return;
  const box = el.parentElement.getBoundingClientRect(), w = Math.floor(box.width / PX), h = Math.floor(box.height / PX);
  if (backdrop?.w !== w || backdrop.h !== h) {
    backdrop = picture(w, h);
    const cx = Math.round(w * 0.42), cy = Math.round(h * 0.34);
    drawStars(backdrop, stars, cx, cy);
  }
  const c = el.getContext("2d");
  show(el, c, backdrop);
  const s = sprite.getBoundingClientRect(), size = parseFloat(getComputedStyle(sprite).fontSize);
  sprite.textContent.split("\n").forEach((line, y) => {
    const from = line.search(/\S/);
    if (from >= 0) cut(c, new DOMRect(s.left - box.left + from * size * 0.6, s.top - box.top + y * size, (line.length - from) * size * 0.6, size), 3);
  });
}

// 404: the star burns out while Life finishes off the digits (fx.js: a 1.2s hold, then 41 generations of 0.12s).
function burnOut() {
  const start = performance.now(), life = 1200 + 41 * 125;
  const tick = () => {
    if (!document.querySelector(".epitaph")) return;
    const left = 1 - (performance.now() - start) / life;
    header(Math.max(0, left) ** 0.6);
    if (left > 0) setTimeout(tick, 90);
  };
  tick();
}

const draw = () => {
  if (document.querySelector(".epitaph") && !still) return burnOut();
  header();
  behindGuitar();
};
await document.fonts.ready;
draw();
let queued = 0;
addEventListener("resize", () => {
  cancelAnimationFrame(queued);
  queued = requestAnimationFrame(() => { if (!document.querySelector(".epitaph")) header(); behindGuitar(); });
});
addEventListener("page:swap", () => { stars = starsUp(catalogue, Date.now()); backdrop = null; draw(); });
addEventListener("sprite:turn", behindGuitar);
document.addEventListener("visibilitychange", () => { // the sky has moved on if the tab was away for a while
  if (document.hidden || document.querySelector(".epitaph")) return;
  stars = starsUp(catalogue, Date.now()); backdrop = null; header(); behindGuitar();
});
