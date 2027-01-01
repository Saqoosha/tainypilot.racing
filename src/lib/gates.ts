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
const places = (passes: Pass[], order: string[]) => { let k = -1; return [...passes].sort((a, b) => a.t - b.t).map((p) => { for (let j = 1; j <= order.length; j++) if (order[(k + j) % order.length] === p.o) { k = (k + j) % order.length; break; } return k; }); };
/** The opening that comes after the passes so far. */
export const nextOpening = (passes: Pass[], order: string[]) => order[((places(passes, order).at(-1) ?? -1) + 1) % order.length];
/** The passes at which a lap starts: the first place of the order, not every pass through that opening. */
export const lapStarts = <P extends Pass>(passes: P[], order: string[]): P[] => { const p = [...passes].sort((a, b) => a.t - b.t), k = places(p, order); return p.filter((_, i) => k[i] === 0); };
