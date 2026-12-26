// Whether a reading can be trusted. These are the checks of the CRVSE project's Python app, with its limits, which were
// set on recordings of people at rest. Some leave no number at all, others make it a rough one.
import { median } from "./median.js";

export const LOOKS = 12; // during a reading the page looks for the face so many times

/** Whether the area around a face can be read: of its width and of its height, 2% at most may lie outside the picture. */
export function fits([left, top, right, bottom]) {
  const out = (from, to) => (Math.max(0, -from) + Math.max(0, to - 1)) / (to - from);
  return Math.max(out(left, right), out(top, bottom)) <= 0.02;
}

/** Whether the face was in the area at every look, all but a twentieth of it. */
export const held = (looks, area) => looks.every(([face]) => face && inside(face, area) >= 0.95);

/**
 * Judges a reading by what is known of it so far. `looks` holds the faces that each look found, the largest first; `area`
 * is where the first one should be, `shape` how many times wider than high the picture is, `times` when each picture was
 * taken, in seconds, and `motion` how the head moved, from motionOf. Gives `why`, the reason not to trust the number or
 * null, and whether it is `refused`: then there must be no number.
 */
export function judge({ looks, area, shape, times, motion: { far, regular } }) {
  const found = looks.filter(faces => faces.length), missed = looks.length - found.length;
  const pace = (times.length - 1) / (times.at(-1) - times[0]); // pictures a second
  // If the usual gap between two is short, the camera is fast, and it is the device that loses some of them.
  const few = 1 / median(times.slice(1).map((time, i) => time - times[i])) < 27 ? "slow" : "device";
  const width = ([left, , right]) => right - left;
  const first = reasons => Object.keys(reasons).find(why => reasons[why]) ?? null; // the most important one comes first

  const refused = first({
    away: missed / LOOKS > 0.2 || found.some(([face]) => inside(face, area) < 0.5),
    moving: far >= 1.7 || far >= 0.9 && regular >= 0.5,
    [few]: pace < 20,
  });
  const rough = first({
    away: !held(looks, area),
    second: found.some(([face, other]) => other && width(other) >= 0.5 * width(face)), // smaller ones are far behind
    upright: shape < 1.2 || shape > 1.9,
    [few]: pace < 27,
    fast: pace > 33,
  });
  return { refused: refused !== null, why: refused ?? rough };
}

/** The share of a face that lies in the area. */
function inside([left, top, right, bottom], area) {
  const across = Math.min(right, area[2]) - Math.max(left, area[0]), down = Math.min(bottom, area[3]) - Math.max(top, area[1]);
  return Math.max(0, across) * Math.max(0, down) / ((right - left) * (bottom - top));
}
