// Shows the data of a flight: the flown path in the course figure, the laps, the details. Used by the review and by the page of a flight.
import { HOME, prepare, scene, toCanvas, type V } from "./figure";
import { timed, type CourseFile, type Log } from "./log";
let off: AbortController | undefined;
export async function showLog(root: HTMLElement, course: string, log: Log | null, video: HTMLVideoElement) {
  off?.abort(); off = new AbortController(); const { signal } = off;
  const T = JSON.parse(root.dataset.t!), q = <E extends HTMLElement>(s: string) => root.querySelector<E>(s)!, box = root.closest<HTMLElement>(".panel") ?? root;
  box.hidden = !log; if (!log) return;
  const cell = (tag: string, text: string) => { const e = document.createElement(tag); e.textContent = text; return e; };
  const laps = log.laps ?? [], len = laps.slice(1).map((t, i) => t - laps[i]), fast = Math.min(...len);
  q(".laps").replaceChildren(...len.map((t, i) => { const li = document.createElement("li"), b = document.createElement("button"); b.type = "button"; b.className = t === fast ? "best" : ""; b.append(cell("span", T.lap.replace("{n}", String(i + 1))), cell("b", t.toFixed(3) + " s")); b.onclick = () => { video.currentTime = laps[i]; }; li.append(b); return li; }));
  q(".laphead").hidden = !len.length;
  q(".details").replaceChildren(...[...Object.entries(log.details ?? {}), ...(log.source ? [[T.source, log.source]] : [])].map(([k, v]) => { const d = document.createElement("div"); d.append(cell("dt", k), cell("dd", v)); return d; }));

  const all = timed(log), every = Math.ceil(all.length / 4000), p = all.filter((_, i) => i % every === 0), canvas = q<HTMLCanvasElement>("canvas"), c = canvas.getContext("2d"), stage = q<HTMLElement>(".stage");
  stage.hidden = true; if (p.length < 2 || !c) return;
  const r = await fetch(`/time-attack/courses/${course}.json`); if (!r.ok || signal.aborted) return;
  const geo = ((await r.json()) as CourseFile).geometry; geo.start = T.start; stage.hidden = false;
  const ready = prepare(geo, p.map((x) => x.slice(1) as V)), css = getComputedStyle(document.documentElement), fonts = { body: css.getPropertyValue("--body"), mono: css.getPropertyValue("--mono") }, view = { ...HOME };
  let size = 0, due = 0;
  const draw = () => { due = 0; if (!size) return; const t = video.currentTime, i = p.findIndex((x) => x[0] >= t); toCanvas(c, scene(ready, view, size, { drone: i > 0 ? i : undefined }), size, fonts); if (!video.paused && !signal.aborted) paint(); };
  const paint = () => { due ||= requestAnimationFrame(draw); };
  const fit = new ResizeObserver(() => { const w = canvas.clientWidth, k = Math.min(devicePixelRatio || 1, 2); if (!w) return; size = w; canvas.width = canvas.height = Math.round(w * k); c.setTransform(k, 0, 0, k, 0, 0); draw(); });
  fit.observe(canvas); signal.addEventListener("abort", () => fit.disconnect());
  const turn = (az: number, el: number) => { view.az += az; view.el = Math.min(1.5, Math.max(0.04, view.el + el)); paint(); };
  let at: [number, number] | undefined;
  canvas.addEventListener("pointerdown", (e) => { at = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); }, { signal });
  canvas.addEventListener("pointermove", (e) => { if (!at) return; turn((e.clientX - at[0]) * 0.01, (e.clientY - at[1]) * 0.008); at = [e.clientX, e.clientY]; }, { signal });
  for (const n of ["pointerup", "pointercancel"]) canvas.addEventListener(n, () => (at = undefined), { signal });
  canvas.addEventListener("keydown", (e) => { const m = ({ ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] } as Record<string, [number, number]>)[e.key]; if (m && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); turn(...m); } }, { signal });
  for (const n of ["play", "seeked", "timeupdate"]) video.addEventListener(n, paint, { signal });
}
