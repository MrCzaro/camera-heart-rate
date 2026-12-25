// One reading: a minute of picture, then the camera goes off. Whatever happens on the way, the camera goes off.

export const HEART_RATE_AT = 30; // seconds of picture the heart rate needs
const BREATHING_AT = 60; // seconds of picture breathing needs; the reading ends here

/**
 * Takes one reading.
 * `openCamera` turns the camera on and gives `close()` to turn it off and `lost`, a signal that it went away by itself.
 * `onProgress` hears about ten times a second how many seconds of picture there are. Aborting `stop` ends the reading.
 * Resolves after the whole minute, or rejects with the reason why it ended early.
 */
export async function takeReading({ openCamera, onProgress, stop }) {
  const camera = await openCamera();
  let clock;
  try {
    const end = AbortSignal.any([stop, camera.lost]);
    end.throwIfAborted(); // Stop may have come before the camera did
    const start = Date.now();
    await new Promise((resolve, reject) => {
      end.addEventListener("abort", () => reject(end.reason));
      clock = setInterval(() => {
        const seconds = Math.min((Date.now() - start) / 1000, BREATHING_AT);
        onProgress(seconds);
        if (seconds === BREATHING_AT) resolve();
      }, 100);
    });
  } finally {
    clearInterval(clock);
    camera.close();
  }
}
