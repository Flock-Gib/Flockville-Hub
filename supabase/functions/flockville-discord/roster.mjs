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
    // Call the existing admin check as this user. No service-role access.
    const permission=await request(env.url+"/rest/v1/rpc/is_flockville_admin",{
      method:"POST",headers:{apikey:env.key,Authorization:auth,"Content-Type":"application/json"},
      body:"{}",signal:AbortSignal.timeout(6000),redirect:"error",
    });
    if (permission.status===401) return reply(401,{message:"Session expired."});
    if (!permission.ok || await permission.json()!==true) return reply(403,{message:"Commissioner access required."});
    const body=await req.json().catch(()=>null);
    if (!["servers","roles","members"].includes(body?.action)) return reply(400,{message:"Invalid action."});
    const token=env.token?.trim();
    if (!token) return reply(200,{configured:false});
    const get=path=>discord(path,token,request);
    if (body.action==="servers") {
      const [me,servers]=await Promise.all([get("/users/@me"),get("/users/@me/guilds?limit=200")]);
      if (!me.bot || !snowflake(me.id)) throw new DiscordError("Check the Discord application token.");
      return reply(200,{configured:true,botId:me.id,servers:servers.map(({id,name})=>({id,name}))});
    }
    const {guild,role}=body;
    if (!snowflake(guild)) return reply(400,{message:"Select a Discord server."});
    const roles=(await get("/guilds/"+guild+"/roles")).filter(r=>r.id!==guild&&!r.managed);
    if(body.action==="roles") return reply(200,{roles:roles.map(({id,name})=>({id,name})).sort((a,b)=>a.name.localeCompare(b.name))});
    if(!snowflake(role)||!roles.some(r=>r.id===role)) return reply(400,{message:"Choose an existing member role."});
    // Return only the selected role's human members. Resolve pagination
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
        if(u.bot||u.system||m.pending||!m.roles.includes(role))continue;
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
