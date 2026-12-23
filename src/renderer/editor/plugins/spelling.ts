import type { Node } from 'prosemirror-model';
import { type EditorState, Plugin, PluginKey } from 'prosemirror-state';
import { DecorationSet } from 'prosemirror-view';
import { capitals } from '../../../shared/script/elements';
import { alwaysKey, onceKey, type Problem } from '../../../shared/checks';
import { characterName, eachLine } from '../../../shared/script/scenes';
import { lineOf, settingsOf, textOf } from '../../../shared/script/schema';
import type { Speller } from '../../spelling/speller';
import { type Highlight, highlightAll, updateHighlights } from './line-decorations';

interface SpellingState {
  isOn: boolean;
  /** Your own words, in capitals. */
  allowed: ReadonlySet<string>;
  /** Everyone who speaks, in capitals, so names aren't marked as mistakes. */
  names: ReadonlySet<string>;
  /** What you've said to leave alone in this film, just as it's saved. */
  ignored: string[];
  /** True until the cursor goes somewhere else, so a word isn't marked before you've finished it. */
  isTyping: boolean;
  mistakes: DecorationSet;
}

interface Change {
  isOn?: boolean;
  words?: string[];
}

const key = new PluginKey<SpellingState>('spelling');
const word = /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu;
/** One way of writing a word, whatever its capitals and apostrophes are like. */
const wordKey = (text: string) => capitals(text).replaceAll('’', "'");

/** An empty change checks everything again, for when new answers arrive. */
export const changeSpelling = (state: EditorState, change: Change) => state.tr.setMeta(key, change);

export function spelling(speller: Speller, isOn: boolean, words: string[]): Plugin<SpellingState> {
  const findMistakes = (value: Omit<SpellingState, 'mistakes'>) => {
    const ignored = new Set(value.ignored);
    return (line: Node): Highlight[] => {
      // Character lines are names, and new names are never mistakes.
      const { id, type } = lineOf(line);
      if (!value.isOn || type === 'character') return [];
      const mistakes: Highlight[] = [];
      const text = textOf(line);
      for (const { 0: found, index } of text.matchAll(word)) {
        const upper = wordKey(found);
        const isKnown = [upper, upper.replace(/'S$/, '')].some(
          (form) => value.allowed.has(form) || value.names.has(form),
        );
        const problem = { kind: 'spelling', subject: upper, line: id } as const;
        const isPartOfNumber = /\d/.test(text[index - 1] ?? '') || /\d/.test(text[index + found.length] ?? '');
        if (found.length < 2 || isKnown || isPartOfNumber || !speller.isWrong(found)) continue;
        if (ignored.has(alwaysKey(problem)) || ignored.has(onceKey(problem))) continue;
        mistakes.push({ from: index, to: index + found.length, class: 'misspelled' });
      }
      return mistakes;
    };
  };

  const checkAll = (doc: Node, value: Omit<SpellingState, 'mistakes'>): SpellingState => ({
    ...value,
    mistakes: value.isOn ? highlightAll(doc, findMistakes(value)) : DecorationSet.empty,
  });

  return new Plugin<SpellingState>({
    key,
    state: {
      init: (_config, { doc }) => {
        const { ignored } = settingsOf(doc);
        return checkAll(doc, { isOn, allowed: allowedWords(words), names: namesIn(doc), ignored, isTyping: false });
      },
      apply(tr, value) {
        const change = tr.getMeta(key) as Change | undefined;
        const names = tr.docChanged ? namesIn(tr.doc) : value.names;
        const { ignored } = settingsOf(tr.doc);
        const next = {
          isOn: change?.isOn ?? value.isOn,
          allowed: change?.words ? allowedWords(change.words) : value.allowed,
          names,
          ignored,
          isTyping: tr.docChanged || (value.isTyping && !tr.selectionSet),
        };
        if (change || ignored !== value.ignored || !isSame(names, value.names)) return checkAll(tr.doc, next);
        return { ...next, mistakes: updateHighlights(value.mistakes, tr, findMistakes(next)) };
      },
    },
    props: {
      decorations: (state) => finished(state),
    },
  });
}

/** Leaves out the word you're in the middle of typing. */
function finished(state: EditorState): DecorationSet {
  const { mistakes, isTyping } = key.getState(state)!;
  const { empty, head } = state.selection;
  const typing = isTyping && empty ? mistakes.find(head, head).filter(({ to }) => to === head) : [];
  return typing.length > 0 ? mistakes.remove(typing) : mistakes;
}

export interface Mistake {
  from: number;
  to: number;
  word: string;
}

/** Every word that isn't in the dictionary, in order. */
export const mistakesIn = (state: EditorState): Mistake[] =>
  finished(state).find().map(({ from, to }) => ({ from, to, word: state.doc.textBetween(from, to) }));

/** One for each word that isn't in the dictionary, however often you've used it. It can be just for one line. */
export function spellingProblems(state: EditorState, only?: string): Problem[] {
  const found = new Map<string, { word: string; line: string; count: number }>();
  for (const { from, word } of mistakesIn(state)) {
    const line = state.doc.resolve(from).parent.attrs.id as string;
    const known = found.get(wordKey(word));
    if (known) known.count++;
    if (known && line === only) known.line = line;
    if (!known) found.set(wordKey(word), { word, line, count: 1 });
  }
  if (only) for (const [subject, { line }] of found) if (line !== only) found.delete(subject);
  return [...found].map(([subject, { word, line, count }]) => ({
    kind: 'spelling',
    subject,
    line,
    message: `“${word}” isn’t in the dictionary${count > 1 ? `. It’s in the script ${count} times` : ''}`,
    words: word,
    always: `“${word}”`,
    fixes: [],
  }));
}

export function mistakeAt(state: EditorState, pos: number): Mistake | null {
  const [found] = key.getState(state)!.mistakes.find(pos, pos);
  if (!found) return null;
  return { from: found.from, to: found.to, word: state.doc.textBetween(found.from, found.to) };
}

const allowedWords = (words: string[]) => new Set(words.map(wordKey));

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
