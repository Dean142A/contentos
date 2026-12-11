#!/bin/bash
# Run this yourself. Replaces only the writer token and copies it to your clipboard; it is never printed.
set -euo pipefail
cd "$(dirname "$0")/.."
TOKEN=$(openssl rand -hex 32)
printf %s "$TOKEN" | pnpm exec wrangler secret put INGEST_TOKEN
printf %s "$TOKEN" | pbcopy
echo
echo "Copied. Paste it with Cmd+V into the network secret's Value box now, before copying anything else."
