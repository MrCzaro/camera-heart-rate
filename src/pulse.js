// What reads the pulse from the camera's pictures. It works in the background, in reader.js.
import { inBackground } from "./background.js";
import { Problem } from "./problem.js";

/**
 * Starts to load the face finder and the network. Gives `loaded`, a promise that they are ready; `lost`, a signal that
 * something failed; `close()`, which ends the work and forgets every picture; and `watch(pictures, seconds, hear)`.
 *
 * `watch` first looks for a face and tells `hear.onFace` which part of the picture it will read: left, top, right and
 * bottom, as shares of the picture. It then reads so many seconds of pictures and tells `hear.onReading` the rate and
 * the clarity of each stretch, and `hear.onLast` that there will be no more.
 */
export function openPulse() {
  const reader = inBackground("./reader.js"), lost = new AbortController();
  reader.onerror = () => lost.abort(new Problem("failed"));
  return {
    loaded: new Promise(resolve => { reader.onmessage = resolve; }),
    lost: lost.signal,
    watch(pictures, seconds, { onFace, onReading, onLast }) {
      reader.onmessage = ({ data: { face, reading } }) => face ? onFace(face) : reading ? onReading(reading) : onLast();
      reader.postMessage({ pictures, seconds }, [pictures]);
    },
    close: () => reader.terminate(),
  };
}
