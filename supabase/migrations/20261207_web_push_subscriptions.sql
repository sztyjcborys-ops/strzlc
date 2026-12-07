create table if not exists public.web_push_subscriptions (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists web_push_subscriptions_user_id_idx on public.web_push_subscriptions (user_id);

-- Only the server (service role) reads and writes subscriptions; no client policies on purpose.
alter table public.web_push_subscriptions enable row level security;
