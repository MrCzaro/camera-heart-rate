// Reads the pulse, in the background: finds the face, cuts it out of every picture the camera takes, and has the network
// look at one stretch of these small pictures after another. pulse.js says what it is sent and what it answers.
import { FaceLandmarker } from "../vendor/mediapipe/vision_bundle.mjs";
import { inBackground } from "./background.js";
import { areaOf, largest, shrinker } from "./face.js";
import { rateOf } from "./heart-rate.js";

// As in the CRVSE project's Python app, whose accuracy was measured.
const LOOKS = 12; // the face must be there in so many looks in a row, one at every third picture
const STRETCH = 160, STEP = 80; // pictures the network looks at together, and from one stretch to the next

const at = path => new URL(path, import.meta.url).href;
const network = inBackground("./network.js"), networkLoaded = answer();
const finder = await FaceLandmarker.createFromOptions({
  wasmLoaderPath: at("../vendor/mediapipe/vision_wasm_internal.js"),
  wasmBinaryPath: at("../vendor/mediapipe/vision_wasm_internal.wasm"),
}, {
  baseOptions: { modelAssetPath: at("../vendor/mediapipe/face_landmarker.task"), delegate: "CPU" },
  runningMode: "IMAGE",
  numFaces: 2,
});
await networkLoaded;
// Once a minute the face finder's library would report to Google how much it is used, though never a picture. The policy
// in index.html stops that. Without fetch it does not even try.
globalThis.fetch = () => Promise.reject(new Error("nothing is sent from here"));

onmessage = async ({ data: { pictures, seconds } }) => {
  const camera = pictures.getReader(), next = painter(camera), looks = [];
  let picture;
  for (let i = 0; looks.length < LOOKS; i++) {
    if (!(picture = await next())) return;
    if (i % 3) continue;
    const face = largest(finder.detect(picture.image).faceLandmarks);
    if (face) looks.push(face);
    else looks.length = 0;
  }
  const area = areaOf(looks), shrink = shrinker(area, picture.image.width, picture.image.height);
  postMessage({ face: area });

  const small = [], times = [];
  let start;
  while (picture = await next()) {
    start ??= picture.time;
    if (picture.time - start > seconds) break;
    small.push(shrink(picture.image.data));
    times.push(picture.time);
    if (small.length < STRETCH) continue;
    read({ small: [...small], times: [...times] });
    small.splice(0, STEP);
    times.splice(0, STEP);
  }
  camera.cancel(); // nothing more is needed from it
  await reading;
  postMessage({});
};

/** Gives a function that waits for the camera's next picture and returns it with its time, or nothing after the last. */
function painter(camera) {
  let canvas;
  return async () => {
    const { value: frame } = await camera.read();
    if (!frame) return;
    const { displayWidth: width, displayHeight: height, timestamp } = frame;
    canvas ??= new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
    canvas.drawImage(frame, 0, 0);
    frame.close();
    return { image: canvas.getImageData(0, 0, width, height), time: timestamp / 1e6 };
  };
}

let waiting, reading; // the stretch the network looks at next, and its work on the ones before

/** Has the network look at a stretch as soon as it can. If it falls behind, it skips to the newest one. */
function read(stretch) {
  waiting = stretch;
  reading ??= (async () => {
    while (waiting) {
      const { small, times } = waiting, pictures = new Uint8Array(small.length * small[0].length);
      waiting = undefined;
      small.forEach((one, i) => pictures.set(one, i * one.length));
      const wave = answer();
      network.postMessage(pictures, [pictures.buffer]);
      postMessage({ reading: rateOf(await wave, times) });
    }
    reading = undefined;
  })();
}

/** What the network says next. */
function answer() {
  return new Promise(resolve => { network.onmessage = ({ data }) => resolve(data); });
}
