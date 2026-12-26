// What reads the pulse from the camera's pictures. It works in the background, in reader.js.
import { inBackground } from "./background.js";
import { Problem } from "./problem.js";

/**
 * Starts to load the face finder and the network. Gives `loaded`, a promise that they are ready; `lost`, a signal that
 * something failed or that nothing can come of this reading any more, with the Problem; `close()`, which ends the work
 * and forgets every picture; and `watch(pictures, seconds, hear)`.
 *
 * `watch` first looks for a face. It tells `hear.onWait` why it can't begin yet: "close" for a face too near the
 * picture's edge, "moving" for one that does not keep still, null for none. Then it tells `hear.onFace` which part of the
 * picture it will read: left, top, right and bottom, as shares of the picture. It reads so many seconds of pictures and
 * tells `hear.onReading` the rate and the clarity of each stretch, or that it had to be `skipped` because the device is
 * slow, `hear.onPos` those that POS finds in all stretches so far, `hear.onCheck` what checks.js makes of all it has seen
 * so far, and `hear.onLast` that there will be no more.
 */
export function openPulse() {
  const reader = inBackground("./reader.js"), lost = new AbortController();
  reader.onerror = () => lost.abort(new Problem("failed"));
  return {
    loaded: new Promise(resolve => { reader.onmessage = resolve; }),
    lost: lost.signal,
    watch(pictures, seconds, hear) {
      const onProblem = why => lost.abort(new Problem(why));
      reader.onmessage = ({ data: [event, news] }) => ({ onProblem, ...hear })[event](news);
      reader.postMessage({ pictures, seconds }, [pictures]);
    },
    close: () => reader.terminate(),
  };
}
