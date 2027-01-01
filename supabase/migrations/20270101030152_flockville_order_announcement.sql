-- Single publication slot. The public order stays names-only. Only the bot
-- may claim a delivery or set the message ID it will edit on later publishes.
create table public.flockville_selection_announcement (
  id integer primary key check (id = 1),
  version integer not null default 0,
  delivered integer not null default 0 check (delivered between 0 and version),
  message_id text check (message_id ~ '^[1-9][0-9]{14,20}$'),
  entries jsonb not null default '[]' check (jsonb_typeof(entries) = 'array' and jsonb_array_length(entries) <= 32),
  lease uuid,
  lease_until timestamptz,
  check ((lease is null) = (lease_until is null))
);
alter table public.flockville_selection_announcement enable row level security;
revoke all on public.flockville_selection_announcement from public, anon, authenticated, service_role;
grant select (id,version,delivered,message_id) on public.flockville_selection_announcement to authenticated;
create policy announcement_status on public.flockville_selection_announcement for select to authenticated
  using ((select public.is_flockville_admin()));
grant select, update (delivered,message_id,lease,lease_until)
  on public.flockville_selection_announcement to service_role;
insert into public.flockville_selection_announcement(id) values(1);

-- Capture only the names actually published, in that exact order, and their
-- linked IDs. Future private edits must never leak into a retry. The trigger
-- can write the snapshot but clients cannot forge one or swap a message ID.
create schema if not exists flockville_private;
revoke all on schema flockville_private from public, anon, authenticated;
create function flockville_private.queue_selection_announcement()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  s public.flockville_team_selection%rowtype;
  picks jsonb;
begin
  if public.is_flockville_admin() is not true then
    raise exception 'Commissioner access required' using errcode='42501';
  end if;
  select * into strict s from public.flockville_team_selection where id = 1;
  select coalesce(jsonb_agg(jsonb_build_object(
    'name', p.handle,
    'discord_id', case when s.board#>>'{source,guild}' = '715769614730133575'
      and s.board#>>'{source,role}' = s.discord_role_id
      and (m->>'id') ~ '^d[1-9][0-9]{14,20}$' then substr(m->>'id',2) end
  ) order by p.rank), '[]'::jsonb) into picks
    from unnest(new.names) with ordinality as p(handle,rank)
    join jsonb_array_elements(s.board->'members') m
      on m->>'id' = s.board->'order'->>(p.rank::int - 1)
     and m->>'name' = p.handle;
  if jsonb_array_length(picks) <> cardinality(new.names) then
    raise exception 'Refresh the board before publishing.';
  end if;
  -- Hold the current version stable during a short Discord request. A
  -- competing publication rolls back, including its board revision.
  update public.flockville_selection_announcement
     set version = s.revision, entries = picks, lease = null, lease_until = null,
         delivered = case when cardinality(new.names) = 0 and message_id is null
                          then s.revision else delivered end
   where id = 1 and version < s.revision and (lease_until is null or lease_until < now());
  if not found then
    raise exception 'An announcement is being sent. Refresh and try again shortly.';
  end if;
  return new;
end;
$$;
revoke all on function flockville_private.queue_selection_announcement() from public, anon, authenticated;
create trigger queue_selection_announcement after update of names, published_at
  on public.flockville_team_order for each row
  when (old.published_at is not null or new.published_at is not null or old.names is distinct from new.names)
  execute function flockville_private.queue_selection_announcement();
