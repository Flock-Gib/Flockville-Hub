-- A deployment setting, outside the editable board JSON and the published order.
-- Only the database owner configures the role. SELECT uses the existing
-- commissioner-only policy. Normal saves and board resets keep this setting.
alter table public.flockville_team_selection
  add column discord_role_id text
  constraint flockville_discord_role_id_format check (discord_role_id ~ '^[0-9]{15,21}$');
revoke update (discord_role_id) on public.flockville_team_selection from public, anon, authenticated;
