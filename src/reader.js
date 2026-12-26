// Reads the pulse, in the background: finds the face, cuts it out of every picture the camera takes, and has the network
// look at one stretch of these small pictures after another. pulse.js says what it is sent and what it answers.
import { FaceLandmarker } from "../vendor/mediapipe/vision_bundle.mjs";
import { inBackground } from "./background.js";
import { fits, held, judge, LOOKS } from "./checks.js";
import { areaOf, placesOf, shrinker } from "./face.js";
import { rateOf } from "./heart-rate.js";
import { motionOf, tracker } from "./motion.js";
import { colourOf, posOf } from "./pos.js";
import { STEP, STRETCH, stretchesIn } from "./stretches.js";

const PICTURE_WITHIN = 2000; // ms: a camera that gives no picture for so long has stopped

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
  const camera = pictures.getReader(), next = painter(camera);
  const { area, width, height } = await settle(next), shrink = shrinker(area, width, height), follow = tracker();
  tell("onFace", area);

  const small = []; // the last pictures, for the network
  const times = [], places = [], colours = []; // when each picture was taken, where the head was in it, and its colour
  const looks = []; // who was there
  let compared = []; // what POS has read
  for (let picture = await next(), start = picture.time; picture.time - start <= seconds; picture = await next()) {
    if (picture.image.width !== width) return tell("onProblem", "away"); // someone has turned their phone
    small.push(shrink(picture.image.data));
    times.push(picture.time);
    places.push(follow(small.at(-1)));
    colours.push(colourOf(small.at(-1)));
    const look = picture.time - start >= looks.length * seconds / LOOKS, full = small.length === STRETCH;
    if (look) looks.push(facesIn(picture));
    if (full) {
      read({ small: [...small], times: times.slice(-STRETCH) });
      small.splice(0, STEP);
    }
    if (look || full) check();
    if (stretchesIn(picture.time - start) > compared.length) compare();
  }
  camera.cancel(); // nothing more is needed from it
  check(true);
  compare();
  await reading;
  tell("onLast");

  function check(over) {
    const news = judge({ looks, area, shape: width / height, times, motion: motionOf(places, times) });
    // These two spoil breathing as well, so there is nothing to go on for. Movement may still settle until the end.
    if (news.refused && (news.why === "away" || news.why === "moving" && over)) tell("onProblem", news.why);
    else tell("onCheck", news);
  }

  function compare() {
    compared = posOf(colours, times);
    tell("onPos", compared);
  }
};

const tell = (event, news) => postMessage([event, news]);
const facesIn = ({ image }) => placesOf(finder.detect(image).faceLandmarks);

/** Waits until a face fits in the picture and keeps still for a moment. Gives the area to read and the picture's size. */
async function settle(next) {
  for (let i = 0, looks = []; ; i++) {
    const picture = await next();
    if (i % 3) continue;
    const faces = facesIn(picture);
    if (!faces.length) {
      tell("onWait", null);
      looks = [];
    } else if (looks.push(faces) === LOOKS) {
      const area = areaOf(looks.map(([face]) => face)), { width, height } = picture.image;
      if (fits(area) && held(looks, area)) return { area, width, height };
      tell("onWait", fits(area) ? "moving" : "close");
      looks = [];
    }
  }
}

/** Gives a function that waits for the camera's next picture and returns it with its time. */
function painter(camera) {
  let canvas;
  return async () => {
    const stopped = () => tell("onProblem", "lost"), late = setTimeout(stopped, PICTURE_WITHIN);
    const { value: frame } = await camera.read();
    clearTimeout(late);
    if (!frame) {
      stopped();
      return new Promise(() => {}); // there is no next one; the page ends the reading now
    }
    const { displayWidth: width, displayHeight: height, timestamp } = frame;
    if (canvas?.canvas.width !== width) {
      canvas = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
    }
    canvas.drawImage(frame, 0, 0);
    frame.close();
    return { image: canvas.getImageData(0, 0, width, height), time: timestamp / 1e6 };
  };
}

let waiting, reading; // the stretch the network looks at next, and its work on the ones before

/** Has the network look at a stretch as soon as it can. If it falls behind, it skips to the newest one. */
function read(stretch) {
  if (waiting) tell("onReading", { rate: null, clarity: 0, skipped: true });
  waiting = stretch;
  reading ??= (async () => {
    while (waiting) {
      const { small, times } = waiting, pictures = new Uint8Array(small.length * small[0].length);
      waiting = undefined;
      small.forEach((one, i) => pictures.set(one, i * one.length));
      const wave = answer();
      network.postMessage(pictures, [pictures.buffer]);
      tell("onReading", rateOf(await wave, times));
    }
    reading = undefined;
  })();
}

/** What the network says next. */
function answer() {
  return new Promise(resolve => { network.onmessage = ({ data }) => resolve(data); });
}
