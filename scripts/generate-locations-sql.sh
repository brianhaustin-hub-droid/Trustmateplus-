#!/usr/bin/env bash
# Regenerate the Kenyan location seed migration from the frontend dataset.
set -euo pipefail
cd "$(dirname "$0")/.."
bun run scripts/export-locations-sql.ts
