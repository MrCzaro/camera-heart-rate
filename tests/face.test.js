// Where the face is, and the small picture of it that the network gets. Both must be as in the CRVSE project's Python
// app, because the network learned from such pictures. app-answers.py saved the app's answers.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { areaOf, placesOf, shrinker } from "../src/face.js";

const app = JSON.parse(readFileSync(new URL("app-answers.json", import.meta.url), "utf8"));

test("of several faces in the picture the largest one comes first", () => {
  const near = [{ x: 0.4, y: 0.7 }, { x: 0.7, y: 0.5 }, { x: 0.5, y: 0.3 }], far = [{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.25 }];
  assert.deepEqual(placesOf([far, near]), [[0.4, 0.3, 0.7, 0.7], [0.1, 0.1, 0.2, 0.25]]);
  assert.deepEqual(placesOf([]), []);
});

test("several looks at a face give the area that the Python app cuts out", () => {
  areaOf(app.looks).forEach((side, i) => {
    assert.ok(Math.abs(side - app.area[i]) < 1e-12, `${side}, the app says ${app.area[i]}`);
  });
});

test("the area is made as small as the Python app makes it, to the same colours", () => {
  for (const { name, width, height, area, crop } of app.pictures) {
    const small = shrinker(area, width, height)(paint(width, height)), theirs = Buffer.from(crop, "base64");
    assert.equal(small.length, theirs.length, name);
    assert.equal(theirs.filter((value, i) => value !== small[i]).length, 0, `${name}: so many values differ`);
  }
});

/** The picture that app-answers.py paints, as the browser's canvas would hold it. */
function paint(width, height) {
  const pixels = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      for (let colour = 0; colour < 3; colour++) pixels[i + colour] = (x * 7 + y * 13 + colour * 31 + (x * y >> 3)) & 255;
    }
  }
  return pixels;
}
