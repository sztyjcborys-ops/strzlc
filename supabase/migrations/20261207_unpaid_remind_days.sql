alter table public.app_settings
  add column if not exists unpaid_remind_days integer not null default 7
  check (unpaid_remind_days between 1 and 90);
