// Fills the boards with the flights that people sent and others measured: the best one of each entrant, sorted.
import { partRows, type Parts } from "./drone";
import { inLanguage } from "./setup";
import { best, type Row } from "./merge";

export interface Sent { id: string; course: string; key: string; builder: string; drone: string; date: string; times: Record<string, number>; computer: string; sensors: string; knows: string; people: number; with_ai: number; parts?: Parts | null }
interface Board { flights: Sent[]; /** For each course: how many flights nobody has settled yet. */ waiting: Record<string, number> }
let asked: Promise<Board> | undefined;
/** One request for a page, however many boards it has. Without the Worker (plain preview) the boards stay empty. */
const load = () => (asked ??= fetch("/api/board").then(async (r) => (r.ok && r.headers.get("content-type")?.includes("json") ? ((await r.json()) as Board) : { flights: [], waiting: {} }), () => ({ flights: [], waiting: {} })));

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "", ...kids: (Node | string)[]) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...(text ? [text] : []), ...kids); return e; };

function line(f: Sent, laps: string, T: Record<string, string>, short: boolean) {
  const date = el("time", "", new Date(f.date + "T00:00:00Z").toLocaleDateString(T.locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })), a = el("a", "", T.watch); date.dateTime = f.date; a.href = `${T.flight}?id=${f.id}`;
  const face = el("img"); face.alt = ""; face.width = face.height = 40; face.onerror = () => face.remove(); face.src = `/api/public/${f.id}/face`;
  const li = el("li", "", "", el("span", "place num"), el("p", "time", "", el("b", "num", f.times[laps].toFixed(3)), el("small", "", "s")), el("p", "who", "", face, el("b", "", f.builder), el("span", "", f.drone)), el("p", "", "", el("span", "l", T.date), date), el("p", "", "", el("span", "l", T.video), a));
  if (!short) li.append(el("details", "", "", el("summary", "", T.setup), el("dl", "", "", ...([[T.timed, (f.with_ai ? T.measuredAi : T.measured).replace("{n}", String(f.people)).replace("{a}", String(f.with_ai))], [T.computer, inLanguage(f.computer)], [T.sensors, inLanguage(f.sensors)], [T.knows, inLanguage(f.knows)], ...partRows(f.parts)] as [string, string][]).map(([t, d]) => el("div", "", "", el("dt", "", t), el("dd", "", d))))));
  return li;
}

export async function fill() {
  const { flights, waiting } = await load();
  for (const ol of document.querySelectorAll<HTMLElement>("ol[data-board]")) {
    const { board: laps, course } = ol.dataset as Record<string, string>, T = JSON.parse(ol.dataset.t!), n = waiting[course] ?? 0;
    const rows: Row<HTMLElement>[] = flights.filter((f) => f.course === course && f.times[laps]).map((f) => ({ key: f.key, time: f.times[laps], value: line(f, laps, T, ol.classList.contains("short")) }));
    // Which boards a waiting flight will be on nobody knows yet, but every one has three laps.
    ol.replaceChildren(...(rows.length ? best(rows).map((r, i) => { r.value.querySelector(".place")!.textContent = String(i + 1); return r.value; }) : [el("li", "none", n && laps === "3" ? T.waiting.replace("{n}", String(n)) : T.none)]));
  }
  for (const e of document.querySelectorAll<HTMLElement>("[data-entrants]")) {
    const n = new Set(flights.filter((f) => f.course === e.dataset.entrants).map((f) => f.key)).size;
    e.textContent = (n === 1 ? e.dataset.one! : e.dataset.many!).replace("{n}", String(n));
  }
}
