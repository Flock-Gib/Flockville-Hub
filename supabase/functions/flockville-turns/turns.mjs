import { APP, CHANNEL, GUILD, ROLE, Problem, application, connect, menu, confirmation, receipt, notice, sendTurn, replyPrivate, snowflake } from "./discord.mjs";

const messages={
  STALE:"That turn has ended. Use the latest message in the selection channel.",
  NOT_YOURS:"Only the coach on the clock can make this pick.",
  TAKEN:"That team is taken or reserved. Open the latest team menu.",
  ROSTER:"Sync the Flockville league role and publish the updated order.",
  REPOST:"The saved roster changed. Publish the current order first.",
  BUSY:"A Discord update is being sent. Try again in a few seconds.",
  CLOSED:"Team selection is paused."
};
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"POST, OPTIONS",
  "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Cache-Control":"no-store"};
const json=(status,data)=>Response.json(data,{status,headers:cors});
const errorText=e=>e instanceof Problem?e.message:"Could not verify the latest pick. Check the board before trying again.";
async function rpc(env,name,args,auth="") {
  const key=auth?env.anon:env.service;
  const res=await env.fetch(env.url+"/rest/v1/rpc/"+name,{
    method:"POST",headers:{apikey:key,Authorization:auth||"Bearer "+key,"Content-Type":"application/json"},
    body:JSON.stringify(args),signal:AbortSignal.timeout(7000),redirect:"error",cache:"no-store"
  });
  const value=await res.json();
  if(!res.ok){
    if(Object.hasOwn(messages,value?.message))throw new Problem(messages[value.message]);
    throw new Error("RPC refused");
  }
  return value;
}
function turn(env,p_action,p_revision,data={}){
  return rpc(env,"flockville_turn",{p_action,p_revision,...data});
}
async function dispatch(env,rev) {
  const lease={p_lease:crypto.randomUUID()};
  const job=await turn(env,"deliver",rev,lease);
  if(job.done)return;
  let message;
  try {
    message=await sendTurn(env,job);
  } catch(error) {
    await turn(env,"failed",rev,lease).catch(()=>{});
    throw error;
  }
  const record=()=>turn(env,"sent",rev,{...lease,p_message:message});
  await record().catch(record);
}

// Admin actions use the caller's JWT for authorization. A browser is never
// allowed to choose the recipient, seat, role, channel, lease or message.
async function admin(req,env) {
  const auth=req.headers.get("authorization");
  if(!auth?.startsWith("Bearer "))return json(401,{message:"Sign in as a commissioner."});
  const data=await req.json().catch(()=>null);
  const {action,revision,team}=data||{};
  if(!["setup","start","start_private","pause","resume","retry","record"].includes(action) ||
    !Number.isInteger(revision)||revision<(action==="setup"?0:1)||revision>2147483647 ||
    Object.keys(data).some(k=>!["action","revision","team"].includes(k)) ||
    (action==="record"?typeof team!=="string" || !/^[A-Z]{2,3}$/.test(team):team!==undefined))
    return json(400,{message:"Invalid turn request."});
  const ok=await rpc(env,"is_flockville_admin",{},auth).catch(()=>false);
  if(ok!==true)return json(403,{message:"Commissioner access required."});
  let version=revision;
  try{
    if(["setup","start","start_private","resume"].includes(action))await connect(env);
    if(action==="setup")return json(200,{ready:true});
    if(action!=="retry") {
      const result=await turn(env,action,revision,team?{p_team:team}:{});
      version=result.revision;
    }
  } catch(error){return json(409,{message:errorText(error)});}
  try{
    await dispatch(env,version);
    return json(200,{revision:version});
  }catch(error){
    return json(200,{revision:version,warning:"The board is saved. Retry Discord delivery. "+errorText(error)});
  }
}

const bytes=hex=>Uint8Array.from(hex.match(/../g),pair=>parseInt(pair,16));
function privateNotice(content) {
  return Response.json({type:4,data:{...notice(content),flags:64,allowed_mentions:{parse:[]}}});
}
async function act(env,interaction,kind,rev,arg) {
  const who={p_user:interaction.member.user.id};
  let response;
  try{
    if(kind==="lock"){
      const saved=await turn(env,"claim",rev,{...who,p_team:arg});
      response=receipt(arg);
      try {await dispatch(env,saved.revision);}
      catch {
        response.content="The commissioner can retry the Discord update from the Hub.";
      }
    } else {
      const info=await turn(env,"menu",rev,who);
      response=kind==="team"?confirmation(rev,info,interaction.data.values[0]):menu(rev,info);
    }
  }catch(e){response=notice(errorText(e));}
  const update=()=>replyPrivate(env,interaction.token,response);
  await update().catch(update).catch(()=>console.warn("Private turn receipt unavailable."));
}

// Discord calls the root URL without a Supabase JWT. Verify Ed25519 over the
// timestamp and exact request bytes before parsing any interaction, including PING.
export function makeHandler(settings) {
  const env={fetch:globalThis.fetch,...settings};
  let publicKey;
  async function loadKey(){
    const app=await application(env);
    return crypto.subtle.importKey("raw",bytes(app.verify_key),"Ed25519",false,["verify"]);
  }
  return async req=>{
    const path=new URL(req.url).pathname;
    if(path.endsWith("/admin")){
      if(req.method==="OPTIONS")return new Response(null,{headers:cors,status:204});
      if(req.method!=="POST")return json(405,{message:"Use POST."});
      return admin(req,env);
    }
    if(req.method!=="POST")return new Response(null,{status:405});
    const sig=req.headers.get("x-signature-ed25519");
    const ts=req.headers.get("x-signature-timestamp");
    const reject=()=>new Response(null,{status:401});
    if(!/^[\da-f]{128}$/i.test(sig||"")||!/^\d{10}$/.test(ts||"") ||
        Math.abs(Date.now()/1000-Number(ts))>300)return reject();
    if(Number(req.headers.get("content-length"))>131072)return reject();
    const raw=new Uint8Array(await req.arrayBuffer());
    if(raw.byteLength>131072)return reject();
    const data=new Uint8Array(ts.length+raw.length);
    data.set(new TextEncoder().encode(ts));
    data.set(raw,ts.length);
    try {
      publicKey??=loadKey().catch(e=>{publicKey=null;throw e});
      if(!await crypto.subtle.verify("Ed25519",await publicKey,bytes(sig),data))return reject();
    } catch {return reject();}
    let event;
    try {event=JSON.parse(new TextDecoder().decode(raw));}catch{return reject();}
    if(event?.type===1)return Response.json({type:1});
    const member=event?.member;
    if(event?.type!==3 || event.application_id!==APP || event.guild_id!==GUILD || event.channel_id!==CHANNEL ||
       event.message?.author?.id!==APP || !snowflake(member?.user?.id) || member.user.bot ||
       !Array.isArray(member.roles) || !member.roles.includes(ROLE) || !event.token)
      return privateNotice("Only Flockville coaches in the team selection channel can pick.");
    const match=/^fv:(open|change|team|lock):([1-9]\d{0,9})(?::([A-Z]{2,3}))?$/.exec(event.data?.custom_id);
    if(!match)return privateNotice("Use the latest Choose team button.");
    const [,kind,n,arg]=match;
    const select=kind==="team";
    const ephemeral=Boolean(event.message.flags & 64);
    if((kind==="open")===ephemeral || Number(n)>2147483647 ||
       event.data.component_type!==(select?3:2) ||
       (select?(!["AFC","NFC"].includes(arg)||event.data.values?.length!==1):kind==="lock"?!arg:!!arg))
      return privateNotice("Reopen the current pick.");
    // Only the initial public button creates a new (private) response.
    // Menu selections and confirmations update that same private message.
    env.waitUntil(act(env,event,kind,Number(n),arg));
    return Response.json(kind==="open"?{type:5,data:{flags:64}}:{type:6});
  };
}
