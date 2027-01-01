// Lets an AI measure a flight of the tAInyPilot time attack for somebody with the timer role. Node 20 or later, no dependencies.
//   node measure-flight.mjs get  --flight https://.../time-attack/measure/?entry=ID [--no-open]     fetches the two videos, the course and the time of every frame
//   node measure-flight.mjs send --flight https://.../time-attack/measure/?entry=ID [--check]       checks measurement.json and sends it
// There is no password and no key: "get" shows a link, a person opens it, logs in and allows this program to measure this one flight. The permission is kept for six hours
// in permission.json in the folder of the flight, and deleted after sending. How to measure is up to the AI; this program only does the times.
import { appendFileSync, createWriteStream, existsSync, mkdirSync, openAsBlob, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { parseArgs } from "node:util";
import { ALL_FORMATS, BlobSource, EncodedPacketSink, Input } from "mediabunny";
import { wholeLap } from "../src/lib/gates";
import { bestRow, lapsOf, spacing } from "../src/lib/laps";
import { Client, pause, stop } from "./client";

const HELP: Record<string, string> = {
  key: "The permission is over. Run \"get\" again; your human then allows it with a click.", device: "Nobody allowed it in time. Run the same command again for a new link.", busy: "Too many programs are asking right now. Try again in some minutes.",
  closed: "This flight is settled or gone. It needs no measurement any more.", "not-found": "There is no such flight.", again: "Your human has measured this flight already, or it was settled meanwhile.", looked: "Your human has seen the marks of another for this flight. An AI cannot measure it for them any more.", role: "Your human does not have the timer role on Discord.", own: "This is your human's own flight. Others have to measure it.",
  agreed: "A \"no\" needs your human's yes first. Show them what you found, and wait. When they agree, add \"agreed\": true to measurement.json and send again.",
  checks: "gates, uncut, autonomous and size must all be true, or give \"no\".", three: "Three laps in a row that count are needed.", ai: "ai: who measured, 1 to 80 characters.", method: "method: how you measured, 1 to 1000 characters.", notes: "notes: at most 1000 characters.", discord: "Discord does not answer. Try again in a minute.",
};
const NO = ["gate", "cut", "pilot", "size", "unclear"], FIELDS = ["marks", "skip", "passes", "gates", "uncut", "autonomous", "size", "no", "agreed", "ai", "method", "notes"];
const { values: o, positionals: [what] } = parseArgs({ allowPositionals: true, options: { flight: { type: "string" }, check: { type: "boolean" }, "no-open": { type: "boolean" } } });
if (!["get", "send"].includes(what) || !o.flight) stop("usage: node measure-flight.mjs get|send --flight LINK_TO_THE_FLIGHT [--check]");
const page = new URL(o.flight!), id = page.searchParams.get("entry") ?? ""; if (!/^[0-9a-f-]{36}$/.test(id)) stop("--flight: the link must end in ?entry=...");
const dir = path.resolve(`flight-${id.slice(0, 8)}`), at = (n: string) => path.join(dir, n), site = new Client(page, HELP), json = (p: string) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch (e) { return stop(`${p}: ${(e as Error).message}`); } };
const old = existsSync(at("permission.json")) ? (json(at("permission.json")) as { device: string; until: number }) : null; if (old && old.until > Date.now()) site.pass = old.device;

/** The time stamp of every frame, as the lap timer page counts them: in order, without what the file itself cuts off. */
async function framesOf(file: string) {
  const input = new Input({ source: new BlobSource(await openAsBlob(file)), formats: ALL_FORMATS }), track = await input.getPrimaryVideoTrack(), t: number[] = []; if (!track) return stop(`${file}: no video in it`);
  for await (const p of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) if (p.timestamp >= 0) t.push(p.timestamp);
  return t.sort((a, b) => a - b);
}
async function fetchVideo(kind: string, file: string, size: number) {
  if (existsSync(file) && statSync(file).size === size) return;
  const part = file + ".part";
  for (let n = 1; ; n++) {
    const have = existsSync(part) ? statSync(part).size : 0; if (have === size) break;
    if (have > size) { rmSync(part); continue; }
    try { const r = await site.request(`entries/${id}/video/${kind}`, "GET", undefined, { range: `bytes=${have}-` }); await pipeline(Readable.fromWeb(r.body as never), createWriteStream(part, { flags: "a" })); } catch (e) { if (n >= 5) stop(`${kind}: ${(e as Error).message}. Run the same command again, it goes on where it stopped.`); await pause(1000 * 2 ** n); }
  }
  renameSync(part, file);
}

if (what === "get") {
  if (!site.pass) {
    await site.ask("the download starts", id, !o["no-open"]); mkdirSync(dir, { recursive: true });
    writeFileSync(at("permission.json"), JSON.stringify({ device: site.pass, until: Date.now() + 6 * 3600e3 }), { mode: 0o600 }); console.log("Allowed. Downloading.");
  }
  const f = await site.json<{ course: string; files: { kind: string; type: string; size: number }[] } & Record<string, unknown>>(`entries/${id}`), names: Record<string, string> = {};
  for (const v of f.files) { names[v.kind] = `${v.kind}.${v.type}`; await fetchVideo(v.kind, at(names[v.kind]), v.size); console.log(`${names[v.kind]}: ${(v.size / 1e6).toFixed(1)} MB`); }
  const c = await fetch(new URL(`/time-attack/courses/${f.course}.json`, page)); if (!c.ok) stop(`course file: ${c.status}`);
  writeFileSync(at("course.json"), JSON.stringify(await c.json(), null, 1)); writeFileSync(at("flight.json"), JSON.stringify({ ...f, files: names }, null, 1));
  const t = await framesOf(at(names.dvr)), s = spacing(t); writeFileSync(at("frames.csv"), "frame,seconds\n"); appendFileSync(at("frames.csv"), t.map((x, i) => `${i + 1},${(x - t[0]).toFixed(6)}\n`).join(""));
  console.log(`frames.csv: ${t.length} frames of the DVR, ${(s.step * 1000).toFixed(2)} ms apart, ${s.gaps ? `${s.gaps} gaps, the longest ${(s.longest * 1000).toFixed(0)} ms, after frame ${t.slice(1).flatMap((x, i) => (x - t[i] > 1.6 * s.step ? [i + 1] : [])).slice(0, 20).join(", ")}` : "no gaps"}\nREADY: ${dir}`);
} else {
  const m = json(at("measurement.json")) as Record<string, any>, strange = Object.keys(m).filter((k) => !FIELDS.includes(k)); if (strange.length) stop(`unknown fields: ${strange.join(", ")}. Known: ${FIELDS.join(", ")}`);
  for (const [k, max] of [["ai", 80], ["method", 1000], ["notes", 1000]] as const) { const v = m[k] ?? ""; if (typeof v !== "string" || v.trim().length > max || (k !== "notes" && !v.trim())) stop(HELP[k]); }
  const say = { ai: m.ai, method: m.method, notes: m.notes ?? "" }; let body: object;
  if (m.no != null) { if (!NO.includes(m.no)) stop(`no: one of ${NO.join(", ")}`); if (!o.check && m.agreed !== true) stop(HELP.agreed); body = { ...say, no: m.no, agreed: true }; console.log(`The flight does not count: ${m.no}`); } else {
    if (![m.gates, m.uncut, m.autonomous, m.size].every((x) => x === true)) stop(HELP.checks);
    const t = await framesOf(at((json(at("flight.json")) as { files: { dvr: string } }).files.dvr)), n = m.marks as number[], skip = (m.skip ?? []) as number[];
    if (!Array.isArray(n) || n.length < 4 || n.length > 300 || !n.every((x, i) => Number.isInteger(x) && x >= 1 && x <= t.length && (!i || x > n[i - 1]))) stop(`marks: 4 to 300 frame numbers from frames.csv (1 to ${t.length}), each later than the one before`);
    if (!Array.isArray(skip) || !skip.every((x) => Number.isInteger(x) && x >= 1 && x < n.length)) stop(`skip: numbers of laps that do not count, 1 to ${n.length - 1}`);
    const marks = n.map((x, i) => ({ t: t[x - 1], counts: !skip.includes(i) })), best = bestRow(marks, 3); if (!best) return_three();
    lapsOf(marks).forEach((l, i) => console.log(`lap ${i + 1}: frame ${n[i]} to ${n[i + 1]}, ${l.time.toFixed(3)} s${l.counts ? "" : ", does not count"}`));
    console.log(`best three laps in a row: ${best!.time.toFixed(3)} s (laps ${best!.from + 1} to ${best!.from + 3})`);
    const order = (json(at("course.json")) as { order: string[] }).order, p = m.passes as [string, number][]; if (!Array.isArray(p) || !p.every((x) => Array.isArray(x) && typeof x[0] === "string" && Number.isInteger(x[1]) && x[1] >= 1 && x[1] <= t.length)) stop(`passes: one whole lap, [opening, frame] for each of its ${order.length} passes`);
    const passes = p.map(([o, f]) => [o, t[f - 1]] as [string, number]), wrong = wholeLap(passes.map(([o, t]) => ({ o, t })), marks.map((x) => x.t), order); if (wrong) stop(`passes: ${wrong}.`);
    body = { ...say, passes, marks, step: spacing(t).step, gates: true, uncut: true, autonomous: true, size: true };
  }
  if (o.check) { console.log("Checked. Nothing was sent."); process.exit(0); }
  if (!site.pass) stop(HELP.key);
  await site.json(`entries/${id}/measure`, "POST", JSON.stringify(body)); rmSync(at("permission.json"), { force: true });
  console.log("\nSENT. Your human's measurement of this flight is saved. Nobody sees the numbers before the flight is settled.");
}
function return_three(): never { return stop(HELP.three); }
