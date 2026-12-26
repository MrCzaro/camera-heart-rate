// The arithmetic from a pulse wave to one heart rate. It must answer as the CRVSE project's Python app does, because
// that app is the one whose accuracy was measured. app-answers.py saved the app's answers to made-up signals.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { combine, rateOf } from "../src/heart-rate.js";

const app = JSON.parse(readFileSync(new URL("app-answers.json", import.meta.url), "utf8"));
const evenTimes = (count, perSecond) => Array.from({ length: count }, (_, i) => 100 + i / perSecond);

test("a stretch of pulse wave gives the rate and the clarity that the Python app gives", () => {
  for (const { name, fps, wave, rate, clarity } of app.waves) {
    const mine = rateOf(wave, evenTimes(wave.length, fps));
    if (rate === null) assert.equal(mine.rate, null, name);
    else assert.ok(Math.abs(mine.rate - rate) < 1e-6, `${name}: ${mine.rate}, the app says ${rate}`);
    assert.ok(Math.abs(mine.clarity - clarity) < 1e-9, `${name}: clarity ${mine.clarity}, the app says ${clarity}`);
  }
});

test("pictures that come late, or are lost, do not change the rate", () => {
  const times = []; // a camera that slows down halfway, from 30 to 22 pictures a second, and loses every ninth
  for (let i = 0, time = 100; times.length < 160; time += 1 / (i++ < 90 ? 30 : 22)) if (i % 9) times.push(time);
  const pulse = time => Math.sin(2 * Math.PI * 1.2 * time) + 0.4 * Math.sin(2 * Math.PI * 2.4 * time); // 72 a minute
  const { rate, clarity } = rateOf(times.map(pulse), times);
  assert.ok(Math.abs(rate - 72) < 0.5 && clarity > 0.65, `${rate}, clarity ${clarity}`);
});

test("fewer than 20 pictures a second give no rate, as in the Python app", () => {
  const { wave } = app.waves[0];
  assert.ok(rateOf(wave, evenTimes(160, 21)).rate);
  assert.deepEqual(rateOf(wave, evenTimes(160, 19)), { rate: null, clarity: 0 });
});

test("several readings become the one rate that the Python app makes of them, or none", () => {
  for (const { name, readings, rate, status } of app.lists) {
    const mine = combine(readings.map(([rate, clarity]) => ({ rate, clarity })));
    if (rate === null) assert.equal(mine, null, name);
    else assert.deepEqual({ ...mine, rate: +mine?.rate.toFixed(6) }, { rate: +rate.toFixed(6), rough: status !== "ok" }, name);
  }
});
