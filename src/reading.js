// One reading, from Start until the camera is off. Whatever happens on the way, the camera goes off.
import { combine } from "./heart-rate.js";
import { Problem } from "./problem.js";

const FACE_WITHIN = 15; // seconds to find a face in
const HEART_RATE_AT = 30; // seconds of pictures the heart rate needs
const BREATHING_AT = 60; // seconds of pictures breathing needs; the reading ends here

/**
 * Takes one reading.
 * `openCamera` turns the camera on and gives its `pictures`, `close()` to turn it off, and `lost`, a signal that it went
 * away by itself. `openPulse` starts what reads the pulse in the background, as pulse.js describes.
 * `onChange` hears at every change how things stand: the phase, the seconds gone, where the face is, the heart rate so far
 * and whether it is final. Aborting `stop` ends the reading. Resolves after the whole minute, or earlier when there is a
 * heart rate to keep; otherwise rejects with the reason why it ended early.
 */
export async function takeReading({ openCamera, openPulse, onChange, stop }) {
  const now = { phase: "getting-ready", seconds: 0, face: null, heartRate: null, final: false };
  const change = news => onChange(Object.assign(now, news)), readings = [];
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
        count(seconds => { if (seconds >= FACE_WITHIN) reject(new Problem("faceless")); });
        pulse.watch(camera.pictures, HEART_RATE_AT, {
          onFace(face) {
            change({ phase: "heart-rate", face });
            count(gone => {
              const seconds = Math.min(gone, BREATHING_AT), over = seconds === BREATHING_AT;
              change({ seconds, phase: seconds < HEART_RATE_AT ? "heart-rate" : "breathing", final: now.final || over });
              if (over) resolve();
            });
          },
          onReading(reading) {
            readings.push(reading);
            change({ heartRate: combine(readings) });
          },
          onLast: () => change({ final: true }),
        });
      });
    });
  } finally {
    clearInterval(clock);
    camera?.close();
    pulse.close();
  }

  /** Counts from 0 again, and tells `each` ten times a second how many seconds have gone. */
  function count(each) {
    clearInterval(clock);
    const start = Date.now();
    clock = setInterval(() => each((Date.now() - start) / 1000), 100);
  }
}
