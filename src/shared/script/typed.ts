import type { Node } from 'prosemirror-model';
import { papers, rowsOfLine } from './layout';
import { lineWords } from './scenes';
import { lineOf, settingsOf } from './schema';

/** What you've just typed. */
export interface Typed {
  words: number;
  /** The part of a page it fills. */
  pages: number;
}

/** What a line's gained since you started on it, and how much of that has been counted. */
interface Gain {
  words: number;
  rows: number;
  countedWords: number;
  countedRows: number;
}

/**
 * Counts what you write, as you type it. Pasting, moving and undoing don't count, and nothing's ever
 * taken away, so cutting a scene is never a step back. Going back over a word to fix it doesn't count
 * it twice, but writing a line again from scratch does, because that's writing too.
 */
export class TypedCount {
  readonly #gains = new Map<string, Gain>();

  /** Looks at one change to the script. Null when there's nothing to count. */
  look(before: Node, after: Node, isTyping: boolean): Typed | null {
    const change = onlyLine(before, after);
    if (!change) return null;
    const { was, is } = change;
    const { id, type } = lineOf(is);
    const paper = papers[settingsOf(after).paper];
    const words = type === 'note' ? 0 : lineWords(is) - lineWords(was);
    const rows = type === 'note' ? 0 : rowsOfLine(is, paper) - rowsOfLine(was, paper);
    if (words === 0 && rows === 0) return null;
    if (!isTyping || type !== lineOf(was).type) {
      // It's changed some other way, so what comes next is counted from here.
      this.#gains.delete(id);
      return null;
    }
    const gain = this.#gains.get(id) ?? { words: 0, rows: 0, countedWords: 0, countedRows: 0 };
    this.#gains.set(id, gain);
    gain.words = Math.max(0, gain.words + words);
    gain.rows = Math.max(0, gain.rows + rows);
    const more = { words: Math.max(0, gain.words - gain.countedWords), rows: Math.max(0, gain.rows - gain.countedRows) };
    if (more.words === 0 && more.rows === 0) return null;
    gain.countedWords += more.words;
    gain.countedRows += more.rows;
    return { words: more.words, pages: more.rows / paper.rows };
  }
}

/** The one line that's different, when nothing else is. Lines that haven't changed are the very same objects, so this is quick. */
function onlyLine(before: Node, after: Node): { was: Node; is: Node } | null {
  if (before.childCount !== after.childCount) return null;
  let found: { was: Node; is: Node } | null = null;
  for (let index = 0; index < after.childCount; index++) {
    const [was, is] = [before.child(index), after.child(index)];
    if (was === is) continue;
    if (found) return null;
    found = { was, is };
  }
  if (!found || found.was.type !== found.is.type) return null;
  const { was, is } = found;
  if (is.type.name === 'line') return lineOf(was).id === lineOf(is).id ? found : null;
  return is.type.name === 'dual' || is.type.name === 'dualSide' ? onlyLine(was, is) : null;
}
