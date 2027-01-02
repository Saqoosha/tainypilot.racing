# The Worker behind /api

Static pages, byte ranges for the videos of the site (`src/index.js`), and `/api` for the time attack (`src/api.ts`, `src/session.ts`, `src/discord.ts`). Cloudflare Worker with a D1 database and an R2 bucket.

## How a time comes about

1. Discord login (`identify guilds.members.read`). Only members of our server get a session: a signed cookie, 7 days, no table.
2. `/time-attack/submit/`: the form and two videos (the drone's own recording, a view from outside), at most 1 GB each, eight flights a day. The browser checks that it can decode both, takes the recording place and the camera model out, then sends parts of 16 MB through the Worker into R2.
3. One forum post for each flight. The claimed time is not in the post and is not given to people who measure.
4. The post links to `/time-attack/measure/?entry=ID`, which opens the recording for members.
5. People with the timer role send their marks, or a reason why the flight does not count, once each, never for their own flight. Of those who agree at most one may have a flight on the same course (`racer` in `src/verdict.ts`). The Worker works out the times from the marks. Nobody sees the numbers of others before the flight is settled, the organiser neither; one's own can be looked at any time, with the marks in the lap timer (`GET /api/entries/ID/marks/USER`, for the others once it is settled). Until then everybody may take their own measurement back once for each flight (`DELETE /api/entries/ID/measure`, `taken`) and measure again; the thread says so.
6. `src/verdict.ts` decides: two people within one frame settle it (mean), three when they differ or when it would be the fastest on the board (the middle one, if another is within a frame of it). Two "does not count" reject it. What three cannot settle goes to the organiser, who takes one person's time. The organiser can also take any flight off.
7. A verified flight is on the board, and public with both videos at `/time-attack/flight/?id=ID`. One row for each Discord account, not for each typed name. Withdrawn or taken off: gone at once.

The first message of the post always shows the state and who measured; at the end the thread says who measured what. Everything goes through `outbox` and `sync()`: if Discord is down it is sent later by the schedule, every ten minutes.

That nobody touches the sticks cannot be seen in a video. The entrant declares it.

`/time-attack/videos/` tells people who sees their videos, what is kept and how it goes away. It must stay true: change it together with `src/api.ts`.

## The other laps, found by the program

`../src/lib/autolap.ts`: from one mark it looks for the same view in the rest of the recording, in the browser of the person who measures. Sure places get a mark, others are only offered, and a person checks every one. Tried on 76 of our own flights against their logs: 223 of 249 later passes found, none at a wrong place, half within 5 ms, at most 29 ms off. The pass after takeoff is never found. The first recording of another team showed what ours do not have: an OSD and black borders, which stand still and made different places look alike (taken out now), 30 frames a second, and a broken last frame at which Firefox stops.

## Flights prepared by an AI agent

The submit page gives a text to paste to an agent (`../src/lib/agent.ts`), which holds nothing secret. Before the upload the program asks (`POST /api/device`), shows a link with a code (`/time-attack/submit/?allow=CODE`, 15 minutes) and waits (`GET /api/device`); its person logs in there and allows it, for six hours. A second button makes a text with a key for machines without a person (30 days, one for each person). Of both only the hash is kept. With `Authorization: Bearer` the API only makes an entry, takes its parts and puts it up for review: the agent cannot send, read or delete. Its person opens `/time-attack/submit/?review=ID`, sees everything, confirms and sends with their own login. Reviews are kept for 14 days, at most five for each person; uploads given up for two days.

Agents run `/time-attack/send-flight.mjs` (`../tools/send-flight.ts`, built by `../scripts/agent-script.mjs`). Optional flight data (`../src/lib/log.ts`: laps, passes, path, details) is hidden from the people who measure and public with the verified flight.

## Measured by an AI

A timer may let an AI of their own measure a flight. The lap timer gives the instructions (`../src/lib/measurer.ts`); the program is `/time-attack/measure-flight.mjs` (`../tools/measure-flight.ts`). It asks for leave like the upload does, but for one flight (`devices.entry`): then it may read the two videos and leave one measurement for that person (`drafts`). That counts for nothing and nobody else sees it. Its person opens the flight, looks at the pictures of the marks and of the openings, and sends it, corrected where needed (`confirmed`), or throws it away. It is not told the claimed time, the names of the files or who measured. What the AI says about itself is in `reports`. Checked like this it counts as a measurement of that person. Until 2 January 2027 an AI sent on its own; those measurements still never settle a flight without somebody else (`src/verdict.ts`).

## Checking instead of measuring

Once somebody has measured a flight on their own, the next person may check those marks: `POST /api/entries/ID/marks` gives them, without a name or a time, and writes the person into `looked`. What they send then counts as a check. It is offered (`checkable` in `src/verdict.ts`) when nobody said no and the measurements so far agree; for a first place two must have measured on their own. An AI never checks, it always measures.

## Open data

No login, readable from other websites, described for agents in `/llms.txt`: `/api/courses`, `/api/courses/ID`, `/api/ranking`, `/api/ranking/ID`, `/api/public/ID`.

## Try it by hand

`npm ci` here, build the site, then `test/practice.sh`: http://localhost:4352 is the site, http://localhost:4350 shows what would be on Discord. The login asks who you are: entrant, three timers, organiser.

## Tests

`npm ci` here and `SITE=http://localhost:4332 npm run build` in the folder above, then `test/run.sh`. It makes its videos with ffmpeg, starts a local Worker and a stand-in for Discord, and drives Google Chrome without a window (another path: `CHROME=...`). Needs macOS or Linux with zsh, ffmpeg and lsof.
`test/recordings/` holds two real recordings of our drone with the lap marks of its flight log, for `test/autolap.mjs`. `REAL=phone.mov node --test test/scrub.test.ts` tries a real recording of a phone.

No file over 25 MiB may be in `dist/`, or the Worker does not start. Do not build while a Worker runs on the same `dist/`: it is empty for a moment and the Worker stops.

## A copy of your own

1. Discord Developer Portal: an application. OAuth2 redirect: `<SITE_URL>/api/callback` for every address in use.
2. Its bot in your server, with View Channel, Send Messages, Send Messages in Threads, Read Message History and Manage Threads on the forum.
3. A forum channel with the tags `Waiting`, `Measuring`, `Verified`, `Rejected`, `Withdrawn` and one for each course, and a role for the people who measure. `test/discord-setup.mjs` makes both.
4. In `cloudflare.config.ts` your name, domain and Discord ids. `DISCORD_CLIENT_SECRET`, `DISCORD_BOT_TOKEN` and `SESSION_SECRET` (32 random characters or more) are secrets and never belong in a file that git sees.
5. Copy `static/_headers` and `static/robots.txt` into `dist/` to keep the site out of search engines. `cf deploy --dry-run`, then `cf deploy`.
