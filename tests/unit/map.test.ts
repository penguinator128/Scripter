import { expect, test } from 'vitest';
import { blankPerson, newRelationship, type Point } from '../../src/shared/film/people';
import type { Character } from '../../src/shared/script/cast';
import { arrangePeople, cardSize, mapLines, notConnected, placeCast } from '../../src/shared/script/map';

const names = (count: number) => Array.from({ length: count }, (_, index) => `PERSON ${index + 1}`);
const cast = (all: string[], places: Record<string, Point> = {}) =>
  all.map((name): Character => ({
    name, about: { ...blankPerson(name), at: places[name] ?? null }, speeches: [], scenes: [], heard: 'screen', isHere: true,
  }));

/** Whether any two cards touch. */
function hasOverlap(places: Point[]) {
  return places.some((one, index) =>
    places.slice(index + 1).some((other) => Math.abs(one.x - other.x) < cardSize.width && Math.abs(one.y - other.y) < cardSize.height),
  );
}

test('nobody’s card covers another, however many there are', () => {
  for (const count of [1, 2, 3, 5, 8, 13, 30]) {
    const all = names(count);
    expect(hasOverlap([...arrangePeople(all, []).values()])).toBe(false);
    const chain = all.slice(1).map((name, index) => newRelationship(all[index]!, name));
    const places = arrangePeople(all, chain);
    expect(places.size).toBe(count);
    expect(hasOverlap([...places.values()])).toBe(false);
    const half = arrangePeople(all, chain.slice(0, count / 2));
    expect(hasOverlap([...half.values()])).toBe(false);
  }
});

test('people who are connected sit next to each other, with everyone else underneath', () => {
  const [a, b, c, d, e] = names(5) as [string, string, string, string, string];
  const places = arrangePeople([a, b, c, d, e], [newRelationship(a, d), newRelationship(b, d)]);
  const lowest = Math.max(places.get(a)!.y, places.get(b)!.y, places.get(d)!.y);
  expect(places.get(c)!.y).toBeGreaterThan(lowest);
  expect(places.get(e)!.y).toBeGreaterThan(lowest);
});

test('there’s room to read how two people are connected, whichever way they sit', () => {
  for (const count of [2, 3, 4, 5, 6, 9, 14]) {
    const all = names(count);
    const chain = all.slice(1).map((name, index) => newRelationship(all[index]!, name, 'grew up together'));
    const people = placeCast(cast(all), chain);
    for (const { label, relationship } of mapLines(people, chain)) {
      const [width, height] = [relationship.label.length * 6, 16];
      const covered = people.filter(({ x, y }) => Math.abs(x - label.x) < (cardSize.width + width) / 2 && Math.abs(y - label.y) < (cardSize.height + height) / 2);
      expect(covered.map(({ character }) => character.name)).toEqual([]);
    }
  }
});

test('once anybody’s been moved, the others stay put and anyone new goes underneath', () => {
  const placed = placeCast(cast(['ANN', 'BO', 'CY'], { ANN: { x: 5, y: 10 }, BO: { x: 400, y: 200 } }), []);
  expect(placed.map(({ x, y }) => ({ x, y })).slice(0, 2)).toEqual([{ x: 5, y: 10 }, { x: 400, y: 200 }]);
  expect(placed[2]!.y).toBeGreaterThan(200 + cardSize.height);
});

test('a label slides along its line when something’s in the way', () => {
  const people = placeCast(cast(['ANN', 'BO', 'CY'], { ANN: { x: 0, y: 0 }, BO: { x: 1000, y: 0 }, CY: { x: 500, y: 0 } }), []);
  const [line] = mapLines(people, [newRelationship('ANN', 'BO', 'neighbours')]);
  expect(Math.abs(line!.label.x - 500)).toBeGreaterThan(cardSize.width / 2);
  expect(mapLines(people, [newRelationship('ANN', 'CY', 'x')])[0]!.label).toEqual({ x: 250, y: 0 });
  // Somebody who isn't in the film any more doesn't leave a line behind.
  expect(mapLines(people, [newRelationship('ANN', 'DEE', 'x')])).toEqual([]);
});

test('who somebody could still be connected to', () => {
  const all = cast(['ANN', 'BO', 'CY']);
  const relationships = [newRelationship('BO', 'ANN')];
  expect(notConnected(all, relationships, 'ANN').map(({ name }) => name)).toEqual(['CY']);
});
