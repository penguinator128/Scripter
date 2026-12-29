import type { Node } from 'prosemirror-model';
import { describe, expect, test } from 'vitest';
import { layOut } from '../../src/shared/script/layout';
import { eachLine, listScenes } from '../../src/shared/script/scenes';
import { lineOf, schema, settingsOf } from '../../src/shared/script/schema';
import { arrowPlaces, listStickies, newSticky, omittedArrows, type Sticky, stickyName, wholeWords, wordsIn } from '../../src/shared/script/stickies';
import { shorten } from '../../src/shared/shorten';
import { permanentIds } from '../../src/renderer/editor/plugins/ids';
import { markRevisions } from '../../src/renderer/editor/plugins/revisions';
import { keepStickies } from '../../src/renderer/editor/plugins/stickies';
import { duplicateScene, moveScene, omitScene, restoreScene } from '../../src/renderer/editor/scene-commands';
import {
  addSticky, changeSticky, everyRow, highlight, highlightAt, pointArrow, removeArrow, removeSticky, rowsOfArrow, selectedWords, setArrowLines,
} from '../../src/renderer/editor/sticky-commands';
import { TestEditor } from '../helpers/editor';
import type { TestLine } from '../helpers/script';

const story: TestLine[] = [
  ['scene', 'INT. LIGHTHOUSE - NIGHT'],
  ['action', 'The lamp turns. Mara counts the gulls on the rail.'],
  ['character', 'MARA'],
  ['dialogue', 'Eleven. There were twelve.'],
  ['scene', 'EXT. ROCKS - DAWN'],
  ['action', 'A single feather, and the tide coming in.'],
];
const open = (lines = story, settings = {}) => new TestEditor(lines, settings, permanentIds(), keepStickies(), markRevisions());
const stickies = (doc: Node): Sticky[] => settingsOf(doc).stickies;
/** What each arrow points at, by what's in the note it comes from. */
const pointsAt = (doc: Node) => stickies(doc).map(({ text, arrows }) => [text, ...arrows.map(({ id, lost }) => arrowPlaces(doc).get(id)?.text ?? `lost: ${lost}`)]);
const lineAt = (doc: Node, pos: number) => doc.resolve(pos).parent.attrs.id;

/** Selects some words and adds a note beside them, with an arrow. */
function note(editor: TestEditor, text: string, words: string, until = words) {
  editor.select(words, until);
  const pointed = selectedWords(editor.state)!;
  editor.apply(addSticky(editor.state, newSticky({ text, colour: 'yellow', line: lineAt(editor.doc, pointed.from) }), pointed));
  return stickies(editor.doc).at(-1)!;
}

describe('arrows stay on the same words', () => {
  test('while you write before them, in them and after them', () => {
    const editor = open();
    note(editor, 'How many?', 'the gulls');
    editor.clickIn('lamp').apply(editor.state.tr.insertText(' old'));
    expect(pointsAt(editor.doc)).toEqual([['How many?', 'the gulls']]);
    editor.apply(editor.select('gulls').moveToEnd().state.tr.insertText(' asleep'));
    expect(pointsAt(editor.doc)).toEqual([['How many?', 'the gulls']]);
    editor.apply(editor.clickIn('gulls').state.tr.insertText('XX'));
    expect(pointsAt(editor.doc)).toEqual([['How many?', 'the guXXlls']]);
  });

  test('typing over the words points at the new ones', () => {
    const editor = open();
    note(editor, 'Which bird?', 'gulls');
    editor.apply(editor.select('gulls').state.tr.insertText('cormorants'));
    expect(pointsAt(editor.doc)).toEqual([['Which bird?', 'cormorants']]);
    // Double-clicking a word takes the space after it on some computers.
    editor.apply(editor.select('cormorants ').state.tr.insertText('terns '));
    expect(pointsAt(editor.doc)).toEqual([['Which bird?', 'terns']]);
    expect(editor.doc.textContent).toContain('counts the terns on the rail');
  });

  test('deleting them keeps the note, which says what it was about', () => {
    const editor = open();
    note(editor, 'Which bird?', 'gulls');
    editor.apply(editor.select('counts the gulls').state.tr.deleteSelection());
    expect(pointsAt(editor.doc)).toEqual([['Which bird?', 'lost: gulls']]);
    // Undoing something else can bring them back too, and so can pasting them.
    editor.apply(editor.select('on the rail').state.tr.deleteSelection());
    expect(pointsAt(editor.doc)).toEqual([['Which bird?', 'lost: gulls']]);
  });

  test('cutting them and pasting them somewhere else takes the arrow along, and the note', () => {
    const editor = open();
    note(editor, 'Too much?', 'Eleven');
    const from = editor.select('Eleven. There were twelve.').state.selection;
    const cut = editor.doc.slice(from.from, from.to);
    editor.apply(editor.state.tr.deleteSelection());
    expect(pointsAt(editor.doc)).toEqual([['Too much?', 'lost: Eleven']]);
    editor.apply(editor.select('coming in.').moveToEnd().state.tr.replaceSelection(cut));
    expect(pointsAt(editor.doc)).toEqual([['Too much?', 'Eleven']]);
    expect(stickies(editor.doc)[0]!.arrows[0]!.lost).toBeNull();
  });

  test('a copy of the words doesn’t have an arrow of its own', () => {
    const editor = open();
    note(editor, 'Which bird?', 'gulls');
    const { from, to } = editor.select('the gulls').state.selection;
    const copy = editor.doc.slice(from, to);
    editor.apply(editor.select('A single').state.tr.replaceSelection(copy));
    expect(editor.doc.textContent).toContain('the gulls feather');
    expect(pointsAt(editor.doc)).toEqual([['Which bird?', 'gulls']]);
    expect(lineAt(editor.doc, arrowPlaces(editor.doc).get(stickies(editor.doc)[0]!.arrows[0]!.id)!.from)).toBe(editor.id(1));
  });

  test('taking a note away takes its arrows off the script, which hasn’t changed', () => {
    const editor = open();
    const { id } = note(editor, 'Which bird?', 'gulls');
    const before = editor.doc.textContent;
    editor.apply(removeSticky(editor.state, id));
    expect(arrowPlaces(editor.doc).size).toBe(0);
    expect(editor.doc.textContent).toBe(before);
    expect(removeSticky(editor.state, id)).toBeNull();
  });

  test('one note can have several arrows, and each can point at something else', () => {
    const editor = open();
    const { id } = note(editor, 'These don’t match', 'gulls');
    editor.select('twelve');
    editor.apply(pointArrow(editor.state, id, null, selectedWords(editor.state)!));
    expect(pointsAt(editor.doc)).toEqual([['These don’t match', 'gulls', 'twelve']]);
    const [first, second] = stickies(editor.doc)[0]!.arrows;
    editor.select('Eleven');
    editor.apply(pointArrow(editor.state, id, second!.id, selectedWords(editor.state)!));
    expect(pointsAt(editor.doc)).toEqual([['These don’t match', 'gulls', 'Eleven']]);
    editor.apply(removeArrow(editor.state, id, first!.id));
    expect(pointsAt(editor.doc)).toEqual([['These don’t match', 'Eleven']]);
    expect(arrowPlaces(editor.doc).size).toBe(1);
  });

  test('two notes can point at the same words', () => {
    const editor = open();
    note(editor, 'One', 'the gulls');
    note(editor, 'Two', 'gulls on');
    expect(pointsAt(editor.doc)).toEqual([['One', 'the gulls'], ['Two', 'gulls on']]);
    editor.apply(editor.select('gulls').state.tr.insertText('birds'));
    expect(pointsAt(editor.doc)).toEqual([['One', 'the birds'], ['Two', 'birds on']]);
  });
});

describe('arrows to whole lines', () => {
  test('selecting several lines points at all of them', () => {
    const editor = open();
    const { arrows } = note(editor, 'Slow down here', 'MARA', 'twelve.');
    expect(arrows[0]!.kind).toBe('lines');
    expect(pointsAt(editor.doc)).toEqual([['Slow down here', 'MARA Eleven. There were twelve.']]);
  });

  test('a line written in the middle is part of them, and so is more at the end of the last one', () => {
    const editor = open();
    note(editor, 'Slow down here', 'MARA', 'twelve.');
    const pause = schema.nodes.line.create({ id: 'pause', type: 'parenthetical' }, schema.text('(counting again)'));
    let at = 0;
    eachLine(editor.doc, (line, pos) => line.textContent === 'MARA' && (at = pos + line.nodeSize));
    editor.apply(editor.state.tr.insert(at, pause));
    expect(pointsAt(editor.doc)).toEqual([['Slow down here', 'MARA (counting again) Eleven. There were twelve.']]);
    editor.apply(editor.select('twelve.').moveToEnd().state.tr.insertText(' I think.'));
    expect(pointsAt(editor.doc)).toEqual([['Slow down here', 'MARA (counting again) Eleven. There were twelve. I think.']]);
  });

  test('moving one of the lines away leaves the arrow on the rest', () => {
    const editor = open();
    note(editor, 'All of this', 'The lamp', 'twelve.');
    let cue: { pos: number; node: Node } | undefined;
    eachLine(editor.doc, (node, pos) => node.textContent === 'MARA' && (cue = { pos, node }));
    const tr = editor.state.tr.delete(cue!.pos, cue!.pos + cue!.node.nodeSize);
    editor.apply(tr.insert(tr.doc.content.size, cue!.node));
    expect(pointsAt(editor.doc)).toEqual([['All of this', 'The lamp turns. Mara counts the gulls on the rail. Eleven. There were twelve.']]);
  });

  test('you choose how many it includes', () => {
    const editor = open();
    const { id, arrows } = note(editor, 'From here', 'MARA');
    const arrow = arrows[0]!.id;
    const layout = () => layOut(editor.doc);
    editor.apply(setArrowLines(editor.state, layout(), id, arrow, 3));
    expect(pointsAt(editor.doc)).toEqual([['From here', 'MARA Eleven. There were twelve. EXT. ROCKS - DAWN']]);
    expect(rowsOfArrow(everyRow(editor.doc, layout()), editor.doc, arrow)).toEqual({ first: 2, last: 4 });
    editor.apply(setArrowLines(editor.state, layout(), id, arrow, 1));
    expect(pointsAt(editor.doc)).toEqual([['From here', 'MARA']]);
    expect(stickies(editor.doc)[0]!.arrows[0]!.kind).toBe('lines');
    editor.apply(setArrowLines(editor.state, layout(), id, arrow, 99));
    expect(pointsAt(editor.doc)[0]![1]).toMatch(/^MARA .* coming in\.$/);
  });

  test('one can cover only some of the rows in a long paragraph', () => {
    const words = Array.from({ length: 40 }, (_, index) => `word${index}`).join(' ');
    const editor = open([['action', words], ['action', 'Then nothing.']]);
    const rows = everyRow(editor.doc, layOut(editor.doc));
    const paragraph = rows.length - 1;
    expect(paragraph).toBeGreaterThan(3);
    const sticky = newSticky({ text: 'Trim', colour: 'pink', line: editor.id(0) });
    editor.apply(addSticky(editor.state, sticky, { kind: 'lines', from: rows[1]!.from, to: rows[2]!.to }));
    expect(rowsOfArrow(rows, editor.doc, stickies(editor.doc)[0]!.arrows[0]!.id)).toEqual({ first: 1, last: 2 });
    // Writing earlier in the paragraph moves where the rows break, and it's still on the same words.
    const [text] = pointsAt(editor.doc)[0]!.slice(1);
    editor.apply(editor.clickIn('word3').state.tr.insertText('-and-a-half-'));
    expect(pointsAt(editor.doc)[0]![1]).toBe(text);
  });
});

describe('notes stay beside the right part of the script', () => {
  test('a note goes with its line when a scene moves, and to where its arrow points', () => {
    const editor = open();
    const { line } = note(editor, 'Lonely', 'feather');
    const [first, second] = listScenes(editor.doc);
    editor.apply(moveScene(editor.state, second!.id, first!.id));
    expect(stickies(editor.doc)[0]).toMatchObject({ line, was: null });
    expect(pointsAt(editor.doc)).toEqual([['Lonely', 'feather']]);
  });

  test('deleting its line leaves it beside whatever’s there now, and it goes back if the line does', () => {
    const editor = open();
    const line = editor.id(1);
    editor.apply(addSticky(editor.state, newSticky({ text: 'Weather?', colour: 'blue', line })));
    let at = { pos: 0, node: editor.doc };
    eachLine(editor.doc, (node, pos) => lineOf(node).id === line && (at = { pos, node }));
    editor.apply(editor.state.tr.delete(at.pos, at.pos + at.node.nodeSize));
    expect(stickies(editor.doc)[0]).toMatchObject({ line: editor.id(1), was: line });
    expect(editor.doc.child(1).textContent).toBe('MARA');
    editor.apply(editor.state.tr.insert(editor.doc.content.size, at.node));
    expect(stickies(editor.doc)[0]).toMatchObject({ line, was: null });
  });

  test('deleting everything keeps every note', () => {
    const editor = open();
    note(editor, 'One', 'gulls');
    note(editor, 'Two', 'feather');
    editor.apply(editor.state.tr.delete(0, editor.doc.content.size));
    expect(pointsAt(editor.doc)).toEqual([['One', 'lost: gulls'], ['Two', 'lost: feather']]);
    expect(stickies(editor.doc).every(({ line }) => line === editor.id(0))).toBe(true);
  });

  test('omitting a scene keeps its arrows for when it comes back', () => {
    const editor = open();
    const { line } = note(editor, 'Lonely', 'feather');
    const [, rocks] = listScenes(editor.doc);
    editor.apply(omitScene(editor.state, rocks!.id));
    const [arrow] = stickies(editor.doc)[0]!.arrows;
    expect(omittedArrows(editor.doc)).toEqual(new Set([arrow!.id]));
    expect(arrow!.lost).toBeNull();
    expect(stickies(editor.doc)[0]).toMatchObject({ line: rocks!.id, was: line });
    editor.apply(restoreScene(editor.state, rocks!.id));
    expect(pointsAt(editor.doc)).toEqual([['Lonely', 'feather']]);
    expect(stickies(editor.doc)[0]).toMatchObject({ line, was: null });
  });

  test('duplicating a scene leaves the note on the first one', () => {
    const editor = open();
    const { line } = note(editor, 'Lonely', 'feather');
    const [, rocks] = listScenes(editor.doc);
    editor.apply(duplicateScene(editor.state, rocks!.id));
    expect(stickies(editor.doc)).toHaveLength(1);
    const place = arrowPlaces(editor.doc).get(stickies(editor.doc)[0]!.arrows[0]!.id)!;
    expect(place).toMatchObject({ line, text: 'feather' });
  });
});

describe('highlights', () => {
  const highlighted = (doc: Node) => {
    const found: string[] = [];
    doc.descendants((node) => {
      const mark = node.marks.find(({ type }) => type.name === 'highlight');
      if (mark) found.push(`${mark.attrs.colour}: ${node.text}`);
    });
    return found;
  };

  test('colour in what’s selected, on every line, without the spaces round it', () => {
    const editor = open();
    editor.apply(highlight(editor.select(' gulls ').state, 'pink'));
    expect(highlighted(editor.doc)).toEqual(['pink: gulls']);
    editor.apply(highlight(editor.select('twelve.', 'EXT.').state, 'green'));
    expect(highlighted(editor.doc)).toEqual(['pink: gulls', 'green: twelve.', 'green: EXT.']);
    // One colour at a time.
    editor.apply(highlight(editor.select('the gulls').state, 'blue'));
    expect(highlighted(editor.doc)[0]).toBe('blue: the gulls');
  });

  test('with nothing selected, it’s the word or the highlight the cursor’s in', () => {
    const editor = open();
    editor.apply(highlight(editor.clickIn('feather').state, 'yellow'));
    expect(highlighted(editor.doc)).toEqual(['yellow: feather']);
    editor.apply(highlight(editor.select('A single feather').state, 'yellow'));
    editor.clickIn('single');
    expect(highlightAt(editor.state)!.colour).toBe('yellow');
    editor.apply(highlight(editor.state, 'purple'));
    expect(highlighted(editor.doc)).toEqual(['purple: A single feather']);
    editor.apply(highlight(editor.clickIn('single').state, null));
    expect(highlighted(editor.doc)).toEqual([]);
    expect(highlight(editor.state, null)).toBeNull();
  });

  test('what you write after one isn’t coloured in', () => {
    const editor = open();
    editor.apply(highlight(editor.select('feather').state, 'yellow'));
    editor.apply(editor.select('feather').moveToEnd().state.tr.insertText('s'));
    expect(highlighted(editor.doc)).toEqual(['yellow: feather']);
  });
});

test('none of it counts as a revision, or changes what’s printed', () => {
  const revision = { id: 'r1', name: 'Blue', date: '', colour: 'blue' as const };
  const editor = open(story, { markChanges: true, revisions: [revision] });
  const rows = JSON.stringify(layOut(editor.doc).rowsOn(1));
  const { id } = note(editor, 'How many?', 'gulls');
  editor.apply(highlight(editor.select('feather').state, 'yellow'));
  editor.apply(changeSticky(editor.state, id, { text: 'How many gulls?', isDone: true }));
  expect(JSON.stringify(layOut(editor.doc).rowsOn(1))).toBe(rows);
  editor.apply(editor.clickIn('gulls').state.tr.insertText('X'));
  const changed: string[] = [];
  eachLine(editor.doc, (line) => lineOf(line).revision && changed.push(line.textContent));
  expect(changed).toHaveLength(1);
});

test('notes are listed in the order of the script, with their scene', () => {
  const editor = open();
  note(editor, 'Second', 'feather');
  note(editor, 'First\nand more', 'gulls');
  const listed = listStickies(editor.doc, listScenes(editor.doc), stickies(editor.doc));
  expect(listed.map(({ sticky, scene, arrows }) => [stickyName(sticky), scene?.number, arrows[0]!.place?.text])).toEqual([
    ['First', '1', 'gulls'],
    ['Second', '2', 'feather'],
  ]);
  expect(stickyName({ text: ' \n ' })).toBe('Empty note');
  expect(shorten('one two three four five', 14)).toBe('one two three…');
  expect(shorten('one two three four five', 13)).toBe('one two…');
  expect(shorten('one two', 7)).toBe('one two');
});

test('words are whole ones, whatever’s beside them', () => {
  const [line] = [open([['action', 'Wait—don’t touch Mrs. O’Neil’s 12-volt lamp.']]).doc.child(0)];
  const text = line!.textContent;
  const at = (words: string, by = 1) => text.indexOf(words) + by;
  const whole = (from: number, to: number) => {
    const range = wholeWords(line!, from, to);
    return text.slice(range.from, range.to);
  };
  expect(whole(at('don’t'), at('don’t', 3))).toBe('don’t');
  expect(whole(at('O’Neil'), at('volt', 2))).toBe('O’Neil’s 12-volt');
  expect(whole(at('Wait', 0), at('Wait', 4))).toBe('Wait');
  expect(wordsIn(line!).map(({ from, to }) => text.slice(from, to))).toEqual(['Wait', '—', 'don’t', 'touch', 'Mrs', '.', 'O’Neil’s', '12-volt', 'lamp', '.']);
});
