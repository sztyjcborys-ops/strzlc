-- Server-generated VAPID key pair for web push. Only the service role can read it.
create table if not exists public.web_push_vapid (
  id smallint primary key default 1 check (id = 1),
  public_key text not null,
  private_key text not null,
  created_at timestamptz not null default now()
);

alter table public.web_push_vapid enable row level security;
revoke all on public.web_push_vapid from anon, authenticated;
