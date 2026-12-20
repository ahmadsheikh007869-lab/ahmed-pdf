#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

echo "Starting ahmed.pdf Local Python Worker on http://127.0.0.1:8001 ..."
backend/.venv/bin/python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8001 &
PY_PID=$!

cleanup() {
  kill "$PY_PID" 2>/dev/null || true
}
trap cleanup EXIT

echo "Starting ahmed.pdf Local Web UI on http://127.0.0.1:5173 ..."
npm run dev
