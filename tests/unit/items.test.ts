import { closeHistory, history, undo } from 'prosemirror-history';
import type { Node } from 'prosemirror-model';
import { EditorState, type Plugin, TextSelection, type Transaction } from 'prosemirror-state';
import { describe, expect, test } from 'vitest';
import { applyCleanup } from '../../src/renderer/editor/cleanup-commands';
import { rename } from '../../src/renderer/editor/line-commands';
import { markRevisions } from '../../src/renderer/editor/plugins/revisions';
import { omitScene } from '../../src/renderer/editor/scene-commands';
import {
  addItem, changeItem, changeItems, removeItem, tagAt, type TagChoice, tagMentions, tagWords, untag, wordsToTag,
} from '../../src/renderer/editor/tag-commands';
import { readNotes, shape } from '../../src/shared/cleanup/cleanup';
import { exportScript } from '../../src/shared/convert';
import { filmWith, readIndex, scriptIn } from '../../src/shared/film/film';
import { type Item, joinItems, newItem, nextColour, startingCategories, totalCost } from '../../src/shared/film/items';
import { layOut } from '../../src/shared/script/layout';
import { listScenes } from '../../src/shared/script/scenes';
import { lineOf, settingsOf } from '../../src/shared/script/schema';
import { filterItems, gatherItems, groupItems, mentionsOf, tagsIn } from '../../src/shared/script/tags';
import { lineTexts, pageText, script, type TestLine } from '../helpers/script';

const harbour: TestLine[] = [
  ['scene', 'EXT. HARBOUR - DAWN'],
  ['action', 'Edie shakes out a red umbrella. A bicycle leans on the wall.'],
  ['character', 'EDIE'],
  ['dialogue', 'Is that your red umbrella?'],
  ['scene', 'INT. FERRY - DAY'],
  ['action', 'The Red Umbrella drips by the door. Two red umbrellas hang above it.'],
  ['voiceover', 'NARRATOR'],
  ['dialogue', 'It rained all week.'],
];

/** An editor with Undo. Every change is checked to be one step back. */
function open(lines: TestLine[] = harbour, settings = {}, ...plugins: Plugin[]) {
  let state = EditorState.create({ doc: script(lines, settings), plugins: [history(), ...plugins] });
  const editor = {
    get state() {
      return state;
    },
    get items() {
      return settingsOf(state.doc).items;
    },
    get gathered() {
      return gatherItems(state.doc, listScenes(state.doc), settingsOf(state.doc));
    },
    /** Selects some words, the first time they appear at or after a line. */
    select(words: string, line = 0) {
      let from = -1;
      state.doc.forEach((node, pos, index) => {
        const at = node.textContent.indexOf(words);
        if (from < 0 && index >= line && at >= 0) from = pos + 1 + at;
      });
      state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, from + words.length)));
    },
    put(at: number) {
      state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, at)));
    },
    apply(change: Transaction | null) {
      expect(change).not.toBeNull();
      const before = state.doc;
      state = state.apply(closeHistory(change!));
      let after = state;
      undo(state, (tr) => (after = state.apply(tr)));
      expect(after.doc.eq(before)).toBe(true);
    },
    tag(words: string, choice: TagChoice = { category: 'props' }, line = 0) {
      editor.select(words, line);
      const { change, item } = tagWords(state, wordsToTag(state)!, choice, false);
      editor.apply(change);
      return item;
    },
  };
  return editor;
}
const tagged = (doc: Node) => tagsIn(doc).map(({ text }) => text);

describe('tagging words', () => {
  test('makes an element with those words, and never changes what’s written', () => {
    const editor = open();
    const { id } = editor.tag('red umbrella');
    expect(lineTexts(editor.state.doc)).toEqual(harbour.map((line) => (line as string[])[0] === 'voiceover' ? ['character', 'NARRATOR'] : line));
    expect(editor.items).toEqual([{ ...newItem('red umbrella', 'props'), id }]);
    expect(tagged(editor.state.doc)).toEqual(['red umbrella']);
  });

  test('leaves spaces and punctuation at the ends out of it', () => {
    const editor = open();
    editor.select(' bicycle leans on the wall.');
    expect(wordsToTag(editor.state)!.text).toBe('bicycle leans on the wall');
    editor.select('. A');
    expect(wordsToTag(editor.state)!.text).toBe('A');
    editor.select('. ');
    expect(wordsToTag(editor.state)).toBeNull();
  });

  test('uses the word the cursor’s in when nothing’s selected', () => {
    const editor = open([['action', "The captain's half-open tin, 2 cups."]]);
    editor.put(8);
    expect(wordsToTag(editor.state)).toEqual({ from: 5, to: 14, text: "captain's" });
    editor.put(17);
    expect(wordsToTag(editor.state)!.text).toBe('half-open');
    editor.put(1);
    expect(wordsToTag(editor.state)!.text).toBe('The');
  });

  test('tags one line at a time', () => {
    const editor = open();
    const { doc } = editor.state;
    const select = TextSelection.create(doc, 3, doc.child(0).nodeSize + 5);
    expect(wordsToTag(editor.state.apply(editor.state.tr.setSelection(select)))).toBeNull();
  });

  test('the same words in the same category are the same element', () => {
    const editor = open();
    const first = editor.tag('red umbrella');
    expect(editor.tag('Red Umbrella', undefined, 4).id).toBe(first.id);
    expect(editor.items).toHaveLength(1);
    expect(editor.items[0]!.name).toBe('red umbrella');
    expect(editor.tag('red umbrella', { category: 'wardrobe' }, 3).id).not.toBe(first.id);
    expect(editor.items).toHaveLength(2);
  });

  test('changing your mind about the category moves it, with everything you’ve written about it', () => {
    const editor = open();
    const { id } = editor.tag('red umbrella');
    editor.apply(tagMentions(editor.state, editor.items[0]!));
    editor.apply(changeItem(editor.state, id, { cost: '$40' }));
    editor.tag('red umbrella', { category: 'wardrobe' });
    expect(editor.items.map(({ category, cost }) => [category, cost])).toEqual([['wardrobe', '$40']]);
    expect(editor.gathered[0]!.tags).toHaveLength(3);
  });

  test('moving it to where there’s already one makes them one', () => {
    const editor = open();
    const first = editor.tag('red umbrella', { category: 'wardrobe' });
    editor.tag('red umbrella', undefined, 3);
    editor.tag('red umbrella', { category: 'wardrobe' }, 3);
    expect(editor.items.map(({ id }) => id)).toEqual([first.id]);
    expect(editor.gathered[0]!.tags).toHaveLength(2);
  });

  test('tagging more words around a tag replaces it, and leaves nothing empty behind', () => {
    const editor = open();
    editor.tag('umbrella');
    editor.tag('red umbrella');
    expect(editor.items.map(({ name }) => name)).toEqual(['red umbrella']);
    expect(tagged(editor.state.doc)).toEqual(['red umbrella']);
  });

  test('but one you’ve written about always stays', () => {
    const editor = open();
    const { id } = editor.tag('umbrella');
    editor.apply(changeItem(editor.state, id, { cost: '$40' }));
    editor.tag('red umbrella');
    expect(editor.items.map(({ name }) => name)).toEqual(['umbrella', 'red umbrella']);
  });

  test('words can point to an element with another name', () => {
    const editor = open();
    const { id } = editor.tag('red umbrella');
    editor.tag('red umbrellas', { item: id }, 5);
    expect(editor.items).toHaveLength(1);
    expect(editor.gathered[0]!.inScenes.map(({ number }) => number)).toEqual(['1', '2']);
  });

  test('typing after a tag isn’t part of it, and typing inside it is', () => {
    const editor = open([['action', 'A red umbrella.']]);
    editor.tag('red umbrella');
    const typed = (at: number, text: string) => tagged(editor.state.apply(editor.state.tr.insertText(text, at)).doc);
    expect(typed(15, ' stand')).toEqual(['red umbrella']);
    expect(typed(6, ' and blue')).toEqual(['red and blue umbrella']);
  });

  test('knows which tag the cursor’s in, and takes it off again', () => {
    const editor = open();
    editor.tag('red umbrella');
    expect(tagAt(editor.state)!.item.name).toBe('red umbrella');
    editor.put(tagAt(editor.state)!.tag.from + 6);
    // With nothing selected, it's the whole tag you mean, not just one word of it.
    expect(wordsToTag(editor.state)!.text).toBe('red umbrella');
    editor.apply(untag(editor.state, tagAt(editor.state)!.tag, false));
    expect(tagAt(editor.state)).toBeNull();
    expect(editor.items).toEqual([]);
  });

  test('never drops an element that another script in the film might use', () => {
    const editor = open();
    editor.tag('red umbrella');
    editor.apply(untag(editor.state, tagAt(editor.state)!.tag, true));
    expect(editor.items).toHaveLength(1);
  });

  test('isn’t marked as a revision, because no words changed', () => {
    const revisions = [{ id: 'one', name: 'Blue', colour: 'blue', date: '' }];
    const editor = open(harbour, { markChanges: true, revisions }, markRevisions());
    editor.tag('red umbrella');
    editor.apply(tagMentions(editor.state, editor.items[0]!));
    const marked: string[] = [];
    editor.state.doc.forEach((line) => {
      if (lineOf(line).revision) marked.push(line.textContent);
    });
    expect(marked).toEqual([]);
  });
});

describe('the same words elsewhere', () => {
  test('finds them whatever their capitals are like, but not inside other words', () => {
    const editor = open();
    editor.tag('red umbrella');
    const { doc } = editor.state;
    expect(mentionsOf(doc, 'red umbrella').map(({ from, to }) => doc.textBetween(from, to))).toEqual(['red umbrella', 'Red Umbrella']);
  });

  test('tags them all in one step', () => {
    const editor = open();
    editor.tag('red umbrella');
    editor.apply(tagMentions(editor.state, editor.items[0]!));
    expect(tagged(editor.state.doc)).toEqual(['red umbrella', 'red umbrella', 'Red Umbrella']);
    expect(mentionsOf(editor.state.doc, 'red umbrella')).toEqual([]);
    expect(tagMentions(editor.state, editor.items[0]!)).toBeNull();
  });

  test('copes with words that mean something in a search', () => {
    const { doc } = open([['action', 'A sign (broken?) and a second sign (broken?).']]).state;
    expect(mentionsOf(doc, 'sign (broken?)')).toHaveLength(2);
    expect(mentionsOf(doc, '  ')).toEqual([]);
  });

  test('a character’s name above a speech isn’t a thing', () => {
    const { doc } = open([['character', 'ROBOT'], ['dialogue', 'Hello.'], ['action', 'The robot waves.']]).state;
    expect(mentionsOf(doc, 'robot').map(({ from, to }) => doc.textBetween(from, to))).toEqual(['robot']);
  });
});

describe('the list', () => {
  test('knows the scenes from the script, and any you add', () => {
    const editor = open();
    editor.tag('bicycle');
    const [, ferry] = listScenes(editor.state.doc);
    editor.apply(changeItem(editor.state, editor.items[0]!.id, { scenes: [ferry!.id] }));
    expect(editor.gathered[0]!.inScenes.map(({ number }) => number)).toEqual(['1', '2']);
    editor.apply(omitScene(editor.state, ferry!.id));
    expect(editor.gathered[0]!.inScenes.map(({ number }) => number)).toEqual(['1']);
  });

  test('everyone who speaks is there, without being copied into the film', () => {
    const editor = open();
    expect(editor.items).toEqual([]);
    expect(editor.gathered.map(({ name, category, inScenes }) => [name, category, inScenes.length])).toEqual([
      ['EDIE', 'cast', 1], ['NARRATOR', 'cast', 1],
    ]);
  });

  test('tagging somebody who speaks doesn’t list them twice, and a new name reaches them too', () => {
    const editor = open();
    editor.tag('Edie', { category: 'cast' });
    expect(editor.gathered.map(({ name, isCharacter, tags }) => [name, isCharacter, tags.length])).toEqual([
      ['Edie', true, 1], ['NARRATOR', true, 0],
    ]);
    editor.apply(rename(editor.state, 'character', 'EDIE', 'EDITH'));
    expect(editor.gathered.map(({ name }) => name)).toEqual(['EDITH', 'NARRATOR']);
  });

  test('adding the same thing twice only adds it to another scene', () => {
    const editor = open();
    const [harbour, ferry] = listScenes(editor.state.doc);
    const add = (name: string, scene?: string) => editor.apply(addItem(editor.state, name, 'props', scene).change);
    add('Tin of buttons ', harbour!.id);
    add('tin of  buttons', ferry!.id);
    expect(addItem(editor.state, 'Tin of buttons', 'props', ferry!.id).change).toBeNull();
    expect(editor.items.map(({ name, scenes }) => [name, scenes])).toEqual([['Tin of buttons', [harbour!.id, ferry!.id]]]);
  });

  test('can be narrowed down by words, category, status and scene', () => {
    const editor = open();
    editor.tag('red umbrella');
    editor.tag('bicycle', { category: 'vehicles' });
    editor.apply(addItem(editor.state, 'Tin of buttons', 'props').change);
    editor.apply(changeItem(editor.state, editor.items[1]!.id, { who: 'Sunny', status: 'Have' }));
    const { doc } = editor.state;
    const [harbour] = listScenes(doc);
    const all = { words: '', category: '', status: '', scene: '' };
    const names = (part: Partial<typeof all>) => filterItems(editor.gathered, { ...all, ...part }, settingsOf(doc)).map(({ name }) => name);
    expect(names({})).toEqual(['red umbrella', 'bicycle', 'Tin of buttons', 'EDIE', 'NARRATOR']);
    expect(names({ words: ' SUN ' })).toEqual(['bicycle']);
    expect(names({ words: 'props but' })).toEqual(['Tin of buttons']);
    expect(names({ category: 'props' })).toEqual(['red umbrella', 'Tin of buttons']);
    expect(names({ category: 'none' })).toEqual([]);
    expect(names({ status: 'Have' })).toEqual(['bicycle']);
    expect(names({ status: 'none', category: 'vehicles' })).toEqual([]);
    expect(names({ scene: harbour!.id })).toEqual(['red umbrella', 'bicycle', 'EDIE']);
    expect(names({ scene: 'none' })).toEqual(['Tin of buttons']);
    expect(names({ scene: 'script' })).toEqual(['red umbrella', 'bicycle', 'EDIE', 'NARRATOR']);
  });

  test('sorts by category, scene, status or who’s bringing it', () => {
    const editor = open();
    editor.tag('bicycle', { category: 'vehicles' });
    editor.tag('red umbrella');
    editor.apply(tagMentions(editor.state, editor.items[1]!));
    editor.apply(changeItem(editor.state, editor.items[1]!.id, { status: 'Have', who: 'Sunny' }));
    const { doc } = editor.state;
    const groups = (order: Parameters<typeof groupItems>[1]) =>
      groupItems(editor.gathered, order, listScenes(doc), settingsOf(doc)).map(({ name, items }) => [name, items.map((item) => item.name)]);
    expect(groups('category')).toEqual([['Props', ['red umbrella']], ['Cast', ['EDIE', 'NARRATOR']], ['Vehicles', ['bicycle']]]);
    expect(groups('scene')).toEqual([
      ['1. EXT. HARBOUR - DAWN', ['bicycle', 'EDIE', 'red umbrella']],
      ['2. INT. FERRY - DAY', ['NARRATOR', 'red umbrella']],
    ]);
    expect(groups('status')).toEqual([['Have', ['red umbrella']], ['No Status', ['bicycle', 'EDIE', 'NARRATOR']]]);
    expect(groups('who')).toEqual([['Sunny', ['red umbrella']], ['Nobody Yet', ['bicycle', 'EDIE', 'NARRATOR']]]);
  });

  test('taking an element away takes its tags too', () => {
    const editor = open();
    editor.tag('red umbrella');
    editor.apply(removeItem(editor.state, editor.items[0]!.id));
    expect(editor.items).toEqual([]);
    expect(tagged(editor.state.doc)).toEqual([]);
  });

  test('one whose category’s gone is still listed', () => {
    const editor = open(harbour, { items: [newItem('Tin', 'gone')] });
    const { doc } = editor.state;
    expect(groupItems(editor.gathered, 'category', listScenes(doc), settingsOf(doc)).at(-1)!.name).toBe('No Category');
  });
});

describe('two that turn out to be the same', () => {
  test('become one, and nothing you wrote is lost from the first', () => {
    const editor = open();
    const umbrella = editor.tag('red umbrella');
    const other = editor.tag('The Red Umbrella', undefined, 4);
    editor.apply(changeItem(editor.state, umbrella.id, { notes: 'Keep dry' }));
    editor.apply(changeItem(editor.state, other.id, { notes: 'Ignored', cost: '$12' }));
    editor.apply(changeItems(editor.state, (items) => joinItems(items, umbrella.id, other.id)));
    expect(editor.items).toHaveLength(1);
    expect(editor.gathered[0]).toMatchObject({ name: 'red umbrella', notes: 'Keep dry', cost: '$12' });
    // Both lots of words still find it, though the script hasn't been touched.
    expect(editor.gathered[0]!.tags.map(({ text }) => text)).toEqual(['red umbrella', 'The Red Umbrella']);
  });
  test('three in a row still find each other', () => {
    const [a, b, c] = ['a', 'b', 'c'].map((id) => newItem(id, 'props', { id })) as [Item, Item, Item];
    const [one] = joinItems(joinItems([a, b, c], 'b', 'c'), 'a', 'b');
    expect(one!.same).toEqual(['b', 'c']);
  });
});

describe('nothing else notices', () => {
  const editor = open([
    ['scene', 'INT. HALL - NIGHT'], ['action', 'She holds a red umbrella over the bicycle. '.repeat(4).trim()], ['shot', 'Close on the umbrella'],
  ]);
  const plain = editor.state.doc;
  editor.tag('red umbrella');
  editor.apply(tagMentions(editor.state, editor.items[0]!));
  const { doc } = editor.state;

  test('pages and exports are exactly the same', () => {
    expect(tagsIn(doc)).toHaveLength(4);
    const rows = (one: Node) => layOut(one).rowsOn(1).map(({ y, column, spans }) => ({ y, column, spans }));
    expect(rows(doc)).toEqual(rows(plain));
    expect(pageText(layOut(doc), 1)).toEqual(pageText(layOut(plain), 1));
    expect(exportScript(doc, 'fdx')).toBe(exportScript(plain, 'fdx'));
    expect(exportScript(doc, 'fountain')).toBe(exportScript(plain, 'fountain'));
  });

  test('tags and elements are saved and read back', () => {
    const parts = filmWith(doc);
    expect(scriptIn(parts, readIndex(parts).open).eq(doc)).toBe(true);
    // They belong to the film, so a second script has the same ones.
    expect(new TextDecoder().decode(parts['film.json'])).toContain('red umbrella');
  });

  test('Cleanup keeps tags on words it moves into another kind of line', () => {
    const rough = open([['action', 'ROSE: Hand me the red umbrella.'], ['action', 'Wide shot of a red umbrella']]);
    rough.tag('red umbrella');
    rough.apply(tagMentions(rough.state, rough.items[0]!));
    const { doc } = rough.state;
    const notes = readNotes(doc, 0, doc.content.size);
    rough.apply(applyCleanup(rough.state, notes, shape(notes, {}), {}, true));
    expect(lineTexts(rough.state.doc).map(([type]) => type)).toEqual(['character', 'dialogue', 'shot']);
    expect(tagged(rough.state.doc)).toEqual(['red umbrella', 'red umbrella']);
  });
});

test('a new category gets a colour of its own', () => {
  const colours = startingCategories.map(({ colour }) => colour);
  expect(new Set(colours).size).toBe(startingCategories.length);
  expect(nextColour(startingCategories.slice(1))).toBe(colours[0]);
  expect(nextColour([...startingCategories, { id: 'x', name: 'X', colour: colours[0]! }])).toBe(colours[1]);
});

test('costs add up when they’re numbers, however you write them', () => {
  expect(totalCost(['$12.50', 'about 7', '', 'free'])).toBe('$19.50');
  expect(totalCost(['$1,200', '$300'])).toBe('$1,500');
  expect(totalCost(['0.1', '0.2'])).toBe('0.30');
  expect(totalCost(['free', ''])).toBeNull();
});
