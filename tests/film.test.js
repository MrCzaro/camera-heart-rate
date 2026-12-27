// Readings as a visitor takes them. In front of the test camera runs a film of a drawn face whose colour rises and falls
// with a known pulse; the real face finder and the real network read it. This takes as long as a real reading.
import assert from "node:assert/strict";
import { describe } from "node:test";
import { address, button, frame, says, start, test, tops, visit, workers } from "./visitor.js";

describe("a film in front of the camera", { concurrency: 3 }, () => {
  test("a pulse of 72 gives 72 after 30 seconds, and nothing is sent, stored or left running", async t => {
    const page = await visit(t, { film: "pulse-72" }), asked = [], errors = [];
    page.on("request", request => asked.push(`${request.method()} ${request.url()}`));
    page.on("pageerror", error => errors.push(error.message));
    await start(page);
    const loaded = asked.splice(0);
    assert.ok(loaded.includes(`GET ${address}model/physnet-v3.onnx`)); // so the test hears the background work too
    const own = [`GET ${address}`, `GET blob:${new URL(address).origin}/`]; // the second are the workers, which are made inside the page
    assert.deepEqual(loaded.filter(request => request.includes("?") || !own.some(start => request.startsWith(start))), []);
    const film = await played(page);
    await page.locator(".pulse b:is(.final, .rough, .missing)").waitFor({ timeout: 50_000 }); // when busy a bit later
    const share = await film();
    assertShows(await number(page, ".pulse"), 72, share);
    assertShows(await number(page, ".pos"), 72, share);
    const said = await says(page), busy = "This device can't keep up. Close other apps."; // other tests are at work as well
    assert.ok(said.includes("Your heart rate is ready. You can stop.") || said.includes(busy), `${said}`);
    await button(page, "Stop").click();
    await button(page, "Measure again").waitFor(); // on a busy computer the number may be a rough one
    assert.deepEqual([asked, errors], [[], []]);
    await workers(page, 0);
    assert.deepEqual(await page.evaluate(async () => ({
      cookies: document.cookie,
      local: localStorage.length,
      session: sessionStorage.length,
      databases: (await indexedDB.databases()).length,
      caches: (await caches.keys()).length,
      workers: (await navigator.serviceWorker.getRegistrations()).length,
    })), { cookies: "", local: 0, session: 0, databases: 0, caches: 0, workers: 0 });
  });

  test("a pulse of 100 gives 100 after about 12 seconds, and Stop keeps it", async t => {
    const page = await visit(t, { film: "pulse-100", reducedMotion: "reduce" });
    await start(page);
    const [left, top, right, bottom] = await frame(page); // the Python app finds the face at 0.209, 0.220, 0.792, 0.802
    for (const [mine, app] of [[1 - right, 0.209], [top, 0.22], [1 - left, 0.792], [bottom, 0.802]]) {
      assert.ok(Math.abs(mine - app) < 0.015, `the red frame is at ${[left, top, right, bottom]}`);
    }
    const film = await played(page);
    await page.locator(".pulse b:is(.so-far, .final, .rough, .missing)").waitFor({ timeout: 60_000 }); // when busy later
    const share = await film();
    assertShows(await number(page, ".pulse"), 100, share);
    assertShows(await number(page, ".pos"), 100, share);
    await button(page, "Stop").click();
    await button(page, "Measure again").waitFor(); // on a busy computer the number may be a rough one
    assertShows(await number(page, ".pulse"), 100, share);
    assertShows(await number(page, ".pos"), 100, share);
    // With less movement asked for, the lines now show the last seconds of both waves: the same beats, one below the other.
    const [network, formula] = [await tops(page, "pulse"), await tops(page, "pos")];
    const apart = network.map(ago => Math.min(...formula.map(other => Math.abs(other - ago))));
    assert.ok(network.length > 1 && Math.max(...apart) < 0.15, `the network's beats ${network}, those of POS ${formula}`);
  });

  test("an empty room gives no number: the page says that it finds no face", async t => {
    const page = await visit(t, { film: "empty-room" });
    await button(page, "Start the camera").click();
    await page.getByRole("heading", { name: "No face found" }).waitFor({ timeout: 60_000 });
    await workers(page, 0);
  });
});

/**
 * Gives a function that says how fast the film has run since: 1 is its own pace, 30 pictures a second. A busy computer
 * plays it more slowly, and the pulse in it is then slower too.
 */
async function played(page) {
  const now = () => page.evaluate(() => [window.tracks.at(-1).stats.totalFrames, performance.now() / 1000]);
  const [pictures, seconds] = await now();
  return async () => {
    const [morePictures, moreSeconds] = await now();
    return (morePictures - pictures) / (moreSeconds - seconds) / 30;
  };
}

const number = async (page, row) => +await page.locator(`${row} b`).innerText();

/** The page shows the pulse of the film, give or take one beat; if the film ran slowly, it may show less, as much less. */
function assertShows(number, pulse, pace) {
  const slowest = pulse * Math.min(pace, 1) - 1;
  assert.ok(number >= slowest && number <= pulse + 1, `${number}, not ${pulse}, at ${pace.toFixed(3)} of the film's pace`);
}
