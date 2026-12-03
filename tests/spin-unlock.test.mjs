import assert from "node:assert/strict";
import test from "node:test";
import { appendSpin, CLASSIC_LOG_PATTERN, isLogPattern, matchesLogPattern, spinGestureDirection } from "../lib/spin-unlock.ts";

test("chart spins match configured shortcuts, including overlapping starts", () => {
  let state = { sequence: "", lastActionAt: 0 };
  for (const turn of "LR" + CLASSIC_LOG_PATTERN) state = appendSpin(state, turn === "R" ? 1 : -1, state.lastActionAt + 200);
  assert.ok(matchesLogPattern(state.sequence, CLASSIC_LOG_PATTERN));
  assert.ok(matchesLogPattern(state.sequence, "LL"));
  assert.equal(appendSpin(state, 1, state.lastActionAt + 16000).sequence, "R");
  assert.equal(isLogPattern("R".repeat(13)), false);
  assert.equal(isLogPattern("L\n"), false);
  assert.equal(matchesLogPattern(null, "R"), false);
});

test("gesture direction rejects taps and indecisive movement", () => {
  assert.equal(spinGestureDirection(38, 40), 1);
  assert.equal(spinGestureDirection(-840, 900), -1);
  assert.equal(spinGestureDirection(8, 10), null);
  assert.equal(spinGestureDirection(20, 80), null);
});
