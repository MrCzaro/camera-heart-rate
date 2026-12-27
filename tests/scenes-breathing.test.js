// Whole minutes in front of the camera, drawn as in scenes.test.js: the real face finder looks at them, and the breathing
// is read as in life. Only the network is a stand-in, which always sees a pulse of 72.
import assert from "node:assert/strict";
import { describe } from "node:test";
import { frame, patiently, says, start, test, top, tops, visit } from "./visitor.js";

/** Takes a whole reading of a drawn scene and gives the page when the camera is off. */
async function wholeReading(t, scene, options) {
  const page = await visit(t, { scene: { place: () => [[0.5, 0.5, 1]], ...scene }, ...options });
  await start(page);
  await finish(page);
  return page;
}

const finish = page => page.locator('main:is([data-phase="done"], [data-phase="problem"])').waitFor(patiently);

const numbers = page => page.locator(".pulse b, .breath b").allInnerTexts();

describe("a minute in front of the camera", { concurrency: 4 }, () => {
  test("somebody who breathes 15 times a minute gets both numbers, and the lines show their beats and breaths", async t => {
    const page = await wholeReading(t, {}, { reducedMotion: "reduce" }); // so the lines show the last seconds of each wave
    assert.deepEqual(await numbers(page), ["72", "15"]);
    assert.deepEqual(await says(page), ["Done. The camera is off."]);
    for (const [line, apart] of [["pulse", 60 / 72], ["pos", 60 / 72], ["breath", 60 / 15]]) {
      const ago = await tops(page, line);
      assert.ok(ago.length >= 3, `${line}: ${ago}`);
      ago.slice(1).forEach((one, i) => assert.ok(Math.abs((one - ago[i]) / apart - 1) < 0.15, `${line}: ${ago}`));
      if (line === "pos") assert.ok(ago[0] < 1.25, `as high to its end: ${ago}`); // this line is level from there on
      assert.ok((await top(page, line)).high > 5, `${line} is almost flat`);
    }
  });

  test("where nobody breathes there is no number for it", async t => {
    const page = await wholeReading(t, { breaths: 0 });
    assert.deepEqual(await numbers(page), ["72", "–"]);
    assert.deepEqual(await says(page), ["Done. The camera is off.", "Breathing is unclear. Calm, even breaths help."]);
  });

  test("a camera too slow for the heart rate can still see the breathing", async t => {
    const page = await wholeReading(t, { pace: 18, breaths: 20 });
    assert.deepEqual(await numbers(page), ["–", "20"]);
    const slow = "The camera is slow. More light helps.";
    assert.deepEqual(await says(page), ["Your heart rate couldn't be read. The camera is off.", slow]);
  });

  test("one too slow for both gives no number, and the reading ends at 30 seconds", async t => {
    const page = await wholeReading(t, { pace: 14 });
    assert.deepEqual(await numbers(page), ["–", "–"]);
    assert.deepEqual(await says(page), ["No number this time. The camera is off.", "The camera is slow. More light helps."]);
    assert.ok(await page.evaluate(() => window.filmed) < 40);
  });

  test("somebody who sits too close is asked to show their chest, and the minute begins when it shows", async t => {
    // At first the red frame reaches down to 0.95. Then they do as the page says.
    const place = (_, since) => [[0.5, since("Sit further back, so your chest shows too.") > 1 ? 0.5 : 0.65, 1]];
    const page = await visit(t, { scene: { place }, reducedMotion: "reduce" });
    await start(page);
    const [left, top, right, bottom] = await frame(page, ".torso");
    assert.ok(left <= 0.03 && right >= 0.97 && top > 0.8 && top < 0.84 && bottom > 0.96, `${[left, top, right, bottom]}`);
  });

  test("if it never shows, the page reads the heart rate alone, says why, and ends at 30 seconds", async t => {
    const page = await visit(t, { scene: { place: () => [[0.5, 0.65, 1]] } });
    const why = "Breathing: too little of your chest shows.";
    await start(page);
    await page.getByText(why).waitFor();
    assert.equal(await page.locator(".torso").isVisible(), false);
    await finish(page);
    assert.deepEqual([await numbers(page), await says(page)], [["72", "–"], ["Done. The camera is off.", why]]);
    assert.ok(await page.evaluate(() => window.filmed) < 50);
  });

  test("a face that leaves after the heart rate is final ends the reading, but the heart rate stays", async t => {
    const page = await wholeReading(t, { place: time => [[time < 38 ? 0.5 : 0.84, 0.5, 1]] });
    assert.deepEqual(await numbers(page), ["72", "–"]);
    assert.deepEqual(await says(page), ["Done. The camera is off.", "Your face left the red frame for a moment."]);
    assert.ok(await page.evaluate(() => window.filmed) < 50);
  });

  test("a head that starts to nod later on leaves the heart rate, but no breathing", async t => {
    const place = time => [[0.5, 0.5 + (time > 24 ? 0.025 * Math.sin(2 * Math.PI * 1.5 * time) : 0), 1]];
    const page = await wholeReading(t, { place });
    assert.deepEqual(await numbers(page), ["72", "–"]);
    assert.deepEqual(await says(page), ["Done. The camera is off.", "Too much movement."]);
  });
});
