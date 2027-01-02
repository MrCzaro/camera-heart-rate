// How the page looks: it fits, the lines go where they should, and its light stays steady while the camera is on.
import assert from "node:assert/strict";
import { describe } from "node:test";
import { breathe, button, check, drawn, giveUp, read, readPos, start, test, visit } from "./visitor.js";

// Heights are what the browser's own bars leave free.
describe("fits", { concurrency: 3 }, () => {
  for (const [device, width, height] of [
    ["a small phone", 360, 560],
    ["a small phone on its side", 568, 320],
    ["an iPhone 16", 393, 659],
    ["an iPhone 16 on its side", 734, 343],
    ["a Pixel 8", 412, 785],
    ["a Pixel 8 on its side", 863, 360],
    ["a tablet", 820, 1100],
    ["a small laptop", 1280, 520],
    ["a large screen", 1920, 960],
  ]) {
    test(`${device} in both languages`, async t => {
      await Promise.all(["", "?lang=pl"].map(async at => {
        const phone = width < 1000, page = await visit(t, { at, viewport: { width, height }, isMobile: phone, hasTouch: phone });
        if (phone) await page.evaluate(() => { document.body.style.fontFamily = "Arial"; }); // as wide as a phone's
        await page.clock.install();
        const fits = async (...parts) => { // on a phone there may be two of a kind, and both have to
          assert.deepEqual(await faults(page), []);
          for (const part of parts) {
            const ends = await page.locator(`${part}:visible`).evaluateAll(all => all.map(one => one.getBoundingClientRect().bottom));
            assert.ok(ends.length && Math.max(...ends) <= height, `${part} ends at ${ends}, the window at ${height}`);
          }
        };
        const numbers = [".picture", ".pulse p", ".pos p"];
        const live = () => fits(...numbers, ".breath p", "#stop", ".station");
        const done = async (...more) => {
          await page.locator("[data-show=done]:visible").first().waitFor();
          await fits(...numbers, ".go", ...more);
          // The minute is over, so a small window leaves its line out.
          assert.equal(await page.locator(".track").isVisible(), width > 1000 && height > 560);
        };
        const problem = async (why, whom) => {
          await start(page, whom);
          await giveUp(page, why);
          await page.locator(`[data-problem~=${why}]`).waitFor();
          await fits(".go", ...phone ? [".back"] : []);
        };
        await fits(".go", ...phone ? [".hint"] : []);
        await start(page);
        await waveHigh(page);
        await page.clock.fastForward(12_000); // by now the waves have reached the numbers
        await readPos(page, [127, 128, 129]);
        await read(page, [127, 128, 129]);
        await check(page, "unclear"); // the reason that takes the most words
        await live();
        await breathe(page, { refused: true, why: "chest", last: false }); // and the longest that breathing can add
        await live();
        await page.clock.fastForward(31_000);
        await read(page, [], { last: true });
        await live();
        await breathe(page, { rate: 28, why: "away" });
        await done(".breath p");
        await start(page);
        await waveHigh(page);
        await page.clock.fastForward(31_000);
        await read(page, [127, 61, 94], { clarity: 0.3, last: true });
        await live();
        await breathe(page, { clear: false });
        await done(".breath p");
        for (const why of ["close", "away"]) await problem(why); // the longest heading, and the most words
        if (!phone) return;
        await button(page, at ? "Wróć" : "Back").click();
        await start(page, "other");
        await waveHigh(page);
        await page.clock.fastForward(12_000);
        await readPos(page, [127, 128, 129]);
        await read(page, [127, 128, 129]);
        await fits(...numbers, "#stop", ".station");
        await check(page, "unclear");
        await fits(...numbers, "#stop", ".station");
        await read(page, [], { last: true });
        await done(".back");
        for (const why of ["close", "faceless"]) await problem(why, "other");
      }));
    });
  }
});

/** Has all three lines go up and down as far as they can, for longer than a reading takes. */
const waveHigh = page => page.evaluate(() => {
  const times = Array.from({ length: 2400 }, (_, i) => i / 30), values = times.map(time => 2 * Math.sin(2 * Math.PI * time));
  for (const of of ["pulse", "pos", "breath"]) window.pulse.onWave({ of, at: 0, times, values, until: 80 });
});

test("on a phone the numbers stay in their place while the words above them change", async t => {
  await Promise.all(["", "?lang=pl"].map(async at => {
    const page = await visit(t, { at, viewport: { width: 393, height: 659 } }), places = {};
    const look = async when => { places[when] = (await page.locator(".pulse p").boundingBox()).y; };
    await page.clock.install();
    await start(page);
    await look("at the start");
    await check(page, "unclear");
    await look("with a reason");
    await page.clock.fastForward(31_000);
    await look("almost ready");
    await read(page, [70, 71, 72], { last: true });
    await look("rough");
    await check(page, null);
    await look("ready");
    await breathe(page, { rate: 15 });
    await page.locator("[data-show=done]:visible").first().waitFor();
    await look("done");
    assert.equal(new Set(Object.values(places)).size, 1, JSON.stringify(places));
  }));
});

/**
 * What is wrong with the page as drawn: words outside its margins, words over other words, a line through words, or a wave
 * that leaves its row or begins or ends with a jump.
 */
const faults = page => drawn(page).then(() => page.evaluate(() => {
  const faults = [], sideways = document.documentElement.scrollWidth - innerWidth;
  const margin = parseFloat(getComputedStyle(document.querySelector("header")).paddingLeft) - 2;
  if (sideways > 0) faults.push(`${sideways} px too wide`);
  const words = [], walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, one =>
    one.parentElement.closest(".heard") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT); // those are not seen
  while (walker.nextNode()) {
    const node = walker.currentNode, text = node.data.trim(), range = document.createRange();
    const around = node.parentElement.getBoundingClientRect(); // a large digit's own box is far taller than the digit
    range.selectNodeContents(node);
    if (text) for (const { left, right, top, bottom } of range.getClientRects()) {
      if (left < margin || right > document.body.clientWidth - margin) faults.push(`"${text}" outside the margins`);
      words.push([text, { left, right, top: Math.max(top, around.top), bottom: Math.min(bottom, around.bottom) }]);
    }
  }
  for (const button of document.querySelectorAll(".go")) { // its words may fit where its shape does not
    if (button.getBoundingClientRect().right > document.body.clientWidth - margin) faults.push(`${button.innerText}: too wide`);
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
  for (const row of document.querySelectorAll(".numbers:not([hidden]) .row:not([hidden])")) {
    const { top, bottom } = row.querySelector(".wave").getBoundingClientRect(), of = row.classList[1];
    const line = document.querySelector(`.lines .${of}`), corner = line.ownerSVGElement.getBoundingClientRect();
    const heights = [...line.getAttribute("d").matchAll(/L\S+ (\S+?)(?=[LH]|$)/g)].map(([, y]) => corner.y + +y - (top + bottom) / 2);
    const most = Math.max(...heights.map(Math.abs)), ends = [...heights.slice(0, 2), ...heights.slice(-2)].map(Math.abs);
    if (most > (bottom - top) / 2) faults.push(`the ${of} wave leaves its row: ${most.toFixed()} px from the middle`);
    if (Math.max(...ends) > 6) faults.push(`the ${of} wave begins or ends with a jump of ${Math.max(...ends).toFixed()} px`);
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
    for (const row of ["pulse", "pos", "breath"]) { // each ends in a dot
      const dot = await page.locator(`.lines .${row}.dot`).boundingBox(), wave = await page.locator(`.${row} .wave`).boundingBox();
      const beside = dot.x + dot.width / 2 - (wave.x + wave.width), below = dot.y + dot.height / 2 - (wave.y + wave.height / 2);
      assert.ok(Math.hypot(beside, below) < 2, `${row}: ${beside}, ${below}`);
    }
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
  const windows = [[2560, 1290], [3440, 1300], [1280, 620], [1010, 560], [820, 1100], [393, 659], [734, 343], [568, 320]];
  for (const [width, height] of windows) {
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
  await waveHigh(page);
  const look = async () => {
    const picture = await page.screenshot({ mask: [page.locator("video")], maskColor: "#777" });
    return page.evaluate(brightness, picture.toString("base64"));
  };
  const minute = [], beat = [];
  for (const seconds of [2, 10, 10, 12, 10]) { // 44 in all: the rest of the minute is for the pictures themselves
    await page.clock.fastForward(seconds * 1000);
    if (minute.length) await read(page, [70, 71, 72]); // after the first look the numbers come
    if (minute.length) await readPos(page, [70, 71, 72]);
    minute.push(await look());
  }
  // The waves beat once a second. If the page's light did so too, it would look like a pulse on the visitor's skin.
  for (let tenth = 0; tenth < 10; tenth++) {
    await page.clock.fastForward(100);
    beat.push(await look());
  }
  assert.ok(await button(page, "Stop").isVisible());
  for (const [name, light, limit] of [["minute", minute, 0.015], ["beat", beat, 0.001]]) {
    const change = Math.max(...light) - Math.min(...light);
    assert.ok(change < limit, `brightness over a ${name}, from 0 to 1: ${light.map(l => l.toFixed(5))}`);
  }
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
  await page.clock.fastForward(70_000);
  await button(page, "Measure again").waitFor();
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => new Promise(() => {}); }); // still asking
  await button(page, "Measure again").click();
  assert.equal(await filled.isVisible(), false);
});
