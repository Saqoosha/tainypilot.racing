// The answers about the drone that can be picked on the submit page. The English text is what is stored and posted; pages show it in their own language.
export type Pair = [en: string, ja: string];
export const PICKS: Record<"computer" | "sensors" | "knows", Pair[]> = {
  computer: [["On the drone", "機体の上"], ["On a computer on the ground", "地上の PC"]],
  sensors: [["The drone's camera", "機体のカメラ"], ["Gyro and accelerometer", "ジャイロと加速度センサー"], ["Distance or optical flow sensor", "距離センサー、オプティカルフロー"], ["Cameras or trackers in the room", "部屋に置いたカメラやトラッカー"]],
  knows: [["Map of the room", "部屋の地図"], ["Place of the obstacles", "障害物の位置"], ["Nothing", "なし"]],
};
const ALL = new Map(Object.values(PICKS).flat());

/** One text out of the picked answers and the free one. */
export const join = (picked: string[], note: string) => [...picked, note.replace(/;/g, ",").trim()].filter(Boolean).join("; ");

/** The other way round: which answers were picked, and the rest as the free text. */
export function split(text: string, of: Pair[]) {
  const all = text.split("; "), known = new Set(of.map(([en]) => en));
  return { picked: all.filter((t) => known.has(t)), note: all.filter((t) => !known.has(t)).join(", ") };
}

/** A stored text in the language of the page. What somebody typed stays as it is. */
export function inLanguage(text: string, lang = document.documentElement.lang) {
  if (lang !== "ja") return text;
  return text.split("; ").map((t) => ALL.get(t) ?? t).join("、");
}
