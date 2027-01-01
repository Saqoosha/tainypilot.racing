// The boards as data: our own times from the built pages and the verified flights, by the same rule as the pages (merge.ts).
import type { Parts } from "./drone";
import { best } from "./merge";
export const BOARD_NAMES: Record<string, string> = { "3": "three_laps", "10": "ten_laps", "1": "best_lap" };
export interface Own { builder: string; drone: string; date: string; times: Record<string, string>; timing: "video" | "estimate"; computer: string; sensors: string; knows: string; parts?: Parts | null }
export interface Verified { id: string; key: string; builder: string; drone: string; date: string; times: Partial<Record<string, number>>; computer: string; sensors: string; knows: string; people: number; with_ai: number; parts?: Parts | null }
interface Place { time_s: number; builder: string; drone: string; date: string; timed_by: string; computer: string; sensors: string; knows: string; parts: Parts | null; flight: string | null; data: string | null }
const TIMED = { video: "the entrant, from the video", estimate: "the entrant, from the drone's own position estimate" };

export function ranking(own: Own[], sent: Verified[], site: string) {
  const at = (p: string) => new URL(p, site).href, out: Record<string, (Place & { place: number })[]> = {};
  for (const [n, name] of Object.entries(BOARD_NAMES)) {
    const rows = [
      ...own.filter((r) => r.times[n]).map((r) => ({ key: r.builder, time: +r.times[n], value: { timed_by: TIMED[r.timing], flight: null, data: null, r } })),
      ...sent.filter((f) => f.times[n]).map((f) => ({ key: f.key, time: f.times[n]!, value: { timed_by: `${f.people} people${f.with_ai ? `, ${f.with_ai} of them with an AI` : ""}, frame by frame from the video`, flight: at(`/time-attack/flight/?id=${f.id}`), data: at(`/api/public/${f.id}`), r: f } })),
    ];
    out[name] = best<{ timed_by: string; flight: string | null; data: string | null; r: Own | Verified }>(rows).map(({ time, value: { r, ...v } }, i) => ({ place: i + 1, time_s: Math.round(time * 1000) / 1000, builder: r.builder, drone: r.drone, date: r.date, computer: r.computer, sensors: r.sensors, knows: r.knows, parts: r.parts ?? null, ...v }));
  }
  return out;
}
