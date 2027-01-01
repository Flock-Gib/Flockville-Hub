const { test, expect } = require("@playwright/test");
const { goToSection } = require("./main-navigation");

const destinations = {
  "Team selection": "selection",
  "League rules": "rules",
  Conversions: "conversions",
  "Ability Guide": "ability",
  Lottery: "lottery",
  Results: "results",
  "How it works": "help",
  History: "history",
  "Watch live": "live",
  Home: "home",
};

test.beforeEach(async ({ page }) => {
  await page.route("https://*.supabase.co/**", route => route.fulfill({ json: [] }));
  await page.route("https://discord.com/**", route => route.fulfill({ contentType: "text/html", body: "Discord" }));
});

test("each destination keeps its URL, active link and back navigation", async ({ page }) => {
  await page.goto("/?page=home");
  const current = page.locator('#siteNav a[aria-current="page"]');
  await expect(page.locator("#siteNav a")).toHaveCount(Object.keys(destinations).length);
  for (const [name, key] of Object.entries(destinations)) {
    await goToSection(page, name);
    await expect(page.locator("body")).toHaveAttribute("data-page", key);
    await expect(page).toHaveURL(new RegExp("[?&]page=" + key + "(&|$)"));
    await expect(current).toHaveText(name);
    await expect(page.locator('.hub-mast [aria-expanded="true"]')).toHaveCount(0);
  }
  await page.goBack();
  await expect(current).toHaveText("Watch live");
  await page.goForward();
  await expect(current).toHaveText("Home");
});

test("keyboard navigation, focus return and outside dismissal work on the Hub and Full Guide", async ({ page }) => {
  const compact = page.viewportSize().width < 1024;
  for (const url of ["/?page=rules", "/info.html"]) {
    await page.goto(url);
    const toggle = page.locator(compact ? ".nav-toggle" : '[aria-controls="leagueLinks"]');
    await toggle.focus();
    await page.keyboard.press(compact ? "Enter" : "ArrowDown");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const links = page.locator(compact ? "#siteNav a" : "#leagueLinks a");
    await expect(links.first()).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(links.last()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(links.first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toBeFocused();
    await toggle.click();
    await expect(links.first()).toBeVisible();
    await page.locator(".brand-mark .logo-motion-toggle").click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
  }
  await goToSection(page, "How it works");
  await expect(page.locator("#how-it-works")).toBeVisible();
});

test("switching layouts closes the menu and sign-in lands below the sticky header", async ({ page }) => {
  await page.goto("/?page=rules");
  const compact = page.viewportSize().width < 1024;
  await page.locator(compact ? ".nav-toggle" : '[aria-controls="draftLinks"]').click();
  await expect(page.locator("#draftLinks")).toBeVisible();
  await page.setViewportSize({ width: compact ? 1024 : 320, height: 600 });
  await expect(page.locator('.hub-mast [aria-expanded="true"]')).toHaveCount(0);
  await expect(page.locator("#draftLinks")).toBeHidden();
  await page.locator("#memberNotice").click();
  await expect(page.locator("#cloudHistoryHeading")).toBeFocused();
  await expect.poll(() => page.evaluate(() => {
    const heading = document.getElementById("cloudHistoryHeading").getBoundingClientRect();
    const mast = document.querySelector(".hub-mast").getBoundingClientRect();
    return mast.top === 0 && heading.top >= mast.bottom && heading.bottom < innerHeight;
  })).toBe(true);
});

test("a missing menu script leaves all ten links available", async ({ page }) => {
  await page.route("**/header.js*", route => route.abort());
  await page.goto("/?page=rules");
  await expect(page.locator("#siteNav a:visible")).toHaveCount(10);
  await page.locator('#siteNav a[href="?page=ability"]').click();
  await expect(page.locator("#ability-guide")).toBeVisible();
});

test("a new page starts below the header even after scrolling another section", async ({ page }) => {
  await page.goto("/?page=rules");
  await page.evaluate(() => document.fonts.ready);
  for (const name of ["Ability Guide", "League rules"]) {
    await page.evaluate(() => window.scrollTo({ top: 300, behavior: "instant" }));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await goToSection(page, name);
    const layout = await page.evaluate(() => ({
      scroll: window.scrollY,
      header: document.querySelector(".hub-mast").getBoundingClientRect().bottom,
      heading: document.activeElement.getBoundingClientRect().top,
    }));
    expect(layout.scroll).toBe(0);
    expect(layout.heading).toBeGreaterThanOrEqual(layout.header);
  }
});
