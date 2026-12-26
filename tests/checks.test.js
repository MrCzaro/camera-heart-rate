// The checks that decide whether a number may be shown. Each must come out as in the CRVSE project's Python app, whose
// limits were set on recordings of people at rest. app-answers.py saved the app's answers.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fits, held, judge } from "../src/checks.js";

const app = JSON.parse(readFileSync(new URL("app-answers.json", import.meta.url), "utf8"));
const face = app.looks_later[0].looks[0], always = Array(12).fill(face);
const every = pace => Array.from({ length: 301 }, (_, i) => i / pace); // the times of pictures, so many a second
const good = { area: app.held, shape: 4 / 3, looks: always, times: every(30), motion: { far: 0.1, regular: 0 } };

/** The verdict in the app's three words, for a reading that is good but for this. */
const verdict = news => {
  const { refused, why } = judge({ ...good, ...news });
  return refused ? "refused" : why ? "rough" : "fine";
};

test("a good reading passes, also when nothing has been seen of it yet", () => {
  assert.deepEqual(judge(good), { refused: false, why: null });
  assert.deepEqual(judge({ ...good, looks: [], times: [0] }), { refused: false, why: null });
});

test("the area around the face has to lie in a picture that is wide enough, as in the Python app", () => {
  for (const { name, shape, area, verdict: theirs } of app.areas) {
    assert.equal(fits(area) ? verdict({ shape }) : "refused", theirs, name);
  }
});

test("the face has to stay in its area, and alone, as in the Python app", () => {
  for (const { name, looks, verdict: theirs } of app.looks_later) assert.equal(verdict({ looks }), theirs, name);
});

test("the camera has to be fast enough, but not too fast, as in the Python app", () => {
  for (const { pace, verdict: theirs } of app.paces) assert.equal(verdict({ times: every(pace) }), theirs, `${pace} a second`);
});

test("when pictures of a fast camera get lost, it is the device that is too slow", () => {
  const without = lost => judge({ ...good, times: every(30).filter((_, i) => !lost(i)) });
  assert.deepEqual(without(i => i % 12 === 0), { refused: false, why: null }); // 27.5 a second are left
  assert.deepEqual(without(i => i % 6 === 0), { refused: false, why: "device" }); // 25
  assert.deepEqual(without(i => i % 5 < 2), { refused: true, why: "device" }); // 18
});

test("the head has to be still, as in the Python app", () => {
  const moving = (far, regular) => verdict({ motion: { far, regular } });
  for (const { name, far, regular, verdict: theirs } of app.ways) assert.equal(moving(far, regular), theirs, name);
  const { far, far_if_regular: less, regular } = app.motion_limits;
  assert.deepEqual([moving(far - 0.01, 0), moving(far, 0)], ["fine", "refused"]);
  assert.deepEqual([moving(less, regular - 0.01), moving(less - 0.01, regular), moving(less, regular)], ["fine", "fine", "refused"]);
});

test("a face that has been missed counts against all twelve looks, not only against those so far", () => {
  assert.equal(verdict({ looks: [face, []] }), "rough");
  assert.equal(verdict({ looks: [face, [], [], []] }), "refused");
});

test("the area is held only if the face was in it at every look", () => {
  const looks = name => app.looks_later.find(one => one.name === name).looks;
  assert.equal(held(looks("just inside"), app.held), true);
  assert.equal(held(looks("a little out once"), app.held), false);
  assert.equal(held(looks("missed once"), app.held), false);
});

test("of several reasons the one that matters most is given: first those that leave no number", () => {
  const away = [...always.slice(1), []], two = Array(12).fill([...face, [0, 0, 0.2, 0.3]]);
  const why = news => judge({ ...good, ...news }).why;
  assert.equal(why({ looks: away }), "away");
  assert.equal(why({ looks: two }), "second");
  assert.equal(why({ shape: 3 / 4 }), "upright");
  assert.equal(why({ times: every(24) }), "slow");
  assert.equal(why({ times: every(40) }), "fast");
  assert.equal(why({ motion: { far: 2, regular: 0 } }), "moving");
  assert.equal(why({ looks: away, motion: { far: 2, regular: 0 } }), "moving");
  assert.equal(why({ looks: Array(12).fill([]), motion: { far: 2, regular: 0 } }), "away");
  assert.equal(why({ looks: two, times: every(14) }), "slow");
  assert.equal(why({ looks: two, times: every(24), shape: 3 / 4 }), "second");
});
