// The lap timer page. mediabunny reads the file in the browser: the time stamp of every frame, and the picture of exactly that frame.
import { ALL_FORMATS, BlobSource, CanvasSink, EncodedPacketSink, Input, type Source } from "mediabunny";
import { SIZE, SMALL, look, moving, passes } from "./autolap";
import { pair } from "./pair";
import { remote } from "./remote";
import { allowing } from "./allow";
import { checkLaps, lapStarts, nextOpening, places, type Pass } from "./gates";
import { bestRow, lapsOf, oddLaps, spacing, type Mark } from "./laps";
import { review } from "./review";
import { guide } from "./guide";

const AROUND = 12, KEEP = 72, WIDTH = 1280;
type Shot = Mark & { i: number; pic: HTMLCanvasElement; /** Placed by the program, not by a person. */ found?: boolean; /** Set with G, mostly while the video plays: some frames late. Has to be put right before sending. */ rough?: boolean };

export function start(root: HTMLElement) {
  const T = JSON.parse(root.dataset.t!) as Record<string, any>, $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
  const view = $<HTMLCanvasElement>("view"), ctx = view.getContext("2d")!, seek = $<HTMLInputElement>("seek"), file = $<HTMLInputElement>("file");
  let input: Input | undefined, sink: CanvasSink | undefined, times: number[] = [], name = "", step = 0;
  let at = 0, shown = -1, busy = false, playing = 0, speed = 0.5, opened = 0, marks: Shot[] = [], ref: Shot | undefined;
  /** For the search: every frame as numbers, made once for a file. `maybe`: frames a person should look at. */
  let small: ((tell: (percent: number) => void) => Promise<Float32Array | null>) | undefined, looks: Float32Array | null = null, maybe: number[] = [], searching = false;
  const cache = new Map<number, ImageBitmap>(), lead = guide(root, T), sent = review(T, () => ({ marks, step }), (m) => take(m), () => { if (!sent.flight?.may || sent.checking || sent.draft) lead.end(); }, async (m, name) => { await take(m, name, false); $("result").scrollIntoView({ block: "start" }); });
  const s3 = (t: number) => t.toFixed(3);
  /** The marks came from somebody else or from an AI: their pictures are compared. */
  const judging = () => sent.checking || !!sent.draft;
  /** One step back: everything that changes a mark keeps what was there before. */
  let past: { marks: Shot[]; opens: (Pass & { i: number })[] }[] = [], aligned = false;
  const keepPast = () => { past.push({ marks: marks.map((m) => ({ ...m })), opens: [...opens] }); if (past.length > 60) past.shift(); $("undo").hidden = false; };
  function undo() { const p = past.pop(); $("undo").hidden = !past.length; if (!p) return; const i = ref?.i; marks = p.marks; opens = p.opens; ref = marks.find((m) => m.i === i); list(); label(); flash("↶", T.undone); }
  /** Marks at the openings, for a flight whose course is known. Only to look at. */
  let opens: (Pass & { i: number })[] = [], order: string[] = []; const openers = [...$("gates").querySelectorAll<HTMLButtonElement>("[data-open]")];
  function openAt(o: string) {
    if (!order.includes(o) || shown < 0 || !times.length) return;
    if (shown !== at) return; // still decoding. While it plays both are the same
    keepPast(); const old = opens.find((p) => p.i === shown && p.o === o); opens = old ? opens.filter((p) => p !== old) : [...opens, { o, t: times[shown], i: shown }].sort((a, b) => a.i - b.i);
    if (starts()) list(); else gates(); label();
    const first = lapStarts(opens, order), from = first.filter((p) => p.i <= shown).at(-1), lap = from && !old && from.i === shown ? marks.findIndex((m) => Math.abs(m.t - from.t) <= 0.3) : -1;
    flash(o, old ? T.takenOff : lap === 0 ? T.start : lap > 0 ? `${T.lap} ${lap}: ≈ ${(marks[lap].t - marks[lap - 1].t).toFixed(2)} s` : from ? `${opens.filter((p) => p.i >= from.i && p.i <= shown).length} / ${order.length}` : "", openers.find((b) => b.dataset.open === o)?.className, !!old);
    if (opens.at(-1)?.i === shown) $("gatelaps").scrollTop = $("gatelaps").scrollHeight;
  }
  /** The pass at which a lap starts also marks the lap, and takes that mark back when it was no start after all. True: the marks have changed. */
  function starts() {
    if (judging()) return false;
    const s = lapStarts(opens, order), n = marks.length; marks = marks.filter((m) => !m.rough || s.some((p) => p.i === m.i)); let change = marks.length !== n;
    const p = s.find((p) => p.i === shown); if (p && marks.every((m) => Math.abs(m.t - p.t) > 0.3)) { add(shown, view).rough = true; aligned = false; change = true; }
    return change;
  }
  /** What was just marked, large on the picture for a moment: nobody has to look away from the video. */
  let fading = 0;
  function flash(big: string, small: string, color = "", off = false) {
    const box = $("flash"), b = document.createElement("b"), s = document.createElement("span"); b.textContent = big; b.className = color; s.textContent = small; b.classList.toggle("off", off);
    box.replaceChildren(b, ...(small ? [s] : [])); box.hidden = false; clearTimeout(fading); fading = window.setTimeout(() => { box.hidden = true; }, 900);
  }
  function gates() {
    const chip = (p: Pass & { i: number }, bad: boolean) => { const b = document.createElement("button"); b.type = "button"; b.textContent = p.o; b.className = bad ? "bad" : ""; b.setAttribute("aria-label", T.at.replace("{o}", p.o).replace("{s}", s3(p.t - times[0]))); b.onclick = () => { stop(); go(p.i); }; return b; };
    const row = (name: string, kids: (Node | string)[], text = "", cls = "") => { const li = document.createElement("li"), b = document.createElement("b"), s = document.createElement("span"); b.textContent = name; s.textContent = text; s.className = cls; li.append(b, ...kids, ...(text ? [s] : [])); return li; };
    const laps = checkLaps(opens, marks.map((m) => m.t), order), inside = new Set(laps.flatMap((l) => l.passes)), rest = opens.filter((p) => !inside.has(p));
    $("makelaps").hidden = lapStarts(opens, order).length < 2 || !unmarked().length; 
    $("gatelaps").replaceChildren(...(opens.length ? [
      ...laps.map((l, k) => row(`${T.lap} ${k + 1}${sent.checking ? "" : `, ${marks[k].rough || marks[k + 1].rough ? "≈ " : ""}${s3(marks[k + 1].t - marks[k].t)} s`}`, l.passes.map((p, i) => chip(p, i === l.wrong)), l.empty ? T.none : l.wrong === null ? T.good : l.want ? T.wrong.replace("{want}", l.want).replace("{n}", String(l.wrong + 1)) : T.more.replace("{n}", String(l.wrong)), l.empty || l.wrong !== null ? "" : "ok")),
      ...(rest.length ? [row(laps.length ? "…" : "", rest.map((p) => chip(p, false)))] : []),
    ] : []));
  }
  openers.forEach((b) => (b.onclick = () => openAt(b.dataset.open!)));
  /** The opening that the flying order has next, seen from the frame on screen. */
  const coming = () => nextOpening(opens.filter((p) => p.i < shown), order);
  const pass = () => { if (order.length && !opens.some((p) => p.i === shown)) openAt(coming()); };
  $("passed").onclick = pass;
  /** Lap starts that have no lap mark near them yet. */
  const unmarked = () => lapStarts(opens, order).filter((p) => marks.every((m) => Math.abs(m.t - p.t) > 0.3));
  $("makelaps").onclick = async () => {
    const id = opened, p = unmarked(); let n = 0; if (!sink || !p.length) return; stop(); keepPast(); aligned = false;
    try { for await (const w of sink.canvasesAtTimestamps(p.map((x) => x.t))) { if (id !== opened) return; const i = p[n++].i; if (w && !marks.some((m) => m.i === i)) add(i, w.canvas).rough = true; } list(); } catch (e) { if (id === opened) { console.error(e); say(T.broken); } }
  };
  /** The lap mark beside the frame on screen, to put it right after marking while the video plays. */
  const beside1 = () => { const k = marks.reduce((b, m, i) => (b < 0 || Math.abs(m.t - times[shown]) < Math.abs(marks[b].t - times[shown]) ? i : b), -1); return k >= 0 && marks[k].i !== shown && Math.abs(marks[k].t - times[shown]) < 0.5 ? k : -1; };
  $("movemark").onclick = () => { const k = beside1(); if (k < 0 || shown !== at) return; stop(); keepPast(); const old = marks[k]; marks.splice(k, 1); const m = add(shown, view); m.counts = old.counts; if (ref === old) ref = m; list(); label(); flash("M", T.moved.replace("{n}", String(marks.indexOf(m) + 1)), "yellow"); };

  const clear = () => { for (const b of cache.values()) b.close(); cache.clear(); };
  /** Index of the frame that is on screen at time t. */
  const indexAt = (t: number) => { let a = 0, b = times.length - 1; while (a < b) { const m = (a + b + 1) >> 1; times[m] <= t + 1e-6 ? (a = m) : (b = m - 1); } return a; };
  const keep = async (i: number, c: HTMLCanvasElement | OffscreenCanvas, id: number) => {
    const b = await createImageBitmap(c);
    if (id !== opened) return b.close();
    cache.get(i)?.close(); cache.delete(i); cache.set(i, b);
    for (const k of cache.keys()) { if (cache.size <= KEEP) break; if (k !== at && k !== i) { cache.get(k)!.close(); cache.delete(k); } }
  };
  function paint(i: number) {
    const b = cache.get(i); if (!b) return false;
    if (view.width !== b.width || view.height !== b.height) { view.width = b.width; view.height = b.height; }
    ctx.drawImage(b, 0, 0); shown = i; label(); both.show(times[i]); return true;
  }
  function label() {
    $("sec").textContent = s3(times[shown] - times[0]); $("frame").textContent = `${T.frame} ${shown + 1} / ${times.length}`;
    if (document.activeElement !== seek || playing) seek.value = String(at);
    [...$("marks").children].forEach((li, k) => li.classList.toggle("now", marks[k]?.i === shown));
    where(); if (order.length) $("passed").textContent = `${T.passed.replace("{o}", coming())} (G)`;
    const near = beside1(); $("movemark").hidden = near < 0 || !!playing; if (near >= 0) $("movemark").textContent = T.moveIt.replace("{n}", String(near + 1));
    for (const b of openers) b.setAttribute("aria-pressed", String(opens.some((p) => p.i === shown && p.o === b.dataset.open)));
  }
  /** Shows frame `at`. While it decodes, `at` may move on; the loop then goes to the newest one. */
  async function show() {
    if (busy || !sink) return; busy = true; const id = opened;
    try {
      while (id === opened && shown !== at) {
        const i = at;
        if (paint(i)) continue;
        const a = Math.max(0, i - AROUND), b = Math.min(times.length - 1, i + AROUND);
        for await (const w of sink.canvases(times[a], b + 1 < times.length ? times[b + 1] - 1e-6 : Infinity)) {
          if (id !== opened) break;
          const k = indexAt(w.timestamp); await keep(k, w.canvas, id);
          if (k === i) paint(i);
          if (Math.abs(at - i) > AROUND) break;
        }
        if (id === opened && at === i && shown !== i) { say(T.broken); break; }
      }
    } catch (e) { if (id === opened) { console.error(e); say(T.broken); } }
    busy = false;
    if (id !== opened && sink) show();
  }
  const go = (i: number) => { if (!times.length) return; at = Math.max(0, Math.min(times.length - 1, i)); seek.value = String(at); show(); };
  const say = (t: string) => { $("say").textContent = t; };

  const both = pair(root, T, () => (shown >= 0 && times.length ? times[shown] : null), () => stop(), (t) => go(indexAt(t)), (_, linked) => { cube(); if (linked) lead.linked(); });
  /** The cube stands beside the two videos where there is room for it, otherwise in its own place further down. */
  const roomy = matchMedia("(min-width: 60rem)"), figure = () => $("measure").querySelector<HTMLElement>("#cubeslot .fig3") ?? $("side").querySelector<HTMLElement>("[data-course]:not([hidden]) .fig3");
  function cube() {
    const old = $("cubeslot").querySelector<HTMLElement>(".fig3"), now = [...$("side").querySelectorAll<HTMLElement>("[data-course]")].find((d) => !d.hidden), here = root.classList.contains("sidebyside") && roomy.matches && !!now;
    if (old && (!here || old.dataset.home !== now!.dataset.course)) $("side").querySelector(`[data-course="${old.dataset.home}"]`)!.prepend(old);
    const fig = here ? now!.querySelector<HTMLElement>(".fig3") : null; if (fig) { fig.dataset.home = now!.dataset.course; $("cubeslot").append(fig); }
    root.classList.toggle("withcube", here);
  }
  roomy.addEventListener("change", cube);
  /** Tells the cube where the drone is: after which opening, and how far on the way to the next one where that is marked too. */
  let told = "";
  function where() {
    if (!order.length || shown < 0) return; const p = [...opens].sort((a, b) => a.t - b.t), k = places(p, order), j = p.filter((x) => x.i <= shown).length - 1, step = j < 0 ? -1 : k[j], then = (step + 1) % order.length;
    const part = j >= 0 && p[j + 1] && k[j + 1] === then ? (times[shown] - p[j].t) / (p[j + 1].t - p[j].t) : undefined, d = { step, next: order[then], part }, key = JSON.stringify([d, j]);
    if (key !== told) { told = key; figure()?.dispatchEvent(new CustomEvent("where", { detail: d })); }
  }
  function stop() { const was = playing; playing = 0; $("play").textContent = T.play; if (was && shown >= 0 && times.length) { label(); both.stop(times[shown]); } }
  async function play() {
    if (!sink) return;
    if (playing) { stop(); return go(shown); }
    if (at >= times.length - 1) at = 0;
    const run = (playing = Date.now() + Math.random()), id = opened, from = at; $("play").textContent = T.pause;
    let t0 = 0, last = from; both.play(times[from], speed);
    try {
      for await (const w of sink.canvases(times[from])) {
        t0 ||= performance.now();
        const wait = ((w.timestamp - times[from]) / speedOf(run)) * 1000 - (performance.now() - t0);
        if (wait > 3) await new Promise((r) => setTimeout(r, wait));
        if (playing !== run || id !== opened) return;
        last = indexAt(w.timestamp); await keep(last, w.canvas, id);
        if (playing !== run || id !== opened) return;
        at = last; paint(last);
      }
    } catch (e) { console.error(e); say(T.broken); }
    if (playing === run) stop();
  }
  let runSpeed: [number, number] = [0, 0];
  const speedOf = (run: number) => { if (runSpeed[0] !== run) runSpeed = [run, speed]; return runSpeed[1]; };

  function mark() {
    if (shown < 0 || !times.length) return;
    if (shown !== at || marks.some((m) => m.i === shown)) return;
    keepPast(); // Beside a mark that came from G this is the exact frame of the same pass.
    const near = marks.find((m) => m.rough && Math.abs(m.t - times[shown]) < 0.3); marks = marks.filter((m) => m !== near);
    const m = add(shown, view); if (near) m.counts = near.counts; if (near && ref === near) ref = m; list(); flash("M", T.markN.replace("{n}", String(marks.indexOf(m) + 1)), "yellow");
  }
  function add(i: number, from: HTMLCanvasElement | OffscreenCanvas, found = false) {
    const pic = document.createElement("canvas"); pic.width = 640; pic.height = Math.round((640 * from.height) / from.width);
    pic.getContext("2d")!.drawImage(from, 0, 0, pic.width, pic.height);
    const m = { i, t: times[i], counts: true, pic, found }; marks.push(m); marks.sort((a, b) => a.i - b.i); return m;
  }
  /** The marks of another, to be checked: they replace what is there. `of`: only looked at, with a name. */
  async function take(m: Mark[], of = "", hide = true) {
    const id = opened; stop(); marks = []; past = []; $("undo").hidden = true; ref = undefined; maybe = []; $("pairs").textContent = T.loadingMarks; root.classList.toggle("hide-times", hide); $("whose").hidden = !of; $("whose").textContent = T.whose.replace("{name}", of);
    const at = m.map((x) => indexAt(x.t)); let n = 0;
    for await (const w of sink!.canvasesAtTimestamps(at.map((i) => times[i]))) { if (id !== opened) return; const k = n++; if (w) add(at[k], w.canvas).counts = m[k].counts; }
    list(); if (!of) await between(id);
  }
  /** Does the view of the marks come again between them? Then two laps were taken for one: every picture looks right, and the time is twice as long. */
  let again: number[] | null = null, hints: number[] = [];
  async function between(id: number) {
    const box = $("between"), say = (t: string, bad = false) => { box.textContent = t; box.classList.toggle("bad", bad); }; again = null; hints = []; say(T.lookingBetween.replace("{p}", "0")); searching = true;
    try {
      looks ??= await small!((p) => say(T.lookingBetween.replace("{p}", String(p)))); if (id !== opened || !looks) return;
      const all = marks.map((m) => m.i), found = new Set<number>(); // from two of the marks: one alone may have a poor view
      for (const i of [all[all.length >> 1], all[1] ?? all[0]]) { const r = passes(looks, times, i, all); hints.push(...[...r.sure, ...r.maybe].filter((j) => j < all[0] || j > all.at(-1)!)); for (const j of r.sure) if (j > all[0] && j < all.at(-1)! && ![...found].some((x) => Math.abs(times[x] - times[j]) < 0.3)) found.add(j); }
      again = [...found].sort((a, b) => a - b); searching = false; list();
    } catch (e) { if (id === opened) { console.error(e); say(T.notSearched, true); } } finally { if (id === opened) searching = false; }
  }
  /** A lap before the first mark and one after the last: whoever measured may have left them out, and nothing between the marks shows that. */
  function ends() {
    const laps = lapsOf(marks).map((l) => l.time).sort((a, b) => a - b), lap = laps[laps.length >> 1]; $("endsbox").hidden = !judging() || !lap; if (!lap) return;
    $("ends").replaceChildren(...([[marks[0].t - lap, T.oneBefore], [marks.at(-1)!.t + lap, T.oneAfter]] as [number, string][]).filter(([t]) => t >= times[0] && t <= times.at(-1)!).map(([t, name]) => {
      const i = hints.filter((j) => Math.abs(times[j] - t) < 0.2 * lap).sort((a, b) => Math.abs(times[a] - t) - Math.abs(times[b] - t))[0] ?? indexAt(t), b = document.createElement("button");
      b.type = "button"; b.className = "btn"; b.textContent = name.replace("{s}", s3(times[i] - times[0])); b.onclick = () => { stop(); go(i); $("work").scrollIntoView({ block: "start" }); }; return b;
    }));
  }
  function betweens() {
    ends();
    if (!again) return; const left = again.filter((i) => marks.every((m) => Math.abs(m.t - times[i]) > 0.25)), box = $("between"); box.textContent = left.length ? T.between : T.noneBetween; box.classList.toggle("bad", !!left.length);
    $("betweenlist").replaceChildren(...left.map((i) => { const b = document.createElement("button"); b.type = "button"; b.className = "btn"; b.textContent = `${s3(times[i] - times[0])} s`; b.onclick = () => { stop(); go(i); $("work").scrollIntoView({ block: "start" }); }; return b; }));
  }
  /** One picture for each mark, large enough to compare. */
  function pairs() {
    if (!judging()) return;
    $("pairs").replaceChildren(...marks.map((m, k) => {
      const li = document.createElement("li"), pic = document.createElement("button"), c = document.createElement("canvas"), row = document.createElement("div"), b = document.createElement("b"); c.width = m.pic.width; c.height = m.pic.height; c.getContext("2d")!.drawImage(m.pic, 0, 0);
      pic.type = "button"; pic.className = "pic"; pic.setAttribute("aria-label", T.markN.replace("{n}", String(k + 1))); pic.append(c); pic.onclick = () => { stop(); go(m.i); $("work").scrollIntoView({ block: "start" }); }; b.textContent = T.markN.replace("{n}", String(k + 1)); row.append(b);
      for (const d of [-1, 1]) { const x = document.createElement("button"); x.type = "button"; x.className = "btn"; x.textContent = d < 0 ? "−1" : "+1"; x.onclick = () => nudge(m, d); row.append(x); }
      li.append(pic, row); return li;
    }));
  }
  async function nudge(m: Shot, d: number) {
    const id = opened, i = m.i + d; if (!sink || i < 0 || i >= times.length || marks.some((x) => x.i === i)) return;
    const w = await sink.getCanvas(times[i]); if (!w || id !== opened || !marks.includes(m)) return; keepPast();
    marks = marks.filter((x) => x !== m); const n = add(i, w.canvas); n.counts = m.counts; if (ref === m) ref = n; list();
  }
  /** One lap of an AI's measurement, opening by opening. It gives one lap; in the others each place is worked out from its share of the lap, so it can be some frames off. */
  async function openings(lap: number) {
    const d = sent.draft, id = opened, p = d?.passes ?? []; $("openbox").hidden = !p.length; if (!p.length || !sink) return;
    const m = d!.marks.map((x) => x.t), own = m.reduce((b, t, i) => (i < m.length - 1 && Math.abs(t - p[0].t) < Math.abs(m[b] - p[0].t) ? i : b), 0), k = lap < 0 ? own : lap, scale = (m[k + 1] - m[k]) / (m[own + 1] - m[own]);
    $("openlaps").replaceChildren(...m.slice(1).map((_, i) => { const b = document.createElement("button"); b.type = "button"; b.textContent = `${T.lap} ${i + 1}`; b.setAttribute("aria-pressed", String(i === k)); b.onclick = () => openings(i); return b; }));
    const at = p.map((x) => indexAt(Math.max(times[0], m[k] + (x.t - m[own]) * scale))); opens = p.map((x, i) => ({ o: x.o, t: times[at[i]], i: at[i] })); gates(); label();
    const cards: HTMLElement[] = []; let n = 0; $("opened").dataset.lap = `${id} ${k}`; $("opened").replaceChildren();
    for await (const w of sink.canvasesAtTimestamps(at.map((i) => times[i]))) {
      if (id !== opened || $("opened").dataset.lap !== `${id} ${k}`) return; const j = n++; if (!w) continue;
      const li = document.createElement("li"), pic = document.createElement("button"), c = document.createElement("canvas"), b = document.createElement("b"); c.width = 400; c.height = Math.round((400 * w.canvas.height) / w.canvas.width); c.getContext("2d")!.drawImage(w.canvas, 0, 0, c.width, c.height);
      b.textContent = p[j].o; b.className = openers.find((x) => x.dataset.open === p[j].o)?.className ?? ""; pic.type = "button"; pic.className = "pic"; pic.setAttribute("aria-label", T.at.replace("{o}", p[j].o).replace("{s}", s3(times[at[j]] - times[0]))); pic.append(c, b); pic.onclick = () => { stop(); go(at[j]); $("work").scrollIntoView({ block: "start" }); }; li.append(pic); cards.push(li);
    }
    $("opened").replaceChildren(...cards);
  }
  /** Looks for the passes that look like the compared mark and marks them. Unsure places are only shown. */
  async function search() {
    if (searching || !ref || !sink) return;
    // Marks that came from G are put right as well. The first one is a poor model, so without a choice one from the middle is taken.
    const id = opened, rough = marks.some((m) => m.rough), from = rough && ref === marks[0] ? marks[marks.length >> 1] : ref; searching = true; stop(); auto(T.looking.replace("{p}", "0"));
    try {
      looks ??= await small!((p) => auto(T.looking.replace("{p}", String(p)))); if (id !== opened || !looks) return;
      const r = passes(looks, times, from.i, marks.filter((m) => m === from || !m.rough).map((m) => m.i)); let n = 0; keepPast(); aligned = true;
      for await (const w of sink.canvasesAtTimestamps(r.sure.map((i) => times[i]))) { if (id !== opened) return; const i = r.sure[n++], near = marks.filter((m) => m !== from && m.rough && Math.abs(m.t - times[i]) < 0.3).sort((a, b) => Math.abs(a.t - times[i]) - Math.abs(b.t - times[i]))[0]; if (!w) continue;
        if (near) { marks = marks.filter((m) => m !== near); add(i, w.canvas, true).counts = near.counts; } else if (!marks.some((m) => m.i === i)) add(i, w.canvas, true); }
      if (r.sure.length) { from.rough = false; ref = from; }
      maybe = r.maybe; searching = false; list(); auto(r.sure.length ? T.foundN.replace("{n}", String(r.sure.length)) : r.known ? T.foundAll : T.found0);
    } catch (e) { if (id === opened) { console.error(e); searching = false; list(); auto(T.broken); } }
    finally { if (id === opened) searching = false; }
  }
  const auto = (t: string) => { $("autosay").textContent = $("roughsay").textContent = t; $<HTMLButtonElement>("auto").disabled = $<HTMLButtonElement>("align").disabled = searching; };
  const best = () => [3, 1, 10].flatMap((n) => { const b = bestRow(marks, n); return b ? [{ n, ...b, name: T[`best${n}`] }] : []; });
  /** The picture beside the video: the mark that was clicked last, or the first one. */
  function compare() {
    if (!ref || !marks.includes(ref)) ref = marks[0];
    $("ref").hidden = !ref; if (!ref) return;
    const c = $<HTMLCanvasElement>("refpic"); c.width = ref.pic.width; c.height = ref.pic.height; c.getContext("2d")!.drawImage(ref.pic, 0, 0);
    $("refname").textContent = T.compare.replace("{n}", String(ref.i + 1));
  }
  function list() {
    compare(); gates(); pairs(); betweens(); $("autobox").hidden = !marks.length;
    // A place to look at is done with once there is a mark near it.
    maybe = maybe.filter((i) => marks.every((m) => Math.abs(m.t - times[i]) > 0.25)); $("maybebox").hidden = !maybe.length;
    $("maybe").replaceChildren(...maybe.map((i) => { const b = document.createElement("button"); b.className = "btn"; b.textContent = `${s3(times[i] - times[0])} s`; b.onclick = () => { stop(); go(i); }; return b; }));
    const laps = lapsOf(marks), rows = best(), rough = marks.filter((m) => m.rough).length, full = rows.some((b) => b.n === 3); $("needthree").textContent = full ? T.needAlign : T.needThree; sent.three = full && !rough;
    roughs(rough);
    $("looked").hidden = !full || !rough; lead.update({ full, laps: laps.length, rough, aligned });
    const odd = rough ? [] : oddLaps(marks); $("odd").hidden = !odd.length; $("odd").textContent = [...odd.map((x) => (x.short ? T.tooShort : T.tooLong).replace("{n}", String(x.lap))), T.oddHow].join(" ");
    $("empty").hidden = laps.length > 0; $("copyrow").hidden = $("exact").hidden = !laps.length;
    $("best").replaceChildren(...rows.map((b) => {
      const d = document.createElement("div"), dt = document.createElement("dt"), dd = document.createElement("dd"), v = document.createElement("b"), s = document.createElement("small");
      dt.textContent = b.name + (b.n > 1 ? ` (${b.from + 1}-${b.from + b.n})` : ` (${b.from + 1})`); v.className = "num"; v.textContent = s3(b.time); s.textContent = "s"; dd.append(v, s); d.append(dt, dd); return d;
    }));
    $("marks").replaceChildren(...marks.map((m, k) => {
      const li = document.createElement("li"), shot = document.createElement("button"), box = document.createElement("div"), p = document.createElement("p"), q = document.createElement("p"), del = document.createElement("button");
      shot.className = "shot"; shot.setAttribute("aria-label", `${T.frame} ${m.i + 1}`); shot.append(m.pic); shot.onclick = () => { ref = m; compare(); stop(); go(m.i); };
      const b = document.createElement("b"); b.textContent = k ? `${T.lap} ${k}${sent.checking ? "" : `: ${s3(laps[k - 1].time)} s`}` : T.start; if (k && !m.counts) b.className = "off"; p.append(b); const far = odd.find((x) => x.lap === k); if (far) { const s = document.createElement("span"); s.className = "far"; s.textContent = far.short ? T.short : T.long; p.append(" ", s); }
      q.className = "note"; q.textContent = `${s3(m.t - times[0])} s, ${T.frame} ${m.i + 1}${m.found ? `, ${T.byProgram}` : ""}`; if (m.rough) { const s = document.createElement("span"); s.className = "far"; s.textContent = T.rough; p.append(" ", s); }
      box.append(p, q);
      if (k) { const l = document.createElement("label"), c = document.createElement("input"); c.type = "checkbox"; c.checked = m.counts; c.onchange = () => { keepPast(); m.counts = c.checked; list(); }; l.append(c, T.counts); box.append(l); }
      del.className = "del"; del.textContent = T.remove; del.onclick = () => { keepPast(); marks = marks.filter((x) => x !== m); list(); };
      const there = document.createElement("button"); there.className = "del"; there.textContent = T.goThere; there.onclick = () => { stop(); go(m.i); }; box.append(there, del);
      const fine = document.createElement("div"); fine.className = "fine"; for (const d of [-1, 1]) { const x = document.createElement("button"); x.type = "button"; x.className = "btn"; x.textContent = d < 0 ? "−1" : "+1"; x.setAttribute("aria-label", `${T.markN.replace("{n}", String(k + 1))}: ${x.textContent}`); x.onclick = () => nudge(m, d); fine.append(x); }
      if (m.rough) { const x = document.createElement("button"); x.type = "button"; x.className = "btn"; x.textContent = T.isRight; x.onclick = () => { keepPast(); m.rough = false; list(); }; fine.append(x); } box.append(fine);
      li.append(shot, box); li.classList.toggle("now", m.i === shown); return li;
    }));
    $("ticks").replaceChildren(...marks.map((m) => { const i = document.createElement("i"); i.style.left = `${(100 * m.i) / Math.max(1, times.length - 1)}%`; return i; }));
    $("exact").textContent = T.exact.replace("{ms}", (step * 1000).toFixed(1));
  }
  /** Marks from G that still need an eye. After lining up only those are left whose view is different: they are shown beside the one that the others were lined up with. */
  function roughs(n: number) {
    $("roughbox").hidden = !n; $("roughbox").classList.toggle("calm", aligned); $("alignrow").hidden = aligned; $("roughn").textContent = (aligned ? T.roughLeft : T.roughN).replace("{n}", String(n)); $("roughlist").hidden = !aligned;
    const card = (m: Shot, own: boolean) => {
      const li = document.createElement("li"), pic = document.createElement("button"), c = document.createElement("canvas"), row = document.createElement("div"), b = document.createElement("b"), k = marks.indexOf(m); c.width = m.pic.width; c.height = m.pic.height; c.getContext("2d")!.drawImage(m.pic, 0, 0);
      pic.type = "button"; pic.className = "pic"; pic.append(c); pic.onclick = () => { stop(); go(m.i); }; b.textContent = own ? k ? `${T.lap} ${k}` : T.start : T.model; pic.setAttribute("aria-label", b.textContent); row.append(b);
      if (own) for (const [text, run] of [["−1", () => nudge(m, -1)], ["+1", () => nudge(m, 1)], [T.isRight, () => { keepPast(); m.rough = false; list(); }]] as [string, () => void][]) { const x = document.createElement("button"); x.type = "button"; x.className = "btn"; x.textContent = text; x.onclick = run; row.append(x); }
      li.append(pic, row); return li;
    };
    $("roughlist").replaceChildren(...(aligned && n ? [...(ref && !ref.rough ? [card(ref, false)] : []), ...marks.filter((m) => m.rough).map((m) => card(m, true))] : []));
  }
  async function copy() {
    const laps = lapsOf(marks), out = [name, ...best().map((b) => `${b.name}: ${s3(b.time)} s (${T.lap} ${b.n > 1 ? `${b.from + 1}-${b.from + b.n}` : b.from + 1})`),
      ...laps.map((l, k) => `${T.lap} ${k + 1}: ${s3(l.time)} s${l.counts ? "" : `, ${T.off}`} (${T.frame} ${marks[k].i + 1} → ${marks[k + 1].i + 1})`)];
    let done = T.copied; try { await navigator.clipboard.writeText(out.join("\n")); } catch { done = T.noCopy; }
    $("copy").textContent = done; setTimeout(() => ($("copy").textContent = T.copy), 1500);
  }

  /** A program waits for a yes: its box stays in sight, and nothing else asks for attention. */
  const asked = () => { if ($("allow").hidden) return false; $("allow").scrollIntoView({ block: "center" }); return true; };
  async function open(title: string, source: () => Source) {
    const id = ++opened; stop(); clear(); input?.dispose(); sink = undefined; times = []; marks = []; opens = []; past = []; aligned = false; $("undo").hidden = true; ref = undefined; small = undefined; looks = null; maybe = []; again = null; hints = []; root.classList.remove("hide-times"); $("whose").hidden = true; searching = false; auto(""); at = 0; shown = -1; name = title;
    $("work").hidden = true; $("convert").hidden = true; say(T.reading);
    const fail = (t: string, convert = true) => { if (id === opened) { say(t); $("convert").hidden = !convert; } };
    try {
      const inp = new Input({ source: source(), formats: ALL_FORMATS }); input = inp;
      const track = await inp.getPrimaryVideoTrack();
      if (id !== opened) return;
      if (!track) return fail(T.noVideo, false);
      if (!(await track.canDecode())) return fail(T.cannot);
      const all: number[] = [];
      for await (const p of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) { if (id !== opened) return; all.push(p.timestamp); }
      // Packets come in decoding order. Frames before 0 are cut off by the file itself and are never shown.
      times = all.filter((t) => t >= 0).sort((a, b) => a - b);
      if (times.length < 2) return fail(T.noVideo, false);
      sink = new CanvasSink(track, { width: Math.min(WIDTH, await track.getDisplayWidth()), poolSize: 2 });
      small = async (tell) => {
        const n = times.length, out = new Float32Array(n * SIZE), c = document.createElement("canvas"); c.width = SMALL.width; c.height = SMALL.height;
        const g = c.getContext("2d", { willReadFrequently: true })!, packets = new EncodedPacketSink(track); let done = 0, told = 0, last = 0;
        // A recorder often leaves a broken frame, mostly the last one. Chrome skips it, Firefox stops there: then it goes on from the next key frame.
        for (let from: number | null = times[0]; from !== null; ) try {
        for await (const w of new CanvasSink(track, { ...SMALL, fit: "fill", poolSize: 2 }).canvases(from)) {
          if (id !== opened) return null;
          const i = indexAt(w.timestamp); g.drawImage(w.canvas, 0, 0); look(g.getImageData(0, 0, SMALL.width, SMALL.height).data, out.subarray(i * SIZE, (i + 1) * SIZE)); last = Math.max(last, i); done++;
          if (performance.now() - told > 200) { told = performance.now(); tell(Math.floor((100 * done) / n)); await new Promise((r) => setTimeout(r)); }
        }
        from = null;
        } catch (e) {
          if (id !== opened) return null;
          const key = await packets.getKeyPacket(times[last]), next = key && (await packets.getNextKeyPacket(key)); console.warn("broken frame after", times[last], e);
          from = next && next.timestamp > from! ? next.timestamp : null; if (from === null && done < n / 2) throw e;
        }
        return moving(out);
      };
    } catch (e) { console.error(e); return fail(T.cannot); }
    if (id !== opened) return;
    const sp = spacing(times); step = sp.step;
    $("gaps").textContent = sp.gaps ? T.gaps.replace("{n}", String(sp.gaps)).replace("{ms}", (sp.longest * 1000).toFixed(0)) : T.even;
    seek.max = String(times.length - 1); say(title); $("work").hidden = false; list(); go(0); if (!asked()) $("work").scrollIntoView({ block: "start" });
  }

  /** The view from outside and the course, for a flight that somebody sent. */
  const out = $<HTMLVideoElement>("outvideo");
  function beside(course?: string, src?: string) {
    $("outside").hidden = $("side").hidden = !src; out.hidden = false; $("outno").hidden = true; both.reset(!!src);
    order = (course && JSON.parse($("gates").dataset.orders!)[course]) || []; $("gates").hidden = !order.length; for (const b of openers) b.hidden = !order.includes(b.dataset.open!);
    for (const d of $("side").querySelectorAll<HTMLElement>("[data-course]")) d.hidden = d.dataset.course !== course; told = ""; cube();
    if (src) { $<HTMLAnchorElement>("outget").href = src; out.src = src; } else if (out.hasAttribute("src")) { out.removeAttribute("src"); out.load(); }
  }
  out.onerror = () => { if (out.hasAttribute("src")) { both.reset(false); out.hidden = true; $("outno").hidden = false; } };
  const openFile = (f: File) => { sent.close(); lead.end(); beside(); return open(f.name, () => new BlobSource(f)); };
  /** A flight that somebody sent, from the link in its Discord post. Only members of the server may see it. */
  async function openEntry(id: string) {
    const r = await sent.load(id);
    if (r.status === 401) { $("login").hidden = false; return say(T.login); }
    if (!r.ok) return say(r.status === 404 ? T.gone : T.broken);
    box?.show();
    const e = sent.flight!, video = (k: string) => new URL(`/api/entries/${encodeURIComponent(id)}/video/${k}`, location.href).href;
    beside(e.course_id, video("outside"));
    await open(`${e.course}: ${e.builder}, ${e.flown}`, () => remote(video("dvr")));
    if (asked()) return;
    if (e.draft && !$("work").hidden) { $("draft").scrollIntoView({ block: "start" }); if (!e.draft.no) { await openings(-1); await take(e.draft.marks, "", false); } }
    else if (e.may && order.length && !$("work").hidden) lead.begin(root.classList.contains("sidebyside"));
  }
  const u = new URL(location.href), entry = u.searchParams.get("entry"), error = u.searchParams.get("error");
  const box = entry ? allowing(T as never, say, (c) => T.sendErrors[c] ?? T.sendErrors.other, entry) : null;
  if (entry) {
    $<HTMLAnchorElement>("login").href = `/api/login?next=${encodeURIComponent(`${u.pathname}?entry=${entry}${box?.code ? `&allow=${box.code}` : ""}`)}`;
    if (error) { $("login").hidden = false; say(error === "member" ? T.member : T.noLogin); } else openEntry(entry).catch((e) => { console.error(e); say(T.broken); });
  }

  /** Without a flight in the address: those that wait, to open from here. */
  async function todo() {
    $("todo").hidden = false; const r = await fetch("/api/open");
    if (r.status === 401) { $<HTMLAnchorElement>("login").href = `/api/login?next=${encodeURIComponent(u.pathname)}`; $("login").hidden = false; return; }
    if (!r.ok) { $("todo").hidden = true; return; }
    const { flights } = (await r.json()) as { flights: { id: string; course: string; builder: string; flown: string; mine: boolean; measured: boolean; drafted: boolean }[] };
    $("todosay").textContent = flights.length ? "" : T.noneOpen;
    $("todolist").replaceChildren(...flights.map((f) => {
      const li = document.createElement("li"), s = document.createElement("span"), b = document.createElement("b"); b.textContent = f.course; s.append(b, ` ${f.builder}, ${f.flown}`); li.append(s);
      if (f.mine || f.measured) li.append(f.mine ? T.isMine : T.isDone); else { const a = document.createElement("a"); a.className = "btn yellow"; a.href = `${u.pathname}?entry=${f.id}`; a.textContent = f.drafted ? T.checkIt : T.measureIt; li.append(a); }
      return li;
    }));
  }
  if (!entry) { if (error) say(error === "member" ? T.member : T.noLogin); todo().catch((e) => { console.error(e); $("todo").hidden = true; }); }

  file.onchange = () => { const f = file.files?.[0]; if (f) openFile(f); file.value = ""; file.blur(); };
  root.ondragover = (e) => { e.preventDefault(); root.classList.add("drop"); };
  root.ondragleave = (e) => { if (!root.contains(e.relatedTarget as Node)) root.classList.remove("drop"); };
  root.ondrop = (e) => { e.preventDefault(); root.classList.remove("drop"); const f = e.dataTransfer?.files[0]; if (f) openFile(f); };
  // Scrolling on the picture moves through the video, ten pixels a frame. Beside it the page scrolls as usual.
  let rolled = 0;
  view.addEventListener("wheel", (e) => {
    if (!times.length || e.ctrlKey || e.metaKey) return; e.preventDefault(); stop();
    rolled += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode ? 30 : 1); const n = Math.trunc(rolled / 10); rolled -= n * 10; if (n) go(at + n);
  }, { passive: false });
  seek.oninput = () => { stop(); go(+seek.value); };
  root.querySelectorAll<HTMLButtonElement>("[data-step]").forEach((b) => (b.onclick = () => { stop(); go(at + +b.dataset.step!); }));
  root.querySelectorAll<HTMLButtonElement>("[data-speed]").forEach((b) => (b.onclick = () => {
    speed = +b.dataset.speed!; root.querySelectorAll("[data-speed]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    if (playing) { stop(); play(); }
  }));
  $("play").onclick = play; $("mark").onclick = mark; $("auto").onclick = $("align").onclick = search; $("undo").onclick = undo; $("looked").onclick = () => { keepPast(); marks.forEach((m) => (m.rough = false)); list(); }; $("copy").onclick = copy;
  addEventListener("keydown", (e) => {
    if (sink && (e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z" && past.length) { e.preventDefault(); return undo(); }
    if (!sink || e.metaKey || e.ctrlKey || e.altKey) return;
    // The other video and the figure have arrows and space of their own; letters always mark.
    const on = e.target as HTMLElement; if (on.closest("select") || (on.closest("#side, #cubeslot") && (e.key === " " || e.key.length > 1))) return;
    const arrow = e.key === "ArrowLeft" || e.key === "," ? -1 : e.key === "ArrowRight" || e.key === "." ? 1 : 0;
    if (arrow && both.chosen()) { e.preventDefault(); both.step(arrow * (e.shiftKey ? 10 : 1)); }
    else if (arrow) { e.preventDefault(); stop(); go(at + arrow * (e.shiftKey ? 10 : 1)); }
    else if (e.key === " " && !on.closest("button, a, label, input[type=checkbox]")) { e.preventDefault(); if (both.chosen()) both.toggle(); else play(); }
    else if (e.key.toLowerCase() === "m" && !e.repeat) mark();
    else if (e.key.toLowerCase() === "g" && !e.repeat) pass();
    else if (e.key.length === 1 && !e.repeat) openAt(e.key.toUpperCase());
  });
}
