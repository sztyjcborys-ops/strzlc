-- Prevent double-booking the same venue on the same date even under concurrent writes.
create unique index if not exists events_date_venue_unique_idx
  on public.events (event_date, venue);

-- Ensure live updates are published for events, closures, and settings.
do $$
begin
  alter publication supabase_realtime add table public.events;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.closures;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.app_settings;
exception when duplicate_object then null;
end $$;
