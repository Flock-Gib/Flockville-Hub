// All Discord targets and the application identity are deployment settings.
export const APP="1588009615986000064", GUILD="715769614730133575", CHANNEL="1389327755115495525";
export const ROLE="1141436046073155595", API="https://discord.com/api/v10";
const BOARD="https://flockvillecfm.app/?page=selection";
const PATH="/channels/"+CHANNEL+"/messages";
export const snowflake=id=>typeof id==="string" && /^[1-9]\d{14,20}$/.test(id);
export class Problem extends Error {}
const teamNames = {
  "ARI": "Arizona Cardinals",
  "ATL": "Atlanta Falcons",
  "BAL": "Baltimore Ravens",
  "BUF": "Buffalo Bills",
  "CAR": "Carolina Panthers",
  "CHI": "Chicago Bears",
  "CIN": "Cincinnati Bengals",
  "CLE": "Cleveland Browns",
  "DAL": "Dallas Cowboys",
  "DEN": "Denver Broncos",
  "DET": "Detroit Lions",
  "GB": "Green Bay Packers",
  "HOU": "Houston Texans",
  "IND": "Indianapolis Colts",
  "JAX": "Jacksonville Jaguars",
  "KC": "Kansas City Chiefs",
  "LV": "Las Vegas Raiders",
  "LAC": "Los Angeles Chargers",
  "LAR": "Los Angeles Rams",
  "MIA": "Miami Dolphins",
  "MIN": "Minnesota Vikings",
  "NE": "New England Patriots",
  "NO": "New Orleans Saints",
  "NYG": "New York Giants",
  "NYJ": "New York Jets",
  "PHI": "Philadelphia Eagles",
  "PIT": "Pittsburgh Steelers",
  "SF": "San Francisco 49ers",
  "SEA": "Seattle Seahawks",
  "TB": "Tampa Bay Buccaneers",
  "TEN": "Tennessee Titans",
  "WAS": "Washington Commanders"
};
const afc = new Set("BAL BUF CIN CLE DEN HOU IND JAX KC LAC LV MIA NE NYJ PIT TEN".split(" "));
const noMentions={parse:[]};
const row=(...components)=>({type:1,components});
const button=(label,id,style=1)=>({type:2,style,label,custom_id:id});
const tag=(kind,v,team="")=>"fv:"+kind+":"+v+(team?":"+team:"");
const safe=s=>s.normalize("NFKC").replace(/[^\p{L}\p{N} .'-]/gu,"").trim().slice(0,48)||"Unlinked member";

async function discord(env,path,method="GET",payload) {
  if(!env.token)throw new Problem("The league bot token needs to be configured.");
  const r=await env.fetch(API+path,{
    method,headers:{Authorization:"Bot "+env.token,"Content-Type":"application/json"},
    body:payload?JSON.stringify(payload):undefined,redirect:"error",signal:AbortSignal.timeout(7500)
  });
  const data=await r.json().catch(()=>null);
  if(r.status===404 && method==="PATCH" && data?.code===10008 && path.startsWith(PATH+"/"))return null;
  if(r.status===403)throw new Problem("Check the bot’s channel access, Send Messages and Embed Links.");
  if(r.status===429)throw new Problem("Discord is busy. Retry the update shortly.");
  if(!r.ok||!data)throw new Problem("Discord could not confirm the request. Check the bot and retry.");
  return data;
}
export async function application(env) {
  const app=await discord(env,"/applications/@me");
  if(app.id!==APP || !/^[a-f0-9]{64}$/i.test(app.verify_key))throw new Problem("Check the Flockville bot’s application ID and key.");
  return app;
}
export async function connect(env) {
  const app=await application(env);
  const endpoint=env.url+"/functions/v1/flockville-turns";
  if(app.interactions_endpoint_url===endpoint)return;
  if(app.interactions_endpoint_url)
    throw new Problem("This bot already uses another interactions URL. It was left unchanged.");
  // Discord validates the signature handler with a PING before accepting it.
  try {
    const updated=await discord(env,"/applications/@me","PATCH",{interactions_endpoint_url:endpoint});
    if(updated.id===APP && updated.interactions_endpoint_url===endpoint)return;
  } catch { /* A timeout may follow a successful save. Verify before retrying. */ }
  if((await application(env)).interactions_endpoint_url!==endpoint)
    throw new Problem("Discord could not verify the interactions URL. In General Information, set Interactions Endpoint URL to "+endpoint+" and try again.");
}

export function menu(rev,info) {
  const lists=[true,false].map(isAfc=>{
    const options=Object.entries(teamNames).filter(([code])=>afc.has(code)===isAfc && info.available.includes(code))
      .map(([value,label])=>({value,label}));
    const conference=isAfc?"AFC":"NFC";
    return options.length?row({type:3,custom_id:tag("team",rev,conference),
      placeholder:conference+" · "+options.length+" available",min_values:1,max_values:1,options}):null;
  }).filter(Boolean);
  return {content:"**Pick #"+info.pick+"** · Choose an available team. You’ll confirm it before it locks.",components:lists};
}
export function confirmation(rev,info,code) {
  if(!Object.hasOwn(teamNames,code)||!info.available.includes(code))throw new Problem("That team is no longer available. Reopen the current pick.");
  return {content:"Lock in the **"+teamNames[code]+"** for pick #"+info.pick+"?",
    components:[row(button("Confirm "+code,tag("lock",rev,code),3),button("Change team",tag("change",rev),2))]};
}
export function receipt(code) {return "You selected the **"+teamNames[code]+"**. Your pick is locked.";}
const coach = entry => snowflake(entry.discord_id) ? "<@"+entry.discord_id+">" : safe(entry.name);

// Confirmed turns fill in order. A previously assigned slot is private and
// can follow the last confirmed pick, including at the end of the draw.
function latestPick(entries,turns) {
  const i=turns.teams.findLastIndex(code=>Object.hasOwn(teamNames,code));
  if(i<0)return "";
  return "**Pick #"+(i+1)+"**  ·  "+coach(entries[i])+" selected the **"+teamNames[turns.teams[i]]+"**.\n";
}
function order({entries,turns}) {
  const live=turns.state==="live";
  const list=entries.map((e,i)=>{
    const team=turns.teams[i];
    const label=team==="SET"?"Assigned":team?teamNames[team] : live && i+1===turns.next?"**ON THE CLOCK**":"";
    const member=coach(e);
    return "**"+String(i+1).padStart(2,"0")+"**  "+member+(label?"  ·  "+label:"");
  });
  const done=turns.teams.filter(Boolean).length;
  const title=live?"Pick #"+turns.next+" on the clock":turns.state==="paused"?"Selection paused":"Selection complete";
  return {content:"",embeds:[{color:live?0xf5c971:0xa781f2,author:{name:"FLOCKVILLE  •  TEAM SELECTION"},
    title,url:BOARD,description:list.join("\n"),footer:{text:done+" of "+list.length+" teams assigned  •  Madden 27"}}],
    components:[],allowed_mentions:noMentions};
}
export async function sendTurn(env,job) {
  const {message,entries,turns:t}=job;
  if(!snowflake(message))throw new Problem("Refresh the published order.");
  const send=async(path,method,body)=>{
    const response=await discord(env,path,method,body);
    if(response && (!snowflake(response.id)||response.channel_id!==CHANNEL))throw new Problem("Discord did not confirm the message.");
    return response;
  };
  const post=(body,nonce)=>send(PATH,"POST",{...body,nonce,enforce_nonce:true});
  const board=order(job);
  const published=await send(PATH+"/"+message,"PATCH",board) || await post(board,"fv-board-"+t.revision);
  const link="https://discord.com/channels/"+GUILD+"/"+CHANNEL+"/"+published.id;
  const latest=latestPick(entries,t);
  if(t.state==="live"){
    const entry=entries[t.next-1];
    const id=entry.discord_id;
    const target=snowflake(id)?"<@"+id+">, you’re on the clock.":"Commissioner, record the pick for **"+safe(entry.name)+"** on the Hub.";
    const action=snowflake(id)?[button("Choose team",tag("open",t.revision))]:[];
    await post({content:latest+"**Pick #"+t.next+" of "+entries.length+"**  ·  "+target,
      components:[row(...action,{type:2,style:5,label:"Selection order",url:link})],
      allowed_mentions:{parse:[],users:snowflake(id)?[id]:[]}},"fv-turn-"+t.revision);
  }else if(t.state==="complete"){
    await post({content:latest+"**Team selection complete.** [View the final order]("+link+")",allowed_mentions:noMentions},"fv-done-"+t.revision);
  }
  return published.id;
}
export async function replyPrivate(env,token,response) {
  // This endpoint uses only Discord's interaction token. Never forward bot
  // or Supabase credentials, and never log webhook URLs.
  const result=await env.fetch(API+"/webhooks/"+APP+"/"+encodeURIComponent(token)+"/messages/@original",{
    method:"PATCH",headers:{"Content-Type":"application/json"},redirect:"error",
    body:JSON.stringify({components:[],...response,allowed_mentions:noMentions}),signal:AbortSignal.timeout(5000)
  });
  if(!result.ok)throw new Error("Could not update the private interaction.");
}
