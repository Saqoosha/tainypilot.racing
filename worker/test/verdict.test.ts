// node --test test/verdict.test.ts
import test from "node:test"; import assert from "node:assert/strict";
import { agree, checkable, verdict, type Measured } from "../src/verdict.ts";
const F = 1 / 60, m = (three: number, no: string | null = null, extra = {}): Measured => ({ user_id: "u", times: no ? {} : { "3": three, ...extra }, no, step: F });

test("one measurement settles nothing", () => { assert.deepEqual(verdict([m(8.1)], 8), { state: "open", need: 2 }); assert.deepEqual(verdict([m(7.9)], 8), { state: "open", need: 3 }); assert.deepEqual(verdict([m(0, "cut")], 8), { state: "open", need: 2 }); });
test("two that agree: their mean", () => assert.deepEqual(verdict([m(8.1), m(8.1 + F)], 8), { state: "verified", times: { "3": 8.108 } }));
test("two that differ by two frames: a third", () => assert.deepEqual(verdict([m(8.1), m(8.1 + 2 * F)], 8), { state: "open", need: 3 }));
test("a first place needs three, also on an empty board", () => { assert.deepEqual(verdict([m(7.9), m(7.9)], 8), { state: "open", need: 3 }); assert.deepEqual(verdict([m(9), m(9)], null), { state: "open", need: 3 }); assert.deepEqual(verdict([m(7.9), m(7.9), m(7.9)], 8), { state: "verified", times: { "3": 7.9 } }); });
test("one of three counted wrongly: the middle", () => assert.deepEqual(verdict([m(8.1), m(10.7), m(8.1 + F)], 8), { state: "verified", times: { "3": 8.117 } }));
test("three different ones: the organiser", () => assert.deepEqual(verdict([m(8.1), m(8.4), m(8.9)], 8), { state: "check" }));
test("two say no", () => { assert.deepEqual(verdict([m(0, "cut"), m(0, "cut")], 8), { state: "rejected", reason: "cut" }); assert.deepEqual(verdict([m(0, "cut"), m(8.1), m(0, "gate")], 8), { state: "rejected", reason: "cut,gate" }); });
test("one says no, two agree", () => { assert.deepEqual(verdict([m(0, "cut"), m(8.1)], 8), { state: "open", need: 3 }); assert.deepEqual(verdict([m(0, "cut"), m(8.1), m(8.1)], 8).state, "verified"); assert.deepEqual(verdict([m(0, "cut"), m(7.9), m(7.9)], 8), { state: "check" }); });
test("the other boards only with agreement", () => assert.deepEqual(verdict([m(8.1, null, { "1": 2.6, "10": 27 }), m(8.1, null, { "1": 2.7 })], 8), { state: "verified", times: { "3": 8.1 } }));
test("agree", () => { assert.equal(agree([1], 1), null); assert.equal(agree([1, 2, 2.01], 0.1), 2); assert.equal(agree([1, 2, 3], 0.1), null); });
const ai = (three: number, no: string | null = null): Measured => ({ ...m(three, no), ai: true });
test("an AI and a person agree: settled", () => { assert.deepEqual(verdict([ai(8.1), m(8.1)], 8), { state: "verified", times: { "3": 8.1 } }); assert.equal(verdict([ai(0, "size"), m(0, "size")], 8).state, "rejected"); });
test("AIs alone settle nothing, however many", () => { assert.deepEqual(verdict([ai(8.1), ai(8.1)], 8), { state: "open", need: 3 }); assert.deepEqual(verdict([ai(7.9), ai(7.9), ai(7.9)], 8), { state: "open", need: 4 }); assert.deepEqual(verdict([ai(0, "cut"), ai(0, "cut")], 8), { state: "open", need: 3 }); assert.deepEqual(verdict([ai(7.9), ai(7.9), ai(7.9), m(7.9)], 8), { state: "verified", times: { "3": 7.9 } }); });
test("the person must be one of those who agree", () => { assert.deepEqual(verdict([ai(8.1), ai(8.1), m(8.9)], 8), { state: "check" }); assert.deepEqual(verdict([ai(8.1), ai(8.1), m(0, "gate")], 8), { state: "check" }); });
const ch = (three: number): Measured => ({ ...m(three), checked: true });
test("one measured, one checked: settled, also when an AI measured", () => { assert.equal(verdict([m(8.1), ch(8.1)], 8).state, "verified"); assert.equal(verdict([ai(8.1), ch(8.1)], 8).state, "verified"); });
test("a first place: two on their own, then a check", () => { assert.deepEqual(verdict([m(7.9), ch(7.9), ch(7.9)], 8), { state: "open", need: 4 }); assert.equal(verdict([m(7.9), ai(7.9), ch(7.9)], 8).state, "verified"); assert.equal(verdict([ai(7.9), ai(7.9), ch(7.9)], 8).state, "verified"); });
test("when checking is offered", () => { assert.equal(checkable([], 8), false); assert.equal(checkable([m(8.1)], 8), true); assert.equal(checkable([m(7.9)], 8), false); assert.equal(checkable([m(7.9), ai(7.9)], 8), true); assert.equal(checkable([m(8.1), m(8.5)], 8), false); assert.equal(checkable([m(8.1), m(0, "cut")], 8), false); assert.equal(checkable([ai(8.1), ai(8.1)], 8), true); });

// Somebody who races on the same course may be one of those who agree, not more.
const r = (three: number, no: string | null = null): Measured => ({ ...m(three, no), racer: true });
test("one racer and one other: a time", () => assert.deepEqual(verdict([m(8.1), r(8.1)], 8), { state: "verified", times: { "3": 8.1 } }));
test("two racers alone settle nothing", () => { assert.deepEqual(verdict([r(8.1), r(8.1)], 8), { state: "open", need: 3 }); assert.deepEqual(verdict([r(8.1), r(8.1), m(8.1)], 8), { state: "verified", times: { "3": 8.1 } }); });
test("a first place: two others and a racer", () => { assert.equal(verdict([m(7.9), m(7.9), r(7.9)], 8).state, "verified"); assert.deepEqual(verdict([m(7.9), r(7.9), r(7.9)], 8), { state: "open", need: 4 }); assert.equal(verdict([m(7.9), r(7.9), r(7.9), m(7.9)], 8).state, "verified"); });
test("racers cannot throw a flight out", () => { assert.deepEqual(verdict([r(0, "gate"), r(0, "gate")], 8), { state: "open", need: 3 }); assert.deepEqual(verdict([r(0, "gate"), r(0, "gate"), m(8.1)], 8), { state: "open", need: 4 }); assert.equal(verdict([r(0, "gate"), m(0, "gate")], 8).state, "rejected"); });
