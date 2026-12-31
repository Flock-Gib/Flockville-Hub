import { handleRoster } from "./roster.mjs";

Deno.serve((request: Request) => handleRoster(request, {
  url: Deno.env.get("SUPABASE_URL"),
  key: Deno.env.get("SUPABASE_ANON_KEY"),
  token: Deno.env.get("FLOCKVILLE_DISCORD_TOKEN"),
}));
