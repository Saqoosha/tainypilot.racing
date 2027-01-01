// Sends a flight to the tAInyPilot time attack for review. Made for AI agents; Node 20 or later, no dependencies.
//   node send-flight.mjs flight.json --page https://.../time-attack/submit/ --key tpk_... [--check]
// It checks the entry, removes the recording place and the camera model from copies of the videos in memory (your files are not changed), uploads them,
// and prints a link. Nothing is published by this: a person opens the link, looks at everything and sends it.
import { openAsBlob, readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { bestRow } from "../src/lib/laps";
import { BadLog, doubts, readLog, type CourseFile, type Log } from "../src/lib/log";
import { BadParts, readParts } from "../src/lib/drone";
import { scrub } from "../src/lib/scrub";

const KINDS = ["dvr", "outside"] as const, TRIES = 5, LANES = 3, stop = (m: string): never => { console.error("STOP: " + m); process.exit(1); };
const HELP: Record<string, string> = {
  key: "The key is not valid any more. Ask your human to copy fresh instructions from the submit page.", course: "Unknown course. Use the id, for example cube-0.", claimed: "claimed: the time for three laps in a row, in seconds.",
  flown: "flown: the date of the flight as YYYY-MM-DD, not in the future.", type: "Videos must be MP4, MOV, TS, MKV or WebM.", size: "A video may be at most 1 GB.", reviews: "Too many flights wait for review. Your human has to send or delete some of them on the submit page first.",
  builder: "builder: at most 60 characters.", drone: "drone: 1 to 80 characters.", computer: "computer: 1 to 160 characters together.", sensors: "sensors: 1 to 160 characters together.", knows: "knows: 1 to 200 characters together.",
};
const { values: o, positionals: [file] } = parseArgs({ allowPositionals: true, options: { page: { type: "string" }, key: { type: "string" }, check: { type: "boolean" } } });
if (!file || !o.page || (!o.key && !o.check)) stop("usage: node send-flight.mjs flight.json --page SUBMIT_PAGE --key KEY [--check]");
const page = new URL(o.page!), at = (p: string) => path.resolve(path.dirname(file), p);
const json = (p: string) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch (e) { return stop(`${p}: ${(e as Error).message}`); } };

async function api<T>(route: string, method: string, body: BodyInit): Promise<T> {
  for (let n = 1; ; n++) {
    let why = "";
    try {
      const r = await fetch(new URL("/api/" + route, page), { method, body, headers: { authorization: "Bearer " + o.key } }), b = await r.json().catch(() => ({}));
      if (r.ok) return b as T;
      why = `${r.status} ${b.error ?? ""} ${b.text ?? HELP[b.error] ?? ""}`.trim();
      if (r.status < 500) stop(why); // a refusal stays a refusal
    } catch (e) { why = String((e as Error).cause ?? e); }
    if (n >= TRIES) stop(`the server cannot be reached: ${why}`);
    await new Promise((r) => setTimeout(r, 1000 * 2 ** n));
  }
}

const e = json(file), known = ["course", "flown", "claimed", "builder", "drone", "computer", "sensors", "knows", "dvr", "outside", "unsure", "log", "parts"];
const strange = Object.keys(e).filter((k) => !known.includes(k)); if (strange.length) stop(`unknown fields: ${strange.join(", ")}. Known: ${known.join(", ")}`);
const missing = known.filter((k) => !["builder", "unsure", "log", "parts"].includes(k) && (e[k] == null || e[k] === "" || e[k].length === 0)); if (missing.length) stop(`missing: ${missing.join(", ")}. If you do not know it, ask your human.`);
const got = await fetch(new URL(`/time-attack/courses/${encodeURIComponent(e.course)}.json`, page)); if (!got.ok) stop(got.status === 404 ? HELP.course : `course file: ${got.status}`);
const course = (await got.json()) as CourseFile;

try { if (!readParts(e.parts)) console.log("CHECK: no parts of the drone given (weight, motors, propellers, battery ...). Ask your human for what you cannot find."); } catch (x) { if (x instanceof BadParts) stop(x.message); throw x; }
let log: Log | null = null;
try { log = readLog(typeof e.log === "string" ? json(at(e.log)) : e.log); } catch (x) { if (x instanceof BadLog) stop("log, " + x.message); throw x; }
if (String(e.unsure ?? "").length > 1000) stop("unsure: at most 1000 characters.");
const warn = log ? doubts(log, course) : [], best = log?.laps && bestRow(log.laps.map((t) => ({ t, counts: true })), 3);
if (best && Math.abs(best.time - Number(e.claimed)) > 0.05) warn.push(`claimed is ${e.claimed} s, but the best three laps in a row in log.laps take ${best.time.toFixed(3)} s.`);
console.log(`log: ${log ? [log.laps && `${log.laps.length - 1} laps${best ? `, best three in a row ${best.time.toFixed(3)} s` : ""}`, log.passes && `${log.passes.length} passes`, log.path && `path with ${log.path.length} points`, log.details && `${Object.keys(log.details).length} details`].filter(Boolean).join(", ") : "none"}`);
for (const w of warn) console.log("CHECK: " + w);

const clean = {} as Record<(typeof KINDS)[number], { name: string; blob: Blob }>;
for (const k of KINDS) {
  const p = at(e[k]), name = path.basename(p);
  if (!/\.(mp4|m4v|mov|ts|mkv|webm)$/i.test(name)) stop(`${k}: ${HELP.type}`);
  const f = await openAsBlob(p).catch((x) => stop(`${k}: ${x.message}`)); if (f.size > 1024 ** 3) stop(`${k}: ${HELP.size}`);
  const blob = await scrub(new File([f], name)).catch((x) => stop(`${k}: the recording place cannot be removed from this file (${x.message}). Convert it to MP4.`));
  clean[k] = { name, blob }; console.log(`${k}: ${name}, ${(blob.size / 1e6).toFixed(1)} MB, cleaned`);
}
if (o.check) { console.log(warn.length ? "Checked, with the doubts above. Nothing was sent." : "No doubts: the entry is complete, the videos can be cleaned, and laps, passes and path (those that are there) fit the course. Directions, the clock of the DVR and the pictures are not checked. Nothing was sent."); process.exit(0); }

const { dvr: _d, outside: _o, log: _l, ...text } = e;
const { id, part } = await api<{ id: string; part: number }>("entries", "POST", JSON.stringify({ ...text, log, files: Object.fromEntries(KINDS.map((k) => [k, { name: clean[k].name, size: clean[k].blob.size }])) }));
const etags: Record<string, string[]> = { dvr: [], outside: [] }, jobs = KINDS.flatMap((k) => Array.from({ length: Math.ceil(clean[k].blob.size / part) }, (_, i) => ({ k, i }))), all = jobs.length; let done = 0;
await Promise.all(Array.from({ length: LANES }, async () => {
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    const body = await clean[j.k].blob.slice(j.i * part, (j.i + 1) * part).arrayBuffer();
    etags[j.k][j.i] = (await api<{ etag: string }>(`entries/${id}/${j.k}/${j.i + 1}`, "PUT", body)).etag; console.log(`uploaded ${++done} of ${all} parts`);
  }
}));
await api(`entries/${id}/done`, "POST", JSON.stringify(etags));
page.search = "?review=" + id;
console.log(`\nREADY FOR REVIEW. It is not sent yet. Give this link to your human:\n${page.href}`);
