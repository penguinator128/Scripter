import { describe, expect, test } from 'vitest';
import { type Box, clearOf, crossingsIn, drawRoute, type Joined, middleOf, overlapOf, type Route, routeLinks } from '../../src/shared/board/routes';

const box = (x: number, y: number, height = 80): Box => ({ x, y, width: 180, height });
const joined = (...pairs: string[]): Joined[] => pairs.map((pair) => ({ id: pair, from: pair[0]!, to: pair[1]! }));

/** Whether a line goes anywhere inside a box, not counting its edge. */
const isInside = ({ points }: Route, { x, y, width, height }: Box) =>
  points.slice(1).some((to, index) => {
    const from = points[index]!;
    return (
      Math.min(from.x, to.x) < x + width && Math.max(from.x, to.x) > x && Math.min(from.y, to.y) < y + height && Math.max(from.y, to.y) > y
    );
  });
const lengthOf = ({ points }: Route) =>
  points.slice(1).reduce((sum, to, index) => sum + Math.abs(to.x - points[index]!.x) + Math.abs(to.y - points[index]!.y), 0);

/** The same muddle every time. */
function muddle(seed: number, count: number, joins: number): { boxes: Map<string, Box>; links: Joined[] } {
  let now = seed;
  const random = (most: number) => {
    now = (now * 1103515245 + 12345) & 0x7fffffff;
    return Math.floor((now / 0x7fffffff) * most);
  };
  const boxes = new Map(
    Array.from({ length: count }, (_one, index) => [
      `${index}`,
      box((index % 6) * 260 + random(4) * 20, Math.floor(index / 6) * 180 + random(4) * 20, 80 + random(3) * 20),
    ]),
  );
  const links = Array.from({ length: joins }, (_one, index) => ({ id: `line-${index}`, from: `${random(count)}`, to: `${random(count)}` }));
  return { boxes, links: links.filter(({ from, to }) => from !== to) };
}

test('two nodes side by side are joined by one straight line', () => {
  const [route] = routeLinks(new Map([['a', box(0, 0)], ['b', box(260, 0)]]), joined('ab'));
  expect(route).toEqual({ id: 'ab', points: [{ x: 180, y: 40 }, { x: 260, y: 40 }], isForced: false });
});

test('a line goes around a node that’s in the way', () => {
  const boxes = new Map([['a', box(0, 0)], ['b', box(260, 0)], ['c', box(520, 0)]]);
  const [route] = routeLinks(boxes, joined('ac'));
  expect(route!.isForced).toBe(false);
  expect(route!.points.length).toBeGreaterThan(2);
  expect(isInside(route!, boxes.get('b')!)).toBe(false);
});

test('no line on a busy board ever goes through a node', () => {
  for (const seed of [1, 2, 3, 4]) {
    const { boxes, links } = muddle(seed, 24, 30);
    const routes = routeLinks(boxes, links);
    expect(routes.map(({ id }) => id)).toEqual(links.map(({ id }) => id));
    for (const route of routes) {
      expect(route.isForced).toBe(false);
      expect([...boxes].filter(([, one]) => isInside(route, one)).map(([id]) => `${route.id} through ${id}`)).toEqual([]);
      // It only goes across and down.
      expect(route.points.slice(1).every((to, index) => to.x === route.points[index]!.x || to.y === route.points[index]!.y)).toBe(true);
    }
  }
  // It's quick by itself, but not on a computer that's building the app at the same time.
}, 30_000);

test('lots of lines can go in and out of one node, each in its own place', () => {
  const boxes = new Map([['a', box(0, 0)], ['b', box(0, 120)], ['c', box(0, 240)], ['m', box(300, 120)], ['x', box(600, 0)], ['y', box(600, 120)], ['z', box(600, 240)]]);
  const routes = routeLinks(boxes, joined('am', 'bm', 'cm', 'mx', 'my', 'mz'));
  const places = [...routes.slice(0, 3).map(({ points }) => points.at(-1)!), ...routes.slice(3).map(({ points }) => points[0]!)];
  expect(new Set(places.map(({ x, y }) => `${x} ${y}`)).size).toBe(6);
  expect(crossingsIn(routes)).toEqual([]);
  routes.forEach((one, index) => routes.slice(index + 1).forEach((other) => expect(overlapOf(one, other)).toBe(0)));
});

test('nodes that are on top of each other still have a line, straight between them', () => {
  const [route] = routeLinks(new Map([['a', box(0, 0)], ['b', box(20, 10)]]), joined('ab'));
  expect(route!.points.length).toBeGreaterThan(1);
  const [small] = routeLinks(new Map([['a', { x: 0, y: 0, width: 300, height: 300 }], ['b', box(60, 100)]]), joined('ab'));
  expect(small).toMatchObject({ isForced: true });
  expect(small!.points).toHaveLength(2);
});

describe('where two lines have to cross', () => {
  const boxes = new Map([['a', box(0, 0)], ['b', box(0, 200)], ['c', box(400, 0)], ['d', box(400, 200)]]);
  const routes = routeLinks(boxes, joined('ad', 'bc'));
  const crossings = crossingsIn(routes);
  test('the later one goes over the top', () => {
    expect(crossings).toHaveLength(1);
    expect(crossings[0]).toMatchObject({ under: 'ad', over: 'bc' });
  });
  test('the lower one has a small break in it', () => {
    const [under, over] = routes;
    const pieces = (path: string) => path.split('M').length - 1;
    expect(pieces(drawRoute(under!.points, crossings))).toBe(2);
    expect(pieces(drawRoute(over!.points))).toBe(1);
  });
});

describe('while something’s dragged', () => {
  const boxes = new Map([['a', box(0, 0)], ['b', box(400, 0)], ['c', box(0, 400)], ['d', box(400, 400)], ['e', box(800, 200)]]);
  const links = joined('ab', 'cd');
  const routes = routeLinks(boxes, links);
  const drag = (to: Partial<Box>) => {
    const next = new Map(boxes).set('e', { ...boxes.get('e')!, ...to });
    const kept = clearOf(routes, links, next, new Set(['e']));
    return { kept: [...kept.keys()], routes: routeLinks(next, links, kept) };
  };
  test('lines that have nothing to do with it stay exactly as they are', () => {
    const { kept, routes: now } = drag({ x: 600 });
    expect(kept).toEqual(['ab', 'cd']);
    expect(now).toEqual(routes);
  });
  test('a line it’s in the way of goes around it, and is back as it was afterwards', () => {
    const { kept, routes: now } = drag({ x: 200, y: 0 });
    expect(kept).toEqual(['cd']);
    expect(now[1]).toBe(routes[1]);
    expect(lengthOf(now[0]!)).toBeGreaterThan(lengthOf(routes[0]!));
    expect(drag({}).routes).toEqual(routes);
  });
});

test('a line’s label goes halfway along it', () => {
  expect(middleOf([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 40 }])).toEqual({ x: 70, y: 0 });
});
