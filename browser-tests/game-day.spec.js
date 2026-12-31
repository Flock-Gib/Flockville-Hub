const { test, expect } = require("@playwright/test");

// No real user or database changes. Exercise both guest and local modes.
async function guest(page, offline = () => false) {
  await page.route("https://*.supabase.co/**", route => {
    const request = route.request();
    expect(request.method()).toBe("GET");
    if (!request.url().includes("/flockville_dashboard?")) return route.fulfill({json:[]});
    return offline() ? route.fulfill({status:503,body:"Unavailable"})
      : route.fulfill({json:[{season_year:2028,announcements:"Practice at 8",event_title:null,event_at:null}]});
  });
}

test("public dashboard can retry, reach league tools and open the live handbook", async ({page}) => {
  let outage = true;
  await guest(page,() => outage);
  await page.goto("/");
  await expect(page.locator("#hubRetry")).toBeVisible();
  await expect(page.locator("#hubStatus")).toContainText("Can’t reach");
  await expect(page.locator("#homeAnnouncements")).toContainText("Temporarily unavailable");
  await expect(page.locator("#homeEvent")).toContainText("Temporarily unavailable");
  outage = false;
  await page.locator("#hubRetry").click();
  await expect(page.locator("#homeAnnouncements")).toContainText("Practice at 8");
  await expect(page.locator("#homeStats")).toContainText("2028");
  await expect(page.locator("#hubRetry")).toBeHidden();
  const handbook = "https://docs.google.com/document/d/1WU9Cpkscr8Z_T3hg6fDhXvinFb7ox6Ut/edit?usp=sharing";
  const homeLink = page.getByRole("link", {name:"Live handbook",exact:true});
  await expect(homeLink).toHaveAttribute("href",handbook);
  await expect(homeLink).toHaveAttribute("target","_blank");
  await page.getByRole("link",{name:"Search rules"}).click();
  await expect(page.locator("#rulebook")).toBeVisible();
  await expect(page.locator("#liveHandbook")).toHaveAttribute("href",handbook);
  await expect(page.locator("#liveHandbook")).toHaveAttribute("target","_blank");
  const quick = page.getByRole("link",{name:/Quick reference PDF/});
  await expect(quick).toHaveAttribute("href","assets/league/quick-reference.pdf");
  const pdf=await page.request.get(await quick.getAttribute("href"));
  expect(pdf.ok()).toBe(true);
  expect((await pdf.body()).subarray(0,5).toString()).toBe("%PDF-");
  await page.getByLabel("Find a rule").fill("Cover 3");
  await expect(page.locator("#rulesList")).toContainText("No back-to-back blitzes");
  await expect(page.locator("#rulesList a")).toHaveAttribute("href",handbook);
  await page.getByLabel("Find a rule").fill("4th down");
  await expect(page.locator("#rulesList details")).toHaveCount(1);
  await expect(page.locator("#rulesList")).toContainText("Leading by 14");
  await expect(page.locator("#rulesList .rule-row")).toHaveCount(6);
  await page.reload();
  await expect(page.getByLabel("Find a rule")).toHaveValue("4th down");
  await page.locator("#clearRules").click();
  await expect(page.locator("#rulesList details")).toHaveCount(11);
  await page.locator("#expandRules").click();
  await expect(page.locator("#rulesList details[open]")).toHaveCount(11);
  await expect(page.locator(`#rulesList details a[href="${handbook}"][target="_blank"]`)).toHaveCount(11);
  await expect(page.locator('a[href*="handbook.pdf"]')).toHaveCount(0);
  await expect(page.locator("#rulesList .rule-link")).toHaveCount(63);
  await page.locator("#ruleTopic").selectOption("defense");
  await page.locator('#rulesList a[href*="from=MIKE&to=LEDG"]').click();
  await expect(page.locator("#moveFrom")).toHaveValue("MIKE");
  await expect(page.locator("#moveTo")).toHaveValue("LEDG");
  await page.goBack();
  await expect(page.locator("#ruleTopic")).toHaveValue("defense");
});

test("conversion checker handles boundaries, invalid entries, exemptions and safety use", async ({page}) => {
  await guest(page);
  await page.goto("/?page=conversions&from=MIKE&to=LEDG");
  const box=page.locator("#moveResult");
  await expect(box.locator(".check-row")).toHaveCount(4);
  for (const [id,n] of Object.entries({SPD:83,STR:75,MCV:64,ZCV:64})) {
    await page.locator("#value-"+id).fill(String(n));
  }
  await expect(box).toHaveAttribute("data-status","eligible");
  await expect(box).toContainText("approval required");
  await page.locator("#value-ZCV").fill("65");
  await expect(box).toHaveAttribute("data-status","ineligible");
  await expect(box.locator(".fail")).toContainText("ZCV");
  await page.locator("#value-ZCV").fill("101");
  await expect(box).toHaveAttribute("data-status","invalid");
  expect(page.url()).not.toContain("101");
  await page.locator("#resetMove").click();
  await expect(box).toHaveAttribute("data-status","incomplete");
  await page.locator("#moveFrom").selectOption("SAM");
  await page.locator("#moveTo").selectOption("MIKE");
  await expect(box).toContainText("No separate approval listed");
  await page.locator("#moveFrom").selectOption("CB");
  await page.locator("#moveTo").selectOption("SS");
  await page.locator("#value-AGE").fill("29");
  await page.locator("#value-IRL").selectOption("0");
  await expect(box).toHaveAttribute("data-status","ineligible");
  await page.locator("#value-IRL").selectOption("1");
  await expect(box).toHaveAttribute("data-status","eligible");
  await page.locator("#moveFrom").selectOption("TE");
  await page.locator("#moveTo").selectOption("WR");
  await page.locator("#value-WGT").fill("239");
  await page.locator("#value-HGT").selectOption("78");
  await expect(box).toHaveAttribute("data-status","ineligible");
  await page.locator("#value-HGT").selectOption("77");
  await expect(box).toHaveAttribute("data-status","eligible");
  await page.goto("/?page=conversions&from=LEDG&to=MIKE");
  await expect(box).toHaveAttribute("data-status","unlisted");
});

test("league ability filters survive navigation, deep links and reset", async ({page}) => {
  await guest(page);
  await page.goto("/?page=ability");
  const rows=page.locator("#abilityTableBody tr");
  await expect(rows).toHaveCount(25);
  await page.locator("#abilityPolicy").selectOption("banned");
  await expect(rows).toHaveCount(5);
  await expect(page.locator(".ability-label.banned")).toHaveCount(5);
  await expect(page.locator("#abilityJump")).toContainText("5 matches");
  await page.locator("#abilityJump").click();
  await expect(page.locator(".ability-browse-bar")).toBeFocused();
  await expect(page).toHaveURL(/policy=banned/);
  await page.reload();
  await expect(rows).toHaveCount(5);
  await page.locator(".site-nav a[href='?page=history']").click();
  await page.locator(".site-nav a[href='?page=ability']").click();
  await expect(page.locator("#abilityPolicy")).toHaveValue("banned");
  await page.locator("#abilityPolicy").selectOption("limited");
  await page.locator("#abilitySearch").fill("deadeye");
  await expect(rows.first()).toContainText("2 per QB");
  await page.locator("#abilitySearch").press("Enter");
  await expect(page.locator(".ability-browse-bar")).toBeFocused();
  await page.locator("#clearAbilityFilters").click();
  await expect(page.locator("#abilityCount")).toContainText("360 matches");
  await page.locator("#abilityPolicy").selectOption("exclude");
  await expect(page.locator("#abilityCount")).toContainText("355 matches");
});

test("member odds calculator is illustrative and never writes league state", async ({page}) => {
  await guest(page);
  await page.goto("/?page=lottery");
  await expect(page.locator("#lotteryMembers")).toBeVisible();
  await expect(page.locator("#setup")).toBeHidden();
  const before=await page.evaluate(()=>({...localStorage}));
  await expect(page.locator("#exampleTotals")).toContainText("20 total balls");
  await expect(page.locator("#sampleTiers")).toContainText("15.0%");
  await page.selectOption("#exampleTeams","9");
  await expect(page.locator("#exampleTotals")).toContainText("21 total balls");
  await expect(page.locator("#sampleTiers")).toContainText("4.8%");
  expect(await page.evaluate(()=>({...localStorage}))).toEqual(before);
});

test("odds finder respects CPU locks and never changes the draw or weight denominator",async ({page},info) => {
  await page.route("**/supabase-config.js",route=>route.fulfill({contentType:"application/javascript",body:"window.FLOCKVILLE_SUPABASE_CONFIG={};"}));
  await page.goto("/?page=lottery");
  await page.locator("#loadDemoBtn").click();
  await page.locator("#manualProtectionToggle").check();
  const team = info.project.name==="mobile" ? page.locator("#mobileTeamList > *").first() : page.locator("#teamTableBody tr").first();
  await team.locator(".cpu-lock").check();
  await expect(page.locator("#lotteryTransparency .draw-summary")).toContainText("First open pick #2");
  const picks=page.locator("#lotteryPickCount");
  await picks.fill("1");
  await picks.blur();
  await expect(page.locator("#lotteryTransparency .draw-summary")).toContainText("No weighted draw");
  await expect(page.locator("#lotteryTransparency .odds-bar")).toHaveCount(0);
  await picks.fill("8");
  await picks.blur();
  await expect(page.locator("#lotteryTransparency .draw-summary")).toContainText("First open pick #2");
  const before=await page.evaluate(()=>runLotteryCalculation(createSeededRandom("unchanged")).map(r=>r.team));
  const row=page.locator("#lotteryTransparency tbody tr").filter({hasText:"Baltimore Ravens"}).first();
  const chance=await row.locator("td").last().textContent();
  await page.fill("#oddsSearch","Baltimore Ravens");
  await page.selectOption("#oddsFilter","traded");
  await expect(page.locator("#lotteryTransparency tbody tr")).toHaveCount(1);
  expect(await row.locator("td").last().textContent()).toBe(chance);
  await page.locator("#clearOdds").click();
  await page.selectOption("#oddsFilter","locked");
  await expect(page.locator("#lotteryTransparency tbody")).toContainText("Fixed slot");
  await expect(page.locator("#lotteryTransparency tbody")).toContainText("Raiders");
  await page.locator("#clearOdds").click();
  await expect(page.locator("#lotteryTransparency tbody tr")).toHaveCount(8);
  expect(await page.evaluate(()=>runLotteryCalculation(createSeededRandom("unchanged")).map(r=>r.team))).toEqual(before);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(page.viewportSize().width);
});

test("a failed archive read is distinct from an empty archive and can recover without a dashboard reload", async ({page}) => {
  let unavailable = true;
  let dashboardRequests = 0;
  await page.route("https://*.supabase.co/**", route => {
    expect(route.request().method()).toBe("GET");
    if (route.request().url().includes("/flockville_dashboard?")) {
      dashboardRequests++;
      return route.fulfill({json:[{season_year:2027,announcements:"Week 1", event_at:null,event_title:null}]});
    }
    return unavailable ? route.fulfill({status:503,body:"Unavailable"}) : route.fulfill({json:[]});
  });
  await page.goto("/");
  await expect(page.locator("#homeStats")).toContainText("Archive unavailable");
  await expect(page.locator("#homeStats")).not.toContainText("0 saved seasons");
  await expect(page.locator("#homeAnnouncements")).toContainText("Week 1");
  await page.locator('.site-nav a[href="?page=history"]').click();
  await expect(page.locator("#historySearchSummary")).toHaveText("Archive unavailable");
  await page.locator('.site-nav a[href="?page=results"]').click();
  await expect(page.locator("#memberResults")).toContainText("Archive unavailable");
  await page.locator('.site-nav a[href="?page=home"]').click();
  unavailable = false;
  await page.getByRole("button",{name:"Retry archive"}).click();
  await expect(page.locator("#hubRetry")).toBeHidden();
  await expect(page.locator("#homeStats")).toContainText("0 saved seasons");
  expect(dashboardRequests).toBe(1);
  await page.locator('.site-nav a[href="?page=history"]').click();
  await expect(page.locator("#historySearchSummary")).toContainText("No saved seasons yet.");
});
