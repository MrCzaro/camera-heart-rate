/**
 * Runs one of this page's modules in the background, so that the page never stutters and no camera picture is missed.
 * Gives a Worker. Its first message says that the module has loaded; its `error` event tells of anything that fails.
 *
 * A worker started from its own address would be free of the policy in index.html, which lets nothing be sent or loaded
 * from elsewhere. One made inside the page, as here, is bound by it, and so is any worker that it starts itself.
 */
export function inBackground(path) {
  const module = new URL(path, import.meta.url);
  const code = `onunhandledrejection = event => { throw event.reason; };
    import("${module}").then(() => postMessage("loaded"));`;
  return new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })));
}
