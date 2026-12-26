import type { Node } from 'prosemirror-model';
import { Plugin, type Transaction } from 'prosemirror-state';
import { Mapping } from 'prosemirror-transform';
import { lineOf, schema, settingsOf, textOf } from '../../../shared/script/schema';
import { type Arrow, arrowIds, omittedArrows, pointedAt, type Sticky, unattached } from '../../../shared/script/stickies';
import { shorten } from '../../../shared/shorten';
import { keepMarks } from './pasted';
import { quietly } from './revisions';

/** Part of a line that an arrow points at. */
interface Part {
  line: string;
  /** Where the line is in the order of the script. */
  at: number;
  from: number;
  to: number;
  text: string;
  /** Whether it goes right to the start or the end of its line. */
  isStart: boolean;
  isEnd: boolean;
}

interface Lines {
  /** Every line, and every omitted scene, in order. */
  all: { id: string; from: number; to: number; node: Node }[];
  parts: Map<string, Part[]>;
}

const known = new WeakMap<Node, Lines>();
function read(doc: Node): Lines {
  const before = known.get(doc);
  if (before) return before;
  const all: Lines['all'] = [];
  const parts: Lines['parts'] = new Map();
  doc.descendants((node, pos) => {
    if (node.type.name === 'line') {
      for (const { id, from, to, text } of pointedAt(node)) {
        const words = textOf(node);
        const part = {
          line: lineOf(node).id, at: all.length, from: pos + 1 + from, to: pos + 1 + to, text,
          isStart: !words.slice(0, from).trim(), isEnd: !words.slice(to).trim(),
        };
        parts.set(id, [...(parts.get(id) ?? []), part]);
      }
    }
    const isWhole = node.type.name === 'line' || node.type.name === 'omitted';
    if (isWhole) all.push({ id: node.attrs.id, from: pos, to: pos + node.nodeSize, node });
    return !isWhole;
  });
  const found = { all, parts };
  known.set(doc, found);
  return found;
}

/**
 * Keeps sticky notes beside the right part of the script, and their arrows on the same words, as part
 * of the same change to undo.
 */
export function keepStickies(): Plugin {
  return new Plugin({
    appendTransaction(transactions, { doc: before }, { doc, tr }) {
      if (!transactions.some(({ docChanged }) => docChanged) || transactions.some((one) => one.getMeta('history$'))) return null;
      const { stickies } = settingsOf(doc);
      if (stickies.length === 0 && settingsOf(before).stickies.length === 0) return null;
      const [was, now] = [read(before), read(doc)];
      const map = new Mapping(transactions.flatMap(({ mapping }) => mapping.maps));
      const arrows = arrowIds(stickies);
      for (const [id, parts] of now.parts) {
        if (!arrows.has(id)) for (const { from, to } of parts) tr.removeMark(from, to, mark(id));
      }
      const kept = stickies.map((sticky): Sticky => {
        const arrows = sticky.arrows.map((arrow) => keepArrow(tr, arrow, was, now, map));
        return arrows.every((arrow, index) => arrow === sticky.arrows[index]) ? sticky : { ...sticky, arrows };
      });
      const next = keepBeside(kept, was, now, read(tr.doc), map);
      if (next.some((sticky, index) => sticky !== stickies[index])) tr.setDocAttribute('stickies', next);
      return tr.docChanged ? quietly(tr) : null;
    },
    props: {
      // Cutting and pasting takes an arrow along. A copy hasn't got one, because an arrow points at one place.
      transformPasted(slice, { state: { doc }, dragging }) {
        if (dragging?.move) return slice;
        const waiting = unattached(doc);
        return keepMarks(slice, ({ type, attrs }) => type.name !== 'arrow' || waiting.has(attrs.id));
      },
    },
  });
}

const mark = (id: string) => schema.marks.arrow.create({ id });

/** Keeps an arrow on one place: the words it was on, wherever they are now, with anything written among them. */
function keepArrow(tr: Transaction, arrow: Arrow, was: Lines, now: Lines, map: Mapping): Arrow {
  const old = was.parts.get(arrow.id) ?? [];
  const parts = now.parts.get(arrow.id);
  if (arrow.lost === null && parts && isUntouched(old, parts, was, now)) return arrow;
  const typed = old.length > 0 ? typedOver(old, was, map) : null;
  if (!parts) {
    if (!typed || omittedArrows(tr.doc).has(arrow.id)) return arrow;
    const words = typed.from !== null && typed.to !== null ? wordsBetween(tr.doc, typed.from, typed.to) : null;
    if (!words) return { ...arrow, lost: shorten(old.map(({ text }) => text).join(' ')) };
    tr.addMark(words.from, words.to, mark(arrow.id));
    return arrow;
  }

  /** Whether everything between two parts has only just been written, so it belongs with them. */
  const isTogether = (one: Part, two: Part) => {
    if (one.at === two.at) return true;
    if (arrow.kind !== 'lines') return false;
    const between = now.all.slice(one.at + 1, two.at).filter(({ node }) => node.type.name === 'omitted' || textOf(node).trim());
    if (between.length === 0) return true;
    const written = new Set(was.all.flatMap(({ id, node }) => (node.type.name === 'omitted' || textOf(node).trim() ? [id] : [])));
    return between.every(({ id, node }) => node.type.name === 'line' && !written.has(id));
  };
  const runs: Part[][] = [];
  for (const part of parts) {
    const last = runs.at(-1);
    if (last && isTogether(last.at(-1)!, part)) last.push(part);
    else runs.push([part]);
  }
  const wasIn = new Set(old.map(({ line }) => line));
  const size = (run: Part[]) => run.reduce((sum, { text }) => sum + text.length, 0) + (run.some(({ line }) => wasIn.has(line)) ? 1e6 : 0);
  const run = runs.reduce((best, one) => (size(one) > size(best) ? one : best));
  for (const other of runs) {
    if (other !== run) for (const { from, to } of other) tr.removeMark(from, to, mark(arrow.id));
  }

  // A bracket round the whole of a line still goes round all of it when you write more at either end.
  const [first, last] = [run[0]!, run.at(-1)!];
  const grows = (part: Part, end: Part | undefined, side: 'isStart' | 'isEnd') =>
    arrow.kind === 'lines' && end?.line === part.line && end[side] && !part[side];
  let from = grows(first, old[0], 'isStart') ? now.all[first.at]!.from + 1 : first.from;
  let to = grows(last, old.at(-1), 'isEnd') ? now.all[last.at]!.to - 1 : last.to;
  // Typing over only some of the words leaves the arrow on the new ones too.
  if (typed?.from != null && typed.from < from && typed.from > now.all[first.at]!.from) from = typed.from;
  if (typed?.to != null && typed.to > to && typed.to < now.all[last.at]!.to) to = typed.to;
  const words = wordsBetween(tr.doc, from, to)!;
  tr.addMark(words.from, words.to, mark(arrow.id));
  return arrow.lost === null ? arrow : { ...arrow, lost: null };
}

/** Whether every line an arrow's on is just as it was, so there's nothing to keep up with. Most are, while you type. */
function isUntouched(old: Part[], parts: Part[], was: Lines, now: Lines): boolean {
  if (old.length !== parts.length) return false;
  const [from, to] = [parts[0]!.at, parts.at(-1)!.at];
  const moved = from - old[0]!.at;
  if (to - moved !== old.at(-1)!.at) return false;
  return now.all.slice(from, to + 1).every(({ node }, index) => node === was.all[from - moved + index]!.node);
}

/**
 * Where whatever replaced an arrow's words starts and ends now. An end is null if it wasn't changed,
 * or if what was changed goes past it, because then it's not only about these words.
 */
function typedOver(old: Part[], { all }: Lines, map: Mapping): { from: number | null; to: number | null } {
  const [first, last] = [old[0]!, old.at(-1)!];
  // Double-clicking a word often selects the space after it too.
  const [start, end] = [all[first.at]!, all[last.at]!];
  const before = textOf(start.node).slice(0, first.from - start.from - 1);
  const after = textOf(end.node).slice(last.to - end.from - 1);
  const from = map.mapResult(first.from - (before.length - before.trimEnd().length), -1);
  const to = map.mapResult(last.to + (after.length - after.trimStart().length), 1);
  return {
    from: map.mapResult(first.from, 1).deletedAfter && !from.deletedBefore ? from.pos : null,
    to: map.mapResult(last.to, -1).deletedBefore && !to.deletedAfter ? to.pos : null,
  };
}

/** The words between two places, without the spaces at either end. */
function wordsBetween(doc: Node, from: number, to: number): { from: number; to: number } | null {
  const text = doc.textBetween(from, to, '\n', '\n');
  if (!text.trim()) return null;
  return { from: from + text.length - text.trimStart().length, to: to - (text.length - text.trimEnd().length) };
}

/** Each note goes with its line, or with its arrow's words when they go somewhere else. */
function keepBeside(stickies: Sticky[], was: Lines, now: Lines, marked: Lines, map: Mapping): Sticky[] {
  const there = new Set(now.all.map(({ id }) => id));
  return stickies.map((sticky) => {
    const { line, was: before, arrows } = sticky;
    if (before && there.has(before)) return { ...sticky, line: before, was: null };
    const places = arrows.map(({ id }) => ({ old: was.parts.get(id)?.[0]?.line, line: marked.parts.get(id)?.[0]?.line }));
    if (there.has(line)) {
      const goes = places.find(({ old, line: next }) => old === line && next && next !== line)?.line;
      return goes ? { ...sticky, line: goes, was: null } : sticky;
    }
    // Its line's gone, so it stays where it is, beside whatever's there now.
    const pointed = places.find(({ line: next }) => next)?.line;
    const old = was.all.find(({ id }) => id === line);
    const at = old ? map.map(old.from, 1) : 0;
    const beside = pointed ?? (now.all.find(({ to }) => to > at) ?? now.all.at(-1))?.id;
    return beside ? { ...sticky, line: beside, was: before ?? line } : sticky;
  });
}
