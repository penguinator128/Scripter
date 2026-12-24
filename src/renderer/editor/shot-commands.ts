import type { Node } from 'prosemirror-model';
import type { EditorState, Transaction } from 'prosemirror-state';
import { isSpeech } from '../../shared/script/elements';
import { lineOf, schema, settingsOf, textOf } from '../../shared/script/schema';
import type { ShotList } from '../../shared/script/shot-list';
import { linksInLine } from '../../shared/script/shot-links';
import { addShot, couldLink, linesIn, newShot, type Place, placeShot, removeShot, type Shot, shotsIn } from '../../shared/script/shots';
import { newId } from '../../shared/id';
import { unmarked } from './plugins/revisions';

/** Some words in one line. */
export interface Words {
  from: number;
  to: number;
}

/** What goes with what isn't part of the writing, so it's never marked as a revision. */
const quietly = (tr: Transaction) => tr.setMeta(unmarked, true);
const setList = (tr: Transaction, list: ShotList) => tr.setDocAttribute('shotList', list);
const mark = (id: string) => schema.marks.shot.create({ id });

/** Changes the shot list, and nothing in the script. */
export function changeShots(state: EditorState, make: (list: ShotList, shots: Shot[]) => ShotList): Transaction | null {
  const { shotList } = settingsOf(state.doc);
  const next = make(shotList, shotsIn(state.doc));
  return next === shotList ? null : quietly(setList(state.tr, next));
}

interface Line {
  node: Node;
  pos: number;
}

/** Every line you've selected some of, or the one the cursor's in. */
function linesTouched({ doc, selection: { from, to } }: EditorState): Line[] {
  const lines: Line[] = [];
  doc.nodesBetween(from, to, (node, pos) => {
    if (node.type.name === 'line') lines.push({ node, pos });
    return node.type.name !== 'omitted';
  });
  return lines;
}

/** What's said in the speech a line is part of, without the name or any directions. */
function speechAround(doc: Node, { node, pos }: Line): Line[] {
  const { type } = lineOf(node);
  if (type !== 'character' && !isSpeech(type)) return [];
  const $pos = doc.resolve(pos);
  const parent = $pos.parent;
  const typeAt = (index: number) => {
    const line = parent.maybeChild(index);
    return line?.type.name === 'line' ? lineOf(line).type : undefined;
  };
  let first = $pos.index();
  while (typeAt(first) !== 'character' && isSpeech(typeAt(first - 1))) first--;
  if (typeAt(first) === 'character') first++;
  const lines: Line[] = [];
  let at = $pos.start();
  for (let index = 0; index < parent.childCount; index++) {
    const line = parent.child(index);
    if (index >= first) {
      if (!isSpeech(typeAt(index))) break;
      if (typeAt(index) === 'dialogue') lines.push({ node: line, pos: at });
    }
    at += line.nodeSize;
  }
  return lines;
}

const whole = ({ node, pos }: Line): Words => ({ from: pos + 1, to: pos + 1 + node.content.size });

/**
 * The words to link: the ones you've selected, or everything being said where the cursor is. Names
 * and directions are left out when there's dialogue to go with them.
 */
export function wordsToLink(state: EditorState): Words[] {
  const { doc, selection } = state;
  const lines = linesTouched(state).filter(({ node }) => textOf(node).trim());
  const isSpoken = (line: Line) => lineOf(line.node).type === 'dialogue';
  if (selection.empty) {
    const [line] = lines;
    if (!line) return [];
    const speech = speechAround(doc, line);
    return (speech.length > 0 ? speech : [line]).filter(({ node }) => textOf(node).trim()).map(whole);
  }
  const chosen = lines.flatMap((line) => {
    const { from, to } = whole(line);
    const [start, end] = [Math.max(from, selection.from), Math.min(to, selection.to)];
    const text = start < end ? doc.textBetween(start, end, undefined, '\n') : '';
    const words = { from: start + text.length - text.trimStart().length, to: end - (text.length - text.trimEnd().length) };
    return text.trim() ? [{ line, words }] : [];
  });
  const spoken = chosen.filter(({ line }) => isSpoken(line));
  if (spoken.length > 0) return spoken.map(({ words }) => words);
  // Choosing just somebody's name means what they say.
  const speech = chosen.every(({ line }) => lineOf(line.node).type === 'character')
    ? chosen.flatMap(({ line }) => speechAround(doc, line)).filter(({ node }) => textOf(node).trim())
    : [];
  return speech.length > 0 ? speech.map(whole) : chosen.map(({ words }) => words);
}

/** The words you'd link, as they'd be shown on a menu. */
export const wordsIn = (doc: Node, words: Words[]): string =>
  words.map(({ from, to }) => doc.textBetween(from, to, undefined, ' ')).join(' ').replace(/\s+/g, ' ');

/** The lines some words are in, for a shot that covers them. */
const linesOf = (doc: Node, words: Words[]): string[] => [...new Set(words.map(({ from }) => lineOf(doc.resolve(from).parent).id))];

/**
 * The lines you're on, for a shot that starts there. An empty line means the one above it. There
 * aren't any until something's written.
 */
export function linesHere(state: EditorState): string[] {
  const touched = linesTouched(state);
  const written = touched.filter(({ node }) => textOf(node).trim());
  if (written.length > 0) return written.map(({ node }) => lineOf(node).id);
  let above: string | null = null;
  const at = touched[0]?.pos ?? state.selection.from;
  for (const { id, from, to } of linesIn(state.doc)) {
    if (from > at) break;
    if (to - from > 2) above = id;
  }
  return above ? [above] : [];
}

/** Every line from one to another, whichever comes first. */
export function linesBetween(doc: Node, one: string, other: string): string[] {
  const ids = linesIn(doc).map(({ id }) => id);
  const ends = [ids.indexOf(one), ids.indexOf(other)].filter((index) => index >= 0);
  return ends.length === 0 ? [] : ids.slice(Math.min(...ends), Math.max(...ends) + 1);
}

/** Links words to a shot, to show they happen at the same time. A shot that isn't placed yet goes beside them. */
export function linkWords(state: EditorState, words: Words[], id: string): Transaction | null {
  const shot = shotsIn(state.doc).find((one) => one.id === id);
  if (!shot || words.length === 0) return null;
  const tr = quietly(state.tr);
  for (const { from, to } of words) tr.addMark(from, to, mark(id));
  if (!shot.place) setList(tr, placeShot(settingsOf(state.doc).shotList, shotsIn(state.doc), id, linesOf(state.doc, words)));
  return tr.docChanged ? tr : null;
}

/** Takes a shot's link off some words, or all of them. */
export function unlinkWords(state: EditorState, id: string, words?: Words[]): Transaction | null {
  const tr = quietly(state.tr);
  const { size } = state.doc.content;
  for (const { from, to } of words ?? [{ from: 0, to: size }]) tr.removeMark(from, to, mark(id));
  return tr.docChanged ? tr : null;
}

/** Whether every one of these words is already linked to a shot. */
export const areLinked = (doc: Node, words: Words[], id: string): boolean =>
  words.length > 0 &&
  words.every(({ from, to }) => {
    const $from = doc.resolve(from);
    const start = $from.start();
    return linksInLine($from.parent).some((link) => link.shot === id && start + link.from <= from && start + link.to >= to);
  });

/** What a shot covers that's said out loud, but isn't linked to it yet. */
export function dialogueToLink(doc: Node, { id, place }: Pick<Shot, 'id' | 'place'>): Words[] {
  if (!place) return [];
  return linesIn(doc)
    .filter(({ node, from }) => from >= place.from && from < place.to && couldLink(node, id))
    .map(({ node, from }) => whole({ node, pos: from }));
}

/** Adds a shot of your own, covering some lines and linked to some words if you'd like. */
export function makeShot(
  state: EditorState,
  { covers = [], words = [], index }: { covers?: string[]; words?: Words[]; index?: number } = {},
): { change: Transaction; id: string } {
  const { doc } = state;
  const lines = covers.length > 0 ? covers : linesOf(doc, words);
  const row = { ...newShot(newId()), ...(lines.length > 0 && { covers: lines }) };
  const from = linesIn(doc).find(({ id }) => lines.includes(id))?.from ?? null;
  const tr = quietly(state.tr);
  for (const { from, to } of words) tr.addMark(from, to, mark(row.id));
  setList(tr, addShot(settingsOf(doc).shotList, shotsIn(doc), row, index ?? { from }));
  return { change: tr, id: row.id };
}

/** Takes a shot off the list. One of yours goes for good, along with its links. The script's own words never change. */
export function deleteShot(state: EditorState, id: string): Transaction | null {
  const { shotList } = settingsOf(state.doc);
  const shot = shotsIn(state.doc).find((one) => one.id === id);
  if (!shot) return null;
  const tr = quietly(state.tr);
  if (shot.isOwn) tr.removeMark(0, state.doc.content.size, mark(id));
  return setList(tr, removeShot(shotList, id));
}

/** The lines a shot covers once either end of it, or both, has moved by a few lines. Null when there's nowhere to go. */
export function moveEnds(doc: Node, { first, last }: Pick<Place, 'first' | 'last'>, by: { first?: number; last?: number }): string[] | null {
  const ids = linesIn(doc).map(({ id }) => id);
  const [start, end] = [ids.indexOf(first) + (by.first ?? 0), ids.indexOf(last) + (by.last ?? 0)];
  return start < 0 || end >= ids.length || start > end || (!by.first && !by.last) ? null : ids.slice(start, end + 1);
}
