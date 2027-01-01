// A verified flight for everybody: its times and its two videos.
import { partRows, type Parts } from "./drone";
import { inLanguage } from "./setup";
import { showLog } from "./flightlog";
import type { Log } from "./log";
export async function start(root: HTMLElement) {
  const T = JSON.parse(root.dataset.t!), $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E, id = new URL(location.href).searchParams.get("id") ?? "";
  const r = await fetch(`/api/public/${encodeURIComponent(id)}`).catch(() => null);
  if (!r?.ok) { $("say").textContent = r?.status === 404 ? T.gone : T.broken; return; }
  const f = (await r.json()) as { id: string; course: string; course_name: string; builder: string; drone: string; date: string; times: Record<string, number>; computer: string; sensors: string; knows: string; people: number; with_ai: number; log: Log | null; parts: Parts | null };
  document.title = `${f.course_name}: ${f.builder} | tAInyPilot`; $("title").textContent = f.builder; $("say").textContent = `${f.course_name}, ${f.drone}, ${new Date(f.date + "T00:00:00Z").toLocaleDateString(T.locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}`;
  $<HTMLAnchorElement>("course").href = `${T.base}${f.course}/`; $("course").textContent = f.course_name;
  const pair = (t: string, d: string, big = false) => { const v = document.createElement("div"), dt = document.createElement("dt"), dd = document.createElement("dd"); dt.textContent = t; if (big) { const b = document.createElement("b"), s = document.createElement("small"); b.className = "num"; b.textContent = d; s.textContent = "s"; dd.append(b, s); } else dd.textContent = d; v.append(dt, dd); return v; };
  $("times").replaceChildren(...["3", "10", "1"].filter((k) => f.times[k]).map((k) => pair(T.laps[k], f.times[k].toFixed(3), true)));
  $("setup").replaceChildren(pair(T.timed, (f.with_ai ? T.measuredAi : T.measured).replace("{n}", String(f.people)).replace("{a}", String(f.with_ai))), pair(T.computer, inLanguage(f.computer)), pair(T.sensors, inLanguage(f.sensors)), pair(T.knows, inLanguage(f.knows)));
  const rows = partRows(f.parts); $("partsbox").hidden = !rows.length; $("parts").replaceChildren(...rows.map(([t, d]) => pair(t, d)));
  for (const k of ["outside", "dvr"]) {
    const v = $<HTMLVideoElement>(k), src = `/api/public/${f.id}/video/${k}`; $<HTMLAnchorElement>(`${k}-get`).href = src;
    // MPEG-TS, MKV and some codecs do not play in every browser. The file can still be had.
    v.onerror = () => { v.hidden = true; $(`${k}-no`).hidden = false; }; v.src = src;
  }
  $("flight").hidden = false;
  await showLog(document.querySelector<HTMLElement>(".log")!, f.course, f.log, $<HTMLVideoElement>("dvr"));
}
