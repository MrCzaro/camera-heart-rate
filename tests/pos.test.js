// POS, the second method: a formula in place of the network. It must answer as the CRVSE project's Python app does.
// app-answers.py saved the app's answers.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { colourOf, posOf } from "../src/pos.js";

const app = JSON.parse(readFileSync(new URL("app-answers.json", import.meta.url), "utf8"));
const at = perSecond => (_, i) => 100 + i / perSecond;

test("the colour in the middle of a small picture is the one the Python app takes", () => {
  for (const { name, crop, middle } of app.pictures) {
    colourOf(Buffer.from(crop, "base64")).forEach((value, colour) =>
      assert.ok(Math.abs(value - middle[colour]) < 1e-9, `${name}: ${value}, the app says ${middle[colour]}`));
  }
});

test("the changing colour of a face gives the rates that the Python app gives, also in a light that swings", () => {
  for (const { name, colours, rates, clarity } of app.faces) {
    const mine = posOf(colours, colours.map(at(30)));
    assert.equal(mine.length, rates.length, name);
    mine.forEach((reading, i) => {
      if (rates[i] === null) assert.equal(reading.rate, null, name);
      else assert.ok(Math.abs(reading.rate - rates[i]) < 1e-5, `${name}: ${reading.rate}, the app says ${rates[i]}`);
      assert.ok(Math.abs(reading.clarity - clarity[i]) < 1e-7, `${name}: clarity ${reading.clarity}, the app says ${clarity[i]}`);
    });
  }
});

test("a slow camera, or lost pictures, do not change the rates", () => {
  const { colours } = app.faces.find(({ name }) => name === "a pulse of 72"), times = colours.map(at(30));
  for (const kept of [i => i % 5 !== 2, i => i % 2 || i % 14 === 0]) { // 24 pictures a second, and 17 at uneven times
    const mine = posOf(colours.filter((_, i) => kept(i)), times.filter((_, i) => kept(i)));
    assert.ok(mine.length === 3 && mine.every(({ rate, clarity }) => Math.abs(rate - 72) < 0.6 && clarity > 0.65), JSON.stringify(mine));
  }
});

test("less than one stretch of pictures gives no rate", () => {
  assert.deepEqual(posOf(Array(159).fill([168, 118, 96]), Array.from({ length: 159 }, at(30))), []);
});
