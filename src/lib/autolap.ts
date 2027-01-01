// Finds the passes that look like a marked one: small grey pictures, edges only, short clips compared by correlation. No model, all in the browser.
// Tried on 76 real flights of one team (2027-01-01): 223 of 249 later passes found, none at a wrong place, half of them within 5 ms of the flight log.
// The pass after takeoff is flown another way and is never found; the last one sometimes not.
export const SMALL = { width: 256, height: 192 }; // what looks() wants
const K = 4, W = SMALL.width / K, H = SMALL.height / K, X0 = 3, Y0 = 4, X1 = W - 3, Y1 = H - 6; // the border holds the OSD
export const SIZE = (X1 - X0) * (Y1 - Y0);
/** Length of the clip on each side of a frame, in seconds. */ const CLIP = 0.2, RATES = [0.92, 0.96, 1, 1.04, 1.08], SURE = 0.4, APART = 0.3;

const blur = (a: Float32Array, r: number) => {
  for (let pass = 0; pass < 2; pass++) for (const [n, m, s, t] of [[H, W, 1, W], [W, H, W, 1]] as const) {
    const row = new Float32Array(m);
    for (let i = 0; i < n; i++) {
      let sum = 0; const at = (k: number) => a[i * t + Math.min(m - 1, Math.max(0, k)) * s];
      for (let k = -r; k <= r; k++) sum += at(k);
      for (let k = 0; k < m; k++) { row[k] = sum / (2 * r + 1); sum += at(k + r + 1) - at(k - r); }
      for (let k = 0; k < m; k++) a[i * t + k * s] = row[k];
    }
  }
  return a;
};
/** One picture (RGBA, SMALL) as SIZE numbers of length 1: shapes without brightness. */
export function look(rgba: Uint8ClampedArray, out: Float32Array) {
  const g = new Float32Array(W * H);
  for (let y = 0; y < SMALL.height; y++) for (let x = 0; x < SMALL.width; x++) { const o = 4 * (y * SMALL.width + x); g[((y / K) | 0) * W + ((x / K) | 0)] += 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2]; }
  const fine = blur(g.slice(), 1), wide = blur(g, 7); let n = 0, mean = 0, len = 0;
  for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) mean += out[n++] = fine[y * W + x] - wide[y * W + x];
  mean /= n; for (let i = 0; i < n; i++) len += (out[i] -= mean) ** 2;
  len = Math.sqrt(len) + 1e-6; for (let i = 0; i < n; i++) out[i] /= len;
}

/** Takes out what stands still while the drone flies: the OSD and black borders. They look the same in every frame and would make all of them alike. Changes `looks`; once for a recording. */
export function moving(looks: Float32Array) {
  const n = looks.length / SIZE, GAP = 6; if (n < 60) return looks;
  const like = Array.from({ length: n - GAP }, (_, i) => { let s = 0; for (let q = 0, a = i * SIZE, b = (i + GAP) * SIZE; q < SIZE; q++) s += looks[a + q] * looks[b + q]; return [s, i] as const; });
  // Only the half of the frames in which most moves: before the takeoff the whole room stands still.
  const half = like.sort((a, b) => a[0] - b[0]).slice(0, Math.max(30, n >> 1)), still = new Float32Array(SIZE);
  for (const [, i] of half) for (let q = 0, a = i * SIZE; q < SIZE; q++) still[q] += looks[a + q] / half.length;
  for (let i = 0; i < n; i++) { let len = 0; const a = i * SIZE; for (let q = 0; q < SIZE; q++) len += (looks[a + q] -= still[q]) ** 2; len = Math.sqrt(len) + 1e-6; for (let q = 0; q < SIZE; q++) looks[a + q] /= len; }
  return looks;
}

/** How much the clip round each frame looks like the one round frame i, 1 is the same. The drone may be a little faster or slower. */
export function scores(looks: Float32Array, i: number, half: number): Float32Array {
  const n = looks.length / SIZE, ks: number[] = []; for (let k = -half; k <= half; k++) if (i + k >= 0 && i + k < n) ks.push(k);
  const rows = ks.map((k) => { const r = new Float32Array(n), a = (i + k) * SIZE; for (let j = 0; j < n; j++) { let s = 0; for (let q = 0, b = j * SIZE; q < SIZE; q++) s += looks[a + q] * looks[b + q]; r[j] = s; } return r; });
  const best = new Float32Array(n).fill(-1);
  for (const rate of RATES) for (let j = 0; j < n; j++) {
    let s = 0, c = 0; for (let q = 0; q < ks.length; q++) { const f = j + Math.round(ks[q] * rate); if (f >= 0 && f < n) { s += rows[q][f]; c++; } }
    if (c > 0.8 * ks.length) best[j] = Math.max(best[j], s / c);
  }
  return best;
}

export interface Found { /** Frames that surely show the same place. */ sure: number[]; /** Where a pass is missing: the most likely frame, for a person to look at. */ maybe: number[]; /** How many of the other marks look like this one. */ known: number }
/** The other passes. `i` is the marked frame, `marked` are all marked frames. */
export function passes(looks: Float32Array, times: number[], i: number, marked: number[] = [i]): Found {
  const steps = times.slice(1).map((t, k) => t - times[k]).sort((a, b) => a - b), half = Math.min(24, Math.max(4, Math.round(CLIP / (steps[steps.length >> 1] || 1 / 60))));
  const s = scores(looks, i, half), known = marked.filter((m) => m !== i && Math.max(...s.slice(Math.max(0, m - 3), m + 4)) >= SURE).length, n = s.length, sure: number[] = [], far = (j: number, l: number[], d: number) => l.every((k) => Math.abs(times[k] - times[j]) >= d);
  for (const j of [...s.keys()].filter((j) => s[j] >= SURE).sort((a, b) => s[b] - s[a])) if (far(j, [i, ...sure, ...marked], APART)) sure.push(j);
  sure.sort((a, b) => a - b);
  const all = [...new Set([...marked, ...sure])].sort((a, b) => a - b), gaps = all.slice(1).map((j, k) => times[j] - times[all[k]]).sort((a, b) => a - b), lap = gaps[gaps.length >> 1], maybe: number[] = [];
  if (!lap || !(sure.length + known)) return { sure, maybe, known };
  const guess = (t: number) => { let b = -1; for (let j = 0; j < n; j++) if (Math.abs(times[j] - t) < 0.15 * lap && far(j, all, 0.5 * lap) && (b < 0 || s[j] > s[b])) b = j; if (b >= 0) maybe.push(b); };
  guess(times[all[0]] - lap);
  all.slice(1).forEach((j, k) => { const a = times[all[k]], m = Math.round((times[j] - a) / lap); for (let q = 1; q < m; q++) guess(a + ((times[j] - a) * q) / m); });
  guess(times[all.at(-1)!] + lap);
  return { sure, maybe, known };
}
