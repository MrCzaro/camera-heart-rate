// One reading, from Start until the camera is off. Whatever happens on the way, the camera goes off.
import { combine, ENOUGH } from "./heart-rate.js";
import { Problem } from "./problem.js";

const FACE_WITHIN = 15; // seconds to find a face in
const HEART_RATE_AT = 30; // seconds of pictures the heart rate needs
const BREATHING_AT = 60; // seconds of pictures breathing needs; the reading ends here
const AGREE = 5; // beats a minute that the network and POS may be apart, as in the Python app

/**
 * Takes one reading.
 * `openCamera` turns the camera on and gives its `pictures`, `close()` to turn it off, and `lost`, a signal that it went
 * away by itself. `openPulse` starts what reads the pulse in the background, as pulse.js describes.
 * `onChange` hears at every change how things stand: the phase, the seconds gone, where the face is, the heart rate so
 * far, `why` it is rough or missing, that of `pos`, the second method, and whether they are final. Aborting `stop` ends
 * the reading. Resolves after the whole minute, or earlier when there is a heart rate to keep; otherwise rejects with the
 * reason why it ended early.
 */
export async function takeReading({ openCamera, openPulse, onChange, stop }) {
  const now = { phase: "getting-ready", seconds: 0, face: null, heartRate: null, pos: null, why: null, final: false };
  const change = news => onChange(Object.assign(now, news)), readings = [];
  let check = { refused: false, why: null }, compared = []; // the last check, and what POS has read
  const pulse = openPulse(); // it loads while the browser asks for the camera
  let camera, clock;
  try {
    camera = await openCamera();
    const end = AbortSignal.any([stop, camera.lost, pulse.lost]);
    end.throwIfAborted(); // Stop may have come before the camera did
    change();
    await new Promise((resolve, reject) => {
      end.addEventListener("abort", () => {
        const enough = end.reason instanceof Problem ? now.final : now.heartRate; // what has been measured stays
        enough ? resolve() : reject(end.reason);
      });
      pulse.loaded.then(() => {
        count(seconds => { if (seconds >= FACE_WITHIN) reject(new Problem(now.why ?? "faceless")); });
        pulse.watch(camera.pictures, HEART_RATE_AT, {
          onWait: why => change({ why }),
          onFace(face) {
            change({ phase: "heart-rate", face, why: null });
            count(gone => {
              const seconds = Math.min(gone, BREATHING_AT), over = seconds === BREATHING_AT;
              change({ seconds, phase: seconds < HEART_RATE_AT ? "heart-rate" : "breathing" });
              if (!over) return;
              conclude(true);
              resolve();
            });
          },
          onCheck(news) {
            check = news;
            conclude();
          },
          onReading(reading) {
            readings.push(reading);
            conclude();
          },
          onPos(news) {
            compared = news;
            conclude();
          },
          onLast: () => conclude(true),
        });
      });
    });
  } finally {
    clearInterval(clock);
    camera?.close();
    pulse.close();
  }

  /** Says what the heart rate is by now, by both methods, and `why` it is rough or missing. */
  function conclude(final = now.final) {
    const found = check.refused ? null : combine(readings);
    const second = found && combine(compared); // it is there to compare
    const agree = Math.abs(found?.rate - second?.rate) <= AGREE; // not if one is missing
    const read = readings.filter(({ skipped }) => !skipped);
    const fault = read.length < ENOUGH || combine(read)?.rough === false ? "device" : "unclear"; // if it is no check's
    let { why } = check;
    if (found?.rough) why ??= fault;
    else if (!found && !check.refused && (final || read.length >= ENOUGH)) why = fault; // before that it is too early
    else if (second?.rough === false && !agree) why ??= "apart"; // an unsure POS says little
    change({
      heartRate: found && { rate: found.rate, rough: why !== null },
      pos: second && { rate: second.rate, rough: second.rough || check.why !== null || !agree },
      why, final,
    });
  }

  /** Counts from 0 again, and tells `each` ten times a second how many seconds have gone. */
  function count(each) {
    clearInterval(clock);
    const start = Date.now();
    clock = setInterval(() => each((Date.now() - start) / 1000), 100);
  }
}
