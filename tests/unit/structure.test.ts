import { expect, test } from 'vitest';
import { type Act, type Beat, blankBeat, type Plan, storyOf } from '../../src/shared/script/plan';
import { type Stretch, structureOf } from '../../src/shared/script/structure';

const act = (id: string, before: string | null): Act => ({ kind: 'act', id, before, name: '', colour: null });
const beat = (id: string, part: Partial<Beat>): Beat => ({ ...blankBeat(id), ...part });
/** Such as "a 0–2", with the small rows after a dot. */
const show = ({ id, from, to, isWaiting }: Stretch) =>
  `${id} ${[from, to].map(({ at, row }) => (row ? `${at}.${row}` : at)).join('–')}${isWaiting ? ' waiting' : ''}`;
const lay = (plan: Plan, scenes: string[], lines: Record<string, string[]> = {}, storylines = ['x', 'y']) => {
  const { rows, acts, beats, lanes } = structureOf(storyOf(plan, scenes), plan, storylines.map((id) => ({ id })), ({ id }) => lines[id] ?? []);
  return { rows, acts: acts.map(show), beats: beats.map(show), lanes: [...lanes.values()].map((lane) => lane.map(show)) };
};

test('an act runs down to the next one, and the last goes to the end', () => {
  const { rows, acts } = lay([act('a', 's1'), act('b', 's3')], ['s1', 's2', 's3']);
  expect(acts).toEqual(['a 0–2', 'b 2–3']);
  expect(rows).toEqual([0, 0, 0, 0]);
});

test('a beat is beside its scene, or has a small row of its own until it’s written', () => {
  const plan = [beat('w', { before: 's2' }), beat('v', { before: 's2' }), beat('b', { scene: 's1' }), beat('z', {})];
  const { rows, beats } = lay(plan, ['s1', 's2']);
  expect(beats).toEqual(['b 0–1', 'w 1–1.1 waiting', 'v 1.1–1.2 waiting', 'z 2–2.1 waiting']);
  expect(rows).toEqual([0, 2, 1]);
});

test('an act starts above the beats waiting in it, and one with nothing in it still has somewhere to be', () => {
  const plan = [act('a', 's1'), beat('w', { before: 's2' }), act('b', 's2'), beat('v', { before: 's2' }), act('c', null), act('d', null)];
  const { rows, acts } = lay(plan, ['s1', 's2']);
  expect(acts).toEqual(['a 0–1.1', 'b 1.1–2', 'c 2–2.1 waiting', 'd 2.1–2.2 waiting']);
  expect(rows).toEqual([0, 2, 2]);
});

test('scenes next to each other in a storyline share a line, with a gap for the ones that aren’t in it', () => {
  const lines = { s1: ['x'], s2: ['x', 'y'], s4: ['x'], w: ['y'] };
  const { lanes } = lay([beat('w', { before: 's3' })], ['s1', 's2', 's3', 's4'], lines);
  expect(lanes).toEqual([['x 0–2', 'x 3–4'], ['y 1–2', 'y 2–2.1 waiting']]);
});

test('a script with no scenes yet can still have a plan', () => {
  const { rows, acts, beats } = lay([act('a', null), beat('w', {})], []);
  expect({ rows, acts, beats }).toEqual({ rows: [1], acts: ['a 0–0.1 waiting'], beats: ['w 0–0.1 waiting'] });
  expect(lay([], []).rows).toEqual([0]);
});
