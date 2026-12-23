import { expect, test } from "@playwright/test";
import { handPose, inspectPose, recededPose, worldPerPx } from "../../lib/pack/layout";
import { CAMERA, CARD } from "../../lib/pack/tunables";

/** The focused card's height on screen in CSS px (it sits at z = 0). */
const focusedPx = (width: number, height: number) => {
  const vp = { width, height };
  return (handPose(vp, 2, 2).s * CARD.height) / worldPerPx(vp);
};

test.describe("phone hand", () => {
  test("a short phone screen keeps the focused card clear of the status line and the row", () => {
    expect(focusedPx(375, 500)).toBeLessThanOrEqual(500 - 62 - 104 - 22 + 0.5);
  });

  test("a regular phone gives the focused card the room between the status line and the controls", () => {
    // A small phone's page: 62 px above the card, 104 + 22 below.
    expect(focusedPx(390, 600)).toBeCloseTo(600 - 62 - 104 - 22, 0);
    // A short page (an in-app browser): 70 px above the card, 120 + 22 below.
    expect(focusedPx(390, 620)).toBeCloseTo(620 - 70 - 120 - 22, 0);
    // A tall page is bound by the width: 82% of it, so the fan shows either side.
    expect(focusedPx(390, 844)).toBeCloseTo(390 * 0.82 * (CARD.height / CARD.width), 0);
  });

  test("the fan is one shape: a card half way between two places is half way between their poses", () => {
    const vp = { width: 390, height: 664 };
    const a = handPose(vp, 3, 2);
    const b = handPose(vp, 3, 3);
    const mid = handPose(vp, 3, 2.5);
    expect(mid.rz).toBeCloseTo((a.rz + b.rz) / 2, 5);
    expect(mid.s).toBeCloseTo((a.s + b.s) / 2, 5);
    // No two cards ever share a depth, so none shows through another.
    for (const f of [0, 0.5, 1.5, 2, 2.5, 3.5, 4]) {
      const zs = [0, 1, 2, 3, 4].map((i) => handPose(vp, i, f).z);
      expect(new Set(zs.map((z) => z.toFixed(4))).size).toBe(5);
    }
  });

  test("a neighbour's feet stay behind the focused card: only its top fans out", () => {
    const vp = { width: 390, height: 664 };
    const wpp = worldPerPx(vp);
    const me = handPose(vp, 2, 2);
    const next = handPose(vp, 3, 2);
    const half = (p: typeof me) => (p.s * CARD.width) / 2;
    const tall = (p: typeof me) => (p.s * CARD.height) / 2;
    // The neighbour's outer bottom corner, turned by its lean.
    const footX = next.x + half(next) * Math.cos(next.rz) + tall(next) * Math.sin(next.rz);
    const topX = next.x + half(next) * Math.cos(next.rz) - tall(next) * Math.sin(next.rz);
    expect(footX).toBeLessThan(me.x + half(me));
    expect((topX - (me.x + half(me))) / wpp).toBeGreaterThan(30);
  });
});

test("a short phone leaves the calendar above the buttons without covering the card", () => {
  for (const vp of [
    { width: 320, height: 568 },
    { width: 375, height: 667 },
    { width: 568, height: 320 },
  ]) {
    const p = inspectPose(vp);
    const depth = (CAMERA.distance - p.z) / CAMERA.distance;
    const foot = vp.height / 2 + ((p.s * CARD.height) / 2 - p.y) / worldPerPx(vp) / depth;
    // Small phones draw their controls closer to the bottom edge (measured: 99).
    const controls = vp.width >= 548 ? 52 : vp.height <= 600 ? 99 : 116;
    expect(vp.height - foot - controls).toBeGreaterThan(10);
  }
});

test("the inspected phone card leaves a margin even at its closest resting depth", () => {
  for (const vp of [
    { width: 375, height: 812 },
    { width: 430, height: 932 },
  ]) {
    const card = inspectPose(vp);
    const depth = 1 - card.z / CAMERA.distance;
    const width = (card.s * CARD.width) / worldPerPx(vp) / depth;
    expect(width).toBeGreaterThan(vp.width * 0.82);
    expect(width).toBeLessThanOrEqual(vp.width * 0.88);
  }
});

test("a phone keeps the other cards off the sides and clear of the bottom controls", () => {
  const vp = { width: 375, height: 812 };
  const held = inspectPose(vp);
  for (const index of [0, 1, 3, 4]) {
    const p = recededPose(vp, index, 2);
    const depth = 1 - p.z / CAMERA.distance;
    const inside = (Math.abs(p.x) - (p.s * CARD.width) / 2) / (depth * worldPerPx(vp));
    expect(Math.sign(p.x)).toBe(Math.sign(index - 2));
    expect(inside).toBeGreaterThan(vp.width / 2);
    expect(p.y / depth).toBeCloseTo(held.y / (1 - held.z / CAMERA.distance));
  }
});
