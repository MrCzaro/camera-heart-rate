// A visitor for the tests: opens the page in Chromium with the browser's test camera, so no real camera is ever opened.
// It is the full Chromium, because the small one Playwright starts by default has no camera permission.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test as nodeTest } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { serve } from "../tools/serve.js";

const server = await serve(0), launched = [];
export const address = `http://127.0.0.1:${server.address().port}/`;
let browsers = {}; // one for each film in front of the test camera, and one with the browser's own test picture
after(async () => {
  await Promise.all(launched.map(async one => (await one).close()));
  server.close();
});

function browserFor(film) {
  return browsers[film] ??= launch(film && fileURLToPath(new URL(`films/${film}.mjpeg`, import.meta.url)));
}

function launch(film) {
  const args = ["--use-fake-device-for-media-stream"];
  if (film) args.push(`--use-file-for-fake-video-capture=${film}`);
  const one = chromium.launch({ channel: "chromium", args });
  launched.push(one);
  return one;
}

/**
 * Takes the place of src/pulse.js, where the face finder and the network start, so that most tests take no time. It has
 * found the face at once. What it reads and checks after that is up to the test, through `window.pulse`, and
 * `window.giveUp` ends the reading for a reason that problem.js lists.
 */
const standIn = face => `
  import { Problem } from "./problem.js";
  export function openPulse() {
    const lost = new AbortController();
    window.giveUp = why => lost.abort(new Problem(why));
    return {
      loaded: Promise.resolve(), lost: lost.signal, close() {},
      watch(pictures, seconds, hear) {
        window.pulse = hear;
        if (${JSON.stringify(face)}) hear.onFace(${JSON.stringify(face)});
      },
    };
  }`;

/** Takes the place of src/network.js: whatever it is shown, it sees a clear pulse of 72. It may get stuck on the way. */
const sees72 = stuck => `
  const wave = Float32Array.from({ length: 160 }, (_, i) => Math.sin(2 * Math.PI * 72 / 60 * i / 30));
  let count = 0;
  onmessage = () => setTimeout(() => postMessage(wave), ${stuck} && ++count === 3 ? 20_000 : 0);`;

/** The pictures of a film in tests/films, each a JPEG file of its own in base64. */
function picturesOf(name) {
  const film = readFileSync(new URL(`films/${name}.mjpeg`, import.meta.url)), start = Buffer.from([0xff, 0xd8, 0xff]);
  const pictures = [];
  for (let from = 0, to; from >= 0; from = to) {
    to = film.indexOf(start, from + 1);
    pictures.push(film.toString("base64", from, to < 0 ? undefined : to));
  }
  return pictures;
}

/**
 * Runs in the browser. Has the page read drawn pictures in place of the camera's own, three times faster than life: the
 * face of a film, wherever `place` puts it. For every moment, in seconds, that gives a list of faces, each with its middle
 * from the left and from the top, as shares of the picture, and its size, 1 for that of the film. The camera takes `pace`
 * pictures a second, and after `until` seconds no more. After `turned` seconds the phone it is in is turned on its side.
 * `window.filmed` says how many seconds it has run.
 */
function drawnCamera(film, { width = 640, height = 480, pace = 30, until = 1e9, turned = 1e9 }, place) {
  const pictures = Promise.all(film.map(one => createImageBitmap(new Blob([Uint8Array.fromBase64(one)]))));
  const paint = new OffscreenCanvas(width, height).getContext("2d");
  let count = 0, began, before;
  const pull = async controller => {
    const time = window.filmed = count++ / pace, images = await pictures;
    if (time > until) return new Promise(() => {});
    if (time >= turned && paint.canvas.width === width) {
      [width, height] = [height, width];
      Object.assign(paint.canvas, { width, height });
    }
    began ??= performance.now();
    await new Promise(resolve => setTimeout(resolve, began + time * 1000 / 3 - performance.now()));
    paint.fillStyle = "#8d9499"; // the wall of the film
    paint.fillRect(0, 0, width, height);
    const image = images[Math.round(time * 30) % images.length];
    for (const [x, y, size] of place(time)) {
      const wide = size * width, high = wide * image.height / image.width;
      paint.drawImage(image, x * width - wide / 2, y * height - high / 2, wide, high);
    }
    before?.close(); // by now the background has its own copy
    before = new VideoFrame(paint.canvas, { timestamp: time * 1e6 });
    controller.enqueue(before);
  };
  window.MediaStreamTrackProcessor = class {
    readable = new ReadableStream({ pull }, { highWaterMark: 0 });
  };
}

/**
 * Like node's own test, but a failure counts only if it happens again in a new browser. Now and then the test browser
 * loses its test camera and tells every page that there is none, which says nothing about this page. The first failure
 * is not hidden: it stays in the report as a note.
 */
export function test(name, body) {
  nodeTest(name, async t => {
    try {
      await body(t);
    } catch (failure) {
      browsers = {};
      await body(t);
      t.diagnostic(`"${name}" failed, then passed in a new browser. The failure: ${failure.message}`);
    }
  });
}

/**
 * Opens the page for one test, as a new visitor who allows the camera. `film` is what the camera sees, one of those in
 * tests/films: the page then reads it with the real face finder and the real network. With a `scene`, the settings and the
 * `place` that drawnCamera takes, the face finder is real, but the network is a stand-in that always sees a pulse of 72;
 * if `stuck`, the third stretch takes it 20 seconds. Without either a stand-in finds the face at `face`, or never if that
 * is null. `refusal` is the error the browser answers with instead of a picture; without permission it is Chromium's own.
 * `browserOptions` are Playwright's.
 */
export async function visit(t, options = {}) {
  const {
    at = "", film = "", scene, stuck = false, face = [0.3, 0.2, 0.7, 0.6], permissions = ["camera"], refusal, ...browserOptions
  } = options;
  const context = await (await browserFor(film)).newContext({ permissions, ...browserOptions });
  t.after(() => context.close());
  const page = await context.newPage(), replace = (file, body) =>
    page.route(`**/src/${file}`, route => route.fulfill({ contentType: "text/javascript", body }));
  if (scene) {
    const { place, ...settings } = scene, drawn = [picturesOf("pulse-72"), settings].map(one => JSON.stringify(one));
    await page.addInitScript({ content: `(${drawnCamera})(${drawn}, ${place})` });
    await replace("network.js", sees72(stuck));
  } else if (!film) {
    await replace("pulse.js", standIn(face));
  }
  page.setDefaultTimeout(10_000); // each step takes well under a second, unless the computer is busy
  await page.addInitScript(refusal => {
    const devices = navigator.mediaDevices, open = devices.getUserMedia.bind(devices);
    window.tracks = []; // every picture or sound the browser hands to the page
    devices.getUserMedia = async wanted => {
      if (refusal) throw new DOMException("", refusal);
      const stream = await open(wanted);
      window.tracks.push(...stream.getTracks());
      return stream;
    };
  }, refusal);
  await page.goto(address + at);
  return page;
}

export const button = (page, name) => page.getByRole("button", { name });
export const cameraIsOn = page => page.evaluate(() => window.tracks.some(track => track.readyState === "live"));

/** Waits until so many workers run in the background of the page, and gives them. */
export async function workers(page, count) {
  for (let i = 0; i < 200 && page.workers().length !== count; i++) await page.waitForTimeout(50);
  assert.equal(page.workers().length, count, "workers in the background");
  return page.workers();
}

/** Where the red frame is on the picture: left, top, right and bottom, as shares of it. */
export const frame = page => page.evaluate(() => {
  const picture = document.querySelector(".picture").getBoundingClientRect();
  const { left, top, right, bottom } = document.querySelector(".face").getBoundingClientRect();
  return [[left, "left", "width"], [top, "top", "height"], [right, "left", "width"], [bottom, "top", "height"]]
    .map(([edge, from, size]) => +((edge - picture[from]) / picture[size]).toFixed(2));
});

/** What the page says under the picture, line by line. */
export const says = async page => (await page.getByRole("status").innerText()).split(/\n+/);

/** Has the stand-in read these rates, one after the other, and then say that these were all if `last`. */
export const read = (page, rates, { clarity = 0.9, last = false } = {}) => page.evaluate(([rates, clarity, last]) => {
  for (const rate of rates) window.pulse.onReading({ rate, clarity });
  if (last) window.pulse.onLast();
}, [rates, clarity, last]);

/** Has the stand-in's POS read these rates so far. */
export const readPos = (page, rates, { clarity = 0.9 } = {}) =>
  page.evaluate(readings => window.pulse.onPos(readings), rates.map(rate => ({ rate, clarity })));

/** Has the stand-in's checks find this: whether they refuse the reading, and why. */
export const check = (page, why, { refused = false } = {}) =>
  page.evaluate(check => window.pulse.onCheck(check), { refused, why });

/** Has the stand-in give up for this reason. */
export const giveUp = (page, why) => page.evaluate(why => window.giveUp(why), why);

/** Presses Start and waits until the face has been found, so that the minute runs. */
export async function start(page) {
  await page.locator(".go:visible").click();
  await page.locator('main[data-phase="heart-rate"]').waitFor({ timeout: 30_000 }); // with a film the network loads first
}
