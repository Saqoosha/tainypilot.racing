// Signed cookies. The login lives in the cookie, there is no table of sessions.
export interface Session { id: string; name: string; avatar?: string | null; exp: number }

const enc = new TextEncoder();
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const raw = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const key = (secret: string) => {
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET is missing or shorter than 32 characters");
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
};

/** `use` is part of the signature: a state cookie is never accepted as a session. */
export async function hmacSeal(secret: string, use: string, value: object) {
  const body = b64(enc.encode(JSON.stringify(value)));
  return `${body}.${b64(await crypto.subtle.sign("HMAC", await key(secret), enc.encode(`${use}.${body}`)))}`;
}
export async function hmacOpen<T extends { exp: number }>(secret: string, use: string, s: string | null): Promise<T | null> {
  const [body, sig] = s?.split(".") ?? [];
  if (!body || !sig) return null;
  const k = await key(secret);
  try {
    if (!(await crypto.subtle.verify("HMAC", k, raw(sig), enc.encode(`${use}.${body}`)))) return null;
    const v = JSON.parse(new TextDecoder().decode(raw(body))) as T;
    return v.exp > Date.now() ? v : null;
  } catch { return null; } // not base64: somebody wrote the cookie by hand
}

const NAME = (n: string) => `__Host-tp-${n}`;
export const cookie = (n: string, v: string, seconds: number) => `${NAME(n)}=${v}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;
export const clearCookie = (n: string) => cookie(n, "", 0);
export const readCookie = (r: Request, n: string) => r.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(NAME(n) + "="))?.slice(NAME(n).length + 1) ?? null;
