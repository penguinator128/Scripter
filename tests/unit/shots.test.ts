import { TextSelection } from 'prosemirror-state';
import { describe, expect, test } from 'vitest';
import { permanentIds } from '../../src/renderer/editor/plugins/ids';
import { shotLinks } from '../../src/renderer/editor/plugins/shot-links';
import { omitScene, restoreScene } from '../../src/renderer/editor/scene-commands';
import {
  areLinked, changeShots, deleteShot, dialogueToLink, linesBetween, linesHere, linkWords, makeShot, moveEnds, unlinkWords, wordsToLink,
} from '../../src/renderer/editor/shot-commands';
import { exportScript } from '../../src/shared/convert';
import { filmWith, readIndex, scriptIn } from '../../src/shared/film/film';
import { giveLanes } from '../../src/shared/script/lanes';
import { layOut } from '../../src/shared/script/layout';
import { listScenes } from '../../src/shared/script/scenes';
import { newLine, schema } from '../../src/shared/script/schema';
import {
  applyLayout, choicesFor, columnsIn, defaultColumns, emptyShotList, fieldNames, readFrame, saveColumns, type ShotColumnSetting, type ShotList,
} from '../../src/shared/script/shot-list';
import {
  addShot, changeCell, changeCells, colourShot, deleteColumn, duplicateShot, gatherShots, lockShots, moveShot, newShot, placeShot,
  removeShot, settleUpdate, shotsIn, stepShot, tickShot, useScriptOrder,
} from '../../src/shared/script/shots';
import { TestEditor } from '../helpers/editor';
import { lineTexts, pageText, type TestLine } from '../helpers/script';

const line = (type: 'shot' | 'scene' | 'action', text: string, id = text) => newLine(type, text, { id });
const docOf = (...lines: ReturnType<typeof line>[]) => schema.nodes.doc.create(null, lines);
const film = docOf(
  line('scene', 'INT. HALL - DAY'), line('action', 'A wide empty hall.'), line('shot', 'quote, gold text on black', 'a'),
  line('scene', 'EXT. PARK - DAY'), line('shot', 'CU phone, slow pan', 'b'), line('shot', 'the gate', 'c'),
);
const gather = (list: ShotList, doc = film) => gatherShots(doc, listScenes(doc), list);
const brief = (list: ShotList, doc = film) => gather(list, doc).map(({ number, cells }) => `${number} ${cells.description}`);

test('lists only shots that were written, and leaves unknown details blank', () => {
  const shots = gather(emptyShotList);
  expect(shots.map(({ number, cells }) => [number, cells.scene, cells.description, cells.size, cells.angle, cells.movement, cells.audio, cells.notes])).toEqual([
    ['1', '1 INT. HALL - DAY', 'quote, gold text on black', '', '', '', '', ''],
    ['2', '2 EXT. PARK - DAY', 'CU phone, slow pan', 'CU', '', 'slow pan', '', ''],
    ['3', '2 EXT. PARK - DAY', 'the gate', '', '', '', '', ''],
  ]);
  expect(gather(emptyShotList, docOf(line('scene', 'INT. HALL'), line('action', 'Close up on nothing.')))).toEqual([]);
});

test('follows the script, but never replaces something you typed without asking', () => {
  let list = changeCell(emptyShotList, gather(emptyShotList), 'b', 'size', 'Wide');
  const changed = docOf(line('scene', 'INT. HALL - DAY'), line('shot', 'gold text', 'a'), line('shot', 'MCU phone', 'b'));
  const [first, second] = gather(list, changed);
  expect(first).toMatchObject({ hasUpdate: false, cells: { description: 'gold text' } });
  expect(second).toMatchObject({ hasUpdate: true, seen: 'CU phone, slow pan', cells: { size: 'Wide', description: 'MCU phone' } });
  const kept = settleUpdate(list, gather(list, changed), 'b', false);
  expect(gather(kept, changed)[1]).toMatchObject({ hasUpdate: false, cells: { size: 'Wide' } });
  list = settleUpdate(list, gather(list, changed), 'b', true);
  expect(gather(list, changed)[1]).toMatchObject({ hasUpdate: false, cells: { size: 'MCU' } });
});

test('keeps your details when a shot leaves the script', () => {
  const list = changeCell(emptyShotList, gather(emptyShotList), 'b', 'notes', 'Borrow the phone');
  const shots = gather(list, docOf(line('shot', 'the gate', 'c')));
  expect(shots.map(({ isGone, cells }) => [isGone, cells.description, cells.notes])).toEqual([
    [false, 'the gate', ''],
    [true, 'CU phone, slow pan', 'Borrow the phone'],
  ]);
});

test('adds, copies, moves and removes shots, and renumbers them', () => {
  let list = addShot(emptyShotList, gather(emptyShotList), { ...newShot('own'), edits: { description: 'My own' } }, 1);
  expect(brief(list)).toEqual(['1 quote, gold text on black', '2 My own', '3 CU phone, slow pan', '4 the gate']);
  list = moveShot(list, gather(list), 'c', 'a');
  expect(brief(list)).toEqual(['1 the gate', '2 quote, gold text on black', '3 My own', '4 CU phone, slow pan']);
  list = duplicateShot(list, gather(list), 'b', 'copy');
  list = removeShot(list, 'a');
  expect(brief(list)).toEqual(['1 the gate', '2 My own', '3 CU phone, slow pan', '4 CU phone, slow pan']);
  // A new shot in the script turns up after the one it follows.
  const more = film.copy(film.content.append(docOf(line('shot', 'new one', 'd')).content));
  expect(brief(list, more)).toEqual(['1 the gate', '2 new one', '3 My own', '4 CU phone, slow pan', '5 CU phone, slow pan']);
  expect(brief(useScriptOrder(list))[0]).toBe('1 CU phone, slow pan');
});

test('locked numbers stay put, and new shots get a letter', () => {
  let list = lockShots(emptyShotList, gather(emptyShotList), true);
  list = addShot(list, gather(list), newShot('x'), 1);
  list = addShot(list, gather(list), newShot('y'), 2);
  expect(gather(list).map(({ number }) => number)).toEqual(['1', '1A', '1B', '2', '3']);
  list = removeShot(list, 'x');
  expect(gather(list).map(({ number }) => number)).toEqual(['1', '1B', '2', '3']);
  list = tickShot(list, gather(list), 'b', true);
  expect(gather(list).map(({ number, isDone }) => `${number}${isDone}`)).toEqual(['1false', '1Bfalse', '2true', '3false']);
});

describe('columns', () => {
  const older = ['scene', 'description', 'size', 'angle', 'movement', 'audio', 'notes', 'lens', 'equipment', 'location', 'cast', 'time', 'status', 'image'];
  const from02 = older.map((key, index) => ({
    key, width: { scene: 150, description: 300, notes: 180 }[key] ?? 100, isShown: index < 7,
  })) as ShotColumnSetting[];
  const shown = (columns: ShotColumnSetting[]) => columnsIn(columns).filter(({ isShown }) => isShown).map(({ name }) => name);

  test('a list from 0.2 gets the new columns, unless you’d arranged your own', () => {
    expect(shown(from02)).toEqual(shown(defaultColumns));
    const mine = [from02[1]!, from02[0]!, ...from02.slice(2).map((one) => ({ ...one, isShown: one.key === 'lens' }))];
    expect(shown(mine)).toEqual(['Description', 'Scene', 'Dialogue', 'Lens']);
    expect(columnsIn(mine)).toHaveLength(fieldNames.length);
  });

  test('your own names and columns are saved, and nothing else is', () => {
    const columns = columnsIn(defaultColumns).map((one) => (one.key === 'audio' ? { ...one, name: 'Sound' } : one));
    const own = { key: 'own-1', width: 90, isShown: true, name: 'Weather', kind: 'choice', choices: ['Sunny'], usualName: 'Weather', isOwn: true } as const;
    const saved = saveColumns([...columns, { ...own, choices: [...own.choices] }]);
    expect(saved.find(({ key }) => key === 'audio')).toEqual({ key: 'audio', width: 100, isShown: true, name: 'Sound' });
    expect(saved.at(-1)).toEqual({ key: 'own-1', width: 90, isShown: true, name: 'Weather', kind: 'choice', choices: ['Sunny'] });
    expect(columnsIn(saved).at(-1)).toMatchObject({ name: 'Weather', kind: 'choice', isOwn: true });
    // Changing to another arrangement only hides it.
    const swapped = columnsIn(applyLayout(saved, defaultColumns));
    expect(swapped.at(-1)).toMatchObject({ name: 'Weather', isShown: false });
    expect(swapped.find(({ key }) => key === 'audio')!.name).toBe('Audio');
  });

  test('a drop-down offers what it comes with, what you’ve added and what you’ve used', () => {
    const [size, camera] = ['size', 'camera'].map((key) => columnsIn(defaultColumns).find((one) => one.key === key)!);
    expect(choicesFor(size!, [], ['cu', 'slow'])).toContainEqual({ value: 'CU', name: 'Close-up' });
    expect(choicesFor(size!, [], ['cu', 'slow']).at(-1)).toEqual({ value: 'slow' });
    expect(choicesFor(camera!, ['Phone'], ['B', 'phone', '']).map(({ value }) => value)).toEqual(['A', 'B', 'C', 'D', 'Phone']);
  });

  test('deleting a column of yours takes what’s in it too', () => {
    let list = changeCells(emptyShotList, gather(emptyShotList), 'a', { 'own-1': 'Sunny', notes: 'Keep me' });
    list = deleteColumn({ ...list, columns: [...list.columns, { key: 'own-1', width: 90, isShown: true }] }, 'own-1');
    expect(list.rows[0]!.edits).toEqual({ notes: 'Keep me' });
    expect(list.columns).toEqual(defaultColumns);
  });

  test('frame shapes', () => {
    expect(['16:9', '2.39:1', '9:16', '1.66', '4x3'].map((shape) => readFrame(shape)?.toFixed(2))).toEqual(['1.78', '2.39', '0.56', '1.66', '1.33']);
    for (const shape of ['', 'wide', '0:0', '16:', '1000:1']) expect(readFrame(shape), shape).toBeNull();
  });
});

describe('beside the script', () => {
  const lines: TestLine[] = [
    ['scene', 'INT. BOATHOUSE - DAY'], ['action', 'Rain on the roof.'], ['shot', 'CU a dripping rope'], ['character', 'EDIE'],
    ['dialogue', 'I left it on the boat.'], ['parenthetical', '(beat)'], ['dialogue', 'Probably.'],
    ['scene', 'EXT. JETTY - NIGHT'], ['action', 'The boat has gone.'], ['action', ''],
  ];
  const open = () => new TestEditor(lines, {}, permanentIds(), shotLinks());
  const shots = (editor: TestEditor) => shotsIn(editor.doc);
  const add = (editor: TestEditor, ...options: Parameters<typeof makeShot> extends [unknown, ...infer Rest] ? Rest : never) => {
    const { change, id } = makeShot(editor.state, ...options);
    editor.apply(change);
    return id;
  };
  const order = (editor: TestEditor) => shots(editor).map(({ number, cells, place }) => `${number} ${cells.description || 'mine'} ${place?.lines ?? '–'}`);

  test('a new shot starts beside the line you’re on, and goes where that puts it', () => {
    const editor = open().clickIn('The boat has gone');
    add(editor, { covers: linesHere(editor.state) });
    add(editor);
    add(editor.clickIn('Rain on'), { covers: linesHere(editor.state) });
    expect(order(editor)).toEqual(['1 mine 1', '2 CU a dripping rope 1', '3 mine 1', '4 mine –']);
    expect(shots(editor).map(({ cells }) => cells.scene)).toEqual(['1 INT. BOATHOUSE - DAY', '1 INT. BOATHOUSE - DAY', '2 EXT. JETTY - NIGHT', '']);
    expect(shots(editor)[2]!.cells.location).toBe('JETTY');
  });

  test('the line you’re on is the one above when it’s empty, and there isn’t one in a blank script', () => {
    const editor = open();
    editor.state = editor.state.apply(editor.state.tr.setSelection(TextSelection.atEnd(editor.doc)));
    expect(linesHere(editor.state)).toEqual([editor.id(8)]);
    expect(linesHere(new TestEditor([['scene', '']]).state)).toEqual([]);
    expect(linesHere(open().select('Rain', 'dripping rope').state)).toHaveLength(2);
  });

  test('covers more or fewer lines, and keeps up as the script changes', () => {
    const editor = open();
    const id = add(editor, { covers: [editor.id(1)] });
    editor.apply(changeShots(editor.state, (list, all) => placeShot(list, all, id, linesBetween(editor.doc, editor.id(6), editor.id(1)))));
    const mine = () => shots(editor).find((shot) => shot.id === id)!;
    expect(mine().place).toMatchObject({ first: editor.id(1), last: editor.id(6), lines: 6 });
    // A new line in the middle is covered too, and one that's gone isn't missed.
    editor.apply(editor.state.tr.insert(editor.doc.child(0).nodeSize + editor.doc.child(1).nodeSize, newLine('action', 'Thunder.')));
    expect(mine().place!.lines).toBe(7);
    editor.apply(editor.state.tr.delete(editor.doc.child(0).nodeSize, editor.doc.child(0).nodeSize + editor.doc.child(1).nodeSize));
    expect(mine().place!.lines).toBe(6);
    editor.apply(changeShots(editor.state, (list, all) => placeShot(list, all, id, [])));
    expect(mine()).toMatchObject({ place: null, sceneId: null });
  });

  test('splitting the last line it covers keeps both halves', () => {
    const editor = open();
    const id = add(editor, { covers: [editor.id(4)] });
    const mine = () => shots(editor).find((shot) => shot.id === id)!;
    editor.clickIn('left it');
    editor.apply(editor.state.tr.split(editor.state.selection.from));
    expect(mine().place!.lines).toBe(2);
    // A new line after it isn't part of it.
    editor.state = editor.state.apply(editor.state.tr.setSelection(TextSelection.create(editor.doc, mine().place!.to - 1)));
    editor.apply(editor.state.tr.split(editor.state.selection.from));
    expect(mine().place!.lines).toBe(2);
  });

  test('its place waits while a scene’s omitted', () => {
    const editor = open();
    const id = add(editor, { covers: [editor.id(1)] });
    const mine = () => shots(editor).find((shot) => shot.id === id)!;
    editor.apply(omitScene(editor.state, editor.id(0)));
    expect(mine().place).toBeNull();
    editor.apply(restoreScene(editor.state, listScenes(editor.doc)[0]!.id));
    expect(mine().place).not.toBeNull();
  });

  test('above, below and between', () => {
    const editor = open();
    const rope = shots(editor)[0]!;
    add(editor, { covers: rope.place ? [rope.place.first] : [], index: 0 });
    add(editor, { index: 1 });
    expect(order(editor)).toEqual(['1 mine 1', '2 mine –', '3 CU a dripping rope 1']);
    editor.apply(changeShots(editor.state, (list, all) => stepShot(list, all, rope.id, -1)));
    expect(order(editor)[1]).toBe('2 CU a dripping rope 1');
    expect(changeShots(editor.state, (list, all) => stepShot(list, all, shots(editor)[0]!.id, -1))).toBeNull();
    editor.apply(changeShots(editor.state, (list, all) => duplicateShot(list, all, rope.id, 'copy')));
    expect(shots(editor)[2]).toMatchObject({ id: 'copy', cells: { description: 'CU a dripping rope', size: 'CU', scene: '1 INT. BOATHOUSE - DAY' }, edits: { size: 'CU' } });
    expect(shots(editor)[2]!.edits.scene).toBeUndefined();
  });

  test('locked numbers stay with their shots', () => {
    const editor = open();
    editor.apply(changeShots(editor.state, (list, all) => lockShots(list, all, true)));
    add(editor, { covers: [editor.id(8)] });
    add(editor, { covers: [editor.id(8)] });
    add(editor, { covers: [editor.id(4)] });
    expect(shots(editor).map(({ number }) => number)).toEqual(['1', '1C', '1A', '1B']);
  });

  test('neighbours are different colours, and every shot keeps its own whatever happens beside it', () => {
    const many = Array.from({ length: 30 }, (_one, index): TestLine => ['shot', `Shot of thing ${index}`]);
    const editor = new TestEditor(many, {}, permanentIds(), shotLinks());
    const colours = () => shots(editor).map(({ colour }) => colour);
    const differ = () =>
      colours().forEach((colour, index, all) => expect(all.slice(Math.max(0, index - 3), index)).not.toContain(colour));
    differ();
    const before = new Map(shots(editor).map(({ id, colour }) => [id, colour]));
    const isKept = () => shots(editor).every(({ id, colour }) => !before.has(id) || before.get(id) === colour);
    for (const index of [4, 5, 5, 20]) add(editor, { covers: [editor.id(index)] });
    differ();
    expect(isKept()).toBe(true);
    // Moved, taken out, or deleted from the script.
    editor.apply(changeShots(editor.state, (list, all) => moveShot(list, all, all[9]!.id, all[2]!.id)));
    editor.apply(deleteShot(editor.state, shots(editor)[6]!.id));
    editor.apply(editor.state.tr.delete(0, editor.doc.child(0).nodeSize));
    expect(isKept()).toBe(true);
    expect(shots(editor)).toHaveLength(32);

    const { id } = shots(editor)[1]!;
    editor.apply(changeShots(editor.state, (list, all) => colourShot(list, all, id, '#123456')));
    before.set(id, '#123456');
    expect(isKept()).toBe(true);
  });

  test('deleting a shot’s line takes it off the list, unless you’ve filled something in', () => {
    const editor = open();
    const { id } = shots(editor)[0]!;
    const index = editor.doc.children.findIndex(({ attrs }) => attrs.id === id);
    const remove = () => {
      const from = editor.doc.children.slice(0, index).reduce((total, { nodeSize }) => total + nodeSize, 0);
      return editor.state.tr.delete(from, from + editor.doc.child(index).nodeSize);
    };
    const without = editor.state.apply(remove());
    expect(shotsIn(without.doc)).toEqual([]);
    editor.apply(changeShots(editor.state, (list, all) => changeCells(list, all, id, { lens: '35mm' })));
    editor.apply(remove());
    expect(shots(editor)).toMatchObject([{ id, isGone: true, cells: { lens: '35mm', description: 'CU a dripping rope' } }]);
  });
});

describe('markers beside the page', () => {
  test('sit side by side only where they overlap', () => {
    const at = (...places: [number, number][]) => giveLanes(places.map(([from, to]) => ({ from, to }))).map(({ lane, lanes }) => `${lane} of ${lanes}`);
    expect(at([0, 10], [10, 20], [30, 40])).toEqual(['0 of 1', '0 of 1', '0 of 1']);
    // The longest one is nearest the words, and a third takes the first free lane.
    expect(at([0, 10], [0, 30], [12, 20])).toEqual(['1 of 2', '0 of 2', '1 of 2']);
    expect(at([5, 9], [0, 6], [0, 6], [20, 21])).toEqual(['2 of 3', '0 of 3', '1 of 3', '0 of 1']);
    expect(at()).toEqual([]);
  });

  test('move a line at a time, and stop at the ends of the script', () => {
    const { doc, id } = (() => {
      const editor = new TestEditor([['scene', 'INT. BOATHOUSE - DAY'], ['shot', 'CU a dripping rope'], ['action', 'Rain.'], ['action', 'More rain.']]);
      return { doc: editor.doc, id: (index: number) => editor.id(index) };
    })();
    const move = (first: number, last: number, by: { first?: number; last?: number }) =>
      moveEnds(doc, { first: id(first), last: id(last) }, by)?.map((one) => [0, 1, 2, 3].findIndex((index) => id(index) === one)) ?? null;
    expect(move(1, 1, { first: 1, last: 1 })).toEqual([2]);
    expect(move(1, 2, { last: 1 })).toEqual([1, 2, 3]);
    expect(move(1, 2, { first: -1 })).toEqual([0, 1, 2]);
    expect(move(1, 1, { last: -1 })).toBeNull();
    expect(move(0, 1, { first: -1, last: -1 })).toBeNull();
    expect(move(2, 3, { first: 1, last: 1 })).toBeNull();
  });
});

describe('linked to words in the script', () => {
  const lines: TestLine[] = [
    ['scene', 'INT. BOATHOUSE - DAY'], ['shot', 'CU a dripping rope'], ['character', 'EDIE'], ['dialogue', 'I left it on the boat.'],
    ['parenthetical', '(beat)'], ['dialogue', 'Probably.'], ['action', 'She looks at the jetty.'],
    { left: [['character', 'SOL'], ['dialogue', 'Which boat?']], right: [['voiceover', 'EDIE'], ['dialogue', 'That one.']] },
  ];
  const open = () => new TestEditor(lines, {}, permanentIds(), shotLinks());
  const chosen = (editor: TestEditor) => wordsToLink(editor.state).map((words) => editor.text(words));
  const words = (editor: TestEditor, index = 0) => shotsIn(editor.doc)[index]!.words.map(({ speaker, text }) => `${speaker}: ${text}`);

  test('means the words you’ve selected, or the whole speech', () => {
    expect(chosen(open().clickIn('left it'))).toEqual(['I left it on the boat.', 'Probably.']);
    expect(chosen(open().clickIn('EDIE'))).toEqual(['I left it on the boat.', 'Probably.']);
    expect(chosen(open().clickIn('Which boat'))).toEqual(['Which boat?']);
    expect(chosen(open().clickIn('looks'))).toEqual(['She looks at the jetty.']);
    expect(chosen(open().select('on the boat'))).toEqual(['on the boat']);
    expect(chosen(open().select('EDIE', 'Probably'))).toEqual(['I left it on the boat.', 'Probably']);
    expect(chosen(open().select('EDIE'))).toEqual(['I left it on the boat.', 'Probably.']);
    expect(chosen(new TestEditor([['action', '']]))).toEqual([]);
  });

  test('is live, so changing the script changes the shot', () => {
    const editor = open().select('on the boat');
    const rope = shotsIn(editor.doc)[0]!;
    editor.apply(linkWords(editor.state, wordsToLink(editor.state), rope.id));
    expect(words(editor)).toEqual(['EDIE: on the boat']);
    expect(areLinked(editor.doc, wordsToLink(editor.state), rope.id)).toBe(true);
    editor.clickIn('on the boat');
    editor.apply(editor.state.tr.insertText('LD', editor.state.selection.from));
    expect(words(editor)).toEqual(['EDIE: on thLDe boat']);
    editor.apply(unlinkWords(editor.state, rope.id));
    expect(words(editor)).toEqual([]);
  });

  test('one line can go with several shots, and one shot with several lines', () => {
    const editor = open().clickIn('left it');
    const rope = shotsIn(editor.doc)[0]!;
    const both = wordsToLink(editor.state);
    editor.apply(linkWords(editor.state, both, rope.id));
    const { change, id } = makeShot(editor.state, { words: both });
    editor.apply(change);
    const mine = shotsIn(editor.doc).find((shot) => shot.id === id)!;
    expect(mine.words.map(({ text }) => text)).toEqual(['I left it on the boat.', 'Probably.']);
    expect(mine.place).toMatchObject({ first: editor.id(3), last: editor.id(5) });
    expect(words(editor)).toHaveLength(2);
    // Taking one of them off leaves the other.
    editor.apply(unlinkWords(editor.state, rope.id, [both[0]!]));
    expect(words(editor)).toEqual(['EDIE: Probably.']);
    expect(shotsIn(editor.doc).find((shot) => shot.id === id)!.words).toHaveLength(2);
    // Deleting a shot leaves your words alone, and nothing pointing to it.
    editor.apply(deleteShot(editor.state, id));
    expect(JSON.stringify(editor.doc)).not.toContain(id);
    expect(lineTexts(editor.doc)).toEqual(lineTexts(open().doc));
  });

  test('a shot that isn’t placed goes beside the words it’s linked to', () => {
    const editor = open();
    const { change, id } = makeShot(editor.state);
    editor.apply(change).clickIn('Which boat');
    editor.apply(linkWords(editor.state, wordsToLink(editor.state), id));
    expect(shotsIn(editor.doc).find((shot) => shot.id === id)!.place).toMatchObject({ first: editor.id(8), lines: 1 });
  });

  test('knows what’s said during a shot that isn’t linked yet', () => {
    const editor = open();
    const { change, id } = makeShot(editor.state, { covers: linesBetween(editor.doc, editor.id(2), editor.id(6)) });
    editor.apply(change);
    const mine = () => shotsIn(editor.doc).find((shot) => shot.id === id)!;
    expect(dialogueToLink(editor.doc, mine()).map((one) => editor.text(one))).toEqual(['I left it on the boat.', 'Probably.']);
    editor.apply(linkWords(editor.state, dialogueToLink(editor.doc, mine()), id));
    expect(dialogueToLink(editor.doc, mine())).toEqual([]);
  });

  test('includes what you type at the end of them, but not the next line', () => {
    const editor = open().clickIn('Which boat');
    const { change, id } = makeShot(editor.state, { words: wordsToLink(editor.state) });
    editor.apply(change);
    const said = () => shotsIn(editor.doc).find((shot) => shot.id === id)!.words.map(({ text }) => text);
    const type = (text: string) => editor.apply(editor.state.tr.insertText(text));
    editor.select('Which boat?').moveToEnd();
    type(' Mine?');
    expect(said()).toEqual(['Which boat? Mine?']);
    // Before the words is only part of them at the start of the line.
    editor.select('I left').apply(linkWords(editor.state, wordsToLink(editor.state).map(({ to }) => ({ from: to, to: to + 7 })), id));
    expect(said()).toEqual([' it on ', 'Which boat? Mine?']);
    editor.moveToEnd();
    type(' really');
    expect(said()).toEqual([' it on ', 'Which boat? Mine?']);
  });

  test('counts the lines it covers that aren’t linked to it', () => {
    const editor = open().clickIn('left it');
    const { change, id } = makeShot(editor.state, { words: wordsToLink(editor.state) });
    editor.apply(change);
    const more = () => shotsIn(editor.doc).find((shot) => shot.id === id)!.coversMore;
    expect(more()).toBe(0);
    editor.apply(changeShots(editor.state, (list, all) => placeShot(list, all, id, linesBetween(editor.doc, editor.id(0), editor.id(8)))));
    expect(more()).toBe(1);
    editor.clickIn('Which boat').apply(linkWords(editor.state, wordsToLink(editor.state), id));
    expect(more()).toBe(0);
  });

  test('doesn’t change the pages, or what’s exported', () => {
    const editor = open().clickIn('left it');
    const before = editor.doc;
    const { change } = makeShot(editor.state, { words: wordsToLink(editor.state) });
    editor.apply(change);
    expect(pageText(layOut(editor.doc), 1)).toEqual(pageText(layOut(before), 1));
    for (const kind of ['fountain', 'fdx'] as const) expect(exportScript(editor.doc, kind)).toEqual(exportScript(before, kind));
  });

  test('is saved with the film', () => {
    const editor = open().clickIn('left it');
    const { change } = makeShot(editor.state, { words: wordsToLink(editor.state) });
    editor.apply(change);
    const parts = filmWith(editor.doc);
    const saved = scriptIn(parts, readIndex(parts).open);
    expect(saved.eq(editor.doc)).toBe(true);
    expect(shotsIn(saved)).toEqual(shotsIn(editor.doc));
  });
});
