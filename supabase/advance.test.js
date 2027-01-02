const {test}=require("node:test");
const assert=require("node:assert/strict");
const {handleAnnouncement}=require("./functions/flockville-announce/announcement.mjs");
const weekly="1406395767564009614", guild="715769614730133575", msg="121212121212121212";
const bot="1588009615986000064", endpoint="https://test.local/functions/v1/flockville-announce/advance";
const token="bot-secret", service="service-secret";

function setup() {
  const d={admin:true,posts:[],discord:[],receipt:null,settings:{
    updated_at:"2027-01-02T17:22:34.332+00:00",next_at:"2099-01-03T20:00:00+00:00",season_year:2027,week_label:"Week 9"
  }};
  const env={key:"public",url:"https://test.local",service,token};
  const fake=async(url,options)=>{
    const body=options.body && JSON.parse(options.body);
    const p=new URL(url);
    if(p.hostname==="discord.com"){
      assert.equal(options.headers.Authorization,"Bot "+token);
      d.discord.push(p.pathname);
      if(p.pathname.endsWith("/channels/"+weekly))return Response.json({id:weekly,guild_id:guild,type:0});
      if(p.pathname.endsWith("/users/@me"))return Response.json({id:bot,bot:true});
      if(p.pathname.endsWith("/"+guild+"/roles"))return Response.json([{id:guild,permissions:d.denied?"1024":"19456"}]);
      if(p.pathname.endsWith("/"+guild+"/members/"+bot))return Response.json({roles:[]});
      assert.ok(p.pathname.endsWith("/channels/"+weekly+"/messages"));
      assert.equal(options.method,"POST");
      d.posts.push(body);
      if(d.fail)return Response.json({code:50013},{status:d.fail});
      return Response.json({id:msg,channel_id:weekly});
    }
    if(p.pathname.endsWith("/flockville_advance_posts")){
      assert.equal(options.headers.apikey,service);
      if(options.method==="POST"){
        if(d.receipt)return Response.json({code:"23505"},{status:409});
        d.receipt=body;
      }else{
        assert.equal(p.searchParams.get("dashboard_version"),"eq."+d.settings.updated_at);
        if(options.method==="PATCH")Object.assign(d.receipt,body);
        if(options.method==="DELETE")d.receipt=null;
      }
      return Response.json([d.receipt]);
    }
    assert.equal(options.headers.Authorization,"Bearer caller");
    if(p.pathname.endsWith("/is_flockville_admin"))return Response.json(d.admin);
    assert.ok(p.pathname.endsWith("/flockville_home_activity"));
    return Response.json([d.settings]);
  };
  d.action=async(body,auth=true)=>{
    const res=await handleAnnouncement(new Request(endpoint,{method:"POST",headers:auth?{Authorization:"Bearer caller"}:{},body:JSON.stringify(body)}),env,fake);
    const json=await res.json();
    assert.doesNotMatch(JSON.stringify(json),/bot-secret|service-secret/);
    return {...json,status:res.status};
  };
  d.post=()=>({action:"post",version:d.settings.updated_at,deadline:d.settings.next_at});
  return d;
}

test("weekly preview requires the commissioner, rejects arbitrary inputs and never contacts Discord",async()=>{
  const d=setup();
  assert.equal((await d.action({action:"preview"},false)).status,401);
  d.admin=false;
  assert.equal((await d.action({action:"preview"})).status,403);
  assert.equal((await d.action(d.post())).status,403);
  d.admin=true;
  for(const extra of [{text:"@everyone"},{channel:msg},{notify:true},{links:[]}]){
    assert.equal((await d.action({...d.post(),...extra})).status,400);
  }
  const preview=await d.action({action:"preview"});
  assert.equal(preview.title,"2027 season  •  Week 9");
  assert.equal(preview.links.length,7);
  assert.match(preview.copy,/https:\/\/neonsportz.com\/leagues\/FLOCK/);
  assert.match(preview.text,/show their playbooks/);
  assert.equal((await d.action({...d.post(),deadline:"old"})).status,409);
  assert.equal((await d.action({...d.post(),version:"old"})).status,409);
  assert.equal(d.discord.length,0);
  assert.equal(d.receipt,null);
});
test("the latest published version delivers only once to weekly, with working shortcuts and no mentions",async()=>{
  const d=setup();
  d.settings.week_label="@everyone <@1234> **Finals**";
  const [r,s]=await Promise.all([d.action(d.post()),d.action(d.post())]);
  assert.ok([r,s].some(o=>o.url==="https://discord.com/channels/"+guild+"/"+weekly+"/"+msg));
  assert.equal((await d.action(d.post())).existing,true);
  assert.equal(d.posts.length,1);
  const body=d.posts[0];
  assert.doesNotMatch(JSON.stringify(body),/@everyone|<@|1389327755115495525/);
  assert.deepEqual(body.allowed_mentions,{parse:[]});
  assert.equal(body.enforce_nonce,true);
  assert.ok(body.nonce.length<=25);
  assert.match(body.embeds[0].description,/<t:\d+:F>/);
  assert.match(body.embeds[0].description,/topic=fourth/);
  assert.equal(body.components[0].components[0].url,"https://flockvillecfm.app/?page=home#game-day");
  assert.equal(d.receipt.message_id,msg);
});
test("missing permissions block the send, known rejections can retry, and timeouts cannot duplicate",async()=>{
  const d=setup();d.denied=true;
  assert.match((await d.action(d.post())).message,/weekly channel/);
  assert.equal(d.posts.length,0);
  d.denied=false;d.fail=403;
  assert.equal((await d.action(d.post())).status,503);
  assert.equal(d.receipt,null);
  d.fail=503;
  assert.equal((await d.action(d.post())).status,503);
  d.fail=null;
  assert.equal((await d.action(d.post())).status,409);
  assert.equal(d.posts.length,2);
});
