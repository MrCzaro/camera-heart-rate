// The page: brings the camera, the reading, the line and the buttons together.
import { CameraProblem, openCamera } from "./camera.js";
import { beat, drawLines } from "./lines.js";
import { HEART_RATE_AT, takeReading } from "./reading.js";

const main = document.querySelector("main"), video = document.querySelector("video");
let stop; // ends the reading under way

/** Shows the parts of the page that belong to a phase, as index.html lists them. */
function show(phase, problem) {
  main.dataset.phase = phase;
  for (const part of main.querySelectorAll("[data-show]")) {
    part.toggleAttribute("hidden", !part.dataset.show.split(" ").includes(phase));
  }
  for (const text of main.querySelectorAll("[data-problem]")) text.hidden = text.dataset.problem !== problem;
  // Someone using the keyboard goes on from the button that replaced the one they pressed.
  const at = document.activeElement;
  if (at === document.body || at.closest("[hidden]")) {
    main.querySelector(".go:not([hidden])").focus({ preventScroll: true });
  }
}

async function start() {
  stop = new AbortController();
  scrollTo(0, 0); // on a small screen the picture may have been scrolled away
  show("asking");
  try {
    await takeReading({
      openCamera: () => openCamera(video),
      onProgress: seconds => {
        const phase = seconds < HEART_RATE_AT ? "heart-rate" : "breathing";
        if (phase !== main.dataset.phase) show(phase);
        main.style.setProperty("--seconds", seconds);
      },
      stop: stop.signal,
    });
    show("done");
  } catch (reason) {
    if (reason instanceof CameraProblem) show("problem", reason.why);
    else if (stop.signal.aborted) show("start");
    else throw reason;
  }
}

main.addEventListener("click", ({ target }) => {
  if (target.closest("#stop")) stop.abort();
  else if (target.closest(".go")) start();
});

// The camera runs only while the visitor can see the page.
document.addEventListener("visibilitychange", () => {
  if (document.hidden && !video.paused) stop.abort(new CameraProblem("left"));
});

const calm = matchMedia("(prefers-reduced-motion: reduce)");
requestAnimationFrame(function draw(time) {
  const now = calm.matches ? 0 : time / 1000;
  drawLines(main, now);
  if (["start", "asking"].includes(main.dataset.phase)) {
    main.style.setProperty("--beat", beat(now)); // the drawn face blushes with the wave
  }
  requestAnimationFrame(draw);
});
