#!/bin/zsh
# Local Worker on 4332 with the stand-in for Discord on 4340. Needs a built site in ../dist. Nothing reaches Cloudflare or Discord.
cd ${0:a:h}/..
export SITE_URL=http://localhost:4332 DISCORD_API=http://127.0.0.1:4340/api DISCORD_AUTHORIZE=http://127.0.0.1:4340/oauth2/authorize
export DISCORD_CLIENT_ID=app DISCORD_GUILD_ID=77 DISCORD_FORUM_ID=88 DISCORD_TIMER_ROLE_ID=99 DISCORD_OWNER_ID=9001
export DISCORD_CLIENT_SECRET=test-client-secret DISCORD_BOT_TOKEN=test-bot-token SESSION_SECRET=only-for-tests-0123456789-0123456789
export CLOUDFLARE_INCLUDE_PROCESS_ENV=true
node test/fake-discord.mjs & fake=$!
trap "kill $fake" EXIT
cf dev --port 4332
