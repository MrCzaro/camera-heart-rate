// Follows the face from picture to picture, so that it has the same place and the same size in all the small ones. A phone in a
// hand drifts, trembles and comes nearer, and no head is quite still. The network would take such movements for a pulse, or
// find none.
import { SMALL } from "./face.js";
import { greyOf } from "./motion.js";
import { shader, shift } from "./shift.js";

const FIRST = 30; // pictures: all others are held against their average
const ALIKE = 0.5; // 1 is the same picture: with less it is no longer the face, so the place stays as it was
const HALF = SMALL / 2;

/** Parts of the small picture: where each begins, how wide it is, and what prepares it for `shift`. */
const part = (left, top, width, height) => ({ from: top * SMALL + left, width, height, shade: shader(width, height) });
const PARTS = [
  part(0, 0, SMALL, SMALL), // all of it, then its left, right, upper and lower half
  part(0, 0, HALF, SMALL), part(HALF, 0, HALF, SMALL), part(0, 0, SMALL, HALF), part(0, HALF, SMALL, HALF),
];

/**
 * Gives a function that takes the camera's pictures, one after the other, and has `cut`, from cutter, cut the face out of
 * each where it is by then. It returns the small picture, `face`, and its `place`: how far it is from where it was at first,
 * to the right and down, in pixels of the small picture, and how many times as large.
 */
export function follower(cut) {
  const sums = new Float64Array(SMALL ** 2);
  let place = [0, 0, 1], count = 0, usual;
  return pixels => {
    let face = cut(pixels, place), grey = greyOf(face);
    if (count) {
      const [[right, down], ...halves] = PARTS.map((part, i) => shift(usual[i], shadedPart(grey, part), part.width));
      const [x, y, size] = place, next = [x + right * size, y + down * size, size * nearer(halves)];
      const there = cut(pixels, next), greyThere = greyOf(there);
      if (alike(usual[0], shadedPart(greyThere, PARTS[0])) >= ALIKE) [place, face, grey] = [next, there, greyThere];
    }
    if (count < FIRST) {
      count++;
      for (let i = 0; i < sums.length; i++) sums[i] += grey[i];
      usual = PARTS.map(part => shadedPart(sums, part));
    }
    return { face, place };
  };
}

/** How many times as large a face is, by how far each half of it has moved: when it comes nearer, they move apart. */
const nearer = ([[left], [right], [, upper], [, lower]]) => 1 + (right - left + lower - upper) / SMALL;

function shadedPart(grey, { from, width, height, shade }) {
  const part = new Float64Array(width * height);
  for (let row = 0; row < height; row++) part.set(grey.subarray(from + row * SMALL, from + row * SMALL + width), row * width);
  return shade(part);
}

/** How alike two pictures are, however light or dark: 1 if they are the same, about 0 if they have nothing in common. */
function alike(one, other) {
  let both = 0, ones = 0, others = 0;
  for (let i = 0; i < one.length; i++) {
    both += one[i] * other[i];
    ones += one[i] ** 2;
    others += other[i] ** 2;
  }
  return both / Math.sqrt(ones * others);
}
