// The page: brings the camera, the reading, the line and the buttons together.
import { openCamera } from "./camera.js";
import { drawLines } from "./lines.js";
import { Problem } from "./problem.js";
import { openPulse } from "./pulse.js";
import { takeReading } from "./reading.js";

const main = document.querySelector("main"), video = document.querySelector("video");
const frame = document.querySelector(".face"), chest = document.querySelector(".torso");
const numbers = { pulse: document.querySelector(".pulse b"), pos: document.querySelector(".pos b") };
const now = { phase: "start", problem: "", pulse: "none", pos: "none", why: "none" }; // what the page shows
let stop; // ends the reading under way

/** Shows the parts of the page that belong to what has changed and to the rest of `now`, as index.html lists them. */
function show(news) {
  Object.assign(now, news);
  main.dataset.phase = now.phase;
  for (const [row, number] of Object.entries(numbers)) number.className = now[row];
  const listed = { show: now.phase, problem: now.problem, pulse: now.pulse, pos: now.pos, why: now.why };
  for (const part of main.querySelectorAll(Object.keys(listed).map(name => `[data-${name}]`))) {
    const fits = ([name, value]) => part.dataset[name]?.split(" ").includes(value) ?? true;
    part.toggleAttribute("hidden", !Object.entries(listed).every(fits));
  }
  // Someone using the keyboard goes on from the button that replaced the one they pressed.
  const at = document.activeElement;
  if (at === document.body || at.closest("[hidden]")) {
    main.querySelector(".go:not([hidden])").focus({ preventScroll: true });
  }
}

/** Puts the red frame around the part of the picture that is read, or back to where a face should be. */
function putFrame(face) {
  const [left, top, right, bottom] = face ?? [];
  // The visitor sees the picture as in a mirror, so its left side is on the right.
  frame.style.inset = face ? [top, left, 1 - bottom, 1 - right].map(share => `${share * 100}%`).join(" ") : "";
  chest.style.top = face ? `max(77.5%, ${bottom * 100 + 3}%)` : ""; // the blue frame stays below the red one
}

async function start() {
  stop = new AbortController();
  scrollTo(0, 0); // on a small screen the picture may have been scrolled away
  show({ phase: "asking" });
  try {
    await takeReading({
      openCamera: () => openCamera(video),
      openPulse,
      onChange: ({ phase, seconds, face, heartRate, pos, why, final }) => {
        const state = one => !final ? one ? "so-far" : "none" : !one ? "missing" : one.rough ? "rough" : "final";
        const news = { phase, pulse: state(heartRate), pos: state(pos), why: why ?? "none" };
        if (Object.keys(news).some(part => news[part] !== now[part])) show(news);
        putFrame(face);
        main.style.setProperty("--seconds", seconds);
        numbers.pulse.textContent = heartRate ? Math.round(heartRate.rate) : "–";
        numbers.pos.textContent = pos ? Math.round(pos.rate) : "–";
      },
      stop: stop.signal,
    });
    show({ phase: "done" });
  } catch (reason) {
    if (reason instanceof Problem) show({ phase: "problem", problem: reason.why });
    else if (stop.signal.aborted) show({ phase: "start" });
    else throw reason;
  } finally {
    putFrame();
  }
}

main.addEventListener("click", ({ target }) => {
  if (target.closest("#stop")) stop.abort();
  else if (target.closest(".go")) start();
});

// The camera runs only while the visitor can see the page.
document.addEventListener("visibilitychange", () => {
  if (document.hidden && !video.paused) stop.abort(new Problem("left"));
});

const calm = matchMedia("(prefers-reduced-motion: reduce)");
requestAnimationFrame(function draw(time) {
  drawLines(main, calm.matches ? 0 : time / 1000);
  requestAnimationFrame(draw);
});
