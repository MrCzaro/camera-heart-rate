// The line from the face to the number, with two companions: POS from the face and breathing from the chest.
// On a wide page they run to the right of the picture, on a narrow one down its left side.

/** A made-up heartbeat for the start page at `t` seconds, once a second: a strong wave, then a weaker one. */
export function beat(t) {
  const wave = (times, late) => Math.sin(2 * Math.PI * times * t - late);
  return (wave(1, 0) + 0.42 * wave(2, 0.7) + 0.13 * wave(3, 1.2)) / 1.32;
}

let drawn; // what the page shows now, so that a line at rest costs nothing

/** Draws the lines for what `main` shows now: one to the button before a reading, three to the numbers during it. */
export function drawLines(main, now) {
  const svg = main.querySelector(".lines"), corner = svg.getBoundingClientRect();
  const box = part => {
    const { left, right, top, bottom } = main.querySelector(part).getBoundingClientRect();
    return { left: left - corner.left, right: right - corner.left, y: (top + bottom) / 2 - corner.top };
  };
  const drawing = main.querySelector(".intro").hidden ? toNumbers(box) : toButton(box, now, main.dataset.phase);
  if (drawing !== drawn) svg.innerHTML = drawn = drawing;
}

/** Before a reading: from the face to the button, beating. After a problem, or on a narrow page, it is flat. */
function toButton(box, now, phase) {
  const picture = box(".picture"), face = box(".face"), button = box(".intro .go:not([hidden])");
  const wide = button.left > picture.right, turn = wide ? picture.right + 38 : 24;
  const start = wide ? face.right : face.left, beating = wide && phase !== "problem", rest = turn + 34;
  return path("pulse", beating
    ? elbow(start, face.y, turn, rest, button.y) + beats(rest, button.left, button.y, now)
    : elbow(start, face.y, turn, button.left, button.y));
}

/** During a reading: from the face to the heart rate and to POS, from the chest to breathing. */
function toNumbers(box) {
  const picture = box(".picture"), face = box(".face"), torso = box(".torso");
  const pulse = box(".pulse .wave"), check = box(".check .wave"), breath = box(".breath .wave");
  const wide = pulse.left > picture.right;
  const run = (from, turn, row) => wide
    ? slant(from.right, from.y, picture.right + 22, row.right, row.y)
    : elbow(from.left, from.y, turn, row.right, row.y);
  const red = run(face, 30, pulse);
  return path("breath", run(torso, 12, breath)) + path("check", run(face, 30, check))
    + (wide ? "" : path("gap", red)) // keeps the red line clear of the picture and of the blue one it crosses
    + path("pulse", red)
    + dot("breath", breath, wide ? 9 : 7) + dot("check", check, wide ? 6 : 5) + dot("pulse", pulse, wide ? 11 : 8);
}

const path = (kind, d) => `<path class="${kind}" d="${d}"/>`;
const dot = (kind, row, radius) => `<circle class="${kind}" cx="${row.right}" cy="${row.y}" r="${radius}"/>`;

/** From x, y sideways to `turn`, up or down to `endY`, and on to `endX`, with rounded corners. */
function elbow(x, y, turn, endX, endY) {
  const side = Math.sign(turn - x), rise = Math.sign(endY - y), r = Math.min(22, Math.abs(endY - y) / 2);
  return `M${x} ${y}H${turn - side * r}Q${turn} ${y} ${turn} ${y + rise * r}`
    + `V${endY - rise * r}Q${turn} ${endY} ${turn + r} ${endY}H${endX}`;
}

/** From x, y sideways to `turn`, at a slant to `endY`, and on to `endX`. */
const slant = (x, y, turn, endX, endY) => `M${x} ${y}H${turn}L${turn + Math.abs(endY - y)} ${endY}H${endX}`;

/** Heartbeats travelling from one x to another at the height `y`, fading in and out at the ends. */
function beats(from, to, y, now) {
  const fade = share => { const s = Math.min(Math.max(share, 0), 1); return s * s * (3 - 2 * s); };
  let d = "";
  for (let x = from; x < to; x += 2) {
    const height = 26 * fade((x - from) / 40) * fade((to - x) / 26) * beat(now - (x - from) / 58);
    d += `L${x.toFixed(1)} ${(y - height).toFixed(1)}`;
  }
  return `${d}L${to} ${y}`;
}
