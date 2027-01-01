// node --test test/clock.test.ts
import test from "node:test"; import assert from "node:assert/strict";
import { white } from "../../src/lib/clock.ts";
test("every second starts with a change, and the tenth blinks", () => {
  for (let s = 1; s < 130; s++) assert.notEqual(white(s - 0.001), white(s + 0.001), `second ${s}`);
  const edges = (s: number) => { let n = 0; for (let k = 1; k < 1000; k++) if (white(s + k / 1000) !== white(s + (k - 1) / 1000)) n++; return n; };
  for (let s = 0; s < 40; s++) assert.equal(edges(s), s % 10 ? 0 : 2, `second ${s}`);
});
