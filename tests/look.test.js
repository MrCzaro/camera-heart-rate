// How the page looks: it fits, the lines go where they should, and its light stays steady while the camera is on.
import assert from "node:assert/strict";
import { describe } from "node:test";
import { button, check, giveUp, read, readPos, start, test, visit } from "./visitor.js";

// Heights are what the browser's own bars leave free.
describe("fits", { concurrency: 3 }, () => {
  for (const [device, width, height] of [
    ["a small phone", 360, 560],
    ["an iPhone 16", 393, 659],
    ["a Pixel 8", 412, 785],
    ["a tablet", 820, 1100],
    ["a small laptop", 1280, 520],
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
        const fits = async () => {
          assert.deepEqual(await faults(page), []);
          for (const part of [".picture", "#stop", ".station.last"]) {
            assert.ok(await bottom(part) <= height, `${part} ends at ${await bottom(part)}, the window at ${height}`);
          }
        };
        const done = page.locator("[data-show=done]:visible").first();
        await start(page);
        await readPos(page, [127, 128, 129]);
        await read(page, [127, 128, 129]);
        await check(page, "unclear"); // the reason that takes the most words
        await fits();
        await page.clock.fastForward(60_000);
        await done.waitFor();
        assert.deepEqual(await faults(page), []);
        await start(page);
        await page.clock.fastForward(31_000);
        await read(page, [127, 61, 94], { clarity: 0.3, last: true });
        await fits();
        await page.clock.fastForward(29_000);
        await done.waitFor();
        assert.deepEqual(await faults(page), []);
        for (const why of ["close", "away"]) { // the one with the longest heading and the one with the most words
          await start(page);
          await giveUp(page, why);
          await page.locator(`[data-problem=${why}]`).waitFor();
          assert.deepEqual(await faults(page), []);
        }
      }));
    });
  }
});

/** Waits until the browser has drawn the page as it is now, lines included: what a visitor would see. */
const drawn = page => page.evaluate(() => new Promise(drawn => {
  requestAnimationFrame(() => requestAnimationFrame(drawn));
}));

/** What is wrong with the page as drawn: words outside its margins, words over other words, or a line through words. */
const faults = page => drawn(page).then(() => page.evaluate(() => {
  const faults = [], sideways = document.documentElement.scrollWidth - innerWidth;
  const margin = parseFloat(getComputedStyle(document.querySelector("header")).paddingLeft) - 2;
  if (sideways > 0) faults.push(`${sideways} px too wide`);
  const words = [], walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode, text = node.data.trim(), range = document.createRange();
    const around = node.parentElement.getBoundingClientRect(); // a large digit's own box is far taller than the digit
    range.selectNodeContents(node);
    if (text) for (const { left, right, top, bottom } of range.getClientRects()) {
      if (left < margin || right > document.body.clientWidth - margin) faults.push(`"${text}" outside the margins`);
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
}));

for (const [device, width, height] of [["a laptop", 1440, 800], ["a phone", 393, 659]]) {
  test(`on ${device} one line runs from the face to the start button, then to the numbers`, async t => {
    const page = await visit(t, { viewport: { width, height } });
    assert.deepEqual(await lineEnds(page, "pulse", ".face", ".go:not([hidden])"), ["touches", "touches"]);
    await start(page);
    assert.deepEqual(await lineEnds(page, "pulse", ".face", ".pulse .wave"), ["touches", "touches"]);
    assert.deepEqual(await lineEnds(page, "pos", ".face", ".pos .wave"), ["touches", "touches"]);
    assert.deepEqual(await lineEnds(page, "breath", ".torso", ".breath .wave"), ["touches", "touches"]);
  });
}

/** Whether the line of a kind begins at the edge of one part and ends at the edge of another. */
async function lineEnds(page, kind, from, to) {
  await drawn(page);
  return page.evaluate(([kind, from, to]) => { // in one go: the line is drawn anew in every frame
    const path = document.querySelector(`.lines path.${kind}`), corner = path.ownerSVGElement.getBoundingClientRect();
    const reaches = (length, selector) => {
      const { left, right, top, bottom } = document.querySelector(`main ${selector}`).getBoundingClientRect();
      const point = path.getPointAtLength(length), x = point.x + corner.x, y = point.y + corner.y;
      const touches = Math.min(Math.abs(x - left), Math.abs(x - right)) < 3 && y > top - 3 && y < bottom + 3;
      return touches ? "touches" : `at ${x.toFixed()}, ${y.toFixed()}, not at ${selector}`;
    };
    return [reaches(0, from), reaches(path.getTotalLength(), to)];
  }, [kind, from, to]);
}

test("Stop is right under the picture and easy to see, in a window of any size", async t => {
  const page = await visit(t);
  await start(page);
  for (const [width, height] of [[2560, 1290], [3440, 1300], [1280, 620], [1010, 560], [820, 1100], [393, 659]]) {
    await page.setViewportSize({ width, height });
    const stop = await page.locator("#stop").boundingBox(), picture = await page.locator(".picture").boundingBox();
    const beside = Math.max(picture.x - stop.x, stop.x + stop.width - (picture.x + picture.width));
    const below = stop.y - (picture.y + picture.height);
    assert.ok(beside < 2 && below < 25, `${width} x ${height}: ${beside.toFixed()} px beside, ${below.toFixed()} px below`);
  }
  // The least the web's accessibility guidelines (WCAG 2.2, 1.4.11 and 1.4.3) ask of a button and of its words.
  const [button, words] = await page.locator("#stop").evaluate(contrasts);
  assert.ok(button >= 3, `the button against the page: ${button.toFixed(2)} to 1`);
  assert.ok(words >= 4.5, `the word against the button: ${words.toFixed(2)} to 1`);
});

/** How strongly a button stands out from the white page, and its words from the button, as WCAG counts contrast. */
function contrasts(button) {
  const light = colour => {
    const [r, g, b] = colour.match(/[\d.]+/g).map(c => c / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
  };
  const { backgroundColor, color } = getComputedStyle(button), between = (a, b) => Math.max(a / b, b / a);
  return [between(light(backgroundColor), 1.05), between(light(color), light(backgroundColor))];
}

test("the page's own light stays steady during a reading: it shines on the visitor's face", async t => {
  const page = await visit(t, { viewport: { width: 1280, height: 720 } });
  await page.clock.install();
  await start(page);
  const light = [];
  for (const seconds of [2, 10, 10, 12, 14]) { // 48 in all: the rest of the minute is for the pictures themselves
    await page.clock.fastForward(seconds * 1000);
    if (light.length) await read(page, [70, 71, 72]); // after the first look the numbers come
    if (light.length) await readPos(page, [70, 71, 72]);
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
    await drawn(page);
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
