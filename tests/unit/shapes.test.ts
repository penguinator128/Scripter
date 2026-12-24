import { describe, expect, test } from 'vitest';
import { halfwaysOf, isInShape, pointsOf, type Shaped, shapeFrom, shapePath, shapeThrough } from '../../src/shared/board/shapes';
import type { Point } from '../../src/shared/film/people';

/** A line drawn through some places by a hand that isn't quite steady. */
function draw(places: Point[], isClosed = true): Point[] {
  const all = isClosed ? [...places, places[0]!] : places;
  return all.slice(1).flatMap((to, index) => {
    const from = all[index]!;
    return Array.from({ length: 20 }, (_one, step) => {
      const shake = 3 * Math.sin(index * 7 + step * 1.3);
      return { x: from.x + ((to.x - from.x) * step) / 20 + shake, y: from.y + ((to.y - from.y) * step) / 20 - shake };
    });
  });
}
const around = (width: number, height: number, until = 1) =>
  Array.from({ length: 24 }, (_one, index) => {
    const angle = (index / 24) * until * 2 * Math.PI;
    return { x: 300 + (width / 2) * Math.cos(angle), y: 200 + (height / 2) * Math.sin(angle) };
  });
const at = (...places: [number, number][]) => places.map(([x, y]) => ({ x, y }));

describe('something drawn by hand', () => {
  test('is a proper circle when it’s nearly one', () => {
    const shape = shapeFrom(draw(around(240, 200)))!;
    expect(shape.shape).toBe('ellipse');
    expect(Math.abs(shape.width - 240)).toBeLessThan(12);
  });
  test('is a proper rectangle when it’s nearly one', () => {
    expect(shapeFrom(draw(at([40, 40], [360, 46], [356, 260], [44, 254])))!.shape).toBe('rectangle');
  });
  test('keeps its corners, with straight clean sides between them', () => {
    const shape = shapeFrom(draw(at([200, 30], [360, 260], [40, 250])))!;
    expect(shape.shape).toBe('drawn');
    expect(shape.points!.map(({ isCorner }) => isCorner)).toEqual([true, true, true]);
  });
  test('is joined up when it wasn’t quite, and only has a few points to move', () => {
    const shape = shapeFrom(draw(around(300, 200, 0.6), false))!;
    expect(shape.shape).toBe('drawn');
    expect(shape.points!.length).toBeGreaterThan(3);
    expect(shape.points!.length).toBeLessThanOrEqual(14);
    expect(shapePath(shape).endsWith('Z')).toBe(true);
  });
  test('is nothing at all when it’s only a dot', () => {
    expect(shapeFrom(at([10, 10], [12, 11], [11, 13], [10, 10]))).toBeNull();
    expect(shapeFrom([])).toBeNull();
  });
});

describe('what’s inside an area', () => {
  const box = { x: 100, y: 100, width: 200, height: 100 };
  const inside = (area: Shaped, ...places: [number, number][]) => at(...places).map((one) => isInShape(area, one));
  test('goes by its shape', () => {
    expect(inside(box, [105, 105], [200, 150], [99, 150])).toEqual([true, true, false]);
    expect(inside({ ...box, shape: 'ellipse' }, [105, 105], [200, 150], [99, 150])).toEqual([false, true, false]);
    const triangle = shapeThrough(at([100, 200], [200, 100], [300, 200]).map((one) => ({ ...one, isCorner: true })));
    expect(inside(triangle, [105, 105], [200, 150], [110, 195])).toEqual([false, true, true]);
  });
});

test('an area’s shape stays the same when it’s resized', () => {
  const area = shapeThrough(at([0, 0], [100, 0], [100, 50]).map((one) => ({ ...one, isCorner: true })));
  expect(area).toMatchObject({ x: 0, y: 0, width: 100, height: 50, shape: 'drawn' });
  expect(pointsOf({ ...area, x: 10, width: 200 }).map(({ x, y }) => [x, y])).toEqual([[10, 0], [210, 0], [210, 50]]);
  // Putting its points back makes the same area.
  expect(shapeThrough(pointsOf(area))).toEqual(area);
});

test('rectangles and circles have points as well, so they can be reshaped', () => {
  const box = { x: 0, y: 0, width: 200, height: 100 };
  expect(pointsOf(box).map(({ x, y, isCorner }) => [x, y, isCorner])).toEqual([[0, 0, true], [200, 0, true], [200, 100, true], [0, 100, true]]);
  expect(halfwaysOf(box).map(({ x, y }) => [x, y])).toEqual([[100, 0], [200, 50], [100, 100], [0, 50]]);
  const circle = pointsOf({ ...box, shape: 'ellipse' });
  expect(circle.map(({ isCorner }) => isCorner)).toEqual(Array(8).fill(false));
  // Turned into a drawn one, it still looks like the circle it was.
  const drawn = shapeThrough(circle);
  expect([drawn.width, drawn.height].map(Math.round)).toEqual([200, 100]);
  expect(isInShape(drawn, { x: 8, y: 8 })).toBe(false);
  expect(isInShape(drawn, { x: 40, y: 20 })).toBe(true);
});
