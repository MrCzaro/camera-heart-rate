// Where the face is in the camera's picture, and the small picture of it that the network gets. Both are made as in the
// CRVSE project's Python app, because the network learned from such pictures.
import { median } from "./median.js";

export const SMALL = 72; // the small picture's width and height
const ROOM = 1.6; // the area cut out is this many times as large as the face

/**
 * The largest of the faces found in a picture, each given as a list of points: its left, top, right and bottom, as
 * shares of the picture. Without a face it is undefined.
 */
export function largest(faces) {
  const boxes = faces.map(points => {
    const across = points.map(({ x }) => x), down = points.map(({ y }) => y);
    return [Math.min(...across), Math.min(...down), Math.max(...across), Math.max(...down)];
  });
  const size = ([left, top, right, bottom]) => (right - left) * (bottom - top);
  return boxes.sort((a, b) => size(b) - size(a))[0];
}

/** The area to cut out around a face, from its place in several looks at it. */
export function areaOf(looks) {
  const [left, top, right, bottom] = [0, 1, 2, 3].map(side => median(looks.map(look => look[side])));
  const x = (left + right) / 2, y = (top + bottom) / 2, half = Math.max(right - left, bottom - top) * ROOM / 2;
  return [x - half, y - half, x + half, y + half];
}

/**
 * Cuts the area out of pictures of this size and makes it small. Gives a function from a picture's pixels, red, green,
 * blue and a fourth value each, to those of the small one, red, green and blue. A small pixel averages all it covers.
 */
export function shrinker([left, top, right, bottom], width, height) {
  const x0 = Math.max(0, Math.trunc(left * width)), y0 = Math.max(0, Math.trunc(top * height));
  const across = shares(Math.min(width, Math.trunc(right * width)) - x0);
  const down = shares(Math.min(height, Math.trunc(bottom * height)) - y0);
  const line = new Float32Array(SMALL * 3), sums = new Float32Array(SMALL * SMALL * 3); // 32 bits, as in the app
  return pixels => {
    sums.fill(0);
    for (let j = 0; j < down.share.length; j++) {
      const start = ((y0 + down.from[j]) * width + x0) * 4, end = down.to[j] * line.length;
      line.fill(0);
      for (let i = 0; i < across.share.length; i++) {
        const from = start + across.from[i] * 4, to = across.to[i] * 3, share = across.share[i];
        line[to] += Math.fround(pixels[from] * share);
        line[to + 1] += Math.fround(pixels[from + 1] * share);
        line[to + 2] += Math.fround(pixels[from + 2] * share);
      }
      for (let i = 0; i < line.length; i++) sums[end + i] += Math.fround(line[i] * down.share[j]);
    }
    return new Uint8Array(new Uint8ClampedArray(sums).buffer); // clamping also rounds, a half to the even side
  };
}

/** How `count` pixels in a row become SMALL ones: which one goes into which, and what share of that one it is. */
function shares(count) {
  const wide = count / SMALL, from = [], to = [], share = [];
  for (let small = 0; small < SMALL; small++) {
    const start = small * wide, end = Math.min(start + wide, count);
    for (let pixel = Math.floor(start); pixel < end; pixel++) {
      from.push(pixel);
      to.push(small);
      share.push((Math.min(end, pixel + 1) - Math.max(start, pixel)) / wide);
    }
  }
  return { from: Uint16Array.from(from), to: Uint8Array.from(to), share: Float32Array.from(share) };
}
