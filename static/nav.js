// Seamless page switching: internal links swap the page content in place instead of reloading,
// so the Life canvas (fx.js) keeps running untouched. Anything unexpected falls back to a normal load.
// ponytail: scroll position is not restored on Back/Forward; add history.state scroll if it matters.
const ALWAYS_LOADED = new Set(["fx.js", "nav.js", "sky.js"]);
const STANDALONE_PREFIXES = ["/satz"];
const isStandalone = (p) => STANDALONE_PREFIXES.some((pre) => p === pre || p.startsWith(pre + "/"));
let visit = 0, path = location.pathname;

// Pages are fetched when a link is pointed at or touched, so the click itself rarely waits on the network.
const pages = new Map();
function load(url) {
  const key = url.origin + url.pathname + url.search;
  if (!pages.has(key)) {
    const page = fetch(key).then(async (res) => {
      if (!res.ok) throw new Error(res.status);
      return { url: res.url || key, html: await res.text() };
    });
    page.catch(() => pages.delete(key));
    pages.set(key, page);
  }
  return pages.get(key);
}
const swappable = (a) => {
  if (!a || a.target || a.hasAttribute("download") || a.hasAttribute("data-no-pjax")) return null;
  const url = new URL(a.href);
  if (url.origin !== location.origin || !/(\.html|\/)$/.test(url.pathname)) return null;
  return isStandalone(url.pathname) || isStandalone(location.pathname) ? null : url;
};
for (const type of ["pointerover", "focusin", "touchstart"]) {
  document.addEventListener(type, (ev) => {
    const url = swappable(ev.target.closest?.("a[href]"));
    if (url && url.pathname !== location.pathname) load(url);
  }, { passive: true });
}

async function go(url, push) {
  let doc, finalUrl;
  try {
    const page = await load(url);
    finalUrl = new URL(page.url);
    finalUrl.hash ||= url.hash;
    doc = new DOMParser().parseFromString(page.html, "text/html");
  } catch {
    location.href = url;
    return;
  }
  if (push) history.pushState(null, "", finalUrl);
  path = finalUrl.pathname;
  document.title = doc.title;
  document.body.className = doc.body.className;
  for (const el of [...document.body.children]) if (!el.matches("canvas.bg, canvas.sky, #life-cue")) el.remove();
  for (const el of [...doc.body.children]) if (el.tagName !== "SCRIPT") document.body.append(document.adoptNode(el));
  dispatchEvent(new Event("page:swap"));
  // Page-specific scripts (directory.js, graph.js) are modules; a fresh query string makes them run again.
  visit++;
  for (const s of doc.querySelectorAll("script[src]")) {
    const src = new URL(s.getAttribute("src"), finalUrl);
    if (ALWAYS_LOADED.has(src.pathname.split("/").pop())) continue;
    src.searchParams.set("visit", visit);
    import(src.href);
  }
  const target = finalUrl.hash && document.getElementById(decodeURIComponent(finalUrl.hash.slice(1)));
  if (target) target.scrollIntoView();
  else scrollTo(0, 0);
}

document.addEventListener("click", (ev) => {
  const a = ev.target.closest("a[href]");
  if (ev.defaultPrevented || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
  const url = swappable(a);
  if (!url) return;
  if (url.pathname === location.pathname && url.hash) return; // same-page anchor: the browser scrolls
  ev.preventDefault();
  go(url, true);
});

addEventListener("pageshow", () => {
  path = location.pathname;
});

addEventListener("popstate", () => {
  if (location.pathname === path) return; // hash-only history step
  if (isStandalone(location.pathname) || isStandalone(path)) {
    location.reload();
    return;
  }
  go(new URL(location.href), false);
});
