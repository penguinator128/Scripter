import type { Node } from 'prosemirror-model';
import type { EditorState, Transaction } from 'prosemirror-state';
import { newId } from '../../shared/id';
import { isSpeech } from '../../shared/script/elements';
import { characterName } from '../../shared/script/scenes';
import { lineOf, schema, textOf } from '../../shared/script/schema';
import { listTones, type Tone } from '../../shared/script/tones';
import { quietly } from './plugins/revisions';

/** What a tone note would be about: everything somebody says at once, or some of the words in it. */
export interface ToneSpot {
  /** Who's speaking. */
  name: string;
  from: number;
  to: number;
  /** The words, or nothing for the whole speech. */
  words: string;
  /** The note that's there already. */
  tone: Tone | null;
  /** The word that was clicked, when the note is about more than that. */
  word: { from: number; to: number; text: string } | null;
}

interface SpeechAt {
  name: string;
  /** The lines of what's said, without the directions in brackets. */
  said: { node: Node; pos: number }[];
}

/** The speech a place is in, or whose name it's on. */
function speechAt(doc: Node, pos: number): SpeechAt | null {
  const $pos = doc.resolve(pos);
  if ($pos.parent.type.name !== 'line') return null;
  const parent = $pos.node(-1);
  const typeAt = (index: number) => {
    const node = parent.maybeChild(index);
    return node?.type.name === 'line' ? lineOf(node).type : undefined;
  };
  let index = $pos.index(-1);
  if (typeAt(index) !== 'character' && !isSpeech(typeAt(index))) return null;
  while (isSpeech(typeAt(index)) && (isSpeech(typeAt(index - 1)) || typeAt(index - 1) === 'character')) index--;
  const cue = typeAt(index) === 'character' ? parent.child(index++) : null;
  const said: SpeechAt['said'] = [];
  for (let at = $pos.posAtIndex(index, -1); isSpeech(typeAt(index)); index++) {
    const node = parent.child(index);
    if (typeAt(index) === 'dialogue' && textOf(node).trim()) said.push({ node, pos: at });
    at += node.nodeSize;
  }
  return { name: cue ? characterName(textOf(cue)) : '', said };
}

const word = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;

/** The word at a place in a line, or the last one before it. */
function wordAt(line: Node, pos: number, at: number): ToneSpot['word'] {
  let found: ToneSpot['word'] = null;
  for (const { index, 0: text } of line.textBetween(0, line.content.size, undefined, '\n').matchAll(word)) {
    if (found && index > at) break;
    found = { from: pos + 1 + index, to: pos + 1 + index + text.length, text };
  }
  return found;
}

/** Whether a note is about where the cursor is, everything they say, only the word that was clicked, or it's one that's there already. */
export type ToneReach = 'here' | 'speech' | 'word' | { note: string };

/** What you'd be giving a tone to, going by where the cursor is or what's selected. */
export function toneSpot({ doc, selection }: EditorState, reach: ToneReach = 'here'): ToneSpot | null {
  if (typeof reach === 'object') return spotOf(doc, reach.note);
  const { $from, $to, from, to, empty } = selection;
  if ($from.parent.type.name !== 'line' || $to.parent.type.name !== 'line') return null;
  const speech = speechAt(doc, from);
  const [first, last] = [speech?.said[0], speech?.said.at(-1)];
  if (!speech || !first || !last) return null;
  const { name } = speech;
  const [start, end] = [first.pos + 1, last.pos + 1 + last.node.content.size];
  const here = listTones(doc).filter((tone) => tone.from < end && tone.to > start);
  const type = lineOf($from.parent).type;

  if (type === 'character' || (type === 'dialogue' && reach === 'speech')) {
    // More might have been said since it was noted, and it's still about all of it.
    const tone = here.find((one) => one.from === start && one.to >= first.pos + 1 + first.node.content.size) ?? null;
    return { name, from: start, to: end, words: '', tone, word: null };
  }
  if (type !== 'dialogue') return null;
  if (!empty) {
    if (to > end) return null;
    const text = doc.textBetween(from, to, ' ', '\n');
    if (!text.trim()) return null;
    const range = { from: from + text.length - text.trimStart().length, to: to - (text.length - text.trimEnd().length) };
    const tone = here.find((one) => one.from === range.from && one.to === range.to) ?? null;
    const isAll = range.from <= start && range.to >= end;
    return { name, ...range, words: isAll ? '' : text.trim().replace(/\s+/g, ' '), tone, word: null };
  }
  const clicked = wordAt($from.parent, $from.before(), $from.parentOffset);
  if (!clicked) return null;
  // The smallest one, because a note can be inside another.
  const around = here.filter((one) => one.from <= from && from <= one.to).sort((a, b) => a.to - a.from - (b.to - b.from));
  const isClicked = (one: Tone) => one.from === clicked.from && one.to === clicked.to;
  const tone = (reach === 'word' ? around.find(isClicked) : around[0]) ?? null;
  if (!tone) return { name, from: clicked.from, to: clicked.to, words: clicked.text, tone, word: null };
  const isAll = tone.from <= start && tone.to >= end;
  return { name, from: tone.from, to: tone.to, words: isAll ? '' : tone.text, tone, word: isClicked(tone) ? null : clicked };
}

/** What a note that's already there is about. */
function spotOf(doc: Node, id: string): ToneSpot | null {
  const tone = listTones(doc).find((one) => one.id === id);
  if (!tone) return null;
  const { name, from, to, text } = tone;
  const said = speechAt(doc, from)!.said;
  const last = said.at(-1)!;
  const isAll = from <= said[0]!.pos + 1 && to >= last.pos + 1 + last.node.content.size;
  return { name, from, to, words: isAll ? '' : text, tone, word: null };
}

const mark = ({ id, above, below }: Pick<Tone, 'id' | 'above' | 'below'>) => schema.marks.tone.create({ id, above, below });

/** Says how some words are said: how they start, how they change, or both. With neither, the note goes. */
export function setTone(state: EditorState, { from, to, tone }: ToneSpot, part: Partial<Pick<Tone, 'above' | 'below'>>): Transaction | null {
  const { id = newId(), above = '', below = '' } = tone ?? {};
  const next = { id, above, below, ...part };
  if (next.above.trim() === above && next.below.trim() === below) return null;
  const tr = quietly(state.tr);
  if (tone) tr.removeMark(tone.from, tone.to, mark(tone));
  if (next.above.trim() || next.below.trim()) {
    const added = mark({ id, above: next.above.trim(), below: next.below.trim() });
    state.doc.nodesBetween(from, to, (node, pos) => {
      if (node.type.name !== 'line' || lineOf(node).type !== 'dialogue') return;
      const [start, end] = [Math.max(from, pos + 1), Math.min(to, pos + 1 + node.content.size)];
      if (start < end) tr.addMark(start, end, added);
    });
  }
  return tr;
}
