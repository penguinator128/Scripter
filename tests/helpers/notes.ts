import type { Node } from 'prosemirror-model';
import { EditorState } from 'prosemirror-state';
import { addSticky, type Pointed } from '../../src/renderer/editor/sticky-commands';
import { eachLine } from '../../src/shared/script/scenes';
import { lineOf, settingsOf } from '../../src/shared/script/schema';
import { arrowPlaces, newSticky, type Sticky } from '../../src/shared/script/stickies';

/** Where some words are, and the line they're in. */
export function placeOfWords(doc: Node, words: string): { from: number; to: number; line: string } {
  let place: { from: number; to: number; line: string } | undefined;
  eachLine(doc, (node, pos) => {
    const at = node.textContent.indexOf(words);
    if (at >= 0) place ??= { from: pos + 1 + at, to: pos + 1 + at + words.length, line: lineOf(node).id };
  });
  if (!place) throw new Error(`“${words}” isn't in the script`);
  return place;
}

/** Adds a note beside some words, with an arrow to them unless you'd rather not. */
export function withNote(doc: Node, words: string, part: Partial<Sticky> & { text: string }, points: Pointed['kind'] | null = 'words'): Node {
  const { from, to, line } = placeOfWords(doc, words);
  const state = EditorState.create({ doc });
  const sticky = newSticky({ line, colour: 'yellow', down: -8, ...part });
  return state.apply(addSticky(state, sticky, points ? { kind: points, from, to } : undefined)).doc;
}

export const notesIn = (doc: Node): Sticky[] => settingsOf(doc).stickies;

/** What each note says, what its arrows point at, and what they've lost. */
export const pointing = (doc: Node): Record<string, string[]> =>
  Object.fromEntries(notesIn(doc).map(({ text, arrows }) => [
    text,
    arrows.map(({ id, kind, lost }) => (lost === null ? `${kind === 'lines' ? 'lines: ' : ''}${arrowPlaces(doc).get(id)?.text}` : `lost: ${lost}`)),
  ]));
