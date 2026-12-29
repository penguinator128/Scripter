import { expect, test } from 'vitest';
import { closestTo, nextThatWay, type Way } from '../../src/shared/board/near';
import type { Point } from '../../src/shared/film/people';
import { nodeHeight, nodeWidth } from '../../src/shared/script/board';
import { settingsOf } from '../../src/shared/script/schema';
import { bigFilm } from '../helpers/big-film';

const ways: Record<string, Way> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

/** Everything you can't get to with the arrow keys, wherever you start. */
function outOfReach(spots: Map<string, Point>): string[] {
  const next = new Map([...spots.keys()].map((id) => [id, Object.values(ways).flatMap((way) => nextThatWay(spots, id, way) ?? [])]));
  return [...spots.keys()].flatMap((start) => {
    const seen = new Set([start]);
    // Anything added while it's going round is looked at too.
    for (const id of seen) for (const one of next.get(id)!) seen.add(one);
    return [...spots.keys()].filter((id) => !seen.has(id));
  });
}

test('goes to the nearest thing in a line before anything off to the side', () => {
  const spots = new Map([['here', { x: 0, y: 0 }], ['far', { x: 600, y: 0 }], ['near', { x: 200, y: 20 }], ['aside', { x: 60, y: 150 }], ['above', { x: 30, y: -300 }]]);
  const from = (way: string) => nextThatWay(spots, 'here', ways[way]!);
  expect([from('right'), from('down'), from('up'), from('left')]).toEqual(['near', 'aside', 'above', null]);
  expect(nextThatWay(spots, 'near', ways.right!)).toBe('far');
  // With nothing straight ahead, it's whatever's over that way at all.
  expect(nextThatWay(spots, 'aside', ways.left!)).toBe('here');
  expect(closestTo(spots, { x: 190, y: 0 })).toBe('near');
  expect(closestTo(new Map(), { x: 0, y: 0 })).toBeNull();
});

test('gets from anything to anything else, even when things are on top of each other', () => {
  // The same numbers every time, so a problem can be found again.
  let seed = 11;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let board = 0; board < 60; board++) {
    const isTidy = board % 2 === 0;
    const place = (size: number, step: number) => (isTidy ? Math.round((random() * size) / step) * step : random() * size);
    const spots = new Map(Array.from({ length: 3 + Math.floor(random() * 50) }, (_one, index) => [`${index}`, { x: place(2400, 240), y: place(1400, 140) }]));
    expect(outOfReach(spots)).toEqual([]);
  }
  const nodes = settingsOf(bigFilm()).boards.toSorted((one, two) => two.nodes.length - one.nodes.length)[0]!.nodes;
  expect(nodes.length).toBeGreaterThan(100);
  expect(outOfReach(new Map(nodes.map(({ id, x, y }) => [id, { x: x + nodeWidth / 2, y: y + nodeHeight / 2 }])))).toEqual([]);
});
