import { expect, test } from "@playwright/test";
import {
  printFlight,
  decodeFlight,
  encodeFlight,
  inkPath,
  MAX_STROKES,
} from "../../lib/pack/flight";

test("the print and its replay have identical curves, including separate strokes", () => {
  const flight = printFlight([
    [
      { x: 90, y: 610 },
      { x: 420, y: 98 },
      { x: 648, y: 525 },
      { x: 891, y: 208 },
    ],
    [
      { x: 0, y: 0 },
      { x: 1008, y: 1100 },
    ],
  ]);
  expect(decodeFlight(encodeFlight(flight))).toEqual(flight);
  expect(flight[1]).toEqual([
    { x: 0, y: 0 },
    { x: 1008, y: 1100 },
  ]);
});

test("a dot stays at the tapped point and travels in one short stroke", () => {
  const dot = printFlight([[{ x: 236, y: 427 }]]);
  expect(encodeFlight(dot)).toHaveLength(9);
  expect(decodeFlight(encodeFlight(dot))).toEqual(dot);
  expect(dot[0][0]).toEqual(dot[0][1]);
  expect(inkPath(dot[0])).toContain("a3.5");
});

test("even a full postcard fits in a link and preserves each stroke's two ends", () => {
  const line = Array.from({ length: 1000 }, (_, i) => ({
    x: i,
    y: Math.round(550 + 450 * Math.sin(0.47 * i)),
  }));
  const flight = printFlight(Array(MAX_STROKES).fill(line));
  const code = encodeFlight(flight);
  expect(code.length).toBeLessThan(3700);
  expect(decodeFlight(code)).toEqual(flight);
  expect(flight.length).toBe(MAX_STROKES);
  for (const stroke of flight) {
    expect(stroke[0].x).toBe(0);
    expect(Math.abs(stroke[stroke.length - 1].x - 999)).toBeLessThanOrEqual(1);
  }
});

test("partial, oversized and unrecognised marks are rejected", () => {
  for (const code of [
    "",
    "...",
    "AA",
    "ABC",
    "AAAAAAA",
    "A".repeat(1443),
    "." + "A".repeat(3604),
    ".ABCDABC",
    ".__________AA",
    "ABCDEF.",
    ".ABCDEF",
    "<path>",
    "ABC%20",
    "ABCDEF\n",
    Array(33).fill("ABCDEF").join("."),
  ]) {
    expect(decodeFlight(code)).toBeNull();
  }
});

test("links from before still open", () => {
  expect(decodeFlight("AAAAAA")).toEqual([
    [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ],
  ]);
  expect(decodeFlight("~AAA___.AAAAAA")?.[0]).toEqual([
    { x: 0, y: -130 },
    { x: 1008, y: 1100 },
  ]);
});

test("pen samples survive link compression and undo", () => {
  const zigzag = Array.from({ length: 301 }, (_, i) => ({ x: 45 + i * 3, y: i % 2 ? 130 : 510 }));
  const before = printFlight([zigzag]);
  const edit = [zigzag, zigzag];
  const print = printFlight(edit);
  expect(print[0].length).toBeGreaterThan(150);
  expect(print[1].length).toBeGreaterThan(150);
  expect(zigzag.length).toBe(301);
  expect(printFlight(edit.slice(0, -1))).toEqual(before);
});
