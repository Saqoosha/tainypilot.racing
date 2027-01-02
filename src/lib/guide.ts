// Leads somebody who measures for the first time through a flight, one step at a time. While it is on, the page only shows what the step needs (classes `guided` and `step1` to `step4`).
export interface Now { /** Three laps in a row are marked. */ full: boolean; laps: number; /** Marks that are only roughly right. */ rough: number; /** "Line up the laps" has been pressed. */ aligned: boolean }
const KEEP = "tp-guide";
export function guide(root: HTMLElement, T: Record<string, any>) {
  const $ = (id: string) => document.getElementById(id) as HTMLButtonElement;
  let step = 0, pairs = false, can = false, now: Now = { full: false, laps: 0, rough: 0, aligned: false };
  const wanted = () => { try { return localStorage.getItem(KEEP) !== "off"; } catch { return true; } }, want = (on: boolean) => { try { localStorage.setItem(KEEP, on ? "on" : "off"); } catch { /* no storage: it comes again next time */ } };
  function draw() {
    const on = step > 0; $("guide").hidden = !on; root.classList.toggle("guided", on); for (const n of [1, 2, 3, 4]) root.classList.toggle("step" + n, step === n); $("gshow").hidden = on || !can; if (!on) return;
    const left = step === 3 && now.aligned, [title, text, next] = T.guide[left ? 4 : step - 1] as [string, string, string], first = pairs ? 1 : 2;
    $("gstep").textContent = T.guideStep.replace("{n}", String(step - first + 1)).replace("{of}", String(5 - first)); $("gtitle").textContent = title; $("gtext").textContent = text.replace("{n}", String(now.laps));
    $("gnext").textContent = next; $("gnext").hidden = step === 3 && !left; $("gnext").disabled = step === 2 && !now.full; $("gback").hidden = step <= first; $("gai").hidden = step !== first || $("aibox").hidden;
  }
  const to = (n: number) => { const on = step > 0; step = n; draw(); if (on && n) $("player").scrollIntoView({ block: "start" }); };
  $("gnext").onclick = () => { if (step === 3) $("looked").click(); else if (step === 4) { $("sendform").scrollIntoView({ block: "center" }); } else to(step === 2 && !now.rough ? 4 : step + 1); };
  $("gback").onclick = () => to(step === 4 && !now.rough ? 2 : step - 1);
  // The easiest way for somebody who has an AI at hand.
  $("gai").onclick = async () => { await ($("aicopy").onclick as unknown as () => Promise<void>)(); $("gtext").textContent = $("aisay").textContent === T.uncopied ? T.aiByHand : T.aiNow; };
  $("ghide").onclick = () => { want(false); to(0); };
  $("gshow").onclick = () => { want(true); to(pairs && !now.laps ? 1 : 2); $("work").scrollIntoView({ block: "start" }); };
  return {
    /** A flight is open that this person may measure. `both`: its two videos stand side by side. */
    begin(both: boolean) { can = true; pairs = both; step = wanted() ? (both ? 1 : 2) : 0; draw(); if (step) $("player").scrollIntoView({ block: "start" }); },
    end() { can = false; to(0); },
    linked() { if (step === 1) to(2); },
    update(n: Now) { now = n; if (step === 3 && !n.rough && n.laps) step = 4; if (step === 4 && n.rough) step = 3; draw(); },
  };
}
