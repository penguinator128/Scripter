import { expect, test } from 'vitest';
import { setTone, toneSpot } from '../../src/renderer/editor/tone-commands';
import { listTones } from '../../src/shared/script/tones';
import { markRevisions } from '../../src/renderer/editor/plugins/revisions';
import { TestEditor } from '../helpers/editor';
import type { TestLine } from '../helpers/script';

const lines: TestLine[] = [
  ['scene', 'INT. KITCHEN - NIGHT'],
  ['action', 'The kettle clicks off.'],
  ['character', 'PRIYA'],
  ['dialogue', 'You kept the letters. All of them.'],
  ['parenthetical', '(sitting)'],
  ['dialogue', 'I thought you’d thrown them out.'],
  ['character', 'DEV'],
  ['dialogue', 'Tea?'],
  ['voiceover', 'NARRATOR'],
];
const spot = ({ state }: TestEditor) => toneSpot(state);
const tones = ({ doc }: TestEditor) => listTones(doc).map(({ text, above, below, name }) => [name, text, above, below]);

test('a name is about everything they say, and a click in it about that word', () => {
  const editor = new TestEditor(lines).clickIn('PRIYA');
  expect(spot(editor)).toMatchObject({ name: 'PRIYA', words: '', tone: null });
  expect(editor.text(spot(editor)!)).toContain('You kept the letters. All of them.');
  expect(editor.text(spot(editor)!)).toContain('thrown them out.');
  editor.clickIn('letters');
  expect(spot(editor)).toMatchObject({ name: 'PRIYA', words: 'letters', tone: null });
  editor.select('All of them.');
  expect(spot(editor)).toMatchObject({ words: 'All of them.', tone: null });
  // Spaces you've caught by accident aren't part of it.
  editor.select(' All of them');
  expect(editor.text(spot(editor)!)).toBe('All of them');
});

test('there’s nothing to give a tone to outside a speech, or before anything’s said', () => {
  const editor = new TestEditor(lines);
  for (const words of ['KITCHEN', 'kettle', 'sitting', 'NARRATOR']) expect(spot(editor.clickIn(words))).toBeNull();
  expect(spot(editor.select('clicks', 'You kept'))).toBeNull();
});

test('a note can be written, changed and taken away, a step at a time', () => {
  const editor = new TestEditor(lines, { revisions: [{ id: 'r', name: 'Blue', colour: 'blue', date: '' }], markChanges: true }, markRevisions()).clickIn('PRIYA');
  editor.apply(setTone(editor.state, spot(editor)!, { above: ' hurt, hiding it ' }));
  const all = 'You kept the letters. All of them. I thought you’d thrown them out.';
  expect(tones(editor)).toEqual([['PRIYA', all, 'hurt, hiding it', '']]);
  editor.apply(setTone(editor.state, spot(editor)!, { below: 'nearly laughing' }));
  expect(tones(editor)).toEqual([['PRIYA', all, 'hurt, hiding it', 'nearly laughing']]);
  expect(setTone(editor.state, spot(editor)!, { below: 'nearly laughing ' })).toBeNull();
  editor.apply(setTone(editor.state, spot(editor)!, { above: '', below: '' }));
  expect(tones(editor)).toEqual([]);
  // It isn't a change to the writing.
  expect(editor.doc.child(3).attrs.revision).toBeNull();
});

test('the tone can shift partway, and each note is found by clicking its words', () => {
  const editor = new TestEditor(lines).clickIn('PRIYA');
  editor.apply(setTone(editor.state, spot(editor)!, { above: 'calm' }));
  editor.select('All of them.');
  editor.apply(setTone(editor.state, spot(editor)!, { above: 'less calm' }));
  expect(tones(editor).map(([, text, above]) => [text, above])).toEqual([
    ['You kept the letters. All of them. I thought you’d thrown them out.', 'calm'],
    ['All of them.', 'less calm'],
  ]);
  editor.clickIn('them.');
  expect(spot(editor)).toMatchObject({ words: 'All of them.', tone: { above: 'less calm' }, word: { text: 'them' } });
  editor.clickIn('letters');
  expect(spot(editor)).toMatchObject({ words: '', tone: { above: 'calm' }, word: { text: 'letters' } });
  // Changing one leaves the other alone.
  editor.apply(setTone(editor.state, spot(editor)!, { above: 'too calm' }));
  expect(tones(editor).map(([, , above]) => above)).toEqual(['too calm', 'less calm']);
});

test('more of a speech joins the note about all of it', () => {
  const editor = new TestEditor([['character', 'DEV'], ['dialogue', 'Tea?']]).clickIn('DEV');
  editor.apply(setTone(editor.state, spot(editor)!, { above: 'bright' }));
  const { doc } = editor;
  const end = doc.content.size;
  editor.state = editor.state.apply(
    editor.state.tr.insert(end, [doc.type.schema.nodes.line!.create({ id: 'x', type: 'dialogue' }, doc.type.schema.text('Or something stronger?'))]),
  );
  editor.clickIn('DEV');
  expect(spot(editor)).toMatchObject({ tone: { above: 'bright' } });
  editor.apply(setTone(editor.state, spot(editor)!, { below: 'hopeful' }));
  expect(tones(editor)).toEqual([['DEV', 'Tea? Or something stronger?', 'bright', 'hopeful']]);
});

test('in dual dialogue, only that side’s speech counts', () => {
  const side = (name: string, text: string): TestLine[] => [['character', name], ['dialogue', text]];
  const editor = new TestEditor([{ left: side('PRIYA', 'Go.'), right: side('DEV', 'Stay.') }]).clickIn('DEV');
  editor.apply(setTone(editor.state, spot(editor)!, { above: 'quiet' }));
  expect(tones(editor)).toEqual([['DEV', 'Stay.', 'quiet', '']]);
});

test('you can choose the whole speech, or just the word you clicked', () => {
  const editor = new TestEditor(lines).clickIn('letters');
  expect(toneSpot(editor.state, 'speech')).toMatchObject({ words: '', tone: null });
  editor.apply(setTone(editor.state, toneSpot(editor.state, 'speech')!, { above: 'calm' }));
  expect(spot(editor)).toMatchObject({ words: '', tone: { above: 'calm' }, word: { text: 'letters' } });
  const word = toneSpot(editor.state, 'word')!;
  expect(word).toMatchObject({ words: 'letters', tone: null });
  editor.apply(setTone(editor.state, word, { below: 'sharp' }));
  expect(tones(editor)).toHaveLength(2);
  expect(spot(editor)).toMatchObject({ words: 'letters', tone: { below: 'sharp' }, word: null });
});
