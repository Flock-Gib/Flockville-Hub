import { handleAnnouncement } from "./announcement.mjs";

Deno.serve((request: Request) => handleAnnouncement(request, {
  url: Deno.env.get("SUPABASE_URL"),
  key: Deno.env.get("SUPABASE_ANON_KEY"),
  service: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  token: Deno.env.get("FLOCKVILLE_DISCORD_TOKEN")?.trim(),
}));
