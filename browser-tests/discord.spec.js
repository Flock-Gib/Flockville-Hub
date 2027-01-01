const { test, expect } = require("@playwright/test");
const { goToSection } = require("./main-navigation");

const source = "https://discord.com/widget?id=715769614730133575&theme=dark";

test.beforeEach(async ({ page }) => {
  await page.route("**/supabase-config.js", route => route.fulfill({
    contentType: "application/javascript", body: "window.FLOCKVILLE_SUPABASE_CONFIG = {};",
  }));
  await page.route("https://discord.com/**", route => route.fulfill({
    contentType: "text/html", body: "<p>Server online</p>",
  }));
});

test("only Home mounts the Discord widget and dashboard refreshes keep it in place", async ({ page }) => {
  await page.goto("/?page=rules");
  const frame = page.locator("#homeDiscord iframe");
  await expect(frame).toHaveCount(0);
  await goToSection(page, "Home");
  await expect(frame).toHaveAttribute("src", source);
  await expect(frame).toHaveAttribute("title", "Flockville Discord server");
  await expect(frame).toHaveAttribute("referrerpolicy", "no-referrer");
  await expect(frame).toHaveAttribute("sandbox", "allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts");
  await expect(page.frameLocator("#homeDiscord iframe").getByText("Server online")).toBeVisible();
  expect(await frame.evaluate(node => {
    window.dispatchEvent(new CustomEvent("hub:render"));
    return node.isConnected;
  })).toBe(true);
  await expect(frame).toHaveCount(1);
  await goToSection(page, "Conversions");
  await expect(frame).toHaveCount(0);
  await page.goBack();
  await expect(frame).toBeVisible();
});

test("Discord fills its panel beside the welcome banner or stacks below on phones", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const panel = page.locator("#homeDiscord");
  const frame = panel.locator("iframe");
  await expect(frame).toBeVisible();
  const { width, height } = await frame.boundingBox();
  const box = await panel.boundingBox();
  const lead = await page.locator(".home-lead").boundingBox();
  const inner = await panel.evaluate(el => [el.clientWidth, el.clientHeight]);
  expect(Math.abs(width - inner[0])).toBeLessThan(1);
  expect(Math.abs(height - inner[1])).toBeLessThan(1);
  if (page.viewportSize().width >= 851) {
    expect(box.x).toBeGreaterThan(lead.x + lead.width);
    expect(box.y).toBeCloseTo(lead.y);
    expect(box.height).toBeCloseTo(lead.height);
  } else {
    const tools = await page.locator(".tools-list").boundingBox();
    expect(tools.y).toBeGreaterThan(lead.y + lead.height);
    expect(box.y).toBeGreaterThan(tools.y + tools.height);
    expect(box.width).toBeCloseTo(lead.width);
  }
  const rows = await page.locator(".home-feature a").evaluateAll(links =>
    new Set(links.map(link => Math.round(link.getBoundingClientRect().y))).size);
  expect(rows).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize().width);
});

test("a blocked widget leaves a direct invite and usable navigation with consistent branding", async ({ page }) => {
  await page.route("https://discord.com/**", route => route.abort());
  await page.goto("/");
  const invite = page.getByRole("link", { name: "Join Discord" });
  await expect(invite).toBeVisible();
  await expect(invite).toHaveAttribute("href", "https://discord.gg/flockville");
  await expect(invite).toHaveAttribute("rel", /noopener/);
  const logo = page.locator(".hero-logo");
  const still = "assets/flockville-energy-logo.png";
  await expect(logo).toBeVisible();
  await expect(logo).toHaveAttribute("src", "assets/flockville-energy-logo.gif");
  const tabs = await page.locator(".site-nav a").allTextContents();
  await page.getByRole("button", { name: "Pause logo animation" }).click();
  await page.locator(".manual-link").click();
  await expect(page).toHaveURL(/info\.html$/);
  await expect(page.locator(".site-nav a")).toHaveText(tabs);
  await expect(logo).toHaveAttribute("src", still);
  await expect(page.locator("footer img")).toHaveAttribute("src", still);
  await goToSection(page, "Team selection");
  await expect(page.locator("body")).toHaveAttribute("data-page", "selection");
  await expect(logo).toHaveAttribute("src", still);
  await page.getByRole("button", { name: "Play logo animation" }).click();
  await expect(logo).toHaveAttribute("src", "assets/flockville-energy-logo.gif");
});
