// Byte ranges for the videos. Static assets alone answer a Range request with
// 200 and the whole file, and Safari needs 206 to play a video.
// Runs only for *.mp4 and for /api, see api.ts (assets.runWorkerFirst in cloudflare.config.ts).

import { api, retell } from "./api";

// The _headers file is not relied on for answers that pass through here.
const ROBOTS = "noindex, nofollow"; // remove when the site goes public

export default {
  async scheduled(_event, env) { await retell(env); },
  async fetch(request, env) {
    if (new URL(request.url).pathname.startsWith("/api/")) {
      const r = await api(request, env), h = new Headers(r.headers);
      h.set("X-Robots-Tag", ROBOTS);
      return new Response(r.body, { status: r.status, headers: h });
    }
    const { method } = request;
    const range = request.headers.get("Range");
    const ifRange = request.headers.get("If-Range");

    // Always ask the assets for the whole file.
    const forward = new Headers(request.headers);
    forward.delete("Range");
    forward.delete("If-Range");
    const asset = await env.ASSETS.fetch(new Request(request, { headers: forward }));

    const headers = new Headers(asset.headers);
    headers.set("X-Robots-Tag", ROBOTS);
    const answer = (body, status) => new Response(body, { status, headers });

    // 304, 404, 405 and redirects pass as they are.
    if (asset.status !== 200) return answer(asset.body, asset.status);

    headers.set("Accept-Ranges", "bytes");
    if (!headers.has("Cache-Control")) headers.set("Cache-Control", "public, max-age=0, must-revalidate");

    if (!range || (method !== "GET" && method !== "HEAD")) return answer(asset.body, 200);
    // If-Range: a range of another version of the file must not be mixed in.
    if (ifRange && ifRange !== headers.get("ETag")) return answer(asset.body, 200);

    // One range only. Several ranges or bad syntax get the whole file (RFC 9110).
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!match || (!match[1] && !match[2])) return answer(asset.body, 200);

    // The assets give a Worker no length, so the whole file is read and the
    // range cut out of it. Files are at most 25 MiB (the asset limit). A HEAD
    // answer has no body, so the file is asked for again with GET.
    const whole = method === "HEAD" ? await env.ASSETS.fetch(new Request(request.url, { headers: forward })) : asset;
    const file = await whole.arrayBuffer();
    const size = file.byteLength;

    let start;
    let end = size - 1;
    if (!match[1]) {
      // Suffix: the last N bytes.
      start = Math.max(size - Number(match[2]), 0);
    } else {
      start = Number(match[1]);
      if (match[2]) {
        if (Number(match[2]) < start) return answer(file, 200);
        end = Math.min(Number(match[2]), size - 1);
      }
    }
    if (start >= size) {
      headers.set("Content-Range", `bytes */${size}`);
      headers.delete("Content-Length");
      headers.delete("Content-Type");
      return answer(null, 416);
    }

    const length = end - start + 1;
    headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
    headers.set("Content-Length", String(length));
    return answer(method === "HEAD" ? null : file.slice(start, end + 1), 206);
  },
};
