// Makes the icon of the "tAInyPilot Time Attack" bot: a stopwatch out of the brand's cells, its hand is the brand's arrow. Writes bot-icon.svg, bot-icon.png and a look at small sizes.
import p from "puppeteer-core"; import fs from "node:fs";
const MAG = "#d61f8f", INK = "#62656d", BG = "#ffffff", cx = 50, cy = 50, R = 30, S = 11;
const cells = Array.from({ length: 12 }, (_, i) => { const a = i * 30; return `<rect x="${cx - S / 2}" y="${cy - R - S / 2}" width="${S}" height="${S}" rx="1.5" fill="${i % 3 ? INK : MAG}" transform="rotate(${a} ${cx} ${cy})"/>`; }).join("");
const crown = `<rect x="${cx - 7.5}" y="5.4" width="15" height="6" rx="1.5" fill="${INK}"/>`;
// The arrow of the mark, pointing up the 45 degree line, its tail at the lower left. Its outline, not its weight, is centred on the dial.
const t = 7.4, L = 18.5, A = 18.5, k = Math.SQRT1_2, arrow = [[L, 0], [L - A * k, A * k], [L - A * k - t * k, A * k - t * k], [L - t / k * 1 - t / 2, t / 2], [-L, t / 2], [-L, -t / 2], [L - t / k * 1 - t / 2, -t / 2], [L - A * k - t * k, -A * k + t * k], [L - A * k, -A * k]].map((q) => q.map((n) => n.toFixed(2)).join()).join(" ");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${BG}"/>${crown}${cells}<polygon points="${arrow}" fill="${MAG}" transform="translate(${cx + 1.31} ${cy - 1.31}) rotate(-45)"/></svg>`;
fs.writeFileSync("bot-icon.svg", svg + "\n");
const br = await p.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true }), pg = await br.newPage();
await pg.setViewport({ width: 1024, height: 1024 }); await pg.setContent(`<style>body{margin:0}svg{width:1024px;display:block}</style>${svg}`); await pg.screenshot({ path: "bot-icon.png" });
await pg.setViewport({ width: 900, height: 340, deviceScaleFactor: 2 }); const u = "data:image/svg+xml;base64," + btoa(svg);
await pg.setContent(`<style>body{margin:20px;background:#e9e9ec;display:flex;gap:28px;align-items:center;font:600 17px sans-serif}img{border-radius:50%}</style><img src="${u}" width="280"><img src="${u}" width="80"><img src="${u}" width="40"><img src="${u}" width="24"><span>tAInyPilot Time Attack</span>`); await pg.screenshot({ path: "bot-look.png" }); await br.close();
