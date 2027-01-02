// When do measurements settle a flight? Pure functions, tested by test/verdict.test.ts.
export type Times = Partial<Record<"1" | "3" | "10", number>>;
/** `no`: why the flight does not count, or null. `step`: the time between two frames of the recording. */
export interface Measured { user_id: string; times: Times; no: string | null; step: number; /** Measured by an AI, and its person has not looked at it. Only from before 2 January 2027: now they look before it is sent. */ ai?: boolean; /** Looked at the marks of another and agreed or moved them. */ checked?: boolean; /** Had a flight on the same course when measuring. */ racer?: boolean }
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
 * Somebody may check the marks of another instead of measuring again. Then one of those who agree must have measured on their own, two for a first place.
 * At most one of those who agree may race on the same course: one other person is needed for a time, two for a first place, and one for a no.
 * An AI measures for its person, who looks at the pictures before sending: that counts like a measurement of their own. Among those who agree at least one must not be by an AI alone.
 */
export function verdict(m: Measured[], best: number | null): Verdict {
  const no = m.filter((x) => x.no), yes = m.filter((x) => !x.no), three = yes.map((x) => x.times["3"]!);
  if (no.length >= 2 && human(no) && free(no) >= 1) return { state: "rejected", reason: no[0].no === no[1].no ? no[0].no! : no.map((x) => x.no).join(",") };
  if (m.length < 2) return { state: "open", need: yes.length && first(three, best) ? 3 : 2 };
  const time = agree(three, yes.length ? tolerance(yes) : 0), record = first(three, best);
  const near = time === null ? [] : yes.filter((x) => Math.abs(x.times["3"]! - time) <= tolerance(yes)), alone = near.filter((x) => !x.checked).length >= (record ? 2 : 1), fair = free(near) >= (record ? 2 : 1);
  if (time !== null && (yes.length >= 3 || !record) && human(near) && alone && fair) {
    const times: Times = {};
    for (const k of ["1", "3", "10"] as const) {
      const v = yes.flatMap((x) => x.times[k] ?? []), t = v.length === yes.length ? agree(v, tolerance(yes)) : null;
      if (t !== null) times[k] = Math.round(t * 1000) / 1000;
    }
    return { state: "verified", times };
  }
  return m.length < 3 || !human(m) || (human(near) && !(alone && fair)) || (no.length >= 2 && !free(no)) ? { state: "open", need: Math.max(3, m.length + 1) } : { state: "check" };
}
/** May the next person check marks instead of measuring? Only where nobody said no, and what there is agrees and is enough for it. */
export function checkable(m: Measured[], best: number | null): boolean {
  const own = m.filter((x) => !x.checked).map((x) => x.times["3"]!); if (!own.length || m.some((x) => x.no)) return false;
  return own.length === 1 ? !first(own, best) : agree(own, tolerance(m)) !== null;
}
/** How many of them do not race on this course. */
const free = (m: Measured[]) => m.filter((x) => !x.racer).length;
const human = (m: Measured[]) => m.some((x) => !x.ai);
const first = (three: number[], best: number | null) => best === null || Math.min(...three) < best;
