// The neural network inside the browser. It must answer as it does in the CRVSE project's Python app.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, visit } from "./visitor.js";

const { clip } = JSON.parse(readFileSync(new URL("app-answers.json", import.meta.url), "utf8"));

test("the network gives the pulse wave that the Python app gives for the same pictures", async t => {
  const page = await visit(t);
  const wave = await page.evaluate(async beat => {
    // 160 small pictures of a pattern whose colours rise and fall with the beat, painted as in app-answers.py.
    const pictures = new Uint8Array(160 * 72 * 72 * 3);
    let i = 0;
    for (const strength of beat) {
      for (let y = 0; y < 72; y++) {
        for (let x = 0; x < 72; x++) {
          for (let c = 0; c < 3; c++) pictures[i++] = 60 + 40 * c + (7 * x + 11 * y + 13 * c) % 64 + strength * [1, 3, 2][c];
        }
      }
    }
    const { inBackground } = await import(new URL("src/background.js", location));
    const network = inBackground("./network.js");
    const answer = () => new Promise((resolve, reject) => {
      network.onmessage = ({ data }) => resolve(data);
      network.onerror = ({ message }) => reject(new Error(message));
    });
    await answer(); // it has loaded
    network.postMessage(pictures);
    return [...await answer()];
  }, clip.beat);
  const size = Math.max(...clip.wave) - Math.min(...clip.wave);
  assert.equal(wave.length, 160);
  clip.wave.forEach((value, i) => {
    assert.ok(Math.abs(wave[i] - value) < 1e-5 * size, `value ${i}: ${wave[i]}, the app says ${value}`);
  });
});
