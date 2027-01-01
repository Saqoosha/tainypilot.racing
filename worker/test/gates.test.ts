// node --test test/gates.test.ts
import test from "node:test"; import assert from "node:assert/strict";
import { checkLaps, lapStarts, nextOpening, wholeLap } from "../../src/lib/gates.ts";
const row = (s: string, t0: number, d = 0.25) => [...s].map((o, i) => ({ o, t: t0 + i * d })), order = [..."SNEW"], short = (x: ReturnType<typeof checkLaps>) => x.map((l) => [l.passes.map((p) => p.o).join(""), l.wrong, l.want, l.empty]);

test("two good laps, the marks a little beside the passes", () => { for (const off of [-0.1, 0, 0.1]) assert.deepEqual(short(checkLaps(row("SNEWSNEWS", 5), [5 + off, 6 + off, 7 + off], order)), [["SNEW", null, null, false], ["SNEW", null, null, false]]); });
test("a missed opening: where, and what should be there", () => assert.deepEqual(short(checkLaps([...row("SNW", 5), ...row("SNEW", 6)], [5, 6, 7], order)), [["SNW", 2, "E", false], ["SNEW", null, null, false]]));
test("an opening left out at the end, and one too many", () => assert.deepEqual(short(checkLaps([...row("SNE", 5), ...row("SNEWN", 6, 0.15)], [5, 6, 7], order)), [["SNE", 3, "W", false], ["SNEWN", 4, null, false]]));
test("nothing marked is not an error", () => assert.deepEqual(short(checkLaps(row("SNEW", 6), [5, 6, 7], order)), [["", null, null, true], ["SNEW", null, null, false]]));
test("the first opening several times in a lap", () => assert.deepEqual(short(checkLaps(row("STSTSNWESNWESTSTSNWESNWES", 5, 0.233), [5.05, 5.05 + 12 * 0.233, 5.05 + 24 * 0.233], [..."STSTSNWESNWE"])), [["STSTSNWESNWE", null, null, false], ["STSTSNWESNWE", null, null, false]]));
test("passes before and after the laps do not count, in any order", () => assert.deepEqual(short(checkLaps([...row("SNEWS", 5), ...row("TB", 3), ...row("NE", 6.4)].reverse(), [5, 6], order)), [["SNEW", null, null, false]]));
test("what comes next, without knowing the course", () => { const o = [..."STSTSNWESNWE"]; assert.equal(nextOpening([], o), "S"); let p: { o: string; t: number }[] = []; for (let i = 0; i < 25; i++) p = [...p, { o: nextOpening(p, o), t: i }]; assert.equal(p.map((x) => x.o).join(""), "STSTSNWESNWESTSTSNWESNWES"); assert.deepEqual(lapStarts(p, o).map((x) => x.t), [0, 12, 24]); });
test("a missed opening does not shift the laps", () => assert.deepEqual(lapStarts([...row("SNW", 5), ...row("SNEW", 6), ...row("S", 7)], order).map((x) => x.t), [5, 6, 7]));
test("one whole lap: right, doubled, short, wrong", () => { const o = [..."STEWSTWEWE"], lap = (t0: number) => [...o].map((x, i) => ({ o: x, t: t0 + [0, 0.14, 0.47, 0.61, 0.95, 1.03, 1.35, 1.51, 2.18, 2.34][i] }));
  assert.equal(wholeLap(lap(5), [5.05, 7.8, 10.55], o), null); assert.equal(wholeLap(lap(7.75), [5.05, 7.8, 10.55], o), null); assert.match(wholeLap(lap(5), [5.05, 10.55, 16.05], o)!, /hold two/); assert.match(wholeLap([...lap(5), ...lap(7.75)], [5.05, 10.55], o)!, /given are 20/);
  assert.match(wholeLap(lap(5).slice(1), [5, 7.75], o)!, /given are 9/); assert.match(wholeLap(lap(6), [5, 7.75], o)!, /first pass/); assert.match(wholeLap(lap(10.55), [5.05, 7.8, 10.55], o)!, /first pass/); });
