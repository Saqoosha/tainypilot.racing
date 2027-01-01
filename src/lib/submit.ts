// The submit page: login state, a check that each video can be measured, upload in parts, and the list of one's own flights.
import { ALL_FORMATS, BlobSource, Input, type Source } from "mediabunny";
import { remote } from "./remote";
import { instructions } from "./agent";
import { showLog } from "./flightlog";
import type { Log } from "./log";
import { scrub } from "./scrub";
import { PARTS, type Parts } from "./drone";
import { PICKS, join, split } from "./setup";

type Kind = "dvr" | "outside";
const KINDS: Kind[] = ["dvr", "outside"], MAX = 1024 ** 3, TRIES = 4, LANES = 3;
class Failed extends Error { constructor(public code: string, public status: number) { super(code); } }

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch("/api/" + path, init), b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Failed(b.error ?? "other", r.status);
  return b as T;
}

export function start(root: HTMLElement) {
  const T = JSON.parse(root.dataset.t!), $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
  const form = $<HTMLFormElement>("form"), send = $<HTMLButtonElement>("send"), good: Record<Kind, File | null> = { dvr: null, outside: null };
  const errorText = (e: unknown) => T.errors[e instanceof Failed ? e.code : "other"] ?? T.errors.other;
  let busy = false;
  /** The entry of an agent that is looked at, and whether both of its videos can be read. */ let looking: string | null = null, seen = false;

  /** The length in seconds, or null when a browser cannot decode the file. */
  async function length(source: Source) {
    const input = new Input({ source, formats: ALL_FORMATS });
    try { const t = await input.getPrimaryVideoTrack(); return t && (await t.canDecode()) ? await t.computeDuration() : null; } catch { return null; } finally { input.dispose(); }
  }
  for (const k of KINDS) {
    const field = form.elements.namedItem(k) as HTMLInputElement, state = $(`s-${k}`);
    field.onchange = async () => {
      const f = field.files?.[0]; good[k] = null; state.textContent = ""; field.setCustomValidity("");
      if (!f) return;
      const no = (t: string) => { state.textContent = t; field.setCustomValidity(t); };
      if (f.size > MAX) return no(T.errors.size);
      if (!/\.(mp4|m4v|mov|ts|mkv|webm)$/i.test(f.name)) return no(/\.avi$/i.test(f.name) ? T.bad : T.errors.type);
      no(T.checking);
      const clean = await scrub(f).catch((e) => (console.error(e), null)), s = clean && (await length(new BlobSource(clean)));
      if (field.files?.[0] !== f) return; // another file was chosen meanwhile
      if (!clean) return no(T.unclean);
      if (s === null) return no(T.bad);
      field.setCustomValidity(""); state.textContent = T.good.replace("{s}", s.toFixed(1)); good[k] = clean;
    };
  }

  // What can be picked: "Nothing" goes with no other answer, and each question needs one.
  const NOTHING = "Nothing", KEEP = "tp-setup", LISTS = ["computer", "sensors", "knows"] as const;
  const boxes = (n: string) => [...form.querySelectorAll<HTMLInputElement>(`[data-pick="${n}"] input:not([name$="-note"])`)];
  const note = (n: string) => form.elements.namedItem(n + "-note") as HTMLInputElement;
  const need = () => { for (const n of LISTS.slice(1)) boxes(n)[0].setCustomValidity(boxes(n).some((b) => b.checked) || note(n).value.trim() ? "" : T.errors.pick); };
  form.addEventListener("input", (ev) => {
    const t = ev.target as HTMLInputElement, none = boxes("knows").find((b) => b.value === NOTHING)!;
    if (t === none && t.checked) { for (const b of boxes("knows")) b.checked = b === none; note("knows").value = ""; }
    else if ((t.name === "knows" && t.checked) || (t.name === "knows-note" && t.value.trim())) none.checked = false;
    need();
  });
  /** The drone is mostly the same as last time: name, drone and answers stay in this browser. */
  function recall() {
    let old: Record<string, string | string[]> = {}; try { old = JSON.parse(localStorage.getItem(KEEP) ?? "{}") ?? {}; } catch { /* no storage: an empty form */ }
    for (const n of ["builder", "drone", ...PARTS.map((p) => "part-" + p.key), ...LISTS.map((l) => l + "-note")]) if (typeof old[n] === "string") (form.elements.namedItem(n) as HTMLInputElement).value = old[n];
    for (const n of LISTS) for (const b of boxes(n)) b.checked = Array.isArray(old[n]) && old[n].includes(b.value);
    need();
  }
  function keep(d: FormData) {
    const v = Object.fromEntries([...["builder", "drone", ...PARTS.map((p) => "part-" + p.key), ...LISTS.map((l) => l + "-note")].map((n) => [n, d.get(n)]), ...LISTS.map((n) => [n, d.getAll(n)])]);
    try { localStorage.setItem(KEEP, JSON.stringify(v)); } catch { /* no storage */ }
  }
  // The button opens with the two confirmations; what else is missing the browser says at the click.
  const ready = () => { send.disabled = busy || (!!looking && !seen) || !["autonomous", "publish"].every((n) => (form.elements.namedItem(n) as HTMLInputElement).checked); };
  form.addEventListener("input", ready);
  recall(); ready();
  const asked = new URL(location.href).searchParams, wanted = { course: asked.get("course"), review: asked.get("review"), allow: asked.get("allow") };

  async function upload(id: string, part: number, onPart: (bytes: number) => void) {
    const etags: Record<Kind, string[]> = { dvr: [], outside: [] };
    const jobs = KINDS.flatMap((k) => Array.from({ length: Math.ceil(good[k]!.size / part) }, (_, i) => ({ k, i })));
    let failed = false;
    await Promise.all(Array.from({ length: LANES }, async () => {
      for (let j = jobs.shift(); j && !failed; j = jobs.shift()) {
        const body = good[j.k]!.slice(j.i * part, (j.i + 1) * part);
        for (let n = 1; ; n++) {
          try { etags[j.k][j.i] = (await api<{ etag: string }>(`entries/${id}/${j.k}/${j.i + 1}`, { method: "PUT", body })).etag; onPart(body.size); break; } catch (e) {
            // A refusal stays a refusal. Only a broken line or a server fault is worth another try.
            if (n >= TRIES || (e instanceof Failed && e.status < 500)) { failed = true; throw e; }
            await new Promise((r) => setTimeout(r, 1000 * 2 ** n));
          }
        }
      }
    }));
    return etags;
  }

  const written = (d: FormData) => ({
    ...Object.fromEntries(["course", "flown", "claimed", "builder", "drone"].map((k) => [k, d.get(k)])), ...Object.fromEntries(LISTS.map((n) => [n, join(d.getAll(n) as string[], d.get(n + "-note") as string)])),
    parts: Object.fromEntries(PARTS.map((p) => [p.key, d.get("part-" + p.key)]).filter(([, v]) => v)),
    autonomous: d.has("autonomous"), publish: d.has("publish"),
  });

  // ---- an entry made by an agent (?review=ID): the same form, filled in, with its videos instead of the file fields
  function mode(id: string | null) {
    looking = id; seen = false; $("agent").hidden = !!id; $("flight-t").textContent = id ? T.byAgent : T.byHand; $("check").hidden = $("seen").hidden = !id;
    for (const l of form.querySelectorAll<HTMLElement>("[data-file]")) { l.hidden = !!id; l.querySelector("input")!.disabled = !!id; }
    if (!id) { for (const k of KINDS) { const v = $<HTMLVideoElement>(`r-${k}`); v.removeAttribute("src"); v.load(); } const u = new URL(location.href); u.searchParams.delete("review"); history.replaceState(null, "", u); }
    ready();
  }
  async function look(id: string) {
    const e = await api<Record<string, string> & { claimed: number; log: Log | null; parts: Parts | null }>(`entries/${id}/review`); mode(id);
    const set = (n: string, v: string) => { (form.elements.namedItem(n) as HTMLInputElement).value = v; };
    for (const n of ["course", "flown", "builder", "drone"]) set(n, e[n]);
    for (const p of PARTS) set("part-" + p.key, String(e.parts?.[p.key] ?? ""));
    set("claimed", String(e.claimed)); for (const n of ["autonomous", "publish"]) (form.elements.namedItem(n) as HTMLInputElement).checked = false;
    for (const n of LISTS) { const s = split(e[n], PICKS[n]); for (const b of boxes(n)) b.checked = s.picked.includes(b.value); set(n + "-note", s.note); }
    // The place of the computer is one of two answers. Anything else the person has to pick.
    need(); $("unsure").hidden = !e.unsure; $("unsure-text").textContent = e.unsure;
    const files = await Promise.all(KINDS.map(async (k) => {
      const src = `/api/entries/${id}/video/${k}`; $<HTMLVideoElement>(`r-${k}`).src = src; $(`rs-${k}`).textContent = T.checking;
      const s = await length(remote(new URL(src, location.href).href)); $(`rs-${k}`).textContent = s === null ? T.bad : T.good.replace("{s}", s.toFixed(1)); return s !== null;
    }).concat(showLog($("seenlog").querySelector<HTMLElement>(".log")!, e.course, e.log, $<HTMLVideoElement>("r-dvr")).then(() => { $("seenlog").hidden = !e.log; return true; })));
    if (looking === id) { seen = files.every(Boolean); ready(); }
  }
  async function sendLooked(id: string) {
    const d = new FormData(form); busy = true; ready();
    try {
      const { posted } = await api<{ posted: boolean }>(`entries/${id}/send`, { method: "POST", body: JSON.stringify(written(d)) });
      keep(d); form.reset(); recall(); mode(null); $("progress").textContent = posted ? T.sent : T.unposted; await list();
    } catch (e) { console.error(e); $("progress").textContent = errorText(e); }
    busy = false; ready();
  }

  // ---- a program that asks to upload for this person (?allow=CODE)
  const allowBox = (on: boolean) => { $("allow").hidden = !on; if (!on) { const u = new URL(location.href); u.searchParams.delete("allow"); history.replaceState(null, "", u); } };
  $("allow-code").textContent = wanted.allow ?? ""; $("allow-no").onclick = () => { allowBox(false); $("say").textContent = T.refused; };
  $("allow-yes").onclick = async () => {
    const b = $<HTMLButtonElement>("allow-yes"); b.disabled = true;
    try { await api(`device/${encodeURIComponent(wanted.allow!)}`, { method: "POST" }); allowBox(false); $("say").textContent = T.allowed; } catch (e) { console.error(e); if (e instanceof Failed && e.code === "device") allowBox(false); $("say").textContent = errorText(e); }
    b.disabled = false;
  };

  // ---- the instructions for an agent. Only the second button makes a key
  const copyText = async (withKey: boolean) => {
    const text = (withKey ? api<{ key: string; days: number }>("key", { method: "POST" }) : Promise.resolve(undefined)).then((key) => instructions({ key, page: new URL(T.page, location.origin).href, language: T.language, courses: T.courses }));
    // Safari only copies when the promise is handed over inside the click.
    const copied = (window.ClipboardItem ? navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((t) => new Blob([t], { type: "text/plain" })) })]) : text.then((t) => navigator.clipboard.writeText(t))).then(() => true, () => false);
    try { const area = $<HTMLTextAreaElement>("brief"); area.value = await text; area.hidden = false; $("copysay").textContent = (await copied) ? T.copied : T.uncopied; } catch (e) { console.error(e); $("copysay").textContent = errorText(e); }
  };
  $("copy").onclick = () => copyText(false); $("copykey").onclick = () => copyText(true);

  form.onsubmit = async (ev) => {
    ev.preventDefault();
    if (busy) return;
    if (looking) return void sendLooked(looking);
    if (!good.dvr || !good.outside) return;
    const d = new FormData(form), total = good.dvr.size + good.outside.size, show = (n: number) => ($("progress").textContent = T.sending.replace("{p}", String(Math.floor((100 * n) / total))));
    busy = true; ready(); let sent = 0; show(0);
    try {
      keep(d);
      const { id, part } = await api<{ id: string; part: number }>("entries", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...written(d), files: Object.fromEntries(KINDS.map((k) => [k, { name: good[k]!.name, size: good[k]!.size }])) }),
      });
      const etags = await upload(id, part, (n) => show((sent += n)));
      const { posted } = await api<{ posted: boolean }>(`entries/${id}/done`, { method: "POST", body: JSON.stringify(etags) });
      form.reset(); recall(); for (const k of KINDS) { good[k] = null; $(`s-${k}`).textContent = ""; }
      $("progress").textContent = posted ? T.sent : T.unposted;
      await list();
    } catch (e) { console.error(e); $("progress").textContent = errorText(e); if (e instanceof Failed && e.status === 401) await me(); }
    busy = false; ready();
  };
  addEventListener("beforeunload", (e) => { if (busy) e.preventDefault(); });

  async function list() {
    const { entries } = await api<{ entries: { id: string; course: string; claimed: number; flown: string; status: string; time: number | null; reason: string | null; posted: boolean; thread: string | null }[] }>("entries");
    $("none").hidden = entries.length > 0;
    $("mine").replaceChildren(...entries.map((e) => {
      const li = document.createElement("li"), b = document.createElement("b"), s = document.createElement("span");
      b.textContent = e.course; s.textContent = `${e.flown}, ${(e.time ?? e.claimed).toFixed(3)} s, ${T.states[e.status] ?? e.status}`; li.append(b, s);
      const button = (t: string, run: () => Promise<unknown>) => { const x = document.createElement("button"); x.textContent = t; x.onclick = async () => { x.disabled = true; try { await run(); $("progress").textContent = ""; } catch (err) { $("progress").textContent = errorText(err); } await list().catch(console.error); }; li.append(x); };
      if (e.status === "review") {
        const a = document.createElement("a"); a.href = `${T.page}?review=${e.id}`; a.textContent = T.look; li.append(a);
        button(T.remove, async () => { if (!confirm(T.sureDraft)) return; await api(`entries/${e.id}`, { method: "DELETE" }); if (looking === e.id) { form.reset(); recall(); mode(null); } });
        return li;
      }
      if (e.thread) { const a = document.createElement("a"); a.href = e.thread; a.textContent = T.thread; li.append(a); }
      else button(T.again, async () => { if (!(await api<{ posted: boolean }>(`entries/${e.id}/done`, { method: "POST" })).posted) throw new Failed("other", 502); });
      button(T.withdraw, async () => { if (confirm(T.sure)) await api(`entries/${e.id}`, { method: "DELETE" }); });
      return li;
    }));
  }
  async function me() {
    const { user } = await api<{ user: { id: string; name: string; avatar?: string | null } | null }>("me");
    $("out").hidden = !!user; $("in").hidden = !user; form.inert = !user; $("keyrow").hidden = !user; if (wanted.allow && !user && !$("say").textContent) $("say").textContent = T.allowLogin; $("none").hidden = false; $("mine").replaceChildren();
    if (!user) return;
    $("who").textContent = user.name;
    $<HTMLImageElement>("face").src = "https://cdn.discordapp.com/" + (user.avatar ? `avatars/${user.id}/${user.avatar}.png?size=96` : `embed/avatars/${Number((BigInt(user.id) >> 22n) % 6n)}.png`);
    const b = form.elements.namedItem("builder") as HTMLInputElement; b.value ||= user.name;
    if (wanted.allow) $("allow").hidden = false;
    await list();
    if (wanted.review && !looking) await look(wanted.review).catch((e) => { if (e instanceof Failed && e.code === "other") throw e; $("say").textContent = errorText(e); });
  }
  $("logout").onclick = async () => { await api("logout", { method: "POST" }).catch(console.error); $<HTMLTextAreaElement>("brief").value = ""; $("brief").hidden = true; location.reload(); };

  // A course page links here with its course. The login must bring that back.
  const course = form.elements.namedItem("course") as HTMLSelectElement;
  if ([...course.options].some((o) => o.value === wanted.course)) course.value = wanted.course!;
  if (location.search) $<HTMLAnchorElement>("login").href = "/api/login?next=" + encodeURIComponent(location.pathname + location.search);
  const u = new URL(location.href), error = u.searchParams.get("error");
  if (error) { $("say").textContent = errorText(new Failed(error, 400)); u.searchParams.delete("error"); history.replaceState(null, "", u); }
  me().catch((e) => { console.error(e); $("say").textContent = errorText(e); });
}
