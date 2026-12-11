-- AI recruiter backend schema
-- Rule: nothing is updated or deleted in place. Every table is insert-only
-- (enforced by trigger). Current state is read from views over the event log.

create extension if not exists vector;
create extension if not exists pgcrypto;

create or replace function forbid_mutation() returns trigger language plpgsql as $$
begin
  raise exception 'append-only table "%": % is not allowed', tg_table_name, tg_op;
end $$;

-- ---------------------------------------------------------------- accounts
create table accounts (
  id            uuid primary key default gen_random_uuid(),
  auth_user_id  text unique not null,          -- Supabase Auth / Clerk user id
  email         text not null,
  created_at    timestamptz not null default now()
);

create table employers (
  id            uuid primary key default gen_random_uuid(),
  account_id    uuid not null references accounts(id),
  company_name  text not null,
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------- candidates
-- A profile edit is a new row with supersedes_id set; search reads only the
-- latest version (candidates_current).
create table candidates (
  id                uuid primary key default gen_random_uuid(),
  supersedes_id     uuid references candidates(id),
  full_name         text not null,
  email             text,
  headline          text not null,
  location          text not null,
  remote_ok         boolean not null default false,
  right_to_work_uk  boolean not null default true,
  years_experience  int not null,
  seniority         text not null check (seniority in ('junior','mid','senior','lead')),
  salary_min_gbp    int,
  skills            text[] not null default '{}',
  summary           text not null,
  embedding         vector(768),                -- Google text-embedding-005
  embedding_model   text,                       -- 'text-embedding-005' or 'fake-hash'; search uses only the active one
  created_at        timestamptz not null default now()
);
create index candidates_embedding_hnsw on candidates
  using hnsw (embedding vector_cosine_ops) with (m = 16, ef_construction = 64);
create index candidates_skills_gin on candidates using gin (skills);
create index candidates_location on candidates (location);

create view candidates_current as
  select c.* from candidates c
  where not exists (select 1 from candidates n where n.supersedes_id = c.id);

-- ---------------------------------------------------------------- briefs
create table briefs (
  id            uuid primary key default gen_random_uuid(),
  employer_id   uuid not null references employers(id),
  session_id    uuid not null unique,           -- the chat that produced it
  brief         jsonb not null,                 -- validated HiringBrief
  transcript    jsonb not null default '[]',
  created_at    timestamptz not null default now()
);

create table shortlists (
  id            uuid primary key default gen_random_uuid(),
  brief_id      uuid not null references briefs(id),
  retrieved     int not null,                   -- candidates passed to ranking
  results       jsonb not null,                 -- top 10 with fit, why, gaps
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------- event log
create table events (
  id            bigserial primary key,
  occurred_at   timestamptz not null default now(),
  account_id    uuid references accounts(id),
  employer_id   uuid references employers(id),
  candidate_id  uuid references candidates(id),
  event_type    text not null,
  payload       jsonb not null default '{}'
);
create index events_type_time on events (event_type, occurred_at);
create index events_employer_candidate on events (employer_id, candidate_id, id);

-- ---------------------------------------------------------------- billing
create table stripe_events (                     -- webhook idempotency
  id            text primary key,               -- Stripe event id
  type          text not null,
  received_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------- AI cost log
create table ai_calls (
  id                bigserial primary key,
  created_at        timestamptz not null default now(),
  session_id        uuid,                       -- chat session -> brief
  employer_id       uuid,
  call_site         text not null,
  provider          text not null,
  model             text not null,
  input_cache_hit   int not null default 0,
  input_cache_miss  int not null default 0,
  output_tokens     int not null default 0,
  input_chars       int not null default 0,     -- embeddings bill per character
  peak              boolean not null default false,
  cost_usd          numeric(14,8) not null,
  latency_ms        int
);
create index ai_calls_session on ai_calls (session_id);

-- ---------------------------------------------------------------- append-only
do $$
declare t text;
begin
  foreach t in array array['accounts','employers','candidates','briefs','shortlists',
                           'events','stripe_events','ai_calls'] loop
    execute format('create trigger %I_append_only before update or delete on %I
                    for each row execute function forbid_mutation()', t, t);
    execute format('create trigger %I_no_truncate before truncate on %I
                    for each statement execute function forbid_mutation()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------- state views
create view subscription_current as
  select distinct on (account_id)
         account_id, payload->>'status' as status,
         (payload->>'current_period_end')::timestamptz as current_period_end,
         occurred_at
  from events
  where event_type = 'subscription.status'
  order by account_id, id desc;

-- latest save/ignore decision per employer+candidate
create view candidate_decisions as
  select distinct on (employer_id, candidate_id)
         employer_id, candidate_id, event_type, occurred_at, payload
  from events
  where event_type in ('candidate.saved','candidate.ignored','candidate.unsaved')
  order by employer_id, candidate_id, id desc;

-- latest connection status per employer+candidate
create view connections_current as
  select distinct on (employer_id, candidate_id)
         employer_id, candidate_id, payload->>'status' as status,
         payload, occurred_at
  from events
  where event_type = 'connection.status'
  order by employer_id, candidate_id, id desc;

-- per-brief cost log: every AI call from the chat that produced the brief
create view brief_costs as
  select b.id as brief_id, b.employer_id, b.created_at,
         count(a.id) as ai_calls,
         sum(a.input_cache_hit + a.input_cache_miss) as input_tokens,
         sum(a.output_tokens) as output_tokens,
         sum(a.cost_usd) as cost_usd
  from briefs b left join ai_calls a on a.session_id = b.session_id
  group by b.id, b.employer_id, b.created_at;
