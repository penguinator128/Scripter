import type { Node } from 'prosemirror-model';
import { describe, expect, test } from 'vitest';
import { filmDifferences, isSame, scriptDifferences, scriptsInEither } from '../../src/shared/film/differences';
import { emptyDetails } from '../../src/shared/film/details';
import { filmWith, newFilm, newScriptEntry, readIndex, writeIndex } from '../../src/shared/film/film';
import { newItem } from '../../src/shared/film/items';
import { indexPart, type Parts, scriptPart } from '../../src/shared/film/parts';
import { emptySceneInfo, type ScriptSettings, settingsOf } from '../../src/shared/script/schema';
import { newSticky } from '../../src/shared/script/stickies';
import { changed } from '../helpers/change';
import { script } from '../helpers/script';

const doc = script([['scene', 'INT. SHED - DAY'], ['action', 'A kettle whistles.']]);
const withSettings = (settings: Partial<ScriptSettings>): Node => doc.type.create({ ...doc.attrs, ...settings }, doc.content);
const names = (here: Node, there: Node) => scriptDifferences(here, there).map(({ name }) => name);

test('two things are the same whatever order they were saved in', () => {
  expect(isSame({ a: 1, b: [1, { c: null }] }, { b: [1, { c: null }], a: 1 })).toBe(true);
  expect(isSame({ a: 1 }, { a: 1, b: undefined })).toBe(true);
  expect(isSame([1, 2], [2, 1])).toBe(false);
  expect(isSame({ a: [] }, { a: {} })).toBe(false);
  expect(isSame(null, {})).toBe(false);
});

describe('what isn’t the same about a script, besides its words', () => {
  test('nothing, when it’s the same script', () => {
    expect(scriptDifferences(doc, doc)).toEqual([]);
    // Its words are shown on the page instead.
    const rewritten = changed(doc, ({ tr }) => tr.insertText('Two kettles', doc.firstChild!.nodeSize + 1, doc.firstChild!.nodeSize + 9));
    expect(scriptDifferences(doc, rewritten)).toEqual([]);
  });

  test('its settings, with how many there are if that says something', () => {
    const { titlePage } = settingsOf(doc);
    const line = doc.firstChild!.attrs.id as string;
    const notes = [newSticky({ line, colour: 'yellow' }), newSticky({ line, colour: 'pink' })];
    expect(scriptDifferences(doc, withSettings({ titlePage: { ...titlePage, title: 'Kettle' }, stickies: notes }))).toEqual([
      { name: 'Title page', counts: null },
      { name: 'Notes', counts: [0, 2] },
    ]);
    expect(scriptDifferences(withSettings({ stickies: notes }), withSettings({ stickies: [{ ...notes[0]!, text: 'Louder?' }, notes[1]!] }))).toEqual([
      { name: 'Notes', counts: null },
    ]);
    // What belongs to the whole film is only counted once, with the film.
    expect(names(doc, withSettings({ items: [newItem('Kettle', 'props')] }))).toEqual([]);
  });

  test('what’s written about its scenes, and what its words are linked to', () => {
    const planned = changed(doc, ({ tr }) => tr.setNodeAttribute(0, 'scene', { ...emptySceneInfo, synopsis: 'Tea.' }));
    expect(names(doc, planned)).toEqual(['Scene details']);
    // Nothing written is the same as never having been written in.
    expect(names(doc, changed(doc, ({ tr }) => tr.setNodeAttribute(0, 'scene', emptySceneInfo)))).toEqual([]);
    const start = doc.firstChild!.nodeSize + 3;
    const tagged = changed(doc, ({ tr }) => tr.addMark(start, start + 6, doc.type.schema.marks.item!.create({ id: 'kettle' })));
    expect(names(doc, tagged)).toEqual(['Tags and markings']);
    const bold = changed(doc, ({ tr }) => tr.addMark(start, start + 6, doc.type.schema.marks.bold!.create()));
    expect(names(doc, bold)).toEqual([]);
  });
});

describe('what isn’t the same about a film', () => {
  const index = newFilm();
  const here = filmWith(doc, index);
  const change = (parts: Parts, next: Partial<typeof index>): Parts => ({ ...parts, [indexPart]: writeIndex({ ...readIndex(parts), ...next }) });

  test('its scripts, wherever they are', () => {
    expect(scriptsInEither(here, here)).toEqual([{ id: index.open, name: 'Script 1', isIn: 'both', isDifferent: false }]);
    const extra = newScriptEntry('The other ending');
    const there: Parts = { ...change(here, { scripts: [...index.scripts, extra] }), [scriptPart(extra.id)]: here[scriptPart(index.open)]! };
    expect(scriptsInEither(here, there).map(({ name, isIn }) => [name, isIn])).toEqual([['Script 1', 'both'], ['The other ending', 'there']]);
    expect(scriptsInEither(there, here).map(({ name, isIn, isDifferent }) => [name, isIn, isDifferent])).toEqual([
      ['Script 1', 'both', false],
      ['The other ending', 'here', true],
    ]);
    const rewritten = { ...here, [scriptPart(index.open)]: filmWith(script([['action', 'Hm.']]), index)[scriptPart(index.open)]! };
    expect(scriptsInEither(here, rewritten)).toMatchObject([{ isIn: 'both', isDifferent: true }]);
  });

  test('its name, what’s written about it, and what it needs', () => {
    expect(filmDifferences(here, here)).toEqual([]);
    // Where you were, and when it was saved, don’t say anything about the film.
    expect(filmDifferences(here, change(here, { editedAt: 5, revision: 'other', beside: [{ kind: 'script', id: index.open }] }))).toEqual([]);
    expect(filmDifferences(here, change(here, { title: 'Kettle', scripts: [{ ...index.scripts[0]!, name: 'Draft 2' }] })).map(({ name }) => name)).toEqual([
      'The film’s name',
      'Names of scripts',
    ]);
    const there = filmWith(withSettings({ details: { ...emptyDetails, logline: 'A kettle won’t stop.' }, items: [newItem('Kettle', 'props')] }), index);
    expect(filmDifferences(here, there)).toEqual([
      { name: 'About the film', counts: null },
      { name: 'Elements', counts: [0, 1] },
    ]);
    const kept = change(here, { references: [{ id: 'r', kind: 'script', name: 'Old draft', addedAt: 1 }] });
    expect(filmDifferences(kept, here)).toEqual([{ name: 'Reference scripts', counts: [1, 0] }]);
  });
});
