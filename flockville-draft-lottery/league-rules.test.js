const test = require("node:test");
const assert = require("node:assert/strict");
const rules = require("./league-rules.js");
const chart = require("./assets/ability-chart.json").records;

test("every directed move and its approval status matches the handbook", () => {
  const ol = ["LT","LG","C","RG","RT"];
  const pairs = {
    HB:["FB"], FB:["HB","TE"], WR:["TE"], TE:["WR","FB"],
    ...Object.fromEntries(ol.map(p => [p, [...ol.filter(q => p !== q),"LS"]])),
    LEDG:["REDG","DT","SAM","WILL"], REDG:["LEDG","DT","SAM","WILL"], DT:["LEDG","REDG"],
    SAM:["WILL","MIKE","LEDG","REDG"], MIKE:["SAM","WILL","LEDG","REDG"], WILL:["SAM","MIKE","LEDG","REDG"],
    CB:["FS","SS"], FS:["SS","SAM","MIKE","WILL"], SS:["FS","SAM","MIKE","WILL"],
  };
  const all = Object.entries(pairs).flatMap(([from,tos]) => tos.map(to => from + "-" + to)).sort();
  assert.equal(all.length,63);
  assert.deepEqual(rules.moves.map(m => m.from+"-"+m.to).sort(),all);
  assert.deepEqual(rules.moves.filter(m => !m.approval).map(m => m.from+"-"+m.to).sort(),
    ["FB-HB","SAM-WILL","SAM-MIKE",...ol.map(f => f+"-LS")].sort());
  assert.equal(rules.evaluate("LEDG","MIKE",{}).status,"unlisted");
  assert.equal(rules.evaluate("SAM","WILL",{}).status,"no-ratings");
  assert.equal(rules.evaluate("WILL","SAM",{}).approval,true);
  assert.equal(rules.topics.flatMap(t => t.rows).filter(row => row[3]).length,63);
});

test("a single failed or missing gate blocks every otherwise eligible move", () => {
  for (const move of rules.moves) {
    const check = data => rules.evaluate(move.from,move.to,data).status;
    const fields = Object.entries(move.requirements);
    if (!fields.length) continue;
    const good = Object.fromEntries(fields.map(([k,n]) => [k,Math.abs(n)]));
    assert.equal(check(good),"eligible");
    for(const [key,threshold] of fields){
      assert.equal(check({...good,[key]:""}),"incomplete");
      assert.equal(check({...good,[key]:Math.abs(threshold)-Math.sign(threshold)}),"ineligible");
      for (const invalid of ["-1","0.1","a","Infinity"]) assert.equal(check({...good,[key]:invalid}),"invalid");
    }
  }
});

test("offense enforces strict weight and height limits", () => {
  const checking = (from,to,values) => rules.evaluate(from,to,values).status;
  const wr = {SPD:85,AGI:82,WGT:221};
  assert.equal(checking("WR","TE",wr),"eligible");
  assert.equal(checking("WR","TE",{...wr,WGT:220}),"ineligible");
  assert.equal(checking("TE","WR",{WGT:239,HGT:77}),"eligible");
  assert.equal(checking("TE","WR",{WGT:239,HGT:78}),"ineligible");
  assert.equal(checking("TE","WR",{WGT:240,HGT:77}),"ineligible");
  assert.equal(checking("TE","FB",{SPD:85,WGT:235,RBK:60}),"ineligible");
  assert.equal(checking("TE","FB",{SPD:85,WGT:235,RBK:61}),"eligible");
});
test("edges, tackles and all linebacker types include every defensive gate", () => {
  for(const edge of ["LEDG","REDG"]){
    assert.deepEqual(rules.findMove(edge,"DT").requirements,{SPD:-79,STR:85,BSH:72,WGT:270});
    assert.deepEqual(rules.findMove("DT",edge).requirements,{SPD:-88});
    for (const lb of ["SAM","MIKE","WILL"]) {
      assert.deepEqual(rules.findMove(lb,edge).requirements,{SPD:-83,STR:75,MCV:-64,ZCV:-64});
      if (lb!=="MIKE") assert.deepEqual(rules.findMove(edge,lb).requirements,{SPD:-89});
      assert.deepEqual(rules.findMove("FS",lb).requirements,{SPD:-90,WGT:220});
      assert.deepEqual(rules.findMove("SS",lb).requirements,{SPD:-89,WGT:216});
    }
  }
  for(const safety of ["FS","SS"]) {
    assert.equal(rules.evaluate("CB",safety,{AGE:29,IRL:0}).status,"ineligible");
    assert.equal(rules.evaluate("CB",safety,{AGE:29,IRL:1}).status,"eligible");
    assert.equal(rules.evaluate("CB",safety,{AGE:28,IRL:1}).status,"ineligible");
  }
});

test("all 360 original entries remain available with team and QB limits separated", () => {
  assert.equal(chart.length,360);
  const tags = chart.filter(t => rules.abilityRule(t)?.type === "banned");
  assert.deepEqual([...new Set(tags.map(t=>t.ability))].sort(),["Deflator","Mind Reader","Omaha"]);
  for (const ability of ["Mid Elite","Deep Elite","Short Elite","Lockout"]) assert.equal(rules.abilityRule({ability,position:"WR"}),null);
  assert.match(rules.abilityRule({ability:"Pocket Deadeye",position:"QB"}).label,/2 per QB/);
  for(const ability of ["Mid In Elite","Deep Zone KO","Short In Elite"]) assert.match(rules.abilityRule({ability}).label,/3 per team/);
  assert.equal(rules.abilityRule({ability:"Puller Elite",position:"OL"}).type,"line");
});

test("handbook search accepts common league terms and multiple words", () => {
  const ids = q => rules.matchingTopics(q).map(t=>t.id);
  assert.deepEqual(ids("4th down"),["fourth"]);
  assert.deepEqual(ids("GoTW"),["rewards"]);
  assert.ok(ids("sublb speed").includes("depth"));
  assert.ok(ids("weekly abilities").includes("gameday"));
  assert.deepEqual(ids("SAM LEDG"),["defense"]);
  assert.deepEqual(ids("xyz-123"),[]);
});
