// A video from our own address. One answer that goes wrong on the server or on the way is asked for again, three times.
import { UrlSource } from "mediabunny";
export const remote = (url: string) => new UrlSource(url, {
  fetchFn: async (u, o) => { for (let n = 1; ; n++) { const r = await fetch(u, o).catch((e) => { if (n > 3 || o?.signal?.aborted) throw e; return null; }); if (r && (r.status < 500 || n > 3)) return r; await new Promise((z) => setTimeout(z, 300 * 2 ** n)); } },
});
