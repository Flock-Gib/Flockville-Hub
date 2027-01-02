import { makeHandler } from "./turns.mjs";

Deno.serve(makeHandler({
  url: Deno.env.get("SUPABASE_URL"),
  anon: Deno.env.get("SUPABASE_ANON_KEY"),
  service: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  token: Deno.env.get("FLOCKVILLE_DISCORD_TOKEN")?.trim(),
  waitUntil: (task: Promise<void>) => EdgeRuntime.waitUntil(task),
}));
