// Draws a course as a list of 2D shapes, seen from any side. Runs at build time (still SVG) and in the browser (canvas).
// Units: metres. x to the right, y away from the start side, z up. The origin is under the middle of the obstacle, at the height of its lowest pipe (legs are not drawn).
export type V = [number, number, number];
/** Kinds of obstacles. A new kind needs one case in outlines() and nothing else. */
export type Thing =
  | { kind: "pipe"; a: V; b: V }
  | { kind: "ring"; center: V; normal: V; radius: number }
  | { kind: "panel"; outer: V[]; hole: V[] };
/** The outline of an opening: corners, or a circle for a ring. */
export type Opening = { id: string; name: string; color: string; used: boolean } & ({ corners: V[] } | { center: V; normal: V; radius: number });
export interface Geometry { floor: number; objects: Thing[]; openings: Opening[]; path: V[]; passes: { o: string; at: number }[]; start: string }
export interface View { az: number; el: number }
export const HOME: View = { az: 0.44, el: 0.4 };
export const TOP: View = { az: 0, el: 1.5 };
export const COLORS: Record<string, string> = { red: "#e8352b", yellow: "#ffd21f", cyan: "#22a9e0", green: "#22b07d", lime: "#c8f03c", grey: "#c9c6bd" };
const PIPE = "#8d8a82", JOINT = "#d61f8f", INK = "#1d1d1f", RED = "#e8352b", CARD = "#fbfaf6", PALE = "#b9b5ab";

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const lerp = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
export const circle = (c: V, normal: V, r: number, n = 40): V[] => {
  const w = unit(normal), u = unit(cross(Math.abs(w[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], w)), v = cross(w, u);
  return Array.from({ length: n }, (_, i) => {
    const t = (2 * Math.PI * i) / n, p = Math.cos(t) * r, q = Math.sin(t) * r;
    return [c[0] + u[0] * p + v[0] * q, c[1] + u[1] * p + v[1] * q, c[2] + u[2] * p + v[2] * q] as V;
  });
};
export const outline = (o: Opening | { corners: V[] }): V[] => ("corners" in o ? o.corners : circle(o.center, o.normal, o.radius));
const middle = (ps: V[]): V => lerp([0, 0, 0], ps.reduce((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]] as V, [0, 0, 0] as V), 1 / ps.length);
const closed = (ps: V[]): [V, V][] => ps.map((p, i) => [p, ps[(i + 1) % ps.length]]);

type Shape = { d: number } & (
  | { k: "line"; a: number[]; b: number[]; w: number; c: string; halo: number }
  | { k: "poly"; p: number[][]; c: string; o: number; even?: number[][] }
  | { k: "ball"; x: number; y: number; r: number; c: string }
);
export interface Label { id: string; x: number; y: number; w: number; bg: string; fg: string; edge: string; text: string }
export interface Scene { shapes: Shape[]; labels: Label[]; note?: { x: number; y: number; text: string } }

const SUB = 3;
/** The path as fine steps. Its index is SUB times the index in the data. */
export function fine(path: V[]): V[] {
  const n = path.length, out: V[] = [], g = (i: number) => path[(i + n) % n];
  for (let i = 0; i < n; i++)
    for (let s = 0; s < SUB; s++) {
      const t = s / SUB, [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)];
      out.push([0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)) as V);
    }
  return out;
}

/** track: a path that was really flown. Then the planned one is only drawn pale. */
export function prepare(geo: Geometry, track?: V[]) {
  const line = fine(geo.path), pipes: [V, V][] = [], fills: { outer: V[]; hole: V[] }[] = [], ends = new Map<string, V>();
  for (const t of geo.objects) {
    if (t.kind === "pipe") { pipes.push([t.a, t.b]); for (const p of [t.a, t.b]) ends.set(p.join(), p); }
    else if (t.kind === "ring") pipes.push(...closed(circle(t.center, t.normal, t.radius)));
    else { fills.push(t); pipes.push(...closed(t.outer), ...closed(t.hole)); }
  }
  // The figure turns round the middle of the obstacle, not of the path. That point stays in the middle of the frame.
  const solid = pipes.flat(), all = [...solid, ...line, [0, -geo.floor - 0.1, 0] as V], lo = [0, 1, 2].map((k) => Math.min(...solid.map((p) => p[k]))), hi = [0, 1, 2].map((k) => Math.max(...solid.map((p) => p[k])));
  const center: V = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  const reach = (ps: V[]) => ps.reduce((m, p) => Math.max(m, Math.hypot(...sub(p, center))), 0), plan = reach(all), radius = Math.min(Math.max(plan, reach(track ?? [])), 3 * plan);
  const len = [0]; for (let i = 1; i <= line.length; i++) len.push(len[i - 1] + Math.hypot(...sub(line[i % line.length], line[i - 1])));
  return { geo, track, line, pipes, fills, joints: [...ends.values()], center, radius, len, passes: geo.passes.map((p) => p.at * SUB) };
}
export type Ready = ReturnType<typeof prepare>;

/** size: width and height of the picture. at: how far the lap has come, as an index into the fine path. No value shows the whole lap. lit: the opening to light up. drone: where the drone is, as an index into the track. */
export function scene(r: Ready, v: View, size: number, o: { at?: number; lit?: string; drone?: number } = {}): Scene {
  const right: V = [Math.cos(v.az), -Math.sin(v.az), 0];
  const up: V = [Math.sin(v.az) * Math.sin(v.el), Math.cos(v.az) * Math.sin(v.el), Math.cos(v.el)];
  const eye: V = [-Math.sin(v.az) * Math.cos(v.el), -Math.cos(v.az) * Math.cos(v.el), Math.sin(v.el)];
  const far = r.radius * 5, k = (size * 0.47) / r.radius, u = size / 600;
  const P = (p: V) => { const q = sub(p, r.center), d = dot(q, eye), s = (k * far) / (far - d); return [size / 2 + dot(q, right) * s, size / 2 - dot(q, up) * s, d, s / k]; };
  const shapes: Shape[] = [], { geo, line } = r, N = line.length;
  const seg = (a: V, b: V, n: number, w: number, c: string, halo: number, lift = 0) => {
    for (let i = 0; i < n; i++) {
      const p = P(lerp(a, b, i / n)), q = P(lerp(a, b, (i + 1) / n)), s = (p[3] + q[3]) / 2;
      shapes.push({ k: "line", a: p, b: q, w: w * u * s, c, halo: halo * u, d: (p[2] + q[2]) / 2 + lift });
    }
  };
  const F = geo.floor, G = 0.25, back = -1e3;
  for (let g = -Math.floor(F / G) * G; g <= F + 1e-6; g += G) {
    seg([g, -F, 0], [g, F, 0], 1, 1, "#d6d2c8", 0, back); seg([-F, g, 0], [F, g, 0], 1, 1, "#d6d2c8", 0, back);
  }
  for (const op of geo.openings) if (op.id === o.lit) { const p = outline(op).map(P); shapes.push({ k: "poly", p, c: COLORS[op.color], o: 0.5, d: back / 2 }); }
  for (const f of r.fills) shapes.push({ k: "poly", p: f.outer.map(P), even: f.hole.map(P), c: PIPE, o: 0.55, d: P(middle(f.outer))[2] });
  for (const [a, b] of r.pipes) seg(a, b, Math.max(1, Math.round(Math.hypot(...sub(a, b)) / 0.045)), 9, PIPE, 3);
  for (const p of r.joints) { const q = P(p); shapes.push({ k: "ball", x: q[0], y: q[1], r: 9.5 * u * q[3], c: JOINT, d: q[2] + 0.03 }); }
  const at = r.track ? 0 : o.at ?? N;
  // A lap may fly the same curve twice. What is still to come then lies behind what was flown, or it shines through in places.
  for (let i = 0; i < N; i++) { const done = i < at; seg(line[i], line[(i + 1) % N], 1, done ? 5 : 2.5, o.at === undefined && !r.track ? INK : done ? RED : PALE, done ? 4 : 2, done ? 0.004 : o.at === undefined && !r.track ? 0 : -0.05); }
  r.track?.forEach((p, i, t) => { if (i) seg(t[i - 1], p, 1, 3.5, RED, 2, 0.004); });
  if (r.track && o.drone !== undefined) { const q = P(r.track[o.drone]); shapes.push({ k: "ball", x: q[0], y: q[1], r: 11 * u * q[3], c: INK, d: q[2] + 0.05 }); }
  // Arrows for the direction, one between each two passes. While a lap is played, the drone itself shows it.
  const arrow = (i: number, c: string, m: number) => {
    const a = line[(Math.floor(i) - 1 + N) % N], b = line[(Math.floor(i) + 1) % N], w = lerp(line[Math.floor(i) % N], line[(Math.floor(i) + 1) % N], i % 1), t = unit(sub(b, a));
    const n = unit(cross(t, eye)), L = 0.042 * m, tip: V = [w[0] + t[0] * L, w[1] + t[1] * L, w[2] + t[2] * L], tail: V = [w[0] - t[0] * L, w[1] - t[1] * L, w[2] - t[2] * L], B = L * 0.8;
    shapes.push({ k: "poly", p: [tip, [tail[0] + n[0] * B, tail[1] + n[1] * B, tail[2] + n[2] * B] as V, [tail[0] - n[0] * B, tail[1] - n[1] * B, tail[2] - n[2] * B] as V].map(P), c, o: 1, d: P(w)[2] + 0.02 });
  };
  if (!r.track) r.passes.forEach((p, i) => { const q = r.passes[i + 1] ?? N, m = (p + q) / 2; if (r.len[q] - r.len[p] < 0.8) return; if (o.at === undefined) arrow(m, RED, 1); else if (m > at && !line.slice(0, Math.floor(at)).some((w) => Math.hypot(...sub(w, line[Math.floor(m) % N])) < 0.06)) arrow(m, PALE, 0.8); });
  if (o.at !== undefined) arrow(Math.min(at, N - 0.01), INK, 1.35);
  shapes.sort((a, b) => a.d - b.d);
  const labels = geo.openings.map((op) => {
    const ps = outline(op), m = middle(ps), n = unit(cross(sub(ps[1], ps[0]), sub(ps[2], ps[0]))), s = dot(n, sub(m, r.center)) < 0 ? -1 : 1, off = 0.05 * s;
    const q = P([m[0] + n[0] * off, m[1] + n[1] * off, m[2] + n[2] * off]), lit = op.id === o.lit;
    return { d: q[2] + (lit ? 9 : 0), l: { id: op.id, x: q[0], y: q[1], w: (lit ? 50 : op.used ? 36 : 26) * u * q[3], bg: op.used ? COLORS[op.color] : CARD, fg: op.used ? INK : "#69665e", edge: op.used ? INK : PALE, text: op.id } };
  }).sort((a, b) => a.d - b.d).map((x) => x.l);
  const q = P([0, -geo.floor - 0.1, 0]);
  return { shapes, labels, note: { x: q[0], y: q[1], text: geo.start } };
}

const f1 = (n: number) => n.toFixed(1), pts = (p: number[][]) => "M" + p.map((q) => f1(q[0]) + " " + f1(q[1])).join("L") + "Z";
export function toSvg(s: Scene, size: number): string {
  const u = size / 600;
  return s.shapes.map((h) =>
    h.k === "line" ? (h.halo ? `<path d="M${f1(h.a[0])} ${f1(h.a[1])}L${f1(h.b[0])} ${f1(h.b[1])}" stroke="${CARD}" stroke-width="${f1(h.w + h.halo)}"/>` : "") + `<path d="M${f1(h.a[0])} ${f1(h.a[1])}L${f1(h.b[0])} ${f1(h.b[1])}" stroke="${h.c}" stroke-width="${f1(h.w)}" stroke-linecap="round"/>`
    : h.k === "ball" ? `<circle cx="${f1(h.x)}" cy="${f1(h.y)}" r="${f1(h.r)}" fill="${h.c}"/>`
    : `<path d="${pts(h.p)}${h.even ? pts(h.even) : ""}" fill="${h.c}" fill-opacity="${h.o}" fill-rule="evenodd"/>`).join("")
    + (s.note ? `<text x="${f1(s.note.x)}" y="${f1(s.note.y + 20 * u)}" class="fnote" font-size="${15 * u}">${s.note.text}</text>` : "")
    + s.labels.map((l) => `<rect x="${f1(l.x - l.w / 2)}" y="${f1(l.y - l.w / 2)}" width="${f1(l.w)}" height="${f1(l.w)}" fill="${l.bg}" stroke="${l.edge}" stroke-width="${2 * u}"/><text x="${f1(l.x)}" y="${f1(l.y + l.w * 0.26)}" class="flet" font-size="${f1(l.w * 0.72)}" fill="${l.fg}">${l.text}</text>`).join("");
}
export function toCanvas(c: CanvasRenderingContext2D, s: Scene, size: number, fonts: { body: string; mono: string }) {
  const u = size / 600, poly = (p: number[][]) => { p.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.closePath(); };
  c.clearRect(0, 0, size, size);
  for (const h of s.shapes) {
    c.beginPath();
    if (h.k === "line") {
      c.moveTo(h.a[0], h.a[1]); c.lineTo(h.b[0], h.b[1]);
      if (h.halo) { c.lineCap = "butt"; c.strokeStyle = CARD; c.lineWidth = h.w + h.halo; c.stroke(); }
      c.lineCap = "round"; c.strokeStyle = h.c; c.lineWidth = h.w; c.stroke();
    } else if (h.k === "ball") { c.arc(h.x, h.y, h.r, 0, 7); c.fillStyle = h.c; c.fill(); }
    else { poly(h.p); if (h.even) poly(h.even); c.globalAlpha = h.o; c.fillStyle = h.c; c.fill("evenodd"); c.globalAlpha = 1; }
  }
  c.textAlign = "center";
  if (s.note) { c.font = `400 ${15 * u}px ${fonts.mono}`; c.fillStyle = "#69665e"; c.fillText(s.note.text, s.note.x, s.note.y + 20 * u); }
  for (const l of s.labels) {
    c.fillStyle = l.bg; c.strokeStyle = l.edge; c.lineWidth = 2 * u; c.fillRect(l.x - l.w / 2, l.y - l.w / 2, l.w, l.w); c.strokeRect(l.x - l.w / 2, l.y - l.w / 2, l.w, l.w);
    c.font = `900 ${l.w * 0.72}px ${fonts.body}`; c.fillStyle = l.fg; c.fillText(l.text, l.x, l.y + l.w * 0.26);
  }
}
