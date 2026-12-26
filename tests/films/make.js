// Makes the films that the tests put in front of the test camera, which plays them over and over at 30 pictures a second.
// Each is one heartbeat long, so that the beats join up. Run it only to change the films: node tests/films/make.js
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "chromium" }), page = await browser.newPage();
await film("pulse-72.mjpeg", 25, face);
await film("pulse-100.mjpeg", 18, face);
await film("empty-room.mjpeg", 1, () => {});
await browser.close();

/** A film of what `draw` paints in front of a grey wall. With each beat, so many pictures long, the skin changes colour. */
async function film(name, beat, draw) {
  const pictures = await page.evaluate(`(${paintAll})(${beat}, ${draw})`);
  await writeFile(new URL(name, import.meta.url), Buffer.concat(pictures.map(picture => Buffer.from(picture, "base64"))));
}

/** Runs in the browser, which does the drawing. */
async function paintAll(beat, draw) {
  const paint = new OffscreenCanvas(640, 480).getContext("2d", { willReadFrequently: true }), pictures = [];
  paint.fillStyle = "#8d9499";
  paint.fillRect(0, 0, 640, 480);
  draw(paint);
  const still = paint.getImageData(0, 0, 640, 480).data;
  for (let i = 0; i < beat; i++) {
    // Blood takes away green most, then blue, then red: with each beat the skin gets that much darker.
    const turn = 2 * Math.PI * i / beat, blood = Math.sin(turn) + 0.3 * Math.sin(2 * turn + 0.8);
    const picture = new ImageData(640, 480);
    for (let at = 0; at < still.length; at += 4) {
      const [red, green, blue] = still.subarray(at, at + 3), skin = red > green + 20 && green > blue ? blood : 0;
      picture.data.set([red * (1 - 0.004 * skin), green * (1 - 0.015 * skin), blue * (1 - 0.007 * skin), 255], at);
    }
    paint.putImageData(picture, 0, 0);
    const file = await paint.canvas.convertToBlob({ type: "image/jpeg", quality: 0.95 });
    pictures.push(new Uint8Array(await file.arrayBuffer()).toBase64());
  }
  return pictures;
}

/** Head and shoulders of nobody in particular, shaded softly enough for the face finder to take it for a face. */
function face(paint) {
  const fill = (colour, blur = 0) => {
    paint.filter = blur ? `blur(${blur}px)` : "none";
    paint.fillStyle = colour;
    paint.fill();
    paint.filter = "none";
  };
  const oval = (x, y, across, down, ...paints) => {
    paint.beginPath();
    paint.ellipse(x, y, across, down, 0, 0, 2 * Math.PI);
    fill(...paints);
  };
  const shape = (path, ...paints) => {
    paint.beginPath();
    const [[x, y], ...curves] = path;
    paint.moveTo(x, y);
    for (const curve of curves) paint[{ 2: "lineTo", 4: "quadraticCurveTo", 6: "bezierCurveTo" }[curve.length]](...curve);
    if (paints.length) fill(...paints);
  };
  const line = (colour, width, path) => {
    shape(path);
    Object.assign(paint, { strokeStyle: colour, lineWidth: width, lineCap: "round" });
    paint.stroke();
  };
  const hair = "#3a2a24", both = [-1, 1];

  shape([[120, 480], [130, 390, 230, 385, 268, 352], [372, 352], [410, 385, 510, 390, 520, 480]], "#34465c"); // a jumper
  shape([[280, 290], [276, 366], [320, 392, 364, 366], [360, 290]], "#c48f6e"); // the neck, with the chin's shadow
  oval(320, 326, 46, 14, "#8f5a3f", 9);
  oval(320, 182, 98, 112, hair);
  for (const side of both) oval(320 + side * 86, 226, 12, 24, "#cc9674"); // the ears
  const skin = paint.createRadialGradient(306, 196, 20, 320, 220, 128);
  [[0, "#e9bb9a"], [0.6, "#d9a583"], [1, "#b57d5d"]].forEach(([from, colour]) => skin.addColorStop(from, colour));
  shape([[236, 200], [232, 110, 408, 110, 404, 200], [406, 262, 378, 330, 320, 332], [262, 330, 234, 262, 236, 200]], skin);
  shape([[230, 206], [222, 80, 418, 80, 410, 206], [398, 160, 372, 146, 330, 148], [280, 146, 244, 160, 230, 206]], hair);
  for (const side of both) {
    const x = 320 + side * 36;
    oval(x, 208, 23, 13, "rgb(140 84 60 / 55%)", 6); // the eye: its socket, white, iris, pupil and a glint
    oval(x, 212, 16, 7.5, "#f4efe9");
    oval(x, 212, 7.6, 7.6, "#5b4030");
    oval(x, 212, 3.8, 3.8, "#140d0a");
    oval(x + 2.4, 209.6, 1.5, 1.5, "#fff");
    line("#4a2f24", 2.6, [[x - 17, 212], [x, 194, x + 17, 212]]); // the lid and the brow
    line(hair, 6, [[x - 18, 191.5 - side * 2.5], [x, 183, x + 18, 191.5 + side * 2.5]]);
    oval(320 + side * 48, 256, 18, 12, "rgb(205 110 90 / 28%)", 10); // the cheek
  }
  oval(333, 236, 5, 24, "rgb(150 92 66 / 50%)", 5); // the nose: its shadow, bridge, tip and nostrils
  oval(318, 236, 4, 22, "rgb(255 226 204 / 60%)", 4);
  oval(320, 262, 16, 5, "rgb(130 74 52 / 60%)", 3);
  for (const side of both) oval(320 + side * 7.5, 260, 3.4, 2.2, "#6d3b2a");
  shape([[293, 289], [310, 279, 320, 283], [330, 279, 347, 289], [320, 306, 293, 289]], "#b35d52"); // the mouth
  line("#6f322b", 2.2, [[294, 289], [320, 293, 346, 289]]);
  oval(320, 306, 18, 4, "rgb(130 74 52 / 45%)", 4);
}
