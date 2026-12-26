// How much the head moves. A head that nods in time looks like a pulse to the network, so the CRVSE project's Python app
// measures movement in the small face pictures and refuses a reading with too much of it. This is its measurement.
import { bandpass } from "./bandpass.js";
import { SMALL } from "./face.js";
import { CLEAR, onEvenClock, rateOf } from "./heart-rate.js";
import { median } from "./median.js";

const PACE = 1 / 30, STRETCH = 160, STEP = 80; // movement is judged on stretches as long as those the network looks at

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
  const count = Math.floor((times.at(-1) - times[0]) / PACE + 1e-6) + 1;
  if (count < STRETCH) return { far: 0, regular: 0 };
  const ways = [0, 1].map(side => onEvenClock(places.map(place => place[side]), times, PACE, count));
  const steps = ways.map(way => bandpass(way.map((place, i) => place - (way[i - 1] ?? place)))), moves = ways.map(bandpass);
  const far = [], regular = [], clock = Array.from({ length: STRETCH }, (_, i) => i * PACE);
  for (let start = 0; start + STRETCH <= count; start += STEP) {
    const part = signal => signal.slice(start, start + STRETCH), sizes = moves.map(part).flat().map(value => value ** 2);
    far.push(Math.sqrt(sizes.reduce((sum, size) => sum + size) / STRETCH));
    regular.push(steps.some(step => rateOf(part(step), clock).clarity >= CLEAR));
  }
  return { far: median(far), regular: regular.filter(Boolean).length / regular.length };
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
