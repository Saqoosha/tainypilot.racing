// Gives the bot and its application the picture bot-icon.png. node --env-file=.env icon/set.mjs icon/bot-icon.png
import fs from "node:fs";
const image = "data:image/png;base64," + fs.readFileSync(process.argv[2]).toString("base64");
for (const [path, key] of [["/users/@me", "avatar"], ["/applications/@me", "icon"]]) {
  const r = await fetch("https://discord.com/api/v10" + path, { method: "PATCH", headers: { authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}`, "content-type": "application/json" }, body: JSON.stringify({ [key]: image }) }), b = await r.json();
  console.log(path, r.status, r.ok ? `${key} ${!!b[key]}` : JSON.stringify(b).slice(0, 300));
}
