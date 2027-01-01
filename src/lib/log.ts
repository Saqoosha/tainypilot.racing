// The flight data that an agent may send with a flight: laps, passes, path, details. Read by the Worker, by tools/send-flight.ts and by the pages.
// All times are seconds on the clock of the DVR file, as a player shows them. The path is in metres, in the frame of the course figure (figure.ts).
import { outline, type Geometry, type V } from "./figure";
export type Point = [t: number, x: number, y: number, z: number];
export interface Log { laps?: number[]; passes?: [opening: string, t: number][]; path?: Point[]; details?: Record<string, string>; source?: string }
export interface CourseFile { id: string; name: string; geometry: Geometry }
export class BadLog extends Error {}

const MAX = { laps: 301, passes: 5000, path: 20000, details: 20 }, no = (m: string): never => { throw new BadLog(m); };
const list = (v: unknown, name: "laps" | "passes" | "path", least: number): unknown[] => (Array.isArray(v) && v.length >= least && v.length <= MAX[name] ? v : no(`${name}: a list with ${least} to ${MAX[name]} entries`));
const rising = (t: number[], name: string) => t.forEach((x, i) => { if (!(Number.isFinite(x) && x >= 0 && x < 36000)) no(`${name}: entry ${i} has no valid time`); if (i && x <= t[i - 1]) no(`${name}: entry ${i} is not later than the one before`); });
/** One line of text. Too long is said, never cut in silence. */
const line = (v: unknown, max: number, name: string) => { const s = (typeof v === "string" || typeof v === "number" ? String(v) : "").replace(/\s+/g, " ").trim(); return s.length > max ? no(`${name}: at most ${max} characters, this has ${s.length}`) : s; };
const mm = (x: number) => Math.round(x * 1000) / 1000;

/** What was sent, checked and cut to what is known. Throws BadLog with a text that says what is wrong. */
export function readLog(v: unknown): Log | null {
  if (v == null) return null;
  if (typeof v !== "object" || Array.isArray(v)) no("log: an object");
  const b = v as Record<string, unknown>, out: Log = {};
  if (b.laps != null) { const t = list(b.laps, "laps", 2).map(Number); rising(t, "laps"); out.laps = t.map((x) => Math.round(x * 1e6) / 1e6); }
  if (b.passes != null) {
    out.passes = list(b.passes, "passes", 1).map((p, i) => (Array.isArray(p) && p.length === 2 && /^\w{1,8}$/.test(String(p[0])) ? [String(p[0]), Number(p[1])] : no(`passes: entry ${i} must be ["S", seconds]`)));
    rising(out.passes.map((p) => p[1]), "passes");
  }
  if (b.path != null) {
    const p = list(b.path, "path", 2).map((q, i) => (Array.isArray(q) && q.length === 4 && q.every((x) => typeof x === "number" && Number.isFinite(x)) && q.slice(1).every((x) => Math.abs(x) < 100) ? (q as Point) : no(`path: entry ${i} must be [seconds, x, y, z] in metres`)));
    rising(p.map((q) => q[0]), "path"); out.path = p.map((q) => [Math.round(q[0] * 1e4) / 1e4, mm(q[1]), mm(q[2]), mm(q[3])]);
  }
  if (b.details != null) {
    if (typeof b.details !== "object" || Array.isArray(b.details)) no("details: an object of short texts");
    const d = Object.entries(b.details as object).map(([k, x]) => [line(k, 40, "details, a name"), line(x, 200, `details, ${k}`)]).filter(([k, x]) => k && x);
    if (d.length > MAX.details) no(`details: at most ${MAX.details} entries`);
    if (d.length) out.details = Object.fromEntries(d);
  }
  const s = line(b.source, 300, "source"); if (s) out.source = s;
  return Object.keys(out).length ? out : null;
}

/** The part of the path between the first and the last lap mark. Without laps all of it. */
export const timed = (l: Log): Point[] => (l.path ?? []).filter((p) => !l.laps || (p[0] >= l.laps[0] && p[0] <= l.laps.at(-1)!));

/** Which of the course's openings a path crosses, in order. */
export function crossings(path: Point[], geo: Geometry): { o: string; t: number }[] {
  const used = geo.openings.filter((o) => o.used).map((o) => {
    const p = outline(o), e = (k: number) => [0, 1, 2].map((j) => p[k][j] - p[0][j]), a = e(1), b = e(Math.floor(p.length / 2));
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], drop = n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs)));
    return { id: o.id, p, n, axes: [0, 1, 2].filter((j) => j !== drop) };
  });
  const out: { o: string; t: number }[] = [];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], here: { o: string; t: number }[] = [];
    for (const { id, p, n, axes: [x, y] } of used) {
      const side = (q: Point) => n.reduce((s, c, j) => s + c * (q[j + 1] - p[0][j]), 0), sa = side(a), sb = side(b);
      if (sa > 0 === sb > 0) continue;
      const f = sa / (sa - sb), q = [0, 1, 2].map((j) => a[j + 1] + (b[j + 1] - a[j + 1]) * f) as V; let inside = false;
      p.forEach((g, k) => { const h = p[(k + 1) % p.length]; if (g[y] > q[y] !== h[y] > q[y] && q[x] < ((h[x] - g[x]) * (q[y] - g[y])) / (h[y] - g[y]) + g[x]) inside = !inside; });
      if (inside) here.push({ o: id, t: a[0] + (b[0] - a[0]) * f });
    }
    out.push(...here.sort((p, q) => p.t - q.t));
  }
  return out;
}

/** Does the path fly the course? One text for each thing that looks wrong. A path with turned axes shows up here. */
export function doubts(l: Log, c: CourseFile): string[] {
  const order = c.geometry.passes.map((p) => p.o), out: string[] = [];
  l.passes?.forEach(([o]) => { if (!order.includes(o) && !out.length) out.push(`passes: this course has no opening "${o}". Its order is ${order.join(" ")}.`); });
  if (l.passes && l.laps && !out.length) {
    const [a, z] = [l.laps[0] - 0.15, l.laps.at(-1)! - 0.15], row = l.passes.filter(([, t]) => t >= a && t < z).map(([o]) => o), n = (l.laps.length - 1) * order.length;
    if (row.length !== n || row.some((o, k) => o !== order[k % order.length])) out.push(`passes: they do not fit the laps. Expected per lap: ${order.join(" ")}. Found between the first and the last lap mark: ${row.join(" ")}.`);
  }
  if (!l.path) return out;
  if (!l.laps) return [...out, "path: without laps it cannot be checked against the course."];
  const near = 0.15, from = l.laps[0] - near, laps = l.laps.length - 1, got = crossings(l.path.filter((p) => p[0] >= from && p[0] <= l.laps!.at(-1)! + near), c.geometry), want = Array.from({ length: laps * order.length }, (_, i) => order[i % order.length]);
  const i = want.findIndex((o, k) => got[k]?.o !== o);
  if (i >= 0) out.push(`path: in lap ${Math.floor(i / order.length) + 1}, pass ${(i % order.length) + 1} should be ${want[i]}, but the path ${got[i] ? `goes through ${got[i].o} at ${got[i].t.toFixed(2)} s` : "goes through no more openings"}. Expected per lap: ${order.join(" ")}. Found: ${got.slice(0, 2 * order.length).map((g) => g.o).join(" ") || "nothing"}. Check the axes, the origin, the units and the clock.`);
  return out;
}
