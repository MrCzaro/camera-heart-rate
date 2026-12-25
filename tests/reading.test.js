// One reading, without a browser: when it ends, and that the camera is off afterwards, whatever happened.
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { takeReading } from "../src/reading.js";

/** A stand-in camera that remembers whether it is on. */
function standInCamera() {
  const gone = new AbortController();
  return { on: true, lost: gone.signal, close() { this.on = false; }, unplug: reason => gone.abort(reason) };
}

/** Starts a reading with a clock that the test moves by hand. */
async function begin(t, { camera = standInCamera(), openCamera = async () => camera } = {}) {
  mock.timers.enable({ apis: ["setInterval", "Date"] });
  t.after(() => mock.timers.reset());
  const stop = new AbortController(), seen = [];
  const reading = takeReading({ openCamera, stop: stop.signal, onProgress: seconds => seen.push(seconds) });
  const outcome = reading.then(() => "finished", reason => reason);
  await settle();
  const pass = seconds => mock.timers.tick(seconds * 1000);
  return { camera, seen, outcome, pass, stop: reason => stop.abort(reason) };
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test("the camera goes off by itself after a minute", async t => {
  const { camera, outcome, pass } = await begin(t);
  pass(59);
  await settle();
  assert.equal(camera.on, true);
  pass(1);
  assert.equal(await outcome, "finished");
  assert.equal(camera.on, false);
});

test("Stop turns the camera off at once", async t => {
  const { camera, seen, outcome, stop, pass } = await begin(t);
  pass(10);
  stop("stopped");
  assert.equal(await outcome, "stopped");
  assert.equal(camera.on, false);
  const before = seen.length;
  pass(60);
  assert.equal(seen.length, before); // and nothing goes on counting behind the page
});

test("a camera that comes on only after Stop is turned off at once", async t => {
  const camera = standInCamera();
  let allow;
  const openCamera = () => new Promise(resolve => { allow = () => resolve(camera); });
  const { outcome, stop } = await begin(t, { openCamera });
  stop("stopped");
  allow();
  assert.equal(await outcome, "stopped");
  assert.equal(camera.on, false);
});

test("a camera that goes away in the middle ends the reading and says why", async t => {
  const { camera, outcome, pass } = await begin(t);
  pass(20);
  camera.unplug("unplugged");
  assert.equal(await outcome, "unplugged");
  assert.equal(camera.on, false);
});

test("a camera that never comes on ends the reading with its own reason", async t => {
  const { seen, outcome, pass } = await begin(t, { openCamera: async () => { throw "refused"; } });
  assert.equal(await outcome, "refused");
  pass(60);
  assert.deepEqual(seen, []);
});

test("progress runs from 0 to 60 seconds and never past the end", async t => {
  const { seen, pass } = await begin(t);
  pass(30);
  assert.equal(seen.at(-1), 30);
  mock.timers.setTime(Date.now() + 500_000); // the laptop slept for a while
  pass(0.1);
  assert.equal(seen.at(-1), 60);
});
