// Seamless page switching: internal links swap the page content in place instead of reloading,
// so the Life canvas (fx.js) keeps running untouched. Anything unexpected falls back to a normal load.
// ponytail: scroll position is not restored on Back/Forward; add history.state scroll if it matters.
const ALWAYS_LOADED = new Set(["fx.js", "nav.js"]);
let visit = 0, path = location.pathname;

async function go(url, push) {
  let doc;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.status);
    doc = new DOMParser().parseFromString(await res.text(), "text/html");
  } catch {
    location.href = url;
    return;
  }
  if (push) history.pushState(null, "", url);
  path = url.pathname;
  document.title = doc.title;
  document.body.className = doc.body.className;
  for (const el of [...document.body.children]) if (!el.matches("canvas.bg")) el.remove();
  for (const el of [...doc.body.children]) if (el.tagName !== "SCRIPT") document.body.append(document.adoptNode(el));
  // Page-specific scripts (directory.js, graph.js) are modules; a fresh query string makes them run again.
  visit++;
  for (const s of doc.querySelectorAll("script[src]")) {
    const src = new URL(s.getAttribute("src"), url);
    if (ALWAYS_LOADED.has(src.pathname.split("/").pop())) continue;
    src.searchParams.set("visit", visit);
    import(src.href);
  }
  const target = url.hash && document.getElementById(decodeURIComponent(url.hash.slice(1)));
  if (target) target.scrollIntoView();
  else scrollTo(0, 0);
}

document.addEventListener("click", (ev) => {
  const a = ev.target.closest("a[href]");
  if (!a || ev.defaultPrevented || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
  if (a.target || a.hasAttribute("download")) return;
  const url = new URL(a.href);
  if (url.origin !== location.origin || !/(\.html|\/)$/.test(url.pathname)) return;
  if (url.pathname === location.pathname && url.hash) return; // same-page anchor: the browser scrolls
  ev.preventDefault();
  go(url, true);
});

addEventListener("popstate", () => {
  if (location.pathname === path) return; // hash-only history step
  go(new URL(location.href), false);
});
