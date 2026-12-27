// What people meet before and after a reading: the card that a chat shows with a link to the page, and who made it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, visit } from "./visitor.js";

const online = "https://mrczaro.github.io/camera-heart-rate/"; // where GitHub shows the page

test("a link to the page comes with a card: what it is, what it does, and a picture that is there", async t => {
  const page = await visit(t);
  const card = Object.fromEntries(await page.locator("meta[property^='og:'], meta[name^='twitter:']").evaluateAll(
    lines => lines.map(line => [line.getAttribute("property") ?? line.name, line.content])));
  assert.equal(card["og:title"], await page.title());
  assert.equal(card["og:url"], online);
  assert.equal(card["og:type"], "website");
  assert.equal(card["twitter:card"], "summary_large_image");
  assert.ok(card["og:description"] && card["og:image:alt"]);
  assert.ok(card["og:image"].startsWith(online), "a chat needs the whole address");
  const picture = readFileSync(new URL(`../${card["og:image"].slice(online.length)}`, import.meta.url));
  assert.equal(picture.toString("latin1", 1, 4), "PNG");
  const size = [picture.readUInt32BE(16), picture.readUInt32BE(20)];
  assert.deepEqual([+card["og:image:width"], +card["og:image:height"]], size);
  assert.ok(size[0] >= 1200 && Math.abs(size[0] / size[1] - 1.91) < 0.01, `${size}`); // as LinkedIn asks
  assert.ok(picture.length < 300_000, `${picture.length} bytes: WhatsApp may leave out a heavier one`);
});

test("the page names who made it, and links to its code, in both languages", async t => {
  for (const at of ["", "?lang=pl"]) {
    const page = await visit(t, { at }), links = await page.locator("footer a:visible").evaluateAll(
      all => all.map(one => [one.textContent, one.href]));
    assert.deepEqual(links, [
      ["Cezary Tubacki", "https://github.com/MrCzaro"],
      ["CRVSE", "https://github.com/MrCzaro/QualityPhys---CRVSE-Project"],
      [at ? "Kod" : "Code", "https://github.com/MrCzaro/camera-heart-rate"],
    ]);
  }
});
