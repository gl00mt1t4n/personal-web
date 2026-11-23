#!/usr/bin/env python3
"""Build the static site into dist/.

Usage: python build.py [VAULT_PATH]   (default ../gl00m-agent-brain)

Pages come from site.json; graph.json comes from the Obsidian vault, reusing the
vault validator's parsers. Only note titles, domains, and links are exported.
"""

import html
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
VAULT = Path(sys.argv[1]).expanduser().resolve() if len(sys.argv) > 1 else ROOT.parent / "gl00m-agent-brain"
sys.path.insert(0, str(VAULT / "scripts"))
from validate_vault import is_external, is_template_file, note_aliases, parse_frontmatter, wikilinks  # noqa: E402

e = html.escape
site = json.loads((ROOT / "site.json").read_text())
NAV = [("Home", "index.html"), ("Projects", "projects.html"), ("Graph", "graph.html"), ("About", "about.html")]


def build_graph() -> dict:
    notes = []
    for path in sorted(VAULT.rglob("*.md")):
        rel = path.relative_to(VAULT)
        if is_external(rel) or is_template_file(rel):
            continue
        text = path.read_text(encoding="utf-8")
        notes.append((path, rel, text, parse_frontmatter(text) or {}))
    index = {}
    for i, (path, rel, text, data) in enumerate(notes):
        for alias in note_aliases(path, rel, text, data):
            index[alias] = i
    links = set()
    for i, (_, _, text, _) in enumerate(notes):
        for target in wikilinks(text):
            j = index.get(target.split("#", 1)[0].strip())
            if j is not None and j != i:
                links.add((min(i, j), max(i, j)))
    return {
        "nodes": [{"title": rel.stem, "domain": data.get("domain", "")} for _, rel, _, data in notes],
        "links": [{"source": s, "target": t} for s, t in sorted(links)],
    }


def page(title: str, current: str, body: str, graph: bool = False) -> str:
    nav = "".join(
        f'<a href="{href}"{" aria-current=page" if href == current else ""}>{label}</a>' for label, href in NAV
    )
    script = '<script type="module" src="graph.js"></script>' if graph else ""
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=Newsreader:opsz,wght@6..72,400;6..72,500;6..72,600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="style.css">
</head>
<body>
<header class="top"><a class="brand" href="index.html">{e(site["name"])}</a><nav>{nav}</nav></header>
<main>{body}</main>
<footer class="mono">© {e(site["name"])} 2026</footer>
{script}
</body>
</html>
"""


def links_html(links: dict) -> str:
    return "".join(f'<a href="{e(url)}">{e(label)} ↗</a>' for label, url in links.items())


def card(p: dict) -> str:
    metric = f'<p class="metric mono">{e(p["metric"])}</p>' if p.get("metric") else ""
    return f"""<article class="card">
<header><h3>{e(p["name"])}</h3><span class="mono muted">{p["year"]} · {e(p["status"])}</span></header>
<p>{e(p["blurb"])}</p>{metric}
<p class="mono muted stack">{" · ".join(map(e, p["stack"]))}</p>
<div class="links">{links_html(p["links"])}</div>
</article>"""


def row(p: dict) -> str:
    return f"""<li class="row">
<span class="mono muted">{p["year"]}</span>
<div><h3>{e(p["name"])} <span class="mono muted status">{e(p["status"])}</span></h3><p>{e(p["blurb"])}</p>
<div class="links">{links_html(p["links"])}</div></div>
<span class="mono muted stack">{" · ".join(map(e, p["stack"]))}</span>
</li>"""


def graph_stats(g: dict) -> str:
    return f'{len(g["nodes"])} notes · {len(g["links"])} links'


def main() -> None:
    shutil.rmtree(DIST, ignore_errors=True)
    shutil.copytree(ROOT / "static", DIST)
    graph = build_graph()
    (DIST / "graph.json").write_text(json.dumps(graph, separators=(",", ":")))

    projects = sorted(site["projects"], key=lambda p: p["year"], reverse=True)
    featured = [p for p in projects if p["featured"]]

    home = f"""
<section class="hero">
<h1>{e(site["name"])}</h1>
<p class="pitch">{e(site["pitch"])}</p>
<div class="links">{links_html(site["links"])}</div>
</section>
<section>
<h2 class="label mono">projects</h2>
<div class="grid">{"".join(map(card, featured))}</div>
<a class="more mono" href="projects.html">all {len(projects)} →</a>
</section>
<section>
<h2 class="label mono">notes</h2>
<p class="muted">My Obsidian vault as a graph. {graph_stats(graph)}.</p>
<canvas class="graph preview" data-graph="preview" aria-label="Knowledge graph preview"></canvas>
<a class="more mono" href="graph.html">full graph →</a>
</section>"""

    projects_page = f"""
<section>
<h1>Projects</h1>
<p class="muted">Newest first.</p>
<ol class="rows">{"".join(map(row, projects))}</ol>
</section>"""

    graph_page = f"""
<section class="graph-page">
<h1>Knowledge graph</h1>
<p class="muted">{graph_stats(graph)}. Drag, scroll to zoom, hover a note to see what it links to.</p>
<div data-legend class="legend mono"></div>
<canvas class="graph full" data-graph="full" aria-label="Interactive knowledge graph"></canvas>
</section>"""

    interests = "".join(
        f'<li><h3>{e(i["name"])}</h3>{f"<p>{e(i["line"])}</p>" if i["line"] else ""}</li>' for i in site["interests"]
    )
    about = f"""
<section class="prose">
<h1>About</h1>
{"".join(f"<p>{e(par)}</p>" for par in site["about"])}
<h2 class="label mono">Outside of code</h2>
<ul class="interests">{interests}</ul>
</section>"""

    name = site["name"]
    (DIST / "index.html").write_text(page(name, "index.html", home, graph=True))
    (DIST / "projects.html").write_text(page(f"Projects · {name}", "projects.html", projects_page))
    (DIST / "graph.html").write_text(page(f"Graph · {name}", "graph.html", graph_page, graph=True))
    (DIST / "about.html").write_text(page(f"About · {name}", "about.html", about))
    print(f"built {DIST} ({graph_stats(graph)})")


if __name__ == "__main__":
    main()
