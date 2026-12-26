// The heart rate on the page: the frame around the face, the numbers as they come, and a plain word when there is none.
import assert from "node:assert/strict";
import { button, cameraIsOn, frame, read, readPos, says, start, test, visit } from "./visitor.js";

test("the red frame goes around the part of the picture that is read, and back once the camera is off", async t => {
  const page = await visit(t, { face: [0.1, 0.2, 0.4, 0.6], reducedMotion: "reduce" });
  const before = await frame(page);
  await start(page);
  assert.deepEqual(await frame(page), [0.6, 0.2, 0.9, 0.6]); // the visitor sees themself as in a mirror
  await button(page, "Stop").click();
  await button(page, "Start the camera").waitFor();
  assert.deepEqual(await frame(page), before);
});

test("the blue frame on the chest stays below the red one", async t => {
  const page = await visit(t, { face: [0.2, 0.45, 0.6, 0.85], reducedMotion: "reduce" });
  await start(page);
  const edge = (part, side) => page.locator(part).evaluate((part, side) => part.getBoundingClientRect()[side], side);
  const [below, above] = [await edge(".torso", "top"), await edge(".face", "bottom")];
  assert.ok(below > above, `the blue frame starts at ${below}, the red one ends at ${above}`);
});

test("the first number may still change, and says so; the last one is final", async t => {
  const page = await visit(t), number = page.locator(".pulse b"), source = page.locator(".pulse small:visible");
  await start(page);
  assert.deepEqual([await number.innerText(), await source.innerText()], ["–", "PhysNet v3, a neural network"]);
  await read(page, [70, 71.6, 73]);
  assert.deepEqual([await number.innerText(), await source.innerText()], ["72", "PhysNet v3, so far"]);
  await read(page, [75, 76]);
  assert.deepEqual([await number.innerText(), await source.innerText()], ["73", "PhysNet v3, so far"]);
  await read(page, [], { last: true });
  assert.deepEqual([await number.innerText(), await source.innerText()], ["73", "PhysNet v3, a neural network"]);
});

/** The number in a row, and what the page writes below it. */
const row = async (page, name) => [
  await page.locator(`.${name} b`).innerText(), await page.locator(`.${name} small:visible`).innerText(),
];

test("POS gets a smaller number of its own below, which may change as long as the first one", async t => {
  const page = await visit(t);
  await start(page);
  assert.deepEqual(await row(page, "pos"), ["–", "POS, a formula, to compare"]);
  await read(page, [70, 71, 72]);
  await readPos(page, [72, 73.4, 74]);
  assert.deepEqual([await row(page, "pulse"), await row(page, "pos")], [["71", "PhysNet v3, so far"], ["73", "POS, so far"]]);
  await readPos(page, [72, 73.4, 74, 75]);
  assert.deepEqual(await row(page, "pos"), ["74", "POS, so far"]);
  await read(page, [], { last: true });
  assert.deepEqual(await row(page, "pos"), ["74", "POS, a formula, to compare"]);
});

test("when POS finds no clear pulse its row says so, and the first number is none the worse", async t => {
  const page = await visit(t);
  await page.clock.install();
  await start(page);
  await page.clock.fastForward(31_000);
  await readPos(page, [50, 72, 110], { clarity: 0.3 });
  await read(page, [70, 71, 72], { last: true });
  assert.deepEqual(await row(page, "pos"), ["–", "POS, no number"]);
  assert.deepEqual(await row(page, "pulse"), ["71", "PhysNet v3, a neural network"]);
  assert.equal((await says(page))[0], "Your heart rate is ready. You can stop.");
});

test("when the two disagree both are rough, and the page says that this is why", async t => {
  const page = await visit(t);
  await page.clock.install();
  await start(page);
  await page.clock.fastForward(31_000);
  await readPos(page, [80, 81, 82]);
  await read(page, [70, 71, 72], { last: true });
  assert.deepEqual([await row(page, "pulse"), await row(page, "pos")], [["71", "PhysNet v3, rough"], ["81", "POS, rough"]]);
  assert.deepEqual(await says(page), ["A rough reading this time.", "The two methods disagree by 5 beats or more."]);
});

test("only a number that is sure is as dark as the words", async t => {
  const page = await visit(t), dark = () => page.evaluate(() => ["pulse", "pos"].map(row => {
    return getComputedStyle(document.querySelector(`.${row} b`)).color === getComputedStyle(document.body).color;
  }));
  await start(page);
  assert.deepEqual(await dark(), [false, false]);
  await read(page, [70, 71, 72]);
  await readPos(page, [70, 71, 72]);
  assert.deepEqual(await dark(), [false, false]);
  await read(page, [], { last: true });
  assert.deepEqual(await dark(), [true, true]);
  await readPos(page, [80, 81, 82]);
  assert.deepEqual(await dark(), [false, false]);
  await readPos(page, [50, 72, 110], { clarity: 0.3 });
  assert.deepEqual(await dark(), [true, false]);
});

test("the words under the picture say when the heart rate is ready", async t => {
  const page = await visit(t), later = "Breathing comes later.";
  await page.clock.install();
  await start(page);
  assert.deepEqual(await says(page), ["Keep your face in the red frame and hold still.", later]);
  await page.clock.fastForward(31_000);
  await read(page, [70, 71, 72]);
  assert.deepEqual(await says(page), ["Almost ready. Hold still.", later]); // a slow computer takes a little longer
  await read(page, [], { last: true });
  assert.deepEqual(await says(page), ["Your heart rate is ready. You can stop.", later]);
  await page.clock.fastForward(30_000);
  await button(page, "Measure again").waitFor();
  assert.deepEqual(await says(page), ["Done. The camera is off.", later]);
});

test("without a clear pulse the page says so and what helps, also once the camera is off", async t => {
  const page = await visit(t), helps = "The pulse is unclear. More light and less movement help.";
  await page.clock.install();
  await start(page);
  await page.clock.fastForward(31_000);
  await read(page, [120, 60, 95, 140], { clarity: 0.3, last: true });
  assert.deepEqual(await says(page), ["No number this time.", helps]);
  assert.equal(await page.locator(".pulse b").innerText(), "–");
  await page.clock.fastForward(30_000);
  await button(page, "Measure again").waitFor();
  assert.deepEqual(await says(page), ["No number this time. The camera is off.", helps]);
  await start(page);
  assert.equal((await says(page)).includes(helps), false);
});

test("a number that fewer than half of the readings support is marked as rough, also once the camera is off", async t => {
  const page = await visit(t), number = page.locator(".pulse b"), source = page.locator(".pulse small:visible");
  const helps = "The pulse is unclear. More light and less movement help.";
  await page.clock.install();
  await start(page);
  await page.clock.fastForward(31_000);
  await read(page, [70, 71, 72]);
  await read(page, [70, 70, 70, 70], { clarity: 0.2, last: true });
  assert.deepEqual([await number.innerText(), await source.innerText()], ["71", "PhysNet v3, rough"]);
  assert.deepEqual(await says(page), ["A rough reading this time.", helps]);
  await page.clock.fastForward(30_000);
  await button(page, "Measure again").waitFor();
  assert.deepEqual([await number.innerText(), await source.innerText()], ["71", "PhysNet v3, rough"]);
  assert.deepEqual(await says(page), ["A rough reading this time. The camera is off.", helps]);
});

test("until a face is found the minute waits; after 15 seconds the camera goes off and the page says what to do", async t => {
  const page = await visit(t, { face: null });
  await page.clock.install();
  await button(page, "Start the camera").click();
  await button(page, "Stop").waitFor();
  await page.clock.fastForward(10_000);
  assert.equal((await says(page))[0], "Getting ready. Look at the camera.");
  assert.equal(await cameraIsOn(page), true);
  await page.clock.fastForward(5_000);
  await page.getByRole("heading", { name: "No face found" }).waitFor();
  assert.equal(await cameraIsOn(page), false);
  assert.ok(await button(page, "Try again").isVisible());
});

for (const file of ["physnet-v3.onnx", "ort-wasm-simd-threaded.wasm", "face_landmarker.task", "vision_wasm_internal.wasm"]) {
  test(`when ${file} can't be loaded, the camera goes off and the page says so`, async t => {
    const page = await visit(t, { film: "empty-room" });
    await page.context().route(`**/${file}`, route => route.abort());
    await button(page, "Start the camera").click();
    await page.getByRole("heading", { name: "Something went wrong" }).waitFor();
    assert.equal(await cameraIsOn(page), false);
  });
}
