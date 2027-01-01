// Did a lap go through every opening in order? From marks that a person sets at the passes. This is only a help for the eye: it changes no time and is not sent.
export interface Pass { /** Letter of the opening. */ o: string; t: number }
export interface LapCheck<P extends Pass> { passes: P[]; /** Place in the order where it goes wrong, or null. */ wrong: number | null; /** What should be there; null: one too many. */ want: string | null; /** Nothing marked in this lap. */ empty: boolean }

/**
 * `starts`: the marks of the laps, one more than there are laps. A mark shows the same view in every lap, but need not be the moment of the pass.
 * So the lap begins at the pass through the first opening that is closest to its mark, if one is within `near` seconds.
 */
export function checkLaps<P extends Pass>(passes: P[], starts: number[], order: string[], near = 0.3): LapCheck<P>[] {
  const p = [...passes].sort((a, b) => a.t - b.t), from = starts.map((s) => {
    let k = -1; p.forEach((x, i) => { if (x.o === order[0] && Math.abs(x.t - s) <= near && (k < 0 || Math.abs(x.t - s) < Math.abs(p[k].t - s))) k = i; });
    return k >= 0 ? k : p.filter((x) => x.t < s).length;
  });
  return starts.slice(1).map((_, i) => {
    const mine = p.slice(from[i], Math.max(from[i], from[i + 1])), k = order.findIndex((o, j) => mine[j]?.o !== o), wrong = k >= 0 ? k : mine.length > order.length ? order.length : null;
    return { passes: mine, wrong: mine.length ? wrong : null, want: wrong === null || !mine.length ? null : (order[wrong] ?? null), empty: !mine.length };
  });
}

/** Where in the order each pass is. A pass that does not fit is taken as the next one in the order with that letter, so one missed opening does not shift the rest. */
export const places = (passes: Pass[], order: string[]) => { let k = -1; return [...passes].sort((a, b) => a.t - b.t).map((p) => { for (let j = 1; j <= order.length; j++) if (order[(k + j) % order.length] === p.o) { k = (k + j) % order.length; break; } return k; }); };
/** The opening that comes after the passes so far. */
export const nextOpening = (passes: Pass[], order: string[]) => order[((places(passes, order).at(-1) ?? -1) + 1) % order.length];
/** The passes at which a lap starts: the first place of the order, not every pass through that opening. */
export const lapStarts = <P extends Pass>(passes: P[], order: string[]): P[] => { const p = [...passes].sort((a, b) => a.t - b.t), k = places(p, order); return p.filter((_, i) => k[i] === 0); };

/**
 * Is this one whole lap, opening by opening? Returns what is wrong, or null. `starts`: the marks of the laps.
 * The passes have to fill the lap: whoever takes two laps for one finds all openings in the first half of it, or twice as many.
 */
export function wholeLap(passes: Pass[], starts: number[], order: string[]): string | null {
  const got = passes.map((p) => p.o).join(" "), t = passes.map((p) => p.t); if (got !== order.join(" ")) return `a lap has ${order.length} passes, ${order.join(" ")}; given are ${passes.length}: ${got}`;
  if (t.some((x, i) => i && x <= t[i - 1])) return "the passes must be in the order in which they are flown";
  const k = starts.reduce((b, x, i) => (Math.abs(x - t[0]) < Math.abs(starts[b] - t[0]) ? i : b), 0), end = starts[k + 1];
  if (Math.abs(starts[k] - t[0]) > 0.3 || end === undefined) return "the first pass must be the one at which a marked lap starts";
  const all = [...t, end + (t[0] - starts[k])], gap = Math.max(...all.slice(1).map((x, i) => x - all[i])), lap = end - starts[k];
  if (all.at(-1)! <= t.at(-1)!) return "the last pass must be before the next lap starts";
  return gap > 0.45 * lap ? `between two passes there are ${gap.toFixed(2)} s, in a lap of ${lap.toFixed(2)} s. Does this lap hold two? Look for the view of the marks between them` : null;
}
