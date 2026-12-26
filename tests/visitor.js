// A visitor for the tests: opens the page in Chromium with the browser's test camera, so no real camera is ever opened.
// It is the full Chromium, because the small one Playwright starts by default has no camera permission.
import assert from "node:assert/strict";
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
 * found the face at once. What it reads after that is up to the test, through `window.pulse`.
 */
const standIn = face => `
  export const openPulse = () => ({
    loaded: Promise.resolve(), lost: new AbortController().signal, close() {},
    watch(pictures, seconds, hear) {
      window.pulse = hear;
      if (${JSON.stringify(face)}) hear.onFace(${JSON.stringify(face)});
    },
  });`;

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
 * tests/films: the page then reads it with the real face finder and the real network. Without one a stand-in finds the
 * face at `face`, or never if that is null. `refusal` is the error the browser answers with instead of a picture;
 * without permission it is Chromium's own. `browserOptions` are Playwright's.
 */
export async function visit(t, options = {}) {
  const { at = "", film = "", face = [0.3, 0.2, 0.7, 0.6], permissions = ["camera"], refusal, ...browserOptions } = options;
  const context = await (await browserFor(film)).newContext({ permissions, ...browserOptions });
  t.after(() => context.close());
  const page = await context.newPage();
  if (!film) {
    await page.route("**/src/pulse.js", route => route.fulfill({ contentType: "text/javascript", body: standIn(face) }));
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

/** Presses Start and waits until the face has been found, so that the minute runs. */
export async function start(page) {
  await page.locator(".go:visible").click();
  await page.locator('main[data-phase="heart-rate"]').waitFor({ timeout: 30_000 }); // with a film the network loads first
}
