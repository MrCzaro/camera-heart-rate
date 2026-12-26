// A filter that keeps only the rhythms a heart could have, 40 to 180 a minute: the one the CRVSE project's Python app uses,
// scipy's Butterworth filter of order 4 from 0.66 to 3 beats a second, for 30 values a second.
const GAIN = 0.0020455680125194987, IN = [1, 0, -4, 0, 6, 0, -4, 0, 1].map(share => share * GAIN);
const BACK = [1, -6.429153244554594, 18.35573690336414, -30.426989128868993, 32.048928610075976, -21.972397872284365,
  9.576380298220103, -2.4260933166805474, 0.2736191075914031];
const EDGE = 27; // values added at each end, so that the filter has settled where the signal begins

/** Filters a signal of 30 values a second. It runs over it forwards and backwards, so that no beat is shifted in time. */
export function bandpass(values) {
  const last = values.length - 1, long = [];
  for (let i = EDGE; i > 0; i--) long.push(2 * values[0] - values[i]);
  long.push(...values);
  for (let i = 1; i <= EDGE; i++) long.push(2 * values[last] - values[last - i]);
  return run(run(long).reverse()).reverse().slice(EDGE, -EDGE);
}

function run(values) {
  // As if the first value had been there forever: such a signal has no rhythm, so nothing of it would come out.
  const kept = IN.slice(1).map((_, i) => values[0] * IN.slice(i + 1).reduce((sum, share) => sum + share, 0));
  return values.map(value => {
    const out = IN[0] * value + kept[0];
    for (let i = 0; i < kept.length; i++) kept[i] = IN[i + 1] * value + (kept[i + 1] ?? 0) - BACK[i + 1] * out;
    return out;
  });
}
