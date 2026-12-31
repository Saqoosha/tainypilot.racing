// The whole way in a headless browser, against a local Worker and fake-discord.mjs.
import { scrub } from "../../src/lib/scrub.ts"; import p from "puppeteer-core"; import fs from "node:fs"; import crypto from "node:crypto";
const SITE = "http://localhost:4332", V = process.env.VIDEOS ?? new URL("videos/", import.meta.url).pathname, wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const ok = (name, c, extra = "") => { if (!c) bad++; console.log(c ? "ok  " : "FAIL", name, c ? "" : extra); };
const discord = async (set) => (await fetch("http://127.0.0.1:4340/_state", set ? { method: "POST", body: JSON.stringify(set) } : {})).json();
const br = await p.launch({ executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
const person = async (who) => { await discord({ who }); const c = await br.createBrowserContext(), pg = await c.newPage(); pg.on("pageerror", (e) => console.log("PAGEERR", e.message)); pg.on("dialog", (d) => d.accept()); await pg.setViewport({ width: 1440, height: 1000 }); return pg; };
const settled = (pg) => pg.waitForFunction(() => { const g = (i) => document.getElementById(i); return g("submit") ? !g("out").hidden || !g("in").hidden : !location.search.includes("entry") || g("say").textContent; }, { timeout: 8000 });
const text = (pg, id) => pg.$eval("#" + id, (e) => e.textContent.trim());
const call = (pg, path, init) => pg.evaluate(async (path, init) => { const r = await fetch("/api/" + path, init); return { s: r.status, b: await r.json().catch(() => null) }; }, path, init);
const login = async (pg, next = "/time-attack/submit/") => { await pg.goto(`${SITE}/api/login?next=${encodeURIComponent(next)}`, { waitUntil: "load", timeout: 10000 }); await settled(pg); };
const fill = async (pg, dvr, out) => {
  await pg.evaluate(() => { const f = document.getElementById("form").elements, v = { course: "cube-0", flown: "2026-12-28", claimed: "8.123", builder: "Ada @everyone", drone: "Air65 **x**", "computer-note": "Lap;top", "knows-note": "[map](http://evil)" }; for (const k in v) f.namedItem(k).value = v[k];
    for (const b of document.querySelectorAll('[data-pick] [value="On a computer on the ground"], [data-pick] [value="The drone\'s camera"], [data-pick] [value="Gyro and accelerometer"]')) b.checked = true; const send = document.getElementById("send"), shut = []; const tell = () => f.namedItem("knows-note").dispatchEvent(new Event("input", { bubbles: true }));
    f.namedItem("autonomous").checked = f.namedItem("publish").checked = false; tell(); shut.push(send.disabled); f.namedItem("autonomous").click(); shut.push(send.disabled); f.namedItem("publish").click(); shut.push(!send.disabled); window.shut = shut.every(Boolean); });
  await (await pg.$('[name="dvr"]')).uploadFile(dvr); await (await pg.$('[name="outside"]')).uploadFile(out);
  await pg.waitForFunction(() => ["s-dvr", "s-outside"].every((i) => /\d s\.|cannot|convert/.test(document.getElementById(i).textContent)), { timeout: 15000 });
};
try {
  await discord({ run: String(Date.now()), failPosts: 0, threads: [], edits: [], seen: [] });
  const ada = await person("ada");
  await ada.goto(SITE + "/time-attack/submit/", { waitUntil: "load", timeout: 10000 }); await settled(ada);
  ok("logged out: form closed, login shown", await ada.evaluate(() => document.getElementById("form").inert && !document.getElementById("out").hidden));
  ok("no course is chosen at first", await ada.$eval('[name="course"]', (e) => e.value === "" && e.required));
  ok("no login: 401", (await call(ada, "entries")).s === 401);
  await login(ada); ok("login", (await text(ada, "who")) === "Ada", await text(ada, "say"));
  ok("scope", (await discord()).seen[0].scope === "identify guilds.members.read");
  const cookies = await ada.browserContext().cookies(); ok("cookie flags", cookies.some((c) => c.name === "__Host-tp-session" && c.httpOnly && c.secure && c.sameSite === "Lax"), JSON.stringify(cookies));
  await ada.goto(`${SITE}/api/login?next=${encodeURIComponent("//evil.example/x")}`, { waitUntil: "load", timeout: 10000 }); ok("no open redirect", ada.url().startsWith(SITE + "/time-attack/submit/"), ada.url());

  const join = await person("ada"); await join.goto(SITE + "/time-attack/cube-1/", { waitUntil: "load" }); await Promise.all([join.waitForNavigation(), join.click('.acts a[href*="course="]')]); await settled(join);
  await Promise.all([join.waitForNavigation({ timeout: 10000 }), join.click("#login")]); await settled(join); ok("join keeps the course through the login", join.url().endsWith("/submit/?course=cube-1") && await join.$eval('[name="course"]', (e) => e.value) === "cube-1" && await join.evaluate(() => !document.getElementById("in").hidden), join.url());
  await fill(ada, V + "frames.avi", V + "num_h264.mp4"); ok("AVI refused in the page", /convert/.test(await text(ada, "s-dvr")));
  await fill(ada, V + "big.mp4", V + "num_h265.ts"); ok("files checked", /30\.0 s/.test(await text(ada, "s-dvr")), await text(ada, "s-dvr"));
  await ada.screenshot({ path: "submit.png", fullPage: true });
  ok("button opens with both confirmations", await ada.evaluate(() => window.shut));
  ok("face", /cdn\.discordapp\.com\/avatars\/1001\d+\/a{32}\.png/.test(await ada.$eval("#face", (e) => e.src)));
  const picks = await ada.evaluate(() => {
    const f = document.getElementById("form"), all = [...document.querySelectorAll('[data-pick="knows"] [type="checkbox"]')], [map, , none] = all, cam = [...document.querySelectorAll('[data-pick="sensors"] [type="checkbox"]')], n = f.elements.namedItem("knows-note"), was = n.value, r = [];
    map.click(); none.click(); r.push(none.checked && !map.checked && n.value === ""); map.click(); r.push(map.checked && !none.checked); map.click(); r.push(!f.checkValidity());
    n.value = was; n.dispatchEvent(new Event("input", { bubbles: true })); r.push(f.checkValidity());
    const on = cam.filter((c) => c.checked); on.forEach((c) => c.click()); r.push(!f.checkValidity()); on.forEach((c) => c.click()); r.push(f.checkValidity()); return r;
  });
  ok("picks: Nothing stands alone, each question needs an answer", picks.every(Boolean), JSON.stringify(picks));
  await ada.click("#send"); await ada.waitForFunction(() => /^(Done|The videos|Some)/.test(document.getElementById("progress").textContent), { timeout: 40000 });
  ok("sent", /^Done/.test(await text(ada, "progress")), await text(ada, "progress"));
  ok("answers kept for the next flight", await ada.evaluate(() => { const f = document.getElementById("form").elements; return f.namedItem("drone").value === "Air65 **x**" && f.namedItem("computer").value === "On a computer on the ground" && f.namedItem("computer-note").value === "Lap;top" && f.namedItem("flown").value === "" && !f.namedItem("publish").checked; }));
  let d = await discord(); const t = d.threads[0]; ok("answers in the post", t.message.content.includes("Flight computed: On a computer on the ground; Lap,top"), t.message.content); ok("one post", d.threads.length === 1);
  ok("tags", t?.applied_tags.join() === "t0,t1", t?.applied_tags); console.log("--- post:", t?.name, "\n" + t?.message.content, "\n---", JSON.stringify(t?.message.allowed_mentions));
  ok("claimed time is not in the post", !JSON.stringify(t).includes("8.123"));
  const mine = (await call(ada, "entries")).b.entries; ok("in my list", mine.length === 1 && mine[0].thread === "https://discord.com/channels/77/5000", JSON.stringify(mine));
  const id = mine[0].id;
  ok("stored bytes are the cleaned file", (await ada.evaluate(async (id) => { const b = await (await fetch(`/api/entries/${id}/video/dvr`)).arrayBuffer(); return [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].map((x) => x.toString(16).padStart(2, "0")).join(""); }, id)) === crypto.createHash("sha256").update(new Uint8Array(await (await scrub(new File([fs.readFileSync(V + "big.mp4")], "big.mp4"))).arrayBuffer())).digest("hex"));
  const range = await ada.evaluate(async (id) => { const r = await fetch(`/api/entries/${id}/video/dvr`, { headers: { range: "bytes=100-199" } }); return [r.status, r.headers.get("content-range"), (await r.arrayBuffer()).byteLength]; }, id);
  ok("range", range[0] === 206 && range[2] === 100 && range[1].startsWith("bytes 100-199/"), range);

  const bob = await person("bob"), measure = `/time-attack/measure/?entry=${id}`;
  await bob.goto(SITE + measure, { waitUntil: "load", timeout: 10000 }); await settled(bob); ok("measure asks for login", await bob.evaluate(() => !document.getElementById("login").hidden));
  await bob.click("#login"); await bob.waitForFunction(() => document.getElementById("frame")?.textContent.includes("1800"), { timeout: 15000 });
  ok("bob sees the flight", (await text(bob, "say")).startsWith("CUBE 0: Ada")); await bob.screenshot({ path: "measure_entry.png" });
  ok("bob is not told the claimed time", !JSON.stringify((await call(bob, "entries/" + id)).b).includes("8.123"));
  ok("bob cannot withdraw it", (await call(bob, "entries/" + id, { method: "DELETE" })).s === 403);
  ok("bob cannot write parts", (await call(bob, `entries/${id}/dvr/1`, { method: "PUT", body: "x" })).s === 403);
  ok("closed after sending", (await call(ada, `entries/${id}/dvr/1`, { method: "PUT", body: "x" })).s === 409);

  const eve = await person("eve"); await login(eve, measure); ok("not a member: told so", /join/.test(await text(eve, "say")), await text(eve, "say")); ok("not a member: no session", (await call(eve, "entries/" + id)).s === 401);
  const no = await person(""); await login(no); ok("login cancelled", /did not work/.test(await text(no, "say")));
  ok("video without login: 401", (await fetch(`${SITE}/api/entries/${id}/video/dvr`)).status === 401);
  const session = cookies.find((c) => c.name === "__Host-tp-session").value;
  const by = (cookie, origin) => fetch(`${SITE}/api/entries/${id}`, { method: "DELETE", headers: { cookie: `__Host-tp-session=${cookie}`, ...(origin ? { origin } : {}) } }).then((r) => r.status);
  ok("other site: 403", (await by(session, "https://evil.example")) === 403 && (await by(session)) === 403);
  const [body, sig] = session.split("."), forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url")), id: "1002" })).toString("base64url");
  ok("forged cookie: 401", (await by(`${forged}.${sig}`, SITE)) === 401);

  const form = { course: "cube-0", flown: "2026-12-28", claimed: 8, builder: "a", drone: "b", computer: "c", sensors: "d", knows: "e", autonomous: true, publish: true, files: { dvr: { name: "a.mp4", size: 100 }, outside: { name: "b.mov", size: 100 } } };
  const make = (pg, o) => call(pg, "entries", { method: "POST", body: JSON.stringify({ ...form, ...o }) });
  for (const [n, o, e] of [["course", { course: "nope" }, "course"], ["html file", { files: { ...form.files, dvr: { name: "a.html", size: 1 } } }, "type"], ["2 GB", { files: { ...form.files, dvr: { name: "a.mp4", size: 2 * 1024 ** 3 } } }, "size"], ["no consent", { publish: false }, "consent"], ["future", { flown: "2030-01-01" }, "flown"], ["empty name", { builder: " " }, "builder"]]) { const r = await make(bob, o); ok("refused: " + n, r.s === 400 && r.b.error === e, JSON.stringify(r)); }
  const draft = (await make(bob)).b; ok("wrong part size refused", (await call(bob, `entries/${draft.id}/dvr/1`, { method: "PUT", body: "x" })).s === 400); ok("draft hidden from others", (await call(ada, "entries/" + draft.id)).s === 404);
  ok("done without parts refused", (await call(bob, `entries/${draft.id}/done`, { method: "POST", body: "{}" })).s === 400);
  const next = (await make(bob)).b; ok("old draft cleared", (await call(bob, "entries/" + draft.id)).s === 404 && next.id !== draft.id);

  // Discord is down: the flight is kept, "Post again" works, and it is still one post.
  await discord({ failPosts: 1 }); await login(bob); await fill(bob, V + "num_h264.mp4", V + "num_h265.ts"); await bob.click("#send");
  await bob.waitForFunction(() => /^(Done|The videos)/.test(document.getElementById("progress").textContent), { timeout: 20000 }); ok("Discord down: told so", /^The videos/.test(await text(bob, "progress")));
  await bob.waitForSelector("#mine button", { timeout: 5000 }); await bob.evaluate(() => document.querySelector("#mine button").click()); await bob.waitForSelector("#mine a", { timeout: 5000 }); d = await discord(); ok("posted again, once", d.threads.length === 2);
  const bid = (await call(bob, "entries")).b.entries[0].id; const twice = await Promise.all([1, 2, 3].map(() => call(bob, `entries/${bid}/done`, { method: "POST" }))); ok("no second post", twice.every((r) => r.b.posted) && (await discord()).threads.length === 2);

  await login(ada); await ada.waitForSelector("#mine button", { timeout: 5000 }); await ada.evaluate(() => [...document.querySelectorAll("#mine button")].at(-1).click()); await ada.waitForFunction(() => !document.getElementById("none").hidden, { timeout: 5000 });
  d = await discord(); ok("withdrawn: post changed", d.edits.at(-1)?.id === "5000" && /Withdrawn/.test(d.edits.at(-1).content) && !/Entrant|measure/.test(d.edits.at(-1).content), JSON.stringify(d.edits));
  ok("withdrawn: video gone", (await call(bob, `entries/${id}/video/dvr`)).s === 404 && (await call(ada, `entries/${id}/video/dvr`)).s === 404);
  await ada.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await ada.goto(SITE + "/ja/time-attack/submit/", { waitUntil: "load", timeout: 10000 }); await settled(ada); ok("phone: no overflow", (await ada.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0); await ada.screenshot({ path: "submit_phone.png", fullPage: true });
  ok("site pages and mp4 ranges still work", (await fetch(SITE + "/time-attack/")).status === 200 && (await fetch(SITE + "/media/courses/cube-0-wide.mp4", { headers: { range: "bytes=0-1" } })).status === 206 && (await fetch(SITE + "/nope")).status === 404);
} catch (e) { bad++; console.log("FAIL, stopped:", e.stack.split("\n").filter((l, i) => !i || /e2e/.test(l)).join(" ")); } finally { await br.close(); }
console.log(bad ? `${bad} FAILED` : "all passed"); process.exit(bad ? 1 : 0);
