@echo off
REM Build and run locally on Windows. Needs Python 3.11+ and Postgres with pgvector
REM (or point DATABASE_URL in .env at a Render / Supabase database).
cd /d "%~dp0"
if not exist .env (copy .env.example .env >nul & echo Created .env - fill in keys, then re-run. & pause & exit /b)
if not exist .venv python -m venv .venv
call .venv\Scripts\activate.bat
pip install -q -r requirements.txt || exit /b 1
python -m scripts.init_db --seed 500 || exit /b 1
python -m scripts.check_connections
echo Starting API on http://localhost:8000/docs
uvicorn app.main:app --reload --port 8000
