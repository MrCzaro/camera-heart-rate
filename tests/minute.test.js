// The second half of the minute, on the page: the breathing, what the visitor is told meanwhile, and how the reading ends.
import assert from "node:assert/strict";
import { describe } from "node:test";
import { breathe, button, cameraIsOn, check, frame, heard, read, row, says, start, test, visit } from "./visitor.js";

const SOURCE = "from your chest, experimental", READY = "Your heart rate is ready. You can stop.";

/** Opens the page and goes on to where the heart rate is final, 31 seconds after Start. */
async function halfway(t, { rates = [70, 71, 72], clarity, why = null, ...options } = {}) {
  const page = await visit(t, options);
  await page.clock.install();
  await start(page);
  await check(page, why);
  await page.clock.fastForward(31_000);
  await read(page, rates, { clarity, last: true });
  return page;
}

describe("after the heart rate", { concurrency: 3 }, () => {
  test("after the minute the page shows the breathing beside the heart rate, and the camera is off", async t => {
    const page = await halfway(t);
    assert.deepEqual(await row(page, "breath"), ["–", SOURCE]);
    assert.deepEqual(await says(page), [READY, "For your breathing, hold still to the end."]);
    await page.clock.fastForward(29_000);
    assert.equal(await cameraIsOn(page), true);
    await breathe(page, { rate: 14.6 });
    await button(page, "Measure again").waitFor();
    assert.equal(await cameraIsOn(page), false);
    assert.deepEqual([await row(page, "pulse"), await row(page, "breath")], [["71", "PhysNet v3, a neural network"], ["15", SOURCE]]);
    assert.deepEqual(await says(page), ["Done. The camera is off."]);
  });

  test("without a clear rhythm the page gives no number for breathing, and says what helps", async t => {
    const page = await halfway(t);
    await breathe(page, { rate: 24.3, clear: false });
    await button(page, "Measure again").waitFor();
    assert.deepEqual(await row(page, "breath"), ["–", "no number"]);
    assert.deepEqual(await row(page, "pulse"), ["71", "PhysNet v3, a neural network"]);
    assert.deepEqual(await says(page), ["Done. The camera is off.", "Breathing is unclear. Calm, even breaths help."]);
  });

  test("a check that only warns makes breathing rough, with the reason", async t => {
    const page = await halfway(t);
    await breathe(page, { rate: 15, why: "second" });
    await button(page, "Measure again").waitFor();
    assert.deepEqual(await row(page, "breath"), ["15", "experimental, rough"]);
    assert.deepEqual(await says(page), ["Done. The camera is off.", "Someone else was in the picture."]);
  });

  test("whatever became of the heart rate, the page says that breathing comes next, and at the end what it could read", async t => {
    const slow = "The camera is slow. More light helps.", unclear = "The pulse is unclear. More light helps.";
    const rough = await halfway(t, { why: "slow" });
    assert.deepEqual(await says(rough), ["A rough reading. Now your breathing.", slow]);
    await breathe(rough, { rate: 15 });
    await button(rough, "Measure again").waitFor();
    assert.deepEqual(await says(rough), ["A rough reading. The camera is off.", slow]);
    for (const [clear, words] of [[true, "Your heart rate couldn't be read."], [false, "No number this time."]]) {
      const missing = await halfway(t, { rates: [120, 60, 95, 140], clarity: 0.3 });
      assert.deepEqual(await says(missing), ["No number this time. Now your breathing.", unclear]);
      await breathe(missing, { rate: 15, clear });
      await button(missing, "Measure again").waitFor();
      assert.deepEqual((await says(missing)).slice(0, 2), [`${words} The camera is off.`, unclear]);
    }
  });

  test("while the camera is on the page names one reason at a time, and all of them when it is off", async t => {
    const page = await halfway(t, { why: "second" }), first = "Someone else was in the picture.";
    await breathe(page, { refused: true, why: "chest", last: false });
    assert.deepEqual(await says(page), ["A rough reading. Now your breathing.", first]);
    await breathe(page, { refused: true, why: "chest" });
    await button(page, "Measure again").waitFor();
    const [, ...reasons] = await says(page);
    assert.deepEqual(reasons, [first, "Breathing: too little of your chest shows."]);
  });

  test("a screen reader says the numbers too, but only when they are final", async t => {
    const page = await visit(t), before = ["Keep your face in the red frame and hold still.", "Breathe as usual, and don't talk."];
    await page.clock.install();
    await start(page);
    await read(page, [70, 71, 72]);
    assert.deepEqual(await row(page, "pulse"), ["71", "PhysNet v3, so far"]);
    assert.deepEqual(await heard(page), before);
    await page.clock.fastForward(31_000);
    await read(page, [], { last: true });
    assert.deepEqual(await heard(page), ["Heart rate: 71 a minute.", READY, "For your breathing, hold still to the end."]);
    assert.ok((await page.locator(".heard:visible").boundingBox()).height <= 1, "nobody else needs to see it");
    // Whatever changes there is said again, so nothing may change as long as there is no news.
    await page.evaluate(() => {
      window.changes = 0;
      const everything = { subtree: true, childList: true, characterData: true, attributes: true };
      new MutationObserver(all => { window.changes += all.length; }).observe(document.querySelector('[role="status"]'), everything);
    });
    await page.clock.fastForward(1000);
    assert.equal(await page.evaluate(() => window.changes), 0);
    await breathe(page, { rate: 14.6, why: "second" });
    await button(page, "Measure again").waitFor();
    const [pulse, breath, ...rest] = await heard(page);
    assert.deepEqual([pulse, breath], ["Heart rate: 71 a minute.", "Breathing: 15 a minute, rough."]);
    assert.deepEqual(rest, await says(page));
    await button(page, "Polski").click();
    assert.deepEqual((await heard(page)).slice(0, 2), ["Tętno: 71 na minutę.", "Oddech: 15 na minutę, wynik niepewny."]);
    await start(page);
    assert.equal((await heard(page)).length, before.length); // the numbers of the last reading are gone
  });

  test("Stop after the heart rate keeps it, and the page says why there is no breathing", async t => {
    const page = await halfway(t);
    await button(page, "Stop").click();
    await button(page, "Measure again").waitFor();
    assert.deepEqual([(await row(page, "pulse"))[0], ...await row(page, "breath")], ["71", "–", "no number"]);
    assert.deepEqual(await says(page), ["Done. The camera is off.", "Breathing needs the whole minute."]);
  });

  test("the blue frame goes around the chest, below the red one; without a chest there is none, and the page says so", async t => {
    const options = { face: [0.2, 0.25, 0.6, 0.65], reducedMotion: "reduce" };
    const page = await visit(t, { ...options, chest: 0.66 }), before = await frame(page, ".torso");
    await start(page);
    const [left, top, right, bottom] = await frame(page, ".torso");
    assert.ok(left <= 0.03 && right >= 0.97 && top > 0.66 && top < 0.69 && bottom >= 0.96, `${[left, top, right, bottom]}`);
    await button(page, "Stop").click();
    await button(page, "Start the camera").waitFor();
    assert.deepEqual(await frame(page, ".torso"), before);

    const close = await visit(t, { ...options, chest: null });
    await start(close);
    await breathe(close, { refused: true, why: "chest", last: false });
    await close.locator(".lines .pos.dot").waitFor(); // the lines to the numbers are drawn
    const blue = close.locator(".torso, .lines .breath");
    assert.deepEqual([await blue.count(), await blue.first().isVisible()], [1, false]); // no line either
    assert.equal((await says(close))[1], "Breathing: too little of your chest shows.");
  });

  test("on the way through the minute each mark lights up when its number is there, and only then", async t => {
    const lit = page => page.evaluate(() => ["half", "last"].map(which => {
      const colour = getComputedStyle(document.querySelector(`.station.${which}`), "::before").borderTopColor;
      return { "rgb(221, 28, 56)": "red", "rgb(21, 96, 212)": "blue" }[colour] ?? "grey";
    }));
    const page = await visit(t);
    await page.clock.install();
    await start(page);
    await page.clock.fastForward(31_000);
    assert.deepEqual(await lit(page), ["grey", "grey"]);
    await read(page, [70, 71, 72], { last: true });
    assert.deepEqual(await lit(page), ["red", "grey"]);
    await button(page, "Stop").click();
    await button(page, "Measure again").waitFor();
    assert.deepEqual(await lit(page), ["red", "grey"]);
    await start(page);
    assert.deepEqual(await lit(page), ["grey", "grey"]);
    await read(page, [70, 71, 72], { last: true });
    await breathe(page, { rate: 15 });
    assert.deepEqual(await lit(page), ["red", "blue"]);
  });
});
