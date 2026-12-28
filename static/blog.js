// Mini blog: the viewer shows the guitar until a title is hovered or clicked. Clicking also puts the post in the URL
// (blog.html#<id>) so it can be shared; Back/Forward follow it. Without JS every post shows.
const posts = [...document.querySelectorAll(".post")];
const links = [...document.querySelectorAll(".blog-list a")];
const sprite = document.querySelector(".sprite");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const show = (id) => {
  for (const p of posts) p.hidden = p.id !== id;
  for (const a of links) a.ariaCurrent = a.hash.slice(1) === id ? "page" : null;
  const reading = posts.some((p) => !p.hidden);
  if (sprite.hidden === reading) return;
  sprite.hidden = reading;
  dispatchEvent(new Event("sprite:turn")); // sky.js draws the sky behind the guitar
};
for (const a of links) {
  const id = a.hash.slice(1);
  a.addEventListener("mouseenter", () => show(id));
  a.addEventListener("click", () => show(id)); // the hash may already be this post after hovering another
}
// The heading, and the nav tab for this page, close the open post and bring the guitar back.
for (const a of document.querySelectorAll('.lede a, .top nav a[aria-current]')) {
  a.addEventListener("click", (ev) => {
    if (ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    ev.preventDefault(); // nothing to load: nav.js skips handled clicks
    if (location.hash) history.pushState(null, "", location.pathname + location.search);
    show("");
  });
}
const fromHash = () => decodeURIComponent(location.hash.slice(1));
// Assigned, not added: nav.js re-runs this script on every visit.
onhashchange = () => {
  if (!sprite.isConnected) return (onhashchange = null); // the blog was swapped out
  show(fromHash());
  document.getElementById(fromHash())?.scrollIntoView({ block: "nearest" });
};
const search = document.getElementById("blog-search");
const items = [...document.querySelectorAll(".blog-list > li")];
const apply = () => {
  const q = search.value.trim().toLowerCase();
  for (const li of items) {
    const id = li.querySelector("a").hash.slice(1);
    const body = document.getElementById(id).textContent.toLowerCase();
    li.hidden = !!q && !li.textContent.toLowerCase().includes(q) && !body.includes(q);
  }
};
search.addEventListener("input", apply);
apply();
show(fromHash());

// Guitar: tools/guitar.py pre-renders the turn as text frames. The cursor's horizontal position picks the angle,
// and the sprite steps through the frames between, so it turns rather than jumps.
async function guitar() {
  const res = await fetch(new URL("guitar.txt", import.meta.url));
  if (!res.ok) return;
  const frames = (await res.text()).split("\f");
  let at = (frames.length - 1) / 2, want = at, raf = 0;
  const show = () => {
    sprite.textContent = frames[at];
    dispatchEvent(new Event("sprite:turn"));
  };
  show();
  if (still) return;
  const turn = () => {
    raf = 0;
    if (at === want || sprite.hidden) return;
    at += Math.sign(want - at);
    show();
    raf = requestAnimationFrame(turn);
  };
  const aim = (ev) => {
    if (!sprite.isConnected) return removeEventListener("pointermove", aim);
    if (ev.buttons) return; // keep the text in place while it is being selected
    want = Math.round(Math.min(1, Math.max(0, ev.clientX / innerWidth)) * (frames.length - 1));
    raf ||= requestAnimationFrame(turn);
  };
  addEventListener("pointermove", aim, { passive: true });
}
if (matchMedia("(min-width: 801px)").matches) guitar();

// Cube: a legal 3x3 solve (cross, four F2L pairs, two-look OLL, T perm) that takes 10.5s and then stays solved.
// The scramble is the solution undone from a solved cube, so every state in between is reachable by turning faces.
const SOLVE_MS = 10500;
const SOLUTION = `F' R D2 L' B D'  U R U' R' U R U' R'  U' L' U L U' L' U L  U R' U R U' R' U' R  U2 L U' L' U L U L'
  F R U R' U' F'  U R U R' U R U2 R'  U' R U R' U' R' F R2 U' R' U' R U R' F' U`.trim().split(/\s+/);
const FACES = { U: [0, 1, 0], D: [0, -1, 0], R: [1, 0, 0], L: [-1, 0, 0], F: [0, 0, 1], B: [0, 0, -1] };
const COLORS = { U: "var(--accent)", D: "color-mix(in srgb, var(--accent) 45%, #000)", F: "#f4f4f2", B: "#a9a9b0", R: "#6c6c74", L: "#38383e" };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// Clockwise quarter turn about the outward axis n: n(n·v) - n×v.
const rotate = (v, n) => {
  const d = dot(n, v);
  return [n[0] * d - (n[1] * v[2] - n[2] * v[1]), n[1] * d - (n[2] * v[0] - n[0] * v[2]), n[2] * d - (n[0] * v[1] - n[1] * v[0])];
};
const quarterTurns = (move) => (move[1] === "2" ? 2 : move[1] === "'" ? 3 : 1);

function cube(host) {
  const stickers = [];
  for (const [face, n] of Object.entries(FACES)) {
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const axis = n.findIndex(Boolean), at = [a, b];
      stickers.push({ face, n, p: [0, 1, 2].map((i) => (i === axis ? n[i] : at.pop())) });
    }
  }
  const turn = (face, times) => {
    const axis = FACES[face];
    for (const s of stickers) if (dot(s.p, axis) === 1) {
      for (let i = 0; i < times; i++) { s.p = rotate(s.p, axis); s.n = rotate(s.n, axis); }
    }
  };
  // Isometric view of the top, front and right faces.
  const project = ([x, y, z]) => `${((x - z) * 0.866).toFixed(2)} ${((x + z) * 0.5 - y).toFixed(2)}`;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "rubik-mini");
  svg.setAttribute("viewBox", "-5.4 -6.1 10.8 12.2");
  svg.setAttribute("aria-hidden", "true");
  const draw = () => {
    svg.innerHTML = stickers.filter((s) => s.n[0] + s.n[1] + s.n[2] > 0).map((s) => {
      const axis = s.n.findIndex(Boolean), [i, j] = [0, 1, 2].filter((k) => k !== axis);
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
        const c = s.p.map((v, k) => (k === axis ? v * 3 : v * 2));
        c[i] += a * 0.84; c[j] += b * 0.84;
        return project(c);
      });
      return `<path d="M${corners.join("L")}Z" fill="${COLORS[s.face]}"/>`;
    }).join("");
  };
  if (!still) {
    for (const m of [...SOLUTION].reverse()) turn(m[0], 4 - quarterTurns(m));
    const start = performance.now();
    let done = 0;
    const play = () => {
      if (!svg.isConnected) return;
      const due = Math.min(SOLUTION.length, Math.floor((performance.now() - start) / SOLVE_MS * SOLUTION.length));
      for (; done < due; done++) turn(SOLUTION[done][0], quarterTurns(SOLUTION[done]));
      draw();
      if (done < SOLUTION.length) setTimeout(play, start + (done + 1) * SOLVE_MS / SOLUTION.length - performance.now());
    };
    setTimeout(play);
  }
  draw();
  host.append(svg);
}
const solveLine = [...document.querySelectorAll(".blog-head p")].find((p) => p.textContent.includes("10.5s"));
if (solveLine) cube(solveLine);
