// tainypilot.racing (and tainypilot.saqoosha.workers.dev, the address before it). See README.md.
// The text values can be set from the environment, for tests and for the preview on the tailnet. The three secrets are never written here.
const text = (name: string, value = "") => ({ type: "text", value: process.env[name] ?? value });
export default {
  worker: {
    name: "tainypilot",
    entrypoint: "./src/index.js",
    compatibilityDate: "2026-12-07",
    domains: process.env.SITE_URL ? [] : ["tainypilot.racing"], // not on this computer: `cf dev` would give every request the address of the domain
    workersDev: true,
    previewUrls: false,
    assets: {
      htmlHandling: "auto-trailing-slash",
      notFoundHandling: "404-page",
      runWorkerFirst: ["/*.mp4", "/api/*"],
    },
    triggers: [{ type: "scheduled", schedule: "*/10 * * * *" }], // retell(): what Discord missed
    env: {
      ASSETS: { type: "assets" },
      DB: { type: "d1", name: "tainypilot-time-attack" },
      VIDEOS: { type: "r2", name: "tainypilot-time-attack" },
      SITE_URL: text("SITE_URL", "https://tainypilot.racing"),
      DISCORD_API: text("DISCORD_API", "https://discord.com/api/v10"),
      DISCORD_AUTHORIZE: text("DISCORD_AUTHORIZE", "https://discord.com/oauth2/authorize"),
      DISCORD_CLIENT_ID: text("DISCORD_CLIENT_ID", "1587032333188464650"),
      DISCORD_GUILD_ID: text("DISCORD_GUILD_ID", "1585095334529597512"),
      DISCORD_FORUM_ID: text("DISCORD_FORUM_ID", "1587040305985888328"),
      DISCORD_TIMER_ROLE_ID: text("DISCORD_TIMER_ROLE_ID", "1587040303242547262"),
      DISCORD_OWNER_ID: text("DISCORD_OWNER_ID", "365670428422963201"),
      DISCORD_CLIENT_SECRET: { type: "secret" },
      DISCORD_BOT_TOKEN: { type: "secret" },
      SESSION_SECRET: { type: "secret" },
    },
  },
};
