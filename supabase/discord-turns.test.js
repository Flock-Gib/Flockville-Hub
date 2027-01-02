const {test}=require("node:test");
const assert=require("node:assert/strict");
const {generateKeyPairSync,sign}=require("node:crypto");
const {makeHandler}=require("./functions/flockville-turns/turns.mjs");
const {APP,API,CHANNEL,GUILD,ROLE,sendTurn,menu}=require("./functions/flockville-turns/discord.mjs");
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
  assert.match(d.webhooks.at(-1).content,/Only the coach/);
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
  assert.match(d.webhooks.at(-1).content,/Baltimore Ravens/);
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
  assert.ok(ping.body.content.includes("**Pick #1**  ·  <@"+first+"> selected the **Baltimore Ravens**."));
  assert.ok(ping.body.content.includes("<@"+next+">, you’re on the clock."));
  assert.equal(ping.method,"POST");assert.deepEqual(ping.body.allowed_mentions,{parse:[],users:[next]});
  assert.equal(ping.body.components[0].components[0].custom_id,"fv:open:21");assert.equal(ping.body.enforce_nonce,true);
  await d.event(confirm);
  assert.match(d.webhooks.at(-1).content,/ended/);assert.equal(d.messages.length,2);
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
  assert.doesNotMatch(initial.content,/selected|Reserved|SET/);
  assert.deepEqual(initial.allowed_mentions,{parse:[],users:[first]});
  const final=await send("complete",["BAL","GB","SET"],null,23);
  assert.ok(final.content.includes("**Pick #2**  ·  <@"+next+"> selected the **Green Bay Packers**."));
  assert.match(final.content,/Team selection complete/);
  assert.doesNotMatch(final.content,/Reserved|SET/);
  assert.deepEqual(final.allowed_mentions,{parse:[]});
  assert.equal(d.messages.filter(m=>m.method==="POST").length,2);
  const manual=await send("complete",["BAL","GB","CHI"],null,24);
  assert.match(manual.content,/Reserved selected the \*\*Chicago Bears/);
});
