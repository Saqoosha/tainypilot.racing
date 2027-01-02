// "Find the other laps" on two real recordings against the laps of their flight logs, in a headless browser with a file opened by hand.
// recordings/: CUBE 0 of 2026-12-19 and CUBE 1 of 2026-12-26, flown by tAInyPilot.
import p from "puppeteer-core"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { execFileSync } from "node:child_process";
const SITE = "http://localhost:4332", R = new URL("recordings/", import.meta.url).pathname;
let bad = 0; const ok = (name, c, extra = "") => { if (!c) bad++; console.log(c ? "ok  " : "FAIL", name, c ? "" : extra); };
const br = await p.launch({ executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
// Everything on the page at once, as for somebody who has closed the guide. guide.mjs goes the way with it.
{ const off = (o) => { const make = o.newPage.bind(o); o.newPage = async (...a) => { const g = await make(...a); await g.evaluateOnNewDocument(() => { try { localStorage.setItem("tp-guide", "off"); } catch { /* about:blank */ } }); return g; }; }, context = br.createBrowserContext.bind(br); off(br); br.createBrowserContext = async (...a) => { const c = await context(...a); off(c); return c; }; }
const open = async (file, lang = "") => {
  const pg = await br.newPage(); pg.on("pageerror", (e) => { bad++; console.log("PAGEERR", e.message); }); await pg.setViewport({ width: 1440, height: 1300 }); await pg.goto(`${SITE}${lang}/time-attack/measure/`);
  await (await pg.$("#file")).uploadFile(file); await pg.waitForFunction(() => !document.getElementById("work").hidden && document.getElementById("frame").textContent, { timeout: 20000 }); return pg;
};
const to = (pg, i) => pg.evaluate((i) => { const s = document.getElementById("seek"); s.value = i; s.dispatchEvent(new Event("input")); }, i).then(() => pg.waitForFunction((i) => new RegExp(` ${i + 1} /`).test(document.getElementById("frame").textContent), { timeout: 8000 }, i));
const search = async (pg) => { const t = Date.now(); await pg.click("#auto"); await pg.waitForFunction(() => !document.getElementById("auto").disabled && document.getElementById("autosay").textContent, { timeout: 60000 }); return (Date.now() - t) / 1000; };
const marks = (pg) => pg.$$eval("#marks .note", (l) => l.map((e) => parseFloat(e.textContent)));
try {
  for (const [d, k, least] of [["c1", 1, 8], ["c0", 1, 2]]) {
    const laps = JSON.parse(fs.readFileSync(R + d + "/log.json")).laps, pg = await open(R + d + "/dvr.mp4", d === "c1" ? "/ja" : ""), n = await pg.$eval("#seek", (e) => +e.max + 1), len = await pg.evaluate(async () => { const s = document.getElementById("seek"); s.value = s.max; s.dispatchEvent(new Event("input")); await new Promise((r) => setTimeout(r, 900)); return +document.getElementById("sec").textContent; });
    let i = Math.round((laps[k] / len) * (n - 1)); for (let q = 0; q < 12; q++) { await to(pg, i); const e = laps[k] - +(await pg.$eval("#sec", (x) => x.textContent)); if (Math.abs(e) < 0.009) break; i += Math.round(e * 60) || Math.sign(e); }
    ok(d + ": no button before a mark", await pg.$eval("#autobox", (e) => e.hidden)); await pg.keyboard.press("m");
    const s = await search(pg), got = await marks(pg), off = got[0] === undefined ? 9 : Math.min(...got.map((t) => Math.abs(t - laps[k]))), err = got.map((t) => { const q = laps.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a)); return Math.round((t - q) * 1000); });
    const best = await pg.$$eval("#best div", (l) => l.map((e) => e.textContent)), maybe = await pg.$$eval("#maybe button", (l) => l.map((e) => parseFloat(e.textContent)));
    console.log(`     ${d}: ${n} frames, ${s.toFixed(1)} s | marks - log, ms: ${err.join(" ")} | ${best.join(" | ")} | look at ${maybe.join(", ")} (first pass ${laps[0]}, last ${laps.at(-1)}) | ${await pg.$eval("#autosay", (e) => e.textContent)}`);
    ok(d + ": passes found, none at a wrong place", got.length >= least && err.every((e) => Math.abs(e) < 40) && off < 0.02, JSON.stringify(got));
    const true3 = Math.min(...laps.slice(1).map((_, i) => (laps[i + 4] ?? Infinity) - laps[i + 1])); if (d === "c1") ok("c1: three laps within two frames of the log", Math.abs(parseFloat(best.join(" ").match(/[\d.]+(?=s)/)[0]) - true3) < 0.034, best[0] + " log " + true3);
    ok(d + ": the pass after takeoff is offered, not marked", maybe.some((t) => Math.abs(t - laps[0]) < 0.4) || got.some((t) => Math.abs(t - laps[0]) < 0.04), maybe.join());
    ok(d + ": found marks say so", (await pg.$$eval("#marks .note", (l) => l.filter((e) => /program|自動/.test(e.textContent)).length)) === got.length - 1);
    if (maybe.length) { await pg.click("#maybe button"); await new Promise((r) => setTimeout(r, 700)); await pg.keyboard.press("m"); ok(d + ": a marked place leaves the list", (await pg.$$("#maybe button")).length === maybe.length - 1); }
    await pg.screenshot({ path: `autolap_${d}.png`, fullPage: true }); if (d === "c1") { await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true }); ok("phone: no overflow", (await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0); } await pg.close();
  }
  const FOX = process.env.FIREFOX ?? "/Applications/Firefox.app/Contents/MacOS/firefox"; if (!fs.existsSync(FOX)) console.log("     Firefox is not here: broken frame not tried"); else {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "broken-")), "dvr.mp4"), b = fs.readFileSync(R + "c0/dvr.mp4"), last = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "packet=pos,size", "-of", "csv=p=0", R + "c0/dvr.mp4"]).toString().trim().split("\n").at(-1).split(",").map(Number).sort((x, y) => x - y); b.fill(0, last[1] + 4, last[1] + last[0]); fs.writeFileSync(f, b);
    const fox = await p.launch({ browser: "firefox", executablePath: FOX, headless: true, defaultViewport: null }), g = await fox.newPage(); try {
      await g.goto(SITE + "/time-attack/measure/"); await (await g.$("#file")).uploadFile(f); await g.waitForFunction(() => !document.getElementById("work").hidden && document.getElementById("frame").textContent, { timeout: 20000 });
      await g.evaluate(() => { const s = document.getElementById("seek"); s.value = 695; s.dispatchEvent(new Event("input")); }); await g.waitForFunction(() => / 696 /.test(document.getElementById("frame").textContent), { timeout: 9000 }); await g.evaluate(() => { document.getElementById("mark").click(); document.getElementById("auto").click(); });
      await g.waitForFunction(() => { const s = document.getElementById("autosay").textContent; return !document.getElementById("auto").disabled && s && !/%/.test(s); }, { timeout: 30000 }); ok("Firefox goes on after a broken frame", !/could not be read/.test(await g.$eval("#autosay", (e) => e.textContent)), await g.$eval("#autosay", (e) => e.textContent));
    } finally { await fox.close(); fs.rmSync(path.dirname(f), { recursive: true }); }
  }
} catch (e) { bad++; console.log("FAIL, stopped:", e.stack); } finally { await br.close(); }
console.log(bad ? `${bad} FAILED` : "all passed"); process.exit(bad ? 1 : 0);
