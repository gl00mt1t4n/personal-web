#!/usr/bin/env python3
"""Tier A offline site invariants & build integrity checks (<1s, stdlib only).

Usage: python3 test_site.py
"""

import json
import re
import shutil
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
sys.path.insert(0, str(ROOT))
import build  # noqa: E402

MAX_HOME_PROJECTS = 10
MAX_HOME_TAGLINE = 72
REQUIRED_FIELDS = ("id", "name", "year", "group", "tagline", "blurb", "stack", "tags", "links")


class LinkCollector(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.refs: list[tuple[str, str]] = []
        self.home_domains: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr = dict(attrs)
        if tag in ("a", "link") and attr.get("href"):
            self.refs.append((tag, attr["href"]))
        elif tag in ("script", "img") and attr.get("src"):
            self.refs.append((tag, attr["src"]))
        if tag == "li" and "data-domains" in attr:
            self.home_domains.append(attr["data-domains"] or "")


def resolve_ref(page_path: Path, raw: str) -> Path | None:
    url = raw.split("#", 1)[0].split("?", 1)[0].strip()
    if not url or url.startswith(("http://", "https://", "mailto:", "data:")):
        return None
    if url.startswith("/"):
        target = DIST / url.lstrip("/")
    else:
        target = (page_path.parent / url).resolve()
    if target.is_dir():
        target = target / "index.html"
    return target


def main() -> int:
    errors: list[str] = []
    site = json.loads((ROOT / "site.json").read_text(encoding="utf-8"))
    projects = site["projects"]
    by_id: dict[str, dict] = {}

    # 1. Schema & curation invariants
    for p in projects:
        pid = p.get("id", "<missing-id>")
        if pid in by_id:
            errors.append(f"site.json: duplicate project id {pid!r}")
        by_id[pid] = p
        for k in REQUIRED_FIELDS:
            if k not in p:
                errors.append(f"site.json: project {pid!r} missing required key {k!r}")
        for field in ("tagline", "blurb"):
            val = str(p.get(field, "")).lower()
            if "(private)" in val or "[private]" in val:
                errors.append(f"site.json: project {pid!r} hand-typed private label in {field}; use '\"private\": true'")

    home_ids = site.get("home", [])
    if len(home_ids) > MAX_HOME_PROJECTS:
        errors.append(f"site.json: home has {len(home_ids)} projects (cap is {MAX_HOME_PROJECTS})")
    for pid in home_ids:
        if pid not in by_id:
            errors.append(f"site.json: unknown home project id {pid!r}")
            continue
        p = by_id[pid]
        if len(p["tagline"]) > MAX_HOME_TAGLINE:
            errors.append(f"site.json: home tagline for {pid!r} is {len(p['tagline'])} chars (max {MAX_HOME_TAGLINE})")

    # Every hoverable domain word in pitch must match >= 1 Home project
    pitch_domains = sorted({m.lower() for m in re.findall(r"\b(systems|ml|quant)\b", site.get("pitch", ""), re.I)})
    for d in pitch_domains:
        matches = [pid for pid in home_ids if pid in by_id and d in build.project_domains(by_id[pid]).split()]
        if not matches:
            errors.append(f"site.json: pitch domain {d!r} matches 0 projects on Home")

    # 2. Built dist/ integrity
    for required in ("index.html", "projects.html", "blog.html", "404.html", "resume.pdf", "style.css", "fx.js", "nav.js", "sky.js", "stars.json", "guitar.txt", "og.png"):
        if not (DIST / required).is_file():
            errors.append(f"dist/: missing required file {required}")

    html_files = sorted(p for p in DIST.rglob("*.html") if "satz" not in p.relative_to(DIST).parts)
    referenced_js: set[str] = set()
    for hf in html_files:
        parser = LinkCollector()
        parser.feed(hf.read_text(encoding="utf-8"))
        for tag, raw in parser.refs:
            target = resolve_ref(hf, raw)
            if target is None:
                continue
            if not target.is_file():
                errors.append(f"{hf.relative_to(ROOT)}: broken {tag} ref {raw!r} -> {target}")
            elif target.parent == DIST and target.suffix == ".js":
                referenced_js.add(target.name)
        if hf == DIST / "index.html":
            for d in pitch_domains:
                if not any(d in dom.split() for dom in parser.home_domains):
                    errors.append(f"dist/index.html: pitch domain {d!r} missing from rendered data-domains")

    # Every star name belongs to one star
    star_names = [n for n in json.loads((DIST / "stars.json").read_text(encoding="utf-8"))["names"] if n]
    if repeated := sorted({n for n in star_names if star_names.count(n) > 1}):
        errors.append(f"dist/stars.json: repeated star name(s): {repeated}")

    # Detect orphan root-level JS files in dist/
    shipped_js = {p.name for p in DIST.glob("*.js")}
    orphans = sorted(shipped_js - referenced_js)
    if orphans:
        errors.append(f"dist/: unreferenced orphan JS file(s): {orphans}")

    # 3. JS syntax check via node --check (if node is available)
    if shutil.which("node"):
        for js in sorted(DIST.glob("*.js")):
            res = subprocess.run(["node", "--check", str(js)], capture_output=True, text=True)
            if res.returncode != 0:
                errors.append(f"JS syntax error in {js.name}: {res.stderr.strip()}")

    if errors:
        print(f"FAIL ({len(errors)} issue{'s' if len(errors) != 1 else ''}):")
        for err in errors:
            print(f"  - {err}")
        return 1

    print(
        f"PASS: {len(projects)} projects ({len(home_ids)} home), "
        f"{len(html_files)} pages, {len(shipped_js)} JS modules, "
        f"pitch domains={pitch_domains}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
