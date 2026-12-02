// Renders graph.json into every <canvas data-graph>. "preview" leaves wheel and touch to the page so it still scrolls.
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7/+esm";

const COLORS = {
  "AI-CS": "#9db896",
  "Systems-Infrastructure": "#7fa3b3",
  "DeFi-Crypto": "#c9ab72",
  "Stocks-TradFi": "#c08e70",
  "Decisions-Theses": "#a993b8",
  "College": "#8f8c84",
  "Personal": "#b88791",
};
const FALLBACK = "#6f6c66";
const data = await (await fetch("graph.json")).json();

for (const el of document.querySelectorAll("[data-legend]")) {
  el.innerHTML = Object.entries(COLORS).map(([d, c]) => `<span><i style="background:${c}"></i>${d}</span>`).join("");
}
for (const canvas of document.querySelectorAll("canvas[data-graph]")) draw(canvas, structuredClone(data));
for (const el of document.querySelectorAll("[data-graph-fallback]")) el.hidden = true;

function draw(canvas, { nodes, links }) {
  const ctx = canvas.getContext("2d");
  const full = canvas.dataset.graph === "full";
  let w = 0, h = 0, t = d3.zoomIdentity, hover = null, dragging = false;

  const near = nodes.map(() => new Set());
  for (const { source: s, target: d } of links) { near[s].add(nodes[d]); near[d].add(nodes[s]); }
  nodes.forEach((n, i) => { n.r = 2.5 + Math.sqrt(near[i].size) * 1.3; });

  const sim = d3.forceSimulation(nodes)
    .force("link", d3.forceLink(links).distance(55).strength(0.2))
    .force("charge", d3.forceManyBody().strength(-160))
    .force("collide", d3.forceCollide((n) => n.r + 4))
    .force("x", d3.forceX().strength(0.08))
    .force("y", d3.forceY().strength(0.08))
    .alphaDecay(0.04)
    .velocityDecay(0.3)
    .on("tick", render);

  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { sim.stop(); sim.tick(300); }

  new ResizeObserver(() => {
    const dpr = devicePixelRatio || 1;
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    render();
  }).observe(canvas);

  function render() {
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2 + t.x, h / 2 + t.y);
    ctx.scale(t.k, t.k);
    const lit = hover && near[hover.index];

    ctx.lineWidth = 0.6 / t.k;
    for (const l of links) {
      const on = hover && (l.source === hover || l.target === hover);
      ctx.strokeStyle = on ? "rgba(157,184,150,.9)" : lit ? "rgba(230,227,220,.03)" : "rgba(230,227,220,.12)";
      ctx.beginPath(); ctx.moveTo(l.source.x, l.source.y); ctx.lineTo(l.target.x, l.target.y); ctx.stroke();
    }
    for (const n of nodes) {
      ctx.globalAlpha = lit && n !== hover && !lit.has(n) ? 0.15 : 1;
      ctx.fillStyle = COLORS[n.domain] || FALLBACK;
      ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, 2 * Math.PI); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (hover) {
      ctx.font = `${11 / t.k}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = "#e8e4da";
      ctx.fillText(hover.title, hover.x, hover.y - hover.r - 4 / t.k);
    }
    ctx.restore();
  }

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
        dragging = true; hover = ev.subject; canvas.style.cursor = "grabbing";
      })
      // Pointer deltas in screen px, scaled into world space; works for mouse and touch alike.
      .on("drag", (ev) => { ev.subject.fx += ev.dx / t.k; ev.subject.fy += ev.dy / t.k; })
      .on("end", (ev) => {
        if (!ev.active) sim.alphaTarget(0);
        ev.subject.fx = ev.subject.fy = null;
        dragging = false; point(ev.sourceEvent);
      }))
    .call(d3.zoom().scaleExtent([0.3, 8])
      .filter((ev) => (full || (ev.type !== "wheel" && !ev.type.startsWith("touch"))) && !ev.button)
      .on("zoom", (ev) => { t = ev.transform; render(); }))
    .on("pointermove", (ev) => { if (!dragging) point(ev); })
    .on("pointerleave", () => { if (!dragging) { hover = null; canvas.style.cursor = "default"; render(); } });
}
