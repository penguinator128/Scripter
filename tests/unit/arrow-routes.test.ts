import { describe, expect, test } from 'vitest';
import type { Box } from '../../src/shared/board/routes';
import type { Point } from '../../src/shared/film/people';
import { type DrawnArrow, endsOf, type PlacedNote, pointedRow, routeArrows, settle, spreadOut, type Target } from '../../src/shared/script/arrow-routes';
import { characterWidth, layOut, margins, papers, rowHeight, type WordsOnRow } from '../../src/shared/script/layout';
import { columns } from '../../src/shared/script/wrap';
import { script, type TestLine } from '../helpers/script';

const long = 'A long walk along the harbour wall, past the nets and the pots, to where the last boat is always tied up, because nobody else will have that place, and then the whole way back again in the rain without saying a word to each other.';
const story: TestLine[] = [
  ['scene', 'EXT. HARBOUR - DAY'],
  ['action', long],
  ['action', 'Quiet.'],
  ['character', 'INES'],
  ['dialogue', 'You could have said something. Anything at all. Even about the weather.'],
  { left: [['character', 'INES'], ['dialogue', 'I did. Twice, in fact.']], right: [['character', 'TOMAS'], ['dialogue', 'You never listen to me.']] },
  ['transition', 'Cut to:'],
  ['scene', 'INT. BOAT SHED - NIGHT'],
  ['action', 'Two chairs. One lamp.'],
];
const doc = script(story, { paper: 'letter' });
const layout = layOut(doc);
const everything = layout.wordsAt(0, doc.content.size);
const topOf = (y: number) => margins.top + y * rowHeight;

/** Each word on the first page. */
const words = everything.flatMap((row) => {
  const text = doc.textBetween(row.from, row.to, undefined, '\n');
  return [...text.matchAll(/\S+/g)].map(({ index, 0: word }): WordsOnRow & { word: string } => {
    const left = row.left + columns(text.slice(0, index));
    return { ...row, word, from: row.from + index, to: row.from + index + word.length, left, right: left + columns(word) };
  });
});
const toWord = (row: WordsOnRow): Target => ({ kind: 'words', rows: [pointedRow(layout, row, topOf(row.y))] });
const find = (word: string) => words.find((one) => one.word === word)!;
const toLines = (first: number, last: number): Target => {
  const [from, to] = [everything[first]!, everything[last]!];
  return { kind: 'lines', parts: [{ ...endsOf(layout, 1, from.y, to.y), top: topOf(from.y), bottom: topOf(to.y) + rowHeight }] };
};
const note = (side: 'left' | 'right', y: number, targets: Target[], part: Partial<PlacedNote> = {}): PlacedNote => ({
  id: 'note', side, x: side === 'right' ? 594 : -142, y, width: 130, height: 46, arrows: targets.map((target, index) => ({ id: String(index), target })), ...part,
});

const stretches = ({ points }: DrawnArrow) => points.slice(1).map((to, index): [Point, Point] => [points[index]!, to]);
const between = (value: number, one: number, other: number, gap = 0) => value > Math.min(one, other) + gap && value < Math.max(one, other) - gap;
/** Whether two stretches cross. Only touching doesn't count. */
const crosses = ([a, b]: [Point, Point], [c, d]: [Point, Point]) => {
  const [isFlat, isOtherFlat] = [a.y === b.y, c.y === d.y];
  if (isFlat === isOtherFlat) return false;
  const [flat, tall] = isFlat ? [[a, b], [c, d]] : [[c, d], [a, b]];
  return between(tall[0]!.x, flat[0]!.x, flat[1]!.x, 0.1) && between(flat[0]!.y, tall[0]!.y, tall[1]!.y, 0.1);
};
/** The words an arrow runs over. */
const covered = (arrow: DrawnArrow) =>
  words.filter(({ y, left, right }) => {
    const [top, first, last] = [topOf(y), margins.left + left * characterWidth, margins.left + right * characterWidth];
    return stretches(arrow).some(([a, b]) =>
      a.y === b.y
        ? a.y > top + 1.5 && a.y < top + 11 && Math.min(a.x, b.x) < last - 0.5 && Math.max(a.x, b.x) > first + 0.5
        : a.x > first && a.x < last && Math.min(a.y, b.y) < top + 11 && Math.max(a.y, b.y) > top + 1.5,
    );
  });
const isOnEdge = ({ x, y }: Point, box: Box) =>
  (between(y, box.y, box.y + box.height, -0.6) && (Math.abs(x - box.x) < 0.6 || Math.abs(x - box.x - box.width) < 0.6)) ||
  (between(x, box.x, box.x + box.width) && (Math.abs(y - box.y) < 0.6 || Math.abs(y - box.y - box.height) < 0.6));

describe.each(['left', 'right'] as const)('from a note on the %s', (side) => {
  test.each([60, 200, 420, 700])('arrows get to every word without going over any others (note at %i)', (y) => {
    expect(words.length).toBeGreaterThan(80);
    for (const row of words) {
      const from = note(side, y, [toWord(row)]);
      const [arrow] = routeArrows([from], layout.paper);
      const { points, boxes } = arrow!;
      // It starts on the side facing the page, and only ever goes straight across, up or down.
      expect(points[0]!.x).toBe(side === 'right' ? from.x : from.x + from.width);
      expect(points[0]!.y).toBeGreaterThanOrEqual(y);
      expect(points[0]!.y).toBeLessThanOrEqual(y + from.height);
      for (const [a, b] of stretches(arrow!)) expect(a.x === b.x || a.y === b.y).toBe(true);
      // It ends on the box round the word, or just past the full stop after it.
      const end = points.at(-1)!;
      const near = isOnEdge(end, boxes[0]!) || (Math.abs(end.y - topOf(row.y) - 6) < 0.1 && Math.abs(end.x - boxes[0]!.x - (side === 'right' ? boxes[0]!.width : 0)) < 20);
      expect(near, row.word).toBe(true);
      expect(covered(arrow!).map(({ word }) => word), row.word).toEqual([]);
    }
  });

  test('several from one note never cross each other', () => {
    const some = ['harbour', 'Quiet.', 'something.', 'TOMAS', 'BOAT', 'lamp.'].map((word) => toWord(find(word)));
    for (const y of [60, 240, 330, 500]) {
      const arrows = routeArrows([note(side, y, some, { height: 60 })], layout.paper);
      expect(arrows).toHaveLength(6);
      const all = arrows.flatMap((arrow) => stretches(arrow).map((stretch) => ({ arrow, stretch })));
      const clashes = all.flatMap((one, index) => all.slice(index + 1).filter((other) => other.arrow !== one.arrow && crosses(one.stretch, other.stretch)));
      expect(clashes.map(({ arrow }) => arrow.id), `note at ${y}`).toEqual([]);
      expect(new Set(arrows.map(({ points }) => points[0]!.y)).size).toBe(6);
    }
  });

  test('they go round other notes', () => {
    const others = [230, 300, 370].map((y, index) => note(side, y, [], { id: `other ${index}` }));
    const far = note(side, 500, [toWord(find('Quiet.'))], { x: side === 'right' ? 640 : -200 });
    const [arrow] = routeArrows([...others, far], layout.paper);
    const tall = stretches(arrow!).filter(([a, b]) => a.x === b.x);
    expect(tall).toHaveLength(1);
    for (const { x, width } of others) expect(between(tall[0]![0].x, x, x + width)).toBe(false);
  });

  test('a bracket goes past everything on its lines, and the arrow meets it straight on if it can', () => {
    const all = toLines(0, 4);
    const [arrow] = routeArrows([note(side, 90, [all])], layout.paper);
    const [bracket] = arrow!.brackets;
    const xs = bracket!.map(({ x }) => x);
    // The heading has a number on both sides.
    if (side === 'right') expect(Math.min(...xs)).toBeGreaterThan(558 + characterWidth);
    else expect(Math.max(...xs)).toBeLessThan(54);
    expect(arrow!.points).toHaveLength(2);
    expect(arrow!.points[0]!.y).toBe(arrow!.points[1]!.y);
    // Beside a different part of the page, it goes up to it.
    const [other] = routeArrows([note(side, 600, [all])], layout.paper);
    expect(other!.points).toHaveLength(4);
    const spine = other!.brackets[0]![1]!.x;
    expect(Math.abs(other!.points.at(-1)!.x - spine)).toBeLessThan(1);
  });

  test('brackets on the same lines go outside each other, the longest furthest out', () => {
    const arrows = routeArrows([note(side, 90, [toLines(1, 5), toLines(2, 3)])], layout.paper);
    const [long, short] = arrows.map(({ brackets }) => brackets[0]![1]!.x);
    expect(side === 'right' ? long! - short! : short! - long!).toBeGreaterThanOrEqual(8);
  });
});

test('words next to the edge are reached straight along their row', () => {
  const [arrow] = routeArrows([note('right', topOf(find('Quiet.').y) - 10, [toWord(find('Quiet.'))])], layout.paper);
  expect(arrow!.points).toHaveLength(2);
  const [left] = routeArrows([note('left', topOf(find('Quiet.').y) - 10, [toWord(find('Quiet.'))])], layout.paper);
  expect(left!.points).toHaveLength(2);
});

test('words over two rows are met where they reach the edge nearest the note', () => {
  const row = everything.find(({ from, to }) => doc.textBetween(from, to).endsWith('pots,') || doc.textBetween(from, to).includes('nets'))!;
  const next = everything[everything.indexOf(row) + 1]!;
  const over = layout.wordsAt(row.to - 9, next.from + 4);
  expect(over).toHaveLength(2);
  const target: Target = { kind: 'words', rows: over.map((one) => pointedRow(layout, one, topOf(one.y))) };
  const [right] = routeArrows([note('right', 60, [target])], layout.paper);
  const [left] = routeArrows([note('left', 60, [target])], layout.paper);
  expect(right!.boxes).toHaveLength(2);
  expect(isOnEdge(right!.points.at(-1)!, right!.boxes[0]!) || right!.points.at(-1)!.y === topOf(row.y) + 6).toBe(true);
  expect(left!.points.at(-1)!.y).toBe(topOf(next.y) + 6);
});

test('it works on A4 too, which is narrower', () => {
  const small = layOut(script(story, { paper: 'a4' }));
  const [row] = small.wordsAt(1, 6);
  const target: Target = { kind: 'words', rows: [pointedRow(small, row!, topOf(row!.y))] };
  const [arrow] = routeArrows([{ ...note('right', 300, [target]), x: papers.a4.width - 18 }], small.paper);
  for (const { x } of arrow!.points) expect(x).toBeLessThanOrEqual(papers.a4.width - 18);
});

const at = (id: string, x: number, y: number, side: 'left' | 'right' = 'right') => ({ id, side, x, y, width: 100, height: 40 });

test('notes move down to keep off each other, and keep their order', () => {
  const spread = spreadOut([at('b', 594, 110), at('a', 594, 100), at('far', 720, 105), at('c', 640, 120), at('left', 594, 100, 'left'), at('later', 594, 400)]);
  expect(Object.fromEntries(spread.map(({ id, y }) => [id, y]))).toEqual({ a: 100, left: 100, far: 105, b: 146, c: 192, later: 400 });
});

test('letting go of a note puts it between the ones it’s between, even when those have moved down', () => {
  const notes = [at('a', 594, 100), at('b', 594, 104), at('c', 594, 104)];
  const shown = spreadOut(notes);
  expect(shown.map(({ y }) => y)).toEqual([100, 146, 192]);
  const real = new Map(notes.map(({ id, y }) => [id, y]));
  /** The order they're in once a new one's been let go at this height. */
  const orderAt = (y: number) => {
    const placed = settle(at('new', 600, y), shown, real);
    const list = notes.toSpliced(placed.before ? notes.findIndex(({ id }) => id === placed.before) : notes.length, 0, at('new', 600, placed.y));
    return spreadOut(list).map(({ id }) => id).join(' ');
  };
  expect(orderAt(90)).toBe('new a b c');
  expect(orderAt(119)).toBe('new a b c');
  expect(orderAt(121)).toBe('a new b c');
  expect(orderAt(160)).toBe('a new b c');
  expect(orderAt(170)).toBe('a b new c');
  expect(orderAt(230)).toBe('a b c new');
  // On its own, it stays exactly where it's put.
  expect(settle(at('new', 600, 170), [], real)).toEqual({ y: 170, before: null });
  expect(settle(at('new', -200, 170, 'left'), shown, real)).toEqual({ y: 170, before: null });
});
