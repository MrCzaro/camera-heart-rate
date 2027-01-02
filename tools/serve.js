// Shows the page on this computer: run "npm start", then open the address it prints. To try the page on a phone in the same
// Wi-Fi, name the folder of a certificate: a phone lets a page use its camera only at a secure address (README.md says how).
import { X509Certificate } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createServer as createSecureServer } from "node:https";
import { networkInterfaces } from "node:os";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PAGE = ["index.html", "style.css", "preview.png", "src", "model", "vendor"]; // nothing else is handed out
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
};

/**
 * Serves this folder as `base`, where only this computer can reach it: on 127.0.0.1. Port 0 picks any free one. With a
 * `certificate`, its `cert` and `key`, it is served securely and to the whole network this computer is in.
 */
export async function serve(port, base = "/", certificate) {
  const answer = async (request, response) => {
    try {
      const path = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname);
      const file = join(ROOT, path.slice(base.length), path.endsWith("/") ? "index.html" : "");
      if (!path.startsWith(base) || !PAGE.includes(relative(ROOT, file).split(sep)[0])) throw new Error("not a part of the page");
      const content = await readFile(file);
      response.writeHead(200, {
        "content-type": TYPES[extname(file)] ?? "application/octet-stream",
        "cache-control": "no-store", // a reload always shows the latest edit
      });
      response.end(content);
    } catch {
      response.writeHead(404).end();
    }
  };
  const server = certificate ? createSecureServer(certificate, answer) : createServer(answer);
  const reach = certificate ? "0.0.0.0" : "127.0.0.1";
  await new Promise((resolve, reject) => server.once("error", reject).listen(port, reach, resolve));
  return server;
}

/** The certificate in a folder, named as mkcert does: name.pem, and its key in name-key.pem. */
async function certificateIn(folder) {
  const key = (await readdir(folder)).find(name => name.endsWith("-key.pem"));
  if (!key) throw new Error(`No certificate in ${folder}: it needs a name.pem and a name-key.pem.`);
  const read = name => readFile(join(folder, name));
  return { key: await read(key), cert: await read(key.replace("-key.pem", ".pem")) };
}

/** The addresses at which a phone may find this computer: those the certificate was made for, or else all it has. */
function addressesFor({ cert }) {
  const all = Object.values(networkInterfaces()).flat().filter(({ family, internal }) => family === "IPv4" && !internal);
  const own = all.map(({ address }) => address), named = own.filter(address => new X509Certificate(cert).checkIP(address));
  return named.length ? named : own;
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 8100), [folder] = process.argv.slice(2);
  try {
    const certificate = folder && await certificateIn(folder);
    await serve(port, "/", certificate);
    if (certificate) {
      const addresses = addressesFor(certificate).map(address => `  https://${address}:${port}/`);
      console.log(`On a phone in the same Wi-Fi open:\n${addresses.join("\n")}\nPress Ctrl+C to stop.`);
    } else {
      console.log(`The page: http://127.0.0.1:${port}/\nOnly this computer can open it. Press Ctrl+C to stop.`);
    }
  } catch (error) {
    if (error.code !== "EADDRINUSE") throw error;
    console.error(`Port ${port} is taken. Is the page already running in another window?`);
    process.exitCode = 1;
  }
}
