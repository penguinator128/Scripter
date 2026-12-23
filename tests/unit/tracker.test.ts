import { expect, test } from 'vitest';
import { listScenes } from '../../src/shared/script/scenes';
import { track } from '../../src/shared/script/tracker';
import { script } from '../helpers/script';

test('lists where every character and location appears', () => {
  const doc = script([
    ['scene', 'INT. KITCHEN - NIGHT (FLASHBACK)'],
    ['voiceover', 'Narrator'],
    ['dialogue', 'Hello.'],
    ['character', 'WILL (O.S.)'],
    ['dialogue', 'Hi.'],
    ['scene', 'EXT. PARK - DAY'],
    ['action', 'Will runs. It will rain on the willow.'],
    ['scene', 'INT. KITCHEN - DAY'],
    ['action', 'Nobody. It will rain.'],
    ['character', 'narrator'],
    ['dialogue', 'Goodbye.'],
  ]);
  const scenes = listScenes(doc);
  const { characters, locations } = track(doc, scenes);
  const short = (list: typeof characters) =>
    list.map(({ name, scenes, mentioned, speeches }) => [name, scenes.map((s) => s.number).join(), mentioned.map((s) => s.number).join(), speeches]);
  expect(short(characters)).toEqual([
    ['NARRATOR', '1,3', '', 2],
    ['WILL', '1', '2', 1],
  ]);
  expect(short(locations)).toEqual([
    ['KITCHEN', '1,3', '', 0],
    ['PARK', '2', '', 0],
  ]);
  expect(scenes.map(({ noticed }) => noticed)).toEqual([['Flashback', 'VO'], [], []]);
});
