import { expect, test } from "@playwright/test";
import { destination, handFrame, onDetail } from "../../lib/pack/illustrations";
import { LOWERED, RAISED_HAND } from "../../lib/pack/raised-hand";

test("the boat can be steered across the bay and back without leaving the window", () => {
  const right = destination(322);
  const left = destination(right);
  expect(left).toBeLessThan(right);
  expect(destination(left, 397 / 504)).toBeCloseTo(397);
  expect(destination(left, left / 504)).toBe(right);
  expect(destination(left, 1)).toBe(right);
  expect(destination(right, 0)).toBe(left);
  for (const x of [left, right]) {
    expect(onDetail("pedro", x / 504, 1 - 545 / 704)).toBe(true);
  }
  expect(onDetail("pedro", 106 / 504, 1 - 504 / 704)).toBe(false);
  expect(onDetail("pedro", 90 / 504, 1 - 658 / 704)).toBe(false);
});

test("the classroom gesture follows the student, pauses and returns to the original print", () => {
  expect(onDetail("learning", 169 / 504, 1 - 585 / 704)).toBe(true);
  expect(onDetail("learning", 170 / 504, 1 - 655 / 704)).toBe(true);
  expect(onDetail("learning", 104 / 504, 1 - 560 / 704)).toBe(false);
  expect(onDetail("learning", 155 / 504, 1 - 337 / 704)).toBe(false);
  expect(handFrame(0)).toBe(-1);
  const frames = Array.from({ length: LOWERED - 2 }, (_, i) => handFrame((i + 2) / 60));
  expect([...new Set(frames)]).toEqual(RAISED_HAND.map((_, i) => i));
  expect(handFrame(1.2)).toBe(handFrame(1.25));
  expect(handFrame(LOWERED / 60)).toBe(-1);
});
