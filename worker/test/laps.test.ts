// node --test test/laps.test.ts
import test from "node:test"; import assert from "node:assert/strict";
import { oddLaps } from "../../src/lib/laps.ts";
const marks = (...l: number[]) => l.reduce((m, x) => [...m, { t: m.at(-1)!.t + x, counts: true }], [{ t: 14, counts: true }]);

test("laps of a real flight: nothing to say", () => assert.deepEqual(oddLaps(marks(0.963, 0.924, 0.934, 0.928, 0.929, 0.945, 0.937, 0.945, 0.93, 0.972)), []));
test("the first mark ten frames late, as it happened on CUBE 1", () => assert.deepEqual(oddLaps(marks(0.784, 0.934, 0.934, 0.934, 0.918, 0.951)), [{ lap: 1, short: true }]));
test("a pass without a mark: a lap twice as long", () => assert.deepEqual(oddLaps(marks(2.8, 2.79, 5.6, 2.81)), [{ lap: 3, short: false }]));
test("a mark too many, and a lap that does not count anyway", () => { const m = marks(2.8, 1.4, 1.4, 2.8, 2.81); assert.deepEqual(oddLaps(m).map((x) => x.lap), [2, 3]); m[2].counts = false; assert.deepEqual(oddLaps(m).map((x) => x.lap), [3]); });
test("a tenth is the limit", () => { assert.deepEqual(oddLaps(marks(2, 2, 2.18, 2)), []); assert.deepEqual(oddLaps(marks(2, 2, 2.25, 2)).map((x) => x.lap), [3]); });
test("too few laps to say what is usual", () => { assert.deepEqual(oddLaps(marks(1, 2)), []); assert.deepEqual(oddLaps([]), []); });
