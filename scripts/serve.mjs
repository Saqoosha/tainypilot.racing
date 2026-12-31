// Preview server for dist/, with byte ranges (Safari needs them for video). HOST and PORT from the environment.
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png", ".mp4": "video/mp4", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".stl": "model/stl" };
// A build empties dist/ for a moment. A request in that moment gets a 503 and must not stop the server.
const busy = (r) => { if (r.headersSent) return r.destroy(); r.writeHead(503, { "retry-after": "2" }); r.end(); };
http.createServer((q, r) => { try { answer(q, r); } catch { busy(r); } }).listen(+(process.env.PORT ?? 4330), process.env.HOST ?? "127.0.0.1", () => console.log("serving", root));
function answer(q, r) {
  let p;
  try { p = path.normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)); } catch { r.writeHead(400); return r.end(); }
  let f = path.join(root, p), code = 200;
  if (!f.startsWith(root)) { r.writeHead(403); return r.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) {
    if (!p.endsWith("/")) { r.writeHead(301, { location: p + "/" }); return r.end(); }
    f = path.join(f, "index.html");
  }
  if (!fs.existsSync(f)) { f = path.join(root, "404.html"); code = 404; }
  const size = fs.statSync(f).size, h = { "content-type": types[path.extname(f)] ?? "application/octet-stream", "accept-ranges": "bytes", "cache-control": "no-cache" };
  const m = code === 200 && /^bytes=(\d*)-(\d*)$/.exec(q.headers.range ?? "");
  let a = 0, b = size - 1;
  if (m && (m[1] || m[2])) {
    a = m[1] ? +m[1] : Math.max(0, size - +m[2]); b = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
    if (a > b) { r.writeHead(416, { "content-range": `bytes */${size}` }); return r.end(); }
    code = 206; h["content-range"] = `bytes ${a}-${b}/${size}`;
  }
  h["content-length"] = b - a + 1; r.writeHead(code, h);
  q.method === "HEAD" ? r.end() : fs.createReadStream(f, { start: a, end: b }).on("error", () => busy(r)).pipe(r);
}
