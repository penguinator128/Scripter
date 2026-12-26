import type { Transaction } from 'prosemirror-state';
import { EditorState, TextSelection } from 'prosemirror-state';
import { expect, test } from 'vitest';
import { splitBlock } from 'prosemirror-commands';
import { eachLine } from '../../src/shared/script/scenes';
import { newLine, type ScriptSettings } from '../../src/shared/script/schema';
import { TypedCount } from '../../src/shared/script/typed';
import { script, type TestLine } from '../helpers/script';

/** Somebody writing, and what's been counted so far. */
class Writer {
  state: EditorState;
  readonly count = new TypedCount();
  words = 0;
  pages = 0;

  constructor(lines: TestLine[], settings: Partial<ScriptSettings> = {}) {
    this.state = EditorState.create({ doc: script(lines, settings) });
  }

  do(change: Transaction, isTyping = true): this {
    const before = this.state.doc;
    this.state = this.state.apply(change);
    const typed = this.count.look(before, this.state.doc, isTyping);
    this.words += typed?.words ?? 0;
    this.pages += typed?.pages ?? 0;
    return this;
  }

  /** Puts the cursor after some words, or at the end of the first line. */
  after(words = ''): this {
    let at = -1;
    eachLine(this.state.doc, (line, pos) => {
      const found = words ? line.textContent.indexOf(words) : line.content.size;
      if (at < 0 && found >= 0) at = pos + 1 + found + words.length;
    });
    this.state = this.state.apply(this.state.tr.setSelection(TextSelection.create(this.state.doc, at)));
    return this;
  }

  type(text: string): this {
    for (const letter of text) this.do(this.state.tr.insertText(letter));
    return this;
  }

  delete(count: number): this {
    for (let left = count; left > 0; left--) {
      const { to } = this.state.selection;
      this.do(this.state.tr.delete(to - 1, to));
    }
    return this;
  }
}

test('counts words as you type them, and the rows they fill', () => {
  // There's a blank row above it, which fills the page too.
  const writer = new Writer([['action', '']]).after().type('Rain falls on a tin roof.');
  expect([writer.words, writer.pages]).toEqual([6, 2 / 58]);
  writer.type(' Somebody runs past the window with a coat over their head.');
  expect([writer.words, writer.pages]).toEqual([17, 3 / 58]);
});

test('going back over a word doesn’t count it twice, but writing something else does', () => {
  const writer = new Writer([['action', 'The lamp hums.']]).after('hums.').type(' It flickers.');
  expect(writer.words).toBe(2);
  writer.delete(9).type('flickers.');
  expect(writer.words).toBe(2);
  writer.delete(12).type('The bulb goes out.');
  expect(writer.words).toBe(4);
  // So does writing over what was there before, and taking words out isn't a step back.
  const over = new Writer([['action', 'The lamp hums.']]).after('lamp hums.').delete(10);
  expect(over.words).toBe(0);
  expect(over.type('fan stops.').words).toBe(2);
});

test('pasting, undoing and moving don’t count, and never take anything away', () => {
  const writer = new Writer([['action', 'Rain.']]).after('Rain.').type(' More rain.');
  expect(writer.words).toBe(2);
  writer.do(writer.state.tr.insertText(' A very long line that came from somewhere else.'), false);
  expect(writer.words).toBe(2);
  // What you type after that starts from there.
  writer.type(' Then nothing.');
  expect(writer.words).toBe(4);
  // A whole new line that's put in by itself doesn't count either.
  writer.do(writer.state.tr.insert(0, newLine('action', 'Six more words from somewhere else.')));
  expect(writer.words).toBe(4);
  writer.do(writer.state.tr.delete(0, writer.state.doc.child(0).nodeSize), false);
  expect(writer.words).toBe(4);
});

test('carries on from one line to the next', () => {
  const writer = new Writer([['action', '']]).after().type('One two.');
  splitBlock(writer.state, (tr) => writer.do(tr));
  writer.type('Three four.');
  expect(writer.words).toBe(4);
  // Splitting a line you've written doesn't change how much you wrote.
  writer.after('Three');
  splitBlock(writer.state, (tr) => writer.do(tr));
  expect(writer.words).toBe(4);
});

test('counts both sides of dual dialogue, and leaves out notes', () => {
  const both = { left: [['character', 'ANA'], ['dialogue', 'Hi.']], right: [['character', 'BEN'], ['dialogue', 'Hey.']] } satisfies TestLine;
  const writer = new Writer([both, ['note', 'Check this.']]).after('Hey.').type(' You too.');
  expect(writer.words).toBe(2);
  writer.after('Hi.').type(' Same.');
  expect(writer.words).toBe(3);
  writer.after('Check this.').type(' And this.');
  expect(writer.words).toBe(3);
});

test('changing what kind of line it is doesn’t count', () => {
  const writer = new Writer([['note', 'Four words in this.']]);
  const [pos, line] = [0, writer.state.doc.child(0)];
  writer.do(writer.state.tr.setNodeMarkup(pos, null, { ...line.attrs, type: 'action' }));
  expect([writer.words, writer.pages]).toEqual([0, 0]);
});
