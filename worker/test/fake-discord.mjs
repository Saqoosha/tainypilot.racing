// A stand-in for Discord on this computer, for tests: login page, members, one forum. Nothing reaches the real Discord.
import http from "node:http";
const PORT = +(process.env.FAKE_PORT ?? 4340);
const people = { ada: { id: "1001", username: "ada", global_name: "Ada", avatar: "a".repeat(32) }, bob: { id: "1002", username: "bob", global_name: process.env.PRACTICE ? "Bob" : null }, eve: { id: "1003", username: "eve", global_name: "Eve", outsider: true },
  cyd: { id: "1004", username: "cyd", global_name: process.env.PRACTICE && "Cyd" }, dan: { id: "1005", username: "dan", global_name: process.env.PRACTICE && "Dan" }, fay: { id: "1006", username: "fay" }, own: { id: "9001", username: "own", global_name: process.env.PRACTICE && "Organiser" } };
const timers = ["1002", "1004", "1005"], idOf = (u) => (u.id === "9001" ? u.id : u.id + state.run);
const state = { run: "", who: "ada", failPosts: 0, threads: [], edits: [], seen: [], said: [], tagged: [], mute: false };
http.createServer(async (q, r) => {
  const u = new URL(q.url, "http://x"), p = u.pathname, send = (c, b, h = {}) => { r.writeHead(c, { "content-type": "application/json", ...h }); r.end(JSON.stringify(b)); };
  let body = ""; for await (const c of q) body += c;
  const auth = q.headers.authorization ?? "", bot = auth === "Bot test-bot-token", user = people[auth.replace("Bearer token-", "")];
  if (p === "/_state") { if (body) Object.assign(state, JSON.parse(body)); return send(200, state); }
  if (process.env.PRACTICE && (p === "/" || (p === "/oauth2/authorize" && !u.searchParams.has("who")))) { r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return r.end(page(u, p === "/")); }
  if (p === "/oauth2/authorize") {
    if (process.env.PRACTICE) state.who = u.searchParams.get("who") in people ? u.searchParams.get("who") : null;
    state.seen.push(Object.fromEntries(u.searchParams));
    const b = new URL(u.searchParams.get("redirect_uri")); b.searchParams.set("state", u.searchParams.get("state"));
    state.who ? b.searchParams.set("code", `code-${state.who}`) : b.searchParams.set("error", "access_denied");
    return send(302, {}, { location: b.href });
  }
  if (p === "/api/oauth2/token") {
    const f = new URLSearchParams(body), ok = auth === `Basic ${btoa("app:test-client-secret")}` && f.get("grant_type") === "authorization_code" && f.get("redirect_uri")?.endsWith("/api/callback");
    return ok ? send(200, { access_token: f.get("code").replace("code-", "token-") }) : send(401, { message: "bad client" });
  }
  if (p === "/api/users/@me") return user ? send(200, { ...user, id: idOf(user) }) : send(401, {});
  if (p === "/api/users/@me/guilds/77/member") return !user ? send(401, {}) : user.outsider ? send(404, { message: "Unknown Guild" }) : send(200, { roles: [] });
  if (!bot) return send(401, { message: "no bot" });
  if (state.mute === "all") return send(503, { message: "down" });
  if (/^\/api\/users\/\d+$/.test(p)) return send(200, { avatar: null });
  if (p.startsWith("/api/guilds/77/members/")) { const id = p.split("/").pop(); return send(200, { roles: timers.some((t) => t + state.run === id) ? ["99"] : [] }); }
  if (state.mute) return send(503, { message: "down" });
  if (p === "/api/channels/88" && q.method === "GET") return send(200, { available_tags: [{ id: "t0", name: "CUBE 0" }, { id: "t1", name: "Waiting" }, { id: "t2", name: "Measuring" }, { id: "t3", name: "Verified" }, { id: "t4", name: "Rejected" }] });
  if (p === "/api/channels/88/threads" && q.method === "POST") {
    if (state.failPosts > 0) { state.failPosts--; return send(503, { message: "down" }); }
    const id = String(5000 + state.threads.length); state.threads.push({ id, ...JSON.parse(body) }); return send(201, { id });
  }
  if (/^\/api\/channels\/(\d+)\/messages\/\1$/.test(p) && q.method === "PATCH") { state.edits.push({ id: p.split("/")[3], ...JSON.parse(body) }); return send(200, {}); }
  const c = /^\/api\/channels\/(\d+)(\/messages)?$/.exec(p);
  if (c?.[2] && q.method === "POST") { state.said.push({ thread: c[1], ...JSON.parse(body) }); return send(200, {}); }
  if (c && !c[2] && q.method === "PATCH") { state.tagged.push({ thread: c[1], ...JSON.parse(body) }); return send(200, {}); }
  send(404, { message: "Unknown " + p });
}).listen(PORT, "127.0.0.1", () => console.log("fake Discord on " + PORT));

// Practice (practice.sh): the login asks who you are, and "/" shows what would be on Discord.
function page(u, forum) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`), text = (s) => esc(s).replace(/\\(.)/g, "$1").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/&#60;@(\d+)&#62;/g, (_, id) => "<b>@" + (Object.values(people).find((x) => x.id === id)?.global_name ?? id) + "</b>").replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>').replace(/(^|\s)(https?:\S+)/g, '$1<a href="$2">$2</a>');
  const roles = { ada: "送る人", bob: "測る人 1", cyd: "測る人 2", dan: "測る人 3", own: "主催者" }, tag = (t) => ({ t0: "CUBE 0", t1: "Waiting", t2: "Measuring", t3: "Verified", t4: "Rejected" })[t];
  const body = forum
    ? "<h1>練習用の #time-attack</h1><p>本物の Discord には何も届きません。</p>" + (state.threads.map((t) => { const first = state.edits.filter((e) => e.id === t.id).at(-1)?.content ?? t.message.content, tags = state.tagged.filter((x) => x.thread === t.id && x.applied_tags).at(-1)?.applied_tags ?? t.applied_tags; return `<article><h2>${esc(t.name)}</h2><p>${tags.map((x) => `<i>${tag(x)}</i>`).join(" ")}</p><pre>${text(first)}</pre>${state.said.filter((m) => m.thread === t.id).map((m) => `<pre class=m>${text(m.content)}</pre>`).join("")}</article>`; }).reverse().join("") || "<p>まだ投稿がありません。</p>")
    : "<h1>練習: 誰としてログインする？</h1>" + Object.entries(roles).map(([k, v]) => { const n = new URL(u); n.searchParams.set("who", k); return `<p><a class=b href="${esc(n.pathname + n.search)}">${v} (${people[k].global_name})</a></p>`; }).join("");
  return `<!doctype html><meta name=viewport content="width=device-width"><title>練習</title><style>body{font:16px/1.6 sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem}pre{white-space:pre-wrap;font:inherit;border-left:4px solid #d61f8f;padding-left:1rem}.m{border-color:#bbb}article{border:1px solid #bbb;padding:0 1.2rem 1rem;margin:1rem 0}i{font-style:normal;border:1px solid;padding:0 .5rem}.b{display:inline-block;border:1.5px solid;padding:.6rem 1rem;color:inherit;text-decoration:none;font-weight:700}</style>${body}`;
}
