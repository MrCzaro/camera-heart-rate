// One reading, without a browser: what it shows when, when it ends, and that the camera is off afterwards, whatever
// happened. The camera and the background work are stand-ins, and the test moves the clock.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";
import { Problem } from "../src/problem.js";
import { takeReading } from "../src/reading.js";

/** A stand-in camera that remembers whether it is on. */
function standInCamera() {
  const gone = new AbortController();
  return { on: true, lost: gone.signal, close() { this.on = false; }, unplug: reason => gone.abort(reason) };
}

/** Stands in for the work in the background: the test says what it loads, finds and reads. */
function standInPulse() {
  const loading = Promise.withResolvers(), broken = new AbortController();
  return {
    at_work: true, loaded: loading.promise, lost: broken.signal,
    load: loading.resolve, fail: reason => broken.abort(reason),
    watch(pictures, seconds, hear) { Object.assign(this, hear, { asked: seconds }); },
    close() { this.at_work = false; },
  };
}

/** Starts a reading with a clock that the test moves by hand. */
async function begin(t, { camera = standInCamera(), openCamera = async () => camera, ...kind } = {}) {
  mock.timers.enable({ apis: ["setInterval", "Date"] });
  t.after(() => mock.timers.reset());
  const stop = new AbortController(), seen = [], pulse = standInPulse();
  const reading = takeReading({
    openCamera, openPulse: () => pulse, stop: stop.signal, onChange: now => seen.push({ ...now }), ...kind,
  });
  const outcome = reading.then(() => "finished", reason => reason);
  await settle();
  const pass = seconds => mock.timers.tick(seconds * 1000);
  return { camera, pulse, seen, outcome, pass, stop: reason => stop.abort(reason) };
}

/** Starts a reading and goes on to where the face has been found, so that the minute begins. */
async function beginMinute(t, kind) {
  const reading = await begin(t, kind);
  reading.pulse.load();
  await settle();
  reading.pulse.onFace({ face: [0.3, 0.2, 0.7, 0.6], chest: 0.7 });
  return reading;
}

const settle = () => new Promise(resolve => setImmediate(resolve));

const fine = { refused: false, why: null }; // the verdict of a check that has found nothing
const breaths = rate => ({ ...fine, rate, clear: true, last: true }); // what the background says of them after a minute

test("the camera goes off by itself when the minute is over and both numbers are there", async t => {
  const { camera, pulse, outcome, pass } = await beginMinute(t);
  pass(31);
  pulse.onLast();
  pass(29);
  await settle();
  assert.equal(camera.on, true);
  pulse.onBreath(breaths(15));
  assert.equal(await outcome, "finished");
  assert.deepEqual([camera.on, pulse.at_work], [false, false]);
});

const unknown = { rate: null, rough: false, final: false };
const nothing = { heartRate: unknown, pos: unknown, breathing: unknown, why: [] }; // is known yet

test("the minute begins when the face has been found", async t => {
  const { pulse, seen, pass } = await begin(t);
  assert.equal(seen.at(-1).phase, "getting-ready");
  pass(40); // a slow connection
  pulse.load();
  await settle();
  pass(5);
  assert.deepEqual(seen.at(-1), { ...nothing, phase: "getting-ready", seconds: 0, face: null, chest: null });
  const places = { face: [0.3, 0.2, 0.7, 0.6], chest: 0.7 };
  pulse.onFace(places);
  pass(5);
  assert.deepEqual(seen.at(-1), { ...nothing, phase: "heart-rate", seconds: 5, ...places });
});

test("on a slow connection the page says so after three seconds, until all is there", async t => {
  const { pulse, seen, pass } = await begin(t);
  pass(2.9);
  assert.deepEqual(seen.at(-1).why, []);
  pass(0.1);
  assert.deepEqual([seen.at(-1).phase, seen.at(-1).why], ["getting-ready", ["loading"]]);
  pulse.load();
  await settle();
  assert.deepEqual(seen.at(-1).why, []);
});

test("Stop turns the camera off at once", async t => {
  const { camera, pulse, seen, outcome, stop, pass } = await beginMinute(t);
  pass(10);
  stop("stopped");
  assert.equal(await outcome, "stopped");
  assert.deepEqual([camera.on, pulse.at_work], [false, false]);
  const before = seen.length;
  pass(60);
  assert.equal(seen.length, before); // and nothing goes on counting behind the page
});

test("a camera that comes on only after Stop is turned off at once", async t => {
  const camera = standInCamera();
  let allow;
  const openCamera = () => new Promise(resolve => { allow = () => resolve(camera); });
  const { pulse, outcome, stop } = await begin(t, { openCamera });
  stop("stopped");
  allow();
  assert.equal(await outcome, "stopped");
  assert.deepEqual([camera.on, pulse.at_work], [false, false]);
});

test("a camera that goes away in the middle ends the reading and says why", async t => {
  const { camera, outcome, pass } = await beginMinute(t);
  pass(20);
  camera.unplug("unplugged");
  assert.equal(await outcome, "unplugged");
  assert.equal(camera.on, false);
});

test("a camera that never comes on ends the reading with its own reason", async t => {
  const { pulse, seen, outcome, pass } = await begin(t, { openCamera: async () => { throw "refused"; } });
  assert.equal(await outcome, "refused");
  assert.equal(pulse.at_work, false);
  pass(60);
  assert.deepEqual(seen, []);
});

test("progress runs from 0 to 60 seconds and never past the end", async t => {
  const { seen, pass } = await beginMinute(t);
  pass(29.9);
  assert.deepEqual([seen.at(-1).seconds, seen.at(-1).phase], [29.9, "heart-rate"]);
  pass(0.1);
  assert.deepEqual([seen.at(-1).seconds, seen.at(-1).phase], [30, "breathing"]);
  mock.timers.setTime(Date.now() + 500_000); // the laptop slept for a while
  pass(0.1);
  assert.equal(seen.at(-1).seconds, 60);
});

test("without a face the reading gives up after 15 seconds and says so", async t => {
  const { camera, pulse, outcome, pass } = await begin(t);
  pass(30); // loading takes its time, and that does not count
  pulse.load();
  await settle();
  pass(14.9);
  await settle();
  assert.equal(camera.on, true);
  pass(0.1);
  assert.equal((await outcome).why, "faceless");
  assert.equal(camera.on, false);
});

test("a face that is there but does not fit is told so, and after 15 seconds that is why the reading ends", async t => {
  const close = await begin(t);
  close.pulse.load();
  await settle();
  pulseWaits(close, "close");
  close.pass(15);
  assert.equal((await close.outcome).why, "close");
  mock.timers.reset();
  const gone = await begin(t);
  gone.pulse.load();
  await settle();
  pulseWaits(gone, "close");
  pulseWaits(gone, null); // it went out of the picture
  gone.pass(15);
  assert.equal((await gone.outcome).why, "faceless");
  mock.timers.reset();
  const right = await begin(t);
  right.pulse.load();
  await settle();
  pulseWaits(right, "close");
  right.pulse.onFace({ face: [0.3, 0.2, 0.7, 0.6], chest: null });
  assert.deepEqual(right.seen.at(-1).why, []);

  function pulseWaits({ pulse, seen }, why) {
    pulse.onWait(why);
    assert.deepEqual([seen.at(-1).phase, seen.at(-1).why], ["getting-ready", why ? [why] : []]);
  }
});

test("when something fails to load, or breaks later, the reading ends and says so", async t => {
  const loading = await begin(t);
  loading.pulse.fail("not loaded");
  assert.equal(await loading.outcome, "not loaded");
  assert.equal(loading.camera.on, false);
  mock.timers.reset();
  const later = await beginMinute(t);
  later.pass(20);
  later.pulse.fail("broken");
  assert.equal(await later.outcome, "broken");
  assert.equal(later.camera.on, false);
});

const clear = rate => ({ rate, clarity: 0.9 }), unclear = rate => ({ rate, clarity: 0.3 });

test("work that can't even begin in the background ends the reading, and the page learns what happened", async t => {
  const { camera, pulse, outcome } = await begin(t), fault = new Error("this can't be sent");
  pulse.watch = () => { throw fault; };
  pulse.load();
  const problem = await outcome;
  assert.deepEqual([problem.why, problem.cause, camera.on, pulse.at_work], ["failed", fault, false, false]);
});

test("a heart rate appears with the third clear reading, moves with the next ones and is final after the last", async t => {
  const { pulse, seen, pass } = await beginMinute(t);
  const shown = () => [seen.at(-1).heartRate.rate, seen.at(-1).heartRate.final];
  pass(8);
  pulse.onReading(clear(71));
  pulse.onReading(clear(73));
  assert.deepEqual(shown(), [null, false]);
  pulse.onReading(clear(72));
  assert.deepEqual(shown(), [72, false]);
  pass(5);
  pulse.onReading(clear(73));
  assert.deepEqual(shown(), [72.5, false]);
  pass(20);
  assert.deepEqual(shown(), [72.5, false]); // a slow computer is still at work on the last stretch
  pulse.onReading(clear(73));
  pulse.onLast();
  assert.deepEqual(shown(), [73, true]);
  pass(20);
  assert.deepEqual(shown(), [73, true]);
});

/** What the reading says of a number now: the rate, or none, with a word if it is rough, and all the reasons it gives. */
const said = ({ seen }, which = "heartRate") => {
  const { [which]: { rate, rough, final }, why } = seen.at(-1);
  return [rate ?? "none", rough ? "rough" : "", why.join(" and ") || null, final ? "final" : "so far"];
};

test("without enough clear readings there is no heart rate at the end, because the pulse is unclear", async t => {
  const reading = await beginMinute(t), { pulse, outcome, pass } = reading;
  for (const one of [clear(71), unclear(120), clear(73), unclear(50)]) pulse.onReading(one);
  assert.deepEqual(said(reading), ["none", "", "unclear", "so far"]); // while it lasts the visitor can still do something
  pulse.onLast();
  assert.deepEqual(said(reading), ["none", "", "unclear", "final"]);
  pass(60);
  pulse.onBreath(breaths(15));
  assert.equal(await outcome, "finished");
});

test("a heart rate that too few readings support is rough, because the pulse is unclear", async t => {
  const reading = await beginMinute(t), { pulse } = reading;
  for (const one of [clear(71), clear(72), clear(73), unclear(70), unclear(74), unclear(72)]) pulse.onReading(one);
  assert.deepEqual(said(reading), [72, "", null, "so far"]);
  pulse.onReading(unclear(73));
  assert.deepEqual(said(reading), [72, "rough", "unclear", "so far"]);
});

const skipped = { rate: null, clarity: 0, skipped: true }; // the device had no time for this stretch

test("a device too slow for three readings gives no heart rate, and that is the reason, but only at the end", async t => {
  const reading = await beginMinute(t), { pulse } = reading;
  for (const one of [clear(71), skipped, skipped, clear(73), skipped]) pulse.onReading(one);
  assert.deepEqual(said(reading), ["none", "", null, "so far"]);
  pulse.onLast();
  assert.deepEqual(said(reading), ["none", "", "device", "final"]);
});

test("a heart rate is rough when the device had time for fewer than half of the stretches, and that is the reason", async t => {
  const reading = await beginMinute(t), { pulse } = reading;
  for (const one of [clear(71), skipped, clear(72), skipped, skipped, clear(73)]) pulse.onReading(one);
  assert.deepEqual(said(reading), [72, "", null, "so far"]);
  pulse.onReading(skipped);
  assert.deepEqual(said(reading), [72, "rough", "device", "so far"]);
});

test("the device is not the reason when the stretches it had time for were unclear", async t => {
  const reading = await beginMinute(t), { pulse } = reading;
  for (const one of [clear(71), skipped, unclear(120), skipped, unclear(50), skipped]) pulse.onReading(one);
  assert.deepEqual(said(reading), ["none", "", "unclear", "so far"]);
});

test("a check that refuses the reading takes the number away, and gives it back once it passes again", async t => {
  const reading = await beginMinute(t), { pulse, camera, pass } = reading;
  pulse.onCheck({ refused: true, why: "moving" }); // before the first number
  assert.deepEqual(said(reading), ["none", "", "moving", "so far"]);
  for (const rate of [70, 71, 72]) pulse.onReading(clear(rate));
  assert.deepEqual(said(reading), ["none", "", "moving", "so far"]);
  pulse.onCheck({ refused: false, why: null });
  assert.deepEqual(said(reading), [71, "", null, "so far"]);
  pulse.onCheck({ refused: true, why: "slow" });
  pulse.onLast();
  assert.deepEqual(said(reading), ["none", "", "slow", "final"]);
  pass(59);
  await settle();
  assert.equal(camera.on, true); // breathing may still work
});

test("a check that only warns makes the number rough and says why, before anything the pulse itself could say", async t => {
  const reading = await beginMinute(t), { pulse } = reading;
  for (const rate of [70, 71, 72]) pulse.onReading(clear(rate));
  pulse.onCheck({ refused: false, why: "second" });
  assert.deepEqual(said(reading), [71, "rough", "second", "so far"]);
  for (let i = 0; i < 4; i++) pulse.onReading(unclear(71));
  assert.deepEqual(said(reading), [71, "rough", "second", "so far"]);
});

test("without a number the reason is what took it away, not something that would only have made it rough", async t => {
  const reading = await beginMinute(t), { pulse } = reading;
  pulse.onCheck({ refused: false, why: "second" });
  assert.deepEqual(said(reading), ["none", "", "second", "so far"]); // too early for a number
  for (const one of [clear(71), unclear(120)]) pulse.onReading(one);
  assert.deepEqual(said(reading), ["none", "", "second", "so far"]);
  pulse.onReading(unclear(50));
  assert.deepEqual(said(reading), ["none", "", "unclear", "so far"]);
  pulse.onLast();
  assert.deepEqual(said(reading), ["none", "", "unclear", "final"]);
});

/** What the reading says of both numbers now, and the reason why they are rough or missing. */
function both({ seen }) {
  const { heartRate, pos, why } = seen.at(-1), word = ({ rate, rough }) => rate ? `${rate}${rough ? " rough" : ""}` : "none";
  return [word(heartRate), word(pos), why[0] ?? null];
}

test("POS gets a number of its own, by the same rules, from everything it has read so far", async t => {
  const reading = await beginMinute(t), { pulse } = reading;
  pulse.onPos([clear(72), clear(74), clear(73)]);
  assert.deepEqual(both(reading), ["none", "none", null]); // it waits until there is something to compare it with
  for (const rate of [70, 71, 72]) pulse.onReading(clear(rate));
  assert.deepEqual(both(reading), ["71", "73", null]);
  pulse.onPos([clear(72), clear(74)]);
  assert.deepEqual(both(reading), ["71", "none", null]);
  pulse.onPos([clear(72), clear(74), clear(73), ...Array(4).fill(unclear(73))]);
  assert.deepEqual(both(reading), ["71", "73 rough", null]);
  pulse.onPos([clear(72), unclear(74), unclear(73)]);
  assert.deepEqual(both(reading), ["71", "none", null]);
  assert.equal(reading.seen.at(-1).pos.final, false);
});

test("the checks are about both numbers", async t => {
  const reading = await beginMinute(t), { pulse } = reading;
  for (const rate of [70, 71, 72]) pulse.onReading(clear(rate));
  pulse.onPos([clear(72), clear(72), clear(72)]);
  pulse.onCheck({ refused: false, why: "second" });
  assert.deepEqual(both(reading), ["71 rough", "72 rough", "second"]);
  pulse.onCheck({ refused: true, why: "slow" });
  assert.deepEqual(both(reading), ["none", "none", "slow"]);
  pulse.onLast();
  assert.deepEqual(both(reading), ["none", "none", "slow"]);
});

test("a device too slow for the network does not spoil POS", async t => {
  const reading = await beginMinute(t), { pulse } = reading;
  for (const one of [clear(71), skipped, clear(72), skipped, skipped, clear(73), skipped]) pulse.onReading(one);
  pulse.onPos(Array(8).fill(clear(74)));
  assert.deepEqual(both(reading), ["72 rough", "74", "device"]);
});

test("if the two are further apart than the Python app allows, both are rough, and that is the reason", async t => {
  const { agree_within: most } = JSON.parse(readFileSync(new URL("app-answers.json", import.meta.url), "utf8"));
  const reading = await beginMinute(t), { pulse } = reading, pos = rate => pulse.onPos(Array(3).fill(clear(rate)));
  for (let i = 0; i < 3; i++) pulse.onReading(clear(70));
  for (const side of [-1, 1]) {
    pos(70 + side * most);
    assert.deepEqual(both(reading), ["70", `${70 + side * most}`, null]);
    pos(70 + side * (most + 0.1));
    assert.deepEqual(both(reading), ["70 rough", `${70 + side * (most + 0.1)} rough`, "apart"]);
  }
  pulse.onCheck({ refused: false, why: "second" }); // any other reason comes first: it says what helps
  assert.deepEqual(both(reading), ["70 rough", "75.1 rough", "second"]);
  pulse.onCheck({ refused: false, why: null });
  for (let i = 0; i < 4; i++) pulse.onReading(unclear(70));
  assert.deepEqual(both(reading), ["70 rough", "75.1 rough", "unclear"]);
});

test("a POS that is itself unsure does not put the first number in doubt", async t => {
  const reading = await beginMinute(t), { pulse } = reading;
  for (let i = 0; i < 3; i++) pulse.onReading(clear(70));
  pulse.onPos([...Array(3).fill(clear(90)), ...Array(4).fill(unclear(90))]);
  assert.deepEqual(both(reading), ["70", "90 rough", null]);
});

test("without a first number there is none from POS either: it is only there to compare", async t => {
  const reading = await beginMinute(t), { pulse } = reading;
  for (let i = 0; i < 3; i++) pulse.onReading(unclear(70));
  pulse.onPos(Array(3).fill(clear(72)));
  pulse.onLast();
  assert.deepEqual(both(reading), ["none", "none", "unclear"]);
});

test("Stop keeps a heart rate that is already there; before that it only ends the reading", async t => {
  const early = await beginMinute(t);
  early.pulse.onReading(clear(70));
  early.stop("stopped");
  assert.equal(await early.outcome, "stopped");
  mock.timers.reset();
  const later = await beginMinute(t);
  for (const rate of [70, 71, 72]) later.pulse.onReading(clear(rate));
  later.stop("stopped");
  assert.equal(await later.outcome, "finished");
  assert.deepEqual([said(later), later.camera.on], [[71, "", "early", "so far"], false]);
});

test("a problem before the heart rate is final ends the reading and says why; after that the heart rate stays", async t => {
  const early = await beginMinute(t);
  for (const rate of [70, 71, 72]) early.pulse.onReading(clear(rate));
  early.camera.unplug(new Problem("lost"));
  assert.equal((await early.outcome).why, "lost");
  mock.timers.reset();
  const later = await beginMinute(t);
  for (const rate of [70, 71, 72]) later.pulse.onReading(clear(rate));
  later.pulse.onLast();
  later.camera.unplug(new Problem("lost"));
  assert.equal(await later.outcome, "finished");
});

test("breathing is a number of its own, and there is none before the minute is over", async t => {
  const reading = await beginMinute(t), { pulse, outcome, pass } = reading, breathing = () => said(reading, "breathing");
  for (const rate of [70, 71, 72]) pulse.onReading(clear(rate));
  pulse.onLast();
  pass(58);
  pulse.onBreath(fine);
  assert.deepEqual(breathing(), ["none", "", null, "so far"]);
  pass(2);
  pulse.onBreath(breaths(14.8));
  assert.deepEqual(breathing(), [14.8, "", null, "final"]);
  assert.deepEqual(said(reading), [71, "", null, "final"]);
  assert.equal(await outcome, "finished");
});

test("without a clear rhythm there is no breathing number, and the heart rate is none the worse", async t => {
  const reading = await beginMinute(t), { pulse, outcome } = reading;
  for (const rate of [70, 71, 72]) pulse.onReading(clear(rate));
  pulse.onLast();
  pulse.onBreath({ ...breaths(24.3), clear: false });
  assert.deepEqual(said(reading, "breathing"), ["none", "", "still", "final"]);
  assert.deepEqual(said(reading), [71, "", "still", "final"]);
  assert.equal(await outcome, "finished");
});

test("the checks of breathing make its number rough, or take it away, and say why, but leave the heart rate alone", async t => {
  const reading = await beginMinute(t), { pulse } = reading, breathing = () => said(reading, "breathing");
  for (const rate of [70, 71, 72]) pulse.onReading(clear(rate));
  pulse.onLast();
  pulse.onBreath({ refused: true, why: "moving" }); // it may still settle
  assert.deepEqual(breathing(), ["none", "", "moving", "so far"]);
  pulse.onBreath(fine);
  assert.deepEqual(breathing(), ["none", "", null, "so far"]);
  pulse.onBreath({ refused: false, why: "second" });
  assert.deepEqual(breathing(), ["none", "", "second", "so far"]);
  pulse.onBreath({ ...breaths(15), why: "second" });
  assert.deepEqual(breathing(), [15, "rough", "second", "final"]);
  assert.deepEqual(said(reading), [71, "", "second", "final"]);
  mock.timers.reset();
  const refused = await beginMinute(t);
  refused.pulse.onBreath({ ...breaths(15), refused: true, why: "moving" });
  assert.deepEqual(said(refused, "breathing"), ["none", "", "moving", "final"]);
});

test("the heart rate and breathing each give their reason; one that both have is given once", async t => {
  const { pulse, seen } = await beginMinute(t);
  pulse.onCheck({ refused: false, why: "upright" });
  pulse.onBreath({ refused: true, why: "chest" });
  assert.deepEqual(seen.at(-1).why, ["upright", "chest"]);
  pulse.onCheck({ refused: true, why: "slow" });
  pulse.onBreath({ refused: true, why: "slow" });
  assert.deepEqual(seen.at(-1).why, ["slow"]);
});

test("breathing that can't be read does not keep anyone waiting: the reading ends once the heart rate is there", async t => {
  const reading = await beginMinute(t), { pulse, camera, outcome, pass } = reading;
  for (const rate of [70, 71, 72]) pulse.onReading(clear(rate));
  pass(30);
  pulse.onBreath({ refused: true, why: "chest", last: true });
  await settle();
  assert.equal(camera.on, true); // the network is still at work
  pulse.onLast();
  assert.equal(await outcome, "finished");
  assert.deepEqual([said(reading), camera.on], [[71, "", "chest", "final"], false]);
});

test("whoever stops after the heart rate, or goes away, keeps it, and learns that breathing takes the whole minute", async t => {
  for (const why of ["stopped", "left", "lost"]) {
    const reading = await beginMinute(t), { pulse, outcome, pass, stop } = reading;
    for (const rate of [70, 71, 72]) pulse.onReading(clear(rate));
    pulse.onLast();
    pass(45);
    stop(why === "stopped" ? why : new Problem(why));
    assert.equal(await outcome, "finished");
    assert.deepEqual(said(reading, "breathing"), ["none", "", "early", "final"], why);
    assert.deepEqual(said(reading), [71, "", "early", "final"], why);
    mock.timers.reset();
  }
});

test("if something else had already spoiled breathing by then, that is the reason", async t => {
  const chest = await beginMinute(t);
  for (const rate of [70, 71, 72]) chest.pulse.onReading(clear(rate));
  chest.pulse.onBreath({ refused: true, why: "chest" });
  chest.stop("stopped");
  assert.equal(await chest.outcome, "finished");
  assert.deepEqual(said(chest, "breathing"), ["none", "", "chest", "final"]);
  mock.timers.reset();
  const away = await beginMinute(t);
  for (const rate of [70, 71, 72]) away.pulse.onReading(clear(rate));
  away.pulse.onLast();
  away.pulse.fail(new Problem("away"));
  assert.equal(await away.outcome, "finished");
  assert.deepEqual(said(away, "breathing"), ["none", "", "away", "final"]);
});

test("a device that is still not done ten seconds after the minute gets no more time", async t => {
  const reading = await beginMinute(t), { pulse, camera, outcome, pass } = reading;
  for (const rate of [70, 71, 72]) pulse.onReading(clear(rate));
  pass(69.9);
  await settle();
  assert.equal(camera.on, true);
  pass(0.1);
  assert.equal(await outcome, "finished");
  assert.deepEqual(said(reading), [71, "", "device", "final"]);
  assert.deepEqual(said(reading, "breathing"), ["none", "", "device", "final"]);
});

test("once a reading is over nothing changes it any more, whatever still comes from the background", async t => {
  const { pulse, seen, outcome, pass } = await beginMinute(t);
  for (let i = 0; i < 3; i++) pulse.onReading({ rate: 72, clarity: 0.9 });
  pass(31);
  pulse.onLast();
  pass(29);
  pulse.onBreath(breaths(15));
  assert.equal(await outcome, "finished");
  const before = seen.length;
  pulse.fail(new Problem("failed"));
  pulse.onReading({ rate: 90, clarity: 0.9 });
  assert.equal(seen.length, before);
});

const other = { breathing: false, faceWithin: 30 }; // somebody else, in front of a phone that the visitor holds

test("a reading of the heart rate alone takes 30 seconds, and says nothing of breathing", async t => {
  const { camera, pulse, seen, outcome, pass } = await beginMinute(t, other);
  assert.deepEqual(pulse.asked, { heartRate: 30, breathing: null });
  for (const rate of [70, 71, 72]) pulse.onReading(clear(rate));
  pass(31);
  assert.deepEqual([seen.at(-1).phase, seen.at(-1).seconds, camera.on], ["heart-rate", 30, true]); // the last stretch is still read
  pulse.onLast();
  assert.equal(await outcome, "finished");
  assert.deepEqual([seen.at(-1).heartRate, seen.at(-1).why, camera.on], [{ rate: 71, rough: false, final: true }, [], false]);
  assert.ok(seen.every(({ breathing }) => breathing === null));
});

test("it also ends on a device that never gets done, ten seconds after the 30, and with Stop, which keeps what is there", async t => {
  const stuck = await beginMinute(t, other);
  stuck.pass(39.9);
  await settle();
  assert.equal(stuck.camera.on, true);
  stuck.pass(0.1);
  assert.equal(await stuck.outcome, "finished");
  assert.deepEqual(said(stuck), ["none", "", "device", "final"]);
  mock.timers.reset();
  const stopped = await beginMinute(t, other);
  for (const rate of [70, 71, 72]) stopped.pulse.onReading(clear(rate));
  stopped.stop("stopped");
  assert.equal(await stopped.outcome, "finished");
  assert.deepEqual(said(stopped), [71, "", null, "so far"]);
});

test("whoever starts the camera on the back of a phone has 30 seconds to bring a face in front of it", async t => {
  const { camera, pulse, outcome, pass } = await begin(t, other);
  pulse.load();
  await settle();
  pass(29.9);
  await settle();
  assert.equal(camera.on, true);
  pass(0.1);
  assert.equal((await outcome).why, "faceless");
});
