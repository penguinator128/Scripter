import { describe, expect, test } from 'vitest';
import type { Box, Joined } from '../../src/shared/board/routes';
import { type TidyBox, tidy } from '../../src/shared/board/tidy';

const box = (x: number, y: number, height = 80, isFixed = false): TidyBox => ({ x, y, width: 180, height, isFixed });
const joined = (...pairs: string[]): Joined[] => pairs.map((pair) => ({ id: pair, from: pair[0]!, to: pair[1]! }));
const isOn = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('a board with nothing wrong with it isn’t touched', () => {
  const boxes = new Map([['a', box(0, 0)], ['b', box(260, 0)], ['c', box(520, 0)]]);
  expect(tidy(boxes, joined('ab', 'bc', 'ac'))).toEqual({ moves: new Map(), before: 0, after: 0 });
});

test('a node on top of another one moves just far enough', () => {
  const boxes = new Map([['a', box(0, 0)], ['b', box(120, 40)], ['c', box(360, 0)]]);
  const { moves, before, after } = tidy(boxes, joined('ab', 'bc'));
  expect([before, after, moves.size]).toEqual([1, 0, 1]);
  const [id, to] = [...moves][0]!;
  const from = boxes.get(id)!;
  expect(Math.abs(to.x - from.x) + Math.abs(to.y - from.y)).toBeLessThanOrEqual(80);
});

test('a locked node stays put, and the other one moves', () => {
  const boxes = new Map([['a', box(0, 0, 80, true)], ['b', box(120, 40)], ['c', box(360, 0)]]);
  expect([...tidy(boxes, joined('ab', 'bc')).moves.keys()]).toEqual(['b']);
  const both = new Map([['a', box(0, 0, 80, true)], ['b', box(120, 40, 80, true)]]);
  expect(tidy(both, joined('ab'))).toEqual({ moves: new Map(), before: 1, after: 1 });
});

test('nothing gets pushed into an area', () => {
  const area = { x: -40, y: -400, width: 800, height: 390 };
  const boxes = new Map([['a', box(0, 0, 80, true)], ['b', box(20, 0)]]);
  const { moves, after } = tidy(boxes, [], [area]);
  expect(after).toBe(0);
  expect(isOn({ ...boxes.get('b')!, ...moves.get('b') }, area)).toBe(false);
  // Without it, just above would have been as near.
  expect(tidy(new Map([['a', box(0, 0, 80, true)], ['b', box(0, -20)]]), []).moves.get('b')!.y).toBeLessThan(0);
});

describe('a tangle', () => {
  const boxes = new Map([
    ['a', box(0, 0)], ['b', box(240, 0)], ['c', box(480, 0)], ['d', box(0, 140)],
    ['e', box(240, 160, 180)], ['f', box(480, 140)], ['g', box(720, 60)], ['h', box(720, 220)],
  ]);
  const links = joined('ab', 'bc', 'ac', 'ad', 'de', 'ef', 'cf', 'cg', 'fg', 'ga', 'gh', 'ha', 'be', 'bf');
  const { moves, before, after } = tidy(boxes, links);
  test('comes undone with a few small moves', () => {
    expect(before).toBeGreaterThan(3);
    expect(after).toBeLessThan(before / 2);
    expect(moves.size).toBeLessThanOrEqual(3);
    for (const [id, to] of moves) {
      const from = boxes.get(id)!;
      expect(Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y))).toBeLessThanOrEqual(120);
      expect([to.x % 20, to.y % 20].map(Math.abs)).toEqual([0, 0]);
    }
  });
  test('is the same however many times you do it', () => {
    expect(tidy(boxes, links)).toEqual({ moves, before, after });
    const tidied = new Map([...boxes].map(([id, one]) => [id, { ...one, ...moves.get(id) }]));
    expect(tidy(tidied, links)).toMatchObject({ before: after });
  });
});
