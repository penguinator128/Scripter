import { describe, expect, test } from 'vitest';
import { rename } from '../../src/renderer/editor/line-commands';
import {
  changeCategory, changeFields, changePerson, changePlace, connectPeople, labelRelationship, placePeople, removePerson,
} from '../../src/renderer/editor/people-commands';
import { filmWith, readFilmSettings, readIndex, scriptIn, withFilmSettings } from '../../src/shared/film/film';
import { newItem } from '../../src/shared/film/items';
import { blankPerson, blankPlace, type Person } from '../../src/shared/film/people';
import { castOf, gatherCast, gatherLocations } from '../../src/shared/script/cast';
import { listScenes } from '../../src/shared/script/scenes';
import { schema, settingsOf } from '../../src/shared/script/schema';
import { gatherItems } from '../../src/shared/script/tags';
import { TestEditor } from '../helpers/editor';
import { lineTexts, script, type TestLine } from '../helpers/script';

const lines: TestLine[] = [
  ['scene', 'EXT. HARBOUR - DAWN'],
  ['voiceover', 'NARRATOR'],
  ['dialogue', 'It rained all week.'],
  ['character', 'EDIE'],
  ['dialogue', 'Is that yours?'],
  ['scene', 'INT. FERRY - DAY'],
  ['action', 'A ticket inspector waits by the door.'],
  ['character', 'EDIE (V.O.)'],
  ['dialogue', 'I never did find out.'],
  ['character', 'TOM'],
  ['dialogue', 'Find out what?'],
  ['scene', 'EXT. HARBOUR - DUSK'],
  ['action', 'Nobody.'],
];

const person = (name: string, rest: Partial<Person> = {}): Person => ({ ...blankPerson(name), ...rest });
const castIn = ({ doc }: TestEditor) => gatherCast(doc, listScenes(doc));
const placesIn = ({ doc }: TestEditor) => gatherLocations(doc, listScenes(doc));
const settings = ({ doc }: TestEditor) => settingsOf(doc);

describe('who’s in the film', () => {
  test('everyone who speaks is, and a voiceover counts as much as anyone', () => {
    const editor = new TestEditor(lines);
    expect(castIn(editor).map(({ name, heard, scenes, speeches }) => [name, heard, scenes.length, speeches.length])).toEqual([
      ['EDIE', 'both', 2, 2],
      ['NARRATOR', 'voice', 1, 1],
      ['TOM', 'screen', 1, 1],
    ]);
  });

  test('so is anyone tagged as Cast, or written about, even if they never speak', () => {
    const inspector = newItem('ticket inspector', 'cast');
    const doc = script(lines, { items: [inspector], people: [person('GULL', { notes: 'Try a puppet' }), person('OLD NAME', { same: ['OLDER'] })] });
    const words = [schema.text('A '), schema.text('ticket inspector', [schema.marks.item.create({ id: inspector.id })]), schema.text(' waits.')];
    const tagged = doc.copy(doc.content.replaceChild(6, doc.child(6).type.create(doc.child(6).attrs, words)));
    const scenes = listScenes(tagged);
    const cast = gatherCast(tagged, scenes);
    expect(cast.map(({ name, isHere, heard }) => [name, isHere, heard])).toEqual([
      ['EDIE', true, 'both'],
      ['NARRATOR', true, 'voice'],
      ['TOM', true, 'screen'],
      ['TICKET INSPECTOR', true, 'screen'],
      ['GULL', false, 'screen'],
    ]);
    expect(castOf(cast, scenes[1]!).map(({ name }) => name)).toEqual(['EDIE', 'TOM', 'TICKET INSPECTOR']);
    expect(castOf(cast, scenes[0]!).map(({ name }) => name)).toEqual(['NARRATOR', 'EDIE']);
  });

  test('you can say somebody’s only a voice, whatever the script does', () => {
    const editor = new TestEditor(lines, { people: [person('TOM', { heard: 'voice', description: 'Tall' })] });
    const tom = castIn(editor).find(({ name }) => name === 'TOM')!;
    expect(tom.heard).toBe('voice');
    expect(tom.about.description).toBe('Tall');
  });
});

describe('a character’s page', () => {
  test('is kept while there’s something on it, and never changes the script', () => {
    const editor = new TestEditor(lines);
    const before = lineTexts(editor.doc);
    editor.apply(changePerson(editor.state, 'EDIE', { goal: 'To get home' }));
    editor.apply(changePerson(editor.state, 'EDIE', { fear: 'Deep water' }));
    expect(settings(editor).people).toHaveLength(1);
    expect(castIn(editor)[0]!.about).toMatchObject({ goal: 'To get home', fear: 'Deep water', description: '' });
    editor.apply(changePerson(editor.state, 'EDIE', { goal: '', fear: ' ' }));
    expect(settings(editor).people).toEqual([]);
    expect(lineTexts(editor.doc)).toEqual(before);
  });

  test('has what you wrote about them as an element, and then it’s only in one place', () => {
    const items = [newItem('Tom', 'cast', { description: 'Tall, soaked', notes: 'Ask Sam’s dad', who: 'Sam' }), newItem('Tom', 'props', { notes: 'A drum' })];
    const editor = new TestEditor(lines, { items });
    expect(castIn(editor).find(({ name }) => name === 'TOM')!.about).toMatchObject({ description: 'Tall, soaked', notes: 'Ask Sam’s dad' });
    editor.apply(changePerson(editor.state, 'TOM', { age: '40' }));
    expect(settings(editor).people).toMatchObject([{ name: 'TOM', age: '40', description: 'Tall, soaked', notes: 'Ask Sam’s dad' }]);
    expect(settings(editor).items).toMatchObject([{ description: '', notes: '', who: 'Sam' }, { notes: 'A drum' }]);
  });

  test('can have boxes of your own, and taking one away takes what’s in it', () => {
    const editor = new TestEditor(lines);
    editor.apply(changeFields(editor.state, [{ id: 'song', name: 'Song' }, { id: 'shoes', name: 'Shoes' }]));
    editor.apply(changePerson(editor.state, 'EDIE', { own: { song: 'A sea shanty', shoes: 'Red' } }));
    editor.apply(changePerson(editor.state, 'TOM', { own: { shoes: 'None' } }));
    editor.apply(changeFields(editor.state, [{ id: 'song', name: 'Theme song' }]));
    expect(settings(editor).people.map(({ name, own }) => [name, own])).toEqual([['EDIE', { song: 'A sea shanty' }]]);
  });

  test('connects two people once, whichever way round', () => {
    const editor = new TestEditor(lines);
    const { change, relationship } = connectPeople(editor.state, 'EDIE', 'TOM');
    editor.apply(change).apply(labelRelationship(editor.state, relationship.id, 'neighbours'));
    expect(settings(editor).relationships).toMatchObject([{ from: 'EDIE', to: 'TOM', label: 'neighbours' }]);
    expect(connectPeople(editor.state, 'TOM', 'EDIE')).toMatchObject({ change: null, relationship: { label: 'neighbours' } });
    expect(connectPeople(editor.state, 'TOM', 'TOM').change).toBeNull();
    editor.apply(removePerson(editor.state, 'TOM'));
    expect(settings(editor).relationships).toEqual([]);
  });
});

describe('renaming', () => {
  const filled = () =>
    new TestEditor(lines, {
      people: [person('EDIE', { goal: 'To get home', age: '30' }), person('TOM', { goal: 'To be left alone', at: { x: 40, y: 60 } })],
      relationships: [{ id: 'a', from: 'EDIE', to: 'TOM', label: 'neighbours' }, { id: 'b', from: 'NARRATOR', to: 'EDIE', label: 'the same person' }],
      places: [{ ...blankPlace('HARBOUR'), address: '1 Sea Road' }],
    });

  test('takes everything about a character along', () => {
    const editor = filled();
    editor.apply(rename(editor.state, 'character', 'EDIE', 'EDITH'));
    const edith = castIn(editor).find(({ name }) => name === 'EDITH')!;
    expect(edith).toMatchObject({ isHere: true, about: { goal: 'To get home', age: '30' } });
    expect(settings(editor).relationships.map(({ from, to }) => [from, to])).toEqual([['EDITH', 'TOM'], ['NARRATOR', 'EDITH']]);
    expect(lineTexts(editor.doc).filter(([type]) => type === 'character').map(([, text]) => text)).toEqual(['NARRATOR', 'EDITH', 'EDITH (V.O.)', 'TOM']);
  });

  test('joins two people without losing a word', () => {
    const editor = filled();
    editor.apply(rename(editor.state, 'character', 'TOM', 'EDIE'));
    expect(settings(editor).people).toMatchObject([
      { name: 'EDIE', goal: 'To get home\n\nTo be left alone', age: '30', at: { x: 40, y: 60 } },
    ]);
    // Nobody's connected to themselves.
    expect(settings(editor).relationships.map(({ id }) => id)).toEqual(['b']);
  });

  test('joins the connections of two people who are now one', () => {
    const editor = filled();
    editor.apply(connectPeople(editor.state, 'NARRATOR', 'TOM').change);
    const id = settings(editor).relationships.at(-1)!.id;
    editor.apply(labelRelationship(editor.state, id, 'watching'));
    editor.apply(rename(editor.state, 'character', 'TOM', 'EDIE'));
    expect(settings(editor).relationships).toMatchObject([{ id: 'b', label: 'the same person / watching' }]);
  });

  test('takes a location’s page along', () => {
    const editor = filled();
    editor.apply(rename(editor.state, 'location', 'HARBOUR', 'MARINA'));
    expect(placesIn(editor)[0]).toMatchObject({ name: 'MARINA', about: { address: '1 Sea Road' }, setting: 'exterior' });
    expect(placesIn(editor)[0]!.scenes).toHaveLength(2);
  });

  test('another script in the film that still has the old name finds the same page', () => {
    const editor = filled();
    editor.apply(rename(editor.state, 'character', 'EDIE', 'EDITH')).apply(rename(editor.state, 'location', 'HARBOUR', 'MARINA'));
    const { people, relationships, places } = settings(editor);
    const other = new TestEditor(lines, { people, relationships, places });
    const edie = castIn(other).find(({ name }) => name === 'EDIE')!;
    expect(edie.about).toMatchObject({ name: 'EDITH', goal: 'To get home' });
    expect(castIn(other).map(({ name }) => name)).toEqual(['EDIE', 'NARRATOR', 'TOM']);
    expect(placesIn(other)[0]).toMatchObject({ name: 'HARBOUR', about: { address: '1 Sea Road' } });
    // Changing it there changes the one page.
    other.apply(changePerson(other.state, edie.about.name, { age: '31' }));
    expect(settings(other).people.map(({ name, age }) => [name, age])).toEqual([['EDITH', '31'], ['TOM', '']]);
  });

  test('somebody new with an old name starts with a blank page', () => {
    const editor = filled();
    editor.apply(rename(editor.state, 'character', 'EDIE', 'EDITH'));
    const { people } = settings(editor);
    const later = new TestEditor([...lines, ['character', 'EDITH'], ['dialogue', 'Me too.']], { people });
    const edie = castIn(later).find(({ name }) => name === 'EDIE')!;
    expect(edie.about).toMatchObject({ name: 'EDIE', goal: '' });
    later.apply(changePerson(later.state, edie.about.name, { goal: 'Something else' }));
    expect(settings(later).people.map(({ name, goal }) => [name, goal])).toContainEqual(['EDITH', 'To get home']);
  });

  test('going back to an old name leaves nothing behind', () => {
    const editor = filled();
    const before = settings(editor);
    editor.apply(rename(editor.state, 'character', 'EDIE', 'EDITH')).apply(rename(editor.state, 'character', 'EDITH', 'EDIE'));
    expect(settings(editor).people.map(({ same, ...rest }) => rest)).toEqual(before.people.map(({ same, ...rest }) => rest));
    expect(settings(editor).people[0]!.same).toEqual(['EDITH']);
  });
});

test('a place on the map keeps a page, and letting go of it doesn’t', () => {
  const editor = new TestEditor(lines);
  editor.apply(placePeople(editor.state, new Map([['EDIE', { x: 0, y: 20 }], ['TOM', { x: 200, y: 20 }]])));
  expect(settings(editor).people.map(({ name, at }) => [name, at])).toEqual([['EDIE', { x: 0, y: 20 }], ['TOM', { x: 200, y: 20 }]]);
  // It isn't something you've written about them, so they aren't listed once they've left the script.
  const without = script([['scene', 'EXT. HARBOUR - DAWN']], { people: settings(editor).people });
  expect(gatherCast(without, listScenes(without))).toEqual([]);
  editor.apply(placePeople(editor.state, new Map([['EDIE', null], ['TOM', null]])));
  expect(settings(editor).people).toEqual([]);
});

test('somebody who’s connected to anyone stays, even after their last line is cut', () => {
  const editor = new TestEditor(lines);
  editor.apply(connectPeople(editor.state, 'EDIE', 'TOM').change!);
  const cut = script(lines.filter((line) => !Array.isArray(line) || !['TOM', 'Find out what?'].includes(line[1])), settings(editor));
  const tom = gatherCast(cut, listScenes(cut)).find(({ name }) => name === 'TOM');
  expect(tom).toMatchObject({ isHere: false, speeches: [], scenes: [] });
});

test('a location says what its headings say, until you do', () => {
  const editor = new TestEditor([
    ['scene', 'INT. CAR - DAY'], ['scene', 'EXT. CAR - DAY'], ['scene', 'INT./EXT. BUS - DAY'], ['scene', 'I/E VAN - DAY'],
    ['scene', 'EXT. ROOF - DAY'], ['scene', 'EST. CITY - DAY'],
  ]);
  const settingOf = () => Object.fromEntries(placesIn(editor).map(({ name, setting }) => [name, setting]));
  expect(settingOf()).toEqual({ CAR: 'both', BUS: 'both', VAN: 'both', ROOF: 'exterior', CITY: '' });
  editor.apply(changePlace(editor.state, 'CAR', { setting: 'interior', power: 'From the battery' }));
  expect(settingOf()).toMatchObject({ CAR: 'interior' });
  expect(settings(editor).places).toMatchObject([{ name: 'CAR', power: 'From the battery', pictures: [] }]);
});

test('they’re saved once, for the whole film', () => {
  const doc = script(lines, { people: [person('EDIE', { goal: 'To get home' })], places: [{ ...blankPlace('HARBOUR'), notes: 'Windy' }] });
  const parts = filmWith(doc);
  expect(readFilmSettings(parts)).toMatchObject({ people: [{ name: 'EDIE', goal: 'To get home' }], places: [{ notes: 'Windy' }] });
  expect(settingsOf(scriptIn(parts, readIndex(parts).open)).people).toHaveLength(1);
  expect(new TextDecoder().decode(parts[`scripts/${readIndex(parts).open}.json`])).not.toContain('To get home');
  const other = withFilmSettings(script([['scene', 'INT. HALL - DAY']]), readFilmSettings(parts));
  expect(settingsOf(other).places[0]!.notes).toBe('Windy');
});

test('something that turns out not to be a character takes what you wrote about it along', () => {
  const items = [newItem('Gull', 'cast', { who: 'Sam' }), newItem('Tom', 'cast')];
  const editor = new TestEditor(lines, { items });
  const gathered = () => gatherItems(editor.doc, listScenes(editor.doc), settings(editor));
  editor.apply(changePerson(editor.state, 'GULL', { notes: 'Try a puppet', description: 'Grey' }));
  expect(gathered()[0]).toMatchObject({ name: 'Gull', person: 'GULL', notes: 'Try a puppet', isCharacter: false });
  editor.apply(changeCategory(editor.state, gathered()[0]!, 'animals'));
  expect(settings(editor).items[0]).toMatchObject({ category: 'animals', notes: 'Try a puppet', description: 'Grey', who: 'Sam' });
  expect(settings(editor).people).toEqual([]);
  // Somebody who speaks is still a character, whatever happens to the element.
  editor.apply(changePerson(editor.state, 'TOM', { notes: 'Never blinks' }));
  editor.apply(changeCategory(editor.state, gathered()[1]!, 'props'));
  expect(settings(editor).people).toMatchObject([{ name: 'TOM', notes: 'Never blinks' }]);
  expect(gathered().find(({ person }) => person === 'TOM')).toMatchObject({ isCharacter: true, notes: 'Never blinks' });
});
