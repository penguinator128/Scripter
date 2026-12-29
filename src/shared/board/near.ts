import type { Point } from '../film/people';

/** Which way an arrow key goes: across, then down. */
export type Way = readonly [across: number, down: number];

/**
 * The nearest thing in a direction, for going around a board with the arrow keys. Whatever's more that
 * way than off to the side comes first, which means you can always get from anything to anything else.
 */
export function nextThatWay(spots: Map<string, Point>, from: string, [across, down]: Way): string | null {
  // Things in exactly the same place are told apart by which was added first.
  const all = [...spots].map(([id, { x, y }], index) => ({ id, x: x + index / 1000, y: y + index / 1000 }));
  const start = all.find(({ id }) => id === from);
  if (!start) return null;
  let best = { id: null as string | null, away: Infinity };
  for (const { id, x, y } of all) {
    const [right, under] = [x - start.x, y - start.y];
    const along = right * across + under * down;
    if (along <= 0) continue;
    const aside = Math.abs(right * down) + Math.abs(under * across);
    const away = Math.hypot(along, aside) + (aside <= along ? 0 : 1e6);
    if (away < best.away) best = { id, away };
  }
  return best.id;
}

/** Whatever's closest to a place. */
export function closestTo(spots: Map<string, Point>, { x, y }: Point): string | null {
  let best = { id: null as string | null, away: Infinity };
  for (const [id, spot] of spots) {
    const away = Math.hypot(spot.x - x, spot.y - y);
    if (away < best.away) best = { id, away };
  }
  return best.id;
}
