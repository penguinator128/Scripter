import type { Box } from '../board/routes';
import type { Point } from '../film/people';
import { characterWidth, type Layout, margins, type PaperSize, rowHeight, type WordsOnRow } from './layout';
import type { Sticky } from './stickies';
import type { PlacedTone } from './tones';
import { columns } from './wrap';

// Finds neat ways for arrows to go from sticky notes to the script. Everything's in points, and none
// of it knows about the screen, so notes are drawn the same way on a page you print.

/** How far across something goes. */
interface Across {
  first: number;
  last: number;
}

/** A row with words on it that an arrow points at. `first` and `last` are the ends of everything on the row. */
export interface PointedRow extends Across {
  top: number;
  left: number;
  right: number;
  /** Whether there's nothing on the row above or below, so an arrow can go through it. */
  isClearAbove: boolean;
  isClearBelow: boolean;
}

/** Some whole lines on one page that an arrow points at, and the ends of everything on them. */
export interface PointedLines extends Across {
  top: number;
  bottom: number;
}

export type Target = { kind: 'words'; rows: PointedRow[] } | { kind: 'lines'; parts: PointedLines[] };

/** A note that's been given its place, and what its arrows point at. */
export interface PlacedNote extends Box {
  id: string;
  side: Sticky['side'];
  arrows: { id: string; target: Target }[];
}

export interface DrawnArrow {
  id: string;
  note: string;
  /** From the note to what it points at. */
  points: Point[];
  /** Goes round the exact words, one on each row they're on. */
  boxes: Box[];
  /** Goes beside whole lines, one on each page they're on. */
  brackets: Point[][];
}

interface Ink {
  rows: Map<number, Across>;
  /** Rows inside the thin box round a quote. */
  boxed: Set<number>;
}
const known = new WeakMap<Layout, Map<number, Ink>>();

/** What's printed on each row of a page, counting scene numbers, stars and tone notes. */
function inkOn(layout: Layout, page: number, tones: PlacedTone[]): Ink {
  const pages = known.get(layout) ?? new Map<number, Ink>();
  known.set(layout, pages);
  const before = pages.get(page);
  if (before) return before;
  const ink: Ink = { rows: new Map(), boxed: new Set() };
  pages.set(page, ink);
  const add = (y: number, first: number, last: number) => {
    const now = ink.rows.get(y);
    ink.rows.set(y, now ? { first: Math.min(now.first, first), last: Math.max(now.last, last) } : { first, last });
  };
  const edge = across(layout.paper.columns);
  for (const { y, column, spans, sceneNumber, revision, box } of layout.rowsOn(page)) {
    if (box) {
      for (let row = y; row < y + box; row++) ink.boxed.add(row);
      continue;
    }
    const width = columns(spans.map(({ text }) => text).join(''));
    if (width === 0) continue;
    add(y, across(column), across(column + width));
    if (revision) add(y, across(column), edge + 6 + characterWidth);
    if (sceneNumber) add(y, margins.left / 2, edge + 18 + columns(sceneNumber) * characterWidth);
  }
  for (const { page: on, rows } of tones) {
    if (on !== page) continue;
    // They're most of the way into the blank row above or below.
    for (const { x, y, text } of rows) add(Math.floor((y - 3 - margins.top) / rowHeight), x, x + columns(text) * 4.5);
  }
  return ink;
}
const across = (column: number) => margins.left + column * characterWidth;

/**
 * Some words on a row, for an arrow to point at. `top` is wherever that row is drawn. With no gap
 * between pages, whatever's at the end of one is just above the start of the next.
 */
export function pointedRow(layout: Layout, { page, y, left, right }: WordsOnRow, top: number, tones: PlacedTone[] = [], hasGaps = true): PointedRow {
  const { rows } = inkOn(layout, page, tones);
  const words = { first: across(left), last: across(right) };
  const isClear = (row: number) => !rows.has(row) && (hasGaps || (row >= 0 && row < Math.max(...rows.keys())));
  return { ...(rows.get(y) ?? words), top, left: words.first, right: words.last, isClearAbove: isClear(y - 1), isClearBelow: isClear(y + 1) };
}

/** The ends of everything on some rows of a page. */
export function endsOf(layout: Layout, page: number, from: number, to: number, tones: PlacedTone[] = []): Across {
  const { rows, boxed } = inkOn(layout, page, tones);
  const ends = { first: Infinity, last: -Infinity };
  for (let y = from; y <= to; y++) {
    const [row, isBoxed] = [rows.get(y), boxed.has(y)];
    ends.first = Math.min(ends.first, row?.first ?? Infinity, isBoxed ? margins.left : Infinity);
    ends.last = Math.max(ends.last, row?.last ?? -Infinity, isBoxed ? across(layout.paper.columns) : -Infinity);
  }
  return ends;
}

type Beside = Box & Pick<Sticky, 'side'>;
const areInLine = (one: Beside, other: Beside) => one.side === other.side && one.x < other.x + other.width && other.x < one.x + one.width;

/**
 * Moves notes down just far enough that they aren't on top of each other. It never changes where they
 * really are. For two at the same height, the one that's first in the list goes first.
 */
export function spreadOut<T extends Beside>(notes: T[], gap = 6): T[] {
  const placed: T[] = [];
  for (const note of notes.toSorted((a, b) => a.y - b.y)) {
    let y = note.y;
    const isOn = (other: T) => areInLine(other, note) && other.y < y + note.height + gap && y < other.y + other.height + gap;
    for (let other = placed.find(isOn); other; other = placed.find(isOn)) y = other.y + other.height + gap;
    placed.push({ ...note, y });
  }
  return placed;
}

/**
 * Where a note goes when you let go of it among the others, which are where `spreadOut` put them.
 * It's before the first one whose middle is lower than its own top.
 */
export function settle(note: Beside & { id: string }, shown: (Beside & { id: string })[], real: Map<string, number>): { y: number; before: string | null } {
  const next = shown
    .filter((other) => other.id !== note.id && areInLine(other, note) && other.y + other.height / 2 > note.y)
    .sort((a, b) => a.y - b.y)[0];
  if (!next) return { y: note.y, before: null };
  return { y: Math.min(note.y, real.get(next.id)!), before: next.id };
}

const wordsBox = ({ top, left, right }: PointedRow): Box => ({ x: left - 1.5, y: top + 0.25, width: right - left + 3, height: rowHeight - 0.5 });

/** How far brackets are from the words, and from each other. */
const bracketGap = 8;
const bracketTick = 4;
/** How far apart arrows from the same note start, and go up or down. */
const startsApart = 6;
const lanesApart = 4;

/** Something to go down or up beside the script, at one distance from it. */
interface Run {
  x: number;
  from: number;
  to: number;
}
const isBeside = (one: Omit<Run, 'x'>, other: Omit<Run, 'x'>, gap = 0) => one.from < other.to + gap && other.from < one.to + gap;

/** How to get to something once you're level with the right place. */
interface Arrival {
  /** Anywhere from one of these to the other would do. */
  from: number;
  to: number;
  /** Where in there looks best. */
  best: number;
  /** The rest of the way, once the arrow's at the height it chose. */
  end: (y: number) => Point[];
}

/** Draws every arrow. Notes on the left are worked out as if they were on the right, then turned round. */
export function routeArrows(notes: PlacedNote[], paper: PaperSize): DrawnArrow[] {
  return [
    ...routeSide(notes.filter(({ side }) => side === 'right'), paper.width - 30),
    ...routeSide(notes.filter(({ side }) => side === 'left').map(turnNote), -10).map(turnArrow),
  ];
}

/** `limit` is as near to the words as an arrow can go up or down. */
function routeSide(notes: PlacedNote[], limit: number): DrawnArrow[] {
  const lanes: Run[] = [];
  const rows: Run[] = [];
  const brackets = placeBrackets(notes);
  return notes.flatMap(({ id: note, arrows, ...box }) => {
    const inset = Math.min(8, box.height / 2);
    const [top, bottom] = [box.y + inset, box.y + box.height - inset];
    const middle = (top + bottom) / 2;
    const ways = arrows.flatMap(({ id, target }) => {
      const parts = brackets.get(id) ?? [];
      const choices = target.kind === 'words' ? waysTo(target.rows[0]) : parts.map(wayToBracket);
      if (choices.length === 0) return [];
      /** How far up or down it has to go. */
      const climb = ({ from, to }: Arrival) => Math.max(0, from - bottom, top - to);
      const way = choices.reduce((best, one) => (climb(one) < climb(best) ? one : best));
      const isLevel = climb(way) === 0;
      const [low, high] = [Math.max(way.from, top), Math.min(way.to, bottom)];
      // A long bracket is met near its closest end, so the arrow doesn't go past it for nothing.
      const near = middle < way.from ? Math.min(way.best, way.from + 18) : Math.max(way.best, way.to - 18);
      return [{ id, target, parts, way, y: isLevel ? Math.min(high, Math.max(low, way.best)) : near, isLevel }];
    });

    // Arrows that go straight across keep a little apart, if there's room to.
    const starts = new Map<string, number>();
    for (const one of ways.filter(({ isLevel }) => isLevel).sort((a, b) => a.way.to - a.way.from - (b.way.to - b.way.from))) {
      const isFree = (y: number) => [...starts.values()].every((other) => Math.abs(other - y) >= 5);
      const [low, high] = [Math.max(one.way.from, top), Math.min(one.way.to, bottom)];
      one.y = [0, 6, -6, 12, -12].map((by) => one.y + by).find((y) => y >= low && y <= high && isFree(y)) ?? one.y;
      starts.set(one.id, one.y);
    }
    /** The one that goes furthest starts nearest the end of the note, and none start past one that goes straight, so they never cross. */
    const start = (some: typeof ways, first: number, last: number) => {
      const step = Math.min(startsApart, Math.max(0, Math.abs(last - first)) / Math.max(1, some.length - 1)) * Math.sign(last - first);
      some.forEach(({ id }, index) => starts.set(id, first + index * step));
    };
    const up = ways.filter(({ isLevel, y }) => !isLevel && y < middle).sort((a, b) => a.y - b.y);
    const down = ways.filter(({ isLevel, y }) => !isLevel && y >= middle).sort((a, b) => b.y - a.y);
    const level = [...starts.values()];
    start(up, Math.min(top, ...level.map((y) => Math.max(box.y + 2, y - 5))), Math.min(bottom, ...level.map((y) => y - 3)));
    start(down, Math.max(bottom, ...level.map((y) => Math.min(box.y + box.height - 2, y + 5))), Math.max(top, ...level.map((y) => y + 3)));

    const drawn = new Map<string, DrawnArrow>();
    for (const { id, target, parts, way, y: best, isLevel } of [...ways.filter((one) => one.isLevel), ...up, ...down]) {
      const from = starts.get(id)!;
      // Two arrows through the same blank row go beside each other.
      const reach = way.end(best).at(-1)!.x;
      const isTaken = (y: number) => rows.some((row) => row.x > reach && Math.abs(row.from - y) < 2);
      const y = isLevel || way.from !== way.to || !isTaken(best) ? best : ([3, -3].map((by) => best + by).find((one) => !isTaken(one)) ?? best);
      if (way.from === way.to) rows.push({ x: box.x, from: y, to: y });
      const points: Point[] = [{ x: box.x, y: from }];
      if (Math.abs(from - y) > 0.5) {
        const run = { from: Math.min(from, y), to: Math.max(from, y) };
        const edge = Math.min(box.x, ...notes.filter((other) => isBeside({ from: other.y, to: other.y + other.height }, run, 3)).map((other) => other.x));
        let x = Math.max(limit, edge - 5);
        while (x - lanesApart >= limit && lanes.some((lane) => Math.abs(lane.x - x) < 3 && isBeside(lane, run, 2))) x -= lanesApart;
        lanes.push({ x, ...run });
        points.push({ x, y: from }, { x, y });
      }
      const boxes = target.kind === 'words' ? target.rows.map(wordsBox) : [];
      drawn.set(id, { id, note, points: [...points, ...way.end(y)], boxes, brackets: parts.map(drawBracket) });
    }
    return arrows.flatMap(({ id }) => drawn.get(id) ?? []);
  });
}

/** Every way to the words on a row: straight to them, through a blank row, or else between two rows of words. */
function waysTo(row: PointedRow | undefined): Arrival[] {
  if (!row) return [];
  const { top, left, right, last, isClearAbove, isClearBelow } = row;
  const bottom = top + rowHeight;
  const at = (y: number, end: Arrival['end']): Arrival => ({ from: y, to: y, best: y, end });
  // A full stop or a closing quote after them doesn't get in the way.
  if (last - right < 2.5 * characterWidth) return [at(top + rowHeight / 2, (y) => [{ x: Math.max(right, last) + 1.5, y }])];
  const middle = (left + right) / 2;
  const over = isClearAbove ? [at(top - 8, (y) => [{ x: middle, y }, { x: middle, y: top }])] : [];
  const under = isClearBelow ? [at(bottom + 8, (y) => [{ x: middle, y }, { x: middle, y: bottom }])] : [];
  if (over.length + under.length > 0) return [...over, ...under];
  return [top, bottom].map((edge) => at(edge, (y) => [{ x: right + 1.5, y }]));
}

type Bracket = PointedLines & { x: number };

/** Shorter brackets go nearer the words, and longer ones outside them. */
function placeBrackets(notes: PlacedNote[]): Map<string, Bracket[]> {
  const parts = notes.flatMap(({ arrows }) => arrows.flatMap(({ id, target }) => (target.kind === 'lines' ? target.parts.map((part) => ({ id, part })) : [])));
  const placed: Run[] = [];
  const found = new Map<string, Bracket[]>();
  for (const { id, part } of parts.toSorted((a, b) => a.part.bottom - a.part.top - (b.part.bottom - b.part.top))) {
    const run = { from: part.top, to: part.bottom };
    const inside = placed.filter((other) => isBeside(other, run));
    const x = Math.max(part.last + bracketGap, ...inside.map((other) => other.x + bracketGap));
    placed.push({ x, ...run });
    found.set(id, [...(found.get(id) ?? []), { ...part, x }]);
  }
  return found;
}

const wayToBracket = ({ x, top, bottom }: Bracket): Arrival => ({ from: top + 3, to: bottom - 3, best: (top + bottom) / 2, end: (y) => [{ x: x + 0.5, y }] });

const drawBracket = ({ x, top, bottom }: Bracket): Point[] => [
  { x: x - bracketTick, y: top + 1 },
  { x, y: top + 1 },
  { x, y: bottom - 1 },
  { x: x - bracketTick, y: bottom - 1 },
];

// Turning everything round, for notes on the left

const turnPoint = ({ x, y }: Point): Point => ({ x: -x, y });
const turnBox = <T extends Box>(box: T): T => ({ ...box, x: -box.x - box.width });
const turnAcross = <T extends Across>(one: T): T => ({ ...one, first: -one.last, last: -one.first });

function turnTarget(target: Target): Target {
  if (target.kind === 'lines') return { kind: 'lines', parts: target.parts.map(turnAcross) };
  // The end of what it points at is nearest, so that comes first.
  const rows = target.rows.toReversed().map((row) => ({ ...turnAcross(row), left: -row.right, right: -row.left }));
  return { kind: 'words', rows };
}
const turnNote = (note: PlacedNote): PlacedNote => ({ ...turnBox(note), arrows: note.arrows.map(({ id, target }) => ({ id, target: turnTarget(target) })) });
const turnArrow = (arrow: DrawnArrow): DrawnArrow => ({
  ...arrow,
  points: arrow.points.map(turnPoint),
  boxes: arrow.boxes.map(turnBox),
  brackets: arrow.brackets.map((points) => points.map(turnPoint)),
});
