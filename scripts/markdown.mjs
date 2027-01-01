// For AI agents and other programs, made from the built pages so that it cannot say anything else than they do:
// index.md beside every index.html, llms-full.txt (all English pages in one file) and sitemap.xml. Runs after every build.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import Turndown from "turndown"; import config from "../astro.config.mjs";
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist"), site = config.site.replace(/\/$/, "");
const td = new Turndown({ headingStyle: "atx", bulletListMarker: "-", codeBlockStyle: "fenced" });
const gone = (n) => ["SCRIPT", "STYLE", "SVG", "CANVAS", "FORM", "INPUT", "SELECT", "TEXTAREA", "NOSCRIPT", "BUTTON"].includes(n.nodeName.toUpperCase()) || n.getAttribute?.("aria-hidden") === "true" || n.getAttribute?.("hidden") !== null;
td.addRule("gone", { filter: (n) => n.nodeType === 1 && gone(n), replacement: () => "" });
td.addRule("full address", { filter: (n) => n.nodeName === "A" && n.getAttribute("href"), replacement: (t, n) => (t.trim() ? `[${t.trim().replace(/\s+/g, " ")}](${full(n.getAttribute("href"), n)})` : "") });
td.addRule("video", { filter: ["video"], replacement: (_, n) => { const s = n.getAttribute("src") ?? n.querySelector("source")?.getAttribute("src"); return s ? `[Video: ${n.getAttribute("aria-label") ?? "flight"}](${new URL(s, site).href})\n` : ""; } });
td.addRule("no pictures", { filter: "img", replacement: (_, n) => (n.getAttribute("alt") ? `(Picture: ${n.getAttribute("alt")})` : "") });
td.addRule("pairs", { filter: "dt", replacement: (t) => `\n- **${t.trim()}**: ` }); td.addRule("pairs 2", { filter: "dd", replacement: (t) => t.trim().replace(/\s+/g, " ") });
// One line for each row of a board, and no empty points (the keys of the figures, whose buttons are left out).
const flat = (t) => t.replace(/\n\s*- \*\*/g, "; **").replace(/\s+/g, " ").trim();
td.addRule("row", { filter: (n) => n.nodeName === "LI" && n.parentNode?.getAttribute?.("data-board"), replacement: (t) => `\n- Place ${flat(t)}\n` });
td.addRule("empty", { filter: (n) => n.nodeName === "LI" && !n.textContent.replace(/\s/g, "") || (n.nodeName === "LI" && n.parentNode?.getAttribute?.("class")?.includes("legend")) || n.getAttribute?.("class")?.split(" ").includes("route"), replacement: () => "" });
/** Labels that only the layout keeps apart get a space. */
const apart = (h) => h.replace(/(<\/(?:a|b|span|small|strong|time)>)(?=<(?:a|b|span|small|strong|time)\b)/g, "$1 ").replace(/([^\s>])(<(?:small|span class="chip|b class="(?:lime|red)))/g, "$1 $2").replace(/(<\/(?:b|span)>)(?=[^\s<.,:;)!?、。])/g, "$1 ");
let here = "/"; const full = (h) => new URL(h, site + here).href;
const table = (html) => html.replace(/<table[\s\S]*?<\/table>/g, (t) => { const rows = [...t.matchAll(/<tr[\s\S]*?<\/tr>/g)].map((r) => [...r[0].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => td.turndown(c[1]).replace(/\s*\n\s*/g, " ").replace(/\|/g, "\\|").trim())); if (!rows.length) return ""; const w = Math.max(...rows.map((r) => r.length)), line = (r) => `| ${Array.from({ length: w }, (_, i) => r[i] ?? "").join(" | ")} |`; return `<pre data-table>${[line(rows[0]), line(rows[0].map(() => "---").concat(Array(w - rows[0].length).fill("---"))), ...rows.slice(1).map(line)].join("\n").replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre>`; });
td.addRule("table", { filter: (n) => n.nodeName === "PRE" && n.getAttribute("data-table") !== null, replacement: (_, n) => `\n\n${n.textContent}\n\n` });

const pages = (function walk(d) { return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name === "index.html" ? [path.join(d, e.name)] : [])); })(dist)
  .map((f) => ({ f, at: "/" + path.relative(dist, path.dirname(f)).split(path.sep).filter(Boolean).map((x) => x + "/").join("") })).sort((a, b) => a.at.localeCompare(b.at));
const all = [];
for (const { f, at } of pages) {
  here = at; const html = fs.readFileSync(f, "utf8"), pick = (r) => r.exec(html)?.[1]?.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&") ?? "";
  const main = /<main[^>]*>([\s\S]*)<\/main>/.exec(html)[1], id = /^\/(?:ja\/)?time-attack\/(cube-[^/]+)\//.exec(at)?.[1];
  const live = { submit: "This page is a form. An agent does not fill it in: its person logs in here, copies the instructions and pastes them to the agent.", measure: "This page is a tool that runs in a browser.", flight: "This page shows one verified flight, ?id=ID. The same as JSON: " + site + "/api/public/ID" }[at.split("/").at(-2)];
  const body = td.turndown(apart(table(main))).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const md = `---\ntitle: ${JSON.stringify(pick(/<title>([^<]*)<\/title>/))}\ndescription: ${JSON.stringify(pick(/<meta name="description" content="([^"]*)"/))}\nurl: ${site + at}\n---\n\n${live ? `> ${live}\n\n` : ""}${id ? `> This course as JSON: ${site}/api/courses/${id}. The ranking as it is now, with flights that came in after this page was built: ${site}/api/ranking/${id}\n\n` : ""}${body}\n`;
  if (/undefined|\[object|<(?:div|span|svg|p|section)\b/.test(md)) throw new Error(`${at}index.md: ${/.{40}(?:undefined|\[object|<(?:div|span|svg|p|section)\b).{40}/s.exec(md)?.[0]}`);
  fs.writeFileSync(path.join(path.dirname(f), "index.md"), md); if (!at.startsWith("/ja/")) all.push(md);
}
fs.writeFileSync(path.join(dist, "llms-full.txt"), fs.readFileSync(path.join(dist, "llms.txt"), "utf8") + "\n\n# All pages\n\n" + all.join("\n\n"));
fs.writeFileSync(path.join(dist, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map(({ at }) => `  <url><loc>${site + at}</loc></url>`).join("\n")}\n</urlset>\n`);
console.log(`markdown: ${pages.length} pages, llms-full.txt ${(fs.statSync(path.join(dist, "llms-full.txt")).size / 1024).toFixed(0)} KB`);
