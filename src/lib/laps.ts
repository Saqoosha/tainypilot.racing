// Times from marks. A mark is the time stamp (in seconds) of one frame of the recording.
export interface Mark { t: number; /** False: the lap that ends at this mark does not count. */ counts: boolean }
/** Laps between marks in order. */
export const lapsOf = (m: Mark[]) => m.slice(1).map((x, i) => ({ time: x.t - m[i].t, counts: x.counts }));
/** The fastest n laps in a row, or null. `from` is the index of the first of them. */
export function bestRow(m: Mark[], n: number): { from: number; time: number } | null {
  let best: { from: number; time: number } | null = null;
  for (let i = 0; i + n < m.length; i++) {
    if (!m.slice(i + 1, i + n + 1).every((x) => x.counts)) continue;
    const time = m[i + n].t - m[i].t;
    if (!best || time < best.time) best = { from: i, time };
  }
  return best;
}
/**
 * Laps whose length is far from the usual one (more than 10 %): mostly a mark in the wrong place, often at the first pass after takeoff. Only for a warning, they count all the same.
 * In the flights we have logs of, no lap is more than 4 % off; a first mark ten frames late made one 16 % shorter.
 */
export function oddLaps(m: Mark[]): { lap: number; short: boolean }[] {
  const l = lapsOf(m), s = l.map((x) => x.time).sort((a, b) => a - b), n = s.length, usual = (s[(n - 1) >> 1] + s[n >> 1]) / 2;
  return n < 3 ? [] : l.flatMap((x, i) => (x.counts && Math.abs(x.time / usual - 1) > 0.1 ? [{ lap: i + 1, short: x.time < usual }] : []));
}
/** Spacing of the frames: the usual step, and the gaps where at least one frame is missing. */
export function spacing(times: number[]) {
  const d = times.slice(1).map((t, i) => t - times[i]), step = [...d].sort((a, b) => a - b)[d.length >> 1] ?? 0;
  const gaps = d.filter((x) => x > 1.6 * step);
  return { step, gaps: gaps.length, longest: gaps.reduce((a, b) => Math.max(a, b), 0) };
}
