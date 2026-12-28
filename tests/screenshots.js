import { launch, openDemo } from "./browser.js";

const browser = await launch();
const file = (name) => new URL(`../docs/${name}.png`, import.meta.url).pathname;
const desktop = { colorScheme: "dark", viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2 };
const phone = { colorScheme: "dark", viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 };

async function open(options) {
  const page = await openDemo(browser, options);
  await page.locator("[data-hide]").click();
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(900);
  return page;
}

/* Scrollt ein Element an den oberen Rand und nimmt den sichtbaren Bildschirm auf. */
async function screen(page, name, selector) {
  if (selector)
    await page
      .locator(selector)
      .first()
      .evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 24));
  await page.waitForTimeout(900);
  await page.screenshot({ path: file(name) });
}

/* Ausschnitt mit etwas Rand */
async function section(page, name, selector) {
  await page.waitForTimeout(900);
  const box = await page.locator(selector).boundingBox();
  const top = await page.evaluate(() => window.scrollY);
  const clip = { x: box.x - 20, y: box.y + top - 5, width: box.width + 40, height: box.height + 17 };
  await page.screenshot({ path: file(name), clip, fullPage: true });
}

for (const [name, colorScheme] of [
  ["uebersicht-dunkel", "dark"],
  ["uebersicht-hell", "light"],
]) {
  const page = await open({ ...desktop, colorScheme });
  await page.screenshot({ path: file(name), fullPage: true });
}

let page = await open(desktop);
await section(page, "geraete-ports", "#dev");
await page.locator(".wl", { hasText: "Zuhause" }).click();
await page.locator(".wlp svg").waitFor();
await section(page, "wlan-verlauf", "#wl");
await page.locator("[data-g=vlan]").click();
await section(page, "clients-vlan", "#cl");

page = await open({ ...desktop, viewport: { width: 1000, height: 900 } });
await page.locator(".row", { hasText: "Tablet" }).first().click();
await page.locator(".clp svg").waitFor();
await section(page, "client-verlauf", ".clp");

page = await open(phone);
await screen(page, "handy");
await screen(page, "handy-clients", ".tools");
await page.locator(".row", { hasText: "Tablet" }).first().click();
await page.locator(".clp svg").waitFor();
await screen(page, "handy-verlauf", ".row[aria-expanded=true]");
await browser.close();
