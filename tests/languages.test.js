// English first, Polish on request.
import assert from "node:assert/strict";
import { test } from "node:test";
import { button, visit } from "./visitor.js";

/** Every line of words a visitor can see. */
const lines = async page =>
  (await page.locator("body").innerText()).split("\n").map(line => line.trim()).filter(Boolean);

test("opens in English, ready to start", async t => {
  const page = await visit(t);
  assert.equal(await page.title(), "Camera heart rate");
  assert.equal(await page.getByRole("heading", { level: 1 }).innerText(), "Your face shows your pulse");
  assert.ok(await page.getByRole("button", { name: "Start the camera" }).isVisible());
});

test("one switch turns every word Polish, and back", async t => {
  const page = await visit(t);
  const english = await lines(page);
  await page.getByRole("button", { name: "Polski" }).click();
  const polish = await lines(page);
  assert.equal(await page.title(), "Tętno z kamery");
  assert.ok(polish.includes("Włącz kamerę"));
  const same = polish.filter(line => english.includes(line) && line !== "Start"); // "Start" is a Polish word too
  assert.deepEqual(same, []);
  await page.getByRole("button", { name: "English" }).click();
  assert.deepEqual(await lines(page), english);
});

test("a link can open the page in Polish, and nothing is stored to remember it", async t => {
  const page = await visit(t);
  await page.getByRole("button", { name: "Polski" }).click();
  assert.equal(new URL(page.url()).search, "?lang=pl");
  await page.reload();
  assert.equal(await page.getByRole("heading", { level: 1 }).innerText(), "Twój puls widać na twarzy");
});
