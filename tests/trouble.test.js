// What the page says when something spoils a reading: what is wrong, while it can still be put right, and no number, or a
// rough one, at the end.
import assert from "node:assert/strict";
import { breathe, button, cameraIsOn, check, giveUp, read, readPos, says, start, test, visit } from "./visitor.js";

const REASONS = {
  away: "Your face left the red frame for a moment.",
  second: "Someone else was in the picture.",
  upright: "Turn your phone sideways.",
  slow: "The camera is slow. More light helps.",
  fast: "The camera takes too many pictures a second.",
  moving: "Too much movement.",
  device: "This device can't keep up. Close other apps.",
  unclear: "The pulse is unclear. More light helps.",
  apart: "The two methods differ by 5 beats or more.",
};

test("whatever spoils a reading, the page says it at once, until it is put right, and still when the camera is off", async t => {
  const page = await visit(t);
  for (const [why, words] of Object.entries(REASONS)) {
    await start(page);
    await read(page, [70, 71, 72]);
    await check(page, why);
    // Turning a phone in the middle would end the reading, so that is said only at the end.
    const now = why === "upright" ? "Breathe as usual, and don't talk." : words;
    assert.deepEqual(await says(page), ["Keep your face in the red frame and hold still.", now]);
    await check(page, null);
    assert.equal((await says(page)).includes(words), false);
    await check(page, why);
    await button(page, "Stop").click();
    await button(page, "Measure again").waitFor();
    assert.deepEqual(await says(page), ["Done. The camera is off.", words, "Breathing needs the whole minute."]);
  }
});

test("a check that fails leaves no number: both go, and at the end the page says why there is none", async t => {
  const page = await visit(t), numbers = page.locator(".pulse b, .pos b");
  await page.clock.install();
  await start(page);
  await read(page, [70, 71, 72]);
  await readPos(page, [72, 72, 72]);
  assert.deepEqual(await numbers.allInnerTexts(), ["71", "72"]);
  await check(page, "slow", { refused: true });
  assert.deepEqual(await numbers.allInnerTexts(), ["–", "–"]);
  await page.clock.fastForward(31_000);
  await read(page, [71, 72], { last: true });
  assert.deepEqual(await numbers.allInnerTexts(), ["–", "–"]);
  assert.deepEqual(await says(page), ["No number this time. Now your breathing.", REASONS.slow]);
  await breathe(page, { refused: true, why: "slow" });
  await button(page, "Measure again").waitFor();
  assert.deepEqual(await says(page), ["No number this time. The camera is off.", REASONS.slow]);
});

test("a check that only warns leaves the number, marked as rough and with the reason", async t => {
  const page = await visit(t), number = page.locator(".pulse b"), source = page.locator(".pulse small:visible");
  await page.clock.install();
  await start(page);
  await check(page, "second");
  await page.clock.fastForward(31_000);
  await read(page, [70, 71, 72], { last: true });
  assert.deepEqual([await number.innerText(), await source.innerText()], ["71", "PhysNet v3, rough"]);
  assert.deepEqual(await says(page), ["A rough reading. Now your breathing.", REASONS.second]);
});

test("a device too slow for the network is told so at the end", async t => {
  const page = await visit(t);
  await page.clock.install();
  await start(page);
  await page.clock.fastForward(31_000);
  await read(page, [70, 71], { last: true });
  assert.deepEqual(await says(page), ["No number this time. Now your breathing.", REASONS.device]);
});

for (const [why, words, heading] of [
  ["close", "Sit further back, in the middle of the picture.", "Your face is too near the edge"],
  ["moving", "Getting ready. Hold still.", "Too much movement"],
  ["chest", "Sit further back, so your chest shows too.", "Your face is too near the edge"], // it hardly gets so far
]) {
  test(`a face that can't be read yet: "${words}" After 15 seconds the camera goes off: "${heading}"`, async t => {
    const page = await visit(t, { face: null });
    await page.clock.install();
    await button(page, "Start the camera").click();
    await button(page, "Stop").waitFor();
    await page.evaluate(why => window.pulse.onWait(why), why);
    assert.equal((await says(page))[0], words);
    await page.evaluate(() => window.pulse.onWait(null)); // the face went out of the picture
    assert.equal((await says(page))[0], "Getting ready. Look at the camera.");
    await page.evaluate(why => window.pulse.onWait(why), why);
    await page.clock.fastForward(15_000);
    await page.getByRole("heading", { name: heading }).waitFor();
    assert.equal(await cameraIsOn(page), false);
  });
}

for (const [why, heading] of [["away", "Your face left the red frame"], ["moving", "Too much movement"]]) {
  test(`when breathing could not be read either, the camera goes off at once: "${heading}"`, async t => {
    const page = await visit(t);
    await start(page);
    await read(page, [70, 71, 72]);
    await giveUp(page, why);
    await page.getByRole("heading", { name: heading }).waitFor();
    assert.equal(await cameraIsOn(page), false);
    assert.ok(await button(page, "Try again").isVisible());
  });
}
