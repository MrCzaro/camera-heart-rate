// A phone in somebody's hand is never still, and no head is. The page follows the face, so that the network sees it in the
// same place in every small picture. Here a drawn face moves by known amounts in front of a camera.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cutter } from "../src/face.js";
import { follower } from "../src/follow.js";

const WIDTH = 320, HEIGHT = 240, AREA = [0.35, 0.2, 0.8, 0.8]; // 144 pixels each way, two for each small one
const [ACROSS, DOWN, EACH] = [184, 120, 2]; // the middle of the area, and how many pixels make a small one

/** The camera's picture of a face that has moved so many small pixels to the right and down, and is `size` times as large. */
function seen([right, down, size], { light = 1, hidden = false } = {}) {
  const pixels = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  const across = Array.from({ length: WIDTH }, (_, x) => (x + 0.5 - ACROSS - right * EACH) / size);
  const along = Array.from({ length: HEIGHT }, (_, y) => (y + 0.5 - DOWN - down * EACH) / size);
  const hill = (all, middle, wide) => all.map(place => Math.exp(-((place - middle) ** 2) / (2 * wide ** 2)));
  // A head, two eyes and a mouth, each a round spot, in front of a patterned wall.
  const spots = [[110, 0, 0, 34], [-70, -16, -10, 5], [-70, 16, -10, 5], [-45, 0, 24, 9]]
    .map(([grey, x, y, wide]) => [light * grey, hill(across, x, wide), hill(along, y, wide)]);
  const wall = [across.map(place => Math.sin(place / 8)), along.map(place => Math.cos(place / 5))];
  for (let y = 0, i = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++, i += 4) {
    let grey = 70 + 10 * wall[0][x] * wall[1][y];
    if (hidden) grey = 90 + 60 * Math.sin(x / 7) * Math.sin(y / 10);
    else for (const [strong, wide, high] of spots) grey += strong * wide[x] * high[y];
    for (let colour = 0; colour < 3; colour++) pixels[i + colour] = grey - 9 * colour;
  }
  return pixels;
}

const cut = cutter(AREA, WIDTH, HEIGHT);
/** Whether the face is where it was found to be, to half a small pixel: 2 mm at the face. Its edge is 17 from its middle. */
const near = ([x, y, larger], [right, down, size]) => Math.hypot(x - right, y - down) + 17 * Math.abs(larger - size) < 0.5;

/** The largest difference between two small pictures in the middle, where the face is. */
function apart(one, other) {
  let most = 0;
  for (let y = 14; y < 58; y++) {
    for (let i = (y * 72 + 14) * 3; i < (y * 72 + 58) * 3; i++) most = Math.max(most, Math.abs(one[i] - other[i]));
  }
  return most;
}

test("a face that drifts, trembles and comes nearer, as in front of a phone in a hand, keeps its place in the small pictures", () => {
  const hand = i => [
    9 * Math.sin(i / 60) + 0.3 * Math.sin(i * 2), 6 * Math.sin(i / 40) + 0.3 * Math.sin(i * 2.2), 1 + 0.06 * Math.sin(i / 50),
  ];
  const step = follower(cut), first = step(seen(hand(0))).face;
  let most = 0, without = 0;
  for (let i = 1; i < 240; i++) {
    const picture = seen(hand(i)), { face, place } = step(picture);
    assert.ok(near(place, hand(i)), `picture ${i}: at ${place}, not at ${hand(i)}`);
    most = Math.max(most, apart(face, first));
    without = Math.max(without, apart(cut(picture), first));
  }
  assert.ok(most < without / 5, `values change by up to ${most}, without following by up to ${without}`);
});

test("what hides the face for a moment is not followed, and when it is gone the face is", () => {
  const step = follower(cut), way = i => [i / 15, -i / 20, 1]; // the hand goes on drifting meanwhile
  for (let i = 0; i <= 40; i++) step(seen(way(i)));
  for (let i = 41; i < 60; i++) {
    const { place } = step(seen(way(i), { hidden: true }));
    assert.ok(near(place, way(40)), `picture ${i}, hidden: at ${place}, not at ${way(40)}`);
  }
  const { place } = step(seen(way(60)));
  assert.ok(near(place, way(60)), `at ${place}, not at ${way(60)}`);
});

test("a pulse, which makes the skin a little lighter and darker, moves nothing", () => {
  const step = follower(cut);
  for (let i = 0; i < 50; i++) {
    const { place: [right, down, size] } = step(seen([0, 0, 1], { light: 1 + 0.02 * Math.sin(2 * Math.PI * 1.2 * i / 30) }));
    assert.ok(Math.hypot(right, down) < 0.02 && Math.abs(size - 1) < 0.001, `picture ${i}: at ${[right, down, size]}`);
  }
});

test("where the face comes to the edge of the picture, its outermost pixels are taken again", () => {
  const plain = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(130), small = cutter([0, 0, 0.45, 0.6], WIDTH, HEIGHT);
  assert.ok(small(plain, [-20, -30, 1.2]).every(value => value === 130));
  assert.ok(cutter([0.55, 0.4, 1, 1], WIDTH, HEIGHT)(plain, [20, 30, 1.2]).every(value => value === 130));
});
