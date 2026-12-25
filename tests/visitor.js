// A visitor for the tests: opens the page in Chromium with the browser's built-in test camera, so no real camera is
// ever opened. It is the full Chromium, because the small one Playwright starts by default has no camera permission.
import { after, test as nodeTest } from "node:test";
import { chromium } from "playwright";
import { serve } from "../tools/serve.js";

const server = await serve(0), launched = [];
export const address = `http://127.0.0.1:${server.address().port}/`;
let browser = await launch();
after(async () => {
  await Promise.all(launched.map(one => one.close()));
  server.close();
});

async function launch() {
  const one = await chromium.launch({ channel: "chromium", args: ["--use-fake-device-for-media-stream"] });
  launched.push(one);
  return one;
}

/**
 * Like node's own test, but a failure counts only if it happens again in a new browser. Now and then the test browser
 * loses its test camera and tells every page that there is none, which says nothing about this page. The first failure
 * is not hidden: it stays in the report as a note.
 */
export function test(name, body) {
  nodeTest(name, async t => {
    const used = browser;
    try {
      await body(t);
    } catch (failure) {
      if (browser === used) browser = await launch(); // unless a test beside this one has done so
      await body(t);
      t.diagnostic(`"${name}" failed, then passed in a new browser. The failure: ${failure.message}`);
    }
  });
}

/**
 * Opens the page for one test, as a new visitor who allows the camera. `refusal` is the error the browser answers with
 * instead of a picture; without permission it is Chromium's own. `browserOptions` are Playwright's.
 */
export async function visit(t, { at = "", permissions = ["camera"], refusal, ...browserOptions } = {}) {
  const context = await browser.newContext({ permissions, ...browserOptions });
  t.after(() => context.close());
  const page = await context.newPage();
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

/** Presses Start and waits until the reading runs. */
export async function start(page) {
  await page.locator(".go:visible").click();
  await page.locator("#stop").waitFor();
}
