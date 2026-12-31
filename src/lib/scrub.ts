// Takes the place, the device and everything else that is not picture or sound out of a video, before it leaves the browser.
// Nothing is encoded or moved: the bytes are overwritten with zeros where they are, so pictures and time stamps stay exactly as recorded.
type Range = [from: number, to: number];
export class Unclean extends Error {}

const TOP = new Set(["ftyp", "styp", "moov", "moof", "mdat", "mfra", "sidx", "ssix", "prft", "pdin", "free", "skip", "wide"]);
const TAGS = new Set(["udta", "meta", "uuid"]), FREE = [0x66, 0x72, 0x65, 0x65];
const bytes = async (b: Blob, from: number, to: number) => new Uint8Array(await b.slice(from, to).arrayBuffer());
const view = (u: Uint8Array) => new DataView(u.buffer, u.byteOffset, u.byteLength);
const name = (u: Uint8Array, at: number) => String.fromCharCode(...u.subarray(at, at + 4));

type Patch = [at: number, put: Uint8Array<ArrayBuffer> | number]; // new bytes, or that many zeros
/** The same file with new bytes in some places. A blob made of slices costs no memory. */
function patched(file: Blob, patches: Patch[], end: number): Blob {
  const parts: BlobPart[] = [], MB = 1 << 20, zero = new Blob([new Uint8Array(MB)]); let at = 0;
  for (const [from, put] of patches.sort((x, y) => x[0] - y[0])) {
    const n = typeof put === "number" ? put : put.length;
    if (from < at || from + n > end) throw new Unclean("overlap");
    if (from > at) parts.push(file.slice(at, from));
    if (typeof put !== "number") parts.push(put); else for (let k = n; k > 0; k -= MB) parts.push(k >= MB ? zero : zero.slice(0, k));
    at = from + n;
  }
  if (at < end) parts.push(file.slice(at, end));
  return new Blob(parts, { type: file.type });
}

// ---- MP4 and MOV

interface Box { type: string; at: number; body: number; end: number }
function* boxes(u: Uint8Array, from: number, to: number): Generator<Box> {
  const v = view(u);
  for (let at = from; at + 8 <= to; ) {
    let size = v.getUint32(at), body = at + 8;
    if (size === 1) { size = Number(v.getBigUint64(at + 8)); body = at + 16; } else if (size === 0) size = to - at;
    if (size < body - at || at + size > to) { if (to - at <= 8) return; throw new Unclean("box"); }
    yield { type: name(u, at + 4), at, body, end: at + size }; at += size;
  }
}
const inside = (u: Uint8Array, b: Box, ...path: string[]): Box | undefined => {
  for (const p of path) { const next = [...boxes(u, b.body, b.end)].find((x) => x.type === p); if (!next) return undefined; b = next; }
  return b;
};
function blank(u: Uint8Array, b: Box) { u.set(FREE, b.at + 4); u.fill(0, b.body, b.end); }

/** Where the samples of a track lie in the file, one range for each chunk. */
function chunks(u: Uint8Array, stbl: Box): Range[] {
  const v = view(u), sz = inside(u, stbl, "stsz"), sc = inside(u, stbl, "stsc"), co = inside(u, stbl, "stco"), c64 = inside(u, stbl, "co64"), off = co ?? c64;
  if (!sz || !sc || !off) throw new Unclean("samples");
  const same = v.getUint32(sz.body + 4), n = v.getUint32(sz.body + 8), runs = v.getUint32(sc.body + 4), count = v.getUint32(off.body + 4), out: Range[] = [];
  let s = 0, run = 0;
  for (let c = 0; c < count; c++) {
    while (run + 1 < runs && v.getUint32(sc.body + 8 + 12 * (run + 1)) <= c + 1) run++;
    const from = co ? v.getUint32(off.body + 8 + 4 * c) : Number(v.getBigUint64(off.body + 8 + 8 * c)); let len = 0;
    for (let k = runs ? v.getUint32(sc.body + 12 + 12 * run) : 0; k > 0 && s < n; k--, s++) len += same || v.getUint32(sz.body + 12 + 4 * s);
    if (len) out.push([from, from + len]);
  }
  if (s < n) throw new Unclean("samples");
  return out;
}

async function mp4(file: Blob) {
  const patches: Patch[] = [], keep: Range[] = [], data: Range[] = []; let at = 0, moofs = 0, others = 0, index = false;
  while (at + 8 <= file.size) {
    const h = await bytes(file, at, at + 16), v = view(h), type = name(h, 4); let size = v.getUint32(0), body = 8;
    if (size === 1 && h.length === 16) { size = Number(v.getBigUint64(8)); body = 16; } else if (size === 0) size = file.size - at;
    if (size < body || !/^[\w \-.©]{4}$/.test(type)) break; // no box: a camera's own data behind the video. It is cut off.
    const cut = at + size > file.size;
    if (cut && type !== "mdat") break;
    if (type === "moov" || type === "moof") {
      const u = await bytes(file, at, at + size), root: Box = { type, at: 0, body, end: size };
      if (type === "moof") moofs++;
      for (const b of boxes(u, body, size)) {
        if (TAGS.has(b.type)) blank(u, b);
        else if (b.type === "traf") { for (const t of boxes(u, b.body, b.end)) if (TAGS.has(t.type)) blank(u, t); }
        else if (b.type === "trak") {
          const kind = inside(u, b, "mdia", "hdlr"), stbl = inside(u, b, "mdia", "minf", "stbl");
          if (kind && ["vide", "soun"].includes(name(u, kind.body + 8))) { if (stbl) keep.push(...chunks(u, stbl)); for (const t of boxes(u, b.body, b.end)) if (TAGS.has(t.type)) blank(u, t); }
          else { others++; blank(u, b); } // GPS of action cameras, subtitles with positions
        }
      }
      if (type === "moov" && !inside(u, root, "trak")) throw new Unclean("no track");
      index ||= type === "moov";
      patches.push([at, u]);
    } else if (type === "mdat") data.push([at + body, Math.min(at + size, file.size)]);
    else if (!TOP.has(type) || ["free", "skip", "wide"].includes(type)) patches.push([at + 4, new Uint8Array(FREE)], [at + body, size - body]);
    at = Math.min(at + size, file.size);
  }
  if (!index || (moofs && others)) throw new Unclean("layout");
  // Of the data only what a picture or sound track uses stays. The rest are the samples of other tracks and leftovers: an iPhone leaves
  // an early copy of its index there, with the place in it. Fragments have no such list; there the data stays as it is.
  if (!moofs) {
    keep.sort((x, y) => x[0] - y[0]); let i = 0;
    for (const [from, to] of data) {
      let p = from;
      for (; i < keep.length && keep[i][0] < to; i++) { const [a, b] = keep[i]; if (a > p) patches.push([p, a - p]); p = Math.max(p, b); }
      if (p < to) patches.push([p, to - p]);
    }
  }
  return patched(file, patches, at);
}

// ---- MKV and WebM

const SEGMENT = 0x18538067, CLUSTER = 0x1f43b675, TAGS_ID = 0x1254c367, ATTACH = 0x1941a469, LEVEL1 = new Set([CLUSTER, TAGS_ID, ATTACH, 0x114d9b74, 0x1549a966, 0x1654ae6b, 0x1c53bb6b, 0x1043a770]);
async function mkv(file: Blob) {
  const patches: Patch[] = [];
  const head = async (at: number) => {
    const u = await bytes(file, at, at + 12); if (u.length < 2) return null;
    const idLen = Math.clz32(u[0]) - 23, sLen = Math.clz32(u[idLen] ?? 0) - 23;
    if (idLen > 4 || sLen > 8 || idLen + sLen > u.length) throw new Unclean("element");
    let id = 0, size = u[idLen] & (0xff >> sLen), open = size === 0xff >> sLen;
    for (let i = 0; i < idLen; i++) id = id * 256 + u[i];
    for (let i = 1; i < sLen; i++) { size = size * 256 + u[idLen + i]; open &&= u[idLen + i] === 0xff; }
    return { id, body: at + idLen + sLen, size: open ? null : size };
  };
  const first = (await head(0))!; let at = first.body + (first.size ?? 0);
  for (let e = await head(at); e; e = at < file.size ? await head(at) : null) {
    if (e.id === SEGMENT || (e.id === CLUSTER && e.size === null)) { at = e.body; continue; } // go in: what follows is looked at one by one
    if (e.size === null) throw new Unclean("element");
    const end = Math.min(e.body + e.size, file.size);
    if (e.id === TAGS_ID || e.id === ATTACH) { // becomes a Void element of the same length
      const n = end - at - 9; if (n < 0) throw new Unclean("element");
      const u = new Uint8Array(end - at); u[0] = 0xec; u[1] = 0x01; let r = n; for (let i = 8; i > 1; i--) { u[i] = r % 256; r = Math.floor(r / 256); }
      patches.push([at, u]);
    } else if (LEVEL1.has(e.id) && e.size > file.size) throw new Unclean("element");
    at = end;
  }
  return patched(file, patches, file.size);
}

/** A copy without place and device. Throws Unclean when the file is built in a way this cannot clean. */
export async function scrub(file: File): Promise<File> {
  const h = await bytes(file, 0, 12); let out: Blob;
  if (h.length < 12) throw new Unclean("short");
  if (view(h).getUint32(0) === 0x1a45dfa3) out = await mkv(file);
  else if (["ftyp", "moov", "mdat", "wide", "free", "skip"].includes(name(h, 4))) out = await mp4(file);
  else if (h[0] === 0x47 || h[4] === 0x47) out = file; // MPEG-TS has no such tags
  else throw new Unclean("kind");
  return new File([out], file.name, { type: file.type, lastModified: file.lastModified });
}
