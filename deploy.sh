#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
python3 build.py --sync-blog
python3 test_site.py
WRANGLER_HIDE_BANNER=true npx --yes wrangler deploy
