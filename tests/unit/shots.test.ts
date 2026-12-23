import { expect, test } from 'vitest';
import { listScenes } from '../../src/shared/script/scenes';
import { emptyShotList, type ShotList } from '../../src/shared/script/shot-list';
import { addShot, changeCell, duplicateShot, gatherShots, lockShots, moveShot, newShot, removeShot, settleUpdate, tickShot, useScriptOrder } from '../../src/shared/script/shots';
import { newLine, schema } from '../../src/shared/script/schema';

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
