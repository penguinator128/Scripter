import { closeHistory, history, undo } from 'prosemirror-history';
import type { Node } from 'prosemirror-model';
import { EditorState, type Plugin, TextSelection, type Transaction } from 'prosemirror-state';
import { expect } from 'vitest';
import { eachLine } from '../../src/shared/script/scenes';
import { lineOf, type ScriptSettings } from '../../src/shared/script/schema';
import { script, type TestLine } from './script';

/** Two marks on the same words can come in either order, and mean the same. */
const asSaved = (doc: Node) =>
  JSON.stringify(doc.toJSON(), (key, value) => (key === 'marks' ? value.map((one: object) => JSON.stringify(one)).sort() : value));

/** A script being edited, without a window. Every change is checked to be one step to undo. */
export class TestEditor {
  state: EditorState;

  constructor(lines: TestLine[], settings: Partial<ScriptSettings> = {}, ...plugins: Plugin[]) {
    this.state = EditorState.create({ doc: script(lines, settings), plugins: [history(), ...plugins] });
  }

  get doc() {
    return this.state.doc;
  }

  /** The ID of a line, counting the ones in dual dialogue too. */
  id(index: number): string {
    const ids: string[] = [];
    eachLine(this.doc, (line) => ids.push(lineOf(line).id));
    return ids[index]!;
  }

  /** Selects from the start of some words to the end of others, or puts the cursor in the middle of them. */
  select(words: string, until = words): this {
    return this.#select(this.#find(words), this.#find(until) + until.length);
  }
  clickIn(words: string): this {
    const at = this.#find(words) + Math.floor(words.length / 2);
    return this.#select(at, at);
  }

  /** Puts the cursor at the end of what's selected. */
  moveToEnd(): this {
    return this.#select(this.state.selection.to, this.state.selection.to);
  }

  apply(change: Transaction | null): this {
    expect(change).not.toBeNull();
    const before = this.doc;
    this.state = this.state.apply(closeHistory(change!));
    let after = this.state;
    undo(this.state, (tr) => (after = this.state.apply(tr)));
    expect(asSaved(after.doc)).toBe(asSaved(before));
    return this;
  }

  /** The words between two places. */
  text({ from, to }: { from: number; to: number }): string {
    return this.doc.textBetween(from, to, undefined, '\n');
  }

  #find(words: string): number {
    let found = -1;
    eachLine(this.doc, (line, pos) => {
      const at = line.textContent.indexOf(words);
      if (found < 0 && at >= 0) found = pos + 1 + at;
    });
    expect(found, `“${words}” is in the script`).toBeGreaterThan(0);
    return found;
  }

  #select(from: number, to: number): this {
    this.state = this.state.apply(this.state.tr.setSelection(TextSelection.create(this.doc, from, to)));
    return this;
  }
}
