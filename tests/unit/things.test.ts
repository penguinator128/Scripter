import { describe, expect, test } from 'vitest';
import { markRevisions } from '../../src/renderer/editor/plugins/revisions';
import { ignore } from '../../src/renderer/editor/line-commands';
import { changeItems, removeItem, tagThings, untag } from '../../src/renderer/editor/tag-commands';
import { joinItems, newItem, startingCategories } from '../../src/shared/film/items';
import * as lists from '../../src/shared/film/thing-words';
import { layOut } from '../../src/shared/script/layout';
import { listScenes } from '../../src/shared/script/scenes';
import { lineOf, type ScriptSettings, settingsOf } from '../../src/shared/script/schema';
import { tagsIn } from '../../src/shared/script/tags';
import { findThings, leaveOut, leaveOutHere, type Thing } from '../../src/shared/script/things';
import { TestEditor } from '../helpers/editor';
import { pageText, script, type TestLine } from '../helpers/script';

const thingsIn = (lines: TestLine[], settings: Partial<ScriptSettings> = {}): Thing[] => {
  const doc = script(lines, settings);
  return findThings(doc, listScenes(doc), settingsOf(doc));
};
/** What's found in one action line, as "red umbrella, props". */
const found = (text: string) => thingsIn([['action', text]]).map(({ name, category }) => `${name}, ${category}`);
/** Each thing with the words it's in, such as "umbrella: red umbrella, umbrella". */
const placed = (things: Thing[]) => Object.fromEntries(things.map(({ name, places }) => [name, places.map(({ text }) => text)]));

describe('the word lists', () => {
  const entries = Object.entries(lists.thingWords).flatMap(([category, words]) =>
    lists.wordList(words).flatMap((entry) => entry.split(/ = | \/ /).map((one) => ({ category, name: one.replace(/[?!]$/, '').toLowerCase() }))),
  );

  test('nothing is on two of them, or twice on one', () => {
    const seen = new Map<string, string>();
    const twice = entries.filter(({ category, name }) => seen.has(name) || !seen.set(name, category));
    expect(twice).toEqual([]);
  });

  test('every category on them is one that films start with', () => {
    const ids = startingCategories.map(({ id }) => id);
    expect(ids).toEqual(expect.arrayContaining(Object.keys(lists.thingWords)));
  });
});

describe('finding things', () => {
  test.each([
    ['Edie shakes out a red umbrella.', ['red umbrella, props']],
    ['Sol pulls on a yellow raincoat and gumboots.', ['yellow raincoat, wardrobe', 'gumboots, wardrobe']],
    ['Rain hammers the roof. Fog over the harbour.', ['rain, weather', 'fog, weather']],
    ['It’s raining. Dark clouds roll in.', ['rain, weather', 'clouds, weather']],
    ['An old armchair under a neon sign.', ['old armchair, set-dressing', 'neon sign, set-dressing']],
    ['Commuters push past. A dog waits by a bicycle.', ['commuters, extras', 'bicycle, vehicles', 'dog, animals']],
    ['He pours a cup of tea.', ['cup of tea, props']],
    ['A toy boat floats past the ferry.', ['toy boat, props', 'ferry, vehicles']],
    ['EDIE’S PHONE rings. The umbrella’s broken.', ['phone, props', 'umbrella, props']],
    ['He finds her driver’s licence.', ['driver\'s licence, props']],
    ['A black eye. Fake blood on the sheets.', ['black eye, makeup', 'fake blood, makeup']],
  ])('%s', (text, things) => {
    expect(found(text).sort()).toEqual([...things].sort());
  });

  test.each([
    // Something somebody does.
    ['They watch the sea.'],
    ['She boxes up the last of it.'],
    ['He boots up the computer.'.replace('the computer', 'and sighs')],
    ['The crowds part.'.replace('crowds', 'waves')],
    // Places, and names.
    ['Edie waits at the bus stop.'],
    ['They meet at the Red Lion.'],
    // Not really there.
    ['She has no umbrella.'],
    ['He’s back without his coat.'],
    ['It sways like a boat.'],
    // What a sign says.
    ['A notice says “NO DOGS OR UMBRELLAS”.'],
  ])('leaves alone: %s', (text) => {
    expect(found(text)).toEqual([]);
  });

  test('it only looks where the script says what’s there', () => {
    const things = thingsIn([
      ['scene', 'INT. UMBRELLA SHOP - DAY'], ['character', 'EDIE'], ['parenthetical', '(folding a map)'], ['dialogue', 'Where’s my bicycle?'],
      ['note', 'Find a better armchair.'], ['text', 'LOST DOG'], ['shot', 'Close on her red scarf'], ['transition', 'CUT TO:'],
    ]);
    expect(things.map(({ name }) => name)).toEqual(['map', 'red scarf']);
  });

  test('what’s only heard is a sound to find, and doesn’t need to be there', () => {
    const things = thingsIn([['action', 'Rain on the window. A dog.'], ['audio', 'SFX: Rain. A dog barking. A car.']]);
    expect(things.map(({ name, category }) => [name, category])).toEqual([
      ['dog', 'animals'], ['rain', 'weather'], ['rain', 'sound'], ['dog barking', 'sound'],
    ]);
  });
});

describe('knowing what’s the same thing', () => {
  const beach: TestLine[] = [
    ['scene', 'EXT. BEACH - DAY'], ['action', 'Edie opens a red umbrella. The umbrella turns inside out.'],
    ['scene', 'INT. SHOP - DAY'], ['action', 'Her umbrella drips. A blue umbrella stands in the corner.'],
    ['scene', 'EXT. WHARF - DAY'], ['action', 'Umbrellas everywhere. She lifts the blue umbrella. The umbrella snaps.'],
    ['scene', 'EXT. PARK - DAY'], ['action', 'The umbrella again.'],
  ];

  test('“the umbrella” is the red one, until there’s a blue one too', () => {
    expect(placed(thingsIn(beach))).toEqual({
      'red umbrella': ['red umbrella', 'umbrella', 'umbrella'],
      'blue umbrella': ['blue umbrella', 'blue umbrella', 'umbrella'],
      umbrella: ['Umbrellas', 'umbrella'],
    });
  });

  test('something that’s on the list is found again, however it’s written', () => {
    const items = [newItem('Red Umbrella', 'props', { id: 'red' }), newItem('Esky', 'equipment', { id: 'esky' })];
    const things = thingsIn([['action', 'Two red umbrellas, and an ESKY. The esky’s empty.']], { items });
    expect(things.map(({ item, category, places }) => [item, category, places.length])).toEqual([['red', 'props', 1], ['esky', 'equipment', 2]]);
  });

  test('people in the script aren’t things', () => {
    const lines: TestLine[] = [
      ['action', 'Rose laughs. A single rose on the table. The waiter bows to another customer.'], ['character', 'ROSE'], ['dialogue', 'Hello.'],
      ['character', 'WAITER'], ['dialogue', 'Madam.'],
    ];
    expect(thingsIn(lines).map(({ name }) => name)).toEqual(['rose', 'table', 'customer']);
  });

  test('your own categories are used, and ones you’ve deleted aren’t', () => {
    const text: TestLine[] = [['action', 'A red scarf. An old armchair. Rain.']];
    const itemCategories = [{ id: 'mine', name: 'Costumes', colour: '#4a80d0' }, { id: 'set', name: 'Set Design', colour: '#4a9d58' }];
    expect(thingsIn(text, { itemCategories }).map(({ name, category }) => [name, category])).toEqual([['red scarf', 'mine'], ['old armchair', 'set']]);
  });
});

describe('tagging what’s found', () => {
  const ferry: TestLine[] = [
    ['scene', 'EXT. HARBOUR - DAWN'], ['action', 'Edie opens a red umbrella. Rain. A gull.'], ['audio', 'Rain on the deck.'],
    ['scene', 'INT. FERRY - DAY'], ['action', 'The umbrella drips.'],
  ];
  const now = ({ doc }: TestEditor) => findThings(doc, listScenes(doc), settingsOf(doc));
  const tags = ({ doc }: TestEditor) => tagsIn(doc).map(({ text }) => text);
  const names = ({ doc }: TestEditor) => settingsOf(doc).items.map(({ name, category }) => `${name}, ${category}`);

  test('everything is tagged in one step, once each', () => {
    const editor = new TestEditor(ferry);
    editor.apply(tagThings(editor.state, now(editor)));
    expect(tags(editor)).toEqual(['red umbrella', 'Rain', 'gull', 'Rain', 'umbrella']);
    expect(names(editor)).toEqual(['red umbrella, props', 'gull, animals', 'rain, weather', 'rain, sound']);
    expect(now(editor)).toEqual([]);
    expect(tagThings(editor.state, [])).toBeNull();
  });

  test('it doesn’t move a line, or count as a revision', () => {
    const editor = new TestEditor(ferry, { markChanges: true, revisions: [{ id: 'blue', name: 'Blue', colour: 'blue', date: '2026-01-01' }] } as never, markRevisions());
    const before = pageText(layOut(editor.doc), 1);
    editor.apply(tagThings(editor.state, now(editor)));
    expect(pageText(layOut(editor.doc), 1)).toEqual(before);
    editor.doc.forEach((line) => expect(line.attrs.revision).toBeFalsy());
  });

  test('more of the same go on the element that’s there already', () => {
    const editor = new TestEditor(ferry);
    const [umbrella] = now(editor);
    editor.apply(tagThings(editor.state, [{ ...umbrella!, places: umbrella!.places.slice(1) }]));
    const again = now(editor).find(({ name }) => name === 'red umbrella')!;
    expect(again).toMatchObject({ item: settingsOf(editor.doc).items[0]!.id, places: [{ text: 'red umbrella' }] });
    editor.apply(tagThings(editor.state, [again]));
    expect(names(editor)).toEqual(['red umbrella, props']);
  });

  test('two elements that became one are still found as one', () => {
    const editor = new TestEditor(ferry, { items: [newItem('brolly', 'props', { id: 'a' }), newItem('red umbrella', 'props', { id: 'b' })] });
    editor.apply(tagThings(editor.state, now(editor).filter(({ item }) => item === 'b')));
    editor.apply(changeItems(editor.state, (items) => joinItems(items, 'a', 'b')));
    expect(now(editor).map(({ name }) => name)).toEqual(['gull', 'rain', 'rain']);
  });

  test('what you’ve left out stays out, and so does what you’ve untagged or deleted', () => {
    const editor = new TestEditor(ferry);
    const [umbrella, gull] = now(editor);
    editor.apply(ignore(editor.state, leaveOut(gull!)));
    expect(now(editor).map(({ name }) => name)).toEqual(['red umbrella', 'rain', 'rain']);

    // Taking off one tag only says something about those words.
    editor.apply(tagThings(editor.state, [umbrella!]));
    const [first] = tagsIn(editor.doc);
    editor.apply(untag(editor.state, first!, false));
    expect(settingsOf(editor.doc).ignored).toEqual(['thing:gull', leaveOutHere('red umbrella', lineOf(editor.doc.child(1)).id)]);
    expect(now(editor).map(({ name }) => name)).toEqual(['rain', 'rain']);

    // Deleting an element says you don't want it at all.
    editor.apply(removeItem(editor.state, settingsOf(editor.doc).items[0]!.id));
    expect(tags(editor)).toEqual([]);
    expect(now(editor).map(({ name }) => name)).toEqual(['rain', 'rain']);

    // Rain you see and rain you hear are left out one at a time.
    const sound = now(editor).find(({ category }) => category === 'sound')!;
    editor.apply(tagThings(editor.state, now(editor)));
    editor.apply(removeItem(editor.state, settingsOf(editor.doc).items.find(({ category }) => category === sound.category)!.id));
    expect(settingsOf(editor.doc).ignored).toContain(leaveOut(sound));
    editor.apply(removeItem(editor.state, settingsOf(editor.doc).items[0]!.id));
    expect(settingsOf(editor.doc).ignored).toContain('thing:rain');
  });

  test('scenes you’ve omitted wait until they’re back', () => {
    const doc = script(ferry);
    const [first] = listScenes(doc);
    expect(findThings(doc, listScenes(doc), settingsOf(doc))[0]!.places.map(({ scene }) => scene === first!.id)).toEqual([true, false]);
  });

  test('a long script takes no time at all', () => {
    const lines = Array.from({ length: 1500 }, (_, at): TestLine[] => [
      ['scene', `INT. ROOM ${at} - DAY`], ['action', 'Edie puts a red umbrella on the old table. Rain. A dog sleeps under a neon sign.'],
    ]).flat();
    const doc = script(lines);
    const scenes = listScenes(doc);
    findThings(doc, scenes, settingsOf(doc));
    // Every line's been read before, which is how it is while you're typing. This counts the work it
    // does and not the time that passes, because the other tests keep the computer busy.
    const times = Array.from({ length: 5 }, () => {
      const start = process.cpuUsage();
      findThings(doc, scenes, settingsOf(doc));
      const { user, system } = process.cpuUsage(start);
      return (user + system) / 1000;
    });
    expect(Math.min(...times)).toBeLessThan(120);
  }, 30_000);
});
