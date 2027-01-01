# tainypilot.racing

The website [tainypilot.racing](https://tainypilot.racing). Two things live there:

- **tAInyPilot** is Saqoosha's personal project to fly a small racing drone with an AI, and the name of that AI system.
- **The time attack** is an open challenge: you build your own AI controller, let it fly a course that you set up at home, and other people time the laps from your video.

The time attack is not limited to tAInyPilot, and you cannot use tAInyPilot for it. The AI system is private, it is not in this repository and it is not handed out. Building your own is the challenge.

This repository is the site: the pages, the lap timer, the upload, the measuring and the board. It is open so that everybody can see how a time comes about.

It is a beta. The rules are a draft.

- `src/`: the pages (Astro, static, English and Japanese)
- `worker/`: the Cloudflare Worker behind `/api`: Discord login, videos, measurements, board. [How it works](worker/README.md)
- `tools/send-flight.ts`: the program with which an AI agent prepares a flight for its person
- `src/lib/autolap.ts`: finds the other laps in a recording from one marked pass, in the browser
- `src/lib/scrub.ts`: takes the recording place and the camera model out of a video before it is sent

## Take part

You do not need this code to send a flight or to measure one: [tainypilot.racing/time-attack](https://tainypilot.racing/time-attack/). Questions: [Discord](https://discord.gg/s2NaAqn3Dh). Bugs and new courses: issues and pull requests here.

## Run it

Node 24 or later.

```
npm ci
npm run build          # result in dist/
npm run serve          # http://127.0.0.1:4330, pages only
npm run check          # every link of the running preview
```

`SITE=https://...` sets the public address when building. With the Worker, a stand-in for Discord and all tests: see [worker/README.md](worker/README.md).

## For AI agents

`/llms.txt` is the way in. Every page is also there as Markdown (`index.md` beside it), all of them in `/llms-full.txt`, and the open API in `/openapi.json`. `scripts/markdown.mjs` makes the Markdown from the built pages, so there is no second text to keep up to date.

## Add a course

One file in `src/data/courses/`. The file name does not matter, `id` is the address: `/time-attack/<id>/`. Lists, course pages, boards and figures come from these files. The build stops with a message when a date, a letter or a time is wrong, or when the path does not go through an opening.

- `added`: the date. The newest date gets the "New" mark; the highest `id` among them is on the start page.
- `obstacles`: the id of the obstacle set. `author`: name and link, always; `video`, `time` and `note` if there is a video by the author.
- `path`: one lap as points `[x, y, z]` in metres, closed by itself. x is to the right, y away from the start side, z up; 0, 0, 0 is under the middle of the obstacle, at the height of its lowest pipe. About 5 to 10 cm between points is enough.
- `order`: one object for each opening, in flying order: its letter, `at` (the index of the path point that lies in the opening) and one sentence.
- `video`: `files` (the start of the names in `public/media/courses/`), `date`, `laps`, and if wanted `total` and `text`, or a YouTube film, or leave it out.

Times are not in these files. A board only shows flights that came through the site and that others have measured, ours too.

## Add an obstacle set

`src/data/obstacles/<id>.json`: the things that somebody has to build. Several courses can use one set. `objects` can be `pipe` (`a`, `b`), `ring` (`center`, `normal`, `radius`) and `panel` (`outer`, `hole`, lists of corners). `openings` have a letter (on the cube S, N, W, E for the sides, seen from above with the start side at the bottom, T and B for top and bottom), a name, a colour and either `corners` or `center`, `normal`, `radius`. `page` is the build page; write it as a view and add it to `src/pages/build/` and `src/pages/ja/build/`.

The figure is `src/lib/figure.ts`: it draws the same picture as SVG at build time and on a canvas in the browser, without a library.

## The lap timer

`/time-attack/measure/` (`src/views/Measure.astro`, `src/lib/measure.ts`, `src/lib/laps.ts`) measures laps from a video file, frame by frame. A file that you open is read in the browser with [mediabunny](https://mediabunny.dev) and is not uploaded. Times come from the time stamp of each frame, never from a frame rate, so dropped frames do no harm. It needs WebCodecs, which browsers offer only on https or localhost. AVI does not open; the page shows an ffmpeg command.

## Texts

English is at `/`, Japanese at `/ja/`. Both stand side by side in `src/views/` and the components: `L("English", "日本語")`, in the data as `{ "en", "ja" }`. Change both in one edit. Japanese has a space between Latin words, or numbers with a unit, and Japanese; `scripts/ja-spacing.mjs` checks this after every build and stops it. Units are metric.

Every number on the site is listed in [SOURCES.md](SOURCES.md). Only real flights count as results.

## Licence

The code is under the [MIT licence](LICENSE). It does not cover the name tAInyPilot, the logo and icons, the videos, pictures and the 3D scan in `public/media/`, the recordings in `worker/test/recordings/`, and the texts of the site. The STL files in `public/files/` are CC0 1.0. Fonts and libraries have licences of their own.
