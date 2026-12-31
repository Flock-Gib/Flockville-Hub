const test=require("node:test");
const assert=require("node:assert/strict");
const env={url:"https://db.test",key:"public",token:"server-only-test"};
const guild="123456789012345678",role="222222222222222222";
async function run(action, access, handler, options={}) {
  const {handleRoster}=await import("./functions/flockville-discord/roster.mjs");
  const init={method:"POST",headers: {Authorization:"Bearer test"},body:JSON.stringify({action,guild,role})};
  return handleRoster(new Request("https://app.test/",init),{...env,...options},async(url,init)=>{
    if(url.startsWith(env.url)){
      assert.equal(init.headers.Authorization,"Bearer test");
      return Response.json(access);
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
