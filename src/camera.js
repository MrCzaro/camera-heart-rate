// The camera: on, off, and why not.

const WANTED = {
  audio: false,
  video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
};

const PICTURE_WITHIN = 10_000; // ms: a camera that is on but gives no picture by then never will

/** What the browser's own errors mean for a visitor. Any other error is most often a camera another program holds. */
const MEANING = {
  NotAllowedError: "blocked",
  SecurityError: "blocked",
  NotFoundError: "missing",
  TypeError: "unsupported", // there is no navigator.mediaDevices, as inside many apps' own browsers
};

/** Why there is no picture: blocked, missing, busy, unsupported, lost (it went away) or left (the visitor did). */
export class CameraProblem extends Error {
  constructor(why) {
    super(`No picture from the camera: ${why}`);
    this.why = why;
  }
}

/**
 * Turns the camera on and shows it in `video`. Once the picture runs, gives `close()` to turn the camera off and
 * `lost`, a signal that aborts if the camera goes away by itself. Without a picture it throws a CameraProblem.
 */
export async function openCamera(video) {
  try {
    video.srcObject = await navigator.mediaDevices.getUserMedia(WANTED);
    await Promise.race([video.play(), new Promise((_, giveUp) => setTimeout(giveUp, PICTURE_WITHIN, "no picture"))]);
  } catch (error) {
    turnOff(video);
    throw new CameraProblem(MEANING[error.name] ?? "busy");
  }
  const lost = new AbortController();
  video.srcObject.getVideoTracks()[0].addEventListener("ended", () => lost.abort(new CameraProblem("lost")));
  return { lost: lost.signal, close: () => turnOff(video) };
}

function turnOff(video) {
  for (const track of video.srcObject?.getTracks() ?? []) track.stop();
  video.srcObject = null;
}
