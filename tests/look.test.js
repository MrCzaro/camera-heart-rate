// How the page looks: it fits, the lines go where they should, and its light stays steady while the camera is on.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { button, start, visit } from "./visitor.js";

// Heights are what the browser's own bars leave free.
describe("fits", { concurrency: 3 }, () => {
  for (const [device, width, height] of [
    ["a small phone", 360, 560],
    ["an iPhone 16", 393, 659],
    ["a Pixel 8", 412, 785],
    ["a tablet", 820, 1100],
    ["a small laptop", 1280, 620],
    ["a large screen", 1920, 960],
  ]) {
    test(`${device} in both languages`, async t => {
      await Promise.all(["", "?lang=pl"].map(async at => {
        const page = await visit(t, { at, viewport: { width, height } });
        await page.clock.install();
        const bottom = async part => {
          const { y, height } = await page.locator(part).boundingBox();
          return y + height;
        };
        assert.deepEqual(await faults(page), []);
        assert.ok(await bottom(".go:visible") <= height, `the start button ends at ${await bottom(".go:visible")}`);
        await start(page);
        assert.deepEqual(await faults(page), []);
        assert.ok(await bottom("#stop") <= height, `the stop button ends at ${await bottom("#stop")}`);
        assert.ok(await bottom(".picture") <= height, `the picture ends at ${await bottom(".picture")}`);
        await page.clock.fastForward(60_000);
        await page.locator("[data-show=done]:visible").first().waitFor();
        assert.deepEqual(await faults(page), []);
        await start(page);
        await page.evaluate(() => window.tracks.at(-1).dispatchEvent(new Event("ended")));
        await page.locator("[data-problem=lost]").waitFor();
        assert.deepEqual(await faults(page), []);
      }));
    });
  }
});

/** What is wrong with the page as drawn: a need to scroll sideways, words over other words, or a line through words. */
const faults = page => page.evaluate(async () => {
  await new Promise(drawn => requestAnimationFrame(() => requestAnimationFrame(drawn))); // as a visitor would see it
  const faults = [], sideways = document.documentElement.scrollWidth - innerWidth;
  if (sideways > 0) faults.push(`${sideways} px too wide`);
  const words = [], walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode, text = node.data.trim(), range = document.createRange();
    const around = node.parentElement.getBoundingClientRect(); // a large digit's own box is far taller than the digit
    range.selectNodeContents(node);
    if (text) for (const { left, right, top, bottom } of range.getClientRects()) {
      words.push([text, { left, right, top: Math.max(top, around.top), bottom: Math.min(bottom, around.bottom) }]);
    }
  }
  words.forEach(([text, a], i) => words.slice(i + 1).forEach(([other, b]) => {
    const wide = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const high = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (wide > 2 && high > 6 && text !== other) faults.push(`"${text}" over "${other}"`);
  }));
  for (const line of document.querySelectorAll(".lines path:not(.gap)")) {
    const corner = line.ownerSVGElement.getBoundingClientRect(), crossed = new Set();
    for (let at = 0; at < line.getTotalLength(); at += 3) {
      const point = line.getPointAtLength(at), x = point.x + corner.x, y = point.y + corner.y;
      for (const [text, box] of words) {
        if (x > box.left + 1 && x < box.right - 1 && y > box.top + 3 && y < box.bottom - 3) crossed.add(text);
      }
    }
    for (const text of crossed) faults.push(`the ${line.getAttribute("class")} line through "${text}"`);
  }
  return faults;
});

for (const [device, width, height] of [["a laptop", 1440, 800], ["a phone", 393, 659]]) {
  test(`on ${device} one line runs from the face to the start button, then to the numbers`, async t => {
    const page = await visit(t, { viewport: { width, height } });
    assert.deepEqual(await lineEnds(page, "pulse", ".face", ".go:not([hidden])"), ["touches", "touches"]);
    await start(page);
    assert.deepEqual(await lineEnds(page, "pulse", ".face", ".pulse .wave"), ["touches", "touches"]);
    assert.deepEqual(await lineEnds(page, "check", ".face", ".check .wave"), ["touches", "touches"]);
    assert.deepEqual(await lineEnds(page, "breath", ".torso", ".breath .wave"), ["touches", "touches"]);
  });
}

/** Whether the line of a kind begins at the edge of one part and ends at the edge of another. */
async function lineEnds(page, kind, from, to) {
  const line = `.lines path.${kind}`;
  await page.locator(line).waitFor({ state: "attached" });
  return page.evaluate(([line, from, to]) => { // in one go: the line is drawn anew in every frame
    const path = document.querySelector(line), corner = path.ownerSVGElement.getBoundingClientRect();
    const reaches = (length, selector) => {
      const { left, right, top, bottom } = document.querySelector(`main ${selector}`).getBoundingClientRect();
      const point = path.getPointAtLength(length), x = point.x + corner.x, y = point.y + corner.y;
      const touches = Math.min(Math.abs(x - left), Math.abs(x - right)) < 3 && y > top - 3 && y < bottom + 3;
      return touches ? "touches" : `at ${x.toFixed()}, ${y.toFixed()}, not at ${selector}`;
    };
    return [reaches(0, from), reaches(path.getTotalLength(), to)];
  }, [line, from, to]);
}

test("the page's own light stays steady during a reading: it shines on the visitor's face", async t => {
  const page = await visit(t, { viewport: { width: 1280, height: 720 } });
  await page.clock.install();
  await start(page);
  const light = [];
  for (const seconds of [2, 13, 14, 2, 22]) {
    await page.clock.fastForward(seconds * 1000);
    const picture = await page.screenshot({ mask: [page.locator("video")], maskColor: "#777" });
    light.push(await page.evaluate(brightness, picture.toString("base64")));
  }
  assert.ok(await button(page, "Stop").isVisible());
  assert.ok(Math.max(...light) - Math.min(...light) < 0.01, `brightness, from 0 to 1: ${light.map(l => l.toFixed(4))}`);
});

/** The mean brightness of a picture, from 0 for black to 1 for white. */
async function brightness(picture) {
  const image = await createImageBitmap(new Blob([Uint8Array.from(atob(picture), c => c.charCodeAt(0))]));
  const canvas = new OffscreenCanvas(image.width, image.height).getContext("2d");
  canvas.drawImage(image, 0, 0);
  const { data } = canvas.getImageData(0, 0, image.width, image.height);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  return sum / (data.length / 4) / 255;
}

test("the line at the start beats, but stands still for visitors who asked for less movement", async t => {
  const moves = async page => {
    const line = page.locator(".lines path.pulse"), before = await line.getAttribute("d");
    await page.waitForTimeout(300);
    return before !== await line.getAttribute("d");
  };
  assert.equal(await moves(await visit(t)), true);
  assert.equal(await moves(await visit(t, { reducedMotion: "reduce" })), false);
});

test("the minute is empty until the picture runs, also the second time", async t => {
  const page = await visit(t), filled = page.locator(".fill");
  await page.clock.install();
  assert.equal(await filled.isVisible(), false);
  await start(page);
  assert.equal(await filled.isVisible(), true);
  await page.clock.fastForward(60_000);
  await button(page, "Measure again").waitFor();
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => new Promise(() => {}); }); // still asking
  await button(page, "Measure again").click();
  assert.equal(await filled.isVisible(), false);
});
