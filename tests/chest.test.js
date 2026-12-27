// The part of the picture that breathing is read from: everything below the red frame around the face, made small and
// averaged over each tenth of a second. It must be as in the CRVSE project's Python app, whose answers app-answers.py saved.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { chestOf } from "../src/chest.js";
import { paint } from "./paint.js";

const app = JSON.parse(readFileSync(new URL("app-answers.json", import.meta.url), "utf8"));

test("the strip below the red frame is the one that the Python app reads", () => {
  for (const { name, width, height, bottom, pace, top, size, strip } of app.strips) {
    const chest = chestOf([0.3, 0, 0.7, bottom], width, height), theirs = Buffer.from(strip, "base64");
    assert.equal(chest.top, top, name);
    const count = pace / 10, given = []; // two tenths of a second, both with the same pictures
    for (let i = 0; i <= 2 * count; i++) given.push(chest.add(paint(width, height, i % count), 5 + i / pace));
    for (const [tenth, at] of [count, 2 * count].entries()) { // one is over when the first picture of the next comes
      const { grey, width, time } = given.splice(at, 1, null)[0], middle = 5 + tenth / 10 + (count - 1) / 2 / pace;
      assert.ok(Math.abs(time - middle) < 1e-9, `${name}: taken at ${time}`);
      assert.deepEqual([width, grey.length / width], size, name);
      const wrong = grey.filter((value, i) => value !== theirs.readUInt16LE(2 * i)).length;
      assert.equal(wrong, 0, `${name}: so many values differ`);
    }
    assert.deepEqual(given, Array(2 * count + 1).fill(null), name);
  }
});

test("with too little below the red frame there is no chest to read, as in the Python app", () => {
  for (const { width, height, bottom, read } of app.bottoms) {
    assert.equal(chestOf([0.3, 0, 0.7, bottom], width, height) !== null, read, `${width} by ${height}, down to ${bottom}`);
  }
});
