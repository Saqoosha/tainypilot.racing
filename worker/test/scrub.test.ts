// node --test test/scrub.test.ts [needs ffmpeg]. REAL=/path/to/phone.mov also tries a real recording of a phone.
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { execFileSync } from "node:child_process";
import { scrub } from "../../src/lib/scrub.ts";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scrub-")), run = (c: string, a: string[]) => execFileSync(c, a, { maxBuffer: 1 << 28 }).toString();
process.on("exit", () => fs.rmSync(dir, { recursive: true }));
const PLACE = "+35.1234+139.5678/", secret = /35\.1234|139\.5678|SecretPhone/;
const ff = (out: string, ...a: string[]) => { run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=160x120:r=30:d=4", "-f", "lavfi", "-i", "sine=d=4", ...a, path.join(dir, out)]); return path.join(dir, out); };
const tags = ["-metadata", `location=${PLACE}`, "-metadata", `com.apple.quicktime.location.ISO6709=${PLACE}`, "-metadata", "model=SecretPhone"];
/** Every packet of picture and sound: time, length and checksum. */
const packets = (f: string) => run("ffprobe", ["-v", "error", "-show_packets", "-show_data_hash", "md5", "-show_entries", "packet=codec_type,pts,dts,duration,size,flags,data_hash", "-of", "csv=p=0", f]).split("\n").filter((l) => /^(video|audio)/.test(l)).join("\n");
async function clean(f: string) {
  const out = await scrub(new File([await fs.openAsBlob(f)], path.basename(f))), to = path.join(dir, "clean" + path.extname(f));
  await fs.promises.writeFile(to, out.stream() as unknown as AsyncIterable<Uint8Array>); return to;
}
const srt = path.join(dir, "gps.srt"); fs.writeFileSync(srt, [0, 1, 2, 3].map((i) => `${i + 1}\n00:00:0${i},000 --> 00:00:0${i},900\nGPS(139.5678,35.1234,${i})\n`).join("\n"));

for (const [n, out, args] of [
  ["mp4, index at the end", "a.mp4", ["-movflags", "use_metadata_tags"]], ["mp4, index first", "b.mp4", ["-movflags", "use_metadata_tags+faststart"]],
  ["mov", "c.mov", ["-movflags", "use_metadata_tags"]], ["fragments", "d.mp4", ["-movflags", "frag_keyframe+empty_moov+use_metadata_tags"]], ["mkv", "e.mkv", []], ["webm", "f.webm", ["-c:v", "libvpx", "-c:a", "libopus"]],
] as [string, string, string[]][]) test(n, async () => {
  const f = ff(out, ...tags, ...args); assert.match(fs.readFileSync(f, "latin1"), secret, "the test file holds the place");
  const c = await clean(f); assert.doesNotMatch(fs.readFileSync(c, "latin1"), secret); assert.equal(fs.statSync(c).size, fs.statSync(f).size);
  assert.ok(packets(f).length > 1000); assert.equal(packets(c), packets(f));
});
test("subtitles with positions, as drones write them", async () => {
  const f = ff("g.mp4", "-i", srt, "-c:s", "mov_text", "-map", "0", "-map", "1", "-map", "2"); assert.match(fs.readFileSync(f, "latin1"), secret);
  const c = await clean(f); assert.doesNotMatch(fs.readFileSync(c, "latin1"), secret); assert.equal(packets(c), packets(f)); assert.doesNotMatch(run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", c]), /subtitle/);
});
test("a camera's own data behind the video and a box of its own", async () => {
  const f = ff("h.mp4"), own = Buffer.concat([Buffer.from([0, 0, 0, 28]), Buffer.from("gpsx"), Buffer.from(PLACE.padEnd(20))]);
  fs.appendFileSync(f, own); fs.appendFileSync(f, Buffer.from("\0\0\0\0\0\0\0\0" + "\x01\x02" + PLACE.repeat(9), "latin1")); const before = packets(f), c = await clean(f);
  assert.doesNotMatch(fs.readFileSync(c, "latin1"), secret); assert.equal(packets(c), before);
});
test("an old index left between the pictures, as an iPhone does", async () => {
  const f = ff("i.mp4"), b = fs.readFileSync(f), m = b.indexOf("mdat") - 4, n = b.readUInt32BE(m), junk = Buffer.from(`moov ${PLACE} SecretPhone`), big = Buffer.concat([b.subarray(0, m + n), junk, b.subarray(m + n)]);
  big.writeUInt32BE(n + junk.length, m); fs.writeFileSync(f, big); const before = packets(f), c = await clean(f);
  assert.match(big.toString("latin1"), secret); assert.doesNotMatch(fs.readFileSync(c, "latin1"), secret); assert.equal(packets(c), before);
});
test("not a video, or broken: refused", async () => { for (const b of ["hello, this is text", "\0\0\0\x08ftyp\0\0\0\x08free\0\0\0\x08free", "\0\0\0\x10ftypisom0000\0\0\x10\0moov1234"]) await assert.rejects(scrub(new File([Buffer.from(b, "latin1")], "x.mp4"))); });
if (process.env.REAL) test("a real recording of a phone", async () => {
  const f = process.env.REAL!, has = (x: string, re: string) => { try { return +run("sh", ["-c", `LC_ALL=C grep -acE '${re}' "$1"`, "-", x]); } catch { return 0; } };
  const place = "[+-][0-9]{2}\\.[0-9]{3,}[+-][0-9]{2,3}\\.[0-9]{3,}"; assert.ok(has(f, place), "the original holds the place");
  const t = Date.now(), c = await clean(f); console.log("ms", Date.now() - t); assert.equal(has(c, place + "|iPhone|com\\.apple\\.quicktime"), 0);
  assert.equal(packets(c), packets(f)); console.log(run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,nb_frames:format_tags", "-of", "compact", c]));
});
