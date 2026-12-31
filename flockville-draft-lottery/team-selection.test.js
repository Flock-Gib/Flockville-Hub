const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("./team-selection");
const roster = n => S.change(S.empty(), "add", null, Array.from({length:n}, (_,i)=>"Member "+i).join("\n"));
const codes = S.teams.map(t=>t.id);

test("1,000 constrained draws respect both ranges and draw every person once", () => {
  const b = roster(36);
  b.members.forEach((m,i) => m.limit = i<4 ? 10 : i<11 ? 15 : 0);
  b.held = ["BAL","NYG"];
  const occupied = [new Set(),new Set(),new Set()];
  for (let i=0; i<1000; i++) {
    const next = S.draw(b);
    assert.equal(new Set(next.order).size,36);
    const {active,waiting} = S.summary(next);
    assert.equal(active.length,30);
    assert.equal(waiting.length,6);
    b.members.forEach(m=>{
      const index=next.order.indexOf(m.id);
      assert.ok(index>=0 && index < (m.limit || 36));
      occupied[m.limit===10?0:m.limit===15?1:2].add(index);
    });
  }
  assert.deepEqual(occupied.map(x=>x.size),[10,15,36]);
  assert.deepEqual(b.order,[]);
  assert.throws(()=>S.draw(S.draw(b)),/Reopen/);
});

test("draw rejects impossible limits and fills a small pool fairly", () => {
  const b = roster(22);
  b.members.slice(0,10).forEach(m => m.limit=10);
  b.members.slice(10,15).forEach(m => m.limit=15);
  assert.throws(()=>S.change(b,"limit",b.members[15].id,10),/Too many Top 10/);
  assert.throws(()=>S.change(b,"limit",b.members[15].id,15),/together/);
  b.held = codes.slice(0,17);
  assert.throws(()=>S.change(b,"hold",codes[17]),/together/);
  const next = S.draw(b);
  assert.ok(S.summary(next).active.every(m=>m.limit));
  b.members.forEach(m=>m.limit=0);
  b.held = codes.slice(0,31);
  b.members.at(-1).limit=15;
  assert.deepEqual(S.publicNames(S.draw(b)),["Member 21"]);
  assert.throws(()=>S.draw(S.empty()),/Add members/);
  b.members.at(-1).limit=0;
  b.held = codes;
  assert.throws(()=>S.draw(b),/available/);
});

test("preselected teams, holds and choices count once and releasing a hold promotes the next name", () => {
  let b = roster(34);
  b = S.change(b,"team",b.members[0].id,"NYG");
  b = S.change(b,"hold","BAL");
  assert.equal(S.summary(b).pool.length,33);
  assert.equal(S.summary(b).capacity,30);
  assert.throws(()=>S.change(b,"team",b.members[2].id,"BAL"),/already taken/);
  b = S.draw(b);
  const original = b.order.slice();
  assert.ok(!original.includes(b.members[0].id));
  b = S.change(b,"team",b.order[0],"GB");
  assert.throws(()=>S.change(b,"team",b.order[31],"SEA"),/active picks/);
  assert.equal(S.summary(b).pending.length,29);
  assert.equal(S.summary(b).available.length,29);
  assert.throws(()=>S.change(b,"hold","GB"),/assigned/);
  assert.throws(()=>S.change(b,"team",b.members[0].id,""),/preselected/);
  b = S.change(b,"hold","BAL");
  assert.deepEqual(b.order,original);
  assert.equal(S.summary(b).active[30].id,original[30]);
  assert.equal(S.summary(b).waiting.length,2);
  b = S.change(b,"team",b.order[30],"SEA");
  assert.throws(()=>S.change(b,"hold","BAL"),/waitlist/);
  b = S.change(b,"team",b.order[30],"");
  b = S.change(b,"hold","BAL");
  assert.deepEqual(b.order,original);
  assert.equal(S.publicNames(b).length,30);
  assert.ok(!S.publicNames(b).includes("Member 0"));
  b = S.change(b,"reopen");
  assert.equal(S.summary(b).fixed.length,2);
  assert.deepEqual(S.publicNames(b),[]);
});

test("sync uses stable Discord IDs, merges manual duplicates and protects assignments", () => {
  let b = S.change(S.empty(),"add",null,"1. Gib\n@gib\n2. Foxtrot, Hank");
  assert.equal(b.members.length,3);
  b = S.change(b,"limit",b.members[0].id,15);
  const source={guild:"1111111111111111",role:"2222222222222222"};
  const sync=(b,members)=>S.change(b,"sync",null,{members,source});
  b = sync(b,[{id:"132456789012345678",name:"@gib"}]);
  assert.equal(b.members.length,3);
  const id=b.members.at(-1).id;
  b = sync(b,[{id:"132456789012345678",name:"@renamed"}]);
  assert.equal(b.members.at(-1).limit,15);
  assert.equal(b.members.at(-1).id,id);
  b = S.change(b,"team",id,"NYG");
  assert.throws(()=>sync(b,[]),/departing/);
  assert.throws(()=>S.change(b,"remove",id),/Release/);
  assert.throws(()=>S.change(b,"add",null,"@everyone"),/mentions/);
  assert.doesNotMatch(S.discordText(S.publicNames(S.draw(b))),/renamed|@everyone|NYG|132456789012345678|limit/);
  assert.doesNotMatch(S.discordText(["@abc","<@123>"]),/@abc|<@123>/);
});

test("a Discord rename cannot silently displace a manual member", () => {
  let board = S.change(S.empty(),"sync",null,{members:[{id:"123456789012345678",name:"@before"}],source:null});
  board = S.change(board,"add",null,"@after");
  board = S.change(board,"team",board.members[1].id,"BAL");
  assert.throws(()=>S.change(board,"sync",null,{members:[{id:"123456789012345678",name:"@after"}],source:null}),/duplicate/);
  assert.equal(board.members[1].team,"BAL");
});
