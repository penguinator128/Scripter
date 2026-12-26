import { Fragment, type Node } from 'prosemirror-model';
import { baseline, characterWidth, type Layout, margins, type Row, rowHeight, type RowPlace } from './layout';
import { characterName, eachLine } from './scenes';
import { lineOf, newId, newLine } from './schema';
import { columns, wrap } from './wrap';

/**
 * How somebody says a few words, such as (getting quieter). It's printed tiny and grey, in space
 * that's already empty, so it never takes up a row or moves a page break.
 */
export interface Tone {
  id: string;
  /** How it starts, printed above the words. */
  above: string;
  /** How it changes, printed below them. */
  below: string;
  from: number;
  to: number;
  /** The words it's about. */
  text: string;
  /** The line it starts in. */
  line: string;
  /** Who's speaking. */
  name: string;
}

interface Segment {
  id: string;
  above: string;
  below: string;
  from: number;
  to: number;
}

const known = new WeakMap<Node, Segment[]>();

/** The parts of one line with a tone. They're remembered until it changes, so typing stays quick. */
function segmentsIn(line: Node): Segment[] {
  let segments = known.get(line);
  if (segments) return segments;
  segments = [];
  line.forEach((node, from) => {
    for (const { type, attrs } of node.marks) {
      if (type.name === 'tone') segments!.push({ id: attrs.id, above: attrs.above, below: attrs.below, from, to: from + node.nodeSize });
    }
  });
  known.set(line, segments);
  return segments;
}

/** Every tone note in the script, in order. */
export function listTones(doc: Node): Tone[] {
  const tones: Tone[] = [];
  // The ones in this speech so far. Part of the words might be in bold, or in the next line.
  let speech = new Map<string, Tone>();
  let name = '';
  eachLine(doc, (line, pos) => {
    const { id: lineId, type } = lineOf(line);
    if (type !== 'dialogue') {
      if (type === 'parenthetical') return;
      speech = new Map();
      name = type === 'character' ? characterName(line.textContent) : '';
      return;
    }
    for (const { id, above, below, from, to } of segmentsIn(line)) {
      const text = line.textBetween(from, to, undefined, '\n');
      const before = speech.get(id);
      if (before) {
        const gap = before.to <= pos ? ' ' : line.textBetween(Math.max(0, before.to - pos - 1), from, undefined, '\n');
        Object.assign(before, { to: pos + 1 + to, text: before.text + gap + text });
        continue;
      }
      const tone = { id, above, below, from: pos + 1 + from, to: pos + 1 + to, text, line: lineId, name };
      speech.set(id, tone);
      tones.push(tone);
    }
  });
  return tones;
}

/** What's printed, whichever way it was typed. */
export const inBrackets = (text: string): string => `(${text.trim().replace(/^\((.*)\)$/s, '$1').replace(/\s+/g, ' ').trim()})`;

/** The script with every tone note as an ordinary parenthetical, for anywhere that can't print tiny words. */
export function writeTonesOut(doc: Node): Node {
  const tones = listTones(doc);
  if (tones.length === 0) return doc;
  const linesFor = (line: Node, pos: number): Node[] => {
    if (lineOf(line).type !== 'dialogue') return [line];
    const [start, end] = [pos + 1, pos + 1 + line.content.size];
    const cuts = tones
      .flatMap(({ above, below, from, to }) => [
        ...(below.trim() && start < to && to <= end ? [{ at: to - start, text: below }] : []),
        ...(above.trim() && start <= from && from < end ? [{ at: from - start, text: above }] : []),
      ])
      .sort((a, b) => a.at - b.at);
    if (cuts.length === 0) return [line];
    const lines: Node[] = [];
    const add = (from: number, to: number) => {
      const words = line.textBetween(from, to, undefined, '\n');
      if (!words.trim()) return;
      const part = line.cut(from + words.length - words.trimStart().length, to - (words.length - words.trimEnd().length));
      const isFirst = lines.every((one) => lineOf(one).type !== 'dialogue');
      lines.push(isFirst ? part : part.type.create({ ...part.attrs, id: newId() }, part.content));
    };
    let at = 0;
    for (const { at: next, text } of cuts) {
      add(at, next);
      lines.push(newLine('parenthetical', inBrackets(text)));
      at = next;
    }
    add(at, line.content.size);
    return lines;
  };
  const inside = (parent: Node, start: number): Node => {
    const nodes: Node[] = [];
    parent.forEach((node, offset) => {
      if (node.type.name === 'line') nodes.push(...linesFor(node, start + offset));
      else nodes.push(node.type.name === 'omitted' ? node : inside(node, start + offset + 1));
    });
    return parent.copy(Fragment.from(nodes));
  };
  return inside(doc, 0);
}

/** In points. The script itself is 12. */
export const toneSize = 7.5;
export const toneColour = '#777a81';
const letter = (toneSize / 12) * characterWidth;
/** From the top of the letters down to the line they sit on, and from there to the bottom of a comma. */
export const toneRise = (toneSize / 12) * baseline;
const toneDrop = 1.8;
const leading = 7.8;

/** A tone note at an exact place on a page, in points from the top left. */
export interface PlacedTone {
  id: string;
  side: 'above' | 'below';
  page: number;
  /** The row of the script it goes with. */
  at: RowPlace;
  /** Each row of the note: where it starts, and the line its letters sit on. */
  rows: { text: string; x: number; y: number }[];
  /** Shows which word it means, when it's beside the row instead of right next to the word. */
  tick: { x: number; y: number } | null;
}

export const tickSize = { width: 0.7, height: 9 };

interface Area {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const apart = 3;
const touches = (one: Area, other: Area) =>
  one.left < other.right + apart && other.left < one.right + apart && one.top < other.bottom && other.top < one.bottom;
const widthOf = (text: string) => columns(text) * letter;
const topOf = (y: number) => margins.top + y * rowHeight;
const across = (column: number) => margins.left + column * characterWidth;

const inked = new WeakMap<Row[], Area[]>();
/** Everywhere on a page that has something printed already. `edge` is where the words stop. */
function inkOf(rows: Row[], edge: number): Area[] {
  let areas = inked.get(rows);
  if (areas) return areas;
  const wide = (text: string) => columns(text) * characterWidth;
  areas = rows.flatMap(({ y, column, spans, box, revision, sceneNumber }) => {
    if (box) return [{ left: across(0), right: edge, top: topOf(y), bottom: topOf(y + box) }];
    const band = { top: topOf(y) + 1, bottom: topOf(y) + 11.6 };
    return [
      { left: across(column), right: across(column) + spans.reduce((total, { text }) => total + wide(text), 0), ...band },
      ...(revision ? [{ left: edge + 6, right: edge + 13, ...band }] : []),
      ...(sceneNumber ? [{ left: margins.left / 2, right: margins.left / 2 + wide(sceneNumber), ...band }, { left: edge + 18, right: edge + 18 + wide(sceneNumber), ...band }] : []),
    ];
  });
  inked.set(rows, areas);
  return areas;
}

/** Finds room for every tone note, beside or between what's already there. */
export function placeTones(doc: Node, layout: Layout): PlacedTone[] {
  const { width: paperWidth, columns: pageColumns } = layout.paper;
  const placed: PlacedTone[] = [];
  const taken = new Map<number, Area[]>();
  const rowsOn = new Map<number, Row[]>();
  const areasOn = (page: number): Area[] => {
    let areas = taken.get(page);
    if (areas) return areas;
    const rows = layout.rowsOn(page);
    areas = [...inkOf(rows, across(pageColumns))];
    taken.set(page, areas);
    rowsOn.set(page, rows);
    return areas;
  };
  const areaOf = ({ text, x, y }: PlacedTone['rows'][number]): Area => ({ left: x, right: x + widthOf(text), top: y - toneRise, bottom: y + toneDrop });
  /** How many times a note would run into something that's already there. */
  const clashes = (page: number, rows: PlacedTone['rows']) => {
    const areas = areasOn(page);
    return rows.reduce((total, row) => total + areas.filter((area) => touches(areaOf(row), area)).length, 0);
  };
  const place = (tone: PlacedTone) => {
    placed.push(tone);
    areasOn(tone.page).push(...tone.rows.map(areaOf));
  };
  /** As far right as a note can go, which is short of any star that marks a change. */
  const furthest = (page: number, y: number) => {
    areasOn(page);
    const hasStar = rowsOn.get(page)!.some((row) => row.revision && Math.abs(row.y - y) < 2);
    return hasStar ? across(pageColumns) + 3 : paperWidth - 22;
  };

  const beside: { id: string; side: PlacedTone['side']; at: RowPlace; text: string; tick: number | null }[] = [];
  for (const { id, above, below, from, to } of listTones(doc)) {
    for (const side of ['above', 'below'] as const) {
      const words = side === 'above' ? above : below;
      const at = words.trim() ? layout.rowAt(side === 'above' ? from : to - 1) : null;
      if (!at) continue;
      const { page, y, pos, line } = at;
      const text = inBrackets(words);
      const said = line.textBetween(0, line.content.size, undefined, '\n');
      const xAt = (offset: number) => across(at.column + columns(said.slice(at.from, Math.max(at.from, offset))));
      const start = xAt(from - pos - 1);
      const limit = furthest(page, y);
      const fits = (x: number, baselineY: number) => {
        const rows = [{ text, x, y: baselineY }];
        return x + widthOf(text) <= limit && clashes(page, rows) === 0 ? rows : null;
      };
      const top = topOf(y);
      let rows: PlacedTone['rows'] | null = null;
      if (side === 'above' && !at.isAfterBreak) {
        rows = fits(start, top - toneDrop);
        // A short name leaves plenty of room beside it, right above what's said.
        const over = rowsOn.get(page)!.filter((row) => row.y === y - 1 && across(row.column) < across(at.right) && row.column >= at.left);
        if (!rows && at.row === 0 && from - pos - 1 === at.from && over.length > 0) {
          const { column, spans } = over.at(-1)!;
          const end = across(column + spans.reduce((total, { text }) => total + columns(text), 0));
          rows = fits(end + characterWidth, top - rowHeight + baseline);
        }
      } else if (side === 'below' && !at.isBeforeBreak) {
        rows = fits(start, top + rowHeight + toneRise + 0.8);
      }
      if (rows) {
        place({ id, side, page, at, rows, tick: null });
        continue;
      }
      const isAtEdge = side === 'above' ? from - pos - 1 <= at.from : !said.slice(to - pos - 1, at.to).trim();
      const word = side === 'above' ? start - characterWidth / 2 : xAt(to - pos - 1) + characterWidth / 2;
      beside.push({ id, side, at, text, tick: isAtEdge ? null : word });
    }
  }

  // Anything left goes beside its row. Several on the same row are stacked, first to last.
  const sameRow = new Map<string, typeof beside>();
  for (const note of beside) {
    const key = `${note.at.page} ${note.at.y} ${note.at.left}`;
    sameRow.set(key, [...(sameRow.get(key) ?? []), note]);
  }
  for (const notes of sameRow.values()) {
    const { page, y, line, column, from, to, left, right } = notes[0]!.at;
    const level = topOf(y) + baseline;
    const limit = furthest(page, y);
    const said = line.textBetween(from, to, undefined, '\n').trimEnd();
    const setOut = (x: number | null, room: number, shift = 0) => {
      const wrapped = notes.map(({ text }) => {
        const starts = wrap(text, Math.max(6, Math.floor(room / letter)));
        return starts.map((start, index) => text.slice(start, starts[index + 1]).trimEnd());
      });
      const total = wrapped.flat().length;
      let row = 0;
      return wrapped.map((texts) =>
        texts.map((text) => ({
          text,
          x: x ?? across(left - 0.9) - widthOf(text),
          y: level + (row++ - (total - 1) / 2) * leading + shift,
        })),
      );
    };
    const afterWords = across(column + columns(said) + 1);
    const afterSpeech = across(right + 0.9);
    const onRight = limit - afterSpeech;
    const onLeft = across(left - 0.9) - 26;
    const shifts = [0, -4, 4, -8, 8, -12, 12];
    const choices = [
      ...(notes.length === 1 && widthOf(notes[0]!.text) <= limit - afterWords ? [setOut(afterWords, Infinity)] : []),
      ...(onRight > 40 ? shifts.map((shift) => setOut(afterSpeech, onRight, shift)) : []),
      ...shifts.map((shift) => setOut(null, onLeft, shift)),
    ];
    let chosen = choices[0]!;
    let fewest = Infinity;
    for (const choice of choices) {
      const count = clashes(page, choice.flat());
      if (count < fewest) [chosen, fewest] = [choice, count];
      if (count === 0) break;
    }
    notes.forEach(({ id, side, at, tick }, index) =>
      place({ id, side, page, at, rows: chosen[index]!, tick: tick === null ? null : { x: tick - tickSize.width / 2, y: topOf(y) + 1.6 } }),
    );
  }
  return placed;
}
