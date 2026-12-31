-- Apply after schema.sql. Never send the private board through the public
-- dashboard, lottery history, broadcast or a Realtime publication.
create table public.flockville_team_selection (
  id integer primary key check (id = 1),
  revision integer not null default 0 check (revision >= 0),
  board jsonb not null default '{"members":[],"held":[],"order":[],"source":null}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint selection_shape check (
    coalesce(jsonb_typeof(board) = 'object' and jsonb_typeof(board->'members') = 'array'
      and jsonb_typeof(board->'held') = 'array' and jsonb_typeof(board->'order') = 'array',false)
  )
);
create table public.flockville_team_order (
  id integer primary key check (id = 1),
  names text[] not null default '{}',
  published_at timestamptz,
  constraint max_slots check (cardinality(names) <= 32)
);
alter table public.flockville_team_selection enable row level security;
alter table public.flockville_team_order enable row level security;
revoke all on public.flockville_team_selection, public.flockville_team_order from public, anon, authenticated;
grant select on public.flockville_team_selection to authenticated;
grant update (revision,board,updated_at) on public.flockville_team_selection to authenticated;
grant select on public.flockville_team_order to anon, authenticated;
grant update (names,published_at) on public.flockville_team_order to authenticated;
create policy selection_read on public.flockville_team_selection for select to authenticated
  using ((select public.is_flockville_admin()));
create policy selection_update on public.flockville_team_selection for update to authenticated
  using ((select public.is_flockville_admin())) with check ((select public.is_flockville_admin()));
create policy order_read on public.flockville_team_order for select to anon, authenticated using (true);
create policy order_update on public.flockville_team_order for update to authenticated
  using ((select public.is_flockville_admin())) with check ((select public.is_flockville_admin()));
insert into public.flockville_team_selection(id) values(1);
insert into public.flockville_team_order(id) values(1);

-- Serialize writes against a revision. Only an explicit publish action copies
-- handles in rank order, excluding reserves, preselected members and waitlist.
create function public.save_flockville_selection(p_revision integer, p_board jsonb, p_action text)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  current_board jsonb;
  next_revision integer;
  pick_count integer;
  display_names text[];
begin
  if public.is_flockville_admin() is not true then
    raise exception 'Commissioner access required' using errcode='42501';
  end if;
  if p_action is null or p_action not in ('save','publish','withdraw','reset') then
    raise exception 'Invalid action';
  end if;
  update public.flockville_team_selection
    set revision = revision + 1, updated_at = now(),
      board = case when p_action = 'save' then p_board when p_action = 'reset' then
        '{"members":[],"held":[],"order":[],"source":null}'::jsonb else board end
    where id = 1 and revision = p_revision
    returning board, revision into current_board, next_revision;
  if not found then
    raise exception 'Another commissioner updated the board. Reload before editing.';
  end if;
  if p_action = 'publish' then
    select 32 - jsonb_array_length(current_board->'held') - count(*)::integer
      into pick_count from jsonb_array_elements(current_board->'members') as m
      where coalesce(m->>'team','') <> '' and not (current_board->'order' ? (m->>'id'));
    pick_count := least(pick_count, jsonb_array_length(current_board->'order'));
    if pick_count <= 0 then raise exception 'Generate a selection order first.'; end if;
    select array_agg(m->>'name' order by o.rank) into display_names
      from jsonb_array_elements_text(current_board->'order') with ordinality as o(member_id,rank)
      join jsonb_array_elements(current_board->'members') as m on m->>'id' = o.member_id
      where o.rank <= pick_count and jsonb_typeof(m->'name')='string'
        and length(trim(m->>'name')) between 1 and 64 and m->>'name' !~ '[[:cntrl:]]';
    if cardinality(display_names) is distinct from pick_count or
       (select count(distinct x) from unnest(display_names) x) <> pick_count then
      raise exception 'Invalid selection order';
    end if;
    update public.flockville_team_order set names = display_names, published_at = now() where id = 1;
  elsif p_action in ('withdraw','reset') then
    update public.flockville_team_order set names = '{}', published_at = null where id = 1;
  end if;
  return next_revision;
end;
$$;
revoke all on function public.save_flockville_selection(integer,jsonb,text) from public, anon, authenticated;
grant execute on function public.save_flockville_selection(integer,jsonb,text) to authenticated;
