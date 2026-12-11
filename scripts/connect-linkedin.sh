#!/bin/bash
# Run this yourself. Stores your LinkedIn developer app's keys in the live app. Nothing is printed or saved to disk.
set -euo pipefail
cd "$(dirname "$0")/.."
read -r -p "LinkedIn Client ID: " ID
read -rs -p "LinkedIn Client Secret (hidden): " SECRET; echo
[ -n "$ID" ] && [ -n "$SECRET" ] || { echo "Both values are needed."; exit 1; }
printf %s "$ID" | pnpm exec wrangler secret put LINKEDIN_CLIENT_ID
printf %s "$SECRET" | pnpm exec wrangler secret put LINKEDIN_CLIENT_SECRET
echo "Done. Open https://post.deanogude.xyz/settings and press Connect LinkedIn."
