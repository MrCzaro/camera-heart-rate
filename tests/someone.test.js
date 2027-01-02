// Measuring somebody else: only on a phone or a tablet, with the camera on its back. The visitor holds it and sees the screen.
import assert from "node:assert/strict";
import { describe } from "node:test";
import { button, cameraIsOn, frame, giveUp, patiently, read, row, says, start, test, visit } from "./visitor.js";

const phone = { viewport: { width: 393, height: 659 }, isMobile: true, hasTouch: true };
const KINDS = ["Measure myself", "Measure someone else"];
const choices = page => page.locator(".go:visible").allInnerTexts();

test("a phone or a tablet offers to measure somebody else, a computer does not", async t => {
  const computer = await visit(t), tablet = await visit(t, { ...phone, viewport: { width: 820, height: 1100 } });
  assert.deepEqual(await choices(computer), ["Start the camera"]);
  assert.deepEqual(await choices(tablet), KINDS);
  assert.ok(await tablet.getByText("Heart rate only. Ask them first. Adults only.").isVisible());
});

test("then the camera on the back goes on, and its picture is not turned round as in a mirror", async t => {
  const seen = {};
  for (const whom of ["self", "other"]) {
    const page = await visit(t, { ...phone, face: [0.2, 0.2, 0.5, 0.6], reducedMotion: "reduce" });
    await start(page, whom);
    seen[whom] = [await page.evaluate(() => window.facing), await frame(page), await page.locator("video").evaluate(video =>
      new DOMMatrix(getComputedStyle(video).transform).a)]; // -1 for a mirror
  }
  assert.deepEqual(seen, {
    self: ["user", [0.5, 0.2, 0.8, 0.6], -1],
    other: [{ exact: "environment" }, [0.2, 0.2, 0.5, 0.6], 1],
  });
});

test("after 30 seconds the heart rate is there, the camera goes off, and there is nothing about breathing", async t => {
  const page = await visit(t, phone);
  await page.clock.install();
  await start(page, "other");
  assert.deepEqual(await says(page), ["Keep the face in the red frame.", "Hold the phone with both hands, and don't talk."]);
  await page.clock.fastForward(31_000);
  assert.deepEqual(await says(page), ["Keep the face in the red frame.", "Hold the phone with both hands, and don't talk."]);
  for (const part of [".breath", ".torso", ".station.last"]) assert.equal(await page.locator(`main ${part}:visible`).count(), 0, part);
  assert.equal(await cameraIsOn(page), true);
  await read(page, [70, 71, 72], { last: true });
  await button(page, "Measure again").waitFor();
  assert.equal(await cameraIsOn(page), false);
  assert.deepEqual([await row(page, "pulse"), await says(page)], [["71", "PhysNet v3"], ["Done. The camera is off."]]);
});

test("Measure again and Try again mean the same person as before, and Back leads to both buttons", async t => {
  const page = await visit(t, phone), facing = () => page.evaluate(() => [window.facing.exact, delete window.facing][0]);
  await start(page, "other");
  assert.equal(await facing(), "environment");
  await giveUp(page, "failed");
  await button(page, "Try again").waitFor();
  await start(page, "other");
  assert.equal(await facing(), "environment");
  await read(page, [70, 71, 72], { last: true });
  await button(page, "Measure again").waitFor();
  await start(page, "other");
  assert.equal(await facing(), "environment");
  await read(page, [70, 71, 72], { last: true });
  await button(page, "Back").click();
  assert.deepEqual([await choices(page), await page.locator(".torso").isVisible()], [KINDS, true]);
  await start(page, "self");
  assert.equal(await page.evaluate(() => window.facing), "user");
  await giveUp(page, "failed");
  await button(page, "Back").click();
  assert.deepEqual([await choices(page), await page.locator("h1").isVisible()], [KINDS, true]);
});

test("a device without a camera on its back says so", async t => {
  const page = await visit(t, { ...phone, refusal: "OverconstrainedError" });
  await button(page, "Measure someone else").click();
  await page.getByRole("heading", { name: "No camera found" }).waitFor();
  assert.ok(await page.getByText("This device has none on its back. You can still measure yourself.").isVisible());
});

test("whoever puts the phone on a stand has 30 seconds to bring a face in front of it", async t => {
  const page = await visit(t, { ...phone, face: null });
  await page.clock.install();
  await button(page, "Measure someone else").click();
  await page.getByText("Getting ready. Point the phone at the face.").waitFor();
  await page.clock.fastForward(29_000);
  assert.ok(await button(page, "Stop").isVisible());
  await page.clock.fastForward(1_000);
  await page.getByRole("heading", { name: "No face found" }).waitFor();
  assert.ok(await page.getByText("Point the phone at a face with light on it, then try again.").isVisible());
});

describe("in front of a phone in a hand", { concurrency: 2 }, () => {
  /** A hand is never still: the face drifts through the picture, comes nearer, goes away again, and trembles. */
  const place = time => [[
    0.5 + 0.04 * Math.sin(0.9 * time) + 0.002 * Math.sin(55 * time), 0.5 + 0.05 * Math.sin(0.7 * time + 1), 1 + 0.05 * Math.sin(0.6 * time),
  ]];

  test("both methods read the pulse all the same, and the report says how far the face has moved", async t => {
    const page = await visit(t, { ...phone, at: "?report", scene: { place } });
    await start(page, "other");
    await page.locator('[data-phase="done"]').waitFor(patiently);
    assert.deepEqual([await row(page, "pulse"), await row(page, "pos")], [["72", "PhysNet v3"], ["72", "POS"]]);
    const [, usual, most] = /it moved (\d+\.\d) of those usually, (\d+\.\d) at most/.exec(await page.locator("#report").innerText());
    assert.ok(usual > 3 && most > 6 && most < 20, `${usual} usually, ${most} at most`);
  });

  test("it begins without a chest in the picture, for which a visitor would be asked to sit further back", async t => {
    const near = { place: () => [[0.5, 0.56, 1.25]] }, [self, other] = await Promise.all(["self", "other"].map(async whom => {
      const page = await visit(t, { ...phone, scene: near });
      await start(page, whom);
      return page.evaluate(() => window.filmed);
    }));
    assert.ok(other < 6 && self > 8, `after ${other} and ${self} seconds`);
  });
});
