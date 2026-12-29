import { expect, test } from 'vitest';
import { layOut } from '../../src/shared/script/layout';
import { listScenes } from '../../src/shared/script/scenes';
import { schema } from '../../src/shared/script/schema';
import { scriptStats } from '../../src/shared/script/stats';
import { type StatGroup, statGroups, statNames, statsIn } from '../../src/shared/stat-choices';
import { script } from '../helpers/script';

const statsOf = (doc: ReturnType<typeof script>) => scriptStats(doc, listScenes(doc), layOut(doc));

test('counts scenes, dialogue, characters and locations', () => {
  const doc = script([
    ['scene', 'INT. BOATHOUSE - NIGHT'],
    ['action', 'Six words are in this line.'],
    ['character', 'ANA'],
    ['parenthetical', '(quietly)'],
    ['dialogue', 'Five words are said here.'],
    ['audio', 'Water'],
    ['audio', 'Rope'],
    ['audio', 'Oars'],
    ['audio', 'Gulls'],
    ['scene', 'EXT. LAKE - NIGHT'],
    ['voiceover', 'BEN'],
    ['dialogue', 'Two words.'],
    { left: [['character', 'ANA'], ['dialogue', 'One.']], right: [['character', 'BEN'], ['dialogue', 'One.']] },
    ['note', 'This isn’t counted at all.'],
    ['scene', 'INT./EXT. BOATHOUSE - DAWN'],
    ['action', 'Ana leaves.'],
    ['transition', 'CUT TO:'],
  ]);
  const { scenes, dialogue, characters, locations } = statsOf(doc);
  expect(scenes).toMatchObject({ count: 3, quiet: 1, settings: { inside: 1, outside: 1, both: 1 } });
  expect(scenes.times).toEqual([{ name: 'NIGHT', count: 2 }, { name: 'DAWN', count: 1 }]);
  expect(scenes.longest!.scene.number).toBe('1');
  expect(scenes.shortest!.eighths).toBeLessThan(scenes.longest!.eighths);
  expect(dialogue).toMatchObject({ spoken: 9, described: 12, speeches: 4, voiceover: 1, average: 9 / 4 });
  expect(dialogue.longest).toMatchObject({ name: 'ANA', words: 5 });
  expect(characters.map(({ name, words, speeches, scenes, mentioned }) => [name, words, speeches, scenes.length, mentioned.length])).toEqual([
    ['ANA', 6, 2, 2, 1],
    ['BEN', 3, 2, 1, 0],
  ]);
  expect(locations.map(({ name, scenes }) => [name, scenes.length])).toEqual([['BOATHOUSE', 2], ['LAKE', 1]]);
  // The scenes add up to the locations, because each scene's in one place.
  const total = locations.reduce((sum, { eighths }) => sum + eighths, 0);
  expect(scenes.average * scenes.count).toBeCloseTo(total);
});

test('says nothing about an empty script', () => {
  const { scenes, dialogue, characters, locations } = statsOf(script([['action', '']]));
  expect(scenes).toMatchObject({ count: 0, average: 0, longest: null, shortest: null, quiet: 0, times: [] });
  expect(dialogue).toMatchObject({ spoken: 0, speeches: 0, average: 0, longest: null });
  expect([characters, locations]).toEqual([[], []]);
});

test('leaves out scenes that have been omitted', () => {
  const whole = script([['scene', 'INT. ONE - DAY'], ['action', 'Rain.'], ['scene', 'INT. TWO - DAY'], ['action', 'Wind.']]);
  const lines = whole.content.content;
  const doc = schema.nodes.doc.create(whole.attrs, [schema.nodes.omitted.create({ lines: lines.slice(0, 2).map((line) => line.toJSON()) }), ...lines.slice(2)]);
  const { scenes, dialogue } = statsOf(doc);
  expect(scenes.count).toBe(1);
  expect(scenes.longest!.scene.heading).toBe('INT. TWO - DAY');
  expect(dialogue.described).toBe(1);
});

test('every stat has a name of its own', () => {
  const groups = Object.keys(statGroups) as StatGroup[];
  expect(new Set(statNames).size).toBe(statNames.length);
  expect(groups.map((group) => statsIn(group).length)).toEqual([1, 1, 4, 7, 5, 1, 1]);
});
