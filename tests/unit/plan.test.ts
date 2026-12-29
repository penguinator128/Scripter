import { describe, expect, test } from 'vitest';
import {
  type Act, actName, arrangePlan, beatNow, blankBeat, gapNear, keepPlaces, lengthsOf, moveStep, type Plan, plannedLength, readPages, stepsOfAct, storyOf,
} from '../../src/shared/script/plan';
import { listScenes } from '../../src/shared/script/scenes';
import { emptySceneInfo } from '../../src/shared/script/schema';
import { script } from '../helpers/script';

const beat = (id: string, before: string | null = null, scene: string | null = null) => ({ ...blankBeat(id), before, scene });
const act = (id: string, before: string | null = null): Act => ({ kind: 'act', id, before, name: '', colour: null });
const ids = (steps: { id: string }[]) => steps.map(({ id }) => id).join(' ');
const scenes = ['1', '2', '3', '4', '5'];
const places = (plan: Plan) => Object.fromEntries(plan.map(({ id, before }) => [id, before]));

describe('the story', () => {
  test('has beats and acts between the scenes, and beats that are written where their scenes are', () => {
    const plan = [act('A', '1'), beat('b', '3'), act('B', '3'), beat('c', '3'), beat('done', null, '4'), beat('last')];
    expect(ids(storyOf(plan, scenes))).toBe('A 1 2 b B c 3 4 5 last');
  });
  test('puts anything whose scene has gone at the end, rather than losing it', () => {
    expect(ids(storyOf([beat('b', 'gone'), beat('c', null, 'gone')], scenes))).toBe('1 2 3 4 5 b c');
  });
  test('is the same story once it’s been arranged', () => {
    const plan = [act('A', '1'), beat('b', '3'), beat('done', '1', '4'), beat('last')];
    const story = storyOf(plan, scenes);
    const moved = moveStep(moveStep(story, { id: 'last', before: 'A' }), { id: 'b', before: null });
    const next = arrangePlan(plan, moved);
    expect(ids(storyOf(next, scenes))).toBe('last A 1 2 3 4 5 b');
    // The one that's written stays with its scene, in the order of the story.
    expect(ids(next)).toBe('last A done b');
    expect(next).toHaveLength(plan.length);
    expect(arrangePlan(next, moved)).toEqual(next);
  });
});

describe('when scenes move', () => {
  const plan = [act('A', '1'), beat('b', '3'), act('B', '4')];
  test('an act keeps the scenes that stayed, and gives up the one that left', () => {
    // Scene 4 goes from the second act into the first.
    expect(places(keepPlaces(plan, scenes, ['1', '4', '2', '3', '5']))).toEqual({ A: '1', b: '3', B: '5' });
    // Scene 2 goes from the first act into the second.
    expect(places(keepPlaces(plan, scenes, ['1', '3', '4', '2', '5']))).toEqual({ A: '1', b: '3', B: '4' });
  });
  test('the next scene takes over from one that’s deleted', () => {
    expect(places(keepPlaces(plan, scenes, ['2', '4', '5']))).toEqual({ A: '2', b: '4', B: '4' });
    expect(places(keepPlaces(plan, scenes, ['1', '2']))).toEqual({ A: '1', b: null, B: null });
  });
  test('nothing changes when nothing has to', () => {
    expect(keepPlaces(plan, scenes, scenes)).toBe(plan);
    expect(keepPlaces(plan, scenes, [...scenes, '6'])).toBe(plan);
    const loose = [beat('b')];
    expect(keepPlaces(loose, scenes, ['5', '1'])).toBe(loose);
  });
});

test('everything on the outline is as long as it is, or as long as you’d like', () => {
  const plan: Plan = [act('A', '1'), { ...beat('b', '2'), goal: 12 }, act('B', '3'), beat('c'), act('C')];
  const lengths = new Map([['1', 8], ['2', 4], ['3', 20]]);
  const { acts, beats, scenes: spans, end } = lengthsOf(storyOf(plan, ['1', '2', '3']), plan, lengths);
  expect(spans).toEqual([{ id: '1', from: 0, to: 8 }, { id: '2', from: 20, to: 24 }, { id: '3', from: 24, to: 44 }]);
  // The second one's goal is blank, so it's drawn a page long, and says that's only a guess.
  expect(beats).toEqual([{ id: 'b', from: 8, to: 20, isGuess: false }, { id: 'c', from: 44, to: 52, isGuess: true }]);
  // An act with nothing in it has room to put something.
  expect(acts).toEqual([{ id: 'A', from: 0, to: 24 }, { id: 'B', from: 24, to: 52 }, { id: 'C', from: 52, to: 60 }]);
  expect(end).toBe(60);
  expect(lengthsOf([], [], new Map())).toEqual({ scenes: [], beats: [], acts: [], end: 0 });
});

describe('on the outline', () => {
  const plan: Plan = [act('A', '1'), { ...beat('b', '2'), goal: 8 }, act('B', '3'), beat('c')];
  const lengths = new Map([['1', 8], ['2', 8], ['3', 8]]);
  const story = storyOf(plan, ['1', '2', '3']);
  const spans = lengthsOf(story, plan, lengths);
  test('things go in the nearest gap', () => {
    expect(gapNear(story, spans, 7)).toEqual({ before: 'b', at: 8 });
    expect(gapNear(story, spans, 99)).toEqual({ before: null, at: 40 });
  });
  test('just left of an act is the end of the one before, and just right is inside it', () => {
    expect(gapNear(story, spans, 23)).toEqual({ before: 'B', at: 24 });
    expect(gapNear(story, spans, 25)).toEqual({ before: '3', at: 24 });
  });
  test('a whole act only goes between other acts', () => {
    expect(gapNear(story, spans, 7, true)).toEqual({ before: 'A', at: 0 });
    expect(gapNear(story, spans, 25, true)).toEqual({ before: 'B', at: 24 });
    expect(gapNear(story, spans, 39, true)).toEqual({ before: null, at: 40 });
  });
  test('an act has everything up to the next one', () => {
    expect(ids(stepsOfAct(story, 'A'))).toBe('A 1 b 2');
    expect(ids(stepsOfAct(story, 'B'))).toBe('B 3 c');
    expect(stepsOfAct(story, 'gone')).toEqual([]);
  });
  test('the total has what’s written and your page goals, but never a guess', () => {
    expect(plannedLength(story, plan, lengths)).toBe(32);
    expect(plannedLength(stepsOfAct(story, 'B'), plan, lengths)).toBe(8);
  });
});

test('a beat that’s in the script has its scene’s notes, label and storylines', () => {
  const doc = script([['scene', 'INT. SHED'], ['action', 'Dust.']]);
  const [scene] = listScenes(doc);
  const info = { ...emptySceneInfo, notes: 'Later words', label: 'teal' as const, storylines: ['x', 'y'] };
  const known = new Map([[scene!.id, { ...scene!, info }]]);
  const planned = { ...blankBeat('b'), title: 'The shed', text: 'First words', storylines: ['z'], scene: scene!.id };
  expect(beatNow(planned, known)).toMatchObject({ title: 'The shed', text: 'Later words', colour: 'teal', storylines: ['x', 'y'], scene: { heading: 'INT. SHED' } });
  expect(beatNow(planned, new Map())).toMatchObject({ text: 'First words', colour: null, storylines: ['z'], scene: null });
});

test('page goals can be written the way people write them', () => {
  const cases: [string, number | null][] = [
    ['2', 16], ['1.5', 12], ['1,5', 12], ['.5', 4], ['3/8', 3], ['13/8', 13], ['1 1/2', 12], [' 2 ', 16], ['0.01', 1],
    ['', null], ['0', null], ['two', null], ['1/0', null], ['-1', null], ['1 2', null],
  ];
  expect(cases.map(([text]) => [text, readPages(text)])).toEqual(cases);
});

test('acts have a number until you name them', () => {
  expect(actName(act('A'), 1)).toBe('Act 2');
  expect(actName({ ...act('A'), name: ' The turn ' }, 1)).toBe('The turn');
});
