// When do measurements settle a flight? Pure functions, tested by test/verdict.test.ts.
export type Times = Partial<Record<"1" | "3" | "10", number>>;
/** `no`: why the flight does not count, or null. `step`: the time between two frames of the recording. */
export interface Measured { user_id: string; times: Times; no: string | null; step: number; /** Measured by an AI for this person. */ ai?: boolean }
export type Verdict = { state: "open"; need: number } | { state: "verified"; times: Times } | { state: "rejected"; reason: string } | { state: "check" };

/** Same frame at both ends, or one frame apart. The 1.2 leaves room for time stamps that are not perfectly even. */
export const tolerance = (m: Measured[]) => 1.2 * Math.max(...m.map((x) => x.step));

/** One time out of several, or null when they do not agree. Two: their mean. Three: the middle one, if another is close to it. */
export function agree(values: number[], tol: number): number | null {
  const v = [...values].sort((a, b) => a - b), n = v.length;
  if (n < 2) return null;
  if (n === 2) return v[1] - v[0] <= tol ? (v[0] + v[1]) / 2 : null;
  const m = n >> 1;
  return Math.min(v[m] - v[m - 1], v[m + 1] - v[m]) <= tol ? v[m] : null;
}

/**
 * Two people settle a flight, three when they differ or when it would be the fastest on the board (`best`, null: empty board).
 * A frame apart is agreement. Whatever three people cannot settle goes to the organiser.
 * An AI measures for its person like that person. But among those who agree at least one must have measured without an AI; until then it stays open.
 */
export function verdict(m: Measured[], best: number | null): Verdict {
  const no = m.filter((x) => x.no), yes = m.filter((x) => !x.no), three = yes.map((x) => x.times["3"]!);
  if (no.length >= 2 && human(no)) return { state: "rejected", reason: no[0].no === no[1].no ? no[0].no! : no.map((x) => x.no).join(",") };
  if (m.length < 2) return { state: "open", need: yes.length && first(three, best) ? 3 : 2 };
  const time = agree(three, yes.length ? tolerance(yes) : 0), record = first(three, best);
  if (time !== null && (yes.length >= 3 || !record) && human(yes.filter((x) => Math.abs(x.times["3"]! - time) <= tolerance(yes)))) {
    const times: Times = {};
    for (const k of ["1", "3", "10"] as const) {
      const v = yes.flatMap((x) => x.times[k] ?? []), t = v.length === yes.length ? agree(v, tolerance(yes)) : null;
      if (t !== null) times[k] = Math.round(t * 1000) / 1000;
    }
    return { state: "verified", times };
  }
  return m.length < 3 || !human(m) ? { state: "open", need: Math.max(3, m.length + 1) } : { state: "check" };
}
const human = (m: Measured[]) => m.some((x) => !x.ai);
const first = (three: number[], best: number | null) => best === null || Math.min(...three) < best;
