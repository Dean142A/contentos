#!/bin/bash
# Run this yourself in Terminal. It sets the live app's secrets and loads your post history.
# Secrets are never printed or written to disk.
set -euo pipefail
cd "$(dirname "$0")/.."

DB_ID=db_01M9J9N3RQETSJ7K2WQPNPEJE9
DB_URL=libsql://01M9J9N3QGWD4BAK1X3BCF0JFX-contentos.lite.bunnydb.net/
SHARES="${1:-$HOME/Downloads/Integrations-and-Exports/Complete_LinkedInDataExport_11-03-2026.zip/Shares_978900495.csv}"
ANALYTICS="${2:-data/analytics.xlsx}"
[ -f "$SHARES" ] && [ -f "$ANALYTICS" ] || { echo "History files not found. Usage: $0 <Shares.csv> <analytics.xlsx>"; exit 1; }

read -rs -p "Choose a passcode for the app (12+ characters): " PASSCODE; echo
read -rs -p "Type it again: " AGAIN; echo
[ "$PASSCODE" = "$AGAIN" ] || { echo "They do not match."; exit 1; }
[ ${#PASSCODE} -ge 12 ] || { echo "Too short."; exit 1; }

SESSION=$(openssl rand -hex 32)
INGEST=$(openssl rand -hex 32)
DB_TOKEN=$(bunny db tokens create "$DB_ID" --no-save --output json | python3 -c '
import json, re, sys
raw = sys.stdin.read()
try: token = json.loads(raw)["token"]
except Exception:
    found = re.search(r"eyJ[\w-]+\.[\w-]+\.[\w-]+", raw)
    token = found.group(0) if found else sys.exit("Could not read the database token.")
print(token)')

PASSCODE="$PASSCODE" SESSION="$SESSION" INGEST="$INGEST" DB_TOKEN="$DB_TOKEN" DB_URL="$DB_URL" python3 -c '
import json, os
e = os.environ
print(json.dumps({"APP_PASSCODE": e["PASSCODE"], "SESSION_SECRET": e["SESSION"], "INGEST_TOKEN": e["INGEST"],
                  "BUNNY_DATABASE_URL": e["DB_URL"], "BUNNY_DATABASE_AUTH_TOKEN": e["DB_TOKEN"]}))' | pnpm exec wrangler secret bulk

BUNNY_DATABASE_URL="$DB_URL" BUNNY_DATABASE_AUTH_TOKEN="$DB_TOKEN" pnpm exec tsx scripts/import.ts "$SHARES" "$ANALYTICS"

printf %s "$INGEST" | pbcopy
echo
echo "Done. The writer token is on your clipboard."
echo "Paste it as the network secret for the Claude scheduled task (see README.md), then copy something else."
