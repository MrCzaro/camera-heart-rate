// From a pulse wave to a heart rate. This is the arithmetic of the CRVSE project's Python app, whose accuracy was
// measured, so the same wave gives the same number here. New is only what happens when pictures come unevenly.
import { median, quantile } from "./median.js";

const SLOWEST = 0.66, FASTEST = 3; // beats a second that count as a heart: 40 to 180 a minute
const FINER = 8; // the spectrum has this many times more points than the wave has values
export const CLEAR = 0.65; // the least clarity that counts
const FEWEST = 20; // values a second
export const ENOUGH = 3; // readings that agree: fewer give no heart rate

/**
 * The heart rate in one stretch of pulse wave, in beats a minute, and how clear it is, from 0 to 1.
 * `times` holds the moment of each value, in seconds: they may be uneven, as pictures come late or get lost on a busy
 * computer. Without a rhythm that a heart could have, or with too few values a second, the rate is null.
 */
export function rateOf(values, times) {
  const none = { rate: null, clarity: 0 }, count = values.length;
  const pace = (times.at(-1) - times[0]) / (count - 1);
  if (pace > 1 / FEWEST) return none;

  const wave = onEvenClock(values, times, pace), mean = sum(wave) / count;
  if (wave.every(value => Math.abs(value - mean) < 1e-9)) return none;

  // How strong each rhythm is, from the slowest to the fastest, with the wave faded out towards both ends.
  const faded = wave.map((value, i) => (value - mean) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (count - 1))));
  const fine = count * FINER, circle = Array.from({ length: fine }, (_, i) => Math.cos(2 * Math.PI * i / fine));
  const step = 1 / (pace * fine); // beats a second from one rhythm to the next
  const first = Math.ceil(SLOWEST / step - 1e-9), last = Math.floor(FASTEST / step + 1e-9), power = [];
  for (let k = first; k <= last; k++) {
    let across = 0, up = 0;
    for (let i = 0; i < count; i++) {
      across += faded[i] * circle[k * i % fine];
      up += faded[i] * circle[(k * i + fine / 4) % fine]; // a quarter further round the circle
    }
    power.push(across ** 2 + up ** 2);
  }

  // The strongest one. At either end it is no peak: the real one lies outside, where no heart beats.
  const top = power.indexOf(Math.max(...power));
  if (top === 0 || top === power.length - 1) return none;
  const near = Math.max(1, Math.round(Math.max(step * FINER, 0.15) / step)); // how many points a peak is wide, each way
  const share = sum(power.slice(Math.max(0, top - near), top + near + 1)) / sum(power);
  return { rate: 60 * step * (first + top + summit(power, top)), clarity: share };
}

/** So many values, one every `pace` seconds, each read off the straight line between its two neighbours. */
export function onEvenClock(values, times, pace, count = values.length) {
  let next = 1;
  return Array.from({ length: count }, (_, i) => {
    const time = times[0] + i * pace;
    while (next < times.length - 1 && times[next] <= time) next++;
    const share = (time - times[next - 1]) / (times[next] - times[next - 1]);
    return values[next - 1] + (values[next] - values[next - 1]) * share;
  });
}

/** Where the top of a peak lies between the points around `top`: a parabola through their logarithms. */
function summit(power, top) {
  const [left, middle, right] = [-1, 0, 1].map(side => Math.log(power[top + side] + 1e-20));
  const bend = left - 2 * middle + right, offset = 0.5 * (left - right) / bend;
  return Math.abs(bend) < 1e-12 || Math.abs(offset) > 0.5 ? 0 : offset;
}

/**
 * One heart rate from the readings of several stretches, or null when too few of them can be trusted. It is `rough` when
 * it rests on fewer than half of them, or when they lie far apart.
 */
export function combine(readings) {
  const found = readings.filter(({ rate }) => rate !== null), rates = found.map(({ rate }) => rate), middle = median(rates);
  const usual = Math.max(1, 1.4826 * median(rates.map(rate => Math.abs(rate - middle)))); // how far off most of them are
  const kept = found.filter(({ rate, clarity }) => clarity >= CLEAR && Math.abs(rate - middle) <= 3 * usual)
    .map(({ rate }) => rate);
  if (kept.length < ENOUGH || kept.length < readings.length / 4) return null;
  const apart = quantile(kept, 0.75) - quantile(kept, 0.25);
  return { rate: median(kept), rough: kept.length < readings.length / 2 || apart > 25 };
}

const sum = values => values.reduce((total, value) => total + value, 0);
