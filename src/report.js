// How a device copes with a reading, for whoever tries the page on a new one: with ?report in the address it is written
// below the page. It has no picture in it, and like everything else it is not sent anywhere.
import { SMALL } from "./face.js";
import { median } from "./median.js";

/** Measures how long work takes. `took` says for each kind how many `times` it was done, its `ms` in all and at `most`. */
export function stopwatch() {
  const took = {};
  return {
    took,
    /** Starts to measure some work. Gives a function to call when it is done. */
    start(work) {
      const from = performance.now(), so = took[work] ??= { times: 0, ms: 0, most: 0 };
      return () => {
        const ms = performance.now() - from;
        Object.assign(so, { times: so.times + 1, ms: so.ms + ms, most: Math.max(so.most, ms) });
      };
    },
  };
}

/** What the `times` of the pictures say of the camera: the usual `pace`, how many were `lost`, and the longest `gap`. */
export function camera(times) {
  const gaps = times.slice(1).map((time, i) => time - times[i]), usual = median(gaps);
  const lost = gaps.reduce((sum, gap) => sum + Math.max(Math.round(gap / usual - 0.2) - 1, 0), 0); // some are only late
  return { count: times.length, seconds: times.at(-1), pace: 1 / usual, lost, gap: Math.max(...gaps) };
}

/**
 * How far the face has been from its first place, `usual` and at `most`, in pixels of the small picture, and how many times as
 * large it has been, from the `smallest` to the `largest`. `places` are those of follow.js.
 */
export function wayOf(places) {
  const far = places.map(([x, y]) => Math.hypot(x, y)), sizes = places.map(([, , size]) => size);
  return { usual: median(far), most: Math.max(...far), smallest: Math.min(...sizes), largest: Math.max(...sizes) };
}

/**
 * Writes the report below `main`: the name of the `camera`, what the background has `measured`, if it got that far, the
 * `numbers` as reading.js gives them, the `problem` that ended the reading, if any, and whether the screen was kept `awake`.
 */
export function writeReport(main, { camera, measured, numbers, problem, awake }) {
  const rate = name => numbers?.[name]?.rate?.toFixed(1) ?? "none", percent = share => `${Math.round(share * 100)}%`;
  const lines = [
    navigator.userAgent,
    `window ${innerWidth} x ${innerHeight}, ${devicePixelRatio} pixels a point, `
      + `${navigator.hardwareConcurrency} processors, screen kept awake: ${awake ? "yes" : "no"}`,
  ];
  if (camera) lines.push(`camera: ${camera}`);
  if (measured) {
    const { loaded, found, size, taken, pictures: { count, seconds, pace, lost, gap }, face, took } = measured;
    const { cutOut, way: { usual, most, smallest, largest }, motion: { far, regular } } = face;
    lines.push(
      `loaded after ${loaded.toFixed(1)} s, face found after ${found.toFixed(1)} s`,
      `pictures ${size}, taken ${taken}: ${count} in ${seconds.toFixed(1)} s, usually ${pace.toFixed(1)} a second, `
        + `${lost} lost, longest gap ${gap.toFixed(2)} s`,
      `face ${cutOut} pixels wide with its surroundings, made ${SMALL}; it moved ${usual.toFixed(1)} of those usually, `
        + `${most.toFixed(1)} at most, and was ${percent(smallest)} to ${percent(largest)} of its first size`,
      `movement in a heart's rhythms ${far.toFixed(2)}, regular ${percent(regular)} of the time`,
      ...Object.entries(took).map(([work, { times, ms, most }]) =>
        `${work}: ${times} x ${(ms / times).toFixed(1)} ms, ${Math.round(most)} ms at most`),
    );
  }
  lines.push(`heart rate ${rate("heartRate")}, POS ${rate("pos")}, breathing ${rate("breathing")}`);
  if (numbers?.why?.length) lines.push(`reasons: ${numbers.why.join(", ")}`);
  if (problem) lines.push(`problem: ${problem.why ?? "unknown"} (${problem.cause ?? problem.message})`);
  const place = document.querySelector("#report") ?? Object.assign(document.createElement("pre"), { id: "report" });
  place.textContent = lines.join("\n");
  main.after(place);
}
