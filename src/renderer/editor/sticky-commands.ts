import type { Node } from 'prosemirror-model';
import type { EditorState, Transaction } from 'prosemirror-state';
import type { Layout, WordsOnRow } from '../../shared/script/layout';
import { eachLine } from '../../shared/script/scenes';
import { schema, settingsOf, textOf } from '../../shared/script/schema';
import { type Arrow, arrowPlaces, newArrow, type Sticky, type StickyColour, wordsIn } from '../../shared/script/stickies';
import { quietly } from './plugins/revisions';

// Everything that changes sticky notes, their arrows, or a highlight. None of it changes your words, so
// none of it counts as a revision. `plugins/stickies.ts` tidies up after these, as part of the same step.

/** Part of the script for an arrow to point at. */
export interface Pointed {
  kind: Arrow['kind'];
  from: number;
  to: number;
}

const arrowMark = (id: string) => schema.marks.arrow.create({ id });
const stickiesIn = (state: EditorState) => settingsOf(state.doc).stickies;
const setStickies = (tr: Transaction, stickies: Sticky[]) => quietly(tr.setDocAttribute('stickies', stickies));

export function changeSticky(state: EditorState, id: string, part: Partial<Sticky>, tr = state.tr): Transaction | null {
  const stickies = stickiesIn(state);
  const sticky = stickies.find((one) => one.id === id);
  if (!sticky) return null;
  const isSame = Object.entries(part).every(([name, value]) => sticky[name as keyof Sticky] === value);
  if (isSame && !tr.docChanged) return null;
  return setStickies(tr, stickies.map((one) => (one === sticky ? { ...one, ...part } : one)));
}

/** Puts a note in its new place, and just before another one that's at the same height. */
export function placeSticky(state: EditorState, id: string, part: Partial<Sticky>, before: string | null): Transaction | null {
  const stickies = stickiesIn(state);
  const sticky = stickies.find((one) => one.id === id);
  if (!sticky) return null;
  const next = stickies.filter((one) => one !== sticky);
  const at = next.findIndex((one) => one.id === before);
  next.splice(at < 0 ? next.length : at, 0, { ...sticky, ...part });
  return setStickies(state.tr, next);
}

/** Adds a note, pointing at some of the script if you like. */
export function addSticky(state: EditorState, sticky: Sticky, pointed?: Pointed): Transaction {
  const { tr } = state;
  const arrows = [...sticky.arrows];
  if (pointed) {
    const arrow = newArrow(pointed.kind);
    arrows.push(arrow);
    tr.addMark(pointed.from, pointed.to, arrowMark(arrow.id));
  }
  return setStickies(tr, [...stickiesIn(state), { ...sticky, arrows }]);
}

/** Its arrows go with it, and the script stays exactly as it was. */
export function removeSticky(state: EditorState, id: string): Transaction | null {
  const stickies = stickiesIn(state);
  const left = stickies.filter((sticky) => sticky.id !== id);
  return left.length < stickies.length ? setStickies(state.tr, left) : null;
}

/**
 * Points an arrow at some of the script. Without its ID, it's a new one. The note can move to be
 * beside a different line at the same time, so it goes wherever what it's about goes.
 */
export function pointArrow(state: EditorState, id: string, arrowId: string | null, { kind, from, to }: Pointed, part: Partial<Sticky> = {}): Transaction | null {
  const sticky = stickiesIn(state).find((one) => one.id === id);
  if (!sticky) return null;
  const old = sticky.arrows.find((one) => one.id === arrowId);
  const arrow: Arrow = old ? { ...old, kind, lost: null } : newArrow(kind);
  const { tr } = state;
  const now = arrowPlaces(state.doc).get(arrow.id);
  if (now && now.from === from && now.to === to && old?.kind === kind) return changeSticky(state, id, part);
  if (now) tr.removeMark(now.from, now.to, arrowMark(arrow.id));
  tr.addMark(from, to, arrowMark(arrow.id));
  return changeSticky(state, id, { ...part, arrows: old ? sticky.arrows.map((one) => (one === old ? arrow : one)) : [...sticky.arrows, arrow] }, tr);
}

export function removeArrow(state: EditorState, id: string, arrowId: string): Transaction | null {
  const sticky = stickiesIn(state).find((one) => one.id === id);
  return sticky ? changeSticky(state, id, { arrows: sticky.arrows.filter((one) => one.id !== arrowId) }) : null;
}

/** The rows of the script an arrow points at, out of every row there is. */
export function rowsOfArrow(rows: WordsOnRow[], doc: Node, arrowId: string): { first: number; last: number } | null {
  const place = arrowPlaces(doc).get(arrowId);
  if (!place) return null;
  const isOn = ({ from, to }: WordsOnRow) => from < place.to && place.from < to;
  const first = rows.findIndex(isOn);
  return first < 0 ? null : { first, last: rows.findLastIndex(isOn) };
}

/** Every row of the script with words on it, in order. */
export const everyRow = (doc: Node, layout: Layout): WordsOnRow[] => layout.wordsAt(0, doc.content.size);

/** Points an arrow at whole lines: this many of them, starting where it starts now. */
export function setArrowLines(state: EditorState, layout: Layout, id: string, arrowId: string, count: number): Transaction | null {
  const rows = everyRow(state.doc, layout);
  const now = rowsOfArrow(rows, state.doc, arrowId);
  if (!now) return null;
  const last = rows[Math.min(rows.length, now.first + Math.max(1, count)) - 1]!;
  return pointArrow(state, id, arrowId, { kind: 'lines', from: rows[now.first]!.from, to: last.to });
}

/** What's selected, for an arrow to point at: the words in one line, or else whole lines. */
export function selectedWords({ doc, selection }: EditorState): Pointed | null {
  const { $from, $to, empty } = selection;
  if (empty) return null;
  const parts = partsBetween(doc, $from.pos, $to.pos);
  const [first, last] = [parts[0], parts.at(-1)];
  if (!first || !last) return null;
  return { kind: parts.length === 1 ? 'words' : 'lines', from: first.from, to: last.to };
}

/** The words between two places, line by line, without the spaces at either end. */
function partsBetween(doc: Node, from: number, to: number): { from: number; to: number }[] {
  const parts: { from: number; to: number }[] = [];
  eachLine(doc, (line, pos) => {
    const start = pos + 1;
    const [first, last] = [Math.max(0, from - start), Math.min(line.content.size, to - start)];
    if (first >= last) return;
    const words = textOf(line).slice(first, last);
    if (!words.trim()) return;
    parts.push({ from: start + first + words.length - words.trimStart().length, to: start + first + words.trimEnd().length });
  });
  return parts;
}

/** The highlight the cursor's in, or on the edge of. */
export function highlightAt({ selection: { $from } }: EditorState): { from: number; to: number; colour: StickyColour } | null {
  const line = $from.parent;
  if (line.type.name !== 'line') return null;
  const at = $from.parentOffset;
  const found: { from: number; to: number; colour: StickyColour }[] = [];
  line.forEach((node, offset) => {
    const mark = node.marks.find(({ type }) => type.name === 'highlight');
    if (!mark) return;
    const last = found.at(-1);
    const colour = mark.attrs.colour as StickyColour;
    if (last && last.to === offset && last.colour === colour) last.to = offset + node.nodeSize;
    else found.push({ from: offset, to: offset + node.nodeSize, colour });
  });
  const here = found.find(({ from, to }) => from <= at && at <= to);
  const start = $from.start();
  return here ? { ...here, from: start + here.from, to: start + here.to } : null;
}

/** What a highlight would go on: what's selected, or the highlight or word the cursor's in. */
function toHighlight(state: EditorState): { from: number; to: number }[] {
  const { $from, from, to, empty } = state.selection;
  if (!empty) return partsBetween(state.doc, from, to);
  const word = $from.parent.type.name === 'line' && wordsIn($from.parent).find((one) => one.from <= $from.parentOffset && $from.parentOffset <= one.to);
  const here = highlightAt(state) ?? (word && { from: $from.start() + word.from, to: $from.start() + word.to });
  return here ? [here] : [];
}
export const canHighlight = (state: EditorState): boolean => toHighlight(state).length > 0;

/** Colours that in. Null takes the colour off. */
export function highlight(state: EditorState, colour: StickyColour | null): Transaction | null {
  const tr = quietly(state.tr);
  for (const part of toHighlight(state)) {
    if (colour) tr.addMark(part.from, part.to, schema.marks.highlight.create({ colour }));
    else tr.removeMark(part.from, part.to, schema.marks.highlight);
  }
  return tr.docChanged ? tr : null;
}
