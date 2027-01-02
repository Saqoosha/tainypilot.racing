#!/bin/zsh
# Every test, against a local Worker and the stand-in for Discord. Nothing reaches Cloudflare or Discord. Build the site first (SITE=http://localhost:4332 npm run build).
cd ${0:a:h} || exit 1
[ -f videos/big.mp4 ] || sh videos.sh
cp ../static/_headers ../static/robots.txt ../../dist/
rm -rf ../.cloudflare/state ../.wrangler/state # the entries of the last run would change the boards
zsh dev.sh > dev.log 2>&1 & dev=$!
trap 'kill $(lsof -nP -tiTCP:4332 -tiTCP:4340 -sTCP:LISTEN) 2>/dev/null' EXIT
for i in $(seq 40); do curl -s -o /dev/null -m 2 http://localhost:4332/ && break; sleep 1; done
bad=0
node --test scrub.test.ts verdict.test.ts gates.test.ts laps.test.ts clock.test.ts > unit.log 2>&1 && echo "unit: all passed" || { bad=1; cat unit.log; }
for t in agent board e2e measure ai tag guide autolap; do echo "== $t"; node $t.mjs > $t.log 2>&1 || bad=1; grep -E "FAIL|PAGEERR|passed|skipped" $t.log; done
exit $bad
