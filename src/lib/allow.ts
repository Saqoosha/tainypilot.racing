// The box in which a person allows a program to work for them (?allow=CODE), see components/Allow.astro. `entry`: the flight it may measure; without it, it may upload.
export function allowing(T: { allowed: string; refused: string }, say: (t: string) => void, errorText: (code: string) => string, entry?: string) {
  const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E, code = new URL(location.href).searchParams.get("allow"), yes = $<HTMLButtonElement>("allow-yes");
  const close = () => { $("allow").hidden = true; const u = new URL(location.href); u.searchParams.delete("allow"); history.replaceState(null, "", u); };
  $("allow-code").textContent = code ?? ""; $("allow-no").onclick = () => { close(); say(T.refused); };
  yes.onclick = async () => {
    yes.disabled = true; let error = "other";
    try {
      const r = await fetch(`/api/device/${encodeURIComponent(code!)}`, { method: "POST", body: JSON.stringify({ entry }) });
      error = r.ok ? "" : ((await r.json().catch(() => ({}))).error ?? "other");
    } catch (e) { console.error(e); }
    yes.disabled = false; if (error !== "other" && error !== "discord") close(); say(error ? errorText(error) : T.allowed);
  };
  return { code, show: () => { $("allow").hidden = !code; } };
}
