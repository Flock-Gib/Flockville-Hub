const test=require("node:test");
const assert=require("node:assert/strict");
const env={url:"https://db.test",key:"public",token:"server-only-test"};
const guild="123456789012345678",role="222222222222222222";
async function run(action, access, handler, options={}, input={role}, configuredRole=role) {
  const {handleRoster}=await import("./functions/flockville-discord/roster.mjs");
  const init={method:"POST",headers: {Authorization:"Bearer test"},body:JSON.stringify({action,guild,...input})};
  return handleRoster(new Request("https://app.test/",init),{...env,...options},async(url,init)=>{
    if(url.startsWith(env.url)){
      assert.equal(init.headers.Authorization,"Bearer test");
      assert.equal(url,env.url+"/rest/v1/flockville_team_selection?id=eq.1&select=discord_role_id");
      return Response.json(access?[{discord_role_id:configuredRole}]:[]);
    }
    assert.equal(init.headers.Authorization,"Bot "+env.token);
    return handler(url);
  });
}
test("Discord access fails closed and no token is shown",async()=>{
  let calls=0;
  const result=await run("servers",false,()=>calls++);
  assert.equal(result.status,403);
  assert.equal(calls,0);
  assert.deepEqual(await (await run("servers",true,()=>calls++,{token:""})).json(),{configured:false});
  assert.equal(calls,0);
  const error=await run("roles",true,()=>new Response(env.token,{status:403}));
  assert.equal(error.status,502);
  assert.doesNotMatch(await error.text(),/server-only-test/);
});
test("the server locks imports to a single role and never falls back to all members",async()=>{
  let calls=0;
  for (const bad of ["222222222222222223",null,Number(role),[role],""]) {
    const result=await run("members",true,()=>calls++,{},{role:bad});
    assert.equal(result.status,403);
  }
  const missing=await run("members",true,()=>calls++,{},{},null);
  assert.equal(missing.status,409);
  assert.equal(calls,0);
  const otherRole={id:"222222222222222223",name:"League"};
  const list=await run("roles",true,()=>Response.json([otherRole,{id:role,name:"League",permissions:"0"}]),{},{});
  assert.deepEqual(await list.json(),{roles:[{id:role,name:"League"}]});
  const wrong=await run("members",true,url=>{
    assert.equal(url.endsWith("/roles"),true);
    return Response.json([otherRole]);
  });
  assert.equal(wrong.status,409);
  const result=await run("members",true,url=>url.endsWith("/roles")?
    Response.json([otherRole,{id:role,name:"Renamed"}]):
    Response.json([
      {user:{id:"333333333333333333",username:"match"},roles:[otherRole.id,role]},
      {user:{id:"333333333333333334",username:"wrong"},roles:[otherRole.id]},
      {user:{id:"333333333333333335",username:"bot",bot:true},roles:[role]},
      {user:{id:"333333333333333336",username:"system",system:true},roles:[role]},
      {user:{id:"333333333333333337",username:"pending"},roles:[role],pending:true},
      {user:{id:"333333333333333338",username:"missing"}},
    ]),{},{});
  assert.deepEqual(await result.json(),{members:[{id:"333333333333333333",name:"@match"}]});
});
test("Discord sync pages across large IDs and excludes bots, unrelated roles and pending users", async()=>{
  const id=i=>String(999999999999999000n+BigInt(i));
  const user=i=>({user:{id:id(i),username:"person"+i,bot:i===9},roles:i%3===0?[role]:[],pending:i===3});
  const pages=[];
  const result=await run("members",true,url=>{
    if(url.endsWith("/roles"))return Response.json([{id:role,name:"Coach"}]);
    pages.push(new URL(url).searchParams.get("after"));
    return Response.json(pages.length===1?Array.from({length:1000},(_,i)=>user(i)):[user(1002)]);
  });
  assert.equal(result.status,200);
  const data=await result.json();
  assert.deepEqual(pages,["0",id(999)]);
  assert.equal(data.members.length,333);
  assert.ok(data.members.some(m=>m.id===id(1002)));
  assert.ok(data.members.every(m=>![id(9),id(3),id(4)].includes(m.id)&&Object.keys(m).length===2));
});
