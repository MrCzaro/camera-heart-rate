// The server that shows the page on your own computer or, for trying a phone, to everybody in the same Wi-Fi.
import assert from "node:assert/strict";
import { get } from "node:http";
import { test } from "node:test";
import { serve } from "../tools/serve.js";

test("it hands out what the page consists of, and nothing else that is on the computer", async t => {
  const server = await serve(0);
  t.after(() => server.close());
  /** Asks for a path just as it is written: fetch would tidy it up first. */
  const answer = path => new Promise((resolve, reject) => {
    get({ port: server.address().port, path, agent: false }, response => resolve(response.resume().statusCode)).on("error", reject);
  });
  for (const path of ["/", "/index.html", "/style.css", "/src/page.js", "/model/physnet-v3.onnx"]) {
    assert.equal(await answer(path), 200, path);
  }
  for (const path of [
    "/package.json", "/.git/HEAD", "/src/../.git/HEAD", "/src/%2e%2e/.git/HEAD", "/src%5c..%5c.git%5cHEAD", "/GIT~1/HEAD",
    "/../package.json", "/src/..%2f..%2fpackage.json", "/src/nothing.js", "/src",
  ]) {
    assert.equal(await answer(path), 404, path);
  }
});
