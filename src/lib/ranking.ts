// The boards as data: the verified flights, by the same rule as the pages (merge.ts).
import type { Parts } from "./drone";
import { best } from "./merge";
import { timedBy } from "./timed";
export const BOARD_NAMES: Record<string, string> = { "3": "three_laps", "10": "ten_laps", "1": "best_lap" };
export interface Verified { id: string; key: string; builder: string; drone: string; date: string; times: Partial<Record<string, number>>; computer: string; sensors: string; knows: string; people: number; with_ai: number; checked: number; parts?: Parts | null }
interface Place { time_s: number; builder: string; drone: string; date: string; timed_by: string; computer: string; sensors: string; knows: string; parts: Parts | null; flight: string; data: string }

export function ranking(sent: Verified[], site: string) {
  const at = (p: string) => new URL(p, site).href, out: Record<string, (Place & { place: number })[]> = {};
  for (const [n, name] of Object.entries(BOARD_NAMES)) {
    const rows = sent.filter((f) => f.times[n]).map((f) => ({ key: f.key, time: f.times[n]!, value: f }));
    out[name] = best<Verified>(rows).map(({ time, value: f }, i) => ({
      place: i + 1, time_s: Math.round(time * 1000) / 1000, builder: f.builder, drone: f.drone, date: f.date, computer: f.computer, sensors: f.sensors, knows: f.knows, parts: f.parts ?? null,
      timed_by: timedBy(f, { measured: "{n} people, frame by frame from the video", withAi: "{n} with an AI", checkedBy: "{n} by checking the marks of another" }), flight: at(`/time-attack/flight/?id=${f.id}`), data: at(`/api/public/${f.id}`),
    }));
  }
  return out;
}
