-- One AI call = one record. Every record belongs to the signed-in Supabase user.
-- Run once in Supabase SQL Editor before enabling cross-device account reporting.
create table if not exists public.vocab_ai_usage_events (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 session_id uuid not null,
 task text not null check (task in ('dictionary','examples','combine','story','cloze','chat')),
 model text not null,
 input_tokens integer not null check (input_tokens >= 0),
 output_tokens integer not null check (output_tokens >= 0),
 estimated_cost_usd numeric(18,9) not null check (estimated_cost_usd >= 0),
 created_at timestamptz not null default now()
);
create index if not exists vocab_ai_usage_events_user_time_idx
 on public.vocab_ai_usage_events(user_id, created_at desc);
create index if not exists vocab_ai_usage_events_user_session_idx
 on public.vocab_ai_usage_events(user_id, session_id);

alter table public.vocab_ai_usage_events enable row level security;
drop policy if exists "vocab_ai_usage_events_select_own" on public.vocab_ai_usage_events;
create policy "vocab_ai_usage_events_select_own"
 on public.vocab_ai_usage_events for select to authenticated
 using (user_id = (select auth.uid()));
drop policy if exists "vocab_ai_usage_events_insert_own" on public.vocab_ai_usage_events;
create policy "vocab_ai_usage_events_insert_own"
 on public.vocab_ai_usage_events for insert to authenticated
 with check (user_id = (select auth.uid()));
revoke all on public.vocab_ai_usage_events from anon;
grant select, insert on public.vocab_ai_usage_events to authenticated;
-- The API proxy writes only validated Claude response usage. Do not store prompts or keys.
