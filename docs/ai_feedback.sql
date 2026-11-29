-- AI feedback (thumbs up/down). Run ONCE in Supabase: SQL Editor -> New query -> paste -> Run.
-- Then set NEXT_PUBLIC_AI_FEEDBACK=true (Vercel) and redeploy.
create table if not exists public.ai_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  message_key text not null,
  rating smallint not null check (rating in (-1, 1)),
  reason text check (reason is null or reason in ('wrong', 'unhelpful', 'made_up', 'other')),
  prompt text check (prompt is null or char_length(prompt) <= 1000),
  answer text check (answer is null or char_length(answer) <= 4000),
  engine text,
  model text,
  tools text[],
  page text,
  created_at timestamptz not null default now(),
  unique (user_id, message_key)
);

alter table public.ai_feedback enable row level security;

create policy "ai_feedback insert own" on public.ai_feedback
  for insert to authenticated with check (auth.uid() = user_id);
create policy "ai_feedback update own" on public.ai_feedback
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "ai_feedback select own" on public.ai_feedback
  for select to authenticated using (auth.uid() = user_id);

-- Read everything (as project owner, in the dashboard):
--   select created_at, rating, reason, model, engine, tools, left(prompt, 80) as q from public.ai_feedback order by created_at desc;
