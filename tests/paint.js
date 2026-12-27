/** A picture that app-answers.py paints by the same rule, as the browser's canvas would hold it. */
export function paint(width, height, number = 0) {
  const pixels = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      const grey = x * 7 + y * 13 + (x * y >> 3) + number * 29;
      for (let colour = 0; colour < 3; colour++) pixels[i + colour] = (grey + colour * 31) & 255;
    }
  }
  return pixels;
}
