// The page on a phone. The camera and its owner are drawn, as in scenes.test.js, but the face finder is the real one.
import assert from "node:assert/strict";
import { describe } from "node:test";
import { camera } from "../src/report.js";
import { button, cameraIsOn, frame, giveUp, patiently, says, start, test, visit, workers } from "./visitor.js";

const still = { place: () => [[0.5, 0.5, 1]] }; // a person who does all the page asks

/** The numbers at the end, once all three are there. */
async function numbers(page) {
  await page.locator('[data-phase="done"] .breath b.final').waitFor(patiently);
  return page.locator(".row b").allInnerTexts();
}

test("the screen stays awake for a reading, and only then: a phone would go dark after half a minute", async t => {
  const page = await visit(t, { permissions: ["camera", "screen-wake-lock"] });
  await page.evaluate(() => {
    const { request } = WakeLock.prototype;
    WakeLock.prototype.request = async function (type) { return window.awake = await request.call(this, type); };
  });
  await start(page);
  await page.waitForFunction(() => window.awake);
  assert.equal(await page.evaluate(() => window.awake.released), false);
  await button(page, "Stop").click();
  await page.waitForFunction(() => window.awake.released);
});

test("a phone that will not keep its screen awake, as when it saves power, takes a reading all the same", async t => {
  const page = await visit(t);
  await page.evaluate(() => { WakeLock.prototype.request = async () => { throw new DOMException("", "NotAllowedError"); }; });
  await start(page);
  await button(page, "Stop").click();
  await button(page, "Start the camera").waitFor();
});

test("a first visit on a slow connection takes a while: the page says that this is only the first time", async t => {
  const page = await visit(t, { slow: true });
  await page.clock.install();
  await button(page, "Start the camera").click();
  await button(page, "Stop").waitFor();
  assert.deepEqual(await says(page), ["Getting ready. Look at the camera.", "Breathe as usual, and don't talk."]);
  await page.clock.fastForward(4_000);
  assert.deepEqual(await says(page), ["Still loading.", "Only the first visit takes this long."]);
});

test("whoever holds a phone upright reads how to put it before the start; nobody else has to", async t => {
  const hint = "Put your phone on its side and lean it against something.";
  for (const [width, height, phone, seen] of [[393, 659, true, true], [734, 343, true, false], [900, 1200, false, false]]) {
    const page = await visit(t, { viewport: { width, height }, isMobile: phone, hasTouch: phone });
    assert.equal(await page.getByText(hint).isVisible(), seen, `${width} x ${height}`);
  }
});

test("the report also says what went wrong, and without ?report there is none", async t => {
  for (const [at, count] of [["?report", 1], ["", 0]]) {
    const page = await visit(t, { at });
    await start(page);
    await giveUp(page, "failed");
    await page.getByRole("heading", { name: "Something went wrong" }).waitFor();
    assert.equal(await page.getByText("problem: failed (the test gave up)").count(), count);
  }
});

test("the report also gives the browser's own words for what went wrong", async t => {
  const page = await visit(t, { at: "?report" });
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("in a call", "NotReadableError"); };
  });
  await button(page, "Start the camera").click();
  await page.getByText("problem: busy (NotReadableError: in a call)").waitFor();
  await page.evaluate(() => { // as in Safari, but nothing can work in the background
    delete window.MediaStreamTrackProcessor;
    window.Worker = class {
      constructor() { setTimeout(() => this.onerror({ message: "no workers here" })); }
    };
  });
  await button(page, "Try again").click();
  await page.getByRole("heading", { name: "This browser can't take a reading" }).waitFor();
  await page.getByText("problem: unsupported (Error: no workers here)").waitFor();
});

test("a picture that comes late does not count as lost, and one too many does not count as minus one", () => {
  const times = Array.from({ length: 97 }, (_, i) => i / 32);
  assert.deepEqual(camera(times), { count: 97, seconds: 3, pace: 32, lost: 0, gap: 1 / 32 });
  const late = times.with(50, times[50] + 0.02).with(51, times[51] + 0.01), more = [...times.slice(0, 50), times[49] + 0.01, ...times.slice(50)];
  const without = times.filter((_, i) => i !== 20 && i !== 21);
  assert.deepEqual([late, more, without].map(all => camera(all).lost), [0, 0, 2]);
});

for (const [shape, width, height] of [["upright", 480, 640], ["very wide", 640, 360]]) {
  test(`the whole picture of a camera whose picture is ${shape} can be seen, with the red frame in its place`, async t => {
    const page = await visit(t, { reducedMotion: "reduce", face: [0.3, 0.2, 0.6, 0.6], chest: 0.7 });
    await page.evaluate(([width, height]) => {
      Object.defineProperties(HTMLVideoElement.prototype, { videoWidth: { get: () => width }, videoHeight: { get: () => height } });
    }, [width, height]);
    await start(page);
    const [picture, video, face, chest] = await page.evaluate(() => [".picture", "video", ".face", ".torso"].map(part => {
      const { left, top, right, bottom } = document.querySelector(part).getBoundingClientRect();
      return { left, top, right, bottom, width: right - left, height: bottom - top };
    }));
    const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1, `${what}: ${a}, not ${b}`);
    near(video.width, video.height * width / height, "the picture's width");
    near(Math.max(video.width / picture.width, video.height / picture.height) * 100, 100, "how much of the room it takes");
    near(video.left + video.right, picture.left + picture.right, "twice its middle");
    near(face.left, video.right - 0.6 * video.width, "the frame's left side, as in a mirror");
    near(face.top, video.top + 0.2 * video.height, "its top");
    near(face.bottom, video.top + 0.6 * video.height, "its bottom");
    assert.ok(chest.left >= video.left && chest.right <= video.right && chest.bottom <= video.bottom, "the chest's frame");
    await button(page, "Stop").click();
    await button(page, "Start the camera").waitFor();
    assert.deepEqual(await frame(page), [0.26, 0.11, 0.74, 0.74]); // around the shadow's face again
  });
}

describe("on a phone", { concurrency: 3 }, () => {
  test("Safari hands over every picture only in the background: there it works too, and the whole camera goes off", async t => {
    const page = await visit(t, { scene: still, safari: true });
    await start(page);
    assert.equal(await page.evaluate(() => window.tracks.length), 2); // the camera's own, and the one for the background
    assert.deepEqual(await numbers(page), ["72", "72", "15"]);
    assert.equal(await cameraIsOn(page), false);
    await workers(page, 0);
  });

  test("a phone's camera hands over its pictures lying on their side, with a note which way is up", async t => {
    const page = await visit(t, { scene: { ...still, lying: true }, reducedMotion: "reduce" });
    await start(page);
    const [, top, , bottom] = await frame(page);
    assert.ok(Math.abs(top - 0.2) < 0.03 && Math.abs(bottom - 0.8) < 0.03, `the frame, from ${top} to ${bottom}`);
    assert.deepEqual(await numbers(page), ["72", "72", "15"]);
  });

  test("whoever tries a new phone adds ?report to the address, and reads below the numbers how it coped", async t => {
    const page = await visit(t, { at: "?report", scene: { ...still, lost: [100, 200, 201] }, safari: true });
    await start(page);
    await numbers(page);
    const report = await page.locator("#report").innerText();
    for (const line of [
      /^Mozilla.*Chrome/m, /^window 1280 x 720, 1 pixels a point, \d+ processors, screen kept awake: no$/m,
      /^loaded after \d+\.\d s, face found after \d+\.\d s$/m,
      /^pictures 320 x 240, taken in the background: 1[78]\d\d in (59|60)\.\d s, usually 30\.0 a second, 3 lost, longest gap 0\.10 s$/m,
      /^camera: .*empty-room\.mjpeg$/m, /^face 1[89]\d pixels wide with its surroundings, made 72; it moved 0\.\d of those usually, /m,
      /^movement in a heart's rhythms 0\.0\d, regular \d+% of the time$/m,
      /^work on each picture: 1[78]\d\d x \d+\.\d ms, \d+ ms at most$/m, /^each stretch in the network: 10 x /m,
      /^breathing at the end: 1 x /m, /^heart rate 72\.\d, POS 72\.\d, breathing 15\.\d$/m,
    ]) assert.match(report, line);
  });

  test("any other browser on an iPhone, too, for which the face finder's library is not ready by itself", async t => {
    const userAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) "
      + "CriOS/143.0.7499.38 Mobile/15E148 Safari/604.1";
    const page = await visit(t, { scene: still, safari: true, userAgent });
    await start(page);
    assert.equal(await page.locator("main").getAttribute("data-phase"), "heart-rate");
  });
});
