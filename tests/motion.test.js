// How much the head moves, measured on the small face pictures. It must come out as in the CRVSE project's Python app,
// whose limits were set on recordings of people at rest and at exercise. app-answers.py saved the app's answers.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { heartBand } from "../src/bandpass.js";
import { motionOf, tracker } from "../src/motion.js";

const app = JSON.parse(readFileSync(new URL("app-answers.json", import.meta.url), "utf8"));
const at = perSecond => (_, i) => 100 + i / perSecond;

test("only the rhythms a heart could have are left of a signal, as in the Python app", () => {
  const mine = heartBand(Array.from({ length: 200 }, (_, i) => i % 37 % 11));
  app.filtered.forEach((value, i) => assert.ok(Math.abs(mine[i] - value) < 1e-8, `value ${i}: ${mine[i]}, the app says ${value}`));
});

test("a moving head is followed from picture to picture, and its movement measured, as in the Python app", () => {
  const near = (mine, theirs) => Math.abs(mine - theirs) < 1e-4; // pixels; the limits are 0.9 and 1.7
  for (const { name, places, end, far, regular } of app.ways) {
    const track = tracker(), seen = places.map(place => track(paint(...place))), mine = motionOf(seen, places.map(at(30)));
    seen.at(-1).forEach((side, i) => assert.ok(near(side, end[i]), `${name}: at ${seen.at(-1)}, the app says ${end}`));
    assert.ok(near(mine.far, far), `${name}: ${mine.far} far, the app says ${far}`);
    assert.equal(mine.regular, regular, name);
  }
});

test("a slow camera, or lost pictures, do not change the measure", () => {
  const { places, far, regular } = app.ways.find(({ name }) => name === "a nod 90 times a minute");
  const track = tracker(), seen = places.map(place => track(paint(...place))), times = places.map(at(30));
  const kept = seen.map((_, i) => i).filter(i => i % 2 === 0 && i % 31);
  const mine = motionOf(kept.map(i => seen[i]), kept.map(i => times[i]));
  assert.ok(Math.abs(mine.far - far) < 0.03 * far, `${mine.far}, with every picture ${far}`);
  assert.equal(mine.regular, regular);
});

test("less than one stretch of pictures says nothing about movement", () => {
  assert.deepEqual(motionOf(Array(159).fill([0, 0]), Array.from({ length: 159 }, at(30))), { far: 0, regular: 0 });
});

/** The small picture of a head that app-answers.py paints, with the head so far to the right and down. */
function paint(x, y) {
  const picture = new Uint8Array(72 * 72 * 3);
  for (let down = 0, i = 0; down < 72; down++) {
    for (let across = 0; across < 72; across++) {
      const spot = (a, b, wide) => Math.exp(-((across - x - a) ** 2 + (down - y - b) ** 2) / (2 * wide ** 2));
      const grey = 90 + 0.2 * across + 90 * spot(36, 34, 14) - 60 * spot(30, 30, 2.5) - 60 * spot(42, 30, 2.5) - 40 * spot(36, 44, 4);
      for (let colour = 0; colour < 3; colour++) picture[i++] = Math.round(grey - 9 * colour);
    }
  }
  return picture;
}
