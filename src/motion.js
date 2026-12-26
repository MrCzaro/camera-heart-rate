// How much the head moves. A head that nods in time looks like a pulse to the network, so the CRVSE project's Python app
// measures movement in the small face pictures and refuses a reading with too much of it. This is its measurement.
import { bandpass } from "./bandpass.js";
import { SMALL } from "./face.js";
import { CLEAR, rateOf } from "./heart-rate.js";
import { median } from "./median.js";
import { CLOCK, evenly, STRETCH, stretchesOf } from "./stretches.js";

/** Gives a function that takes one small picture after another and says how far the face has moved since the first. */
export function tracker() {
  let x = 0, y = 0, before;
  return picture => {
    const now = shade(picture);
    if (before) {
      const [right, down] = shift(before, now);
      x += right;
      y += down;
    }
    before = now;
    return [x, y];
  };
}

/**
 * How `far` the head usually moves in a heart's rhythms, in pixels of the small picture, and in what share of the time it
 * does so with a `regular` beat. `places` says where it was in each picture, `times` when that was, in seconds. Before
 * there is one whole stretch both are 0.
 */
export function motionOf(places, times) {
  const ways = evenly([0, 1].map(side => places.map(place => place[side])), times);
  if (ways[0].length < STRETCH) return { far: 0, regular: 0 };
  const steps = ways.map(way => way.map((place, i) => place - (way[i - 1] ?? place))); // from one picture to the next
  const [across, down] = ways.map(way => stretchesOf(bandpass(way)));
  const [right, below] = steps.map(step => stretchesOf(bandpass(step)));
  const far = across.map((stretch, i) => {
    return Math.sqrt([...stretch, ...down[i]].reduce((sum, value) => sum + value ** 2, 0) / STRETCH);
  });
  const regular = right.filter((stretch, i) => [stretch, below[i]].some(step => rateOf(step, CLOCK).clarity >= CLEAR));
  return { far: median(far), regular: regular.length / right.length };
}

const fade = i => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (SMALL - 1));
const WEIGHT = Float64Array.from({ length: SMALL ** 2 }, (_, i) => fade(i % SMALL) * fade(Math.floor(i / SMALL)));

/** A small picture in grey, around zero and faded out towards its edges, where there is more wall than face. */
function shade(picture) {
  const grey = new Float64Array(WEIGHT.length);
  let sum = 0;
  for (let i = 0; i < grey.length; i++) sum += grey[i] = (picture[i * 3] + picture[i * 3 + 1] + picture[i * 3 + 2]) / 3;
  for (let i = 0; i < grey.length; i++) grey[i] = (grey[i] - sum / grey.length) * WEIGHT[i];
  return grey;
}

/** How far to the right and down the one picture has to be moved to match the other best, to a fraction of a pixel. */
function shift(before, now) {
  for (let x = 0, y = 0; ;) {
    const around = [-1, 0, 1].map(down => [-1, 0, 1].map(right => match(before, now, x + right, y + down)));
    const best = Math.max(...around.flat()), at = around.flat().indexOf(best), here = around[1][1];
    if (best > here) {
      x += at % 3 - 1;
      y += Math.floor(at / 3) - 1;
    } else {
      return [x + summit(around[1][0], here, around[1][2]), y + summit(around[0][1], here, around[2][1])];
    }
  }
}

/** How well the pictures match where they overlap, when the one is moved so far to the right and down. */
function match(before, now, x, y) {
  const left = Math.max(0, -x), right = SMALL - Math.max(0, x), bottom = SMALL - Math.max(0, y);
  let sum = 0;
  for (let row = Math.max(0, -y); row < bottom; row++) {
    const end = row * SMALL + right, moved = y * SMALL + x;
    for (let i = row * SMALL + left; i < end; i++) sum += before[i] * now[i + moved];
  }
  return sum;
}

/** Where between its neighbours the top of a peak lies: a parabola through the three. */
function summit(left, middle, right) {
  const bend = left - 2 * middle + right, offset = 0.5 * (left - right) / bend;
  return Math.abs(bend) > 1e-12 && Math.abs(offset) <= 0.5 ? offset : 0;
}
