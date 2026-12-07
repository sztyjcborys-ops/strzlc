create table if not exists public.event_history (
  id bigint generated always as identity primary key,
  event_id text not null,
  event_title text not null default '',
  action text not null check (action in ('insert', 'update', 'delete')),
  changes jsonb not null default '{}'::jsonb,
  changed_by uuid references auth.users (id) on delete set null,
  changed_at timestamptz not null default now()
);

create index if not exists event_history_event_id_idx on public.event_history (event_id, changed_at desc);

alter table public.event_history enable row level security;

drop policy if exists "Authenticated staff can view event history" on public.event_history;
create policy "Authenticated staff can view event history"
  on public.event_history for select
  to authenticated
  using (true);

create or replace function public.log_event_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  tracked text[] := array['title', 'event_date', 'venue', 'guest_name', 'phone', 'guests', 'price', 'deposit', 'status', 'paid_in_full', 'notes'];
  col text;
  diff jsonb := '{}'::jsonb;
  old_j jsonb;
  new_j jsonb;
begin
  if tg_op = 'INSERT' then
    new_j := to_jsonb(new);
    foreach col in array tracked loop
      diff := diff || jsonb_build_object(col, jsonb_build_array(null, new_j -> col));
    end loop;
    insert into event_history (event_id, event_title, action, changes, changed_by)
    values (new.id, new.title, 'insert', diff, auth.uid());
    return new;
  elsif tg_op = 'UPDATE' then
    old_j := to_jsonb(old);
    new_j := to_jsonb(new);
    foreach col in array tracked loop
      if (old_j -> col) is distinct from (new_j -> col) then
        diff := diff || jsonb_build_object(col, jsonb_build_array(old_j -> col, new_j -> col));
      end if;
    end loop;
    if diff ? 'status' or diff ? 'paid_in_full' then
      diff := diff
        || jsonb_build_object('status', jsonb_build_array(old_j -> 'status', new_j -> 'status'))
        || jsonb_build_object('paid_in_full', jsonb_build_array(old_j -> 'paid_in_full', new_j -> 'paid_in_full'));
    end if;
    if diff <> '{}'::jsonb then
      insert into event_history (event_id, event_title, action, changes, changed_by)
      values (new.id, new.title, 'update', diff, auth.uid());
    end if;
    return new;
  else
    insert into event_history (event_id, event_title, action, changes, changed_by)
    values (old.id, old.title, 'delete', '{}'::jsonb, auth.uid());
    return old;
  end if;
end;
$$;

revoke all on function public.log_event_change() from public, anon, authenticated;

drop trigger if exists events_history_trigger on public.events;
create trigger events_history_trigger
  after insert or update or delete on public.events
  for each row execute function public.log_event_change();
