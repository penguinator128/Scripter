import type { Node } from 'prosemirror-model';
import { newId } from '../id';
import { markedWords } from './marked-words';
import { eachLine, type Scene } from './scenes';
import { lineOf, settingsOf, textOf } from './schema';

// Sticky notes beside the script, and the arrows from them to what they're about. A note knows which
// line it's beside, and the words an arrow points at are marked where they are, so both move with the script.

export const stickyColours = ['yellow', 'orange', 'pink', 'purple', 'blue', 'green'] as const;
/** The colours of notes, and of highlights. */
export type StickyColour = (typeof stickyColours)[number];

export interface Arrow {
  id: string;
  /** Points at the words themselves, or at whole lines, with a bracket beside them. */
  kind: 'words' | 'lines';
  /** What it pointed at, once that's been deleted. */
  lost: string | null;
}

/** Everything's in points, so a note keeps its shape however big the script is on screen. */
export interface Sticky {
  id: string;
  text: string;
  colour: StickyColour;
  /** The line it's beside, and how far its top is below the top of that line. */
  line: string;
  down: number;
  /** The line it was beside before that was cut or deleted, in case it comes back. */
  was: string | null;
  side: 'left' | 'right';
  /** How far it is from the page. Less than nothing is a little way over the page's empty edge. */
  away: number;
  width: number;
  /** The least it is. It's always tall enough for its words. */
  height: number;
  isFolded: boolean;
  isDone: boolean;
  arrows: Arrow[];
}

/** The size of a note nobody's drawn, and the smallest one can be. */
export const usualSticky = { width: 128, height: 46 };
export const leastSticky = { width: 64, height: 24 };
/** How far over the page's empty edge a note can go. There's always room between it and the words for an arrow. */
export const overlap = 18;
/** How far a note on the left stays from the page, where shot markers and scene numbers are. */
export const leftGap = 12;

export const newSticky = (about: Pick<Sticky, 'line' | 'colour'> & Partial<Sticky>): Sticky => ({
  id: newId(),
  text: '',
  down: 0,
  was: null,
  side: 'right',
  away: -overlap,
  ...usualSticky,
  isFolded: false,
  isDone: false,
  arrows: [],
  ...about,
});

export const newArrow = (kind: Arrow['kind']): Arrow => ({ id: newId(), kind, lost: null });

/** The words in one line that arrows point at, by the arrow's ID. */
export const pointedAt = markedWords('arrow');

/** Where an arrow's words are in the script. */
export interface ArrowPlace {
  from: number;
  to: number;
  /** The first and last lines they're in. */
  line: string;
  lastLine: string;
  text: string;
}

export function arrowPlaces(doc: Node): Map<string, ArrowPlace> {
  const places = new Map<string, ArrowPlace>();
  eachLine(doc, (node, pos) => {
    const line = lineOf(node).id;
    for (const { id, from, to, text } of pointedAt(node)) {
      const before = places.get(id);
      if (before) Object.assign(before, { to: pos + 1 + to, lastLine: line, text: `${before.text} ${text}` });
      else places.set(id, { from: pos + 1 + from, to: pos + 1 + to, line, lastLine: line, text });
    }
  });
  return places;
}

export const arrowIds = (stickies: Sticky[]): Set<string> => new Set(stickies.flatMap(({ arrows }) => arrows.map(({ id }) => id)));

/** The arrows with nothing to point at, which would take up their words again if those came back. */
export function unattached(doc: Node): Set<string> {
  const places = arrowPlaces(doc);
  return new Set([...arrowIds(settingsOf(doc).stickies)].filter((id) => !places.has(id)));
}

const put = new WeakMap<Node, Set<string>>();
/** Arrows that point at something in a scene that's been omitted. They're back when it is. */
export function omittedArrows(doc: Node): Set<string> {
  const found = new Set<string>();
  doc.forEach((node) => {
    if (node.type.name !== 'omitted') return;
    let ids = put.get(node);
    if (!ids) {
      ids = new Set();
      for (const line of node.attrs.lines as unknown[]) {
        node.type.schema.nodeFromJSON(line).descendants(({ marks }) => {
          for (const { type, attrs } of marks) if (type.name === 'arrow') ids!.add(attrs.id);
        });
      }
      put.set(node, ids);
    }
    for (const id of ids) found.add(id);
  });
  return found;
}

/** Enough of some words to know them by. */
export function shorten(text: string, most = 60): string {
  const words = text.replace(/\s+/g, ' ').trim();
  if (words.length <= most) return words;
  // It stops between two words, unless there's a very long one.
  const end = words.lastIndexOf(' ', most - 1);
  return `${words.slice(0, end > most / 3 ? end : most - 1).replace(/[\s.,;:–—-]+$/, '')}…`;
}

/** What a note's called in lists and to a screen reader: how it starts. */
export const stickyName = ({ text }: Pick<Sticky, 'text'>): string => shorten(text.trim().split('\n')[0]!, 48) || 'Empty note';

export interface ListedSticky {
  sticky: Sticky;
  /** Where the line it's beside is in the script. */
  pos: number;
  scene: Scene | undefined;
  /** What each arrow points at now. Null when it isn't attached to anything. */
  arrows: { arrow: Arrow; place: ArrowPlace | null; isOmitted: boolean }[];
}

/** Every note, in the order of the script. */
export function listStickies(doc: Node, scenes: Scene[], stickies: Sticky[]): ListedSticky[] {
  if (stickies.length === 0) return [];
  const lines = new Map<string, number>();
  eachLine(doc, (line, pos) => lines.set(lineOf(line).id, pos));
  doc.forEach((node, pos) => {
    if (node.type.name === 'omitted') lines.set(node.attrs.id, pos);
  });
  const [places, omitted] = [arrowPlaces(doc), omittedArrows(doc)];
  return stickies
    .map((sticky) => ({ sticky, pos: lines.get(sticky.line) ?? 0 }))
    .sort((a, b) => a.pos - b.pos || a.sticky.down - b.sticky.down)
    .map(({ sticky, pos }) => ({
      sticky,
      pos,
      scene: scenes.findLast(({ from }) => from <= pos),
      arrows: sticky.arrows.map((arrow) => ({ arrow, place: places.get(arrow.id) ?? null, isOmitted: omitted.has(arrow.id) })),
    }));
}

/** What an arrow points at, in a few words. */
export function pointsAt({ arrow, place, isOmitted }: ListedSticky['arrows'][number], most?: number): string {
  if (place) return `“${shorten(place.text, most)}”`;
  if (isOmitted) return 'In a scene you’ve omitted';
  return arrow.lost ? `Not attached. It was “${shorten(arrow.lost, most)}”` : 'Not attached';
}

const letter = /[\p{L}\p{N}]/u;
const word = /[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*|[^\s\p{L}\p{N}]+/gu;

/** The whole words between two places in a line, however much of them was asked for. */
export function wholeWords(line: Node, from: number, to: number): { from: number; to: number } {
  const text = textOf(line);
  let [start, end] = [from, to];
  for (const { index, 0: found } of text.matchAll(word)) {
    const last = index + found.length;
    // Only letters pull in the rest of their word. A dash beside them doesn't.
    if (!letter.test(found)) continue;
    if (index < from && from < last) start = index;
    if (index < to && to < last) end = last;
  }
  return { from: start, to: end };
}

/** The words in a line, with nothing around them, or marks such as a dash on their own. */
export const wordsIn = (line: Node): { from: number; to: number }[] =>
  [...textOf(line).matchAll(word)].map(({ index, 0: { length } }) => ({ from: index, to: index + length }));
