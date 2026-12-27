import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

export const launch = () => chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });

/* Öffnet die Demo; die Symbole kommen aus node_modules statt aus dem Netz. */
export async function openDemo(browser, options = {}) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, ...options });
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.route("https://cdn.jsdelivr.net/**", async (route) => {
    const name = route.request().url().split("/").pop();
    const body = await readFile(new URL(`../node_modules/@mdi/svg/svg/${name}`, import.meta.url));
    await route.fulfill({
      body,
      contentType: "image/svg+xml",
      headers: { "access-control-allow-origin": "*" },
    });
  });
  await page.goto(new URL("../demo/index.html", import.meta.url).href);
  await page.locator(".row").first().waitFor();
  return page;
}
