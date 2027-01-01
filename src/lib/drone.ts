// What a drone is made of. Every part may be left out. Used by the form, the Worker, the program for agents and the pages.
export interface Part { key: string; en: string; ja: string; eg: string; /** A number with this unit, within these limits. */ unit?: string; min?: number; max?: number }
export const PARTS: Part[] = [
  { key: "weight_g", en: "Total weight with battery", ja: "全備重量(バッテリー込み)", eg: "24.9", unit: "g", min: 1, max: 25000 },
  { key: "size_mm", en: "Size, motor to motor diagonally", ja: "大きさ(対角のモーター間)", eg: "65", unit: "mm", min: 20, max: 2000 },
  { key: "motors", en: "Motors", ja: "モーター", eg: "0702, 27000 KV" },
  { key: "props", en: "Propellers", ja: "プロペラ", eg: "31 mm, 3 blades" },
  { key: "battery", en: "Battery", ja: "バッテリー", eg: "1S 300 mAh LiHV" },
  { key: "fc", en: "Flight controller and firmware", ja: "FC とファームウェア", eg: "Matrix 1S, Betaflight 4.5.2" },
  { key: "video", en: "Camera and video link", ja: "カメラと映像伝送", eg: "C03, analog 5.8 GHz 25 mW" },
  { key: "radio", en: "Radio link", ja: "無線", eg: "ExpressLRS 2.4 GHz, 500 Hz" },
];
export type Parts = Record<string, string | number>;
export const TEXT_MAX = 100;
export class BadParts extends Error {}
/** What was sent, checked. Empty fields are left out; null when nothing is left. */
export function readParts(v: unknown): Parts | null {
  if (v == null) return null;
  if (typeof v !== "object" || Array.isArray(v)) throw new BadParts("parts: an object");
  const out: Parts = {}, b = v as Record<string, unknown>, strange = Object.keys(b).filter((k) => !PARTS.some((p) => p.key === k));
  if (strange.length) throw new BadParts(`parts: unknown ${strange.join(", ")}. Known: ${PARTS.map((p) => p.key).join(", ")}`);
  for (const p of PARTS) {
    const x = b[p.key]; if (x == null || x === "") continue;
    if (p.unit) { const n = Number(x); if (!(n >= p.min! && n <= p.max!)) throw new BadParts(`parts, ${p.key}: a number in ${p.unit} from ${p.min} to ${p.max}`); out[p.key] = Math.round(n * 100) / 100; continue; }
    const t = typeof x === "string" ? x.replace(/\s+/g, " ").trim() : ""; if (!t || t.length > TEXT_MAX) throw new BadParts(`parts, ${p.key}: a text with at most ${TEXT_MAX} characters`);
    out[p.key] = t;
  }
  return Object.keys(out).length ? out : null;
}
/** Name and value of each part in the language of the page. */
export const partRows = (v: Parts | null | undefined, lang = document.documentElement.lang): [string, string][] => PARTS.filter((p) => v?.[p.key] != null).map((p) => [lang === "ja" ? p.ja : p.en, `${v![p.key]}${p.unit ? ` ${p.unit}` : ""}`]);
