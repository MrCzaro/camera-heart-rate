// The camera as a visitor meets it: on when asked, off in every other case, and a plain word when there is no picture.
import assert from "node:assert/strict";
import { button, cameraIsOn, says, start, test, visit } from "./visitor.js";

test("Start shows the visitor's own picture, without sound", async t => {
  const page = await visit(t);
  await start(page);
  const video = page.locator("video");
  assert.ok(await video.evaluate(video => !video.paused && video.videoWidth === 640 && video.videoHeight === 480));
  assert.equal(await page.locator(".shadow").isVisible(), false);
  assert.deepEqual(await page.evaluate(() => window.tracks.map(track => track.kind)), ["video"]);
});

test("Stop turns the camera off and goes back to the start", async t => {
  const page = await visit(t);
  await button(page, "Start the camera").click();
  await button(page, "Stop").click();
  await button(page, "Start the camera").waitFor();
  assert.equal(await cameraIsOn(page), false);
  assert.ok(await page.locator(".shadow").isVisible());
});

test("even if the background never gets done, the camera goes off ten seconds after the minute, and the page says so", async t => {
  const page = await visit(t);
  await page.clock.install();
  await start(page);
  await page.clock.fastForward(69_000);
  assert.equal(await cameraIsOn(page), true);
  await page.clock.fastForward(1_000);
  await button(page, "Measure again").waitFor();
  assert.deepEqual(await says(page), ["No number this time. The camera is off.", "This device can't keep up. Close other apps."]);
  assert.equal(await cameraIsOn(page), false);
  await start(page);
  assert.equal(await cameraIsOn(page), true);
});

test("leaving the page in the middle turns the camera off", async t => {
  const page = await visit(t);
  await start(page);
  // What a browser does when the visitor goes to another tab or app. The test browser never does it by itself.
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.getByRole("heading", { name: "The reading stopped" }).waitFor();
  assert.equal(await cameraIsOn(page), false);
});

test("a camera unplugged in the middle: the page says so and can start again", async t => {
  const page = await visit(t);
  await start(page);
  await page.evaluate(() => window.tracks[0].dispatchEvent(new Event("ended"))); // what a browser does then
  await page.getByRole("heading", { name: "The camera stopped" }).waitFor();
  assert.equal(await cameraIsOn(page), false);
  assert.ok(await button(page, "Try again").isVisible());
  await start(page);
  assert.equal(await page.getByRole("heading", { name: "The camera stopped" }).isVisible(), false);
});

test("a camera that goes away at once, before its picture runs: the page says so too", async t => {
  const page = await visit(t);
  await page.evaluate(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = async function () {
      await play.call(this);
      window.tracks[0].stop(); // like one that ended while nobody was listening yet
    };
  });
  await button(page, "Start the camera").click();
  await page.getByRole("heading", { name: "The camera stopped" }).waitFor();
  assert.ok(await button(page, "Try again").isVisible());
});

test("a visitor who refuses the camera learns how to allow it, and can then start", async t => {
  const page = await visit(t, { permissions: [] });
  await button(page, "Start the camera").click();
  await page.getByRole("heading", { name: "The camera is blocked" }).waitFor();
  assert.deepEqual(await page.locator("li:visible").allInnerTexts(), [
    "Press the icon to the left of the web address.",
    "Allow the camera.",
    "Press Try again.",
  ]);
  await page.context().grantPermissions(["camera"]);
  await button(page, "Try again").click();
  await button(page, "Stop").waitFor();
});

for (const [refusal, heading] of [
  ["NotFoundError", "No camera found"],
  ["NotReadableError", "The camera is busy"],
]) {
  test(`the browser says ${refusal}, the page says "${heading}"`, async t => {
    const page = await visit(t, { refusal });
    await button(page, "Start the camera").click();
    await page.getByRole("heading", { name: heading }).waitFor();
  });
}

test("a camera that is on but gives no picture is turned off after ten seconds", async t => {
  const page = await visit(t);
  await page.clock.install();
  await page.evaluate(() => { HTMLMediaElement.prototype.play = () => new Promise(() => {}); }); // never gets a picture
  await button(page, "Start the camera").click();
  await page.waitForFunction(() => window.tracks.length === 1);
  await page.clock.fastForward(5_000);
  assert.equal(await cameraIsOn(page), true); // a slow camera gets its time
  await page.clock.fastForward(5_000);
  await page.getByRole("heading", { name: "The camera is busy" }).waitFor();
  assert.equal(await cameraIsOn(page), false);
});

test("a browser that has no camera at all, such as the one inside many apps, is told where to go", async t => {
  const page = await visit(t);
  await page.evaluate(() => Object.defineProperty(navigator, "mediaDevices", { value: undefined }));
  await button(page, "Start the camera").click();
  await page.getByRole("heading", { name: "This browser can't take a reading" }).waitFor();
});

test("a browser that can't hand over every picture, such as Firefox, is told so before the camera goes on", async t => {
  const page = await visit(t);
  await page.evaluate(() => { delete window.MediaStreamTrackProcessor; });
  await button(page, "Start the camera").click();
  await page.getByRole("heading", { name: "This browser can't take a reading" }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.tracks), []);
});

test("a browser too old for something else the page needs is told where to go as well", async t => {
  const page = await visit(t);
  await page.evaluate(() => { delete Promise.withResolvers; });
  await button(page, "Start the camera").click();
  await page.getByRole("heading", { name: "This browser can't take a reading" }).waitFor();
});

test("the keyboard alone can start and stop a reading", async t => {
  const page = await visit(t);
  await button(page, "Start the camera").focus();
  await page.keyboard.press("Enter");
  await button(page, "Stop").waitFor();
  await page.keyboard.press("Enter");
  await button(page, "Start the camera").waitFor();
  assert.equal(await cameraIsOn(page), false);
});
