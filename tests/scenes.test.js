// What else could be in front of a camera than one person who keeps still. The tests draw it, and the real face finder
// looks at it. The network is a stand-in that sees a clear pulse in anything, so only the checks can take the number away.
import assert from "node:assert/strict";
import { describe } from "node:test";
import { cameraIsOn, frame, says, start, test, visit, workers } from "./visitor.js";

const saying = (page, words) => page.getByRole("status").getByText(words).waitFor({ timeout: 30_000 });
const heading = (page, name) => page.getByRole("heading", { name }).waitFor({ timeout: 30_000 });

describe("in front of the camera", { concurrency: 3 }, () => {
  // This takes the longest, so it comes first.
  test("a device that has no time for most of the stretches gives a rough number, and the page says why", async t => {
    const page = await visit(t, { scene: { place: () => [[0.5, 0.5, 1]] }, stuck: true });
    await start(page);
    await page.locator(".pulse b.rough").waitFor({ timeout: 50_000 });
    assert.deepEqual(await page.locator(".pulse b, .pos b.final").allInnerTexts(), ["72", "72"]); // POS needs no network
    await saying(page, "This device can't keep up. Close other apps.");
  });

  test("a face too near is asked to sit further back, and the minute begins when it does", async t => {
    const place = (_, since) => [[0.5, 0.5, since("Sit further back, in the middle of the picture.") > 1 ? 1 : 2]];
    const page = await visit(t, { scene: { place }, reducedMotion: "reduce" });
    await start(page);
    const [left, top, right, bottom] = await frame(page), where = [1 - right, top, 1 - left, bottom];
    where.forEach((side, i) => assert.ok(Math.abs(side - [0.209, 0.22, 0.792, 0.802][i]) < 0.015, `the frame: ${where}`));
  });

  test("a face that will not keep still is asked to, and the minute waits for it", async t => {
    const place = (time, since) => [[0.5 + (since("Getting ready. Hold still.") > 6 ? 0 : 0.2 * Math.sin(5 * time)), 0.5, 1]];
    const page = await visit(t, { scene: { place } });
    await start(page);
    assert.ok(await page.evaluate(() => window.filmed) > 6);
  });

  test("a face that moves out of the red frame ends the reading", async t => {
    const page = await visit(t, { scene: { place: time => [[time < 6 ? 0.5 : 0.84, 0.5, 1]] } });
    await start(page);
    await heading(page, "Your face left the red frame");
    assert.equal(await cameraIsOn(page), false);
    await workers(page, 0);
  });

  test("so does one that is no longer in the picture", async t => {
    const page = await visit(t, { scene: { place: time => time < 6 ? [[0.5, 0.5, 1]] : [] } });
    await start(page);
    await heading(page, "Your face left the red frame");
  });

  test("a face that is partly out for a moment, and gone for another, leaves a rough number, and the page says why", async t => {
    const place = time => time > 16 && time < 18 ? [] : [[time > 6 && time < 9 ? 0.7 : 0.5, 0.5, 1]];
    const page = await visit(t, { scene: { place } });
    await start(page);
    await saying(page, "Your face left the red frame for a moment.");
    await page.locator(".pulse b.rough").waitFor({ timeout: 40_000 });
    assert.equal(await page.locator(".pulse b").innerText(), "72");
    await saying(page, "Your face left the red frame for a moment.");
  });

  test("a head that nods in time gives no number: the page says so at once, and ends the reading at 30 seconds", async t => {
    const place = time => [[0.5, 0.5 + 0.025 * Math.sin(2 * Math.PI * 1.5 * time), 1]]; // 90 times a minute
    const page = await visit(t, { scene: { place } });
    await start(page);
    await saying(page, "Too much movement.");
    await page.evaluate(() => { // from here on every number the page shows
      window.shown = [];
      for (const number of document.querySelectorAll(".pulse b, .pos b")) {
        new MutationObserver(() => window.shown.push(number.textContent)).observe(number, { childList: true });
      }
    });
    await heading(page, "Too much movement");
    assert.deepEqual(await page.evaluate(() => window.shown.filter(number => number !== "–")), []);
  });

  test("a second person is noticed", async t => {
    const page = await visit(t, { scene: { place: () => [[0.27, 0.5, 0.6], [0.75, 0.5, 0.55]] } });
    await start(page);
    await saying(page, "Someone else was in the picture.");
  });

  test("a slow camera gives no number, and the page says so early on", async t => {
    const page = await visit(t, { scene: { place: () => [[0.5, 0.5, 1]], pace: 15 } });
    await start(page);
    await saying(page, "The camera is slow. More light helps.");
    assert.ok(await page.evaluate(() => window.filmed) < 15);
    await page.locator(".pulse b.missing").waitFor({ timeout: 40_000 });
    assert.deepEqual(await page.locator(".pulse b, .pos b.missing").allInnerTexts(), ["–", "–"]);
  });

  const upright = { place: () => [[0.5, 0.5, 1]], width: 240, height: 320 };

  test("a phone held upright is asked to be turned, and the minute begins when it is", async t => {
    const page = await visit(t, { scene: { ...upright, turned: "Turn your phone sideways." } });
    await page.evaluate(() => {
      const main = document.querySelector("main"), look = () => {
        if (main.dataset.phase === "heart-rate") window.began ??= window.filmed;
      };
      new MutationObserver(look).observe(main, { attributes: true });
    });
    await start(page);
    assert.ok(await page.evaluate(() => window.began) < 8.5); // it did not wait any longer
    await page.locator(".pulse b.final").waitFor({ timeout: 40_000 });
  });

  test("one that stays upright gets a rough number, and learns why when nothing can be done about it any more", async t => {
    const page = await visit(t, { scene: upright });
    await start(page);
    await page.locator(".pulse b.so-far").waitFor({ timeout: 30_000 });
    assert.deepEqual(await says(page), ["Keep your face in the red frame and hold still.", "Breathe as usual, and don't talk."]);
    await page.locator('[data-phase="done"] .pulse b.rough').waitFor({ timeout: 40_000 });
    assert.ok((await says(page)).includes("Turn your phone sideways."));
  });

  test("a phone that is turned in the middle ends the reading: the red frame is no longer in its place", async t => {
    const page = await visit(t, { scene: { ...upright, turned: 12 } });
    await start(page);
    await heading(page, "The phone was turned");
  });

  test("a camera that stops giving pictures ends the reading", async t => {
    const page = await visit(t, { scene: { place: () => [[0.5, 0.5, 1]], until: 5 } });
    await start(page);
    await heading(page, "The camera stopped");
  });
});
