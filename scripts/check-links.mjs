// Every link, picture, video, file and #anchor on every page of a running preview. Usage: node scripts/check-links.mjs http://host:port
const base = process.argv[2] ?? "http://127.0.0.1:4330", seen = new Map(), todo = ["/"], ids = {}, out = new Set(), anchors = [];
let bad = 0; const fail = (...a) => { bad++; console.log("BAD", ...a); };
while (todo.length) {
  const p = todo.pop(); if (seen.has(p)) continue;
  const r = await fetch(base + p); seen.set(p, r.status); if (!r.ok) { fail(p, r.status); continue; }
  if (!r.headers.get("content-type")?.includes("html")) continue;
  const t = await r.text(); ids[p] = new Set([...t.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const m of t.matchAll(/\s(?:href|src|poster)="([^"]+)"/g)) {
    const u = new URL(m[1].replaceAll("&amp;", "&").replaceAll("&#38;", "&"), base + p);
    if (u.origin !== base) out.add(u.href); else { todo.push(u.pathname); if (u.hash) anchors.push([p, u.pathname, u.hash.slice(1)]); }
  }
}
for (const [p, q, h] of anchors) if (!ids[q]?.has(h)) fail(p, "->", q + "#" + h);
for (const u of out) {
  const y = /[?&]v=([\w-]+)/.exec(u), test = u.includes("youtube.com/watch") ? `https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${y[1]}` : u.includes("discord.gg/") ? "https://discord.com/api/v10/invites/" + u.split("/").pop() : u;
  try { const r = await fetch(test, { headers: { "user-agent": "Mozilla/5.0" } }); r.ok ? console.log("ok ", r.status, u) : fail(u, r.status); } catch (e) { fail(u, e.message); }
}
console.log([...seen.keys()].join("\n")); console.log(seen.size, "local,", out.size, "outside,", bad, "bad"); process.exit(bad ? 1 : 0);
