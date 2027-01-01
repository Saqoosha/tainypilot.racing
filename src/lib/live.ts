// The boards are built with our own times. This adds the flights that people sent and others measured: the best one of each entrant, sorted in.
import { partRows, type Parts } from "./drone";
import { inLanguage } from "./setup";
import { best, type Row } from "./merge";

export interface Sent { id: string; course: string; key: string; builder: string; drone: string; date: string; times: Record<string, number>; computer: string; sensors: string; knows: string; people: number; with_ai: number; parts?: Parts | null }
let sent: Promise<Sent[]> | undefined;
/** One request for a page, however many boards it has. Without the Worker (plain preview) the built boards stay as they are. */
const load = () => (sent ??= fetch("/api/board").then(async (r) => (r.ok && r.headers.get("content-type")?.includes("json") ? ((await r.json()) as { flights: Sent[] }).flights : []), () => []));

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "", ...kids: (Node | string)[]) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...(text ? [text] : []), ...kids); return e; };

function line(f: Sent, laps: string, T: Record<string, string>, short: boolean) {
  const date = el("time", "", new Date(f.date + "T00:00:00Z").toLocaleDateString(T.locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })), a = el("a", "", T.watch); date.dateTime = f.date; a.href = `${T.flight}?id=${f.id}`;
  const face = el("img"); face.alt = ""; face.width = face.height = 40; face.onerror = () => face.remove(); face.src = `/api/public/${f.id}/face`;
  const li = el("li", "", "", el("span", "place num"), el("p", "time", "", el("b", "num", f.times[laps].toFixed(3)), el("small", "", "s")), el("p", "who", "", face, el("b", "", f.builder), el("span", "", f.drone)), el("p", "", "", el("span", "l", T.date), date), el("p", "", "", el("span", "l", T.video), a));
  if (!short) li.append(el("details", "", "", el("summary", "", T.setup), el("dl", "", "", ...([[T.timed, (f.with_ai ? T.measuredAi : T.measured).replace("{n}", String(f.people)).replace("{a}", String(f.with_ai))], [T.computer, inLanguage(f.computer)], [T.sensors, inLanguage(f.sensors)], [T.knows, inLanguage(f.knows)], ...partRows(f.parts)] as [string, string][]).map(([t, d]) => el("div", "", "", el("dt", "", t), el("dd", "", d))))));
  return li;
}

export async function fill() {
  const all = await load(); if (!all.length) return;
  for (const ol of document.querySelectorAll<HTMLElement>("ol[data-board]")) {
    const { board: laps, course } = ol.dataset as Record<string, string>, T = JSON.parse(ol.dataset.t!), rows: Row<HTMLElement>[] = [...ol.querySelectorAll<HTMLElement>("li[data-key]")].map((li) => ({ key: li.dataset.key!, time: +li.dataset.time!, value: li }));
    for (const f of all) if (f.course === course && f.times[laps]) rows.push({ key: f.key, time: f.times[laps], value: line(f, laps, T, ol.classList.contains("short")) });
    if (!rows.length) continue;
    ol.replaceChildren(...best(rows).map((r, i) => { r.value.querySelector(".place")!.textContent = String(i + 1); return r.value; }));
  }
  for (const e of document.querySelectorAll<HTMLElement>("[data-entrants]")) {
    const keys = new Set([...JSON.parse(e.dataset.keys!), ...all.filter((f) => f.course === e.dataset.entrants).map((f) => f.key)]);
    e.textContent = (keys.size === 1 ? e.dataset.one! : e.dataset.many!).replace("{n}", String(keys.size));
  }
  // "So far only our own times": not true any more once somebody else is on that board ("*": on any).
  for (const e of document.querySelectorAll<HTMLElement>("[data-alone]")) if (all.some((f) => f.key !== "Saqoosha" && (e.dataset.alone === "*" || e.dataset.alone === f.course))) e.hidden = true;
}
