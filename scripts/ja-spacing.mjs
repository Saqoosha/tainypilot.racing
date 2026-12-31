// Japanese text on this site has a space between Latin words, or numbers with a unit, and Japanese. Not beside punctuation or brackets, and not between a bare number and its counter (10ラップ).
// Runs after every build over the Japanese pages in dist/ and stops the build with the places that break the rule.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const J = "[\\u3041-\\u309f\\u30a1-\\u30fa\\u30fc\\u3005\\u3400-\\u9fff]", U = "(?:cm|mm|m|g|s|in|kg|m/s|deg)";
export const RULES = [
  // Latin then Japanese: a letter, or a word or name that ends in a digit (Air65, CUBE 0, CC0 1.0)
  new RegExp(`(?:[A-Za-z%]|[A-Za-z][\\w.-]*\\d|(?:CUBE|CC0) [\\d.]+)(?=${J})`, "g"),
  // Japanese then Latin: a letter, # or @ of a name, a number joined to a letter (3D), a number with a unit (61 cm)
  new RegExp(`${J}(?=[A-Za-z@]|#[a-z]|\\d+[A-Z]|\\d[\\d.]*(?: x \\d[\\d.]*)?[ \\u00a0]${U}(?![A-Za-z]))`, "g"),
];
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist"), bad = new Map();
const look = (text, where) => { const t = text.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&nbsp;/g, "\u00a0"); for (const r of RULES) for (const m of t.matchAll(r)) { const i = m.index + m[0].length, s = t.slice(Math.max(0, i - 14), i) + "|" + t.slice(i, i + 12).replace(/\s+/g, " "); bad.set(s, where); } };
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".html") ? [path.join(d, e.name)] : []));
for (const f of [...walk(path.join(root, "ja")), path.join(root, "404.html")]) {
  const h = fs.readFileSync(f, "utf8").replace(/<(script|style)\b.*?<\/\1>/gs, ""), where = path.relative(root, f);
  for (const m of h.matchAll(/\s(?:alt|title|aria-label|aria-roledescription|content|data-on|data-off|data-play|data-pause)="([^"]*)"/g)) look(m[1], where);
  // Inline tags do not separate text; every other tag does.
  look(h.replace(/<\/a>(?=\s*<a\b)/g, "</a>\n").replace(/<\/?(?:a|b|i|em|strong|wbr)\b[^>]*>/g, "").replace(/<[^>]+>/g, "\n"), where);
}
for (const [s, w] of bad) console.log(`${w}: ${s}`);
if (bad.size) { console.error(`Japanese spacing: ${bad.size} places need a space at |`); process.exit(1); }
console.log("Japanese spacing: fine");
