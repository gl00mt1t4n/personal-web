#!/usr/bin/env python3
"""Localhost-only Markdown blog editor + live previewer for Personal/Blog/.

Usage: python3 studio.py [--port 8000] [--no-open]
Edits ../gl00m-agent-brain/Personal/Blog/*.md directly (same files Obsidian uses),
renders live preview with build.py's exact markdown + style.css, and deploys via deploy.sh.
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import re
import subprocess
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import build

BLOG_DIR = build.VAULT_BLOG
DEPLOY_SH = build.ROOT / "deploy.sh"
STATIC_DIR = build.ROOT / "static"
STYLE_CSS = STATIC_DIR / "style.css"
FM_RE = re.compile(r"^(---\n.*?\n---\n*)", re.S)

HTML = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>gl00m · blog studio</title>
<link rel="stylesheet" href="/style.css">
<style>
  body { height: 100dvh; overflow: hidden; display: flex; flex-direction: column; }
  .bar { display: flex; align-items: center; gap: .75rem; padding: .75rem 1.25rem; border-bottom: 1px solid var(--rule); background: #050505; }
  .bar strong { font-size: 1rem; letter-spacing: -.01em; margin-right: .5rem; }
  .bar input { flex: 1; min-width: 12rem; font: inherit; color: var(--text); background: var(--panel); border: 1px solid var(--rule); padding: .35rem .6rem; }
  .bar button, .bar a { font: .875rem/1 system-ui, sans-serif; color: var(--text); background: var(--panel); border: 1px solid #3a3a3a; padding: .48rem .8rem; cursor: pointer; text-decoration: none; }
  .bar button:hover, .bar a:hover { border-color: var(--text); }
  .bar button.primary { background: var(--text); color: var(--bg); border-color: var(--text); font-weight: 600; }
  .bar button:disabled { opacity: .45; cursor: wait; }
  .status-msg { font-size: .8rem; color: var(--muted); white-space: nowrap; }
  .wrap { flex: 1; min-height: 0; display: grid; grid-template-columns: 16rem 1fr 1fr; }
  .side { border-right: 1px solid var(--rule); overflow-y: auto; padding: .75rem; display: flex; flex-direction: column; gap: .5rem; }
  .side button.new { width: 100%; font: .85rem system-ui, sans-serif; color: var(--text); background: transparent; border: 1px dashed #444; padding: .45rem; cursor: pointer; }
  .side button.new:hover { border-color: var(--text); }
  .posts li { border-top: 1px solid var(--rule); }
  .posts button { width: 100%; text-align: left; background: none; border: 0; color: var(--muted); padding: .5rem .25rem; cursor: pointer; font: .875rem/1.35 system-ui, sans-serif; display: flex; justify-content: space-between; gap: .5rem; }
  .posts button:hover, .posts button.active { color: var(--text); }
  .badge { font: .7rem ui-monospace, monospace; color: var(--muted); border: 1px solid var(--rule); padding: .1rem .3rem; align-self: start; }
  .badge.live { color: #b5e8b5; border-color: #2c4a2c; }
  .editor { display: flex; flex-direction: column; min-height: 0; border-right: 1px solid var(--rule); }
  textarea { flex: 1; width: 100%; resize: none; border: 0; outline: 0; background: var(--bg); color: var(--text); padding: 1.5rem; font: .95rem/1.65 ui-monospace, SFMono-Regular, Menlo, monospace; }
  .preview { overflow-y: auto; padding: 1.5rem 2rem; }
  .preview .prose { max-width: 44rem; }
  .hint { font-size: .75rem; color: var(--muted); padding: .4rem 1.5rem; border-top: 1px solid var(--rule); }
</style>
</head>
<body>
<div class="bar">
  <strong>gl00m · studio</strong>
  <input id="title" type="text" placeholder="Post title (unnumbered = draft, e.g. My draft; Publish auto-numbers)" spellcheck="false">
  <button id="save">Save</button>
  <button id="publish" class="primary">Publish</button>
  <a href="https://gl00m.dev/blog.html" target="_blank" rel="noreferrer">gl00m.dev ↗</a>
  <span class="status-msg" id="status">Ready</span>
</div>
<div class="wrap">
  <aside class="side">
    <button class="new" id="newBtn">+ New post</button>
    <ul class="posts" id="list"></ul>
  </aside>
  <section class="editor">
    <textarea id="body" placeholder="Write markdown here... (## heading, - bullets, > quote, ```code```, **bold**, *italic*, [[Obsidian Link]])"></textarea>
    <div class="hint">Ctrl+S saves to Obsidian (Personal/Blog/). [[wikilinks]] link inside Obsidian and render as plain text on blog.html.</div>
  </section>
  <section class="preview">
    <article class="prose post" id="preview"></article>
  </section>
</div>
<script>
const $ = id => document.getElementById(id);
let current = null, timer = null;

async function api(url, body) {
  const r = await fetch(url, body ? {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)} : undefined);
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || r.statusText);
  return data;
}

function setStatus(msg) { $('status').textContent = msg; }

async function loadList(selectStem) {
  const {posts} = await api('/api/posts');
  $('list').innerHTML = '';
  for (const p of posts) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    if (p.stem === current) b.className = 'active';
    const label = document.createElement('span');
    label.textContent = p.stem;
    const badge = document.createElement('span');
    badge.className = 'badge' + (p.published ? ' live' : '');
    badge.textContent = p.published ? 'live' : 'draft';
    b.append(label, badge);
    b.onclick = () => openPost(p.stem);
    li.append(b);
    $('list').append(li);
  }
  if (selectStem) await openPost(selectStem);
  else if (!current && posts.length) await openPost(posts[0].stem);
}

async function openPost(stem) {
  const data = await api('/api/post?stem=' + encodeURIComponent(stem));
  current = data.stem;
  $('title').value = data.stem;
  $('body').value = data.body;
  renderPreview();
  for (const b of $('list').querySelectorAll('button')) {
    b.classList.toggle('active', b.firstChild.textContent === current);
  }
  setStatus('Opened');
}

async function renderPreview() {
  const {html} = await api('/api/preview', {title: $('title').value, body: $('body').value});
  $('preview').innerHTML = html;
}

function schedulePreview() {
  clearTimeout(timer);
  timer = setTimeout(renderPreview, 120);
}

async function save(publish) {
  const title = $('title').value.trim();
  if (!title) { setStatus('Add a title first'); $('title').focus(); return; }
  $('save').disabled = $('publish').disabled = true;
  setStatus(publish ? 'Building & deploying...' : 'Saving...');
  try {
    const res = await api(publish ? '/api/publish' : '/api/save', {prev: current, title, body: $('body').value});
    current = res.stem;
    $('title').value = res.stem;
    await loadList();
    renderPreview();
    setStatus(publish ? 'Published to gl00m.dev' : 'Saved');
  } catch (err) {
    setStatus('Error: ' + err.message);
  } finally {
    $('save').disabled = $('publish').disabled = false;
  }
}

$('newBtn').onclick = () => {
  current = null;
  $('title').value = '';
  $('body').value = '';
  $('preview').innerHTML = '';
  for (const b of $('list').querySelectorAll('button')) b.classList.remove('active');
  $('title').focus();
  setStatus('New draft');
};
$('save').onclick = () => save(false);
$('publish').onclick = () => save(true);
$('body').addEventListener('input', schedulePreview);
$('title').addEventListener('input', schedulePreview);
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(false); }
});
loadList();
</script>
</body>
</html>
"""


def safe_note_path(stem: str) -> Path:
    clean = stem.strip()
    if not clean or "/" in clean or "\\" in clean or "\x00" in clean or clean in {".", ".."} or ".." in clean:
        raise ValueError("invalid post title")
    path = (BLOG_DIR / f"{clean}.md").resolve()
    if path.parent != BLOG_DIR.resolve():
        raise ValueError("path escapes blog directory")
    return path


def next_post_number() -> int:
    nums = [int(m.group(1)) for p in BLOG_DIR.glob("*.md") if (m := re.match(r"^(\d+)\.", p.stem))]
    return max(nums, default=0) + 1


def write_post(prev: str | None, title: str, body: str, publish: bool) -> str:
    stem = title.strip()
    if publish and not re.match(r"^\d+\.", stem):
        stem = f"{next_post_number()}. {stem}"
    target = safe_note_path(stem)
    old_fm = ""
    old_path = safe_note_path(prev) if prev else None
    if old_path and old_path.is_file():
        if m := FM_RE.match(old_path.read_text(encoding="utf-8")):
            old_fm = m.group(1)
    elif target.is_file():
        if m := FM_RE.match(target.read_text(encoding="utf-8")):
            old_fm = m.group(1)
    if not old_fm:
        note_id = f"blog-{build.slug(re.sub(r'^\d+\.\s*', '', stem)) or build.slug(stem)}"
        old_fm = f"---\nid: {note_id}\ntype: concept\ndomain: Personal\ndate: {time.strftime('%Y-%m-%d')}\nlinks:\n  - [[Blog]]\n---\n\n"
    target.write_text(old_fm + body.lstrip("\n").rstrip() + "\n", encoding="utf-8")
    if old_path and old_path != target and old_path.is_file():
        old_path.unlink()
    build.sync_blog_vault(build.VAULT)
    return stem


def make_handler(port: int):
    allowed_origins = {f"http://127.0.0.1:{port}", f"http://localhost:{port}"}

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt: str, *args) -> None:
            pass

        def send_json(self, code: int, payload: dict) -> None:
            raw = json.dumps(payload).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def send_bytes(self, code: int, ctype: str, raw: bytes) -> None:
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self) -> None:
            u = urlparse(self.path)
            if u.path == "/":
                self.send_bytes(200, "text/html; charset=utf-8", HTML.encode("utf-8"))
            elif u.path == "/style.css":
                self.send_bytes(200, "text/css; charset=utf-8", STYLE_CSS.read_bytes())
            elif u.path.startswith(("/fonts/", "/media/")):
                target = (STATIC_DIR / u.path.lstrip("/")).resolve()
                if STATIC_DIR.resolve() in target.parents and target.is_file():
                    ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
                    self.send_bytes(200, ctype, target.read_bytes())
                else:
                    self.send_json(404, {"error": "not found"})
            elif u.path == "/api/posts":
                posts = [
                    {"stem": p.stem, "published": bool(re.match(r"^\d+\.", p.stem))}
                    for p in sorted(BLOG_DIR.glob("*.md"), key=build.post_sort_key)
                ]
                self.send_json(200, {"posts": posts})
            elif u.path == "/api/post":
                stem = parse_qs(u.query).get("stem", [""])[0]
                try:
                    p = safe_note_path(stem)
                    raw = p.read_text(encoding="utf-8")
                except (ValueError, OSError) as exc:
                    self.send_json(400, {"error": str(exc)})
                    return
                self.send_json(200, {"stem": p.stem, "body": build.strip_frontmatter(raw)})
            else:
                self.send_json(404, {"error": "not found"})

        def do_POST(self) -> None:
            origin = self.headers.get("Origin")
            if origin and origin not in allowed_origins:
                self.send_json(403, {"error": "forbidden origin"})
                return
            length = int(self.headers.get("Content-Length", "0"))
            data = json.loads(self.rfile.read(length) or b"{}")
            u = urlparse(self.path)
            try:
                if u.path == "/api/preview":
                    title = build.e(data.get("title", "").strip() or "Untitled")
                    self.send_json(200, {"html": f"<h2>{title}</h2>{build.markdown(data.get('body', ''))}"})
                elif u.path == "/api/save":
                    stem = write_post(data.get("prev"), data.get("title", ""), data.get("body", ""), publish=False)
                    self.send_json(200, {"stem": stem})
                elif u.path == "/api/publish":
                    stem = write_post(data.get("prev"), data.get("title", ""), data.get("body", ""), publish=True)
                    proc = subprocess.run([str(DEPLOY_SH)], capture_output=True, text=True, check=False)
                    if proc.returncode != 0:
                        self.send_json(500, {"error": (proc.stderr or proc.stdout).strip().splitlines()[-1]})
                        return
                    self.send_json(200, {"stem": stem})
                else:
                    self.send_json(404, {"error": "not found"})
            except Exception as exc:
                self.send_json(400, {"error": str(exc)})

    return Handler


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--no-open", action="store_true")
    args = ap.parse_args()
    if not BLOG_DIR.is_dir():
        raise SystemExit(f"missing blog directory: {BLOG_DIR}")
    url = f"http://127.0.0.1:{args.port}"
    server = HTTPServer(("127.0.0.1", args.port), make_handler(args.port))
    print(f"blog studio running at {url} (editing {BLOG_DIR})")
    if not args.no_open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
