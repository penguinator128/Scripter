import { isBetween, type Point, type Relationship } from '../film/people';
import type { Character } from './cast';

// The character map: a card for each character, and a line between any two who are connected.

export const cardSize = { width: 170, height: 60 };
const gap = 30;
const perRow = 5;
/** How far apart two people who are connected go, so what connects them can be read. Either one's enough. */
const apart = { x: cardSize.width + 100, y: cardSize.height + 40 };

/** Somebody on the map, and the middle of their card. */
export interface Placed extends Point {
  character: Character;
}

const otherEnd = ({ from, to }: Relationship, name: string) => (from === name ? to : to === name ? from : null);

/**
 * Where everyone goes until you've moved them. People who are connected make a ring, next to
 * whoever they're connected to, and everyone else waits in rows underneath.
 */
export function arrangePeople(names: string[], relationships: Relationship[]): Map<string, Point> {
  const waiting = new Set(names);
  const ring: string[] = [];
  const visit = (name: string) => {
    if (!waiting.has(name)) return;
    const others = relationships.flatMap((one) => otherEnd(one, name) ?? []).filter((other) => names.includes(other));
    if (others.length === 0) return;
    waiting.delete(name);
    ring.push(name);
    others.forEach(visit);
  };
  names.forEach(visit);

  const places = new Map<string, Point>();
  // Wider than it is tall, like the cards.
  const circle = ring.map((_name, index): Point => {
    const angle = Math.PI + (index / ring.length) * 2 * Math.PI;
    return { x: Math.cos(angle), y: 0.62 * Math.sin(angle) };
  });
  const size = Math.max(
    ...circle.map(({ x, y }, index) => {
      const next = circle[(index + 1) % circle.length]!;
      return Math.min(apart.x / Math.abs(x - next.x), apart.y / Math.abs(y - next.y));
    }),
  );
  ring.forEach((name, index) => {
    const { x, y } = circle[index]!;
    places.set(name, { x: Math.round(x * size), y: Math.round(y * size) });
  });
  putInRows([...waiting], places);
  return places;
}

/** Puts people in rows under everyone who's already somewhere. */
function putInRows(names: string[], places: Map<string, Point>): void {
  const taken = [...places.values()];
  const middle = taken.length > 0 ? (Math.min(...taken.map(({ x }) => x)) + Math.max(...taken.map(({ x }) => x))) / 2 : 0;
  const top = taken.length > 0 ? Math.max(...taken.map(({ y }) => y)) + cardSize.height + 2 * gap : 0;
  const across = Math.min(perRow, names.length);
  names.forEach((name, index) => {
    const column = (index % perRow) - (across - 1) / 2;
    places.set(name, {
      x: Math.round(middle + column * (cardSize.width + gap)),
      y: top + Math.floor(index / perRow) * (cardSize.height + gap),
    });
  });
}

/** Everyone in their place. Once you've moved anybody, the others stay put, and anyone new goes underneath. */
export function placeCast(cast: Character[], relationships: Relationship[]): Placed[] {
  const moved = new Map(cast.flatMap(({ about: { name, at } }) => (at ? [[name, at] as const] : [])));
  const names = cast.map(({ about }) => about.name);
  let places = moved;
  if (moved.size === 0) places = arrangePeople(names, relationships);
  else putInRows(names.filter((name) => !moved.has(name)), places);
  return cast.map((character) => ({ character, ...places.get(character.about.name)! }));
}

/** A line between two people, and where its label fits without covering anything. */
export interface MapLine {
  relationship: Relationship;
  from: Placed;
  to: Placed;
  /** The middle of the label. */
  label: Point;
}

/** About how wide a label is, in the map's own pixels. */
const labelWidth = (text: string) => text.length * 6.4 + 12;
const labelHeight = 18;

interface Box extends Point {
  width: number;
  height: number;
}
/** How much two boxes cover each other, going by their middles. */
const overlap = (one: Box, other: Box) =>
  Math.max(0, (one.width + other.width) / 2 - Math.abs(one.x - other.x)) *
  Math.max(0, (one.height + other.height) / 2 - Math.abs(one.y - other.y));

export function mapLines(people: Placed[], relationships: Relationship[]): MapLine[] {
  const byName = new Map(people.map((one) => [one.character.about.name, one]));
  const taken: Box[] = people.map(({ x, y }) => ({ x, y, ...cardSize }));
  return relationships.flatMap((relationship) => {
    const from = byName.get(relationship.from);
    const to = byName.get(relationship.to);
    if (!from || !to) return [];
    const boxAt = (along: number): Box => ({
      x: from.x + (to.x - from.x) * along,
      y: from.y + (to.y - from.y) * along,
      width: labelWidth(relationship.label),
      height: labelHeight,
    });
    const covers = (box: Box) => taken.reduce((total, other) => total + overlap(box, other), 0);
    // The middle is best. If something's there, it slides along the line.
    let best = boxAt(0.5);
    for (const along of [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74]) {
      const box = boxAt(along);
      if (covers(box) < covers(best)) best = box;
      if (covers(best) === 0) break;
    }
    if (relationship.label.trim()) taken.push(best);
    return [{ relationship, from, to, label: { x: best.x, y: best.y } }];
  });
}

/** Everyone they could still be connected to. */
export const notConnected = (cast: Character[], relationships: Relationship[], name: string): Character[] =>
  cast.filter(({ about }) => about.name !== name && !relationships.some((one) => isBetween(one, name, about.name)));
