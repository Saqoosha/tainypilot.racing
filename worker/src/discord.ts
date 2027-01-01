// Discord: login (OAuth2), and the forum post of a flight. One flight has one post; its first message always shows the current state.
import type { Entry, Env, MeasuredRow } from "./api";

async function call<T>(env: Env, path: string, init: RequestInit, auth: string): Promise<T> {
  const r = await fetch(env.DISCORD_API + path, { ...init, headers: { authorization: auth, "user-agent": "DiscordBot (https://tainypilot.racing, 1)", ...init.headers } });
  if (!r.ok) throw Object.assign(new Error(`Discord ${init.method ?? "GET"} ${path.split("?")[0]}: ${r.status} ${(await r.text()).slice(0, 300)}`), { status: r.status });
  return r.json() as Promise<T>;
}
const bot = <T>(env: Env, path: string, method = "GET", body?: unknown) =>
  call<T>(env, path, { method, ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) }, `Bot ${env.DISCORD_BOT_TOKEN}`);

export async function tokenFor(env: Env, code: string, redirect: string) {
  const body = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirect });
  return (await call<{ access_token: string }>(env, "/oauth2/token", { method: "POST", body }, `Basic ${btoa(`${env.DISCORD_CLIENT_ID}:${env.DISCORD_CLIENT_SECRET}`)}`)).access_token;
}
export async function userOf(env: Env, token: string) {
  const u = await call<{ id: string; username: string; global_name?: string | null; avatar?: string | null }>(env, "/users/@me", {}, `Bearer ${token}`);
  return { id: u.id, name: u.global_name || u.username, avatar: /^(a_)?[0-9a-f]{32}$/.test(u.avatar ?? "") ? u.avatar : null };
}
/** Somebody's picture as it is now. Goes through the Worker because its address holds the Discord id, which the public pages do not show. */
export async function faceOf(env: Env, id: string) {
  const { avatar } = await bot<{ avatar?: string | null }>(env, `/users/${id}`);
  return fetch("https://cdn.discordapp.com/" + (/^(a_)?[0-9a-f]{32}$/.test(avatar ?? "") ? `avatars/${id}/${avatar}.png?size=96` : `embed/avatars/${Number((BigInt(id) >> 22n) % 6n)}.png`));
}
export async function isMember(env: Env, token: string) {
  try { await call(env, `/users/@me/guilds/${env.DISCORD_GUILD_ID}/member`, {}, `Bearer ${token}`); return true; } catch (e) {
    if ((e as { status?: number }).status === 404) return false;
    throw e;
  }
}

/** What people typed is shown as they typed it: no headings, links or mentions out of it. */
const plain = (s: string) => s.replace(/[\\*_~`|>#\[\]()<@:-]/g, "\\$&");
export const REASON: Record<string, string> = { gate: "an opening was missed", cut: "the recording is cut or not at real speed", pilot: "a person flew the drone", size: "the course does not have the size in the rules", unclear: "the passes cannot be seen well enough" };
export const reasons = (r: string | null) => (r ?? "").split(",").map((x) => REASON[x] ?? x).join("; ");
export const rolesOf = async (env: Env, user: string) => (await bot<{ roles: string[] }>(env, `/guilds/${env.DISCORD_GUILD_ID}/members/${user}`)).roles;

function statusOf(e: Entry, n: number) {
  const t = e.final && (JSON.parse(e.final) as Record<string, number>);
  switch (e.status) {
    case "waiting": return "Waiting for measurements";
    case "measuring": return `Measured by ${n} of ${e.need}`;
    case "check": return "The organiser looks at the measurements";
    case "verified": return `Verified, ${(t as Record<string, number>)["3"].toFixed(3)} s for three laps in a row`;
    case "rejected": return `Does not count: ${reasons(e.reason)}`;
    default: return "Withdrawn by the pilot";
  }
}
const TAG: Record<string, string> = { waiting: "Waiting", measuring: "Measuring", check: "Measuring", verified: "Verified", rejected: "Rejected", withdrawn: "Withdrawn" };

function message(env: Env, e: Entry, rows: MeasuredRow[]) {
  const link = (p: string) => new URL(p, env.SITE_URL).href;
  const lines = [`**Status: ${statusOf(e, rows.length)}**`];
  if (rows.length) lines.push(`Measured by: ${rows.map((r) => `<@${r.user_id}>${r.ai ? " with an AI" : r.checked ? " (checked the marks)" : ""}`).join(", ")}`);
  if (e.status !== "withdrawn") lines.push(
    "", `Entrant: ${plain(e.builder)}, sent by <@${e.user_id}>`, `Drone: ${plain(e.drone)}`, `Flown on: ${e.flown}`, `Flight computed: ${plain(e.computer)}`, `Sensors: ${plain(e.sensors)}`, `Known before the flight: ${plain(e.knows)}`,
    "", ...(e.status === "verified" ? [`[Videos, public](${link(`/time-attack/flight/?id=${e.id}`)})`] : []), `[${e.status === "waiting" || e.status === "measuring" ? "Measure the laps" : "Open in the lap timer"}](${link(`/time-attack/measure/?entry=${e.id}`)})`);
  return { content: lines.join("\n"), allowed_mentions: { parse: [] }, flags: 4 }; // 4: no link previews
}

/** Tags by their name in the forum. A name that the forum does not have is left out. */
async function tags(env: Env, e: Entry) {
  const c = await bot<{ available_tags?: { id: string; name: string }[] }>(env, `/channels/${env.DISCORD_FORUM_ID}`);
  return [e.course_name, TAG[e.status]].flatMap((n) => c.available_tags?.find((t) => t.name.toLowerCase() === n.toLowerCase())?.id ?? []);
}
/** Makes the post and returns the id of its thread. The first message has the same id. */
export async function createPost(env: Env, e: Entry, rows: MeasuredRow[]) {
  const name = `${e.course_name}: ${e.builder}, ${e.flown}`.slice(0, 100);
  return (await bot<{ id: string }>(env, `/channels/${env.DISCORD_FORUM_ID}/threads`, "POST", { name, applied_tags: await tags(env, e), message: { ...message(env, e, rows), allowed_mentions: { parse: [], users: [e.user_id] } } })).id;
}
export async function updatePost(env: Env, e: Entry, rows: MeasuredRow[]) {
  await bot(env, `/channels/${e.thread_id}/messages/${e.thread_id}`, "PATCH", message(env, e, rows));
  await bot(env, `/channels/${e.thread_id}`, "PATCH", { applied_tags: await tags(env, e) });
}
/** A message in the thread. Names are shown for everybody in it, only `ping` gets a notification. */
export const say = (env: Env, thread: string, text: string, ping: string | null) => bot(env, `/channels/${thread}/messages`, "POST", { content: text, allowed_mentions: { parse: [], users: ping ? [ping] : [] }, flags: 4 });
