import type { Point } from '../film/people';
import type { Box } from './routes';

// The areas behind the nodes: rectangles, circles, and shapes you've drawn yourself.

export type Shape = 'rectangle' | 'ellipse' | 'drawn';

/** A point on the edge of a shape you've drawn. It's between 0 and 1 across and down, so resizing never changes it. */
export interface ShapePoint extends Point {
  /** The edge turns sharply here. Everywhere else it curves. */
  isCorner: boolean;
}
export interface Shaped extends Box {
  /** Ones from before there were other shapes don't say, and are rectangles. */
  shape?: Shape;
  /** The edge of a drawn one, going round it. */
  points?: ShapePoint[];
}

export const shapeOf = ({ shape, points }: Shaped): Shape => (shape === 'drawn' && !points?.length ? 'rectangle' : (shape ?? 'rectangle'));

const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

/** One curved piece of the edge, going from one point to the next. */
type Curve = [from: Point, first: Point, second: Point, to: Point];

/** Curves smoothly through every point, and turns sharply at the corners. */
function curvesThrough(points: ShapePoint[]): Curve[] {
  const at = (index: number) => points[(index + points.length) % points.length]!;
  /** Which way the edge is going at a point. */
  const heading = (index: number): Point => {
    if (at(index).isCorner) return { x: 0, y: 0 };
    const [before, after] = [at(index - 1), at(index + 1)];
    const length = distance(before, after) || 1;
    return { x: (after.x - before.x) / length, y: (after.y - before.y) / length };
  };
  return points.map((from, index): Curve => {
    const to = at(index + 1);
    const reach = distance(from, to) / 3;
    const [out, into] = [heading(index), heading(index + 1)];
    return [
      from,
      { x: from.x + out.x * reach, y: from.y + out.y * reach },
      { x: to.x - into.x * reach, y: to.y - into.y * reach },
      to,
    ];
  });
}

/** The points of a drawn shape at the size it is, from its top left corner. */
const sizedPoints = ({ width, height, points = [] }: Shaped): ShapePoint[] =>
  points.map(({ x, y, isCorner }) => ({ x: x * width, y: y * height, isCorner }));

const round = (value: number) => Math.round(value * 10) / 10;

/** The edge of an area, drawn from its top left corner. */
export function shapePath(area: Shaped): string {
  const { width, height } = area;
  const shape = shapeOf(area);
  if (shape === 'ellipse') {
    const [x, y] = [width / 2, height / 2];
    return `M0 ${y}A${x} ${y} 0 0 1 ${width} ${y}A${x} ${y} 0 0 1 0 ${y}Z`;
  }
  if (shape === 'rectangle') {
    const corner = Math.min(10, width / 2, height / 2);
    const turn = (x: number, y: number) => `a${corner} ${corner} 0 0 1 ${x} ${y}`;
    return (
      `M${corner} 0H${width - corner}${turn(corner, corner)}V${height - corner}${turn(-corner, corner)}` +
      `H${corner}${turn(-corner, -corner)}V${corner}${turn(corner, -corner)}Z`
    );
  }
  const place = ({ x, y }: Point) => `${round(x)} ${round(y)}`;
  const curves = curvesThrough(sizedPoints(area));
  return `M${place(curves[0]![0])}${curves.map(([, first, second, to]) => `C${place(first)} ${place(second)} ${place(to)}`).join('')}Z`;
}

/** The edge of a drawn shape as lots of short straight lines, from its top left corner. */
function flatten(area: Shaped): Point[] {
  const parts = 8;
  return curvesThrough(sizedPoints(area)).flatMap(([a, b, c, d]) =>
    Array.from({ length: parts }, (_one, index) => {
      const t = index / parts;
      const s = 1 - t;
      const mix = (key: 'x' | 'y') => s ** 3 * a[key] + 3 * s * s * t * b[key] + 3 * s * t * t * c[key] + t ** 3 * d[key];
      return { x: mix('x'), y: mix('y') };
    }),
  );
}

/** Whether a place on the board is inside an area. */
export function isInShape(area: Shaped, at: Point): boolean {
  const [x, y] = [at.x - area.x, at.y - area.y];
  const { width, height } = area;
  switch (shapeOf(area)) {
    case 'rectangle':
      return x > 0 && x < width && y > 0 && y < height;
    case 'ellipse':
      return ((x - width / 2) / (width / 2)) ** 2 + ((y - height / 2) / (height / 2)) ** 2 < 1;
    case 'drawn': {
      const edge = flatten(area);
      let isInside = false;
      edge.forEach((from, index) => {
        const to = edge[(index + 1) % edge.length]!;
        if (from.y > y !== to.y > y && x < ((to.x - from.x) * (y - from.y)) / (to.y - from.y) + from.x) isInside = !isInside;
      });
      return isInside;
    }
  }
}

const around = (points: Point[]): Box => {
  const [x, y] = [Math.min(...points.map((one) => one.x)), Math.min(...points.map((one) => one.y))];
  return { x, y, width: Math.max(...points.map((one) => one.x)) - x, height: Math.max(...points.map((one) => one.y)) - y };
};

/** Makes an area from points anywhere on the board, going round its edge. */
export function shapeThrough(points: ShapePoint[]): Shaped {
  const box = around(points);
  const part = (value: number, start: number, length: number) => (length === 0 ? 0.5 : (value - start) / length);
  return {
    ...box,
    shape: 'drawn',
    points: points.map(({ x, y, isCorner }) => ({ x: part(x, box.x, box.width), y: part(y, box.y, box.height), isCorner })),
  };
}

/** Where a drawn shape's points are on the board. Other shapes get some, so they can be reshaped too. */
export function pointsOf(area: Shaped): ShapePoint[] {
  const { x, y, width, height } = area;
  const shape = shapeOf(area);
  if (shape === 'drawn') return sizedPoints(area).map((one) => ({ ...one, x: one.x + x, y: one.y + y }));
  if (shape === 'rectangle') return [[0, 0], [1, 0], [1, 1], [0, 1]].map(([across, down]) => ({ x: x + across! * width, y: y + down! * height, isCorner: true }));
  return Array.from({ length: 8 }, (_one, index) => {
    const angle = (index * Math.PI) / 4;
    return { x: x + (width / 2) * (1 + Math.cos(angle)), y: y + (height / 2) * (1 + Math.sin(angle)), isCorner: false };
  });
}

/** Halfway along each piece of the edge, where another point can be added. */
export function halfwaysOf(area: Shaped): Point[] {
  return curvesThrough(pointsOf(area)).map(([a, b, c, d]) => ({
    x: (a.x + 3 * b.x + 3 * c.x + d.x) / 8,
    y: (a.y + 3 * b.y + 3 * c.y + d.y) / 8,
  }));
}

// Turning a drawing into a clean shape

const smallest = 40;

/** The same path with a point every so often, however quickly it was drawn. */
function evenly(points: Point[], apart: number): Point[] {
  const found = [points[0]!];
  for (const to of points.slice(1)) {
    for (let from = found.at(-1)!; distance(from, to) >= apart; from = found.at(-1)!) {
      const part = apart / distance(from, to);
      found.push({ x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part });
    }
  }
  return found;
}

/** The point furthest from a straight line between the first and last, and how far that is. */
function furthestIn(points: Point[]): { index: number; away: number } {
  const [from, to] = [points[0]!, points.at(-1)!];
  const length = distance(from, to);
  let found = { index: 0, away: 0 };
  points.forEach((point, index) => {
    const away =
      length === 0
        ? distance(from, point)
        : Math.abs((to.x - from.x) * (from.y - point.y) - (from.x - point.x) * (to.y - from.y)) / length;
    if (away > found.away) found = { index, away };
  });
  return found;
}

/** Leaves out points that hardly change the path. */
function simplify(points: Point[], tolerance: number): Point[] {
  if (points.length < 3) return points;
  const { index, away } = furthestIn(points);
  if (away <= tolerance) return [points[0]!, points.at(-1)!];
  return [...simplify(points.slice(0, index + 1), tolerance).slice(0, -1), ...simplify(points.slice(index), tolerance)];
}

/** Takes the shake out of a line, without moving its ends. */
function steady(points: Point[]): Point[] {
  let now = points;
  for (let pass = 0; pass < 4; pass++) {
    now = now.map((point, index) => {
      const [before, after] = [now[index - 1], now[index + 1]];
      if (!before || !after) return point;
      return { x: (before.x + 2 * point.x + after.x) / 4, y: (before.y + 2 * point.y + after.y) / 4 };
    });
  }
  return now;
}

/** The places where a closed path turns sharply. */
function cornersIn(path: Point[]): number[] {
  const reach = 3;
  const at = (index: number) => path[(index + path.length) % path.length]!;
  const turns = path.map((point, index) => {
    const [before, after] = [at(index - reach), at(index + reach)];
    const turn = Math.atan2(after.y - point.y, after.x - point.x) - Math.atan2(point.y - before.y, point.x - before.x);
    return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
  });
  const sharp = Math.PI / 3.4;
  return turns.flatMap((turn, index) => {
    if (turn < sharp) return [];
    // Only the sharpest of a few next to each other.
    for (let step = 1; step <= reach + 1; step++) {
      const [before, after] = [turns[(index - step + path.length) % path.length]!, turns[(index + step) % path.length]!];
      if (before >= turn || after > turn) return [];
    }
    return [index];
  });
}

/** How far a path is from being a perfect circle and a perfect rectangle, going by its size. */
function closeness(path: Point[], { x, y, width, height }: Box): { ellipse: number; rectangle: number } {
  const average = (values: number[]) => values.reduce((sum, one) => sum + one, 0) / values.length;
  const ellipse = average(path.map((at) => Math.abs(Math.hypot((at.x - x) / (width / 2) - 1, (at.y - y) / (height / 2) - 1) - 1)));
  const edges = average(
    path.map((at) => Math.min(Math.abs(at.x - x) / width, Math.abs(at.x - x - width) / width, Math.abs(at.y - y) / height, Math.abs(at.y - y - height) / height)),
  );
  const corners = [[x, y], [x + width, y], [x, y + height], [x + width, y + height]].map(([across, down]) =>
    Math.min(...path.map((at) => Math.hypot((at.x - across!) / width, (at.y - down!) / height))),
  );
  return { ellipse, rectangle: Math.max(edges * 3, ...corners) };
}

/**
 * Turns something drawn by hand into a clean shape. Something close to a circle or a rectangle is
 * one, and anything else gets smooth curves and only the corners that were meant. Null when it's tiny.
 */
export function shapeFrom(stroke: Point[]): Shaped | null {
  if (stroke.length < 3) return null;
  const box = around(stroke);
  if (box.width < smallest || box.height < smallest) return null;
  const size = Math.max(box.width, box.height);
  // It always joins up. The last bit is drawn for you.
  const path = evenly([...stroke, stroke[0]!], Math.max(4, size / 60));
  const { ellipse, rectangle } = closeness(path, box);
  const isJoined = distance(stroke[0]!, stroke.at(-1)!) < size / 3;
  if (isJoined && ellipse < 0.055) return { ...box, shape: 'ellipse' };
  if (isJoined && rectangle < 0.16) return { ...box, shape: 'rectangle' };

  const corners = cornersIn(path);
  const start = corners[0] ?? 0;
  const inOrder = [...path.slice(start), ...path.slice(0, start)];
  // Something with no corners is a loop, which is done a half at a time.
  const starts = corners.length > 1 ? corners.map((index) => index - start) : [0, Math.floor(path.length / 2)];
  const pieces = starts.map((from, index) => {
    const to = starts[index + 1] ?? inOrder.length;
    return steady([...inOrder.slice(from, to), inOrder[to % inOrder.length]!]);
  });
  let points: ShapePoint[] = [];
  // Few enough points to be easy to reshape.
  for (let tolerance = size / 50; tolerance < size; tolerance *= 1.4) {
    points = pieces.flatMap((piece, index) => {
      // A line between two corners that's nearly straight was meant to be.
      const isStraight = corners.length > 1 && furthestIn(piece).away < distance(piece[0]!, piece.at(-1)!) / 14;
      const kept = isStraight ? [piece[0]!] : simplify(piece, tolerance).slice(0, -1);
      return kept.map((point, place) => ({ ...point, isCorner: place === 0 && index < corners.length }));
    });
    if (points.length <= 12) break;
  }
  return points.length < 3 ? null : shapeThrough(points);
}
