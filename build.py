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
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
VAULT = Path(sys.argv[1]).expanduser().resolve() if len(sys.argv) > 1 else ROOT.parent / "gl00m-agent-brain"
sys.path.insert(0, str(VAULT / "scripts"))
from validate_vault import is_external, is_template_file, note_aliases, parse_frontmatter, wikilinks  # noqa: E402

e = html.escape
V = int(time.time())  # cache-buster so browsers fetch fresh CSS/JS after each build
site = json.loads((ROOT / "site.json").read_text())
NAV = [("Projects", "projects.html"), ("Graph", "graph.html"), ("About", "about.html")]
GROUPS = ("current", "archive")
FALLBACK = '<p class="fallback" data-graph-fallback>The graph needs JavaScript.</p>'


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


def page(title: str, current: str, body: str, scripts: tuple[str, ...] = ()) -> str:
    nav = "".join(
        f'<a href="{href}"{" aria-current=page" if href == current else ""}>{label}</a>' for label, href in NAV
    )
    js = "".join(f'<script type="module" src="{src}?v={V}"></script>' for src in scripts)
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<link rel="stylesheet" href="style.css?v={V}">
</head>
<body>
<header class="top"><a class="brand" href="index.html">{e(site["name"])}</a><nav aria-label="primary">{nav}</nav></header>
<main>{body}</main>
<footer>{e(site["name"])}, 2026</footer>
{js}
</body>
</html>
"""


def links_html(links: dict) -> str:
    return " ".join(f'<a href="{e(url)}">{e(label)}</a>' for label, url in links.items())


def entry(p: dict, directory: bool = False) -> str:
    """One project; directory rows also carry the filter data."""
    attrs = ""
    if directory:
        words = " ".join([p["name"], p["status"], p["blurb"], *p["stack"], *p["tags"]]).lower().split()
        attrs = (
            f' data-project-id="{e(p["id"])}" data-group="{e(p["group"])}"'
            f' data-tags="{e(" ".join(p["tags"]))}" data-search="{e(" ".join(words))}"'
        )
    metric = f'<p class="meta">{e(p["metric"])}</p>' if p.get("metric") else ""
    links = f'<p class="meta">{links_html(p["links"])}</p>' if p["links"] else ""
    return f"""<li class="project"{attrs}>
<h3>{e(p["name"])} <span class="status">{e(p["status"])}</span></h3>
<p>{e(p["blurb"])}</p>{metric}
<p class="meta">{e(", ".join(p["stack"]))}</p>{links}
</li>"""


def personal() -> str:
    me = site["personal"]
    intro = f"<p>{e(me['intro'])}</p>" if me["intro"] else ""
    belief = f"<p>{e(me['belief'])}</p>" if me["belief"] else ""
    items = "".join(f'<li><b>{e(i["name"])}</b>{f" — {e(i["line"])}" if i["line"] else ""}</li>' for i in site["interests"])
    return f'<section><h2>{e(me["heading"])}</h2>{intro}<ul class="interests">{items}</ul>{belief}</section>'


def graph_stats(g: dict) -> str:
    return f'{len(g["nodes"])} notes, {len(g["links"])} links'


def main() -> None:
    for p in site["projects"]:
        if p.get("group") not in GROUPS:
            sys.exit(f'site.json: project {p["name"]!r} needs "group": "current" or "archive"')
    shutil.rmtree(DIST, ignore_errors=True)
    shutil.copytree(ROOT / "static", DIST)
    graph = build_graph()
    (DIST / "graph.json").write_text(json.dumps(graph, separators=(",", ":")))

    projects = sorted(site["projects"], key=lambda p: p["year"], reverse=True)
    featured = [p for p in projects if p["featured"]]
    total = len(projects)
    home = f"""
<section class="intro">
<h1 data-decrypt>{e(site["name"])}</h1>
<p>{e(site["pitch"])}</p>
<p>{links_html(site["links"])}</p>
</section>
<section>
<h2>Projects</h2>
<ul class="projects">{"".join(entry(p) for p in featured)}</ul>
<p><a href="projects.html">All {total} projects →</a></p>
</section>
{personal()}"""

    tags = sorted({t for p in projects for t in p["tags"]})
    buttons = "".join(f'<button type="button" data-tag="{e(t)}" aria-pressed="false">{e(t)}</button>' for t in tags)
    groups = ""
    for g in GROUPS:
        members = [p for p in projects if p["group"] == g]
        if members:
            title = "" if g == "current" else "<h2>Archive</h2>"
            groups += f"""
<section class="group {g}" id="{g}" data-section="{g}">{title}
<ul class="projects">{"".join(entry(p, directory=True) for p in members)}</ul>
</section>"""
    directory = f"""
<section>
<h1>Projects</h1>
<div class="filters" data-filters hidden>
<input id="directory-search" type="search" placeholder="Search" aria-label="Search projects" autocomplete="off" spellcheck="false">
<div class="tagbar" role="group" aria-label="Filter by tag"><button type="button" data-tag="" aria-pressed="true">all</button>{buttons}</div>
<p class="muted" aria-live="polite"><span id="directory-count">{total}</span> of {total}</p>
</div>
</section>
<p class="muted" id="directory-empty" hidden>No projects match.</p>{groups}"""

    graph_page = f"""
<section>
<h1>Graph</h1>
<p class="muted">{graph_stats(graph)}. Hover a note to see what it links to; drag to move it, scroll to zoom.</p>
<div data-legend class="legend"></div>
<div class="panel"><canvas class="graph full" data-graph="full" aria-label="Interactive knowledge graph"></canvas>{FALLBACK}</div>
</section>"""

    about = f"""
<section>
<h1>About</h1>
{"".join(f"<p>{e(par)}</p>" for par in site["about"])}
</section>
{personal()}"""

    name = site["name"]
    (DIST / "index.html").write_text(page(name, "index.html", home, ("fx.js",)))
    (DIST / "projects.html").write_text(page(f"Projects · {name}", "projects.html", directory, ("directory.js", "fx.js")))
    (DIST / "graph.html").write_text(page(f"Graph · {name}", "graph.html", graph_page, ("graph.js",)))
    (DIST / "about.html").write_text(page(f"About · {name}", "about.html", about, ("fx.js",)))
    # ponytail: throwaway effects lab, unlinked; delete with static/lab.js once an effect is chosen.
    (DIST / "lab.html").write_text(page(f"Lab · {name}", "", home, ("lab.js",)))
    print(f"built {DIST} ({graph_stats(graph)})")


if __name__ == "__main__":
    main()
