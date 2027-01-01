// Use the same controls a member sees at each viewport.
const categories = {
  "League rules": "League",
  "Conversions": "League",
  "Ability Guide": "League",
  "Lottery": "Draft center",
  "Results": "Draft center",
  "How it works": "Draft center",
};

async function goToSection(page, name) {
  await page.locator(".hub-mast.has-menu").waitFor();
  const nav = page.getByRole("navigation", { name: "Main sections" });
  const toggle = page.getByRole("button", { name: "Menu", exact: true });
  const button = await toggle.isVisible() ? toggle : categories[name] &&
    nav.getByRole("button", { name: categories[name], exact: true });
  if (button && await button.getAttribute("aria-expanded") !== "true") await button.click();
  await nav.getByRole("link", { name, exact: true }).click();
}

module.exports = { goToSection };
