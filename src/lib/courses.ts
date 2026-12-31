// Reads every file in src/data/courses and src/data/obstacles, checks it, and works out the boards. A mistake in the data stops the build.
import type { Lang } from "../i18n/lang";
import { outline, type Geometry, type Opening, type Thing, type V } from "./figure";
export type Two = { en: string; ja: string };
export interface Result { builder: string; drone: string; date: string; times: Record<string, string>; video?: ({ url: string } & Two) | null; timing: "video" | "estimate"; computer: Two; sensors: Two; knows: Two }
export interface Obstacles { id: string; name: Two; page: string; needs: Two[]; rule: Two; floor: number; objects: Thing[]; openings: (Omit<Opening, "name" | "used"> & { name: Two })[] }
export interface Course {
  id: string; name: string; added: string; obstacles: string; summary: Two;
  author: { name: string; url: string; video?: string; time?: string; note?: Two };
  results: Result[]; order: { opening: string; at: number; text: Two }[]; path: V[];
  video?: { files: string; date: string; laps: number; total?: string; text?: Two } | { youtube: string; start: number; poster: string; label: Two; text: Two };
}
/** The boards of every course: laps in a row. The first one is the main board. */
export const BOARDS = ["3", "10", "1"];
const load = <T,>(m: Record<string, { default: unknown }>) => Object.values(m).map((x) => x.default as T);
export const sets = load<Obstacles>(import.meta.glob("../data/obstacles/*.json", { eager: true }));
export const courses = load<Course>(import.meta.glob("../data/courses/*.json", { eager: true }))
  .sort((a, b) => b.added.localeCompare(a.added) || b.id.localeCompare(a.id, "en", { numeric: true }));
export const newest = courses[0];
export const isNew = (c: Course) => c.added === newest.added;
export const setOf = (c: Course) => sets.find((s) => s.id === c.obstacles)!;

for (const c of courses) {
  const stop = (m: string): never => { throw new Error(`src/data/courses, ${c.id}: ${m}`); };
  const set = setOf(c) ?? stop(`no obstacle set "${c.obstacles}"`);
  if (!c.author?.url) stop("no author");
  c.order.forEach((s, i) => {
    const op = set.openings.find((o) => o.id === s.opening) ?? stop(`no opening "${s.opening}"`), q = c.path[s.at] ?? stop(`pass ${i + 1}: no path point ${s.at}`);
    if (i && s.at <= c.order[i - 1].at) stop(`pass ${i + 1} is out of order`);
    // The point must lie in the plane of the opening and inside its outline.
    const p = outline(op as Opening), e = (k: number) => [0, 1, 2].map((j) => p[k][j] - p[0][j]), a = e(1), b = e(Math.floor(p.length / 2));
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...n);
    if (Math.abs(n.reduce((t, x, j) => t + x * (q[j] - p[0][j]), 0) / l) > 0.02) stop(`pass ${i + 1}: the path does not cross ${s.opening} at point ${s.at}`);
    const drop = n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs))), [x, y] = [0, 1, 2].filter((j) => j !== drop);
    let inside = false;
    p.forEach((g, k) => { const h = p[(k + 1) % p.length]; if (g[y] > q[y] !== h[y] > q[y] && q[x] < ((h[x] - g[x]) * (q[y] - g[y])) / (h[y] - g[y]) + g[x]) inside = !inside; });
    if (!inside) stop(`pass ${i + 1}: the path misses ${s.opening}`);
  });
  for (const r of c.results) {
    if (!/^\d{4}-\d\d-\d\d$/.test(r.date)) stop(`${r.builder}: the date must be like 2026-12-26`);
    for (const [k, t] of Object.entries(r.times)) if (!BOARDS.includes(k) || !/^\d+\.\d+$/.test(t)) stop(`${r.builder}: bad time "${k}": "${t}"`);
  }
}
/** One board: the best row of each entrant, fastest first. */
export function board(c: Course, laps: string): (Result & { time: string })[] {
  const best = new Map<string, Result & { time: string }>();
  for (const r of c.results) { const time = r.times[laps]; if (time && !(+best.get(r.builder)?.time! <= +time)) best.set(r.builder, { ...r, time }); }
  return [...best.values()].sort((a, b) => +a.time - +b.time);
}
export const entrants = (c: Course) => new Set(c.results.map((r) => r.builder)).size;
/** True as long as only the maker of this site has a time. */
export const onlyUs = (c: Course) => c.results.every((r) => r.builder === "Saqoosha");
export const letters = (c: Course) => c.order.map((s) => s.opening);
export function geometry(lang: Lang, set: Obstacles, c?: Course): Geometry {
  const used = new Set(c ? letters(c) : set.openings.map((o) => o.id));
  return {
    floor: set.floor, objects: set.objects, path: c?.path ?? [], passes: c?.order.map((s) => ({ o: s.opening, at: s.at })) ?? [],
    openings: set.openings.map((o) => ({ ...o, name: o.name[lang], used: used.has(o.id) }) as Opening),
    start: lang === "ja" ? "スタート側" : "START SIDE",
  };
}
