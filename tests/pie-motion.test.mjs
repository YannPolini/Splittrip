import assert from "node:assert/strict";
import test from "node:test";
import { dragDegrees, recordSpinPosition, releaseSpeed, spinCoast } from "../lib/pie-motion.ts";

test("the rim tracks the pointer, while crossing the hub cannot flip the pie", () => {
  assert.equal(dragDegrees(100, 0, 0, 100, 40), 90);
  assert.equal(dragDegrees(0, 100, 100, 0, 40), -90);
  assert.ok(Math.abs(dragDegrees(-90, 1, 90, 1, 40)) < 1);
  assert.equal(dragDegrees(90, 0, -90, 0, 40), 0);
});

test("release measures the recent drag at different event rates and respects a pause", () => {
  for (const step of [4, 8, 16, 25]) {
    const samples = [];
    for (let time = 0; time <= 256; time += step) recordSpinPosition(samples, time, time * .24);
    assert.ok(Math.abs(releaseSpeed(samples) - .24) < .000001);
    const last = samples.at(-1);
    recordSpinPosition(samples, last.time + 120, last.angle);
    assert.equal(releaseSpeed(samples), 0);
  }
  assert.equal(releaseSpeed([{ time: 0, angle: 0 }, { time: 10, angle: -100 }]), -.85);
});

test("coasting starts at the release speed and loses speed continuously in either direction", () => {
  for (const speed of [-.7, .07, .7]) {
    let previous = 0, previousStep = Math.abs(speed) * 16;
    for (let time = 16; time < 2000; time += 16) {
      const { distance } = spinCoast(speed, time);
      const step = Math.abs(distance - previous);
      assert.equal(Math.sign(distance), Math.sign(speed));
      assert.ok(step < previousStep);
      previous = distance;
      previousStep = step;
    }
    assert.ok(spinCoast(speed, 2000).stopped);
  }
});
