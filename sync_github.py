#!/usr/bin/env python3
"""Tier B GitHub <-> site.json reconciliation (uses authenticated `gh` CLI).

Usage:
  python3 sync_github.py           # dry-run report (exit 1 on visibility/URL drift)
  python3 sync_github.py --write   # auto-fix `private` flags in site.json
"""

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SITE_JSON = ROOT / "site.json"
OWNER = "gl00mt1t4n"
GH_RE = re.compile(r"^https://github\.com/([^/]+)/([^/#?]+)")

# Public non-fork repos intentionally excluded from portfolio drift reminders
IGNORE_REPOS = {
    "gl00mt1t4n",
    "dotfiles",
    "cs348-music",
    "bb-privy",
    "bb-react-boilerplate",
    "leetcode-solutions",
    "wikaipedia",
}


def gh_json(endpoint: str) -> tuple[int, dict | list | None]:
    res = subprocess.run(["gh", "api", endpoint], capture_output=True, text=True)
    if res.returncode != 0:
        return res.returncode, None
    return 0, json.loads(res.stdout)


def main() -> int:
    if not shutil.which("gh"):
        print("error: `gh` CLI not found on PATH", file=sys.stderr)
        return 2

    write = "--write" in sys.argv[1:]
    raw_text = SITE_JSON.read_text(encoding="utf-8")
    site = json.loads(raw_text)

    # Fetch all owned repos in one call
    code, owned_list = gh_json("user/repos?affiliation=owner&per_page=100")
    if code != 0 or not isinstance(owned_list, list):
        print("error: failed to query `gh api user/repos` (check `gh auth status`)", file=sys.stderr)
        return 2

    owned = {r["full_name"].lower(): r for r in owned_list}
    linked_owned: set[str] = set()
    mismatches: list[str] = []
    dead_links: list[str] = []
    fixed = 0

    for p in site["projects"]:
        for label, url in p.get("links", {}).items():
            m = GH_RE.match(url)
            if not m:
                continue
            full = f"{m.group(1)}/{m.group(2)}".rstrip("/")
            key = full.lower()
            if m.group(1).lower() == OWNER.lower():
                linked_owned.add(m.group(2).lower())
            repo = owned.get(key)
            if repo is None:
                rc, fetched = gh_json(f"repos/{full}")
                if rc == 0 and isinstance(fetched, dict):
                    repo = fetched
                else:
                    # Collaborator private repos we lack access to return 404; only flag if marked public
                    if not p.get("private"):
                        dead_links.append(f"{p['id']}: {url} (404 or inaccessible)")
                    continue

            actual_private = bool(repo.get("private"))
            site_private = bool(p.get("private", False))
            if actual_private != site_private:
                mismatches.append(f"{p['id']} ({full}): site private={site_private}, github private={actual_private}")
                if write:
                    if actual_private:
                        p["private"] = True
                    else:
                        p.pop("private", None)
                    fixed += 1

    # Public non-fork repos owned by OWNER missing from site.json
    unlisted = sorted(
        r["name"]
        for r in owned_list
        if not r.get("private")
        and not r.get("fork")
        and r["name"].lower() not in linked_owned
        and r["name"].lower() not in {x.lower() for x in IGNORE_REPOS}
    )

    if write and fixed:
        SITE_JSON.write_text(json.dumps(site, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"Updated {fixed} `private` flag(s) in site.json.")

    if dead_links:
        print("Dead / inaccessible public repo links:")
        for d in dead_links:
            print(f"  - {d}")
    if mismatches and not write:
        print("Visibility mismatches (run `./site sync --write` to fix):")
        for mm in mismatches:
            print(f"  - {mm}")
    if unlisted:
        print("Public non-fork repos not in site.json (curate or add to IGNORE_REPOS):")
        for name in unlisted:
            print(f"  - https://github.com/{OWNER}/{name}")

    if not dead_links and (not mismatches or write):
        print(f"SYNC OK: {len(site['projects'])} projects checked against GitHub ({len(unlisted)} unlisted public).")
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
