#!/bin/zsh
# The whole way to try by hand, alone: the login asks who you are. Nothing reaches the real Discord or Cloudflare. Run it in a copy of the site, with ../dist built.
# SITE and FORUM: other addresses, for example behind a proxy with https.
cd ${0:a:h}/..
export PRACTICE=1 FAKE_PORT=4350 SITE_URL=${SITE:-http://localhost:4352} DISCORD_API=http://127.0.0.1:4350/api DISCORD_AUTHORIZE=${FORUM:-http://localhost:4350}/oauth2/authorize
export DISCORD_CLIENT_ID=app DISCORD_GUILD_ID=77 DISCORD_FORUM_ID=88 DISCORD_TIMER_ROLE_ID=99 DISCORD_OWNER_ID=9001
export DISCORD_CLIENT_SECRET=test-client-secret DISCORD_BOT_TOKEN=test-bot-token SESSION_SECRET=only-for-tests-0123456789-0123456789
export CLOUDFLARE_INCLUDE_PROCESS_ENV=true
node test/fake-discord.mjs & fake=$!
trap "kill $fake" EXIT
cf dev --port 4352
