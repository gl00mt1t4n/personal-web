// Renders graph.json on the full graph page.
// Only the d3 modules used here, at the versions d3@7 resolves to, fetched in parallel with graph.json.
const [data, ...d3modules] = await Promise.all([
  fetch("graph.json").then((r) => r.json()),
  ...["d3-force@3.0.1", "d3-zoom@3.0.1", "d3-selection@3.0.1", "d3-drag@3.0.1"].map((m) => import(`https://cdn.jsdelivr.net/npm/${m}/+esm`)),
]);
const d3 = Object.assign({}, ...d3modules);

const COLORS = {
  "AI-CS": "#4fd1a5",
  "Systems-Infrastructure": "#5aa9ff",
  "DeFi-Crypto": "#ffb547",
  "Stocks-TradFi": "#ff7a59",
  "Decisions-Theses": "#b48cff",
  "College": "#9aa4b2",
  "Personal": "#ff6fae",
};
const SHORT = { "AI-CS": "AI / CS", "Systems-Infrastructure": "Systems", "DeFi-Crypto": "DeFi", "Stocks-TradFi": "TradFi", "Decisions-Theses": "Theses", "College": "College", "Personal": "Personal" };
const FALLBACK = "#6f6c66";

for (const el of document.querySelectorAll("[data-legend]")) {
  el.innerHTML = Object.entries(COLORS).map(([d, c]) => `<span><i style="background:${c}"></i>${d}</span>`).join("");
}
for (const canvas of document.querySelectorAll("canvas[data-graph]")) draw(canvas, data);
for (const el of document.querySelectorAll("[data-graph-fallback]")) el.hidden = true;

function draw(canvas, { nodes, links }) {
  const ctx = canvas.getContext("2d");
  let w = 0, h = 0, t = d3.zoomIdentity, hover = null, dragging = false, dirty = true, frosted = false;

  const near = nodes.map(() => new Set());
  for (const { source: s, target: d } of links) { near[s].add(nodes[d]); near[d].add(nodes[s]); }
  nodes.forEach((n, i) => { n.r = 5 + Math.sqrt(near[i].size) * 2; n.deg = near[i].size; });
  // Always-on labels: the 2 best-connected notes per domain. Guide chapters are skipped; they crowd one island.
  const hubs = new Set();
  for (const dm of Object.keys(COLORS)) {
    nodes.filter((n) => n.domain === dm && !/^Nibble \d/.test(n.title)).sort((a, b) => b.deg - a.deg).slice(0, 2).forEach((n) => hubs.add(n));
  }

  const domains = Object.keys(COLORS), lane = {};
  domains.forEach((dm, i) => { lane[dm] = (i - (domains.length - 1) / 2) * 140; });
  const sim = d3.forceSimulation(nodes)
    .force("link", d3.forceLink(links).distance(55).strength(0.2))
    .force("charge", d3.forceManyBody().strength(-160))
    .force("collide", d3.forceCollide((n) => n.r + 5))
    // Each domain gets its own column, so the graph reads as islands laid out wide like the screen.
    .force("x", d3.forceX((n) => lane[n.domain] ?? 0).strength(0.07))
    .force("y", d3.forceY().strength(0.12))
    .alphaDecay(0.04)
    .velocityDecay(0.3)
    .on("tick", () => { dirty = true; });

  // Glass shows the live Life background under each node, so redraw whenever that background has squares, not just on sim ticks.
  const bg = document.querySelector("canvas.bg");
  const frost = document.createElement("canvas"), fctx = frost.getContext("2d");
  // Until the user zooms or drags, ease the view toward fitting every node on screen.
  let userView = false;
  const fit = () => {
    if (userView || !w || !h) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of nodes) { x0 = Math.min(x0, n.x - n.r); y0 = Math.min(y0, n.y - n.r); x1 = Math.max(x1, n.x + n.r); y1 = Math.max(y1, n.y + n.r); }
    y0 -= 30; // room for island captions and hub labels
    const k = Math.min(2, 0.9 * Math.min(w / (x1 - x0), h / (y1 - y0)));
    const tx = -(x0 + x1) / 2 * k, ty = -(y0 + y1) / 2 * k, a = 0.15;
    const next = d3.zoomIdentity.translate(t.x + (tx - t.x) * a, t.y + (ty - t.y) * a).scale(t.k + (k - t.k) * a);
    if (next.k !== t.k || next.x !== t.x || next.y !== t.y) d3.select(canvas).call(zoom.transform, next); // skip once converged
  };
  // Redraw only when something changed. Stop once nav.js swaps this page out; otherwise every visit to the graph would stack another loop.
  (function loop() { if (!canvas.isConnected) { sim.stop(); return; } fit(); if (dirty || frosted || bg?.painted) render(); requestAnimationFrame(loop); })();

  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { sim.stop(); sim.tick(300); dirty = true; }

  new ResizeObserver(() => {
    const dpr = devicePixelRatio || 1;
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    render();
  }).observe(canvas);

  function render() {
    dirty = false;
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2 + t.x, h / 2 + t.y);
    ctx.scale(t.k, t.k);
    const lit = hover && near[hover.index];

    // Links inside one island take its colour; bridges between islands stay neutral.
    ctx.lineWidth = 0.7 / t.k;
    for (const l of links) {
      const on = hover && (l.source === hover || l.target === hover);
      const same = l.source.domain === l.target.domain && COLORS[l.source.domain];
      ctx.strokeStyle = on ? (COLORS[hover.domain] || "#fff") + "e6" : lit ? "rgba(230,227,220,.03)" : same ? same + "40" : "rgba(230,227,220,.10)";
      ctx.beginPath(); ctx.moveTo(l.source.x, l.source.y); ctx.lineTo(l.target.x, l.target.y); ctx.stroke();
    }
    // Island captions, faint, at each domain's centroid.
    const cent = {};
    for (const n of nodes) { const c = (cent[n.domain] ||= { x: 0, y: 0, k: 0, top: Infinity }); c.x += n.x; c.y += n.y; c.k++; c.top = Math.min(c.top, n.y - n.r); }
    ctx.textAlign = "center";
    ctx.font = `600 ${15 / t.k}px system-ui, sans-serif`;
    for (const [dm, c] of Object.entries(cent)) {
      if (c.k < 3 || !COLORS[dm]) continue;
      ctx.fillStyle = COLORS[dm] + (lit ? "33" : "aa");
      ctx.fillText(SHORT[dm] || dm, c.x / c.k, c.top - 14 / t.k);
    }
    // Frosted glass: one blurred copy of the background, clipped to every node at once (cheap), then tint, rim, highlight.
    // Skipped while fx.js has nothing painted: blurring a blank canvas draws nothing.
    const dpr = devicePixelRatio || 1, box = canvas.getBoundingClientRect();
    frosted = !!bg?.painted;
    if (frosted) {
      if (frost.width !== canvas.width || frost.height !== canvas.height) { frost.width = canvas.width; frost.height = canvas.height; }
      fctx.filter = `blur(${6 * dpr}px)`;
      fctx.clearRect(0, 0, frost.width, frost.height);
      fctx.drawImage(bg, box.left * dpr, box.top * dpr, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.beginPath();
      for (const n of nodes) { ctx.moveTo(n.x + n.r, n.y); ctx.arc(n.x, n.y, n.r, 0, 2 * Math.PI); }
      ctx.clip();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(frost, 0, 0);
      ctx.restore();
    }
    for (const n of nodes) {
      const dim = lit && n !== hover && !lit.has(n);
      ctx.globalAlpha = dim ? 0.15 : 1;
      const c = COLORS[n.domain] || FALLBACK;
      // Halo: brighter for hubs and the hovered neighbourhood.
      const glow = n === hover ? 2.6 : hubs.has(n) || (lit && lit.has(n)) ? 1.9 : 1.4;
      const hg = ctx.createRadialGradient(n.x, n.y, n.r * .8, n.x, n.y, n.r * glow);
      hg.addColorStop(0, c + (n === hover ? "66" : "33"));
      hg.addColorStop(1, c + "00");
      ctx.fillStyle = hg;
      ctx.beginPath(); ctx.arc(n.x, n.y, n.r * glow, 0, 2 * Math.PI); ctx.fill();
      const g = ctx.createRadialGradient(n.x - n.r * .35, n.y - n.r * .4, n.r * .1, n.x, n.y, n.r);
      g.addColorStop(0, "rgba(255,255,255,.35)");
      g.addColorStop(.45, c + "66");
      g.addColorStop(1, c + "aa");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, 2 * Math.PI); ctx.fill();
      ctx.lineWidth = 1 / t.k;
      ctx.strokeStyle = c + "cc";
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Labels: hubs always; on hover, the note and its neighbours.
    ctx.font = `${11 / t.k}px system-ui, sans-serif`;
    for (const n of nodes) {
      const show = n === hover || (lit ? lit.has(n) : hubs.has(n));
      if (!show) continue;
      ctx.fillStyle = n === hover ? "#ffffff" : "rgba(232,228,218,.8)";
      ctx.fillText(n.title, n.x, n.y - n.r - 5 / t.k);
    }
    ctx.restore();
  }

  // Dragged nodes paint the Life background (fx.js listens); positions are sent in viewport px.
  const trail = (n, end = false) => {
    const box = canvas.getBoundingClientRect();
    dispatchEvent(new CustomEvent("fx:trail", { detail: { x: box.left + w / 2 + t.x + n.x * t.k, y: box.top + h / 2 + t.y + n.y * t.k, end } }));
  };
  const zoom = d3.zoom().scaleExtent([0.3, 8])
    .filter((ev) => !ev.button)
    .on("zoom", (ev) => { t = ev.transform; dirty = true; if (ev.sourceEvent) userView = true; });
  const world = ([px, py]) => [(px - w / 2 - t.x) / t.k, (py - h / 2 - t.y) / t.k];
  // Hit target: at least 10 CSS px on screen at any zoom, or the drawn node when that is bigger.
  const find = (p) => {
    const [x, y] = world(p);
    const n = sim.find(x, y);
    return n && Math.hypot(n.x - x, n.y - y) <= Math.max(10 / t.k, n.r) ? n : null;
  };
  const point = (ev) => {
    const n = find(d3.pointer(ev, canvas));
    if (n !== hover) { hover = n; render(); }
    canvas.style.cursor = n ? "grab" : "default";
  };

  d3.select(canvas)
    .call(d3.drag().container(canvas)
      .subject((ev) => find([ev.x, ev.y]))
      .on("start", (ev) => {
        if (!ev.active) sim.alphaTarget(0.3).restart();
        ev.subject.fx = ev.subject.x; ev.subject.fy = ev.subject.y;
        dragging = true; userView = true; hover = ev.subject; canvas.style.cursor = "grabbing"; trail(ev.subject);
      })
      // Pointer deltas in screen px, scaled into world space; works for mouse and touch alike.
      .on("drag", (ev) => { ev.subject.fx += ev.dx / t.k; ev.subject.fy += ev.dy / t.k; trail(ev.subject); })
      .on("end", (ev) => {
        if (!ev.active) sim.alphaTarget(0);
        ev.subject.fx = ev.subject.fy = null;
        dragging = false; trail(ev.subject, true); point(ev.sourceEvent);
      }))
    .call(zoom)
    .on("pointermove", (ev) => { if (!dragging) point(ev); })
    .on("pointerleave", () => { if (!dragging) { hover = null; canvas.style.cursor = "default"; render(); } });
}
