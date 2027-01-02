// A visitor for the tests: opens the page in Chromium with the browser's test camera, so no real camera is ever opened.
// It is the full Chromium, because the small one Playwright starts by default has no camera permission.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test as nodeTest } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { serve } from "../tools/serve.js";

const folder = "/camera-heart-rate/"; // GitHub Pages shows the page in one, so a path that begins with "/" goes astray
const server = await serve(0, folder), launched = [];
export const address = `http://127.0.0.1:${server.address().port}${folder}`;
let browsers = {}; // one for each film in front of the test camera
after(async () => {
  await Promise.all(launched.map(async one => (await one).close()));
  server.close();
});

/**
 * The browser with this film in front of its camera. There always is one: Chromium's own test picture can crash the program
 * that holds the camera, and from then on that browser tells every page that there is no camera.
 */
function browserFor(film) {
  return browsers[film] ??= launch(fileURLToPath(new URL(`films/${film}.mjpeg`, import.meta.url)));
}

function launch(film) {
  const args = ["--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${film}`];
  const one = chromium.launch({ channel: "chromium", args });
  launched.push(one);
  return one;
}

/**
 * Takes the place of src/pulse.js, where the face finder and the network start, so that most tests take no time. It has
 * found the face and the chest at once, unless it is `slow` to load. What it reads and checks after that is up to the
 * test, through `window.pulse`, and `window.giveUp` ends the reading for a reason that problem.js lists.
 */
const standIn = (places, slow) => `
  import { Problem } from "./problem.js";
  export function openPulse() {
    const lost = new AbortController();
    window.giveUp = why => lost.abort(new Problem(why, { cause: "the test gave up" }));
    return {
      loaded: ${slow} ? new Promise(() => {}) : Promise.resolve(), lost: lost.signal, close() {},
      watch(pictures, seconds, hear) {
        window.pulse = hear;
        if (${JSON.stringify(places.face)}) hear.onFace(${JSON.stringify(places)});
      },
    };
  }`;

/** Takes the place of src/network.js: whatever it is shown, it sees a clear pulse of 72. It may get stuck until `unstick`. */
const sees72 = stuck => `
  const wave = from => Float32Array.from({ length: 160 }, (_, i) => Math.sin(2 * Math.PI * 72 / 60 * (from + i) / 30));
  let count = 0;
  const answer = () => postMessage(wave(80 * count++));
  onmessage = () => {
    if (${stuck} && count === 2) new BroadcastChannel("network").onmessage = answer;
    else answer();
  };`;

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
 * Runs in the browser. Has the page read drawn pictures in place of the camera's own, up to six times faster than life: the
 * face of a film, wherever `place` puts it. For every moment, in seconds, that gives a list of faces, each with its middle
 * from the left and from the top, as shares of the picture, and its size, 1 for that of the film. So that somebody can do
 * what the page asks, `place` also gets `since(words)`: how many seconds ago the page first said this, or 0 if it has not.
 * At the bottom of the picture is a striped jumper, which rises and falls with so many `breaths` a minute. The camera takes
 * `pace` pictures a second, and after `until` seconds no more; those with the numbers in `lost` never arrive. After `turned`
 * seconds, or 4 seconds after the page has said the words in `turned`, the phone it is in is turned on its side. If `lying`,
 * its pictures come lying on their side, with a note which way is up, as from a phone's camera. To save time they have half
 * the usual size. `window.filmed` says how many seconds the camera has run.
 */
function drawnCamera(film, settings, place) {
  let { width = 320, height = 240, breaths = 15, pace = 30, until = 1e9, turned = 1e9, lying = false, lost = [] } = settings;
  const pictures = Promise.all(film.map(one => createImageBitmap(new Blob([Uint8Array.fromBase64(one)]))));
  const paint = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true }); // half the time a picture
  const said = {}; // the moment the page first said some words
  let count = 0, began, before;
  const pull = async controller => {
    while (lost.includes(count)) count++;
    const time = window.filmed = count++ / pace, images = await pictures;
    if (time > until) return new Promise(() => {});
    const since = words => {
      if (document.querySelector('[role="status"]').innerText.includes(words)) said[words] ??= time;
      return time - (said[words] ?? time);
    };
    if (isNaN(turned) ? since(turned) > 4 : time >= turned) {
      turned = 1e9;
      [width, height] = [height, width];
      Object.assign(paint.canvas, { width, height });
    }
    began ??= performance.now();
    await new Promise(resolve => setTimeout(resolve, began + time * 1000 / 6 - performance.now()));
    paint.fillStyle = "#8d9499"; // the wall of the film
    paint.fillRect(0, 0, width, height);
    const image = images[Math.round(time * 30) % images.length];
    for (const [x, y, size] of place(time, since)) {
      const wide = size * width, high = wide * image.height / image.width;
      paint.drawImage(image, x * width - wide / 2, y * height - high / 2, wide, high);
    }
    const lift = 0.003 * Math.sin(2 * Math.PI * breaths / 60 * time); // a calm breath, some way from the camera
    for (let stripe = 0, y = 0.82 - lift; y < 1; stripe++, y += 0.025) {
      paint.fillStyle = stripe % 2 ? "#3f5673" : "#c9cfd6";
      paint.fillRect(0.08 * width, y * height, 0.84 * width, 0.025 * height);
    }
    before?.close(); // by now the background has its own copy
    before = new VideoFrame(lying ? onItsSide(paint.canvas) : paint.canvas, { timestamp: time * 1e6, rotation: lying ? 90 : 0 });
    controller.enqueue(before);
  };
  const onItsSide = ({ width, height }) => {
    const side = new OffscreenCanvas(height, width).getContext("2d");
    side.translate(0, width);
    side.rotate(-Math.PI / 2);
    side.drawImage(paint.canvas, 0, 0);
    return side.canvas;
  };
  window.MediaStreamTrackProcessor = class {
    readable = new ReadableStream({ pull }, { highWaterMark: 0 });
  };
}

/**
 * Runs in the browser. Makes it like Safari, where the page itself has nothing that hands over every picture. There a page
 * sends the camera's track to a worker, which has it. Chromium can't send a track, so one end of a channel stands in for it.
 */
function likeSafari() {
  const Processor = window.MediaStreamTrackProcessor, address = URL.createObjectURL;
  delete window.MediaStreamTrackProcessor;
  MediaStreamTrack.prototype.clone = function () {
    const { port1, port2 } = new MessageChannel(), pictures = new Processor({ track: this }).readable.getReader();
    port1.onmessage = async () => { // the worker is ready for the next one
      const { value } = await pictures.read();
      port1.postMessage(value, [value]);
    };
    window.tracks.push(Object.assign(port2, { readyState: "live", stop() { this.readyState = "ended"; } }));
    return port2;
  };
  const inWorkers = `globalThis.MediaStreamTrackProcessor = class {
    constructor({ track }) {
      this.readable = new ReadableStream({
        pull(camera) {
          return new Promise(resolve => {
            track.onmessage = ({ data }) => resolve(camera.enqueue(data));
            track.postMessage("next");
          });
        },
        cancel() { track.onmessage = null; },
      }, { highWaterMark: 0 });
    }
  };`;
  URL.createObjectURL = code => address.call(URL, new Blob([inWorkers, code]));
}

/**
 * Like node's own test, but a failure counts only if it happens again in a new browser, because a very busy computer can
 * spoil a test too. The first failure is not hidden: it stays in the report as a note.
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
 * tests/films: the page then reads it with the real face finder and the real network. With a `scene`, the settings and
 * the `place` that drawnCamera takes, the face finder is real, but the network is a stand-in that always sees a pulse
 * of 72; if `stuck`, it does not get past the third stretch before `unstick`. With `safari` the pictures come as they
 * do there. Without a film or a scene a stand-in finds the face at `face`, or never if that is null, and the chest from
 * `chest` down, or not at all; if `slow`, it never gets that far. `refusal` is the error the browser answers with
 * instead of a picture; without permission it is Chromium's own. `browserOptions` are Playwright's.
 */
export async function visit(t, options = {}) {
  const {
    at = "", film = "", scene, stuck = false, safari = false, face = [0.3, 0.2, 0.7, 0.6], chest = 0.7,
    slow = false, permissions = ["camera"], refusal, ...browserOptions
  } = options;
  const context = await (await browserFor(film || "empty-room")).newContext({ permissions, ...browserOptions });
  t.after(() => context.close());
  const page = await context.newPage(), replace = (file, body) =>
    page.route(`**/src/${file}`, route => route.fulfill({ contentType: "text/javascript", body }));
  if (scene) {
    const { place, ...settings } = scene, drawn = [picturesOf("pulse-72"), settings].map(one => JSON.stringify(one));
    await page.addInitScript({ content: `(${drawnCamera})(${drawn}, ${place})` });
    await replace("network.js", sees72(stuck));
  } else if (!film) {
    await replace("pulse.js", standIn({ face, chest }, slow));
  }
  if (safari) await page.addInitScript(likeSafari);
  page.setDefaultTimeout(10_000); // each step takes well under a second, unless the computer is busy
  await page.addInitScript(refusal => {
    const devices = navigator.mediaDevices, open = devices.getUserMedia.bind(devices);
    window.tracks = []; // every picture or sound the browser hands to the page
    devices.getUserMedia = async wanted => {
      if (refusal) throw new DOMException("", refusal);
      const { facingMode, ...video } = wanted.video, phone = matchMedia("(pointer: coarse)").matches;
      window.facing = facingMode; // which way the camera that the page wants looks. The test camera itself doesn't know
      const stream = await open(phone ? { ...wanted, video } : wanted);
      window.tracks.push(...stream.getTracks());
      return stream;
    };
  }, refusal);
  await page.goto(address + at);
  return page;
}

/** For all that takes the drawn camera some time: its minute is over in 10 seconds, but on a busy computer only in a real one. */
export const patiently = { timeout: 90_000 };

export const button = (page, name) => page.getByRole("button", { name });
export const cameraIsOn = page => page.evaluate(() => window.tracks.some(track => track.readyState === "live"));

/** Lets the network of a page that is `stuck` go on, but only when the camera has run so many seconds. */
export async function unstick(page, seconds) {
  await page.waitForFunction(seconds => window.filmed > seconds, seconds, patiently);
  await page.evaluate(() => new BroadcastChannel("network").postMessage("go on"));
}

/** Waits until so many workers run in the background of the page, and gives them. */
export async function workers(page, count) {
  for (let i = 0; i < 200 && page.workers().length !== count; i++) await page.waitForTimeout(50);
  assert.equal(page.workers().length, count, "workers in the background");
  return page.workers();
}

/** Where the red frame is on the picture, or the blue one: left, top, right and bottom, as shares of it. */
export const frame = (page, part = ".face") => page.evaluate(part => {
  const picture = document.querySelector(".picture").getBoundingClientRect();
  const { left, top, right, bottom } = document.querySelector(part).getBoundingClientRect();
  return [[left, "left", "width"], [top, "top", "height"], [right, "left", "width"], [bottom, "top", "height"]]
    .map(([edge, from, size]) => +((edge - picture[from]) / picture[size]).toFixed(2));
}, part);

/** What the page says under the picture, line by line. */
export const says = page => page.locator('[role="status"] p:not(.heard):visible').allInnerTexts();

/** What a screen reader says there, line by line. */
export const heard = async page => [...(await page.getByRole("status").ariaSnapshot()).matchAll(/- paragraph: "?(.+?)"?$/gm)]
  .map(([, line]) => line);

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

/**
 * Has the stand-in say what it knows of the breathing: the `rate`, whether that is `clear`, the verdict of the checks, and
 * whether this is its `last` word.
 */
export const breathe = (page, news) =>
  page.evaluate(news => window.pulse.onBreath(news), { refused: false, why: null, clear: true, last: true, ...news });

/** The number in a row, and what the page writes below it. */
export const row = async (page, name) => [
  await page.locator(`.${name} b`).innerText(), await page.locator(`.${name} small:visible`).innerText(),
];

/** Waits until the browser has drawn the page as it is now, lines included: what a visitor would see. */
export const drawn = page => page.evaluate(() => new Promise(drawn => {
  requestAnimationFrame(() => requestAnimationFrame(drawn));
}));

/** Where the highest point of a line's wave is, and how high above the middle of its row; where it is flat, null. */
export const top = (page, of) => page.evaluate(of => {
  const [row, corner] = [`.${of} .wave`, ".lines"].map(one => document.querySelector(one).getBoundingClientRect());
  const middle = (row.top + row.bottom) / 2 - corner.top;
  const points = [...document.querySelector(`.lines path.${of}`).getAttribute("d").matchAll(/L([\d.]+) ([\d.]+)/g)]
    .map(([, x, y]) => [+x, middle - y]);
  const [x, high] = points.reduce((best, one) => one[1] > best[1] ? one : best, [0, 0.5]);
  return high > 0.5 ? { x, high } : null;
}, of);

/**
 * How many seconds ago each top of a line's wave was, the newest first: a pulse travels 58 pixels a second in a window of
 * this size, and a breath a third of that. The two waves of the pulse set out from the same place, the first that is level.
 */
export const tops = (page, of) => drawn(page).then(() => page.evaluate(of => {
  const [row, corner] = [`.${of} .wave`, ".lines"].map(one => document.querySelector(one).getBoundingClientRect());
  const middle = (row.top + row.bottom) / 2 - corner.top, line = of => document.querySelector(`.lines path.${of}`).getAttribute("d");
  const from = Math.min(...(of === "breath" ? [of] : ["pulse", "pos"]).map(one => +/.*H([\d.]+)/.exec(line(one))[1]));
  const points = [...line(of).matchAll(/L([\d.]+) ([\d.]+)/g)]
    .map(([, x, y]) => [(x - from) / (of === "breath" ? 58 / 3 : 58), middle - y]);
  const half = Math.max(...points.map(([, high]) => high)) / 2, tops = [];
  for (const [ago, high] of points) { // the highest point wherever the wave rises above half its height
    if (high <= half) continue;
    const last = tops.at(-1);
    if (!last || ago - last.until > 0.2) tops.push({ ago, high, until: ago });
    else Object.assign(last, high > last.high && { ago, high }, { until: ago });
  }
  return tops.map(({ ago }) => ago);
}, of));

/** Has the stand-in give up for this reason. */
export const giveUp = (page, why) => page.evaluate(why => window.giveUp(why), why);

/**
 * Starts a reading, on a phone of `whom` it is asked for, the visitor or somebody else, or the same as before. Waits until the
 * face has been found, so that the minute runs. In a short scene it may be over by then.
 */
export async function start(page, whom = "self") {
  await page.locator(`.go:visible:is([value="${whom}"], [value=""], :not([value]))`).click();
  const before = ["start", "asking", "getting-ready"].map(phase => `[data-phase="${phase}"]`);
  await page.locator(`main:not(${before})`).waitFor({ timeout: 30_000 }); // with a film the network loads first
}
