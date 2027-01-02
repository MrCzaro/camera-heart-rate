// English first, Polish on request.
import assert from "node:assert/strict";
import { address, test, visit } from "./visitor.js";

/** Every piece of text a visitor can see. */
const texts = page => page.evaluate(() => {
  const texts = [], walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const { data, parentElement } = walker.currentNode;
    if (data.trim() && parentElement.checkVisibility()) texts.push(data.trim());
  }
  return texts;
});

test("opens in English, ready to start", async t => {
  const page = await visit(t);
  assert.equal(await page.title(), "Camera heart rate");
  assert.equal(await page.getByRole("heading", { level: 1 }).innerText(), "Your face shows your pulse");
  assert.ok(await page.getByRole("button", { name: "Start the camera" }).isVisible());
});

for (const phone of [false, true]) test(`one switch turns every word Polish, and back, on a ${phone ? "phone" : "computer"}`, async t => {
  const page = await visit(t, { hasTouch: phone });
  // Also the words that come up only later: during a reading, or when something goes wrong.
  await page.evaluate(() => document.querySelectorAll("[hidden]").forEach(part => part.removeAttribute("hidden")));
  const english = await texts(page), alone = await page.evaluate(() =>
    [...document.querySelectorAll(".en")].filter(one => !one.nextElementSibling?.matches(".pl")).map(one => one.textContent));
  assert.deepEqual(alone, [], "without Polish right after it");
  await page.getByRole("button", { name: "Polski" }).click();
  const polish = await texts(page);
  assert.equal(await page.title(), "Tętno z kamery");
  assert.ok(polish.includes(phone ? "Zmierz kogoś innego" : "Włącz kamerę"));
  const same = new Set(polish.filter(text => english.includes(text) && /\p{L}{3}/u.test(text))); // numbers and signs may be
  assert.deepEqual([...same], ["PhysNet v3", "POS", "Stop", "Start", "Cezary Tubacki", "CRVSE"]); // names, and two words Polish has too
  await page.getByRole("button", { name: "English" }).click();
  assert.deepEqual(await texts(page), english);
});

test("both languages tell the same numbers", async t => {
  const page = await visit(t), both = await page.evaluate(() =>
    [...document.querySelectorAll(".en")].map(one => [one.textContent, one.nextElementSibling.textContent]));
  const numbers = text => (text.replaceAll(",", ".").match(/\d+(\.\d+)?/g) ?? []).toSorted();
  assert.ok(both.some(([english]) => numbers(english).length));
  for (const [english, polish] of both) assert.deepEqual(numbers(polish), numbers(english), english);
});

test("a link can open the page in Polish, and nothing is stored to remember it", async t => {
  const page = await visit(t);
  await page.getByRole("button", { name: "Polski" }).click();
  assert.equal(new URL(page.url()).search, "?lang=pl");
  await page.reload();
  assert.equal(await page.getByRole("heading", { level: 1 }).innerText(), "Twój puls widać na twarzy");
  await page.getByRole("button", { name: "English" }).click();
  assert.equal(page.url(), address);
});

test("the switch leaves the rest of the address as it is", async t => {
  const page = await visit(t, { at: "?report" }), asked = () => [...new URL(page.url()).searchParams.keys()];
  await page.getByRole("button", { name: "Polski" }).click();
  assert.deepEqual(asked(), ["report", "lang"]);
  await page.getByRole("button", { name: "English" }).click();
  assert.deepEqual(asked(), ["report"]);
});
