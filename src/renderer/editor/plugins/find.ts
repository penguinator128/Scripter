import type { Node } from 'prosemirror-model';
import { type EditorState, Plugin, PluginKey, TextSelection, type Transaction } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { textOf } from '../../../shared/script/schema';

export interface Search {
  text: string;
  matchCase: boolean;
  wholeWords: boolean;
}

export interface FindState {
  search: Search | null;
  matches: { from: number; to: number }[];
  /** Which match is selected, or -1. */
  current: number;
}

const key = new PluginKey<FindState>('find');
const nothing: FindState = { search: null, matches: [], current: -1 };

export function findStateOf(state: EditorState): FindState {
  return key.getState(state)!;
}

export function find(): Plugin<FindState> {
  return new Plugin<FindState>({
    key,
    state: {
      init: () => nothing,
      apply(tr, value) {
        const search = tr.getMeta(key) as Search | null | undefined;
        if (search === null) return nothing;
        const next = search ?? value.search;
        if (!next) return value;
        const matches = search || tr.docChanged ? findMatches(tr.doc, next) : value.matches;
        const { from, to } = tr.selection;
        const current = matches.findIndex((match) => match.from === from && match.to === to);
        return { search: next, matches, current };
      },
    },
    props: {
      decorations(state) {
        const { matches, current } = findStateOf(state);
        return DecorationSet.create(
          state.doc,
          matches.map(({ from, to }, index) =>
            Decoration.inline(from, to, { class: index === current ? 'match current' : 'match' }),
          ),
        );
      },
    },
  });
}

function findMatches(doc: Node, { text, matchCase, wholeWords }: Search): FindState['matches'] {
  if (!text) return [];
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Straight and curly quotes find each other.
  const pattern = escaped.replace(/['‘’]/g, "['‘’]").replace(/["“”]/g, '["“”]');
  const edge = '[\\p{L}\\p{N}_]';
  const source = wholeWords ? `(?<!${edge})${pattern}(?!${edge})` : pattern;
  const expression = new RegExp(source, matchCase ? 'gu' : 'giu');
  const matches: FindState['matches'] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== 'line') return;
    for (const match of textOf(node).matchAll(expression)) {
      const from = pos + 1 + match.index;
      matches.push({ from, to: from + match[0].length });
    }
  });
  return matches;
}

export function setSearch(state: EditorState, search: Search | null): Transaction {
  return state.tr.setMeta(key, search);
}

/** Selects the next match after the cursor, going back to the start when it runs out. */
export function selectMatch(state: EditorState, direction: 1 | -1): Transaction | null {
  const { matches } = findStateOf(state);
  if (matches.length === 0) return null;
  const { from, to } = state.selection;
  const match =
    direction === 1
      ? (matches.find((match) => match.from >= to) ?? matches[0]!)
      : (matches.findLast((match) => match.to <= from) ?? matches.at(-1)!);
  return state.tr
    .setSelection(TextSelection.create(state.doc, match.from, match.to))
    .scrollIntoView();
}

export function replaceCurrent(state: EditorState, replacement: string): Transaction | null {
  const { matches, current } = findStateOf(state);
  const match = matches[current];
  if (!match) return null;
  const tr = replace(state.tr, match, replacement);
  const end = match.from + replacement.length;
  return tr.setSelection(TextSelection.create(tr.doc, end));
}

/** Replaces every match as one change, so one Undo puts them all back. */
export function replaceEvery(state: EditorState, replacement: string): Transaction | null {
  const { matches } = findStateOf(state);
  if (matches.length === 0) return null;
  const tr = state.tr;
  for (const match of matches.toReversed()) replace(tr, match, replacement);
  return tr;
}

function replace(tr: Transaction, { from, to }: { from: number; to: number }, text: string) {
  return text ? tr.insertText(text, from, to) : tr.delete(from, to);
}
