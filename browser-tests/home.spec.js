const { test, expect } = require("@playwright/test");
const { goToSection } = require("./main-navigation");

async function home(page, announcements) {
  await page.route("https://*.supabase.co/**", route => {
    expect(route.request().method()).toBe("GET");
    return route.fulfill({ json: route.request().url().includes("/flockville_dashboard?")
      ? [{ season_year: 2027, announcements, event_title: "Rookie draft", event_at: null }] : [] });
  });
  await page.route("https://discord.com/**", route => route.fulfill({ contentType: "text/html", body: "Discord" }));
  await page.goto("/?page=home");
  await expect(page.locator("#homeSeason")).toHaveText("2027");
}

test("first nonblank announcement leads the page, remaining news stays in order", async ({ page }) => {
  await home(page, "\r\n  Draft moved to Friday.  \r\n\nSchedule your games.\n<img src=x>");
  const banner = page.locator("#announcementBanner");
  await expect(banner).toBeVisible();
  await expect(page.locator("#homeAnnouncements")).toHaveText("Draft moved to Friday.");
  await expect(page.locator("#moreAnnouncements li")).toHaveText(["Schedule your games.", "<img src=x>"]);
  await expect(page.locator("#moreAnnouncements img")).toHaveCount(0);
  await expect(page.locator("#homeEvent")).toHaveText("Rookie draft · Time to be announced");
  await expect(page.locator(".hub-status")).toBeHidden();
  const bar = await banner.boundingBox();
  expect(bar.y + bar.height).toBeLessThan((await page.locator(".home-lead").boundingBox()).y);
  await expect(page.locator("#home")).not.toContainText("dashboard connected");
});

test("no announcement leaves no banner or empty news block, and shortcut names match the menu", async ({ page }) => {
  await home(page, " \n  ");
  await expect(page.locator("#announcementBanner")).toBeHidden();
  await expect(page.locator("#moreAnnouncements")).toBeHidden();
  await expect(page.locator("#hubRetry")).toBeHidden();
  const links = await page.locator('#home a[href^="?page="]:not([href*="topic="]):visible').evaluateAll(items => items.map(item => ({
    href: item.getAttribute("href"),
    name: (item.querySelector("strong") || item).textContent.trim(),
  })));
  expect(links).toHaveLength(7);
  for (const link of links) {
    await expect(page.locator('#siteNav a[href="' + link.href + '"]')).toHaveText(link.name);
  }
});

test("Eastern countdown rolls at the deadline, survives dashboard renders and catches up on return", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-03-13T02:59:59Z"));
  await home(page, "Check in by tonight.");
  const date = page.locator("#advanceAt");
  const clock = page.locator("#advanceClock");
  await expect(date).toHaveText("Fri, Mar 12 · 10 PM ET");
  await expect(clock).toHaveText("00h 00m 01s");
  await expect(clock).toHaveAttribute("aria-live", "off");
  await page.clock.setFixedTime(new Date("2027-03-13T03:00:00Z"));
  await expect(clock).toHaveText("71h 00m 00s");
  await expect(date).toHaveAttribute("datetime", "2027-03-16T02:00:00.000Z");
  await expect(page.locator(".advance-days .next-day")).toHaveText("Mon");
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("hub:render")));
  await page.clock.setFixedTime(new Date("2027-03-13T03:00:01Z"));
  await expect(clock).toHaveText("70h 59m 59s");
  await goToSection(page, "League rules");
  await expect(clock).toBeHidden();
  await page.clock.setFixedTime(new Date("2027-03-16T02:00:00Z"));
  await goToSection(page, "Home");
  await expect(date).toHaveText("Wed, Mar 17 · 10 PM ET");
  await expect(clock).toHaveText("48h 00m 00s");
});

test("long messages, the timer and six tool links fit small displays", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-03-30T02:00:00Z"));
  await home(page, "A".repeat(300) + "\n" + "B".repeat(200));
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("#advanceAt")).toHaveText("Wed, Mar 31 · 10 PM ET");
  for (const width of [320,390,680,768,851,1101,1280]) {
    await page.setViewportSize({ width, height: 844 });
    const metrics = await page.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const clock = document.querySelector("#advanceClock");
      return {
        page: document.documentElement.scrollWidth,
        timer: clock.scrollWidth - clock.clientWidth,
        toolsAboveDiscord: box(".tools-list").bottom < box("#homeDiscord").top,
        banner: box("#announcementBanner").height,
      };
    });
    expect(metrics.page).toBe(width);
    expect(metrics.timer).toBeLessThanOrEqual(1);
    expect(metrics.banner).toBeLessThan(164);
    if (width <= 680) expect(metrics.toolsAboveDiscord).toBe(true);
  }
});
