// The waves on the lines: the pulse as the network and POS see it, and the chest as it rises and sinks. The test moves the
// clock, so that every wave is where it belongs at that moment.
import assert from "node:assert/strict";
import { describe } from "node:test";
import { breathe, read, start, test, top, visit } from "./visitor.js";

/** Opens the page and starts a reading. From then on time goes by only when the test says so. */
async function begin(t, options = {}) {
  const resting = { face: [0.2625, 0.11, 0.7375, 0.744], chest: 0.765 }; // where the frames are anyway, so that they never move
  const page = await visit(t, { viewport: { width: 1440, height: 800 }, ...resting, ...options });
  await page.clock.install({ time: 0 });
  await start(page);
  await page.clock.pauseAt(20_000); // later than now, however busy the computer is
  return page;
}

/**
 * Has the stand-in find a stretch of a wave, from the second `from` on, with one beat at each of these moments. It is
 * complete up to the second `until`.
 */
const wave = (page, of, beats, { from = 0, until = 8, length = until - from, high = 1 } = {}) => page.evaluate(stretch => {
  const { of, beats, from, until, length, high } = stretch;
  const times = Array.from({ length: length * 30 }, (_, i) => from + i / 30);
  const values = times.map(time => high * Math.max(0, ...beats.map(beat => Math.exp(-(((time - beat) / 0.08) ** 2)))));
  window.pulse.onWave({ of, at: from * 30, times, values, until });
}, { of, beats, from, until, length, high });

describe("the waves", { concurrency: 3 }, () => {
  test("a heartbeat that the network finds travels along the red line to the number, as fast as time goes by", async t => {
    const page = await begin(t);
    await page.clock.fastForward(100);
    assert.equal(await top(page, "pulse"), null);
    await wave(page, "pulse", [1]);
    await wave(page, "pos", []);
    const seen = [];
    for (let i = 0; i < 4; i++) {
      await page.clock.fastForward(1000);
      seen.push(await top(page, "pulse"));
    }
    assert.ok(seen.slice(1).every(beat => beat?.high > 20), JSON.stringify(seen));
    const [first, second, third] = seen.slice(1).map(({ x }) => x);
    assert.ok(second - first > 40 && Math.abs(third - second - (second - first)) < 3, `${[first, second, third]}`);
  });

  test("where no more is known yet the wave stands still, and then goes on from there", async t => {
    const page = await begin(t);
    await wave(page, "pos", []);
    await wave(page, "pulse", [1], { until: 4 });
    await page.clock.fastForward(3000);
    const before = await top(page, "pulse");
    await page.clock.fastForward(2000);
    const waiting = await top(page, "pulse");
    assert.ok(waiting.x > before.x, `${before.x}, then ${waiting.x}`);
    await page.clock.fastForward(3000);
    assert.deepEqual(await top(page, "pulse"), waiting);
    await wave(page, "pulse", [], { from: 4, until: 8 });
    await page.clock.fastForward(1000);
    const after = await top(page, "pulse");
    assert.ok(Math.abs(after.x - waiting.x - (waiting.x - before.x)) < 3, `${[before.x, waiting.x, after.x]}`); // a second each
  });

  test("stretches that overlap add up to one wave", async t => {
    const page = await begin(t);
    await wave(page, "pos", []);
    await wave(page, "pulse", [1, 3], { until: 2, length: 4, high: 0.3 });
    await wave(page, "pulse", [3], { from: 2, until: 8, high: 0.6 });
    await page.clock.fastForward(2000);
    const { high: alone } = await top(page, "pulse");
    await page.clock.fastForward(2000);
    const { high: together } = await top(page, "pulse");
    assert.ok(Math.abs(together / alone - 3) < 0.1, `${alone}, then ${together}`);
  });

  for (const [device, width, height] of [["a laptop", 1440, 800], ["a phone", 393, 659]]) {
    test(`on ${device} the network and POS show the same beat one below the other, whichever is found first`, async t => {
      const page = await begin(t, { viewport: { width, height } });
      await wave(page, "pos", [1.5], { until: 4 });
      await page.clock.fastForward(1000);
      await wave(page, "pulse", [1.5], { until: 8 });
      await page.clock.fastForward(3000);
      const [network, formula] = [await top(page, "pulse"), await top(page, "pos")];
      assert.ok(network.high > 2 * formula.high, `${network.high} and ${formula.high}`);
      assert.ok(Math.abs(network.x - formula.x) < 2, `${network.x} and ${formula.x}`);
      await page.clock.fastForward(6000); // no more of POS is known, so the other line waits for it
      assert.ok(Math.abs((await top(page, "pulse")).x - (await top(page, "pos")).x) < 2);
    });
  }

  test("the blue line shows the chest rise before any pulse is known, and runs more slowly", async t => {
    const page = await begin(t);
    await wave(page, "breath", [1], { until: 12 });
    await page.clock.fastForward(4000);
    const first = await top(page, "breath");
    assert.equal(await top(page, "pulse"), null);
    await wave(page, "pos", []);
    await wave(page, "pulse", [1]);
    await page.clock.fastForward(2000);
    const second = await top(page, "breath"), red = await top(page, "pulse");
    await page.clock.fastForward(2000);
    const blue = (second.x - first.x) / 2, pulse = ((await top(page, "pulse")).x - red.x) / 2;
    assert.ok(blue > 15 && Math.abs(pulse / blue - 3) < 0.1, `${blue} and ${pulse} pixels a second`);
  });

  test("a faint wave stays low, and the strongest is no higher than a clear one", async t => {
    const page = await begin(t, { viewport: { width: 393, height: 659 } }), heights = [];
    for (const [at, high] of [[1, 0.4], [9, 1], [17, 5]]) { // so far apart that the line shows one at a time
      for (const of of ["pulse", "pos", "breath"]) await wave(page, of, [at], { from: at - 1, until: at + 7, high });
      await page.clock.fastForward(at === 1 ? 3000 : 8000);
      heights.push(await Promise.all(["pulse", "pos", "breath"].map(async of => (await top(page, of)).high)));
    }
    const [faint, clear, strong] = heights;
    faint.forEach((low, i) => assert.ok(Math.abs(low / clear[i] - 0.4) < 0.1, JSON.stringify(heights)));
    strong.forEach((high, i) => assert.ok(Math.abs(high - clear[i]) < 1, JSON.stringify(heights)));
  });

  test("when the camera is off the waves stand still, and the next reading begins with flat lines", async t => {
    const page = await begin(t);
    await read(page, [70, 71, 72], { last: true });
    for (const of of ["pulse", "pos", "breath"]) await wave(page, of, [1]);
    await page.clock.fastForward(3000);
    await breathe(page, { rate: 15 });
    await page.clock.fastForward(100);
    const waves = () => Promise.all(["pulse", "pos", "breath"].map(of => top(page, of))), last = await waves();
    assert.ok(last.every(wave => wave), JSON.stringify(last));
    await page.clock.fastForward(2000);
    assert.deepEqual(await waves(), last);
    await page.clock.resume();
    await start(page);
    await page.waitForTimeout(100);
    assert.deepEqual(await waves(), [null, null, null]);
  });

  test("for visitors who asked for less movement the lines stay flat, and show their waves only when the camera is off", async t => {
    const page = await begin(t, { reducedMotion: "reduce" });
    await read(page, [70, 71, 72], { last: true });
    for (const of of ["pulse", "pos", "breath"]) await wave(page, of, [5]);
    const waves = () => Promise.all(["pulse", "pos", "breath"].map(of => top(page, of)));
    await page.clock.fastForward(3000);
    assert.deepEqual(await waves(), [null, null, null]);
    await page.clock.fastForward(3000);
    assert.deepEqual(await waves(), [null, null, null]);
    await breathe(page, { rate: 15 });
    await page.clock.fastForward(100);
    const last = await waves();
    assert.ok(last.every(wave => wave), JSON.stringify(last));
    await page.clock.fastForward(3000);
    assert.deepEqual(await waves(), last);
  });
});
