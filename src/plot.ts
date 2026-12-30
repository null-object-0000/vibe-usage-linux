type Box = { x: number; y: number; width: number; height: number };
type Size = Pick<Box, "width" | "height">;
const clamp = (x: number, min: number, max: number) =>
  Math.max(min, Math.min(x, max));
function overlaps(a: Box, b?: Box) {
  return (
    b &&
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}
function padded(b?: Box) {
  return (
    b && { x: b.x - 4, y: b.y - 4, width: b.width + 8, height: b.height + 8 }
  );
}
export function peakBox(width: number, center: number, size: Size): Box {
  const x = center - size.width / 2,
    last = Math.max(0, width - size.width);
  return {
    width: size.width,
    height: size.height,
    x: x < 16 ? 0 : x > last - 16 ? last : x,
    y: 2,
  };
}
export function readoutBox(
  width: number,
  pointX: number,
  pointY: number,
  size: Size,
  table: boolean,
  peak?: Box,
) {
  if (table) {
    const x = clamp(
      pointX > width / 2 ? pointX - 14 - size.width : pointX + 14,
      0,
      width - size.width,
    );
    const box = { width: size.width, height: size.height, x, y: -4 },
      label = padded(peak);
    if (label && overlaps(box, label)) box.y = label.y + label.height;
    return box;
  }
  const box = {
    width: size.width,
    height: size.height,
    x: clamp(pointX - size.width / 2, -12, width - size.width),
    y: pointY - 10 - size.height,
  };
  if (box.y < -6 || overlaps(box, peak)) box.y = pointY + 10;
  return box;
}
export function figureBox(
  width: number,
  column: number,
  size: Size,
  peak?: Box,
) {
  const preferred = Math.max(0, (width * column) / 4 - (column === 3 ? 44 : 2));
  const box = {
    width: size.width,
    height: size.height,
    x:
      preferred + size.width >= width - 12
        ? Math.max(0, width - size.width)
        : preferred,
    y: -6,
  };
  const label = padded(peak);
  if (label && overlaps(box, label)) {
    const left = Math.max(0, label.x),
      right = Math.min(width, label.x + label.width);
    if (
      size.width >= right - left &&
      box.y <= label.y &&
      box.y + size.height >= label.y + label.height
    )
      box.x = clamp(box.x, right - size.width, left);
    else box.y = label.y + label.height;
  }
  return box;
}

// Monotone Hermite interpolation with nonuniform slot spacing (clipped
// hours, partial weeks and the right-aligned final sample).
export function curvePath(points: number[][]) {
  const slopes = points.slice(1).map(([x, y], i) => {
    const [a, b] = points[i];
    return x === a ? 0 : (y - b) / (x - a);
  });
  const tangents = points.map(([x], i) => {
    if (i === 0) return slopes[0];
    if (i === slopes.length) return slopes[i - 1];
    const l = slopes[i - 1],
      r = slopes[i];
    if (l * r <= 0) return 0;
    const a = x - points[i - 1][0],
      b = points[i + 1][0] - x;
    const u = 2 * b + a,
      v = b + 2 * a;
    return (u + v) / (u / l + v / r);
  });
  return points
    .map(([x, y], i) => {
      if (!i) return "M" + x + " " + y;
      const [a, b] = points[i - 1],
        dx = (x - a) / 3;
      return (
        "C" +
        [
          a + dx,
          b + dx * tangents[i - 1],
          x - dx,
          y - dx * tangents[i],
          x,
          y,
        ].join(" ")
      );
    })
    .join(" ");
}
