-- Dashboard settings remain under the existing commissioner write policies.
alter table public.flockville_dashboard
  add column if not exists week_label text not null default '' check (length(week_label)<=32 and week_label !~ '[[:cntrl:]]'),
  add column if not exists advance_override_at timestamptz,
  add column if not exists advance_replaces_at timestamptz;

-- Only the published order and public broadcast contribute to the home page.
-- Generate the normal 10 PM dates in Eastern time, including DST weekends.
create or replace view public.flockville_home_activity with (security_invoker=true) as
select d.updated_at, d.season_year, d.week_label,
       coalesce(o.turns->>'state'='live',false) as selection_live,
       coalesce(l.status='live' and l.updated_at>now()-interval '90 seconds',false) as lottery_live,
       case when d.advance_override_at>now() then d.advance_override_at else (
         select min(slot) from (
           select ((now() at time zone 'America/New_York')::date + day_offset + time '22:00')
                   at time zone 'America/New_York' as slot
           from generate_series(0,7) day_offset
         ) days
         where extract(isodow from slot at time zone 'America/New_York') in (1,3,5)
           and slot>greatest(now(),d.advance_replaces_at)
       ) end as next_at
from (values(1)) as site(id)
left join public.flockville_dashboard d on d.id=site.id
left join public.flockville_team_order o on o.id=site.id
left join public.flockville_live l on l.id=site.id;
revoke all on public.flockville_home_activity from public,anon,authenticated;
grant select on public.flockville_home_activity to anon,authenticated;

-- A double-click or a retry from another device must not post the same
-- published advance twice. No credentials or roster data are kept here.
create table if not exists public.flockville_advance_posts (
  dashboard_version timestamptz not null,
  deadline timestamptz not null,
  message_id text check (message_id ~ '^[1-9][0-9]{14,20}$'),
  primary key (dashboard_version,deadline)
);
alter table public.flockville_advance_posts enable row level security;
revoke all on public.flockville_advance_posts from public,anon,authenticated;
grant select, insert, update(message_id), delete on public.flockville_advance_posts to service_role;
notify pgrst,'reload schema';
