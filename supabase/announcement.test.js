const test = require("node:test");
const assert = require("node:assert/strict");
const env = {url:"https://db.test",key:"public",service:"service-only",token:"discord-only"};
const guild = "715769614730133575", channel = "1389327755115495525";
const base = "https://discord.com/api/v10/channels/"+channel+"/messages";
const message = "1234567890123456789";
const id = "934567890123456789";

function setup() {
  const d = {
    admin:true,revision:2,
    state:{version:0,delivered:0,message_id:null,lease:null},
    entries:[{name:"@A",discord_id:id},{name:"B",discord_id:null}],
    writes:[],publish:[],calls:[],errors:[],
  };
  const dto = () => ({version:d.state.version,delivered:d.state.delivered,message_id:d.state.message_id});
  const http = async(url,options)=>{
    d.calls.push(url);
    const uri=new URL(url), query=uri.searchParams, body=options.body && JSON.parse(options.body);
    const fail=(status,code)=>Response.json({message:"private-response",code},{status});
    try {
      assert.equal(options.redirect,"error");
      if (uri.origin===env.url) {
        const elevated=options.method==="PATCH";
        assert.equal(options.headers.apikey,elevated?env.service:env.key);
        assert.equal(options.headers.Authorization,elevated?"Bearer service-only":"Bearer caller");
        if(uri.pathname.endsWith("/is_flockville_admin")) return Response.json(d.admin);
        if(uri.pathname.endsWith("/save_flockville_selection")) {
          assert.equal(body.p_board,null);
          assert.equal(elevated,false);
          if(body.p_revision!==d.revision)return fail(400,"P0001");
          d.publish.push(body);
          d.state.version=++d.revision;
          d.state.entries=body.p_action==="publish"?structuredClone(d.entries):[];
          if(!d.state.entries.length && !d.state.message_id)d.state.delivered=d.revision;
          return Response.json(d.revision);
        }
        assert.equal(uri.pathname,"/rest/v1/flockville_selection_announcement");
        if(!elevated)return Response.json([dto()]);
        if(query.get("version")!=="eq."+d.state.version)return Response.json([]);
        if(body.lease){
          assert.match(query.get("or"),/lease_until.is.null,lease_until.lt/);
          assert.equal(query.get("delivered"),"lt."+d.state.version);
          if(d.state.lease || d.state.delivered===d.state.version)return Response.json([]);
          Object.assign(d.state,body);
          return Response.json([{...dto(),entries:d.state.entries}]);
        }
        assert.equal(query.get("lease"),"eq."+d.state.lease);
        if(body.delivered && d.dropReceipt) {d.dropReceipt=false;return fail(502);}
        Object.assign(d.state,body);
        return Response.json([dto()]);
      }
      assert.equal(options.headers.Authorization,"Bot discord-only");
      assert.equal(options.headers.apikey,undefined);
      assert.ok([base,base+"/"+message].includes(url));
      d.writes.push({url,method:options.method,body});
      if(d.discordFailure) return fail(...d.discordFailure);
      if(d.deleted && options.method==="PATCH")return fail(404,10008);
      return Response.json({id:message,channel_id:channel});
    } catch(e){d.errors.push(e);throw e;}
  };
  d.run=async (action,revision=d.revision,extra={},auth=true)=>{
    const {handleAnnouncement}=await import("./functions/flockville-announce/announcement.mjs");
    const req=new Request("https://edge.test",{method:"POST",headers:auth?{authorization:"Bearer caller"}:{},
      body:JSON.stringify({action,revision,...extra})});
    const response=await handleAnnouncement(req,env,http);
    if(d.errors.length)throw d.errors[0];
    const result=await response.json();
    assert.doesNotMatch(JSON.stringify(result),/discord-only|service-only|private-response|discord_id|entries|934567890123456789/);
    return {code:response.status,...result};
  };
  return d;
}

test("only a verified commissioner can publish, without choosing a channel, message or recipients",async()=>{
  const d=setup();
  assert.equal((await d.run("publish",2,{},false)).code,401);
  for(const extra of [{channel:"other"},{entries:[]},{message_id:message},{board:{}}])
    assert.equal((await d.run("publish",2,extra)).code,400);
  for(const action of ["save","preview","generate","copy","sync"])
    assert.equal((await d.run(action)).code,400);
  assert.equal(d.calls.length,0);
  d.admin=false;
  for (const action of ["publish","check","retry","withdraw","reset"])
    assert.equal((await d.run(action)).code,403);
  d.admin=true;
  assert.equal((await d.run("publish",1)).code,409);
  assert.equal(d.publish.length,0);
  assert.equal(d.writes.length,0);
});

test("default publication and retries list linked coaches without notifying the entire roster",async()=>{
  const d=setup();
  assert.equal((await d.run("publish",2,{notify:[id]})).code,400);
  assert.equal((await d.run("retry",2,{notify:true})).code,400);
  const result=await d.run("publish");
  assert.equal(result.status.delivered,3);
  const opening=d.writes[0].body;
  assert.equal(opening.content,"");
  assert.ok(opening.embeds[0].description.includes("<@"+id+">"));
  assert.equal(opening.embeds[0].image.url,"https://flockvillecfm.app/assets/league/wings.webp");
  assert.equal(opening.embeds[0].author.icon_url,"https://flockvillecfm.app/assets/league/crest.webp");
  assert.equal(opening.components[0].components[0].url,opening.embeds[0].url);
  assert.deepEqual(d.writes[0].body.allowed_mentions,{parse:[],users:[]});
});

test("first confirmation posts numbered members once, republication edits in place and withdraw clears names",async()=>{
  const d=setup();
  d.dropReceipt=true;
  const first=await d.run("publish",2,{notify:true});
  assert.equal(first.status.message_id,message);
  assert.equal(first.status.delivered,3);
  assert.equal(d.writes.length,1);
  const {body,url,method}=d.writes[0];
  assert.equal(method,"POST");
  assert.equal(url,base);
  assert.ok(body.enforce_nonce);
  assert.ok(body.nonce.length<=25);
  assert.ok(body.content.includes("`01`  <@"+id+">\n`02`  B"));
  assert.deepEqual(body.allowed_mentions,{parse:[],users:[id]});
  assert.equal(body.embeds[0].url,"https://flockvillecfm.app/?page=selection");
  assert.equal(body.embeds[0].color,0x9954ee);
  await d.run("retry",3);
  assert.equal(d.writes.length,1);
  d.entries.reverse();
  await d.run("publish");
  assert.equal(d.writes[1].method,"PATCH");
  assert.equal(d.writes[1].url,base+"/"+message);
  assert.deepEqual(d.writes[1].body.allowed_mentions,{parse:[],users:[]});
  assert.match(d.writes[1].body.embeds[0].description,/`01`  B/);
  await d.run("withdraw");
  assert.equal(d.writes[2].method,"PATCH");
  assert.equal(d.writes[2].body.content,"");
  assert.doesNotMatch(JSON.stringify(d.writes[2].body),/934567890123456789/);
  assert.match(d.writes[2].body.embeds[0].title,/withdrawn/);
});

test("retry uses the immutable snapshot, handles stale and simultaneous requests and never redraws",async()=>{
  const d=setup();
  d.discordFailure=[403,50013];
  const failed=await d.run("publish");
  assert.match(failed.warning,/Send Messages/);
  assert.equal(failed.revision,3);
  assert.equal(d.state.lease,null);
  d.discordFailure=null;
  d.entries.push({name:"new private entry"});
  await Promise.all([d.run("retry",3),d.run("retry",3)]);
  assert.equal(d.writes.length,2);
  assert.deepEqual(d.writes[0].body,d.writes[1].body);
  assert.equal(d.publish.length,1);
  await d.run("retry",2);
  assert.equal(d.writes.length,2);
});

test("only Unknown Message allows a replacement, never create a post just to take one down",async()=>{
  const d=setup();
  await d.run("reset");
  assert.equal(d.writes.length,0);
  await d.run("publish");
  for(const failure of [[404,10003],[429,0],[500,0]]){
    d.discordFailure=failure;
    const result=await d.run("publish");
    assert.ok(result.warning);
    assert.equal(d.writes.at(-1).method,"PATCH");
  }
  assert.equal(d.writes.length,4);
  d.discordFailure=null;
  d.deleted=true;
  await d.run("retry");
  assert.deepEqual(d.writes.slice(-2).map(w=>w.method),["PATCH","POST"]);
  assert.deepEqual(d.writes.at(-1).body.allowed_mentions.users,[]);
  await d.run("withdraw");
  assert.equal(d.writes.at(-1).method,"PATCH");
  assert.equal(d.state.message_id,null);
});

test("manual names cannot mention a role, user, or everyone, even at all 32 slots",async()=>{
  const {messageFor}=await import("./functions/flockville-announce/announcement.mjs");
  const entries=Array.from({length:32},(_,i)=>({name:(i+" <@"+id+"> @here <@&789> @everyone\n**").padEnd(64,"x")}));
  const payload=messageFor(entries,false);
  assert.deepEqual(payload.allowed_mentions,{parse:[],users:[]});
  assert.doesNotMatch(JSON.stringify(payload),/<@|@everyone|@here/);
  assert.ok(payload.content.length<=2000);
  assert.ok(payload.embeds[0].description.length<=4096);
  assert.equal((JSON.stringify(payload).match(/`\d\d`/g)||[]).length,32);
});

test("channel permission check only reads the fixed channel, guild roles, and the bot's membership",async()=>{
  const {checkChannel}=await import("./functions/flockville-announce/channel.mjs");
  const overwrites=[{id:guild,deny:"2048",allow:"0",type:0}];
  const http=async(url,options)=>{
    assert.equal(options.method,undefined);
    assert.equal(options.headers.Authorization,"Bot discord-only");
    if(url.endsWith("/channels/"+channel))return Response.json({id:channel,guild_id:guild,type:0,permission_overwrites:overwrites});
    if(url.endsWith("/users/@me"))return Response.json({id,bot:true});
    if(url.endsWith("/guilds/"+guild+"/roles"))return Response.json([{id:guild,permissions:"19456"}]);
    assert.ok(url.endsWith("/guilds/"+guild+"/members/"+id));
    return Response.json({roles:[]});
  };
  await assert.rejects(checkChannel(env.token,http),/Send Messages/);
  overwrites.push({id,type:1,allow:"2048",deny:"0"});
  assert.deepEqual(await checkChannel(env.token,http),{ready:true});
});

test("an opt-in notification keeps every linked coach even after 31 long manual names",async()=>{
  const {messageFor}=await import("./functions/flockville-announce/announcement.mjs");
  const entries=Array.from({length:31},()=>({name:"𝙎".repeat(64)}));
  entries.push({name:"Final coach",discord_id:id});
  const payload=messageFor(entries,false);
  assert.equal(payload.content,"<@"+id+">");
  assert.deepEqual(payload.allowed_mentions,{parse:[],users:[id]});
  const roster=payload.embeds[0].description;
  assert.ok(roster.length<=4096 && roster.isWellFormed());
  assert.equal(roster.split("\n\n").length,4);
  assert.ok(roster.endsWith("`32`  <@"+id+">"));
  const edit=messageFor(entries,true);
  assert.deepEqual(edit.allowed_mentions,{parse:[],users:[]});
  assert.equal(edit.embeds[0].description,roster);
});
