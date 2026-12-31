// A role reader, invoked by the commissioner. No gateway connection, channel
// reads, messages, automated DMs, or Discord writes. Never log response bodies.
const snowflake = id => typeof id === "string" && /^[0-9]{15,21}$/.test(id);
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const reply = (status, data) => Response.json(data, {status,headers});
class DiscordError extends Error {}
async function discord(path,token,request) {
  const response = await request("https://discord.com/api/v10" + path, {
    headers:{Authorization:"Bot " + token}, redirect:"error", signal:AbortSignal.timeout(9000),
  });
  if (response.status === 429) throw new DiscordError("Discord is rate limiting requests. Try again in a minute.");
  if (response.status === 401) throw new DiscordError("Check the bot token in Supabase Edge Function Secrets.");
  if (response.status === 403) throw new DiscordError("Check the bot’s server membership and enable Server Members Intent.");
  if (!response.ok) throw new DiscordError("Discord could not load this server or role. Check the bot installation.");
  return response.json();
}
export async function handleRoster(req, env, request=fetch) {
  if (req.method === "OPTIONS") return new Response(null,{status:204,headers});
  if (req.method !== "POST") return reply(405,{message:"Use POST."});
  const auth=req.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return reply(401,{message:"Sign in again."});
  try {
    // Under the caller's JWT, selection_read only returns a row when
    // is_flockville_admin() succeeds. Never fetch the private board itself.
    const settings=await request(env.url+"/rest/v1/flockville_team_selection?id=eq.1&select=discord_role_id",{
      headers:{apikey:env.key,Authorization:auth},
      signal:AbortSignal.timeout(6000),redirect:"error",cache:"no-store",
    });
    if (settings.status===401) return reply(401,{message:"Session expired."});
    if (!settings.ok && settings.status!==403) return reply(503,{message:"Could not load the league’s roster setting."});
    const rows=settings.ok ? await settings.json() : [];
    if (!Array.isArray(rows) || rows.length!==1) return reply(403,{message:"Commissioner access required."});
    const role=rows[0].discord_role_id;
    if (!snowflake(role)) return reply(409,{message:"The league’s Discord role has not been configured."});
    const body=await req.json().catch(()=>null);
    if (!["servers","roles","members"].includes(body?.action)) return reply(400,{message:"Invalid action."});
    // A stale client may still send its previous selection. Never let
    // client data choose the filter, even for an authorized commissioner.
    if (body.role!==undefined && body.role!==role)
      return reply(403,{message:"This roster is locked to the league role. Refresh Discord servers."});
    const token=env.token?.trim();
    if (!token) return reply(200,{configured:false});
    const get=path=>discord(path,token,request);
    if (body.action==="servers") {
      const [me,servers]=await Promise.all([get("/users/@me"),get("/users/@me/guilds?limit=200")]);
      if (!me.bot || !snowflake(me.id)) throw new DiscordError("Check the Discord application token.");
      return reply(200,{configured:true,botId:me.id,servers:servers.map(({id,name})=>({id,name}))});
    }
    const {guild}=body;
    if (!snowflake(guild) || guild===role) return reply(400,{message:"Select the league’s Discord server."});
    // Recheck the role on every import. No name matching or all-members fallback.
    const allowed=(await get("/guilds/"+guild+"/roles")).find(r=>r.id===role);
    if (!allowed) return reply(409,{message:"The league role was not found on this server. Choose the Flockville server or check the role ID."});
    if (body.action==="roles") return reply(200,{roles:[{id:role,name:allowed.name}]});
    // Return only the configured role's human members. Resolve pagination
    // without converting snowflakes to unsafe JavaScript numbers.
    const members=new Map();
    let cursor="0";
    for (let page=0;page<50;page++) {
      const chunk=await get(`/guilds/${guild}/members?limit=1000&after=${cursor}`);
      let next=cursor;
      for(const m of chunk){
        const u=m.user;
        if(!snowflake(u?.id)) throw new DiscordError("Discord returned an incomplete roster. Try again.");
        if(BigInt(u.id)>BigInt(next)) next=u.id;
        if(u.bot||u.system||m.pending||!Array.isArray(m.roles)||!m.roles.includes(role))continue;
        members.set(u.id,{id:u.id,name:"@"+u.username+(u.discriminator && u.discriminator!=="0"?"#"+u.discriminator:"")});
      }
      if(chunk.length<1000) return reply(200,{members:[...members.values()].sort((a,b)=>a.name.localeCompare(b.name))});
      if(next===cursor) break;
      cursor=next;
    }
    throw new DiscordError("The role scan did not finish. No partial roster was imported.");
  } catch(err) {
    return reply(502,{message:err instanceof DiscordError ? err.message : "Unable to finish the Discord request. Try again."});
  }
}
