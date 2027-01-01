export type Lang = "en" | "ja";
/** Both languages stand side by side in the views: L("English", "日本語"). */
export const pick = (lang: Lang) => <T,>(en: T, ja: T): T => (lang === "ja" ? ja : en);
/** Path of a page in a language: "/" and "/time-attack/" are English, "/ja/..." is Japanese. */
export const path = (lang: Lang, p: string) => (lang === "ja" ? "/ja" + p : p);
export const day = (lang: Lang, d: string) =>
  new Date(d + "T00:00:00Z").toLocaleDateString(lang === "ja" ? "ja-JP" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export const LINKS = {
  discord: "https://discord.gg/s2NaAqn3Dh",
  /** An invite that opens #time-attack-chat, also for people who are members already. */
  chat: "https://discord.gg/GESHughtfF",
  author: "https://saqoo.sh",
  authorX: "https://x.com/Saqoosha",
  authorInstagram: "https://www.instagram.com/saqoosha/",
  film: "zEC9wYqgUk4",
  making: "CVoQGC12ldE",
  racegow: "https://www.racegow.com/home",
  racegowTracks: "https://www.racegow.com/tracks",
  racegowConcept: "https://docs.google.com/document/d/1gVuj5Sy9m8SGn5isr9FQF6-FF4EzGyM9rJYqjwrTwJM/preview",
  racegowRules: "https://docs.google.com/document/d/16ib_NF-k4bQZlHipQ_DtycPLboodA9TFNLXR6_CBQfQ/preview",
  racegowPvc: "https://www.youtube.com/watch?v=JhuBvq-cU1g",
  fittings: "https://webleedfpv.com/products/sch40-pvc-gate-fittings-3-4",
  spears: "https://www.spearsmfg.com/super_sourcebook/SSB-1%20Part%202%20Technical%20Information%20Catalog/003%20PVC%20White%20Schedule%2040%20Fittings%2C%20Unions%2C%20Saddles.pdf",
  source: "https://github.com/Saqoosha/tainypilot.racing",
  ghostline: "https://github.com/Saqoosha/ghostline",
  filament: "https://us.store.bambulab.com/products/pla-basic-filament",
  cc0: "https://creativecommons.org/publicdomain/zero/1.0/",
};
