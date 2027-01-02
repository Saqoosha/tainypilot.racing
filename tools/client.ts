// What send-flight.ts and measure-flight.ts share: talking to the site, and asking a person for leave.
import { spawn } from "node:child_process";
export const stop = (m: string): never => { console.error("STOP: " + m); process.exit(1); };
export const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const TRIES = 5;
/** Opens a page of the site for the person. Without a browser on this machine the printed link is enough. */
export function browse(link: string) {
  const [cmd, ...args] = process.platform === "darwin" ? ["open"] : process.platform === "win32" ? ["rundll32", "url.dll,FileProtocolHandler"] : ["xdg-open"];
  spawn(cmd, [...args, link], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

export class Client {
  /** What the site gave this program to show who it works for. Sent with every request. */ pass?: string;
  constructor(readonly page: URL, readonly help: Record<string, string>) {}
  /** One request. A refusal ends the program with its reason; a broken line or a server fault is tried again. */
  async request(route: string, method = "GET", body?: BodyInit, headers: Record<string, string> = {}): Promise<Response> {
    for (let n = 1; ; n++) {
      let why = "";
      try {
        const r = await fetch(new URL("/api/" + route, this.page), { method, body, headers: { ...headers, ...(this.pass ? { authorization: "Bearer " + this.pass } : {}) } });
        if (r.ok) return r;
        const b = await r.json().catch(() => ({})); why = `${r.status} ${b.error ?? ""} ${b.text ?? this.help[b.error] ?? ""}`.trim();
        if (r.status < 500) stop(why);
      } catch (e) { why = String((e as Error).cause ?? e); }
      if (n >= TRIES) stop(`the server cannot be reached: ${why}`);
      await pause(1000 * 2 ** n);
    }
  }
  async json<T>(route: string, method = "GET", body?: BodyInit) { return (await this.request(route, method, body)).json() as Promise<T>; }
  /** Shows a link (and opens it in the browser), and waits until a person allows this one program there. */
  async ask(what: string, entry?: string, open = true) {
    const a = await this.json<{ device: string; code: string; url: string; seconds: number }>("device", "POST", entry && JSON.stringify({ entry })), link = new URL(a.url), until = Date.now() + a.seconds * 1000;
    if (link.origin !== this.page.origin) stop(`the server gave a link to another site: ${link.origin}`);
    console.log(`\nWAITING FOR YOUR HUMAN. Give them this link now; ${what} when they press "Allow" there (${Math.round(a.seconds / 60)} minutes):\n${link.href}\nThe page shows the code ${a.code}. Nothing is published by this.`);
    if (open) browse(link.href);
    this.pass = a.device;
    for (;;) { await pause(2000); if ((await this.json<{ allowed: boolean }>("device")).allowed) break; if (Date.now() > until) stop(this.help.device); }
  }
}
