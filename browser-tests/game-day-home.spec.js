const {test,expect}=require("@playwright/test");
const {goToSection}=require("./main-navigation");
const stamp="2027-01-02T12:00:00Z";
async function setup(page,commissioner=false){
  const site={
    dashboard:{season_year:2027,week_label:"Week 7",updated_at:stamp,event_title:"Rookie draft",announcements:"Reboot soon"},
    activity:{selection_live:false,lottery_live:false,updated_at:stamp},posts:[],published:[],reads:[],
  };
  await page.route("https://discord.com/**",r=>r.fulfill({contentType:"text/html",body:"Widget"}));
  await page.route("https://*.supabase.co/**",route=>{
    const req=route.request(),url=req.url(),body=req.method()==="POST"?req.postDataJSON():null;
    let json=[];
    if(url.includes("/auth/"))json={id:"admin",email:"coach@example.com"};
    else if(url.endsWith("/is_flockville_admin"))json=commissioner;
    else if(url.includes("flockville_home_activity?")){
      site.reads.push(url);
      json=[site.activity];
    }else if(url.includes("/flockville_dashboard?")){
      if(body){site.dashboard={...body,updated_at:stamp};site.published.push(body)}
      json=[site.dashboard];
    }else if(url.endsWith("/flockville-announce/advance")){
      site.posts.push(body);
      json=body.action==="preview"?{
        title:"2027 season • Wild Card",text:"Next advance",copy:"Discord sample",version:stamp,
        deadline:site.dashboard.advance_override_at,links:[{url:"https://neonsportz.com/leagues/FLOCK",label:"NeonSportz"}]
      }:{url:"https://discord.com/channels/715769614730133575/1406395767564009614/123456789012345678"};
    }
    return route.fulfill({json});
  });
  await page.goto(commissioner?"/#access_token=access&refresh_token=refresh":"/?page=home");
  if(commissioner){
    await expect(page.locator("body")).toHaveAttribute("data-commissioner","true");
    await goToSection(page,"Home");
    await page.locator("#home .hub-editor summary").click();
  }
  await expect(page.locator("#homeWeek")).toHaveText("Week 7");
  return site;
}

test("game-day shortcuts open each current rule and preserve the welcome panel and widget",async({page})=>{
  const site=await setup(page);
  await expect(page.locator(".neon-link")).toHaveAttribute("href","https://neonsportz.com/leagues/FLOCK");
  for(const topic of ["fourth","stats","abilities","gameday"]){
    await page.locator('#game-day a[href$="topic='+topic+'"]').click();
    await expect(page.locator("#ruleTopic")).toHaveValue(topic);
    await expect(page.locator("#rulesList details[open]")).toHaveCount(1);
    await page.goBack();
    await expect(page.locator("#homeDiscord iframe")).toHaveCount(1);
  }
  await expect(page.locator("#previewAdvance")).toBeHidden();
  await expect(page.locator("#homeHappening")).toBeHidden();
  site.activity.selection_live=true;
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent("hub:navigate")));
  await expect(page.locator("#selectionNow")).toBeVisible();
  await expect(page.locator("#lotteryNow")).toBeHidden();
  site.activity.selection_live=false;
  site.activity.lottery_live=true;
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent("hub:navigate")));
  await expect(page.locator("#selectionNow")).toBeHidden();
  await expect(page.locator("#lotteryNow")).toBeVisible();
  expect(site.reads.every(url=>!url.includes("names")&&!url.includes("turns"))).toBe(true);
  for(const width of [320,390,680,768,850,851,960,1024,1220,1440]){
    await page.setViewportSize({width,height:850});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
  }
  await page.locator("#lotteryNow").click();
  await expect(page.locator("body")).toHaveAttribute("data-page","live");
});

test("install metadata, app icons, prompt fallback, and installed state",async({page})=>{
  await setup(page);
  const href=await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest=await (await page.request.get("/"+href)).json();
  expect(manifest.display).toEqual("standalone");
  expect(manifest.start_url).toEqual("/?page=home");
  expect(manifest.icons.map(icon=>icon.sizes)).toEqual(["192x192","512x512"]);
  for(const icon of manifest.icons){
    const bytes=await (await page.request.get("/"+icon.src)).body();
    expect(bytes.readUInt32BE(16)+"x"+bytes.readUInt32BE(20)).toBe(icon.sizes);
  }
  await page.locator("#installHub").click();
  await expect(page.locator("#installHelp")).toContainText("Safari");
  await page.evaluate(()=>{
    const prompt=new Event("beforeinstallprompt",{cancelable:true});
    prompt.prompt=async()=>{window.requested=true};
    prompt.userChoice=Promise.resolve({outcome:"accepted"});
    window.dispatchEvent(prompt);
  });
  await page.locator("#installHub").click();
  expect(await page.evaluate(()=>window.requested)).toBe(true);
  await page.evaluate(()=>window.dispatchEvent(new Event("appinstalled")));
  await expect(page.locator("#installBox")).toBeHidden();
});

test("commissioner can publish, preview, cancel, send separately and restore the regular advance",async({page})=>{
  await page.clock.setFixedTime(new Date("2027-01-06T01:30Z"));
  const site=await setup(page,true);
  await page.locator("#hubWeek").fill("Wild Card");
  await page.locator("#hubOverride").fill("2027-01-01T19:00");
  await page.locator("#hubSaveBtn").click();
  await expect(page.locator("#hubSaveStatus")).toContainText("future");
  expect(site.published).toHaveLength(0);
  await page.locator("#hubOverride").fill("2027-01-06T18:45");
  await page.locator("#previewAdvance").click();
  await expect(page.locator("#advancePostStatus")).toContainText("Publish");
  await page.locator("#hubSaveBtn").click();
  await expect(page.locator("#hubSaveStatus")).toHaveText("Dashboard published.");
  expect(site.published[0]).toMatchObject({week_label:"Wild Card",advance_override_at:"2027-01-06T23:45:00.000Z",advance_replaces_at:"2027-01-07T03:00:00.000Z",event_title:"Rookie draft"});
  await expect(page.locator("#advanceAt")).toHaveText("Wed, Jan 6 · 6:45 PM ET");
  await expect(page.locator("#advanceLabel")).toHaveText("Special advance");
  expect(site.posts).toHaveLength(0);
  await page.locator("#previewAdvance").click();
  await expect(page.locator("#advancePostHeading")).toContainText("Wild Card");
  page.once("dialog",dialog=>dialog.dismiss());
  await page.locator("#sendAdvance").click();
  expect(site.posts).toEqual([{action:"preview"}]);
  page.once("dialog",dialog=>dialog.accept());
  await page.locator("#sendAdvance").click();
  await expect(page.locator("#advancePostStatus a")).toHaveAttribute("href",/1406395767564009614/);
  expect(site.posts[1]).toEqual({action:"post",version:stamp,deadline:"2027-01-06T23:45:00.000Z"});
  await page.locator("#clearOverride").click();
  await page.locator("#hubSaveBtn").click();
  await expect(page.locator("#advanceAt")).toHaveText("Wed, Jan 6 · 10 PM ET");
  expect(site.published[1].advance_override_at).toBeNull();
  expect(site.published[1].advance_replaces_at).toBeNull();
  expect(site.posts).toHaveLength(2);
});
