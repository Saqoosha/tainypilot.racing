// The way of an AI agent: copy the instructions, run send-flight.mjs as they say, look at the review in a headless browser, send. Same Worker and stand-in as e2e.mjs.
import p from "puppeteer-core"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { execFile } from "node:child_process";
const SITE = "http://localhost:4332", V = process.env.VIDEOS ?? new URL("videos/", import.meta.url).pathname, dir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-"));
let bad = 0; const ok = (name, c, extra = "") => { if (!c) bad++; console.log(c ? "ok  " : "FAIL", name, c ? "" : extra); };
const discord = async (set) => (await fetch("http://127.0.0.1:4340/_state", set ? { method: "POST", body: JSON.stringify(set) } : {})).json();
const br = await p.launch({ executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
const text = (pg, id) => pg.$eval("#" + id, (e) => e.textContent.trim());
const settled = (pg) => pg.waitForFunction(() => { const g = (i) => document.getElementById(i); return !g("out").hidden || !g("in").hidden; }, { timeout: 8000 });
const call = (pg, at, init) => pg.evaluate(async (at, init) => { const r = await fetch("/api/" + at, init); return { s: r.status, b: await r.json().catch(() => null) }; }, at, init);
const person = async (who, next) => { await discord({ who }); const c = await br.createBrowserContext(); await c.overridePermissions(SITE, ["clipboard-read", "clipboard-write", "clipboard-sanitized-write"]); const pg = await c.newPage(); pg.on("pageerror", (e) => { bad++; console.log("PAGEERR", e.message); }); pg.on("dialog", (d) => d.accept()); await pg.setViewport({ width: 1300, height: 1000 }); await pg.goto(`${SITE}/api/login?next=${encodeURIComponent(next)}`, { waitUntil: "load" }); await settled(pg); return pg; };
const run = (...a) => new Promise((r) => execFile("node", [path.join(dir, "send-flight.mjs"), ...a], { cwd: dir }, (e, out, err) => r({ code: e?.code ?? 0, out: out + err })));
const write = (n, o) => fs.writeFileSync(path.join(dir, n), JSON.stringify(o));
try {
  await discord({ run: String(Date.now()), failPosts: 0, threads: [], edits: [], seen: [], said: [], tagged: [], mute: false });
  const page = "/time-attack/submit/", ada = await person("ada", page);
  await ada.bringToFront(); await ada.click("#copykey"); await ada.waitForFunction(() => document.getElementById("copysay").textContent, { timeout: 5000 });
  const brief = await ada.$eval("#brief", (e) => e.value), key = /--key (tpk_\w+)/.exec(brief)?.[1];
  ok("instructions copied", /^Copied/.test(await text(ada, "copysay")) && (await ada.evaluate(() => navigator.clipboard.readText())) === brief, await text(ada, "copysay"));
  ok("instructions are complete", key && brief.includes(`curl -fsS -o send-flight.mjs ${SITE}/time-attack/send-flight.mjs`) && brief.includes("cube-3 (CUBE 3)") && !/undefined|\[object/.test(brief));
  const keyText = brief; await ada.click("#copy"); await ada.waitForFunction((k) => document.getElementById("brief").value !== k, { timeout: 5000 }, keyText);
  const plainText = await ada.$eval("#brief", (e) => e.value); ok("plain instructions: no key", !/tpk_|--key|undefined/.test(plainText) && /press "Allow"/.test(plainText));
  { const c = await br.createBrowserContext(), g = await c.newPage(); await g.goto(SITE + page, { waitUntil: "load" }); await settled(g); await g.click("#copy"); await g.waitForFunction(() => !document.getElementById("brief").hidden, { timeout: 5000 }); ok("can be copied without a login", (await g.$eval("#brief", (e) => e.value)) === plainText && (await g.$eval("#keyrow", (e) => e.hidden))); await c.close(); }
  fs.writeFileSync(path.join(dir, "send-flight.mjs"), await (await fetch(SITE + "/time-attack/send-flight.mjs")).text());

  // A made-up flight: the planned line of the course, four laps of 2.5 s from 3 s on.
  const g = (await (await fetch(SITE + "/time-attack/courses/cube-0.json")).json()).geometry, laps = [3, 5.5, 8, 10.6, 13], n = g.path.length;
  const track = [0, 1, 2, 3].flatMap((l) => g.path.map((q, i) => [laps[l] + ((laps[l + 1] - laps[l]) * i) / n, ...q])); track.push([13, ...g.path[0]], [13.05, ...g.path[1]]); track.unshift([2.95, 0, -0.4, 0.39]);
  const entry = { course: "cube-0", flown: "2026-12-30", claimed: 7.5, drone: "Air65", computer: ["On a computer on the ground", "Laptop; fast"], sensors: ["The drone's camera", "Barometer"], knows: ["Map of the room"], dvr: V + "big.mp4", outside: V + "num_h264.mp4", unsure: "The date <b>x</b>", log: "log.json", parts: { weight_g: 24.9, motors: "0702 <b>x</b>", battery: "1S 300 mAh" } };
  const log = { laps, path: track, passes: laps.slice(0, 4).flatMap((t) => [..."STSTSNWESNWE"].map((o, i) => [o, t + i / 10])), details: { Weight: "24 g" }, source: "made up" }; write("log.json", log); write("flight.json", entry);
  const to = ["flight.json", "--page", SITE + page], full = [...to, "--key", key];
  let r = await run(...to, "--check"); ok("check: a right path passes", r.code === 0 && /No doubts/.test(r.out), r.out);
  write("log.json", { ...log, path: track.map(([t, x, y, z]) => [t, x, z, y]) }); r = await run(...to, "--check"); ok("check: turned axes are found", /CHECK: path: in lap 1/.test(r.out), r.out);
  write("log.json", { ...log, passes: log.passes.filter((_, i) => i !== 5) }); r = await run(...to, "--check"); ok("check: a missing pass is found", /CHECK: passes: they do not fit/.test(r.out), r.out);
  write("log.json", { ...log, source: "x".repeat(301) }); r = await run(...to, "--check"); ok("too long is said", /source: at most 300/.test(r.out), r.out);
  write("log.json", { ...log, laps: [3, 2] }); r = await run(...full); ok("bad log refused", r.code === 1 && /laps: entry 1/.test(r.out), r.out); write("log.json", log);
  write("flight.json", { ...entry, parts: { weight_g: "heavy" } }); r = await run(...to, "--check"); ok("bad weight refused", r.code === 1 && /weight_g: a number in g/.test(r.out), r.out);
  write("flight.json", { ...entry, sensors: undefined }); r = await run(...full); ok("missing field named", r.code === 1 && /missing: sensors/.test(r.out), r.out); write("flight.json", entry);
  r = await run(...to, "--key", "tpk_" + "0".repeat(48)); ok("wrong key refused", r.code === 1 && /401 key/.test(r.out), r.out);
  // Without a key: the program shows a link and waits, a person allows it.
  const waiting = (...a) => { const c = execFile("node", [path.join(dir, "send-flight.mjs"), ...to, "--no-open", ...a], { cwd: dir }); let out = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d)); const end = new Promise((z) => c.on("close", (code) => z({ code, out }))); return { end, stop: () => c.kill(), link: async () => { for (let i = 0; i < 100; i++) { const m = /\n(http\S+allow=([A-Z2-9]{4}-[A-Z2-9]{4}))\n/.exec(out); if (m) return m; await new Promise((z) => setTimeout(z, 100)); } throw new Error("no link: " + out); } }; };
  { const w = waiting(), [, url, code] = await w.link(), c = await br.createBrowserContext(), g = await c.newPage(); await g.goto(url, { waitUntil: "load" }); await settled(g);
    ok("link without a login: asks for it", /Log in to allow/.test(await text(g, "say")) && (await g.$eval("#allow", (e) => e.hidden)) && (await g.$eval("#login", (e) => decodeURIComponent(e.href))).includes("allow=" + code)); await c.close();
    const before = (await call(ada, "entries")).b.entries.length; await ada.goto(url, { waitUntil: "load" }); await ada.waitForSelector("#allow:not([hidden])", { timeout: 5000 }); ok("the page shows the same code", (await text(ada, "allow-code")) === code); await ada.screenshot({ path: "allow.png" });
    ok("nothing uploaded before the click", (await call(ada, "entries")).b.entries.length === before);
    await ada.click("#allow-yes"); await ada.waitForFunction(() => /^Allowed/.test(document.getElementById("say").textContent), { timeout: 5000 }); ok("link works once", (await call(ada, `device/${code}`, { method: "POST" })).s === 404 && !(await ada.evaluate(() => location.search)));
    const e = await w.end, rid = /review=(\S+)/.exec(e.out)?.[1]; ok("uploaded after the click, without a key", e.code === 0 && rid && !/tp[dk]_/.test(e.out), e.out); ok("it is hers, and not sent", (await call(ada, `entries/${rid}/review`)).s === 200 && (await discord()).threads.length === 0);
    await call(ada, "entries/" + rid, { method: "DELETE" }); }
  { const dev = async (t, at = "device", method = "GET") => { const x = await fetch(`${SITE}/api/${at}`, { method, headers: { authorization: "Bearer " + t } }); return { s: x.status, b: await x.json() }; };
    const a = await (await fetch(SITE + "/api/device", { method: "POST" })).json(); ok("not allowed yet", (await dev(a.device)).b.allowed === false && (await dev(a.device, "entries", "POST")).s === 401); ok("unknown program", (await dev("tpd_" + "0".repeat(48))).s === 404);
    ok("allowing needs a login", (await fetch(`${SITE}/api/device/${a.code}`, { method: "POST", headers: { origin: SITE } })).status === 401); ok("another site cannot allow it", (await fetch(`${SITE}/api/device/${a.code}`, { method: "POST", headers: { origin: "https://evil.example" } })).status === 403);
    await call(ada, `device/${a.code}`, { method: "POST" }); ok("allowed: it can only upload", (await dev(a.device)).b.allowed === true && (await dev(a.device, "entries")).s === 403 && (await dev(a.device, "key", "POST")).s === 403); }
  { await ada.goto(SITE + page + "?allow=AAAA-AAAA", { waitUntil: "load" }); await ada.waitForSelector("#allow:not([hidden])", { timeout: 5000 }); await ada.click("#allow-yes"); await ada.waitForFunction(() => /does not work any more/.test(document.getElementById("say").textContent), { timeout: 5000 }); ok("old link: told so", await ada.$eval("#allow", (e) => e.hidden)); }
  r = await run(...full); const link = /\nhttp\S+review=(\S+)/.exec(r.out), id = link?.[1]; ok("uploaded for review", r.code === 0 && id, r.out);
  ok("nothing on Discord yet", (await discord()).threads.length === 0);

  const bearer = (at, method, body) => fetch(`${SITE}/api/${at}`, { method, body, headers: { authorization: "Bearer " + key } }).then((x) => x.status);
  ok("the key cannot send, read or delete", (await Promise.all([bearer(`entries/${id}/send`, "POST", JSON.stringify({ ...entry, autonomous: true, publish: true })), bearer("entries", "GET"), bearer(`entries/${id}`, "DELETE"), bearer(`entries/${id}/review`, "GET"), bearer("key", "POST"), bearer(`entries/${id}/measure`, "POST", "{}")])).every((s) => s === 403));
  const bob = await person("bob", `${page}?review=${id}`); await bob.waitForFunction(() => document.getElementById("say").textContent, { timeout: 5000 });
  ok("others cannot see it", (await Promise.all(["", "/review", "/video/dvr"].map((x) => call(bob, `entries/${id}${x}`)))).every((x) => x.s === 404) && /no such flight/.test(await text(bob, "say")));

  await ada.goto(link[0].trim(), { waitUntil: "load" });
  await ada.waitForFunction(() => ["rs-dvr", "rs-outside"].every((i) => /\d s\./.test(document.getElementById(i).textContent)), { timeout: 15000 });
  const v = await ada.evaluate(() => { const f = document.getElementById("form").elements, on = (q) => [...document.querySelectorAll(`[data-pick=${q}] :checked`)].map((b) => b.value).join(); return { course: f.namedItem("course").value, flown: f.namedItem("flown").value, claimed: f.namedItem("claimed").value, builder: f.namedItem("builder").value, computer: on("computer"), cn: f.namedItem("computer-note").value, sensors: on("sensors"), sn: f.namedItem("sensors-note").value, unsure: document.getElementById("unsure-text").textContent, laps: document.querySelectorAll(".laps li").length, details: document.querySelector(".details").textContent, ticks: f.namedItem("publish").checked || f.namedItem("autonomous").checked, shut: document.getElementById("send").disabled, stage: document.querySelector(".log .stage").hidden, agent: document.getElementById("agent").hidden }; });
  ok("the form is filled in", v.course === "cube-0" && v.flown === "2026-12-30" && v.claimed === "7.5" && v.builder === "Ada" && v.computer === "On a computer on the ground" && v.cn === "Laptop, fast" && v.sensors === "The drone's camera" && v.sn === "Barometer" && v.unsure === "The date <b>x</b>" && v.agent, JSON.stringify(v));
  ok("laps, path and details shown", v.laps === 4 && !v.stage && /24 g/.test(v.details), JSON.stringify(v));
  ok("nothing is ticked, button shut", !v.ticks && v.shut); await new Promise((x) => setTimeout(x, 300)); await ada.screenshot({ path: "agent_review.png", fullPage: true });
  ok("consent needed", (await call(ada, `entries/${id}/send`, { method: "POST", body: JSON.stringify({ ...entry, autonomous: true, publish: false }) })).b.error === "consent");
  ok("the parts are filled in", await ada.evaluate(() => { const f = document.getElementById("form").elements; return f.namedItem("part-weight_g").value === "24.9" && f.namedItem("part-battery").value === "1S 300 mAh" && f.namedItem("part-props").value === ""; })); await ada.$eval('[name="part-props"]', (e) => { e.value = "31 mm"; });
  await ada.$eval('[name="claimed"]', (e) => { e.value = "7.6"; }); await ada.click('[name="autonomous"]'); ok("one tick is not enough", await ada.$eval("#send", (e) => e.disabled)); await ada.click('[name="publish"]'); await ada.click("#send");
  await ada.waitForFunction(() => /^(Done|The videos|Some|Please|The time)/.test(document.getElementById("progress").textContent), { timeout: 10000 }); ok("sent", /^Done/.test(await text(ada, "progress")), await text(ada, "progress"));
  const d = await discord(), mine = (await call(ada, "entries")).b.entries; ok("one post, corrected time kept", d.threads.length === 1 && mine[0].claimed === 7.6 && mine[0].status === "waiting", JSON.stringify(mine));
  ok("back to the plain form", await ada.evaluate(() => !document.getElementById("agent").hidden && document.getElementById("seen").hidden && !location.search && !document.querySelector('[name="dvr"]').disabled));
  const seen = JSON.stringify((await call(bob, "entries/" + id)).b) + JSON.stringify(d.threads); ok("measurers do not see the flight data", !/24 g|10\.6|7\.6/.test(seen), seen);
  ok("closed for the agent", (await bearer(`entries/${id}/done`, "POST", "{}")) === 409 && (await call(ada, `entries/${id}/send`, { method: "POST", body: "{}" })).s === 409);

  // Two people measure it: then the data is public.
  const cyd = await person("cyd", page), marks = { marks: laps.map((t) => ({ t })), step: 1 / 60, gates: true, uncut: true, autonomous: true };
  for (const w of [bob, cyd]) await call(w, `entries/${id}/measure`, { method: "POST", body: JSON.stringify(marks) });
  if ((await call(ada, "entries")).b.entries[0].status !== "verified") { const dan = await person("dan", page); await call(dan, `entries/${id}/measure`, { method: "POST", body: JSON.stringify(marks) }); }
  const pub = await (await fetch(`${SITE}/api/public/${id}`)).json(); ok("public after measuring", pub.log?.path?.length > 700 && pub.log.laps.length === 5, JSON.stringify(pub).slice(0, 300));
  ok("parts are public, with the correction", JSON.stringify(pub.parts) === '{"weight_g":24.9,"motors":"0702 <b>x</b>","props":"31 mm","battery":"1S 300 mAh"}', JSON.stringify(pub.parts)); ok("parts in the ranking", (await (await fetch(SITE + "/api/ranking/cube-0")).json()).course.boards.three_laps.some((x) => x.parts?.weight_g === 24.9));
  ok("not in the list for the boards", !(await (await fetch(SITE + "/api/board")).text()).includes('"path"'));
  await ada.goto(`${SITE}/ja/time-attack/flight/?id=${id}`, { waitUntil: "networkidle2" }); ok("flight page shows the data", await ada.evaluate(() => !document.getElementById("data").hidden && document.querySelectorAll(".laps li").length === 4 && !document.querySelector(".log .stage").hidden));
  await ada.evaluate(() => { document.getElementById("dvr").currentTime = 6; }); await new Promise((x) => setTimeout(x, 600)); await ada.screenshot({ path: "flight_log.png", fullPage: true });
  await ada.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await ada.goto(`${SITE}/ja/time-attack/flight/?id=${id}`, { waitUntil: "networkidle2" }); ok("phone: no overflow", (await ada.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
  await ada.goto(SITE + "/ja" + page, { waitUntil: "networkidle2" }); await ada.click("#copykey"); await ada.waitForFunction(() => document.getElementById("brief").value, { timeout: 5000 }); ok("phone, submit page: no overflow", (await ada.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
  ok("a new copy ends the old key", (await bearer("entries", "POST", "{}")) === 401);

  const k2 = /--key (tpk_\w+)/.exec(await ada.$eval("#brief", (e) => e.value))[1]; await ada.setViewport({ width: 1300, height: 1000 }); write("flight.json", { ...entry, log: undefined });
  r = await run(...to, "--key", k2); await ada.goto(/\n(http\S+review=\S+)/.exec(r.out)[1], { waitUntil: "load" }); await ada.waitForFunction(() => ["rs-dvr", "rs-outside"].every((i) => /\d s\./.test(document.getElementById(i).textContent)), { timeout: 15000 }); await new Promise((x) => setTimeout(x, 300));
  ok("without a log: only the place of the log is hidden, and it can be sent", await ada.evaluate(() => { const see = (i) => document.getElementById(i).offsetParent !== null; for (const n of ["autonomous", "publish"]) document.querySelector(`[name="${n}"]`).click(); return see("form") && see("check") && see("r-dvr") && !see("seenlog") && see("send") && !document.getElementById("send").disabled; })); await ada.goto(SITE + "/ja" + page, { waitUntil: "networkidle2" }); await ada.screenshot({ path: "submit_agent.png", fullPage: true });
  await ada.waitForSelector("#mine button"); await ada.evaluate(() => document.querySelector("#mine button").click()); await new Promise((x) => setTimeout(x, 800)); ok("review deleted in the list", (await call(ada, "entries")).b.entries.length === 1);
  // Taken off again: a fast flight left on the board changes what the other tests see.
  ok("withdrawn", (await call(ada, "entries/" + id, { method: "DELETE" })).s === 200 && (await fetch(`${SITE}/api/public/${id}`)).status === 404);
} catch (e) { bad++; console.log("FAIL, stopped:", e.stack); } finally { await br.close(); fs.rmSync(dir, { recursive: true, force: true }); }
console.log(bad ? `${bad} FAILED` : "all passed"); process.exit(bad ? 1 : 0);
