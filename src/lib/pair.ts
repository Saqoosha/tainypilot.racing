// The view from outside beside the drone's own picture, and both moving together from a moment that a person has set in both.
export interface Pair { /** The DVR shows this moment (its own seconds). */ show(t: number): void; play(t: number, speed: number): void; stop(t: number): void; /** Another flight: side by side and the link are gone. */ reset(on: boolean): void }
/** `now`: the time of the DVR frame on screen. `pause`: stops the DVR. `lead`: shows another moment of it. */
export function pair(root: HTMLElement, T: Record<string, string>, now: () => number | null, pause: () => void, lead: (t: number) => void, changed: (side: boolean) => void): Pair {
  const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E, out = $<HTMLVideoElement>("outvideo"), home = out.parentElement!, bar = $<HTMLInputElement>("outseek"), before = out.nextSibling;
  let side = false, off: number | null = null, want: number | null = null, running = false, pace = 1;
  const clamp = (t: number) => Math.max(0, Math.min(t, (out.duration || Infinity) - 0.001));
  /** One seek after the other: a large video cannot follow every frame, but it always ends at the last one asked for. */
  const seek = (t: number) => { want = clamp(t); if (!out.seeking && out.readyState) { const w = want; want = null; if (Math.abs(out.currentTime - w) > 1e-4) out.currentTime = w; } };
  out.addEventListener("seeked", () => { if (want !== null) seek(want); });
  const draw = () => {
    root.classList.toggle("sidebyside", side); $("pairbar").hidden = $("outbar").hidden = !side; $("pairup").setAttribute("aria-pressed", String(side)); out.controls = !side; if (side) $("slot").append(out); else home.insertBefore(out, before);
    $("link").setAttribute("aria-pressed", String(off !== null)); $("link").textContent = off === null ? T.link : T.unlink; $("linksay").textContent = off === null ? T.linkHow : T.linked; $("pairbar").classList.toggle("linked", off !== null); if (off === null) $("pairbar").classList.remove("edit"); $("pairedit").hidden = off === null; changed(side); at();
  };
  const at = () => { const t = out.currentTime || 0; $("outsec").textContent = `${t.toFixed(2)} s`; bar.max = String(out.duration || 0); if (want === null) bar.value = String(t); };
  for (const e of ["timeupdate", "seeked", "durationchange"]) out.addEventListener(e, at);
  // Safari shows nothing before the first seek, and the person has to see something to line up.
  out.addEventListener("loadedmetadata", () => { if (!out.currentTime) seek(0.001); });
  /** The person moves the outside video: alone before the link, both after it. */
  const move = (t: number) => { pause(); out.pause(); if (off !== null) lead(clamp(t) - off); else seek(t); };
  bar.oninput = () => move(+bar.value);
  // As on the drone's picture: ten pixels are a sixtieth of a second.
  out.addEventListener("wheel", (e) => { if (!side || e.ctrlKey || e.metaKey) return; e.preventDefault(); const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode ? 30 : 1); if (off !== null) { const t = now(); if (t !== null) lead(t + d / 600); } else move((want ?? out.currentTime) + d / 600); }, { passive: false });
  $("pairup").onclick = () => { side = !side; out.pause(); if (!side) off = null; draw(); };
  $("pairedit").onclick = () => { $("pairedit").setAttribute("aria-expanded", String($("pairbar").classList.toggle("edit"))); };
  // On a slow line the video may still be on its way to where the person has put it: `want` counts then.
  $("link").onclick = () => { const t = now(); pause(); out.pause(); off = off === null && t !== null ? (want ?? out.currentTime) - t : null; draw(); };
  // Before the link these move the outside video to the same moment; afterwards they correct the link.
  for (const b of root.querySelectorAll<HTMLButtonElement>("[data-out]")) b.onclick = () => { pause(); out.pause(); const d = +b.dataset.out!; if (off !== null) off += d; seek((want ?? out.currentTime) + d); };
  return {
    show(t) {
      if (off === null) return; if (!running) return seek(t + off);
      // A video starts late, on a phone by more than a tenth of a second. It catches up by playing a little faster or slower; a jump would stutter.
      const late = t + off - out.currentTime; if (out.seeking || out.paused) return;
      if (Math.abs(late) > 1) out.currentTime = clamp(t + off); else out.playbackRate = Math.max(0.0625, pace * (1 + Math.max(-0.5, Math.min(0.5, 3 * late))));
    },
    play(t, speed) { if (off === null) return; running = true; pace = speed; out.currentTime = clamp(t + off); out.playbackRate = Math.max(0.0625, speed); out.play().catch(() => { running = false; }); },
    stop(t) { if (!running) return; running = false; out.pause(); if (off !== null) seek(t + off); },
    // A flight with both videos starts side by side, except where they would be too small.
    reset(on) { side = on && matchMedia("(min-width: 40.01rem)").matches; off = want = null; running = false; draw(); $("pairup").hidden = !on; },
  };
}
