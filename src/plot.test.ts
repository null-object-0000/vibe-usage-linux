import { it, expect } from "vitest";
import { peakBox, readoutBox, figureBox, curvePath } from "./plot";
const label = { width: 42, height: 12 };
it("pins peak labels near either edge and centers the others", () => {
  expect([35, 210, 423].map((x) => peakBox(456, x, label).x)).toEqual([
    0, 189, 414,
  ]);
});
it("moves a single line under high points and away from the peak label", () => {
  const size = { width: 138, height: 22 };
  expect(readoutBox(464, 2, 60, size, false)).toMatchObject({ x: -12, y: 28 });
  expect(readoutBox(464, 464, 18.5, size, false)).toMatchObject({
    x: 326,
    y: 28.5,
  });
  expect(
    readoutBox(464, 211, 40, size, false, peakBox(464, 222, label)).y,
  ).toBe(50);
});
it("keeps tables on the opposite side of the cursor with four pixels of clearance", () => {
  const size = { width: 140, height: 97 };
  expect(
    readoutBox(464, 112, 60, size, true, peakBox(464, 204, label)),
  ).toMatchObject({ x: 126, y: 18 });
  expect(readoutBox(464, 350, 60, size, true)).toMatchObject({ x: 196, y: -4 });
  expect(readoutBox(260, 105, 60, { width: 200, height: 98 }, true).x).toBe(60);
});
it("keeps metric hints in the plot and avoids cutting through a peak label", () => {
  const peak = peakBox(464, 327, label);
  expect(figureBox(464, 3, { width: 52, height: 22 }, peak).y).toBe(18);
  expect(figureBox(464, 3, { width: 130, height: 40 }, peak)).toMatchObject({
    x: 302,
    y: -6,
  });
});
it("preserves a straight slope over unequal slots and flattens at extrema", () => {
  expect(
    curvePath([
      [0, 0],
      [3, 3],
      [9, 9],
    ]),
  ).toBe("M0 0 C1 1 2 2 3 3 C5 5 7 7 9 9");
  expect(
    curvePath([
      [0, 0],
      [3, 3],
      [6, 0],
    ]),
  ).toBe("M0 0 C1 1 2 3 3 3 C4 3 5 1 6 0");
  expect(
    curvePath([
      [0, 0],
      [0, 2],
      [1, 2],
    ]),
  ).not.toMatch(/Infinity|NaN/);
});
