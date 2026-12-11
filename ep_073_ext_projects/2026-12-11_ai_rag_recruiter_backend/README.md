# AI Recruiter backend

> **Independent practice demonstration**: built against a public freelance brief. Not commissioned
> work and not integrated with the buyer's systems. All candidate data is synthetic.

## Source brief

| | |
|---|---|
| Post | PeoplePerHour job #4531220, "AI & RAG Search Developer": https://www.peopleperhour.com/freelance-jobs/artificial-intelligence/artificial-intelligence-software-development/ai-rag-search-developer-4531220 |
| Checked | 2026-12-11. Open, about 4 days left, 90 proposals, posted about 4 weeks earlier |
| Budget | Fixed price, listed at £3.0k; the description asks for quotes of 1,500–3,000 |
| Required stack | Postgres, pgvector (HNSW), Supabase Auth or Clerk, Stripe, DeepSeek Flash + V3, Google text-embedding-005, Railway or Render, cron |
| Deliverables | Deploy, settings file of models by call site, per-brief cost log, 10–20 test briefs, one-page handover with the monthly cost at 100 briefs, 30-minute call |

### Requirement → task → acceptance → evidence

| # | Buyer requirement | Implemented as | Acceptance example | Evidence |
|---|---|---|---|---|
| 1 | Postgres, append-only event log | `db/schema.sql` triggers + state views | UPDATE/DELETE/TRUNCATE rejected | `test_tables_are_append_only` ×5 |
| 2 | Supabase/Clerk login, subscription status per account | `app/auth.py`, `subscription_current` | `/me` reports status | used by every API test |
| 3 | API: brief, shortlist, save/ignore/connect, lists; fixed connection sequence | `app/main.py`, `app/connections.py` | hired before requested → 409 | `test_connection_sequence_is_enforced` |
| 4 | Annual Stripe sub, verified idempotent webhook, read-only on lapse | `app/billing.py` | bad sig 400, duplicate ignored, late event ignored; lapsed → 402 on writes, reads 200 | `test_webhook_…`, `test_lapsed_account_is_read_only` |
| 5 | Cron reminders by code rules (24h/2h, 3-day stale save, overdue feedback) | `app/reminders.py` | each fires once at the right time | `test_reminder_rules_and_dedupe` |
| 6 | Chat-to-brief, Flash, strict JSON, capped at 6 | `app/brief.py`, `CallContext` | at most 6 calls per message | `test_ai_call_budget_per_message` |
| 7 | Code picks the follow-up field, AI words it | `brief.next_field` | first question is the job title; stops at 6 | `test_code_picks_followup_field_and_caps_at_six` |
| 8 | SQL filter → pgvector HNSW → 30–50, AI never reads the DB | `app/search.py` | 30–50 retrieved, all pass the filters | `test_full_pipeline_…` |
| 9 | Ranking returns strict JSON top 10 with fit, why, gaps | `search.shortlist` | 10 results sorted by fit; invented ids dropped | `test_full_pipeline_…`, `test_ranking_drops_invented_ids` |
| 10 | Reminder copy from a fact object | `reminders.COPY_SYSTEM` | subject and body produced | `test_reminder_rules_and_dedupe` |
| 11 | Cost rules: named models, caching, batched embeddings, pgvector | `config/models.yaml`, static system prompts, 250 per batch | config lists only DeepSeek and Vertex | config review |
| 12 | Deploy, settings file, cost log, test briefs, handover | `render.yaml`, `ai_calls`/`brief_costs`, `scripts/test_briefs.json` (15) | 15 briefs run end to end | `TEST-EVIDENCE.txt` |

### Assumptions (not stated by the buyer)
- "Capped at 6" is read as 6 follow-up questions per brief and 6 AI calls per employer message.
- "DeepSeek V3" is retired on the API, so `deepseek-v4-pro` (its successor) is configured. It can be changed in one line.
- Candidate source and volume are unknown (the buyer hasn't answered this on the clarification board), so 500 synthetic UK profiles are used.
- When fewer than 30 candidates pass, the soft filters are relaxed in a fixed order and the relaxation is reported. Right to work is never relaxed.

### Not verified
- No live DeepSeek, Vertex, Stripe, Supabase or Resend calls were made (no keys in the build environment). All AI calls ran in `AI_MODE=fake`.
  The **costs are estimated** from logged token counts at official rates. Run `scripts.run_test_briefs` with keys for measured figures.
- No deployment to Render yet. The frontend integration (the buyer's existing UI) is out of scope.


The backend for an AI recruiter. An employer chats, the AI builds a structured hiring
brief, then code filters the candidates in SQL, pgvector finds the closest 30–50,
and DeepSeek ranks the top 10 with a fit score, the reasons and the gaps.

**Stack:** FastAPI · Postgres 16 + pgvector (HNSW) · Supabase Auth · Stripe ·
DeepSeek (`deepseek-flash`, `deepseek-v4-pro`) · Google `text-embedding-005` · Render (web + cron)

## Pipeline

```
employer message
  └─ brief_extract     deepseek-flash   strict JSON -> merged into HiringBrief (pydantic, extra=forbid)
  └─ next field        CODE             fixed priority order, max 6 follow-ups per brief
  └─ followup_wording  deepseek-flash   AI words the question only
brief complete
  └─ SQL hard filters  CODE             skills, location/remote, years, salary, right to work, ignored
  └─ embed_query       text-embedding-005
  └─ pgvector HNSW     CODE             cosine, ef_search=200, 30-50 results
                                        (soft filters relaxed in a fixed order if < 30; reported back)
  └─ ranking           deepseek-v4-pro  strict JSON top 10; ids not in the pool are dropped
```

The AI never reads the database. It only gets JSON facts that the code assembled.

## Rules from the brief, and where they're implemented

| Rule | Where |
|---|---|
| Nothing updated/deleted in place | `db/schema.sql`: triggers block UPDATE/DELETE/TRUNCATE on every table; state is read from views over `events` |
| Subscription status per account | `subscription_current` view, `billing.can_create_briefs` |
| Connection status follows a fixed sequence | `app/connections.py` `TRANSITIONS`, with an advisory lock per pair |
| Server-side Checkout, signed, idempotent webhook | `app/billing.py`: signature verified, `stripe_events` PK dedupes, late events ignored |
| Lapsed = read-only | `require_active` returns 402 on writes; every GET keeps working |
| Reminder timing decided by code, not AI | `app/reminders.py` `due_reminders()`; AI only writes the copy |
| Model at each call site lives in one file | `config/models.yaml` |
| Per-brief cost log | `ai_calls` table + `brief_costs` view (tokens, cache hits, peak flag, USD) |
| Batched embeddings | `embeddings.embed`, 250 per Vertex request |
| Prompt caching | static system prompt per call site, so DeepSeek's prefix cache is hit |

## Build and run

### 1. Keys
```bash
cp .env.example .env      # every key is commented with where to get it
```
`AI_MODE=auto` runs offline stand-ins until **both** `DEEPSEEK_API_KEY` and the `GCP_*`
values are filled in, then switches to live DeepSeek and Vertex calls with no code change.
`python -m scripts.check_connections` makes one tiny real call per account and prints OK, FAIL or not configured.

### 2. Local
Windows: `setup.bat` · macOS/Linux: `./setup.sh`. Both create a venv, install, create
the schema, seed 500 sample candidates, check connections and start the API at
http://localhost:8000/docs.

Manual:
```bash
pip install -r requirements.txt
python -m scripts.init_db --seed 500      # schema + sample data (skips if present)
python -m scripts.check_connections
uvicorn app.main:app --reload             # http://localhost:8000/docs
python -m scripts.run_test_briefs         # 15 briefs end to end + cost per brief
pytest -q                                 # 14 tests (needs Postgres with pgvector)
```

### 3. Going live with models
1. Fill `DEEPSEEK_API_KEY`, `GCP_PROJECT` and `GCP_SERVICE_ACCOUNT_JSON` in `.env` (or in Render).
2. `python -m scripts.check_connections` should show OK for DeepSeek and Vertex, and `AI mode: LIVE`.
3. `python -m scripts.reembed`: re-embeds every candidate with text-embedding-005
   (500 profiles cost about $0.002). Search only uses vectors from the active model, so offline and live vectors never mix.
4. `python -m scripts.run_test_briefs`: these are now **measured** costs from the `ai_calls` log.

### 4. Deploy (Render)
1. The code is on branch `ep073/2026-12-11-ai-rag-recruiter-backend` of `edebell67/epics`, under `ep_073_ext_projects/2026-12-11_ai_rag_recruiter_backend/`.
2. Render dashboard → **New → Blueprint** → choose `edebell67/epics`, branch `ep073/2026-12-11-ai-rag-recruiter-backend`, and set the Blueprint path to
   `ep_073_ext_projects/2026-12-11_ai_rag_recruiter_backend/render.yaml`. `render.yaml` creates the
   Postgres database, the API and the 15-minute reminder cron, and prompts for each key.
3. On first boot the start command creates the schema and seeds 500 candidates.
4. Live links: `https://ai-recruiter-api.onrender.com/docs` (interactive API) and `/health`
   (shows `ai_mode` and which providers are configured).
5. Stripe → Webhooks → endpoint `https://ai-recruiter-api.onrender.com/billing/webhook`.

Railway / anything else: use the `Dockerfile` and set the same variables.

## API

| Method | Path | |
|---|---|---|
| POST | `/employer` | create employer profile |
| GET | `/me` | account, subscription, can_create_briefs |
| POST | `/briefs/chat` | `{session_id?, message}` → brief so far + next question |
| POST | `/briefs` | `{session_id}` → creates the brief and returns its shortlist |
| GET | `/briefs` · `/briefs/{id}/shortlist` | briefs with cost; latest shortlist |
| POST | `/candidates/{id}/save\|ignore\|unsave\|connect` | |
| GET | `/saved` · `/connections` | |
| POST | `/connections/{id}/status` | `{to, interview_at?}`; returns 409 if the transition isn't allowed |
| POST | `/billing/checkout` · `/billing/webhook` | |

## Cost per brief

These figures come from token counts the pipeline logs in `AI_MODE=fake`, priced at DeepSeek's
official rates (checked 11 Dec 2026). They are an estimate until the run is repeated with live keys.

| Call | Model | Tokens in / out | Off-peak | Peak |
|---|---|---|---|---|
| Brief extraction ×~4 | flash | ~190 / ~20 each | $0.00007 | $0.00014 |
| Follow-up wording ×~3 | flash | ~100 / ~16 each | $0.00005 | $0.00010 |
| Query embedding | text-embedding-005 | ~150 chars | <$0.00001 | <$0.00001 |
| Ranking (30–50 candidates) | v4-pro | ~3,800 / ~460 | $0.0034 | $0.0068 |
| **Per brief** | | | **~$0.0035** | **~$0.007** |

At 100 briefs a month the AI cost is roughly **$0.35–$0.70**. Embedding 10,000 candidate
profiles once costs about **$0.40**. Switching ranking to `deepseek-flash` cuts the ranking
cost by about 4×.

**Note:** the brief names "DeepSeek V3". DeepSeek has retired V3 on its API, so
`deepseek-v4-pro` is used here, and it can be changed in one line of `config/models.yaml`.
