// Once: the timer role and the forum, made by the bot. Calling it again changes nothing that exists.
// node --env-file=.env test/discord-setup.mjs            makes role and forum. DISCORD_GUILD_ID and DISCORD_CLIENT_ID say where
// node --env-file=.env test/discord-setup.mjs timer ID   gives the role to one member
const G = process.env.DISCORD_GUILD_ID, APP = process.env.DISCORD_CLIENT_ID, API = "https://discord.com/api/v10";
const call = async (path, method = "GET", body) => {
  const r = await fetch(API + path, { method, headers: { authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}`, "content-type": "application/json", "user-agent": "DiscordBot (https://tainypilot.racing, 1)" }, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${(await r.text()).slice(0, 300)}`);
  return r.status === 204 ? null : r.json();
};
const VIEW = 1n << 10n, SEND = 1n << 11n, HISTORY = 1n << 16n, THREADS = 1n << 34n, IN_THREADS = 1n << 38n;
const role = (await call(`/guilds/${G}/roles`)).find((r) => r.name === "timer") ?? (await call(`/guilds/${G}/roles`, "POST", { name: "timer", permissions: "0", mentionable: false }));
console.log("DISCORD_TIMER_ROLE_ID", role.id);
if (process.argv[2] === "timer") {
  await call(`/guilds/${G}/members/${process.argv[3]}/roles/${role.id}`, "PUT");
  const m = await call(`/guilds/${G}/members/${process.argv[3]}`); console.log("timer:", m.user.username, m.user.global_name, m.roles.includes(role.id));
} else {
  const names = ["Waiting", "Measuring", "Verified", "Rejected", "Withdrawn", "CUBE 0", "CUBE 1", "CUBE 2", "CUBE 3"];
  const forum = (await call(`/guilds/${G}/channels`)).find((c) => c.name === "time-attack") ?? (await call(`/guilds/${G}/channels`, "POST", {
    name: "time-attack", type: 15, topic: "One post for each flight. Send yours on the website; people with the timer role measure it.",
    available_tags: names.map((name) => ({ name, moderated: true })),
    // For now nobody sees it but the owner and the bot.
    permission_overwrites: [{ id: G, type: 0, deny: String(VIEW | SEND) }, { id: APP, type: 1, allow: String(VIEW | SEND | HISTORY | THREADS | IN_THREADS) }],
  }));
  console.log("DISCORD_FORUM_ID", forum.id, "| tags", forum.available_tags.map((t) => t.name).join(", "), "| hidden", forum.permission_overwrites.some((o) => o.id === G && BigInt(o.deny) & VIEW));
}
