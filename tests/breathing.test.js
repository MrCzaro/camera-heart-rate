// From strips of chest to one rate of breathing, or none. It must answer as the CRVSE project's Python app does, because
// that app is the one whose accuracy was measured. app-answers.py saved the app's answers to made-up chests.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { listener } from "../src/breathing.js";
import { rhythmOf } from "../src/rhythm.js";

const app = JSON.parse(readFileSync(new URL("app-answers.json", import.meta.url), "utf8"));
const every = pace => Array.from({ length: 60 * pace }, (_, i) => 100 + i / pace); // a minute of times, so many a second
const near = (one, other, far) => one === null || other === null ? one === other : Math.abs(one - other) < far;

/** What is made of somebody in a patterned jumper, seen at these times. */
function read(how, times) {
  const breath = listener();
  times.forEach((time, i) => breath.add({ grey: chest(how, time - times[0], i), width: WIDE, time }));
  return breath.read();
}

test("a minute of a moving chest gives the rate that the Python app gives, and is clear enough or not, as there", () => {
  for (const { name, how, rate, clarity, second, clear } of app.chests) {
    const mine = read(how, every(10)), said = `${name}: ${JSON.stringify(mine)}, the app says ${rate}, ${clarity}, ${second}`;
    assert.equal(mine.clear, clear, said);
    if (rate === null) continue; // where nothing at all moves, rounding leaves a rhythm here, but never a clear one
    assert.ok(near(mine.rate, rate, 1e-4) && near(mine.clarity, clarity, 1e-4) && near(mine.second, second, 0.02), said);
  }
});

test("while it listens it says how high the chest is, against the seconds before", () => {
  const breath = listener(), breaths = 15, deep = 0.3; // a third of a small pixel each way: first down, then up
  const seen = every(10).map((time, i) => breath.add({ grey: chest({ breaths, deep, grain: 1 }, i / 10, i), width: WIDE, time }));
  assert.equal(Math.abs(seen[0]), 0);
  seen.slice(100).forEach((height, i) => { // once it knows what the chest looks like
    const before = -deep * Math.sin(2 * Math.PI * breaths / 60 * (i + 98) / 10); // the middle of the last half second
    assert.ok(Math.abs(height - before) < deep / 2, `after ${(i + 100) / 10} s: ${height}, not ${before}`);
  });
});

test("strips that come slowly, or are missing, do not change the rate", () => {
  const { how } = app.chests[0]; // fifteen breaths a minute
  const slow = every(8).map((time, i) => time + 0.03 * Math.sin(i * i)); // and not even
  const lost = every(10).filter((_, i) => i % 7 && (i < 200 || i > 215)); // one in seven, and once a second and a half
  for (const times of [slow, lost]) {
    const { rate, clear } = read(how, times);
    assert.ok(clear && Math.abs(rate - 15) < 0.05, `${rate}, ${clear ? "clear" : "not clear"}`);
  }
});

test("where nothing changes there is no rhythm, though rounding leaves a trace of one", () => {
  const still = Array(600).fill(0.1), breath = { slowest: 0.1, fastest: 0.7, near: () => 14 };
  assert.deepEqual(rhythmOf(still, 0.1, breath), { rate: null, clarity: 0 });
});

const WIDE = 41, HIGH = 11;
const grains = noise(600 * WIDE * HIGH);

/** The strip that app-answers.py paints of that jumper, so many seconds after the first one, and with the grain of strip `i`. */
function chest({ breaths = 0, deep = 0, uneven = 0, sink = 0, sway = 0, aside = 0, light = 0, grain = 0 }, now, i) {
  const breath = Math.sin(2 * Math.PI * breaths / 60 * now + uneven * Math.sin(2 * Math.PI * now / 23));
  const down = deep * breath + sink * now / 60, right = aside * Math.sin(2 * Math.PI * sway / 60 * now + 1);
  return Uint16Array.from({ length: WIDE * HIGH }, (_, at) => {
    const x = at % WIDE, y = Math.floor(at / WIDE);
    const jumper = 120 + 45 * Math.sin(0.9 * (x - right) + 0.4) + 38 * Math.sin(0.8 * (y - down) + 0.25 * x);
    return 3 * Math.round((1 + light * breath) * jumper + grain * grains[i * WIDE * HIGH + at]); // red, green and blue
  });
}

/** So many values from -1 to 1 in no order, the same as in app-answers.py. */
function noise(count) {
  let seed = 1;
  return Float64Array.from({ length: count }, () => {
    seed = seed * 48271 % 2147483647;
    return 2 * seed / 2147483647 - 1;
  });
}
