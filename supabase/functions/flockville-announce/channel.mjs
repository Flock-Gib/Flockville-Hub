// This bot posts to exactly one text/announcement channel. IDs never come from the browser.
export const GUILD = "715769614730133575";
export const CHANNEL = "1389327755115495525";
export const API = "https://discord.com/api/v10";
export const snowflake = id => typeof id === "string" && /^[1-9][0-9]{14,20}$/.test(id);
export class DeliveryError extends Error {}

export async function discord(token, request, path, options = {}) {
  if (!token) throw new DeliveryError("Set the league bot token in Supabase.");
  const result = await request(API + path, {
    ...options, redirect: "error", signal: AbortSignal.timeout(6000),
    headers: {Authorization: "Bot " + token, "Content-Type": "application/json"},
  });
  if (result.status === 401) throw new DeliveryError("Check the league bot token in Supabase.");
  if (result.status === 429) throw new DeliveryError("Discord is rate limiting the bot. Try again in a minute.");
  if (result.status === 403) throw new DeliveryError("Give the bot View Channel, Send Messages and Embed Links in the selection channel.");
  if (result.status === 404 && options.method === "PATCH" && (await result.json()).code === 10008) return null;
  if (!result.ok) throw new DeliveryError("Discord could not access the selection channel. Check the bot installation and channel permissions.");
  const data = await result.json();
  if (!data) throw new DeliveryError("Discord returned an empty response. Retry the update.");
  return data;
}

// Resolve @everyone, combined role overrides, then the bot-specific override.
// This checks the bot's own membership only and never reads channel messages.
export async function checkChannel(token, request = fetch) {
  const get = path => discord(token, request, path);
  const [channel, me, roles] = await Promise.all([
    get("/channels/" + CHANNEL), get("/users/@me"), get("/guilds/" + GUILD + "/roles"),
  ]);
  if (channel.id !== CHANNEL || channel.guild_id !== GUILD || ![0,5].includes(channel.type))
    throw new DeliveryError("Check the configured Flockville text channel.");
  if (!me.bot || !snowflake(me.id)) throw new DeliveryError("Check the Discord bot identity.");
  const self = await get("/guilds/" + GUILD + "/members/" + me.id);
  const own = new Set(self.roles);
  let bits = roles.filter(r => r.id === GUILD || own.has(r.id))
    .reduce((p,r) => p | BigInt(r.permissions), 0n);
  if (!(bits & 8n)) {
    const apply = matches => {
      let allow = 0n, deny = 0n;
      for (const entry of channel.permission_overwrites || []) {
        if (matches(entry)) { allow |= BigInt(entry.allow); deny |= BigInt(entry.deny); }
      }
      bits = (bits & ~deny) | allow;
    };
    apply(o => o.id === GUILD);
    apply(o => o.type === 0 && own.has(o.id));
    apply(o => o.type === 1 && o.id === me.id);
    const missing = [[1024n,"View Channel"],[2048n,"Send Messages"],[16384n,"Embed Links"]]
      .filter(([bit]) => !(bits & bit)).map(([,name]) => name);
    if (missing.length) throw new DeliveryError("Allow the bot " + missing.join(", ") + " in the selection channel.");
  }
  return {ready: true};
}
