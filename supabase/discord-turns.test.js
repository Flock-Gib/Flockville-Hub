const {test}=require("node:test");
const assert=require("node:assert/strict");
const {generateKeyPairSync,sign}=require("node:crypto");
const {makeHandler}=require("./functions/flockville-turns/turns.mjs");
const {APP,API,CHANNEL,GUILD,ROLE,sendTurn,menu,confirmation,receipt}=require("./functions/flockville-turns/discord.mjs");
const S=require("../flockville-draft-lottery/team-selection.js");
const first="111111111111111111", next="222222222222222222", msg="333333333333333333";
const url="https://unit.example", base=url+"/functions/v1/flockville-turns";
const {privateKey,publicKey}=generateKeyPairSync("ed25519");
const verification=publicKey.export({type:"spki",format:"der"}).subarray(-32).toString("hex");
function setup(){
  const d={admin:true, endpoint:null, calls:[],webhooks:[],messages:[],jobs:[],rpc:[],rev:20,locked:false};
  const env=d.env={url,anon:"anon",service:"service",token:"bot",waitUntil:p=>d.jobs.push(p),fetch:async(uri,opts)=>{
    const body=opts.body&&JSON.parse(opts.body);
    const response=v=>Response.json(v);
    d.calls.push({uri,body});
    if(uri===url+"/rest/v1/rpc/is_flockville_admin"){
      assert.equal(opts.headers.Authorization,"Bearer login");assert.equal(opts.headers.apikey,"anon");
      return response(d.admin);
    }
    if(uri===url+"/rest/v1/rpc/flockville_turn"){
      assert.equal(opts.headers.Authorization,"Bearer service");
      d.rpc.push(body);
      if(body.p_revision!==d.rev)return Response.json({message:"STALE"},{status:400});
      if(body.p_user && body.p_user!==first)return Response.json({message:"NOT_YOURS"},{status:400});
      if(body.p_action==="menu")return response({pick:1,available:["BAL","NYG","NE"]});
      if(body.p_action==="deliver")return response({message:msg,entries:[{name:"A",discord_id:first},{name:"B",discord_id:next}],
        turns:{revision:d.rev,teams:d.locked?["BAL",null]:[null,null],state:"live",next:d.locked?2:1}});
      if(["sent","failed"].includes(body.p_action))return response({done:true});
      if(body.p_action==="claim")d.locked=true;
      return response({revision:++d.rev});
    }
    if(uri.startsWith(API+"/webhooks/")){
      assert(!opts.headers.Authorization);
      d.webhooks.push(body);return response({});
    }
    assert.equal(opts.headers.Authorization,"Bot bot");
    if(uri===API+"/applications/@me"){
      if(opts.method==="PATCH")d.endpoint=body.interactions_endpoint_url;
      return response({id:APP,verify_key:verification,interactions_endpoint_url:d.endpoint});
    }
    assert(uri.startsWith(API+"/channels/"+CHANNEL+"/messages"));
    d.messages.push({body,method:opts.method});
    if(d.fail)return Response.json({code:50013},{status:403});
    if(d.deleted&&opts.method==="PATCH")return Response.json({code:10008},{status:404});
    return response({id:msg,channel_id:CHANNEL});
  }};
  const handle=d.handle=makeHandler(env);
  d.manage=async(body,auth=true)=>handle(new Request(base+"/admin",{method:"POST",
    headers:auth?{authorization:"Bearer login"}:{},body:JSON.stringify(body)}));
  d.event=async(event,{bad=false,age=0}={})=>{
    const raw=JSON.stringify(event),ts=String(Math.floor(Date.now()/1000)-age);
    const sig=sign(null,Buffer.from(ts+raw),privateKey).toString("hex");
    const res=await handle(new Request(base,{method:"POST",headers:{"x-signature-timestamp":ts,"x-signature-ed25519":sig},body:bad?raw+" ":raw}));
    await Promise.all(d.jobs.splice(0));
    return res;
  };
  return d;
}
function component(custom_id="fv:open:20",user=first){
  return {type:3,application_id:APP,guild_id:GUILD,channel_id:CHANNEL,token:"private",
    member:{roles:[ROLE],user:{id:user}},message:{author:{id:APP},flags:custom_id.startsWith("fv:open")?0:64},
    data:{component_type:custom_id.includes(":team:")?3:2,custom_id}};
}
test("signed PING, stale timestamps, forged payloads, wrong guild, channel, role, bot and user",async()=>{
  const d=setup();
  assert.equal((await d.event({type:1},{bad:true})).status,401);
  assert.equal((await d.event({type:1},{age:360})).status,401);
  assert.deepEqual(await (await d.event({type:1})).json(),{type:1});
  for(const bad of [{guild_id:msg},{application_id:msg},{channel_id:msg},{member:{roles:[],user:{id:first}}},{message:{author:{id:msg}}}]){
    const reply=await (await d.event({...component(),...bad})).json();
    assert.equal(reply.type,4);assert.equal(reply.data.flags,64);
  }
  assert.equal(d.rpc.length,0);
  await d.event(component("fv:open:20",next));
  assert.match(d.webhooks.at(-1).embeds[0].description,/Only the coach/);
  assert.equal(d.messages.length,0);
});
test("32 teams fit two private menus. A selection can change until confirmed. Only the next coach is tagged.",async()=>{
  const all=menu(3,{pick:1,available:S.teams.map(t=>t.id)}).components;
  assert.deepEqual(all.map(r=>r.components[0].options.length),[16,16]);
  assert.deepEqual(all.flatMap(r=>r.components[0].options.map(o=>o.label)).sort(),S.teams.map(t=>t.name).sort());
  const d=setup();
  assert.deepEqual(await (await d.event(component())).json(),{type:5,data:{flags:64}});
  assert.deepEqual(d.webhooks[0].components.flatMap(r=>r.components[0].options.map(o=>o.value)),["BAL","NE","NYG"]);
  const choose=component("fv:team:20:AFC");
  choose.data.values=["BAL"];
  assert.deepEqual(await (await d.event(choose)).json(),{type:6});
  assert.match(d.webhooks.at(-1).embeds[0].title,/Baltimore Ravens/);
  assert.equal(d.messages.length,0);
  await d.event(component("fv:change:20"));
  assert.equal(d.webhooks.at(-1).components.length,2);
  const confirm=component("fv:lock:20:BAL");
  await d.event(confirm);
  assert.equal(d.rpc.filter(r=>r.p_action==="claim")[0].p_team,"BAL");
  assert.equal(d.messages.length,2);
  const [order,ping]=d.messages;
  assert.equal(order.method,"PATCH");assert.match(order.body.embeds[0].description,/Baltimore Ravens/);
  assert.deepEqual(order.body.allowed_mentions,{parse:[]});
  const pick=ping.body.embeds[0];
  assert.equal(pick.title,"Baltimore Ravens");
  assert.equal(pick.description,"Selected by <@"+first+">");
  assert.match(pick.author.name,/FLOCKVILLE.*PICK 01/);
  assert.equal(pick.thumbnail.url,"https://flockvillecfm.app/assets/team-logos/bal.png");
  assert.match(pick.footer.text,/AFC North.*1 pick left/);
  assert.ok(!ping.body.content.includes(first));
  const saved=d.webhooks.at(-1);
  assert.match(saved.embeds[0].author.name,/PICK LOCKED/);
  assert.deepEqual(saved.components,[]);
  assert.ok(ping.body.content.includes("<@"+next+">, you’re on the clock."));
  assert.equal(ping.method,"POST");assert.deepEqual(ping.body.allowed_mentions,{parse:[],users:[next]});
  assert.equal(ping.body.components[0].components[0].custom_id,"fv:open:21");assert.equal(ping.body.enforce_nonce,true);
  await d.event(confirm);
  assert.match(d.webhooks.at(-1).embeds[0].description,/ended/);
  assert.deepEqual(d.webhooks.at(-1).components,[]);assert.equal(d.messages.length,2);
});
test("admin must be verified, cannot pick a user or hijack another endpoint, and can verify the connection without a ping",async()=>{
  const d=setup(),body={action:"start",revision:20};
  assert.equal((await d.manage(body,false)).status,401);
  d.admin=false;assert.equal((await d.manage(body)).status,403);
  d.admin=true;assert.equal((await d.manage({...body,user:next})).status,400);
  d.endpoint="https://other.example";
  assert.equal((await d.manage(body)).status,409);
  assert.equal(d.endpoint,"https://other.example");assert.equal(d.rpc.length,0);
  d.endpoint=null;
  assert.equal((await d.manage({action:"setup",revision:0})).status,200);
  assert.equal(d.endpoint,base);assert.equal(d.messages.length,0);assert.equal(d.rpc.length,0);
  assert.equal((await d.manage(body)).status,200);
  assert.equal(d.endpoint,base);assert.deepEqual(d.messages[1].body.allowed_mentions.users,[first]);
});
test("failed send does not undo a claim, and finish/paused/manual messages cannot mass ping",async()=>{
  const d=setup();d.fail=true;
  await d.event(component("fv:lock:20:BAL"));assert.equal(d.locked,true);
  assert.equal(d.rpc.at(-1).p_action,"failed");
  assert.match(d.webhooks.at(-1).content,/retry/);
  d.fail=false;d.deleted=true;
  await d.manage({action:"retry",revision:21});
  assert.equal(d.rpc.at(-1).p_action,"sent");assert.equal(d.rpc.filter(r=>r.p_action==="claim").length,1);
  d.deleted=false;
  for(const state of ["paused","complete","live"]){
    d.messages.length=0;
    const entries=Array.from({length:32},()=>({name:"@everyone"+"h".repeat(60)}));
    await sendTurn(d.env,{message:msg,entries,turns:{state,revision:70,teams:Array(32).fill("TB"),next:1}});
    assert(d.messages[0].body.embeds[0].description.length<=4096);
    for(const m of d.messages){assert(!JSON.stringify(m).includes("@everyone"));assert(!m.body.allowed_mentions.users?.length)}
    assert.equal(d.messages.length,state==="paused"?1:2);
  }
});


test("public turn notices use the configured channel and show the last real pick without exposing private assignments",async()=>{
  const d=setup();
  assert.equal(GUILD,"715769614730133575");
  assert.equal(CHANNEL,"1389327755115495525");
  const entries=[{name:"Morgan",discord_id:first},{name:"Jamie",discord_id:next},{name:"Reserved"}];
  const send=async(state,teams,nextPick,revision)=>{
    await sendTurn(d.env,{message:msg,entries,turns:{state,teams,next:nextPick,revision}});
    return d.messages.at(-1).body;
  };
  const initial=await send("live",[null,null,"SET"],1,21);
  assert.doesNotMatch(JSON.stringify(initial),/Selected by|Reserved|SET|team-logos/);
  assert.equal(initial.embeds[0].title,"Team selection is live");
  assert.deepEqual(initial.allowed_mentions,{parse:[],users:[first]});
  const final=await send("complete",["BAL","GB","SET"],null,23);
  const last=final.embeds[0];
  assert.equal(last.title,"Green Bay Packers");
  assert.equal(last.description,"Selected by <@"+next+">");
  assert.match(last.author.name,/PICK 02/);
  assert.match(last.footer.text,/NFC North.*Final pick/);
  assert.match(last.image.url,/wings\.webp$/);
  assert.equal(final.components[0].components[0].url,"https://discord.com/channels/"+GUILD+"/"+CHANNEL+"/"+msg);
  assert.match(final.content,/Team selection complete/);
  assert.doesNotMatch(JSON.stringify(final),/Reserved|SET/);
  assert.deepEqual(final.allowed_mentions,{parse:[]});
  assert.equal(d.messages.filter(m=>m.method==="POST").length,2);
  const manual=await send("complete",["BAL","GB","CHI"],null,24);
  assert.equal(manual.embeds[0].description,"Selected by Reserved");
  assert.equal(manual.embeds[0].title,"Chicago Bears");
});

test("all 32 picker options, private previews, receipts and public cards share the correct mascot and division",async()=>{
  const {logos}=require("../flockville-draft-lottery/assets/team-logos/manifest.json");
  const available=S.teams.map(t=>t.id);
  const choices=menu(3,{pick:1,available}).components.flatMap(r=>r.components[0].options);
  const d=setup(), divisions=new Map();
  for(const [i,{label,value:code,description}] of choices.entries()){
    assert.match(description,/^(AFC|NFC) (North|South|East|West)$/);
    divisions.set(description,(divisions.get(description)||0)+1);
    const preview=confirmation(3,{pick:1,available},code);
    assert.equal(preview.components[0].components[0].custom_id,"fv:lock:3:"+code);
    assert.equal(preview.components[0].components[1].custom_id,"fv:change:3");
    await sendTurn(d.env,{message:msg,entries:[{discord_id:first},{discord_id:next}],
      turns:{revision:75+i,teams:[code,null],state:"live",next:2}});
    const ping=d.messages.at(-1).body;
    for(const body of [preview,receipt(code),ping]){
      const embed=body.embeds[0];
      assert.equal(embed.title,label);
      assert.equal(embed.thumbnail.url,"https://flockvillecfm.app/"+logos[code]);
      assert.ok(embed.footer.text.startsWith(description));
      assert.equal(embed.author.icon_url,"https://flockvillecfm.app/assets/league/crest.webp");
    }
    assert.equal(preview.embeds[0].color,0x9954ee);
    assert.equal(ping.embeds[0].color,0xf5c971);
    assert.equal(receipt(code).embeds[0].color,0xf5c971);
  }
  assert.equal(divisions.size,8);
  assert.ok([...divisions.values()].every(total=>total===4));
  assert.throws(()=>confirmation(3,{pick:1,available:["BAL"]},"ARI"),/no longer available/);
});

test("a full mobile board fits one embed, never shows a private team, and clears inapplicable controls",async()=>{
  const d=setup(),entries=S.teams.map(()=>({name:"𝙎".repeat(64)}));
  const send=(state,teams,next)=>sendTurn(d.env,{message:msg,entries,turns:{state,teams,next,revision:99}});
  const teams=S.teams.map(t=>t.id);
  await send("complete",teams,null);
  const embed=d.messages[0].body.embeds[0];
  assert.ok(embed.description.length<=4096 && embed.description.isWellFormed());
  assert.equal(embed.description.split("\n\n").length,4);
  for(const team of S.teams)assert.ok(embed.description.includes(team.name));
  const privateTeams=Array(32).fill("SET");
  await send("complete",privateTeams,null);
  assert.doesNotMatch(JSON.stringify(d.messages.slice(2)),/SET|team-logos|Selected by/);
  assert.equal(d.messages[3].body.embeds[0].title,"All teams assigned");
  privateTeams[4]=null;
  await send("live",privateTeams,5);
  assert.match(d.messages.at(-2).body.embeds[0].description,/ON THE CLOCK/);
  const manual=d.messages.at(-1).body;
  assert.match(manual.content,/Commissioner/);
  assert.deepEqual(manual.allowed_mentions,{parse:[],users:[]});
  assert.ok(manual.components[0].components.every(b=>b.style===5 && !b.custom_id));
  await send("paused",privateTeams,5);
  const paused=d.messages.at(-1).body;
  assert.doesNotMatch(paused.embeds[0].description,/ON THE CLOCK/);
  assert.match(paused.embeds[0].title,/paused/);
  assert.equal(paused.embeds[0].color,0x9954ee);
});
