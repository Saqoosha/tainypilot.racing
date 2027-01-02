// /api: Discord login, upload of the two videos of a flight into R2, measurements, and one forum post for each flight.
import { wholeLap, type Pass } from "../../src/lib/gates";
import { bestRow, type Mark } from "../../src/lib/laps";
import { ranking, type Verified } from "../../src/lib/ranking";
import { BadLog, readLog, type Log } from "../../src/lib/log";
import { BadParts, readParts, type Parts } from "../../src/lib/drone";
import { faceOf, REASON, createPost, isMember, reasons, rolesOf, say, tokenFor, updatePost, userOf } from "./discord";
import { clearCookie, cookie, hmacOpen, hmacSeal, readCookie, type Session } from "./session";
import { checkable, verdict, type Measured, type Times, type Verdict } from "./verdict";

export interface Env {
  ASSETS: Fetcher; DB: D1Database; VIDEOS: R2Bucket;
  SITE_URL: string; DISCORD_API: string; DISCORD_AUTHORIZE: string; DISCORD_CLIENT_ID: string; DISCORD_GUILD_ID: string; DISCORD_FORUM_ID: string; DISCORD_TIMER_ROLE_ID: string; DISCORD_OWNER_ID: string;
  DISCORD_CLIENT_SECRET: string; DISCORD_BOT_TOKEN: string; SESSION_SECRET: string;
}
export interface Entry {
  id: string; user_id: string; user_name: string; course: string; course_name: string; claimed: number; builder: string; drone: string; flown: string;
  computer: string; sensors: string; knows: string; status: Status; thread_id: string | null; created: number;
  /** How many measurements it takes, as far as known. */ need: number;
  /** Verified: the times as JSON. */ final: string | null; /** Rejected: why. */ reason: string | null;
  /** `changed` counts what happened, `told` how much of it Discord shows. `posting` is the lock of sync(). */ changed: number; told: number; posting: number;
}
/** "review": sent by an agent, waits for its person. Nobody else sees it. */
export type Status = "draft" | "review" | "waiting" | "measuring" | "check" | "verified" | "rejected" | "withdrawn";
export interface MeasuredRow { entry: string; user_id: string; user_name: string; marks: string; times: string; no: string | null; step: number; created: number; /** Measured by an AI: which one, how, and what it was not sure about. */ ai: string | null; method: string | null; notes: string | null; /** Did not measure, but checked the marks of another. */ checked: number; /** Had a flight on this course already when measuring. */ racer: number; /** An AI measured it, and its person looked at the pictures before sending. */ confirmed: number }
/** What an AI has measured and its person has not sent yet. `created` names it: a newer one replaces it. */
interface Draft { marks: string; times: string; no: string | null; step: number; passes: string; ai: string; method: string; notes: string; created: number }
const OPEN: Status[] = ["waiting", "measuring"], SHOWN: Status[] = [...OPEN, "check", "verified", "rejected"], SQL_OPEN = "('waiting', 'measuring')";
/** Why a flight does not count. The words for people are in discord.ts and in the page. */
const NO = ["gate", "cut", "pilot", "size", "unclear"];
interface FileRow { entry: string; kind: Kind; key: string; name: string; type: string; size: number; upload_id: string; done: number }
type Kind = "dvr" | "outside";

const KINDS: Kind[] = ["dvr", "outside"], PART = 16 * 1024 * 1024, MAX_FILE = 1024 ** 3, PER_DAY = 8 /* two for each course */, DAY = 86400e3, REVIEWS = 8, REVIEW_DAYS = 14, KEY_DAYS = 30, ASK = 15 * 60e3, ALLOWED = 6 * 3600e3, ASKS = 500;
// The type comes from the file name, never from the browser: these files are served from our own address.
const TYPES: Record<string, string> = { mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", ts: "video/mp2t", mkv: "video/x-matroska", webm: "video/webm" };
const TEXT = { builder: 60, drone: 80, computer: 160, sensors: 160, knows: 200 } as const;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS entries (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, user_name TEXT NOT NULL, course TEXT NOT NULL, course_name TEXT NOT NULL, claimed REAL NOT NULL,
    builder TEXT NOT NULL, drone TEXT NOT NULL, flown TEXT NOT NULL, computer TEXT NOT NULL, sensors TEXT NOT NULL, knows TEXT NOT NULL,
    status TEXT NOT NULL, thread_id TEXT, need INTEGER NOT NULL DEFAULT 2, final TEXT, reason TEXT, changed INTEGER NOT NULL DEFAULT 0, told INTEGER NOT NULL DEFAULT 0, posting INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS entries_user ON entries (user_id, created)`,
  `CREATE TABLE IF NOT EXISTS files (entry TEXT NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL,
    upload_id TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (entry, kind))`,
  `CREATE INDEX IF NOT EXISTS entries_course ON entries (course, status)`,
  `CREATE INDEX IF NOT EXISTS entries_untold ON entries (posting) WHERE changed > told`,
  `CREATE TABLE IF NOT EXISTS measurements (entry TEXT NOT NULL, user_id TEXT NOT NULL, user_name TEXT NOT NULL, marks TEXT NOT NULL, times TEXT NOT NULL, no TEXT, step REAL NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (entry, user_id))`,
  `CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, entry TEXT NOT NULL, text TEXT NOT NULL, ping TEXT)`,
  // One key for each person; a new one replaces the old one. Only its hash is kept.
  `CREATE TABLE IF NOT EXISTS keys (user_id TEXT PRIMARY KEY, user_name TEXT NOT NULL, hash TEXT NOT NULL UNIQUE, created INTEGER NOT NULL)`,
  // A program asks, its person allows it: to upload, or to measure one flight (`entry`). Only the hash of the program's secret is kept.
  `CREATE TABLE IF NOT EXISTS devices (hash TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, created INTEGER NOT NULL, allowed INTEGER, user_id TEXT, user_name TEXT, entry TEXT)`,
  // Who has looked at the marks of another. From then on what they send counts as a check.
  `CREATE TABLE IF NOT EXISTS looked (entry TEXT NOT NULL, user_id TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (entry, user_id))`,
  // Who has taken a measurement of theirs back. Once for each flight.
  `CREATE TABLE IF NOT EXISTS taken (entry TEXT NOT NULL, user_id TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (entry, user_id))`,
  // Measurements that were made by an AI.
  `CREATE TABLE IF NOT EXISTS reports (entry TEXT NOT NULL, user_id TEXT NOT NULL, ai TEXT NOT NULL, method TEXT NOT NULL, notes TEXT NOT NULL, PRIMARY KEY (entry, user_id))`,
  // What an AI has measured, until its person has looked at it and sends it. Nobody else sees it and it counts for nothing.
  `CREATE TABLE IF NOT EXISTS drafts (entry TEXT NOT NULL, user_id TEXT NOT NULL, marks TEXT NOT NULL, times TEXT NOT NULL, no TEXT, step REAL NOT NULL, passes TEXT NOT NULL, ai TEXT NOT NULL, method TEXT NOT NULL, notes TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (entry, user_id))`,
  // Measurements by an AI that its person has looked at before sending.
  `CREATE TABLE IF NOT EXISTS confirmed (entry TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY (entry, user_id))`,
  // Entries made by an agent: what it was not sure about, and the flight data (lib/log.ts) as JSON.
  `CREATE TABLE IF NOT EXISTS extras (entry TEXT PRIMARY KEY, unsure TEXT NOT NULL, log TEXT)`,
  // What the drone is made of (lib/drone.ts), as JSON.
  `CREATE TABLE IF NOT EXISTS parts (entry TEXT PRIMARY KEY, data TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS entries_status ON entries (status, created)`,
  `CREATE INDEX IF NOT EXISTS outbox_entry ON outbox (entry)`,
];
let ready: Promise<unknown> | undefined;
const database = (env: Env) => (ready ??= env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s))).catch((e) => { ready = undefined; throw e; }));

class Stop extends Error { constructor(public status: number, public code: string, public text?: string) { super(code); } }
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff", ...headers } });
const partsOf = (size: number) => Math.max(1, Math.ceil(size / PART));

export async function api(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url), at = url.pathname.replace(/^\/api\//, "").split("/"), method = request.method;
  try {
    if (request.headers.has("authorization")) return await agent(request, env, at);
    // No cookie is looked at here, and what it gives is worth nothing before a person allows it. So the check of the origin is not needed.
    if (at[0] === "device" && at.length === 1 && method === "POST") return await ask(request, env);
    // Another site must not be able to act with a visitor's login.
    // Only our own pages may change something. `cf dev` behind another address rewrites Origin; Sec-Fetch-Site comes from the browser and no page can set it.
    if (method !== "GET" && method !== "HEAD" && request.headers.get("origin") !== new URL(env.SITE_URL).origin && request.headers.get("sec-fetch-site") !== "same-origin") throw new Stop(403, "origin");
    if (at[0] === "login" && method === "GET") return login(url, env);
    if (at[0] === "callback" && method === "GET") return await callback(request, url, env);
    if (at[0] === "logout" && method === "POST") return json({}, 200, { "set-cookie": clearCookie("session") });
    if ((at[0] === "courses" || at[0] === "ranking") && at.length <= 2 && (method === "GET" || method === "HEAD")) return await data(env, at[0], at[1]);
    if (at[0] === "board" && at.length === 1 && method === "GET") return await board(env);
    if (at[0] === "public" && (method === "GET" || method === "HEAD")) return await open(request, env, at);
    const me = await hmacOpen<Session>(env.SESSION_SECRET, "session", readCookie(request, "session"));
    if (at[0] === "me" && method === "GET") return json({ user: me && { id: me.id, name: me.name, avatar: me.avatar } });
    if (at[0] === "key" && at.length === 1 && method === "POST" && me) return await newKey(env, me);
    if (!["entries", "key", "device", "open"].includes(at[0])) throw new Stop(404, "not-found");
    if (!me) throw new Stop(401, "login");
    await database(env);
    if (at[0] === "device" && at.length === 2 && method === "POST") return await allow(request, env, me, at[1]);
    if (at[0] === "open" && at.length === 1 && method === "GET") return await toMeasure(env, me);
    if (at[0] !== "entries") throw new Stop(404, "not-found");
    if (at.length === 1 && method === "POST") return await create(request, env, me);
    if (at.length === 1 && method === "GET") return await mine(env, me);
    const e = await env.DB.prepare("SELECT * FROM entries WHERE id = ?").bind(at[1]).first<Entry>();
    if (!e || (!SHOWN.includes(e.status) && e.user_id !== me.id)) throw new Stop(404, "not-found");
    if (at.length === 2 && method === "GET") return await one(env, me, e);
    if (at.length === 4 && at[2] === "video" && (method === "GET" || method === "HEAD")) return await video(request, env, e, at[3]);
    if (at.length === 3 && at[2] === "measure" && method === "POST") return await measure(request, env, me, e);
    if (at.length === 3 && at[2] === "measure" && method === "DELETE") return await takeBack(env, me, e);
    if (at.length === 3 && at[2] === "draft" && method === "DELETE") { await dropDraft(env, me, e); return json({}); }
    if (at.length === 4 && at[2] === "marks" && method === "GET") return await marksBy(env, me, e, at[3]);
    if (at.length === 3 && at[2] === "marks" && method === "POST") return await marksOf(env, me, e);
    if (at.length === 3 && at[2] === "decide" && method === "POST") return await decide(request, env, me, e);
    if (e.user_id !== me.id) throw new Stop(403, "not-yours");
    if (at.length === 2 && method === "DELETE") return await withdraw(env, e);
    if (at.length === 3 && at[2] === "review" && method === "GET") return await review(env, e);
    if (at.length === 3 && at[2] === "send" && method === "POST") return await send(request, env, me, e);
    if (at.length === 3 && at[2] === "done" && method === "POST") return await finish(request, env, e);
    if (at.length === 4 && method === "PUT") return await part(request, env, e, at[2], at[3]);
    throw new Stop(404, "not-found");
  } catch (e) {
    if (e instanceof Stop) return json({ error: e.code, text: e.text }, e.status);
    console.error(e); return json({ error: "server" }, 500);
  }
}

// ---- agents

const hash = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((x) => x.toString(16).padStart(2, "0")).join("");
const secret = (prefix: string) => prefix + [...crypto.getRandomValues(new Uint8Array(24))].map((x) => x.toString(16).padStart(2, "0")).join("");
/** A program without a key asks for leave to upload, or to measure the flight `entry`. It keeps `device` to itself and shows `url`; its person opens that, compares `code` and allows it. */
async function ask(request: Request, env: Env) {
  await database(env);
  const entry = ((await request.json().catch(() => null)) as { entry?: unknown } | null)?.entry ?? null;
  if (entry !== null && !OPEN.includes((await entryOf(env, String(entry)))?.status as Status)) throw new Stop(409, "closed");
  const now = Date.now(), n = await env.DB.prepare("SELECT count(*) AS n FROM devices WHERE allowed IS NULL AND created > ?").bind(now - ASK).first<{ n: number }>();
  if (n!.n >= ASKS) throw new Stop(429, "busy");
  // 32 letters without those that look alike.
  const device = secret("tpd_"), c = [...crypto.getRandomValues(new Uint8Array(8))].map((x) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[x % 32]).join(""), code = `${c.slice(0, 4)}-${c.slice(4)}`;
  await env.DB.prepare("INSERT INTO devices (hash, code, created, entry) VALUES (?, ?, ?, ?)").bind(await hash(device), code, now, entry).run();
  return json({ device, code, url: new URL(entry ? `/time-attack/measure/?entry=${entry}&allow=${code}` : `/time-attack/submit/?allow=${code}`, env.SITE_URL).href, seconds: ASK / 1000 }, 201);
}
/** The person allows it. From then on the program can do for them what a key can: see agent(). */
async function allow(request: Request, env: Env, me: Session, code: string) {
  // The page says what it asked the person about. A code for something else does not fit.
  const entry = ((await request.json().catch(() => null)) as { entry?: unknown } | null)?.entry ?? null;
  if (entry !== null) { const e = await entryOf(env, String(entry)); if (!e) throw new Stop(404, "not-found"); await mayNow(env, me, e); if (await env.DB.prepare("SELECT 1 FROM looked WHERE entry = ? AND user_id = ?").bind(e.id, me.id).first()) throw new Stop(409, "looked"); if ((await measuredOf(env, e.id)).some((m) => m.user_id === me.id)) throw new Stop(409, "again"); }
  const r = await env.DB.prepare("UPDATE devices SET allowed = ?, user_id = ?, user_name = ? WHERE code = ? AND entry IS ? AND allowed IS NULL AND created > ?").bind(Date.now(), me.id, me.name, code, entry, Date.now() - ASK).run();
  if (!r.meta.changes) throw new Stop(404, "device");
  return json({ allowed: true });
}
/** A key for somebody's agent. It can only put flights up for review: see agent(). */
async function newKey(env: Env, me: Session) {
  await database(env);
  const key = secret("tpk_");
  await env.DB.prepare("INSERT INTO keys (user_id, user_name, hash, created) VALUES (?, ?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET user_name = excluded.user_name, hash = excluded.hash, created = excluded.created").bind(me.id, me.name, await hash(key), Date.now()).run();
  return json({ key, days: KEY_DAYS });
}
/** Everything a key or an allowed program may do: make an entry, upload its videos, put it up for review. No cookie is looked at here, so the check of the origin is not needed. */
async function agent(request: Request, env: Env, at: string[]) {
  const key = /^Bearer (tp[kd]_[0-9a-f]{48})$/.exec(request.headers.get("authorization")!)?.[1];
  await database(env);
  const h = key && (await hash(key)), now = Date.now(), device = !!key?.startsWith("tpd_");
  const k = h && (await (device ? env.DB.prepare("SELECT user_id, user_name, entry FROM devices WHERE hash = ? AND allowed > ?").bind(h, now - ALLOWED) : env.DB.prepare("SELECT user_id, user_name FROM keys WHERE hash = ? AND created > ?").bind(h, now - KEY_DAYS * DAY)).first<{ user_id: string; user_name: string; entry?: string | null }>());
  if (device && at[0] === "device" && at.length === 1 && request.method === "GET") {
    if (!k && !(await env.DB.prepare("SELECT 1 FROM devices WHERE hash = ? AND allowed IS NULL AND created > ?").bind(h, now - ASK).first())) throw new Stop(404, "device");
    return json({ allowed: !!k });
  }
  if (!k) throw new Stop(401, "key");
  const me: Session = { id: k.user_id, name: k.user_name, exp: 0 };
  if (k.entry) return await measurer(request, env, me, k.entry, at);
  if (at[0] === "entries" && at.length === 1 && request.method === "POST") return await create(request, env, me, true);
  const e = at[0] === "entries" && (await env.DB.prepare("SELECT * FROM entries WHERE id = ? AND user_id = ? AND id IN (SELECT entry FROM extras)").bind(at[1] ?? "", me.id).first<Entry>());
  if (e && at.length === 4 && request.method === "PUT") return await part(request, env, e, at[2], at[3]);
  if (e && at.length === 3 && at[2] === "done" && request.method === "POST") return await finish(request, env, e, true);
  throw new Stop(403, "agent");
}
/** Everything a program may do that was allowed to measure one flight: read what it needs for that, and leave a measurement for its person to check. */
async function measurer(request: Request, env: Env, me: Session, id: string, at: string[]) {
  const e = at[0] === "entries" && at[1] === id && (await entryOf(env, id)), get = request.method === "GET";
  if (!e) throw new Stop(403, "agent");
  if (!OPEN.includes(e.status)) throw new Stop(409, "closed");
  // Neither the claimed time nor how many have measured. The names of the files stay away too: people write times into them.
  if (at.length === 2 && get) return json({ id: e.id, course: e.course, course_name: e.course_name, builder: e.builder, drone: e.drone, flown: e.flown, files: (await filesOf(env, id)).map((f) => ({ kind: f.kind, type: f.name.split(".").pop()!.toLowerCase(), size: f.size })) });
  if (at.length === 4 && at[2] === "video" && get) return await video(request, env, e, at[3]);
  if (at.length === 3 && at[2] === "measure" && request.method === "POST") return await measure(request, env, me, e, true);
  throw new Stop(403, "agent");
}
const extrasOf = async (env: Env, id: string) => { const x = await env.DB.prepare("SELECT unsure, log FROM extras WHERE entry = ?").bind(id).first<{ unsure: string; log: string | null }>(); return x && { unsure: x.unsure, log: x.log ? (JSON.parse(x.log) as Log) : null }; };
/** For the person whose agent made the entry: everything that will be sent. */
async function review(env: Env, e: Entry) {
  const x = await extrasOf(env, e.id);
  if (e.status !== "review" || !x) throw new Stop(409, "closed");
  const p = await env.DB.prepare("SELECT data FROM parts WHERE entry = ?").bind(e.id).first<{ data: string }>();
  return json({ parts: p ? JSON.parse(p.data) : null, course: e.course, flown: e.flown, claimed: e.claimed, builder: e.builder, drone: e.drone, computer: e.computer, sensors: e.sensors, knows: e.knows, until: e.created + REVIEW_DAYS * DAY, ...x });
}
/** The person looked at it, maybe corrected it, and sends it. */
async function send(request: Request, env: Env, me: Session, e: Entry) {
  if (e.status !== "review") throw new Stop(409, "closed");
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null, f = await fields(env, me, b);
  consent(b); await perDay(env, me);
  // "created" becomes the moment of sending: the limit for a day counts from there.
  await putParts(env, e.id, f.parts).run();
  await env.DB.prepare("UPDATE entries SET course = ?, course_name = ?, claimed = ?, builder = ?, drone = ?, flown = ?, computer = ?, sensors = ?, knows = ?, created = ?, status = 'waiting', changed = changed + 1 WHERE id = ? AND status = 'review'")
    .bind(f.course, f.name, f.claimed, f.builder, f.drone, f.flown, f.computer, f.sensors, f.knows, Date.now(), e.id).run();
  await sync(env, e.id);
  return json({ posted: !!(await entryOf(env, e.id))!.thread_id });
}

// ---- login

const back = (env: Env) => new URL("/api/callback", env.SITE_URL).href;
/** Only addresses on this site: anything else becomes the submit page. */
function nextOf(env: Env, s: string | null) {
  try { const u = new URL(s ?? "", env.SITE_URL); if (s?.startsWith("/") && u.origin === new URL(env.SITE_URL).origin) return u.pathname + u.search; } catch { /* below */ }
  return "/time-attack/submit/";
}
async function login(url: URL, env: Env) {
  // The address before the domain still shows the pages. A login has to happen where Discord sends people back to.
  const site = new URL(env.SITE_URL); if (url.hostname.endsWith(".workers.dev") && url.hostname !== site.hostname) return new Response(null, { status: 302, headers: { location: new URL(url.pathname + url.search, site).href, "cache-control": "no-store" } });
  const state = crypto.randomUUID(), u = new URL(env.DISCORD_AUTHORIZE);
  u.search = new URLSearchParams({ client_id: env.DISCORD_CLIENT_ID, response_type: "code", redirect_uri: back(env), scope: "identify guilds.members.read", state }).toString();
  const sealed = await hmacSeal(env.SESSION_SECRET, "state", { state, next: nextOf(env, url.searchParams.get("next")), exp: Date.now() + 600e3 });
  return new Response(null, { status: 302, headers: { location: u.href, "set-cookie": cookie("state", sealed, 600), "cache-control": "no-store" } });
}
async function callback(request: Request, url: URL, env: Env) {
  const s = await hmacOpen<{ state: string; next: string; exp: number }>(env.SESSION_SECRET, "state", readCookie(request, "state"));
  const go = (next: string, error?: string, session?: string) => {
    const u = new URL(next, env.SITE_URL); if (error) u.searchParams.set("error", error);
    const h = new Headers({ location: u.href, "cache-control": "no-store" }); h.append("set-cookie", clearCookie("state")); if (session) h.append("set-cookie", session);
    return new Response(null, { status: 302, headers: h });
  };
  const code = url.searchParams.get("code");
  if (!s || s.state !== url.searchParams.get("state")) return go("/time-attack/submit/", "login");
  if (!code) return go(s.next, "login"); // "Cancel" on Discord's page
  try {
    const token = await tokenFor(env, code, back(env)), member = await isMember(env, token);
    if (!member) return go(s.next, "member");
    const user = await userOf(env, token), days = 7;
    return go(s.next, undefined, cookie("session", await hmacSeal(env.SESSION_SECRET, "session", { ...user, exp: Date.now() + days * DAY }), days * 86400));
  } catch (e) { console.error(e); return go(s.next, "login"); }
}

// ---- entries

interface Listed { id: string; name: string; public: Record<string, unknown> }
/** A course, or undefined. */
const courseOf = async (env: Env, id: unknown) => (await listed(env)).find((c) => c.id === id);
async function listed(env: Env) {
  const r = await env.ASSETS.fetch(new Request(new URL("/time-attack/courses.json", env.SITE_URL)));
  if (!r.ok) throw new Error(`courses.json: ${r.status}`);
  return (await r.json()) as Listed[];
}

// ---- data for other people's programs: /api/courses, /api/ranking (see /llms.txt)

async function data(env: Env, what: string, id?: string) {
  const all = await listed(env), site = env.SITE_URL, one = all.find((c) => c.id === id);
  if (id !== undefined && !one) throw new Stop(404, "not-found", `Courses: ${all.map((c) => c.id).join(", ")}`);
  const full = (o: unknown): unknown => (typeof o === "string" ? (/^\/(time-attack|api|build)\//.test(o) ? new URL(o, site).href : o) : Array.isArray(o) ? o.map(full) : o && typeof o === "object" ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, full(v)])) : o);
  const give = (b: unknown, seconds: number) => json(b, 200, { "access-control-allow-origin": "*", "cache-control": `public, max-age=${seconds}` });
  if (what === "courses") {
    if (!one) return give({ courses: all.map((c) => full(c.public)) }, 300);
    const r = await env.ASSETS.fetch(new Request(new URL(`/time-attack/courses/${one.id}.json`, site)));
    if (!r.ok) throw new Error(`${one.id}.json: ${r.status}`);
    return give(full(await r.json()), 300);
  }
  const flights = await verified(env), of = (c: Listed) => ({ id: c.id, name: c.name, page: new URL(`/time-attack/${c.id}/`, site).href, boards: ranking(flights.filter((f) => f.course === c.id), site) });
  return give({ main_board: "three_laps", ...(one ? { course: of(one) } : { courses: all.map(of) }) }, 60);
}

/** Writes the parts of an entry, or takes them away. */
const putParts = (env: Env, id: string, p: Parts | null) => (p ? env.DB.prepare("INSERT INTO parts (entry, data) VALUES (?, ?) ON CONFLICT (entry) DO UPDATE SET data = excluded.data").bind(id, JSON.stringify(p)) : env.DB.prepare("DELETE FROM parts WHERE entry = ?").bind(id));
/** What was written about a flight, checked. A list becomes one text. */
async function fields(env: Env, me: Session, b: Record<string, unknown> | null) {
  if (!b) throw new Stop(400, "form");
  const name = (await courseOf(env, b.course))?.name, claimed = Number(b.claimed), text = {} as Record<keyof typeof TEXT, string>;
  if (!name) throw new Stop(400, "course");
  if (!(claimed > 0 && claimed < 3600)) throw new Stop(400, "claimed");
  for (const k of Object.keys(TEXT) as (keyof typeof TEXT)[]) {
    const v = b[k] ?? (k === "builder" ? me.name.slice(0, TEXT.builder) : "");
    text[k] = (Array.isArray(v) ? v.map((x) => String(x).replace(/;/g, ",").trim()).filter(Boolean).join("; ") : String(v)).replace(/\s+/g, " ").trim();
    if (!text[k] || text[k].length > TEXT[k]) throw new Stop(400, k);
  }
  const flown = String(b.flown ?? "");
  // One day more than today: it is already tomorrow in Japan.
  if (!/^\d{4}-\d\d-\d\d$/.test(flown) || !(Date.parse(flown) <= Date.now() + DAY)) throw new Stop(400, "flown");
  let parts: Parts | null;
  try { parts = readParts(b.parts); } catch (e) { if (e instanceof BadParts) throw new Stop(400, "parts", e.message); throw e; }
  return { course: String(b.course), name, claimed, flown, parts, ...text };
}
function consent(b: Record<string, unknown> | null) { if (b?.autonomous !== true || b.publish !== true) throw new Stop(400, "consent"); }
async function perDay(env: Env, me: Session) {
  const day = await env.DB.prepare("SELECT count(*) AS n FROM entries WHERE user_id = ? AND created > ? AND status NOT IN ('draft', 'review')").bind(me.id, Date.now() - DAY).first<{ n: number }>();
  if (day!.n >= PER_DAY) throw new Stop(429, "per-day");
}

/** `byAgent`: the entry ends in "review". What an agent says about consent does not count, its person is asked there. */
async function create(request: Request, env: Env, me: Session, byAgent = false) {
  if (Number(request.headers.get("content-length")) > 2e6) throw new Stop(413, "form");
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null, f0 = await fields(env, me, b);
  if (!byAgent) consent(b);
  let log: Log | null = null;
  if (byAgent) try { log = readLog(b!.log); } catch (e) { if (e instanceof BadLog) throw new Stop(400, "log", e.message); throw e; }
  const files = KINDS.map((kind) => {
    const f = (b!.files as Record<string, { name?: unknown; size?: unknown }> | undefined)?.[kind], n = String(f?.name ?? "").slice(-120), size = Number(f?.size), type = TYPES[n.split(".").pop()!.toLowerCase()];
    if (!type) throw new Stop(400, "type");
    if (!Number.isInteger(size) || size <= 0 || size > MAX_FILE) throw new Stop(400, "size");
    return { kind, name: n, size, type };
  });
  if (!byAgent) await perDay(env, me);
  else if ((await env.DB.prepare("SELECT count(*) AS n FROM entries WHERE user_id = ? AND status = 'review'").bind(me.id).first<{ n: number }>())!.n >= REVIEWS) throw new Stop(429, "reviews");
  // An upload that was given up leaves a draft. The next one clears it away.
  const old = await env.DB.prepare("SELECT * FROM entries WHERE user_id = ? AND status = 'draft'").bind(me.id).all<Entry>();
  for (const e of old.results) await drop(env, e);

  const id = crypto.randomUUID(), rows: FileRow[] = [];
  for (const f of files) {
    const key = `entries/${id}/${f.kind}`, up = await env.VIDEOS.createMultipartUpload(key, { httpMetadata: { contentType: f.type } });
    rows.push({ entry: id, key, upload_id: up.uploadId, done: 0, ...f });
  }
  await env.DB.batch([
    env.DB.prepare("INSERT INTO entries (id, user_id, user_name, course, course_name, claimed, builder, drone, flown, computer, sensors, knows, status, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)")
      .bind(id, me.id, me.name, f0.course, f0.name, f0.claimed, f0.builder, f0.drone, f0.flown, f0.computer, f0.sensors, f0.knows, Date.now()),
    ...(byAgent ? [env.DB.prepare("INSERT INTO extras (entry, unsure, log) VALUES (?, ?, ?)").bind(id, String(b!.unsure ?? "").trim().slice(0, 1000), log && JSON.stringify(log))] : []),
    putParts(env, id, f0.parts),
    ...rows.map((r) => env.DB.prepare("INSERT INTO files (entry, kind, key, name, type, size, upload_id) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(r.entry, r.kind, r.key, r.name, r.type, r.size, r.upload_id)),
  ]);
  return json({ id, part: PART }, 201);
}

const filesOf = async (env: Env, id: string) => (await env.DB.prepare("SELECT * FROM files WHERE entry = ?").bind(id).all<FileRow>()).results;

async function part(request: Request, env: Env, e: Entry, kind: string, no: string) {
  const f = (await filesOf(env, e.id)).find((x) => x.kind === kind), n = Number(no);
  if (!f || e.status !== "draft" || f.done) throw new Stop(409, "closed");
  const last = partsOf(f.size), want = n < last ? PART : f.size - (last - 1) * PART;
  if (!Number.isInteger(n) || n < 1 || n > last || !request.body || Number(request.headers.get("content-length")) !== want) throw new Stop(400, "part");
  const p = await env.VIDEOS.resumeMultipartUpload(f.key, f.upload_id).uploadPart(n, request.body);
  return json({ etag: p.etag });
}

async function finish(request: Request, env: Env, e: Entry, byAgent = false) {
  // An agent whose connection broke may ask twice.
  if (byAgent && e.status !== "draft") { if (e.status === "review") return json({ review: true }); throw new Stop(409, "closed"); }
  if (e.status === "draft") {
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null, files = await filesOf(env, e.id);
    for (const f of files) {
      if (f.done) continue;
      const etags = b?.[f.kind];
      if (!Array.isArray(etags) || etags.length !== partsOf(f.size) || !etags.every((x) => typeof x === "string")) throw new Stop(400, "part");
      const o = await env.VIDEOS.resumeMultipartUpload(f.key, f.upload_id).complete(etags.map((etag: string, i) => ({ partNumber: i + 1, etag })));
      if (o.size !== f.size) throw new Stop(400, "size");
      await env.DB.prepare("UPDATE files SET done = 1 WHERE entry = ? AND kind = ?").bind(e.id, f.kind).run();
    }
    if (byAgent) { await env.DB.prepare("UPDATE entries SET status = 'review' WHERE id = ? AND status = 'draft'").bind(e.id).run(); return json({ review: true }); }
    await env.DB.prepare("UPDATE entries SET status = 'waiting', changed = changed + 1 WHERE id = ? AND status = 'draft'").bind(e.id).run();
  } else if (!SHOWN.includes(e.status)) throw new Stop(409, "closed");
  await sync(env, e.id);
  return json({ posted: !!(await entryOf(env, e.id))!.thread_id });
}

const entryOf = (env: Env, id: string) => env.DB.prepare("SELECT * FROM entries WHERE id = ?").bind(id).first<Entry>();
const measuredOf = async (env: Env, id: string) => (await env.DB.prepare("SELECT m.*, r.ai, r.method, r.notes, (r.ai IS NULL AND EXISTS (SELECT 1 FROM looked l WHERE l.entry = m.entry AND l.user_id = m.user_id)) AS checked, EXISTS (SELECT 1 FROM entries o JOIN entries f ON f.id = m.entry WHERE o.user_id = m.user_id AND o.course = f.course AND o.created < m.created AND o.status NOT IN ('draft', 'review', 'withdrawn', 'rejected')) AS racer, EXISTS (SELECT 1 FROM confirmed c WHERE c.entry = m.entry AND c.user_id = m.user_id) AS confirmed FROM measurements m LEFT JOIN reports r ON r.entry = m.entry AND r.user_id = m.user_id WHERE m.entry = ? ORDER BY m.created").bind(id).all<MeasuredRow>()).results;
const timesOf = (e: Entry): Times => (e.final ? JSON.parse(e.final) : {});

/**
 * Brings Discord up to date with an entry: makes its post, sends what waits in the outbox, then rewrites the first message and the tags.
 * Only one call at a time does this (`posting`). If Discord is down nothing is lost: `changed` stays ahead of `told`, and retell() calls again.
 */
export async function sync(env: Env, id: string): Promise<void> {
  const lock = Date.now(), claim = await env.DB.prepare("UPDATE entries SET posting = ? WHERE id = ? AND posting < ?").bind(lock, id, lock - 60e3).run();
  if (!claim.meta.changes) return;
  try {
    for (let round = 0; round < 5; round++) {
      const e = (await entryOf(env, id))!;
      if (e.changed === e.told) break;
      if (!e.thread_id && e.status === "withdrawn") { await told(env, e); break; } // never posted, nothing to say
      const rows = await measuredOf(env, id);
      if (!e.thread_id) { e.thread_id = await createPost(env, e, rows); await env.DB.prepare("UPDATE entries SET thread_id = ? WHERE id = ?").bind(e.thread_id, id).run(); }
      for (const o of (await env.DB.prepare("SELECT * FROM outbox WHERE entry = ? ORDER BY id").bind(id).all<{ id: number; text: string; ping: string | null }>()).results) {
        await say(env, e.thread_id, o.text, o.ping); await env.DB.prepare("DELETE FROM outbox WHERE id = ?").bind(o.id).run();
      }
      await updatePost(env, e, rows); await told(env, e);
    }
  } catch (err) { console.error(err); }
  await env.DB.prepare("UPDATE entries SET posting = 0 WHERE id = ? AND posting = ?").bind(id, lock).run();
}
const told = (env: Env, e: Entry) => env.DB.prepare("UPDATE entries SET told = ? WHERE id = ?").bind(e.changed, e.id).run();
/** Every ten minutes: whatever Discord missed. */
export async function retell(env: Env) {
  await database(env);
  const r = await env.DB.prepare("SELECT id FROM entries WHERE changed > told AND status NOT IN ('draft', 'review') ORDER BY random() LIMIT 20").all<{ id: string }>();
  for (const { id } of r.results) await sync(env, id);
  await env.DB.prepare("DELETE FROM devices WHERE created < ?").bind(Date.now() - DAY).run();
  // Uploads given up, and reviews that nobody came for.
  const old = await env.DB.prepare("SELECT * FROM entries WHERE (status = 'draft' AND created < ?) OR (status = 'review' AND created < ?) LIMIT 20").bind(Date.now() - 2 * DAY, Date.now() - REVIEW_DAYS * DAY).all<Entry>();
  for (const e of old.results) await drop(env, e);
}

// ---- measuring

const mayMeasure = async (env: Env, me: Session) => !!env.DISCORD_TIMER_ROLE_ID && (await rolesOf(env, me.id)).includes(env.DISCORD_TIMER_ROLE_ID);
const s3 = (t: number) => t.toFixed(3);

/** The marks as sent by the page: time stamps in order, each at least a frame after the one before. The times are worked out here, not taken from the page. */
function read(b: Record<string, unknown> | null): { marks: Mark[]; times: Times; no: string | null; step: number } {
  if (!b) throw new Stop(400, "form");
  const no = b.no == null ? null : String(b.no);
  if (no !== null) { if (!NO.includes(no)) throw new Stop(400, "form"); return { marks: [], times: {}, no, step: 0 }; }
  if (b.gates !== true || b.uncut !== true || b.autonomous !== true) throw new Stop(400, "checks");
  const step = Number(b.step), marks = (Array.isArray(b.marks) ? b.marks : []).slice(0, 301).map((m) => ({ t: Number(m?.t), counts: m?.counts !== false }));
  if (!(step > 1 / 500 && step < 1 / 14)) throw new Stop(400, "form");
  if (marks.length > 300 || !marks.every((m, i) => Number.isFinite(m.t) && m.t >= 0 && m.t < 36000 && (!i || m.t > marks[i - 1].t))) throw new Stop(400, "form");
  const times: Times = {};
  for (const n of [1, 3, 10] as const) { const r = bestRow(marks, n); if (r) times[n] = Math.round(r.time * 1e6) / 1e6; }
  if (!times["3"]) throw new Stop(400, "three");
  return { marks, times, no: null, step };
}

/** Stops with the reason when this person may not measure this flight now. */
async function mayNow(env: Env, me: Session, e: Entry) {
  if (e.user_id === me.id) throw new Stop(403, "own");
  if (!OPEN.includes(e.status)) throw new Stop(409, "closed");
  // Without an answer from Discord nobody gets in. The page keeps the marks, so trying again costs nothing.
  if (!(await mayMeasure(env, me).catch((x) => { console.error(x); throw new Stop(503, "discord"); }))) throw new Stop(403, "role");
}
const judged = (r: MeasuredRow): Measured => ({ user_id: r.user_id, times: JSON.parse(r.times), no: r.no, step: r.step, ai: !!r.ai && !r.confirmed, checked: !!r.checked, racer: !!r.racer });
/** The marks of the first one who measured, for somebody who checks them instead of measuring. Not whose they are. Whoever gets them cannot measure on their own any more. */
async function marksOf(env: Env, me: Session, e: Entry) {
  await mayNow(env, me, e);
  const rows = await measuredOf(env, e.id), r = rows.find((x) => !x.no && !x.checked);
  if (rows.some((x) => x.user_id === me.id)) throw new Stop(409, "again");
  if (!r || !checkable(rows.map(judged), await bestOf(env, e))) throw new Stop(409, "uncheckable");
  await env.DB.prepare("INSERT OR IGNORE INTO looked (entry, user_id, created) VALUES (?, ?, ?)").bind(e.id, me.id, Date.now()).run();
  await dropDraft(env, me, e); return json({ marks: JSON.parse(r.marks) });
}
/** The marks that somebody sent, to look at them in the lap timer: one's own at any time, those of others when the flight is settled. */
async function marksBy(env: Env, me: Session, e: Entry, user: string) {
  const r = (await measuredOf(env, e.id)).find((x) => x.user_id === user); if (!r || r.no) throw new Stop(404, "not-found");
  if (user !== me.id && !["verified", "rejected"].includes(e.status) && !(e.status === "check" && me.id === env.DISCORD_OWNER_ID)) throw new Stop(403, "not-yours");
  return json({ marks: JSON.parse(r.marks) });
}
const draftOf = (env: Env, me: Session, e: Entry) => env.DB.prepare("SELECT * FROM drafts WHERE entry = ? AND user_id = ?").bind(e.id, me.id).first<Draft>();
const dropDraft = (env: Env, me: Session, e: Entry) => env.DB.prepare("DELETE FROM drafts WHERE entry = ? AND user_id = ?").bind(e.id, me.id).run();
/** A person sends a measurement, or an AI leaves one for its person (`byAi`), who looks at it in the lap timer and sends it from there with `draft`. */
async function measure(request: Request, env: Env, me: Session, e: Entry, byAi = false) {
  await mayNow(env, me, e); if (byAi && (await env.DB.prepare("SELECT 1 FROM looked WHERE entry = ? AND user_id = ?").bind(e.id, me.id).first())) throw new Stop(409, "looked");
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null, m = read(b), said = { ai: "", method: "", notes: "" }; let seen = "", passes: Pass[] = [];
  if (byAi) {
    if (!m.no && b!.size !== true) throw new Stop(400, "checks");
    if (!m.no) { // one lap opening by opening: an AI once took two laps for one and was sure of it
      const p = (Array.isArray(b!.passes) ? b!.passes : []).map((x): Pass => ({ o: String(x?.[0]), t: Number(x?.[1]) })), order = (await courseOf(env, e.course))!.public.order as string[];
      if (!p.length) throw new Stop(400, "passes", "passes: every opening of one lap is needed now. Fetch measure-flight.mjs and the instructions again.");
      const wrong = p.every((x) => Number.isFinite(x.t)) ? wholeLap(p, m.marks.map((x) => x.t), order) : "times are missing"; if (wrong) throw new Stop(400, "passes", `passes: ${wrong}.`);
      passes = p; seen = ` Openings of one lap: ${p.map((x) => `${x.o} ${x.t.toFixed(2)}`).join(", ")} s.`;
    }
    for (const [k, max] of [["ai", 80], ["method", 1000], ["notes", 1000]] as const) { said[k] = String(b![k] ?? "").replace(/\s+/g, " ").trim(); if (said[k].length > max || (k !== "notes" && !said[k])) throw new Stop(400, k); }
  }
  if ((await measuredOf(env, e.id)).some((x) => x.user_id === me.id)) throw new Stop(409, "again");
  if (byAi) {
    await env.DB.prepare("INSERT OR REPLACE INTO drafts (entry, user_id, marks, times, no, step, passes, ai, method, notes, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(e.id, me.id, JSON.stringify(m.marks), JSON.stringify(m.times), m.no, m.step, JSON.stringify(passes), said.ai, said.method, (said.notes + seen).trim(), Date.now()).run();
    return json({ draft: true });
  }
  const d = b!.draft == null ? null : await draftOf(env, me, e); if (b!.draft != null && d?.created !== b!.draft) throw new Stop(409, "draft"); // it was replaced while they looked
  // The report first: a measurement by an AI must never be seen as one by a person. If the measurement is refused, what is left here belongs to nothing.
  await env.DB.batch([
    ...["reports", "confirmed"].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE entry = ? AND user_id = ? AND NOT EXISTS (SELECT 1 FROM measurements m WHERE m.entry = ${t}.entry AND m.user_id = ${t}.user_id)`).bind(e.id, me.id)),
    ...(d ? [env.DB.prepare("INSERT OR IGNORE INTO reports (entry, user_id, ai, method, notes) VALUES (?, ?, ?, ?, ?)").bind(e.id, me.id, d.ai, d.method, d.notes), env.DB.prepare("INSERT OR IGNORE INTO confirmed (entry, user_id) VALUES (?, ?)").bind(e.id, me.id)] : []),
  ]);
  const put = await env.DB.prepare(`INSERT INTO measurements (entry, user_id, user_name, marks, times, no, step, created) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM entries WHERE id = ? AND status IN ${SQL_OPEN}) ON CONFLICT DO NOTHING`)
    .bind(e.id, me.id, me.name, JSON.stringify(m.marks), JSON.stringify(m.times), m.no, m.step, Date.now(), e.id).run();
  if (!put.meta.changes) throw new Stop(409, "again");
  await dropDraft(env, me, e);
  return await weigh(env, e, (rows, v) => `<@${me.id}>${d ? ", with an AI," : ""} ${rows.find((r) => r.user_id === me.id)?.checked ? "checked the marks of" : "measured"} this flight (${rows.length} of ${v.state === "open" ? v.need : rows.length}).`);
}
/**
 * Somebody takes their own measurement back, because their AI was not done or it was the wrong button. Only before it is settled, when they have seen no numbers,
 * and once for each flight, so that nobody can try until it fits. The thread says so. Who has looked at the marks of another stays one who checks.
 */
async function takeBack(env: Env, me: Session, e: Entry) {
  const now = Date.now(), own = (t: string) => env.DB.prepare(`DELETE FROM ${t} WHERE entry = ? AND user_id = ? AND EXISTS (SELECT 1 FROM taken WHERE entry = ? AND user_id = ? AND created = ?)`).bind(e.id, me.id, e.id, me.id, now);
  const [done] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO taken (entry, user_id, created) SELECT entry, user_id, ? FROM measurements WHERE entry = ? AND user_id = ? AND EXISTS (SELECT 1 FROM entries WHERE id = ? AND status IN ('waiting', 'measuring', 'check')) ON CONFLICT DO NOTHING`).bind(now, e.id, me.id, e.id),
    own("measurements"), own("reports"), own("confirmed"), own("drafts"), own("devices"), // the program that sent it must not send again without a new yes
    // Three could not settle it: nobody but the organiser has seen numbers then. It is open again.
    env.DB.prepare("UPDATE entries SET status = 'measuring' WHERE id = ? AND status = 'check' AND EXISTS (SELECT 1 FROM taken WHERE entry = ? AND user_id = ? AND created = ?)").bind(e.id, e.id, me.id, now),
  ]);
  if (!done.meta.changes) throw new Stop(409, !([...OPEN, "check"] as Status[]).includes((await entryOf(env, e.id))!.status) ? "closed" : (await measuredOf(env, e.id)).some((x) => x.user_id === me.id) ? "once" : "none");
  return await weigh(env, e, (rows, v) => `<@${me.id}> took their measurement back (${rows.length} of ${v.state === "open" ? v.need : rows.length}).`);
}
/** What the measurements say now: writes it down, and tells it after `line`, which says what has just happened. */
async function weigh(env: Env, e: Entry, line: (rows: MeasuredRow[], v: Verdict) => string) {
  const rows = await measuredOf(env, e.id), v = verdict(rows.map(judged), await bestOf(env, e)), count = line(rows, v);
  if (v.state === "open") {
    // Not said here that they differ or that it is fast: the next one should not know.
    await env.DB.batch([
      env.DB.prepare(`UPDATE entries SET status = ?, need = ?, changed = changed + 1 WHERE id = ? AND status IN ${SQL_OPEN}`).bind(rows.length ? "measuring" : "waiting", v.need, e.id),
      env.DB.prepare("INSERT INTO outbox (entry, text) VALUES (?, ?)").bind(e.id, count),
    ]);
  } else {
    await env.DB.prepare("INSERT INTO outbox (entry, text) VALUES (?, ?)").bind(e.id, count).run();
    if (v.state === "check") await settle(env, e, "check", {}, null, rows, `The measurements do not settle this flight. <@${env.DISCORD_OWNER_ID}> looks at it.`, env.DISCORD_OWNER_ID);
    else if (v.state === "rejected") await settle(env, e, "rejected", {}, v.reason, rows);
    else await settle(env, e, "verified", v.times, null, rows);
  }
  await sync(env, e.id);
  return json({ status: (await entryOf(env, e.id))!.status });
}

/** The fastest three laps on the board of this course, without this entry. */
async function bestOf(env: Env, e: Entry) {
  const r = await env.DB.prepare("SELECT final FROM entries WHERE course = ? AND status = 'verified' AND id != ?").bind(e.course, e.id).all<{ final: string }>();
  const all = r.results.map((x) => (JSON.parse(x.final) as Times)["3"] ?? null).filter((x) => x !== null);
  return all.length ? Math.min(...all) : null;
}

/** Writes a result and what the thread says about it: the result, and who measured what. `from`: the states it may come from. */
async function settle(env: Env, e: Entry, to: Status, times: Times, reason: string | null, rows: MeasuredRow[], text?: string, ping = e.user_id, from: Status[] = OPEN) {
  const who = rows.map((r) => { const t = JSON.parse(r.times) as Times; return `- <@${r.user_id}>${r.ai ? `, with an AI${r.confirmed ? " and checked it" : ""}` : r.checked ? ", checked the marks" : ""}${r.racer ? ", races on this course too" : ""}: ${r.no ? `does not count, ${REASON[r.no]}` : `${s3(t["3"]!)} s`}`; });
  const head = text ?? (to === "verified" ? `**Verified: ${s3(times["3"]!)} s** for three laps in a row. <@${e.user_id}>\nOn the board: ${new URL(`/time-attack/${e.course}/`, env.SITE_URL).href}` : `**This flight does not count:** ${reasons(reason)}. <@${e.user_id}>`);
  const done = await env.DB.prepare(`UPDATE entries SET status = ?, final = ?, reason = ?, changed = changed + 1 WHERE id = ? AND status IN (${from.map(() => "?").join()})`)
    .bind(to, to === "verified" ? JSON.stringify(times) : null, reason, e.id, ...from).run();
  // Two people at the same moment: the first one settles it and tells it.
  if (done.meta.changes) await env.DB.prepare("INSERT INTO outbox (entry, text, ping) VALUES (?, ?, ?)").bind(e.id, [head, ...(to === "check" ? [] : who)].join("\n"), ping).run();
  return !!done.meta.changes;
}

/** The organiser: takes the times of one person when three did not settle it, or takes a flight off at any time. */
async function decide(request: Request, env: Env, me: Session, e: Entry) {
  if (me.id !== env.DISCORD_OWNER_ID) throw new Stop(403, "not-yours");
  const b = (await request.json().catch(() => null)) as { use?: unknown; no?: unknown } | null, rows = await measuredOf(env, e.id);
  let ok = false;
  if (typeof b?.no === "string" && NO.includes(b.no)) ok = await settle(env, e, "rejected", {}, b.no, rows, undefined, undefined, ["waiting", "measuring", "check", "verified"]);
  else {
    const r = rows.find((x) => x.user_id === b?.use && !x.no);
    if (!r) throw new Stop(400, "form");
    const t = JSON.parse(r.times) as Times; for (const k of Object.keys(t) as (keyof Times)[]) t[k] = Math.round(t[k]! * 1000) / 1000;
    ok = await settle(env, e, "verified", t, null, rows, undefined, undefined, ["check"]);
  }
  if (!ok) throw new Stop(409, "closed");
  await sync(env, e.id);
  return json({ status: (await entryOf(env, e.id))!.status });
}

async function mine(env: Env, me: Session) {
  const r = await env.DB.prepare("SELECT id, course_name, claimed, flown, status, thread_id, final, reason FROM entries WHERE user_id = ? AND status NOT IN ('draft', 'withdrawn') ORDER BY created DESC LIMIT 50").bind(me.id).all<Entry>();
  return json({ entries: r.results.map((e) => ({ id: e.id, course: e.course_name, claimed: e.claimed, flown: e.flown, status: e.status, time: timesOf(e)["3"] ?? null, reason: e.reason, posted: !!e.thread_id, thread: e.thread_id && `https://discord.com/channels/${env.DISCORD_GUILD_ID}/${e.thread_id}` })) });
}
/** Every flight that still needs a measurement, for the list in the lap timer. Oldest first. */
async function toMeasure(env: Env, me: Session) {
  const r = await env.DB.prepare(`SELECT id, course_name, builder, flown, user_id, EXISTS (SELECT 1 FROM measurements m WHERE m.entry = entries.id AND m.user_id = ?) AS measured, EXISTS (SELECT 1 FROM drafts d WHERE d.entry = entries.id AND d.user_id = ?) AS drafted FROM entries WHERE status IN ${SQL_OPEN} ORDER BY created LIMIT 100`).bind(me.id, me.id).all<Entry & { measured: number; drafted: number }>();
  return json({ flights: r.results.map((e) => ({ id: e.id, course: e.course_name, builder: e.builder, flown: e.flown, mine: e.user_id === me.id, measured: !!e.measured, drafted: !!e.drafted })) });
}
/** For the people who measure. The claimed time is left out on purpose: nobody should aim at it. */
async function one(env: Env, me: Session, e: Entry) {
  const m = await measuredOf(env, e.id), owner = me.id === env.DISCORD_OWNER_ID, mine = e.user_id === me.id, measured = m.some((x) => x.user_id === me.id);
  // One's own are shown to oneself at any time: an AI may have made them. Until the flight is settled nobody sees numbers of others, also not the organiser, who may want to measure it too.
  const back = (OPEN.includes(e.status) || e.status === "check") && measured && !(await env.DB.prepare("SELECT 1 FROM taken WHERE entry = ? AND user_id = ?").bind(e.id, me.id).first());
  const open = OPEN.includes(e.status), rows = m.map((x) => ({ user: x.user_id, name: x.user_name, by_ai: !!x.ai, confirmed: !!x.confirmed, checked: !!x.checked, mine: x.user_id === me.id, ...((open || (e.status === "check" && !owner)) && x.user_id !== me.id ? {} : { times: JSON.parse(x.times), no: x.no, ai: x.ai, method: x.method, notes: x.notes }) }));
  // Discord may be down. Then the page lets people try, and the check at sending decides.
  const may = open && !mine && !measured && (await mayMeasure(env, me).catch((x) => (console.error(x), true)));
  const d = may ? await draftOf(env, me, e) : null, draft = d && { marks: JSON.parse(d.marks), times: JSON.parse(d.times), passes: JSON.parse(d.passes), no: d.no, ai: d.ai, method: d.method, notes: d.notes, created: d.created };
  return json({ id: e.id, course: e.course_name, course_id: e.course, builder: e.builder, drone: e.drone, flown: e.flown, status: e.status, need: e.need, draft, mine, measured, back, owner, may, looked: !!(await env.DB.prepare("SELECT 1 FROM looked WHERE entry = ? AND user_id = ?").bind(e.id, me.id).first()), check: may && checkable(m.map(judged), await bestOf(env, e)), rows, times: timesOf(e), reason: e.reason });
}

/** A verified flight as everybody may see it: no Discord ids, no names of the people who measured. */
const shown = (e: Entry & { people: number; with_ai: number; checked: number; parts: string | null }) => ({ parts: e.parts ? (JSON.parse(e.parts) as Parts) : null, id: e.id, course: e.course, course_name: e.course_name, builder: e.builder, drone: e.drone, date: e.flown, times: timesOf(e), computer: e.computer, sensors: e.sensors, knows: e.knows, people: e.people, with_ai: e.with_ai, checked: e.checked });
const VERIFIED = "SELECT *, (SELECT count(*) FROM measurements m WHERE m.entry = entries.id AND m.no IS NULL) AS people, (SELECT count(*) FROM measurements m JOIN reports r ON r.entry = m.entry AND r.user_id = m.user_id WHERE m.entry = entries.id AND m.no IS NULL) AS with_ai, (SELECT count(*) FROM measurements m JOIN looked l ON l.entry = m.entry AND l.user_id = m.user_id WHERE m.entry = entries.id AND m.no IS NULL AND NOT EXISTS (SELECT 1 FROM reports r WHERE r.entry = m.entry AND r.user_id = m.user_id)) AS checked, (SELECT data FROM parts p WHERE p.entry = entries.id) AS parts FROM entries WHERE status = 'verified'";
/**
 * All verified flights. `key` says which of them belong together: it follows the Discord account, not the name somebody typed,
 * so nobody can push another entrant's row away by taking that name.
 */
async function verified(env: Env): Promise<(ReturnType<typeof shown> & Verified)[]> {
  await database(env);
  const r = await env.DB.prepare(`${VERIFIED} ORDER BY created LIMIT 1000`).all<Entry & { people: number; with_ai: number; checked: number; parts: string | null }>(), users = [...new Set(r.results.map((e) => e.user_id))];
  return r.results.map((e) => ({ ...shown(e), key: `#${users.indexOf(e.user_id)}` }));
}
/** For the pages. `waiting`: how many flights of a course nobody has settled yet. */
const board = async (env: Env) => {
  const flights = await verified(env), w = await env.DB.prepare(`SELECT course, count(*) AS n FROM entries WHERE status IN ('waiting', 'measuring', 'check') GROUP BY course`).all<{ course: string; n: number }>();
  return json({ flights, waiting: Object.fromEntries(w.results.map((x) => [x.course, x.n])) });
};
async function open(request: Request, env: Env, at: string[]) {
  await database(env);
  const e = await env.DB.prepare(`${VERIFIED} AND id = ?`).bind(at[1] ?? "").first<Entry & { people: number; with_ai: number; checked: number; parts: string | null }>();
  if (!e) throw new Stop(404, "not-found");
  if (at.length === 2) return json({ ...shown(e), log: (await extrasOf(env, e.id))?.log ?? null }, 200, { "access-control-allow-origin": "*" });
  if (at.length === 4 && at[2] === "video") return video(request, env, e, at[3]);
  if (at.length === 3 && at[2] === "face") {
    const r = await faceOf(env, e.user_id).catch((x) => (console.error(x), null));
    if (!r?.ok) throw new Stop(503, "discord");
    return new Response(r.body, { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" } });
  }
  throw new Stop(404, "not-found");
}

async function video(request: Request, env: Env, e: Entry, kind: string) {
  const f = (await filesOf(env, e.id)).find((x) => x.kind === kind && x.done);
  if (!f) throw new Stop(404, "not-found");
  const h = new Headers({ "content-type": f.type, "accept-ranges": "bytes", "cache-control": "private, no-cache", "x-content-type-options": "nosniff" });
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  let from = 0, to = f.size - 1;
  if (m && (m[1] || m[2])) {
    from = m[1] ? +m[1] : Math.max(0, f.size - +m[2]); to = m[1] && m[2] ? Math.min(+m[2], to) : to;
    if (from > to) return new Response(null, { status: 416, headers: { "content-range": `bytes */${f.size}` } });
    h.set("content-range", `bytes ${from}-${to}/${f.size}`);
  }
  h.set("content-length", String(to - from + 1));
  const status = h.has("content-range") ? 206 : 200;
  if (request.method === "HEAD") return new Response(null, { status, headers: h });
  const o = await env.VIDEOS.get(f.key, { range: { offset: from, length: to - from + 1 } });
  if (!o) throw new Stop(404, "not-found");
  return new Response(o.body, { status, headers: h });
}

/** Takes the files of an entry out of the store. */
async function wipe(env: Env, e: Entry) {
  for (const f of await filesOf(env, e.id)) {
    if (f.done) await env.VIDEOS.delete(f.key);
    else await env.VIDEOS.resumeMultipartUpload(f.key, f.upload_id).abort().catch((x) => console.error(x)); // may be gone already
  }
}
async function drop(env: Env, e: Entry) {
  await wipe(env, e);
  await env.DB.batch([...["files", "extras", "parts"].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE entry = ?`).bind(e.id)), env.DB.prepare("DELETE FROM entries WHERE id = ?").bind(e.id)]);
}
async function withdraw(env: Env, e: Entry) {
  if (e.status === "draft" || e.status === "review") { await drop(env, e); return json({ posted: true }); }
  if (SHOWN.includes(e.status)) {
    await wipe(env, e);
    await env.DB.batch([
      ...["files", "extras", "parts", "measurements", "reports", "confirmed", "drafts", "looked", "taken", "outbox"].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE entry = ?`).bind(e.id)),
      env.DB.prepare("UPDATE entries SET status = 'withdrawn', changed = changed + 1 WHERE id = ?").bind(e.id),
    ]);
  }
  await sync(env, e.id);
  // The videos are gone in any case. False only means that the post still shows the old text; retell() changes it later.
  const n = (await entryOf(env, e.id))!;
  return json({ posted: n.changed === n.told });
}
