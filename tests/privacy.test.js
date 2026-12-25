// What the page promises: the video stays on the visitor's device and is never saved.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { address, start, test, visit } from "./visitor.js";

test("nothing leaves the visitor's device during a whole reading, and nothing is stored on it", async t => {
  const parts = ["language", "page", "camera", "lines", "reading"].map(name => `src/${name}.js`);
  const own = ["", "style.css", "icon.svg", ...parts].map(file => `GET ${address}${file}`);
  const page = await visit(t), asked = [];
  page.on("request", request => asked.push(`${request.method()} ${request.url()}`));
  await page.reload();
  await page.clock.install();
  await start(page);
  await page.clock.fastForward(60_000);
  await page.getByText("Done. The camera is off.").waitFor();
  assert.deepEqual(asked.filter(request => !own.includes(request)), []);
  assert.deepEqual(await page.evaluate(async () => ({
    cookies: document.cookie,
    local: localStorage.length,
    session: sessionStorage.length,
    databases: (await indexedDB.databases()).length,
    caches: (await caches.keys()).length,
    workers: (await navigator.serviceWorker.getRegistrations()).length,
  })), { cookies: "", local: 0, session: 0, databases: 0, caches: 0, workers: 0 });
});

test("the browser itself stops the page from sending or loading anything beyond its own files", async t => {
  const reached = [], elsewhere = createServer((request, response) => {
    reached.push(`${request.method} ${request.url}`);
    response.end();
  });
  await new Promise(resolve => elsewhere.listen(0, "127.0.0.1", resolve));
  t.after(() => elsewhere.close());
  const page = await visit(t);
  await page.evaluate(there => { // four ways a page could send a picture away
    window.stopped = [];
    addEventListener("securitypolicyviolation", event => window.stopped.push(event.effectiveDirective));
    fetch(`${there}fetch`, { method: "POST", body: "a face", mode: "no-cors" }).catch(() => {});
    navigator.sendBeacon(`${there}beacon`, "a face");
    new Image().src = `${there}image?a-face`;
    const form = document.createElement("form");
    Object.assign(form, { action: `${there}form`, method: "post", target: "_blank" });
    document.body.append(form);
    form.submit();
  }, `http://127.0.0.1:${elsewhere.address().port}/`);
  await page.waitForFunction(() => window.stopped.length === 4).catch(() => {}); // the list below then says what is missing
  const stopped = await page.evaluate(() => window.stopped.sort());
  assert.deepEqual(stopped, ["connect-src", "connect-src", "form-action", "img-src"]);
  assert.deepEqual(reached, []);
});
