import type { Node } from 'prosemirror-model';
import { type EditorState, Plugin, PluginKey } from 'prosemirror-state';
import { DecorationSet } from 'prosemirror-view';
import { capitals } from '../../../shared/script/elements';
import { characterName, eachLine } from '../../../shared/script/scenes';
import { lineOf, textOf } from '../../../shared/script/schema';
import type { Speller } from '../../spelling/speller';
import { type Highlight, highlightAll, updateHighlights } from './line-decorations';

interface SpellingState {
  isOn: boolean;
  /** Your own words, in capitals. */
  allowed: ReadonlySet<string>;
  /** Everyone who speaks, in capitals, so names aren't marked as mistakes. */
  names: ReadonlySet<string>;
  mistakes: DecorationSet;
}

interface Change {
  isOn?: boolean;
  words?: string[];
}

const key = new PluginKey<SpellingState>('spelling');
const word = /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu;

/** An empty change checks everything again, for when new answers arrive. */
export const changeSpelling = (state: EditorState, change: Change) => state.tr.setMeta(key, change);

export function spelling(speller: Speller, isOn: boolean, words: string[]): Plugin<SpellingState> {
  const findMistakes = (value: Omit<SpellingState, 'mistakes'>) => (line: Node): Highlight[] => {
    // Character lines are names, and new names are never mistakes.
    if (!value.isOn || lineOf(line).type === 'character') return [];
    const mistakes: Highlight[] = [];
    const text = textOf(line);
    for (const { 0: found, index } of text.matchAll(word)) {
      const upper = capitals(found).replaceAll('’', "'");
      const isKnown = [upper, upper.replace(/'S$/, '')].some(
        (form) => value.allowed.has(form) || value.names.has(form),
      );
      const isPartOfNumber = /\d/.test(text[index - 1] ?? '') || /\d/.test(text[index + found.length] ?? '');
      if (found.length < 2 || isKnown || isPartOfNumber || !speller.isWrong(found)) continue;
      mistakes.push({ from: index, to: index + found.length, class: 'misspelled' });
    }
    return mistakes;
  };

  const checkAll = (doc: Node, value: Omit<SpellingState, 'mistakes'>): SpellingState => ({
    ...value,
    mistakes: value.isOn ? highlightAll(doc, findMistakes(value)) : DecorationSet.empty,
  });

  return new Plugin<SpellingState>({
    key,
    state: {
      init: (_config, { doc }) =>
        checkAll(doc, { isOn, allowed: allowedWords(words), names: namesIn(doc) }),
      apply(tr, value) {
        const change = tr.getMeta(key) as Change | undefined;
        const names = tr.docChanged ? namesIn(tr.doc) : value.names;
        const next = {
          isOn: change?.isOn ?? value.isOn,
          allowed: change?.words ? allowedWords(change.words) : value.allowed,
          names,
        };
        if (change || !isSame(names, value.names)) return checkAll(tr.doc, next);
        return { ...next, mistakes: updateHighlights(value.mistakes, tr, findMistakes(next)) };
      },
    },
    props: {
      decorations(state) {
        const { mistakes } = this.getState(state)!;
        // Waits until you've finished a word before saying it's wrong.
        const { empty, head } = state.selection;
        const typing = empty ? mistakes.find(head, head).filter(({ to }) => to === head) : [];
        return typing.length > 0 ? mistakes.remove(typing) : mistakes;
      },
    },
  });
}

export interface Mistake {
  from: number;
  to: number;
  word: string;
}

export function mistakeAt(state: EditorState, pos: number): Mistake | null {
  const [found] = key.getState(state)!.mistakes.find(pos, pos);
  if (!found) return null;
  return { from: found.from, to: found.to, word: state.doc.textBetween(found.from, found.to) };
}

const allowedWords = (words: string[]) =>
  new Set(words.map((word) => capitals(word).replaceAll('’', "'")));

function namesIn(doc: Node): Set<string> {
  const names = new Set<string>();
  eachLine(doc, (line) => {
    if (lineOf(line).type !== 'character') return;
    for (const [name] of characterName(textOf(line)).matchAll(word)) names.add(name.replaceAll('’', "'"));
  });
  return names;
}

function isSame(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && [...a].every((name) => b.has(name));
}
