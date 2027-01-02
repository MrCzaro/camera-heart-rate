// The page: brings the camera, the reading, the line and the buttons together.
import { openCamera } from "./camera.js";
import { drawLines } from "./lines.js";
import { Problem } from "./problem.js";
import { openPulse } from "./pulse.js";
import { takeReading } from "./reading.js";
import { writeReport } from "./report.js";
import { newWaves } from "./waves.js";

const main = document.querySelector("main"), video = document.querySelector("video");
const frame = document.querySelector(".face"), chest = document.querySelector(".torso");
const nothing = { pulse: "none", pos: "none", breath: "none", why: "none" };
const beginning = { phase: "start", problem: "", whom: "self", ...nothing }, now = { ...beginning }; // what the page shows
let stop; // ends the reading under way
let waves = newWaves(); // on the lines
const reports = new URLSearchParams(location.search).has("report"); // asked for in the address

/** Whom a reading is of: the visitor, or somebody else, whom the camera on the back of a phone looks at. */
const KINDS = {
  self: { breathing: true, faceWithin: 15 },
  other: { breathing: false, faceWithin: 30 }, // the visitor may first put the phone on a stand and walk round it
};

/** Shows the parts of the page that belong to what has changed and to the rest of `now`, as index.html lists them. */
function show(news) {
  Object.assign(now, news);
  const { phase, ...listed } = now;
  main.dataset.phase = listed.show = phase;
  main.dataset.whom = now.whom;
  for (const part of main.querySelectorAll(Object.keys(listed).map(name => `[data-${name}]`))) {
    const fits = ([name, values]) => part.dataset[name]?.split(" ").some(one => values.split(" ").includes(one)) ?? true;
    part.toggleAttribute("hidden", !Object.entries(listed).every(fits));
  }
  // Someone using the keyboard goes on from the button that replaced the one they pressed.
  const at = document.activeElement;
  if (at === document.body || at.closest("[hidden]")) {
    main.querySelector(".go:not([hidden])").focus({ preventScroll: true });
  }
}

/** Shows in a row the number that numbers.js describes. Gives the word for how far it is, as index.html lists them. */
function put(row, { rate, rough, final }) {
  const number = rate === null ? "–" : `${Math.round(rate)}`;
  for (const place of main.querySelectorAll(`.${row} b, [data-number="${row}"]`)) {
    if (place.textContent !== number) place.textContent = number; // or a screen reader would say it again and again
  }
  const word = rate === null ? final ? "missing" : "none" : !final ? "so-far" : rough ? "rough" : "final";
  return main.querySelector(`.${row} b`).className = word;
}

/** Puts the frames around the parts of the picture that are read, or back to where a face and a chest should be. */
function putFrames(face, below) {
  const [left, top, right, bottom] = face ?? [], other = now.whom === "other";
  // Visitors see themselves as in a mirror, so there the picture's left side is on the right.
  const [onTheRight, onTheLeft] = other ? [1 - right, left] : [left, 1 - right];
  frame.style.inset = face ? [top, onTheRight, 1 - bottom, onTheLeft].map(share => `${share * 100}%`).join(" ") : "";
  chest.style.top = below ? `${below * 100 + 1}%` : ""; // all that is below the red frame, up to the picture's edges
  chest.hidden = other || Boolean(face && !below);
}

/** Takes a reading of the visitor or of somebody else, whom KINDS lists. */
async function start(whom) {
  // A phone would turn its screen off after half a minute without a touch. It can only be asked not to right at the start.
  const awake = navigator.wakeLock?.request("screen").catch(() => null);
  const known = {}; // for the report
  stop = new AbortController();
  waves = newWaves();
  scrollTo(0, 0); // on a small screen the picture may have been scrolled away
  show({ phase: "asking", whom, ...nothing });
  putFrames();
  try {
    await takeReading({
      ...KINDS[whom],
      async openCamera() {
        const camera = await openCamera(video, whom === "other");
        known.camera = camera.name;
        return camera;
      },
      openPulse,
      onChange(numbers) {
        const { phase, seconds, face, chest, heartRate, pos, breathing, why } = known.numbers = numbers;
        const news = {
          phase, pulse: put("pulse", heartRate), pos: put("pos", pos),
          breath: breathing ? put("breath", breathing) : "none", why: why.join(" ") || "none",
        };
        if (Object.keys(news).some(part => news[part] !== now[part])) show(news);
        putFrames(face, chest);
        main.style.setProperty("--seconds", seconds);
      },
      onWave: stretch => waves.add(stretch),
      onReport: measured => { known.measured = measured; },
      stop: stop.signal,
    });
    show({ phase: "done" });
  } catch (reason) {
    if (reason instanceof Problem) known.problem = reason;
    else if (!stop.signal.aborted) known.problem = new Problem("unsupported", { cause: reason }); // something is missing
    show(known.problem ? { phase: "problem", problem: known.problem.why } : beginning);
  } finally {
    putFrames();
    main.style.removeProperty("--shape");
    const lock = await awake;
    if (reports) writeReport(main, { ...known, awake: Boolean(lock) });
    lock?.release();
  }
}

main.addEventListener("click", ({ target }) => {
  if (target.closest("#stop")) stop.abort();
  else if (target.closest(".go")) start(target.closest(".go").value || now.whom); // once more means the same person
  else if (target.closest(".back")) {
    show(beginning);
    putFrames();
  }
});

// The picture has the shape of the camera's own, so that all that is read can be seen. That of an upright phone is narrow.
video.addEventListener("resize", () => {
  if (video.videoWidth) main.style.setProperty("--shape", video.videoWidth / video.videoHeight);
});

// The camera runs only while the visitor can see the page.
document.addEventListener("visibilitychange", () => {
  if (document.hidden && !video.paused) stop.abort(new Problem("left"));
});

const calm = matchMedia("(prefers-reduced-motion: reduce)");
let drawn = 0;
requestAnimationFrame(function draw(time) {
  requestAnimationFrame(draw);
  if (time - drawn < 10) return; // a screen that shows 120 pictures a second needs only every other one
  drawn = time;
  if (now.phase !== "done" && !calm.matches) waves.play(time / 1000);
  if (now.phase === "done" && calm.matches) waves.end();
  drawLines(main, calm.matches ? 0 : time / 1000, waves);
});
