/**
 * The maths behind Summary's live runtime strip (Paper "L3 Summary · live runtime strip", 2026-12-08): requests per
 * minute between metrics samples, and the sparkline drawn from them. Pure, so it is tested without a browser.
 */
export type Sample = { at: number; count: number };

/** Keep the newest `max` samples; a restart (the counter went down) starts the series again. */
export function addSample(samples: Sample[], next: Sample, max = 31): Sample[] {
  const last = samples[samples.length - 1];
  const kept = last && next.count < last.count ? [] : samples;
  return [...kept, next].slice(-max);
}

/** Requests per minute between each pair of neighbouring samples. */
export function ratesFrom(samples: Sample[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < samples.length; i++) {
    const minutes = (samples[i].at - samples[i - 1].at) / 60_000;
    if (minutes > 0) out.push(Math.max(0, (samples[i].count - samples[i - 1].count) / minutes));
  }
  return out;
}

/** An SVG line and area for `values` in a w × h box, the largest value 2 px under the top. Null under 2 points. */
export function sparkPath(values: number[], w: number, h: number) {
  if (values.length < 2) return null;
  const top = Math.max(...values, 1), step = w / (values.length - 1);
  const pts = values.map((v, i) => [+(i * step).toFixed(1), +(h - 2 - (v / top) * (h - 4)).toFixed(1)] as const);
  const line = pts.map(([x, y]) => `${x},${y}`).join(' ');
  return { line, area: `M0,${h} L${line.replaceAll(' ', ' L')} L${w},${h} Z`, last: pts[pts.length - 1] };
}
