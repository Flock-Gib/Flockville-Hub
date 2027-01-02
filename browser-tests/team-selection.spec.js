const { test, expect } = require("@playwright/test");
const { goToSection } = require("./main-navigation");
const S = require("../flockville-draft-lottery/team-selection");
const guild = "1111122222333334444", role = "555555666666777778";
function league(admin=true) {
  const data = {board:S.empty(), revision:0, names:[], privateReads:0, bot:[], announcements:[], status:{version:0,delivered:0,message_id:null}, configured:true,servers:[{id:guild,name:"Flockville"}]};
  data.install = async page => {
    page.on("dialog",dialog=>dialog.accept());
    await page.route("https://ybortnssqkjvrzggmfeb.supabase.co/**",async route => {
      const req=route.request(), path=new URL(req.url()).pathname;
      const input=req.postData()?req.postDataJSON():{};
      const ok=json=>route.fulfill({status:200,json});
      if(path.includes("/auth/"))return ok({id:"test",email:"test@example.com"});
      if(path.endsWith("/is_flockville_admin"))return ok(admin);
      if(path.endsWith("/flockville_team_order"))return ok([{names:data.names,turns:data.status.turn_state?.shared?data.status.turn_state:null,published_at:"2026-12-30T12:00:00Z"}]);
      if(path.endsWith("/flockville_team_selection")){
        data.privateReads++;
        expect(req.headers().authorization).toBe("Bearer access");
        return ok([{revision:data.revision,board:data.board}]);
      }
      if(path.endsWith("/flockville_selection_announcement")){
        expect(req.headers().authorization).toBe("Bearer access");
        expect(admin).toBe(true);
        return ok([data.status]);
      }
      if(path.endsWith("/flockville-turns/admin")){
        expect(admin).toBe(true);
        expect(req.headers().authorization).toBe("Bearer access");
        expect(input.revision).toBe(data.revision);
        data.turnAction=input;
        if(input.action==="setup")return ok({ready:true});
        if(input.action==="retry")data.status.turn_delivered=data.revision;
        else data.advance(input.action,input.team);
        return ok({revision:data.revision});
      }
      if(path.endsWith("/flockville-announce")){
        expect(admin).toBe(true);
        expect(req.headers().authorization).toBe("Bearer access");
        data.announcements.push(input);
        if(input.action==="check")return ok({ready:true});
        expect(Object.keys(input).sort()).toEqual(["action","revision"]);
        if(input.action==="retry"){
          expect(input.revision).toBe(data.status.version);
        }else{
          expect(input.revision).toBe(data.revision);
          data.names=input.action==="publish"?S.publicNames(data.board):[];
          if(input.action==="reset")data.board=S.empty();
          data.status.turn_state=null;
          data.status.version=++data.revision;
        }
        if(data.failAnnouncement)return ok({revision:data.revision,warning:"Check channel permissions."});
        data.status.delivered=data.status.version;
        if(data.names.length)data.status.message_id="123456789012345678";
        return ok({revision:data.revision,status:data.status});
      }
      if(path.endsWith("/save_flockville_selection")){
        expect(input.p_action).toBe("save");
        expect(req.headers().authorization).toBe("Bearer access");
        if(input.p_revision!==data.revision)return route.fulfill({status:409,json:{message:"Another commissioner updated the board. Reload before editing."}});
        if(input.p_action==="save")data.board=input.p_board;
        else {
          expect(input.p_board).toBeNull();
          if(input.p_action==="reset")data.board=S.empty();
          data.names=input.p_action==="publish"?S.publicNames(data.board):[];
        }
        return ok(++data.revision);
      }
      if(path.endsWith("/flockville-discord")){
        expect(req.headers().authorization).toBe("Bearer access");
        data.bot.push(input);
        if(!data.configured)return ok({configured:false});
        if(input.action==="servers")return ok({configured:true,botId:"999999988888877777",servers:data.servers});
        if(input.action==="roles") {
          if(input.guild!==guild)return route.fulfill({status:409,json:{message:"The league role was not found on this server."}});
          return ok({roles:[{id:role,name:"Coaches"}]});
        }
        return ok({members:[{id:"1111122222333335555",name:"@first"},{id:"1111122222333335556",name:"@second"}]});
      }
      return ok([]);
    });
  };
  return data;
}
async function manage(page,data) {
  await data.install(page);
  await page.goto("/#access_token=access&refresh_token=refresh");
  await expect(page.locator("body")).toHaveAttribute("data-commissioner","true");
  await goToSection(page, "Team selection");
  await page.locator("#selManage").click();
  await expect(page.locator("#selPrivate .sel-stats")).toBeVisible();
}
async function saved(page) {
  await expect(page.locator("#selPrivate")).toHaveAttribute("aria-busy","false");
  await expect(page.locator("#selStatus")).not.toHaveClass(/sel-error/);
}
async function fits(page) {
  await page.evaluate(()=>document.fonts.ready);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
}

test("members and signed-in non-commissioners receive names only",async({page})=>{
  const data=league(false);
  data.board=S.change(data.board,"add",null,"HiddenMember");
  data.names=["@coach","<img src=x>"];
  await data.install(page);
  await page.goto("/?page=selection");
  await expect(page.locator("#selNames li")).toHaveCount(2);
  await expect(page.locator("#selPublic img")).toHaveCount(0);
  await expect(page.locator("#selManage")).toBeHidden();
  await expect(page.locator("#selPrivate")).toBeEmpty();
  await expect(page.locator("#selection")).not.toContainText(/HiddenMember|Top 10|Top 15|Team for/);
  await fits(page);
  await page.goto("/#access_token=access&refresh_token=refresh");
  await goToSection(page, "Team selection");
  await expect(page.locator("#selNames li")).toHaveCount(2);
  await expect(page.locator("#selManage")).toBeHidden();
  expect(data.privateReads).toBe(0);
  expect(data.bot).toEqual([]);
  expect(data.announcements).toEqual([]);
  await expect(page.locator(".sel-notice")).toHaveCount(0);
});

test("role sync, guarantees, assignments, preview, publish, second device and unpublish",async({page,context})=>{
  const data=league();
  await manage(page,data);
  const action=key=>page.locator('[data-do="'+key+'"]');
  await action("servers").click();
  await expect(page.locator("#selServer")).toHaveValue(guild);
  await expect(page.locator(".sel-role")).toContainText("Coaches");
  await expect(page.locator("#selRole")).toHaveCount(0);
  await fits(page);
  await action("sync").click();
  await expect(page.locator(".sel-person")).toHaveCount(2);
  expect(data.bot.at(-1)).toEqual({action:"members",guild,role});
  await page.locator("#selEntry").fill("Reserved\nTeamPlayer\nCoach3\nCoach4\nCoach5");
  await page.locator("#selForm button").click();
  await expect(page.locator(".sel-person")).toHaveCount(7);
  await page.getByLabel("Placement for @first").selectOption("10");
  await saved(page);
  await page.getByLabel("Placement for @second").selectOption("15");
  await saved(page);
  await page.getByLabel("Team for Reserved").selectOption("NYG");
  await saved(page);
  if (page.viewportSize().width<700) {
    await action("teamJump").click();
    await expect(page.locator("#selTeamPanel")).toBeInViewport();
    await page.locator("#selSearch").fill("Ravens");
    await expect(action("hold")).toHaveCount(1);
    await page.locator("#selSearch").fill("");
    await action("rosterJump").click();
    await expect(page.locator("#selRosterPanel")).toBeInViewport();
  }
  await page.locator('[data-code="BAL"]').click();
  await saved(page);
  expect(data.board.members.slice(0,2).map(m=>m.limit)).toEqual([10,15]);
  await expect(page.locator(".sel-stats b")).toHaveText(["7","30","2","6","24","0"]);
  await expect(page.locator('[data-code="NYG"]')).toBeDisabled();
  await expect(page.getByLabel("Team for @first").locator('option[value="BAL"]')).toHaveCount(0);
  await fits(page);
  await action("draw").click();
  await saved(page);
  const before=data.board.order.slice();
  await page.getByLabel("Team for @first").selectOption("KC");
  await saved(page);
  await expect(page.locator(".sel-stats b")).toHaveText(["7","29","3","5","24","0"]);
  await page.locator('[data-code="BAL"]').click();
  await saved(page);
  expect(data.board.order).toEqual(before);
  expect(data.names).toEqual([]);
  await action("preview").click();
  await expect(page.locator("#selPreview li")).toHaveCount(6);
  await expect(page.locator("#selPreview")).not.toContainText(/Reserved|Chiefs|Giants|Top 10|Top 15|Coaches/);
  expect(data.announcements).toEqual([]);
  const privateVersion=data.revision;
  await action("publish").click();
  await saved(page);
  await expect(page.locator(".sel-strip")).toContainText("Order published");
  expect(data.announcements).toEqual([{action:"publish",revision:privateVersion}]);
  await expect(page.locator(".sel-notice")).toContainText("Order posted to Discord");
  await expect(page.getByRole("link",{name:/View message/})).toHaveAttribute("href",
    "https://discord.com/channels/715769614730133575/1389327755115495525/123456789012345678");
  await fits(page);
  expect(data.names).toHaveLength(6);
  expect(JSON.stringify(data.names)).not.toMatch(/Reserved|NYG|KC|limit|1111122222/);
  await page.locator("#selManage").click();
  await expect(page.locator("#selNames li b")).toHaveText(data.names);
  await expect(page.locator("#selPrivate")).toBeEmpty();
  expect(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]))).not.toMatch(/Reserved|1111122222/);
  const other=await context.newPage();
  await manage(other,data);
  await expect(other.getByLabel("Team for @first")).toHaveValue("KC");
  await other.locator('[data-do="withdraw"]').click();
  await saved(other);
  expect(data.announcements.at(-1).action).toBe("withdraw");
  expect(data.names).toEqual([]);
  await goToSection(other, "History");
  await expect(other.locator("#selPrivate")).toBeEmpty();
  await other.locator("#supabaseSignOutBtn").click();
  await expect(other.locator("body")).toHaveAttribute("data-commissioner","false");
  await other.close();
  await page.locator("#selRefresh").click();
  await expect(page.locator("#selPublic")).toContainText("Waiting for the draw");
});

test("invite, refresh and wrong server never allow a different role",async({page})=>{
  const data=league();
  const other="888888888888888888";
  data.servers=[];
  await manage(page,data);
  const action=key=>page.locator('[data-do="'+key+'"]');
  await action("servers").click();
  const invite=page.getByRole("link",{name:"Install bot"});
  await expect(invite).toHaveAttribute("href",/scope=bot&permissions=0/);
  await expect(action("sync")).toHaveCount(0);
  await fits(page);
  data.servers.push({id:guild,name:"Flockville"},{id:other,name:"Other server"});
  await action("servers").click();
  await expect(action("sync")).toBeDisabled();
  await page.locator("#selServer").selectOption(guild);
  await expect(action("sync")).toBeEnabled();
  await expect(page.locator(".sel-role")).toContainText("Coaches");
  await page.locator("#selServer").selectOption(other);
  await expect(page.locator("#selStatus")).toContainText("league role was not found");
  await expect(action("sync")).toBeDisabled();
  await expect(page.locator(".sel-role")).toHaveCount(0);
  expect(data.bot.some(x=>x.action==="members")).toBe(false);
  expect(data.revision).toBe(0);
});
test("missing Discord token leaves manual setup usable and stale writes cannot replace another board",async({page})=>{
  const data=league();
  data.configured=false;
  await manage(page,data);
  await page.locator('[data-do="servers"]').click();
  await expect(page.locator(".sel-hint")).toContainText("Connect the league bot");
  await fits(page);
  data.revision++;
  await page.locator("#selEntry").fill("Coach1, Coach2");
  await page.locator("#selForm button").click();
  await expect(page.locator("#selStatus")).toContainText("Another commissioner");
  expect(data.board.members).toHaveLength(0);
  await page.locator("#selRefresh").click();
  await expect(page.locator("#selEntry")).toHaveValue("Coach1, Coach2");
  await page.locator("#selForm button").click();
  await expect(page.locator(".sel-person")).toHaveCount(2);
  await page.locator('[data-do="reset"]').click();
  await saved(page);
  expect(data.board).toEqual(S.empty());
});

test("Discord check is read-only and retry uses the published version after private edits and reload",async({page})=>{
  const data=league();
  data.board=S.draw(S.change(data.board,"add",null,"Avery, Quinn, Sam"));
  data.failAnnouncement=true;
  await manage(page,data);
  const action=name=>page.locator('[data-do="'+name+'"]');
  await action("check").click();
  await expect(page.locator("#selStatus")).toContainText("Discord is ready");
  expect(data.announcements).toEqual([{action:"check"}]);
  expect(data.names).toEqual([]);
  await action("publish").click();
  await expect(page.locator("#selStatus")).toContainText("Discord update pending");
  expect(data.names).toHaveLength(3);
  await expect(action("retry")).toBeVisible();
  await fits(page);
  await action("reopen").click();
  await saved(page);
  await page.locator("#selRefresh").click();
  await saved(page);
  expect(data.revision).toBe(2);
  data.failAnnouncement=false;
  await action("retry").click();
  await expect(page.locator("#selStatus")).toContainText("Discord is up to date.");
  expect(data.announcements.at(-1)).toEqual({action:"retry",revision:1});
  await expect(action("retry")).toHaveCount(0);
  expect(data.revision).toBe(2);
  expect(data.names).toHaveLength(3);
  await fits(page);
});

test("cancelling publication leaves the draw private",async({page})=>{
  const data=league();
  data.board=S.draw(S.change(data.board,"add",null,"One, Two"));
  await manage(page,data);
  page.removeAllListeners("dialog");
  page.once("dialog",async d=>{
    expect(d.message()).toContain("Discord");
    await d.dismiss();
  });
  await page.locator('[data-do="publish"]').click();
  await expect(page.locator(".sel-strip")).toContainText("Unpublished");
  expect(data.announcements).toEqual([]);
  expect(data.names).toEqual([]);
});


function readyBoard(){
  const data=league();
  const source={guild:"715769614730133575",role:"1141436046073155595"};
  const members=["Morgan","Jay","Casey","Reserved"].map((name,i)=>({name,id:"11111111111111111"+i}));
  const b=S.change(S.empty(),"sync",null,{source,members});
  b.members[3].team="NYG";
  b.held=["DAL"];
  b.order=b.members.slice(0,3).map(m=>m.id);
  b.members[1].limit=10;
  data.board=S.validate(b);
  data.names=S.publicNames(b);
  data.revision=3;
  data.status={message_id:"111111111111111111",version:3,delivered:3,turn_delivered:0};
  data.advance=(action,code)=>{
    if(code)data.board=S.change(data.board,"team",S.summary(data.board).pending[0].id,code);
    const teams=S.summary(data.board).active.map(m=>m.team||null);
    const next=teams.indexOf(null)+1;
    const shared=data.status.turn_state?.shared??(action==="start");
    data.status.turn_state={revision:++data.revision,state:!next?"complete":action==="pause"?"paused":"live",next:next||null,teams,shared};
    data.status.turn_delivered=data.revision;
  };
  return data;
}
test("the public board follows Discord picks and the commissioner can pause, resume or record a turn",async({page})=>{
  test.setTimeout(45000);
  const data=readyBoard(),action=name=>page.locator('[data-do="'+name+'"]');
  await manage(page,data);
  await expect(action("begin")).toBeVisible();
  await action("begin").click();
  await expect(action("pause")).toBeVisible();
  expect(data.turnAction).toEqual({action:"start",revision:3});
  await expect(page.getByLabel("Team for Morgan")).toBeDisabled();
  await expect(page.locator("#selOnBehalf option[value=NYG],#selOnBehalf option[value=DAL]")).toHaveCount(0);
  await fits(page);
  await action("pause").click();await expect(action("resume")).toBeVisible();
  await expect(page.locator("#selOnBehalf")).toHaveCount(0);
  await action("resume").click();await expect(action("pause")).toBeVisible();
  data.advance("claim","BAL");
  await expect(page.locator(".sel-running strong")).toHaveText("Jay",{timeout:11000});
  await expect(page.getByLabel("Team for Morgan")).toHaveValue("BAL");
  await expect(page.locator(".sel-running .sel-latest")).toContainText("Morgan selected the Baltimore Ravens");
  await expect(page.locator("#selOnBehalf option[value=BAL]")).toHaveCount(0);
  await page.locator(".sel-running summary").click();
  await page.locator("#selOnBehalf").selectOption("CHI");
  await action("record").click();
  await expect(page.locator(".sel-running strong")).toHaveText("Casey");
  expect(data.turnAction).toEqual({action:"record",team:"CHI",revision:7});
  await page.locator("#selManage").click();
  await expect(page.locator("#selPublic .sel-current")).toContainText("Casey");
  await expect(page.locator("#selNames li small")).toHaveText(["Baltimore Ravens","Chicago Bears","On the clock"]);
  await expect(page.locator("#selNames")).not.toContainText(/Reserved|Dallas|Giants|Top 10/);
  await expect(page.locator("#selNames img")).toHaveCount(2);
  await expect(page.locator("#selNames .sel-latest")).toContainText("Pick #2 · Jay selected the Chicago Bears");
  await fits(page);
  const reads=data.privateReads;
  data.advance("claim","BUF");
  await expect(page.locator("#selNames .sel-clock")).toContainText("Selection complete",{timeout:11000});
  await expect(page.locator("#selNames li small")).toHaveText(["Baltimore Ravens","Chicago Bears","Buffalo Bills"]);
  await expect(page.locator("#selNames .sel-latest")).toContainText("Pick #3 · Casey selected the Buffalo Bills");
  await expect(page.locator("#selPublicStatus")).toContainText("Casey selected the Buffalo Bills. Selection complete.");
  expect(data.privateReads).toBe(reads);
  await expect(page.locator("#selPrivate")).toBeEmpty();
  await fits(page);
});
test("private sessions keep the public Hub names-only, retry does not repeat a pick, and unpublishing allows edits",async({page})=>{
  const data=readyBoard(),action=name=>page.locator('[data-do="'+name+'"]');
  await manage(page,data);
  await page.locator("#selShareTeams").uncheck();await action("begin").click();
  await expect(action("pause")).toBeVisible();
  expect(data.turnAction.action).toBe("start_private");
  data.advance("claim","GB");data.status.turn_delivered--;
  await page.locator("#selRefresh").click();await expect(action("retryTurn")).toBeVisible();
  await action("retryTurn").click();await expect(action("retryTurn")).toHaveCount(0);
  expect(data.revision).toBe(5);
  await page.locator("#selManage").click();
  await expect(page.locator("#selNames li b")).toHaveText(data.names);
  await expect(page.locator("#selNames")).not.toContainText(/Green Bay|clock|Reserved/);
  await expect(page.locator("#selNames .sel-latest")).toHaveCount(0);
  await page.locator("#selManage").click();
  await action("withdraw").click();
  await expect(action("reopen")).toBeVisible();
  await expect(page.getByLabel("Team for Morgan")).toHaveValue("GB");
  await expect(page.getByLabel("Team for Morgan")).toBeEnabled();
});
