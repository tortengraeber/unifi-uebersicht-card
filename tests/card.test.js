import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { launch, openDemo } from "./browser.js";

let browser;
before(async () => (browser = await launch()));
after(() => browser.close());

test("zeigt Geräte mit richtigen Namen, nicht mit Portnamen", async () => {
  const page = await openDemo(browser);
  assert.deepEqual(await page.locator(".dn b").allInnerTexts(), [
    "Cloud Gateway",
    "USW Ultra",
    "U6 Lite",
    "U6 Mesh",
  ]);
  assert.deepEqual(page.errors, []);
});

test("Access Points mit einem Port haben keine Portleiste", async () => {
  const page = await openDemo(browser);
  assert.equal(await page.locator(".dev", { hasText: "U6 Lite" }).locator(".port").count(), 0);
  assert.equal(await page.locator(".dev", { hasText: "USW Ultra" }).locator(".port").count(), 8);
});

test("gruppiert nach VLAN und filtert über die Suche", async () => {
  const page = await openDemo(browser);
  await page.locator("[data-g=vlan]").click();
  assert.equal(await page.locator(".grp").count(), 3);
  await page.locator("input").fill("notebook");
  assert.equal(await page.locator(".row").count(), 1);
});

test("öffnet und schließt den Client-Verlauf", async () => {
  const page = await openDemo(browser);
  await page.locator(".row", { hasText: "Tablet" }).first().click();
  await page.locator(".clp svg").waitFor();
  assert.match(await page.locator(".clp").innerText(), /Geladen[\s\S]*Verbunden:/);
  await page.locator(".clp .btn[data-cl]").click();
  assert.equal(await page.locator(".clp").count(), 0);
});

test("WLAN-Verlauf nennt nur ganze Clients", async () => {
  const page = await openDemo(browser);
  await page.locator(".wl", { hasText: "Zuhause" }).click();
  await page.locator(".wlp svg").waitFor();
  assert.match(await page.locator(".wlp").innerText(), /mindestens \d+, höchstens \d+ Clients/);
});

test("neue Werte ersetzen keine Elemente und verändern die Höhe nicht", async () => {
  const page = await openDemo(browser, { viewport: { width: 390, height: 800 } });
  const result = await page.evaluate(async () => {
    const rows = [...card.shadowRoot.querySelectorAll(".row, .port")];
    const height = document.documentElement.scrollHeight;
    const states = { ...mockHass.states };
    for (const [id, s] of Object.entries(states))
      if (/^M/.test(s.attributes.unit_of_measurement || "")) states[id] = { ...s, state: "5" };
    card.hass = { ...mockHass, states };
    await new Promise((r) => setTimeout(r, 1200));
    return {
      kept: rows.every((r) => r.isConnected),
      grown: document.documentElement.scrollHeight - height,
      rate: card.shadowRoot.querySelector(".rate b").textContent,
    };
  });
  assert.equal(result.kept, true);
  assert.equal(result.grown, 0);
  assert.equal(result.rate, "5,0 Mbit/s");
});

test("Client-Namen werden nicht als HTML ausgeführt", async () => {
  const page = await openDemo(browser);
  const images = await page.evaluate(async () => {
    const id = Object.keys(mockHass.states).find(
      (k) => k.startsWith("device_tracker") && mockHass.states[k].attributes.ip,
    );
    const s = mockHass.states[id];
    const attributes = { ...s.attributes, friendly_name: "<img src=x>" };
    card.hass = { ...mockHass, states: { ...mockHass.states, [id]: { ...s, attributes } } };
    await new Promise((r) => setTimeout(r, 1200));
    return [
      card.shadowRoot.querySelectorAll("img").length,
      card.shadowRoot.textContent.includes("<img src=x>"),
    ];
  });
  assert.deepEqual(images, [0, true]);
});
