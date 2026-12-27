// Shows the page on this computer only. Run "npm start", then open the address it prints.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
};

/** Serves this folder as `base` on 127.0.0.1, where only this computer can reach it. Port 0 picks any free one. */
export async function serve(port, base = "/") {
  const server = createServer(async (request, response) => {
    try {
      const path = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname);
      const file = join(ROOT, path.slice(base.length), path.endsWith("/") ? "index.html" : "");
      if (!path.startsWith(base) || !file.startsWith(ROOT)) throw new Error("outside this folder");
      const content = await readFile(file);
      response.writeHead(200, {
        "content-type": TYPES[extname(file)] ?? "application/octet-stream",
        "cache-control": "no-store", // a reload always shows the latest edit
      });
      response.end(content);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  return server;
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 8100);
  try {
    await serve(port);
    console.log(`The page: http://127.0.0.1:${port}/\nOnly this computer can open it. Press Ctrl+C to stop.`);
  } catch (error) {
    if (error.code !== "EADDRINUSE") throw error;
    console.error(`Port ${port} is taken. Is the page already running in another window?`);
    process.exitCode = 1;
  }
}
