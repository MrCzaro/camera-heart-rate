// From stretches that overlap by half back to one pulse wave, as the page draws it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { drawable, STEP, STRETCH } from "../src/stretches.js";
import { newWaves } from "../src/waves.js";

const beat = i => 3 + 0.2 * Math.sin(2 * Math.PI * 72 / 60 * i / 30); // the pulse of a camera with 30 pictures a second

/** Puts so many stretches of this wave together, each as clear as this. */
function together(count, clarity) {
  const { add, pulse } = newWaves();
  for (let at = 0; at < count * STEP; at += STEP) {
    const times = Array.from({ length: STRETCH }, (_, i) => (at + i) / 30);
    add({ of: "pulse", at, times, values: drawable(times.map((_, i) => beat(at + i)), clarity), until: times[STEP] });
  }
  return pulse.values;
}

test("the stretches of a clear pulse add up to one smooth wave that reaches the full height", () => {
  const wave = together(5, 0.9), middle = wave.slice(STEP, -STEP), high = Math.max(...middle);
  assert.ok(high >= 0.95 && high < 1.1, `${high}`);
  middle.forEach((value, i) => assert.ok(Math.abs(value / high - (beat(STEP + i) - 3) / 0.2) < 0.1, `value ${i}: ${value}`));
  assert.ok(Math.abs(wave[0]) < 0.01 && Math.abs(wave.at(-1)) < 0.01); // and it comes in and goes out softly
});

test("a pulse too unclear to count has a lower wave, the less clear the lower", () => {
  const [best, enough, faint, fainter] = [0.95, 0.65, 0.5, 0.3].map(clarity => Math.max(...together(3, clarity)));
  assert.equal(enough, best);
  assert.ok(faint < 0.7 * best && fainter < 0.3 * best && fainter > 0, `${[best, enough, faint, fainter]}`);
  assert.deepEqual(new Set(drawable(Array(STRETCH).fill(3), 0)), new Set([0])); // where nothing changes there is none
});
