#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
python3 build.py --sync-blog
WRANGLER_HIDE_BANNER=true npx --yes wrangler deploy
