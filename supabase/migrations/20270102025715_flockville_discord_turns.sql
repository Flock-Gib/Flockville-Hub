-- The Hub reads only a projection of ranked picks. Discord IDs, private team
-- assignments, holds, guarantees and waitlisted members stay off that feed.
alter table public.flockville_team_order add column turns jsonb;
alter table public.flockville_selection_announcement
  add column turn_state jsonb, add column turn_delivered int not null default 0;
grant select (turn_state,turn_delivered) on public.flockville_selection_announcement to authenticated;
grant select, update (revision,board,updated_at) on public.flockville_team_selection to service_role;
grant select, update (turns) on public.flockville_team_order to service_role;
grant update (turn_state,turn_delivered) on public.flockville_selection_announcement to service_role;

-- Invalidate every old component on republish/withdrawal. A names-only
-- announcement can never bring the last event's choices along with it.
create function flockville_private.clear_turns() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if tg_table_name='flockville_team_order' then
    new.turns := null;
  else
    new.turn_state := null;
    new.turn_delivered := 0;
  end if;
  return new;
end $$;
revoke all on function flockville_private.clear_turns() from public,anon,authenticated;
create trigger clear_public_turns before update of names,published_at
  on public.flockville_team_order for each row execute function flockville_private.clear_turns();
create trigger clear_bot_turns before update of version
  on public.flockville_selection_announcement for each row execute function flockville_private.clear_turns();

-- Protect against a stale commissioner tab replacing an in-progress event.
-- Unpublishing keeps the assignments and allows the existing editor to reopen.
create function flockville_private.protect_turns() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if current_user='authenticated' and new.board is distinct from old.board
     and exists (select 1 from public.flockville_selection_announcement where id=1 and turn_state is not null)
  then raise exception 'Unpublish before editing a Discord selection.'; end if;
  return new;
end $$;
revoke all on function flockville_private.protect_turns() from public,anon,authenticated;
create trigger protect_discord_turns before update of board on public.flockville_team_selection
  for each row execute function flockville_private.protect_turns();

-- Service-only. The Edge Function checks either a signed Discord interaction
-- or the commissioner's JWT before choosing one of these operations.
create function public.flockville_turn(p_action text, p_revision int, p_user text default null,
  p_team text default null, p_lease uuid default null, p_message text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  s public.flockville_team_selection%rowtype;
  o public.flockville_team_order%rowtype;
  a public.flockville_selection_announcement%rowtype;
  codes constant text[] := array['ARI','ATL','BAL','BUF','CAR','CHI','CIN','CLE','DAL','DEN','DET','GB',
    'HOU','IND','JAX','KC','LV','LAC','LAR','MIA','MIN','NE','NO','NYG','NYJ','PHI','PIT','SF','SEA','TB','TEN','WAS'];
  taken text[];
  allowed text[];
  info jsonb;
  teams jsonb := '[]';
  linked text;
  member_id text;
  seat jsonb;
  member_index int;
  capacity int;
  i int;
  current_pick int;
  active int;
  shared boolean;
  phase text;
begin
  -- Match the lock order used by save_flockville_selection. One tap wins
  -- even if two copies of an interaction arrive at exactly the same time.
  select * into strict s from public.flockville_team_selection where id=1 for update;
  select * into strict o from public.flockville_team_order where id=1 for update;
  select * into strict a from public.flockville_selection_announcement where id=1 for update;
  info := a.turn_state;
  if p_revision is distinct from s.revision or o.published_at is null
      or a.version<>a.delivered or a.message_id is null or cardinality(o.names)=0
      or jsonb_array_length(a.entries)<>cardinality(o.names) then
    raise exception 'STALE';
  end if;

  -- A recoverable outbox for the board edit and the next user's ping.
  if p_action in ('deliver','sent','failed') then
    if info is null or (info->>'revision')::int is distinct from p_revision or p_lease is null then
      raise exception 'STALE';
    end if;
    if a.turn_delivered=p_revision then return '{"done":true}'::jsonb; end if;
    if p_action='deliver' then
      if a.lease_until>now() then raise exception 'BUSY'; end if;
      update public.flockville_selection_announcement set lease=p_lease,lease_until=now()+interval '45 seconds' where id=1;
      return jsonb_build_object('entries',a.entries,'message',a.message_id,'turns',info);
    end if;
    if a.lease is distinct from p_lease then raise exception 'STALE'; end if;
    if p_action='sent' and coalesce(p_message,'') !~ '^[1-9][0-9]{14,20}$' then raise exception 'INVALID'; end if;
    update public.flockville_selection_announcement set lease=null,lease_until=null,
      message_id=case when p_action='sent' then p_message else message_id end,
      turn_delivered=case when p_action='sent' then p_revision else turn_delivered end where id=1;
    return '{"done":true}'::jsonb;
  end if;

  if p_action in ('start','start_private') then
    if info is not null then raise exception 'STALE'; end if;
    phase := 'live';
    shared := p_action='start';
  else
    if info is null or (info->>'revision')::int is distinct from p_revision then raise exception 'STALE'; end if;
    phase := info->>'state';
    shared := (info->>'shared')::boolean;
    if phase='complete' then raise exception 'STALE'; end if;
    if p_action='pause' and phase='live' then phase:='paused';
    elsif p_action='resume' and phase='paused' then phase:='live';
    elsif p_action in ('menu','claim','record') and phase='live' then null;
    else raise exception 'CLOSED'; end if;
  end if;
  if a.lease_until>now() and p_action<>'menu' then raise exception 'BUSY'; end if;

  -- Verify the entire published prefix against the saved draw. Never trust
  -- client-supplied ranks, team availability, role IDs or substitute names.
  if s.discord_role_id is distinct from '1141436046073155595' or
     s.board#>>'{source,guild}' is distinct from '715769614730133575' or
     s.board#>>'{source,role}' is distinct from s.discord_role_id then raise exception 'ROSTER'; end if;
  select 32-jsonb_array_length(s.board->'held')-count(*)::int into capacity
    from jsonb_array_elements(s.board->'members') m
    where coalesce(m->>'team','')<>'' and not (s.board->'order' ? (m->>'id'));
  active:=cardinality(o.names);
  if least(capacity,jsonb_array_length(s.board->'order'))<>active then raise exception 'REPOST'; end if;
  select coalesce(array_agg(code),'{}') into taken from (
    select jsonb_array_elements_text(s.board->'held') code union all
    select m->>'team' from jsonb_array_elements(s.board->'members') m where coalesce(m->>'team','')<>''
  ) as choices;
  if not (taken <@ codes) or cardinality(taken)<>(select count(distinct t) from unnest(taken) t)
    then raise exception 'ROSTER'; end if;
  allowed:=array(select unnest(codes) except select unnest(taken));

  for i in 0..active-1 loop
    member_id:=s.board->'order'->>i;
    select m.value, m.ord-1 into strict seat,member_index
      from jsonb_array_elements(s.board->'members') with ordinality m(value,ord)
      where m.value->>'id'=member_id;
    linked:=case when member_id ~ '^d[1-9][0-9]{14,20}$' then substr(member_id,2) end;
    if seat->>'name' is distinct from o.names[i+1] or linked is distinct from a.entries->i->>'discord_id'
      then raise exception 'REPOST'; end if;
    if coalesce(seat->>'team','')<>'' then
      -- Prior private choices are marked filled, never disclosed.
      teams:=teams||jsonb_build_array(coalesce(info->'teams'->>i,'SET'));
    elsif current_pick is null and p_action in ('menu','claim','record') then
      if i+1 is distinct from (info->>'next')::int then raise exception 'STALE'; end if;
      if p_action<>'record' and (linked is null or p_user is distinct from linked) then raise exception 'NOT_YOURS'; end if;
      if p_action='menu' then return jsonb_build_object('pick',i+1,'available',allowed); end if;
      if p_team is null or not (p_team=any(allowed)) then raise exception 'TAKEN'; end if;
      s.board:=jsonb_set(s.board,array['members',member_index::text,'team'],to_jsonb(p_team));
      teams:=teams||jsonb_build_array(p_team);
      -- The next empty slot is the next coach, never a second claim.
      p_action:='advanced';
    else
      if current_pick is null then current_pick:=i+1; end if;
      teams:=teams||'[null]'::jsonb;
    end if;
  end loop;
  if p_action in ('menu','claim','record') then raise exception 'STALE'; end if;
  if current_pick is null then phase:='complete'; end if;
  update public.flockville_team_selection set board=s.board,revision=s.revision+1,updated_at=now()
    where id=1 returning revision into s.revision;
  info:=jsonb_build_object('revision',s.revision,'state',phase,'next',current_pick,'teams',teams,'shared',shared);
  update public.flockville_selection_announcement set turn_state=info,lease=null,lease_until=null where id=1;
  update public.flockville_team_order set turns=case when shared then info-'shared' else null end where id=1;
  return jsonb_build_object('revision',s.revision,'state',phase);
end $$;
revoke all on function public.flockville_turn(text,int,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.flockville_turn(text,int,text,text,uuid,text) to service_role;
notify pgrst,'reload schema';
