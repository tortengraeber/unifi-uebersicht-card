import { launch, openDemo } from "./browser.js";

const browser = await launch();
const file = (name) => new URL(`../docs/${name}.png`, import.meta.url).pathname;
for (const [name, options] of [
  ["uebersicht-dunkel", { colorScheme: "dark" }],
  ["uebersicht-hell", { colorScheme: "light" }],
  ["handy", { colorScheme: "dark", viewport: { width: 390, height: 844 } }],
]) {
  const page = await openDemo(browser, options);
  await page.locator("[data-hide]").click();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
  await page.screenshot({ path: file(name), fullPage: true });
}
const page = await openDemo(browser, { colorScheme: "dark", viewport: { width: 1000, height: 900 } });
await page.locator(".row", { hasText: "Tablet" }).first().click();
await page.locator(".clp svg").waitFor();
await page.locator(".clp").screenshot({ path: file("client-verlauf") });
await browser.close();
