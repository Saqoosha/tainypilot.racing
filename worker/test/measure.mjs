// Measuring, agreement, the thread and the organiser, against a local Worker and fake-discord.mjs. One person measures in the real page, the others through /api.
import p from "puppeteer-core"; import fs from "node:fs";
const SITE = "http://localhost:4332", V = process.env.VIDEOS ?? new URL("videos/", import.meta.url).pathname, F = 1 / 60;
let bad = 0; const ok = (name, c, extra = "") => { if (!c) bad++; console.log(c ? "ok  " : "FAIL", name, c ? "" : extra); };
const discord = async (set) => (await fetch("http://127.0.0.1:4340/_state", set ? { method: "POST", body: JSON.stringify(set) } : {})).json();
/** Logs in the way a browser does, and returns a function that calls /api as this person. */
async function person(who) {
  await discord({ who }); const jar = {}; let u = `${SITE}/api/login`;
  for (let i = 0; i < 4; i++) { const r = await fetch(u, { redirect: "manual", headers: { cookie: Object.entries(jar).map((c) => c.join("=")).join("; ") } }); for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(";")[0].split("="); jar[k] = v; } if (r.status !== 302) break; u = r.headers.get("location"); if (u.includes("/submit/")) break; }
  const f = async (path, method = "GET", body) => { const r = await fetch(`${SITE}/api/${path}`, { method, headers: { cookie: `__Host-tp-session=${jar["__Host-tp-session"]}`, origin: SITE }, body: body && (body instanceof Uint8Array ? body : JSON.stringify(body)) }); return { s: r.status, b: await r.json().catch(() => null) }; };
  f.cookie = jar["__Host-tp-session"]; return f;
}
const run = String(Date.now()); await discord({ run, failPosts: 0, down: false, threads: [], edits: [], seen: [], said: [], tagged: [] });
const [ada, bob, cyd, dan, fay, own] = [await person("ada"), await person("bob"), await person("cyd"), await person("dan"), await person("fay"), await person("own")];
const form = { course: "cube-0", flown: "2026-12-28", claimed: 7.123, builder: "Ada", drone: "Air65", computer: "Laptop", sensors: "Camera", knows: "Map", autonomous: true, publish: true };
async function flight(by = ada, file, view) {
  const dvr = file ? new Uint8Array(fs.readFileSync(file)) : new Uint8Array(100), out = view ? new Uint8Array(fs.readFileSync(view)) : new Uint8Array(50);
  const { b } = await by("entries", "POST", { ...form, files: { dvr: { name: "a.mp4", size: dvr.length }, outside: { name: "b.mp4", size: out.length } } });
  const etags = {}; for (const [k, d] of [["dvr", dvr], ["outside", out]]) etags[k] = [(await by(`entries/${b.id}/${k}/1`, "PUT", d)).b.etag];
  await by(`entries/${b.id}/done`, "POST", etags); const d = await discord(); return { id: b.id, thread: d.threads.at(-1).id };
}
const laps = (three, extra = {}) => ({ marks: [0, 1, 2, 3].map((k) => ({ t: 5 + (k * three) / 3, counts: true })), step: F, gates: true, uncut: true, autonomous: true, ...extra });
const say = (d, t) => d.said.filter((x) => x.thread === t).map((x) => x.content), tags = (d, t) => d.tagged.filter((x) => x.thread === t).at(-1)?.applied_tags.join(), first = (d, t) => d.edits.filter((x) => x.id === t).at(-1)?.content.split("\n") ?? [];
const br = await p.launch({ executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
try {
  // 0. Somebody is on the board already, with 8.046 s. The first time on a board needs three.
  { const z = await flight(own); for (const w of [bob, cyd]) await w(`entries/${z.id}/measure`, "POST", laps(8.046)); ok("empty board: two are not enough, or it is faster already", ["measuring", "verified"].includes((await own("entries/" + z.id)).b.status)); await dan(`entries/${z.id}/measure`, "POST", laps(8.046)); ok("then it counts", (await own("entries/" + z.id)).b.status === "verified"); }
  // 1. Two people agree. Bob uses the page.
  const a = await flight(ada, V + "num_h264.mp4", V + "num_h264.mp4"), t = JSON.parse(fs.readFileSync(V + "num.json")), at = [10, 130, 255, 390, 420], three = t[390] - t[10];
  const pg = await br.newPage(); pg.on("pageerror", (e) => console.log("PAGEERR", e.message)); pg.on("dialog", (d) => d.accept()); await pg.setViewport({ width: 1440, height: 1100 });
  await br.defaultBrowserContext().setCookie({ name: "__Host-tp-session", value: bob.cookie, domain: "localhost", path: "/", secure: true, httpOnly: true });
  const txt = (i) => pg.$eval("#" + i, (e) => e.textContent);
  await pg.goto(`${SITE}/time-attack/measure/?entry=${a.id}`); await pg.waitForFunction(() => document.getElementById("frame").textContent.includes("600"), { timeout: 10000 });
  await pg.waitForFunction(() => document.getElementById("outvideo").readyState > 0 || !document.getElementById("outno").hidden, { timeout: 8000 });
  { const v = await pg.evaluate(() => ({ course: [...document.querySelectorAll("#side [data-course]")].filter((d) => !d.hidden).map((d) => d.dataset.course).join(), order: [...document.querySelectorAll("#side [data-course]:not([hidden]) .route li")].map((x) => x.textContent).join(""), plays: document.getElementById("outno").hidden, drawn: document.querySelector("#side [data-course]:not([hidden]) canvas").width })); ok("page: outside video and course beside it", v.course === "cube-0" && v.order === "STSTSNWESNWE" && v.plays && v.drawn > 200, JSON.stringify(v)); }
  { const f = await txt("frame"); await pg.evaluate(() => { const c = document.querySelector("#side [data-course]:not([hidden]) canvas"); c.focus(); for (const key of ["ArrowRight", " "]) c.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); }); await new Promise((z) => setTimeout(z, 400)); ok("page: keys in the figure do not move the video", (await txt("frame")) === f); await pg.screenshot({ path: "measure_side.png", fullPage: true }); }
  ok("page: may send, but not without three laps", await pg.evaluate(() => !document.getElementById("sendform").hidden && document.getElementById("sendtime").disabled));
  for (const i of at.slice(0, 4)) { await pg.evaluate((i) => { const s = document.getElementById("seek"); s.value = i; s.dispatchEvent(new Event("input")); }, i); await pg.waitForFunction((i) => document.getElementById("frame").textContent.startsWith(`Frame ${i + 1} `), { timeout: 5000 }, i); await pg.keyboard.press("m"); }
  await pg.evaluate(() => document.querySelectorAll("#sendform input").forEach((x) => (x.checked = true))); await (await pg.$("#check")).screenshot({ path: "review.png" });
  await pg.evaluate(() => document.getElementById("sendtime").click()); await pg.waitForFunction(() => document.getElementById("sendsay").textContent && document.getElementById("sendform").hidden, { timeout: 5000 });
  { const g = await br.newPage(); await g.goto(`${SITE}/time-attack/`); ok("links to the chat", (await g.$$eval('a[href*="discord.gg/GESHughtfF"]', (l) => l.length)) === 3); await g.close(); }
  ok("page: sent", (await txt("sendsay")).startsWith("Thank you") && (await txt("state")) === "Measured by 1 of 2 people." && (await txt("people")) === "bob", (await txt("state")) + (await txt("people")));
  let d = await discord(); ok("thread names who measured, no number", say(d, a.thread).join() === `<@1002${run}> measured this flight (1 of 2).`, say(d, a.thread)); ok("tag Measuring", tags(d, a.thread) === "t0,t2", tags(d, a.thread));
  ok("first message", first(d, a.thread)[0] === "**Status: Measured by 1 of 2**" && first(d, a.thread)[1] === `Measured by: <@1002${run}>`, first(d, a.thread).slice(0, 2));
  const seen = await cyd("entries/" + a.id); ok("the next one sees no number", seen.b.rows.length === 1 && !("times" in seen.b.rows[0]) && !("no" in seen.b.rows[0]), JSON.stringify(seen.b)); ok("the organiser neither", !("times" in (await own("entries/" + a.id)).b.rows[0]));
  ok("own flight refused", (await ada(`entries/${a.id}/measure`, "POST", laps(9))).b.error === "own"); ok("no role refused", (await fay(`entries/${a.id}/measure`, "POST", laps(9))).b.error === "role" && (await fay("entries/" + a.id)).b.may === false);
  ok("twice refused", (await bob(`entries/${a.id}/measure`, "POST", laps(9))).b.error === "again"); ok("only the organiser decides", (await bob(`entries/${a.id}/decide`, "POST", { no: "cut" })).s === 403);
  for (const [n, b, e] of [["two laps", laps(9, { marks: laps(9).marks.slice(0, 3) }), "three"], ["marks out of order", laps(9, { marks: laps(9).marks.reverse() }), "form"], ["box not ticked", laps(9, { uncut: false }), "checks"], ["huge frame step", laps(9, { step: 5 }), "form"], ["unknown reason", { no: "x" }, "form"]]) { const r = await cyd(`entries/${a.id}/measure`, "POST", b); ok("refused: " + n, r.s === 400 && r.b.error === e, JSON.stringify(r)); }
  { const g = await (await br.createBrowserContext()).newPage(); await g.browserContext().setCookie({ name: "__Host-tp-session", value: fay.cookie, domain: "localhost", path: "/", secure: true, httpOnly: true }); await g.goto(`${SITE}/time-attack/measure/?entry=${a.id}`); await g.waitForFunction(() => !document.getElementById("work").hidden, { timeout: 10000 }); ok("no role: told so beside the times, with a link", await g.$eval("#whynot", (e) => !e.hidden && /timer role/.test(e.textContent) && !!e.querySelector("a"))); await g.close(); }
  await cyd(`entries/${a.id}/measure`, "POST", laps(three + F)); d = await discord();
  const want = (three + F / 2).toFixed(3), last = say(d, a.thread).at(-1); ok("verified, mean of the two", last.startsWith(`**Verified: ${want} s**`) && last.includes(`- <@1002${run}>: ${three.toFixed(3)} s`) && last.includes(`- <@1004${run}>: ${(three + F).toFixed(3)} s`), last); console.log("--- thread:\n" + say(d, a.thread).join("\n") + "\n--- first message:\n" + first(d, a.thread).slice(0, 2).join("\n") + "\n---");
  ok("tag Verified, entrant is pinged", tags(d, a.thread) === "t0,t3" && d.said.at(-1).allowed_mentions.users.join() === "1001" + run); ok("closed", (await dan(`entries/${a.id}/measure`, "POST", laps(9))).b.error === "closed");
  ok("in the entrant's list", (await ada("entries")).b.entries[0].time === Number(want)); ok("after the result everybody sees who measured what", (await fay("entries/" + a.id)).b.rows[1].times["3"].toFixed(3) === (three + F).toFixed(3));

  // 2. Faster than the board (8.046): three people. One counts a wrong lap.
  const b = await flight(); await bob(`entries/${b.id}/measure`, "POST", laps(7.9)); d = await discord(); ok("record: three are needed", say(d, b.thread).at(-1).includes("(1 of 3)"));
  await cyd(`entries/${b.id}/measure`, "POST", laps(10.4)); await dan(`entries/${b.id}/measure`, "POST", laps(7.9 + F)); d = await discord(); ok("record: the middle one", say(d, b.thread).at(-1).startsWith("**Verified: 7.917 s**"), say(d, b.thread).at(-1));

  // 3. Three that differ: the organiser takes one, later takes the flight off.
  const c = await flight(); for (const [w, s] of [[bob, 9], [cyd, 9.3], [dan, 9.9]]) await w(`entries/${c.id}/measure`, "POST", laps(s)); d = await discord();
  ok("check: organiser pinged", say(d, c.thread).at(-1).includes("<@9001> looks at it") && d.said.at(-1).allowed_mentions.users.join() === "9001" && !/9\.\d\d\d/.test(say(d, c.thread).at(-1)), say(d, c.thread).at(-1));
  ok("check: only the organiser sees numbers", (await own("entries/" + c.id)).b.rows[0].times["3"] === 9 && !("times" in (await bob("entries/" + c.id)).b.rows[0]));
  await br.defaultBrowserContext().setCookie({ name: "__Host-tp-session", value: own.cookie, domain: "localhost", path: "/", secure: true, httpOnly: true }); await pg.goto(`${SITE}/time-attack/measure/?entry=${c.id}`); await pg.waitForSelector("#people button", { timeout: 5000 });
  await pg.evaluate(() => document.querySelectorAll("#people button")[1].click()); await pg.waitForFunction(() => document.getElementById("state").textContent.startsWith("Verified"), { timeout: 5000 }); ok("organiser takes one in the page", (await txt("state")).includes("9.300"));
  await pg.select("#offwhy", "size"); await pg.evaluate(() => document.getElementById("takeoffgo").click()); await pg.waitForFunction(() => document.getElementById("state").textContent.includes("does not count"), { timeout: 5000 }); d = await discord(); ok("organiser takes it off", say(d, c.thread).at(-1).includes("does not have the size in the rules") && tags(d, c.thread) === "t0,t4");

  // 4. A second pilot, because three flights a day is the limit. Two say no, while Discord is down: nothing is lost.
  ok("a fourth flight is refused", (await ada("entries", "POST", { ...form, files: { dvr: { name: "a.mp4", size: 1 }, outside: { name: "b.mp4", size: 1 } } })).b.error === "per-day");
  const g = await flight(fay); await bob(`entries/${g.id}/measure`, "POST", { no: "gate" }); await discord({ mute: "all" }); ok("role cannot be checked: told to try later", (await cyd(`entries/${g.id}/measure`, "POST", { no: "gate" })).b.error === "discord"); await discord({ mute: true }); const no = await cyd(`entries/${g.id}/measure`, "POST", { no: "gate" }); ok("rejected although Discord is down", no.s === 200 && no.b.status === "rejected", JSON.stringify(no));
  d = await discord({ mute: false }); ok("nothing told yet", say(d, g.thread).length === 1); await fetch(`${SITE}/cdn-cgi/handler/scheduled`); d = await discord(); ok("told later, once and in order", say(d, g.thread).length === 3 && say(d, g.thread)[2].startsWith("**This flight does not count:** an opening was missed"), JSON.stringify(say(d, g.thread)));
  await fetch(`${SITE}/cdn-cgi/handler/scheduled`); ok("nothing twice", say(await discord(), g.thread).length === 3);

  // 5. Two people at the same moment.
  const h = await flight(fay); await Promise.all([bob, cyd].map((w) => w(`entries/${h.id}/measure`, "POST", laps(9)))); await fetch(`${SITE}/cdn-cgi/handler/scheduled`); d = await discord(); ok("same moment: one result", say(d, h.thread).filter((x) => x.startsWith("**Verified")).length === 1 && say(d, h.thread).length === 3, JSON.stringify(say(d, h.thread)));
  await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true }); await pg.goto(`${SITE}/ja/time-attack/measure/?entry=${h.id}`); await pg.waitForSelector("#people li", { timeout: 5000 }); ok("phone: outside video and course, one below the other", await pg.evaluate(() => { const [a, b] = ["outview", "order"].map((i) => document.getElementById(i).getBoundingClientRect()); return a.width > 300 && b.width > 300 && b.top >= a.bottom; })); await pg.screenshot({ path: "measure_phone.png", fullPage: true }); ok("phone: no overflow", (await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0); await (await pg.$("#check")).screenshot({ path: "review_phone.png" });
} catch (e) { bad++; console.log("FAIL, stopped:", e.stack.split("\n").filter((l, i) => !i || /measure\.mjs/.test(l)).join(" ")); } finally { await br.close(); }
console.log(bad ? `${bad} FAILED` : "all passed"); process.exit(bad ? 1 : 0);
