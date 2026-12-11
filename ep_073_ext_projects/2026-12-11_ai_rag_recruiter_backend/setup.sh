#!/usr/bin/env bash
# Build and run locally (macOS / Linux / WSL). Needs Python 3.11+ and Postgres with pgvector.
set -euo pipefail
cd "$(dirname "$0")"
[ -f .env ] || { cp .env.example .env; echo "Created .env - fill in keys, then re-run."; }
python3 -m venv .venv
. .venv/bin/activate
pip install -q -r requirements.txt
python -m scripts.init_db --seed 500
python -m scripts.check_connections || true
echo "Starting API on http://localhost:8000/docs"
exec uvicorn app.main:app --reload --port 8000
