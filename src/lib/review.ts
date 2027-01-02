import { measuring } from "./measurer";
// The part of the lap timer that belongs to a sent flight: who measured it, sending one's own measurement, and the organiser's decision.
import type { Mark } from "./laps";

export interface Flight {
  id: string; course: string; course_id: string; builder: string; flown: string; status: string; need: number; mine: boolean; measured: boolean; /** May take their measurement back. */ back: boolean; owner: boolean; may: boolean; check: boolean; /** Has seen the marks of another before. */ looked: boolean; reason: string | null;
  /** What this person's AI has measured and they have not sent yet. */ draft: { marks: Mark[]; times: Record<string, number>; passes: { o: string; t: number }[]; no: string | null; ai: string; method: string; notes: string; created: number } | null;
  times: Record<string, number>; rows: { user: string; name: string; mine: boolean; times?: Record<string, number>; no?: string | null; by_ai: boolean; confirmed: boolean; checked: boolean; ai?: string | null; method?: string | null; notes?: string | null }[];
}
const s3 = (t: number) => t.toFixed(3);

export function review(T: Record<string, any>, get: () => { marks: Mark[]; step: number }, put: (marks: Mark[]) => Promise<void>, drawn: () => void = () => {}, view: (marks: Mark[], name: string) => Promise<void> = async () => {}) {
  const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
  let e: Flight | null = null, three = false, checking = false;
  const why = (r: string | null | undefined) => (r ?? "").split(",").map((x) => T.no[x] ?? x).join(", ");
  const note = (t: string) => ($("sendsay").textContent = t);

  async function load(id: string) {
    const r = await fetch(`/api/entries/${encodeURIComponent(id)}`);
    if (r.ok) { e = (await r.json()) as Flight; draw(); }
    return r;
  }
  async function send(path: string, body: object) {
    const keys = [...$("review").querySelectorAll<HTMLButtonElement>("#sendtime, #sendno, #takeoffgo")]; keys.forEach((b) => (b.disabled = true)); note(T.sending);
    const r = await fetch(`/api/entries/${e!.id}/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => new Response("{}", { status: 503 })), b = await r.json().catch(() => ({})); keys.forEach((b) => (b.disabled = false)); ready();
    if (!r.ok) return note(T.sendErrors[b.error] ?? T.sendErrors.other);
    note(path === "measure" ? T.thanks : ""); await load(e!.id);
  }
  function draw() {
    // "cannot" holds only our own sentences, one of them with a link.
    const f = e; $("review").hidden = !f; if (!f) { $("whynot").hidden = $("aijump").hidden = $("checkjump").hidden = true; return; }
    $("state").textContent = (T.states[f.status] ?? f.status).replace("{n}", String(f.rows.length)).replace("{of}", String(f.need)).replace("{t}", f.times["3"] ? s3(f.times["3"]) : "").replace("{why}", why(f.reason));
    $("people").replaceChildren(...f.rows.map((r) => {
      const li = document.createElement("li"), b = document.createElement("b"); b.textContent = r.name; li.append(b); if (r.by_ai) li.append(` (${r.confirmed ? T.withAiChecked : T.withAi}${r.ai ? `: ${r.ai}` : ""})`); else if (r.checked) li.append(` (${T.checkedMarks})`);
      if (r.times) li.append(` ${r.no ? why(r.no) : `${s3(r.times["3"])} s`}`);
      if (f.owner && f.status === "check" && r.times && !r.no) { const x = document.createElement("button"); x.className = "btn"; x.textContent = T.use; x.onclick = () => send("decide", { use: r.user }); li.append(x); }
      if (r.times && !r.no) { const x = document.createElement("button"); x.type = "button"; x.className = "btn"; x.textContent = T.seeMarks; x.onclick = async () => { x.disabled = true; const a = await fetch(`/api/entries/${f.id}/marks/${r.user}`), b = await a.json().catch(() => ({})); if (a.ok) await view(b.marks, r.name); else note(T.sendErrors.other); x.disabled = false; }; li.append(x); }
      for (const [t, v] of [[T.how, r.method], [T.notes, r.notes]]) if (v) { const s = document.createElement("small"); s.textContent = `${t}: ${v}`; li.append(s); }
      return li;
    }));
    const d = f.draft; $("checkbox").hidden = !f.check || checking || !!d; if (!f.may) checking = false; $("compare").hidden = !checking && (!d || !!d.no); $("thenopen").hidden = !!d;
    $("draft").hidden = $("draftjump").hidden = !d; if (d) { $("draftsay").textContent = d.no ? T.draftNo.replace("{why}", why(d.no)) : T.draftTime.replace("{t}", s3(d.times["3"])); $("drafthow").textContent = `${d.ai}. ${T.how}: ${d.method}${d.notes ? ` ${T.notes}: ${d.notes}` : ""}`; $("drafttodo").textContent = d.no ? T.draftNoTodo : T.draftTodo; if (d.no) $<HTMLSelectElement>("why").value = d.no; }
    queueMicrotask(drawn); $("sendform").hidden = !f.may; $("aibox").hidden = $("aijump").hidden = !f.may || checking || f.looked || !!d; $("checkjump").hidden = $("checkbox").hidden;
    $("whynot").innerHTML = $("cannot").innerHTML = f.may || !["waiting", "measuring"].includes(f.status) ? "" : f.mine ? T.own : f.measured ? T.already : T.role;
    $("whynot").hidden = !$("whynot").textContent; $("backbox").hidden = !f.back;
    $("takeoff").hidden = !f.owner || ["rejected", "withdrawn"].includes(f.status);
    ready();
  }
  const ready = () => { $<HTMLButtonElement>("sendtime").disabled = !three; $("needthree").hidden = three; };

  $<HTMLFormElement>("sendform").onsubmit = (ev) => { ev.preventDefault(); const d = new FormData(ev.target as HTMLFormElement), { marks, step } = get(); send("measure", { marks: marks.map(({ t, counts }) => ({ t, counts })), step, gates: d.has("gates"), uncut: d.has("uncut"), autonomous: d.has("autonomous"), draft: e!.draft?.created }); };
  $("draftdrop").onclick = async () => { if (!confirm(T.sureDrop)) return; const r = await fetch(`/api/entries/${e!.id}/draft`, { method: "DELETE" }).catch(() => null); if (r?.ok) location.reload(); else note(T.sendErrors.other); };
  $("checkgo").onclick = async () => {
    if (!e!.looked && !confirm(T.sureCheck)) return; const b = $<HTMLButtonElement>("checkgo"); b.disabled = true; note("");
    try {
      const r = await fetch(`/api/entries/${e!.id}/marks`, { method: "POST" }), x = await r.json().catch(() => ({}));
      if (!r.ok) { note(T.sendErrors[x.error] ?? T.sendErrors.other); return; }
      checking = true; draw(); await put(x.marks); $("compare").scrollIntoView({ block: "start" });
    } catch (err) { console.error(err); note(T.sendErrors.other); } finally { b.disabled = false; }
  };
  $("aicopy").onclick = async () => {
    const u = new URL(location.pathname, location.origin); u.searchParams.set("entry", e!.id); const a = $<HTMLTextAreaElement>("aibrief"); a.value = measuring({ flight: u.href, language: T.language }); a.hidden = false;
    $("aisay").textContent = await navigator.clipboard.writeText(a.value).then(() => T.copiedAi, () => T.uncopied);
  };
  $("backgo").onclick = async () => {
    if (!confirm(T.sureBack)) return;
    const r = await fetch(`/api/entries/${e!.id}/measure`, { method: "DELETE" }), x = await r.json().catch(() => ({}));
    note(r.ok ? T.takenBack : T.sendErrors[x.error] ?? T.sendErrors.other); await load(e!.id);
  };
  $("sendno").onclick = () => { const no = $<HTMLSelectElement>("why").value; if (!no) return note(T.pick); if (confirm(T.sureNo)) send("measure", { no, draft: e!.draft?.created }); };
  $("takeoffgo").onclick = () => { const no = $<HTMLSelectElement>("offwhy").value; if (!no) return note(T.pick); if (confirm(T.sureOff)) send("decide", { no }); };
  return { load, close: () => { e = null; checking = false; draw(); }, get flight() { return e; }, /** The marks came from another: times stay hidden. */ get checking() { return checking; }, /** Marks of one's own AI, with their times. */ get draft() { return e?.draft ?? null; }, /** Whether the marks give three laps in a row. */ set three(v: boolean) { three = v; ready(); } };
}
