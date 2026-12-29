import { expect, test } from 'vitest';
import { rulerStep, sizeOf } from '../../src/renderer/outline-zoom';

test('the outline fits your whole story in, as long as you can still read it', () => {
  expect(sizeOf(null, 800, 100)).toBe(8);
  // A few scenes aren't stretched right across the window.
  expect(sizeOf(null, 800, 10)).toBe(18);
  expect(sizeOf(null, 800, 0)).toBe(18);
  // A long script scrolls, unless you ask to see all of it.
  expect(sizeOf(null, 800, 1000)).toBe(3);
  expect(sizeOf('fit', 800, 1000)).toBe(0.8);
  expect(sizeOf(12, 800, 1000)).toBe(12);
  expect([sizeOf(0.01, 800, 10), sizeOf(500, 800, 10)]).toEqual([0.4, 40]);
});

test('the page numbers along the top never run into each other', () => {
  for (const size of [0.4, 0.8, 1.5, 3, 5, 8, 18, 40]) expect(rulerStep(size) * 8 * size).toBeGreaterThanOrEqual(34);
  expect([rulerStep(18), rulerStep(3), rulerStep(0.4)]).toEqual([1, 2, 20]);
});
