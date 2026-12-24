import { describe, expect, test } from 'vitest';
import { cardHeight, type Face, faceOf, heightsFor, type Known } from '../../src/shared/board/faces';
import { blankNode, type BoardNode } from '../../src/shared/script/board';
import { beatNow, blankBeat } from '../../src/shared/script/plan';
import { listScenes } from '../../src/shared/script/scenes';
import { emptySceneInfo } from '../../src/shared/script/schema';
import { script } from '../helpers/script';

const doc = script([['scene', 'INT. SHED - DAY'], ['shot', 'Wide on the bench.']]);
const [found] = listScenes(doc);
const shed = { ...found!, info: { ...emptySceneInfo, synopsis: 'She looks for the lamp.', notes: 'Cold light', label: 'blue' as const, storylines: ['a'] } };
const scenes = new Map([[shed.id, shed]]);
const lengths = new Map([[shed.id, { page: 1, eighths: 11 }]]);
const known: Known = {
  scenes,
  lengths,
  shots: new Map([['s', { number: '1A', text: 'Wide on the bench.', picture: 'frame.jpg', scene: shed }]]),
  beats: new Map([
    ['loose', beatNow({ ...blankBeat('loose'), title: 'The lamp', text: 'It flickers.', goal: 8 }, scenes)],
    ['done', beatNow({ ...blankBeat('done'), title: 'The shed', goal: 16, scene: shed.id }, scenes)],
  ]),
  people: new Map([['IVY', { details: 'Rae Quill · 30', picture: 'ivy.jpg' }]]),
};
const node = (part: Partial<BoardNode>): BoardNode => ({ ...blankNode('n', 'idea', { x: 0, y: 0 }), ...part });
const face = (part: Partial<BoardNode>): Partial<Face> => faceOf(node(part), known)!;

describe('a card', () => {
  test('says what it’s linked to', () => {
    expect(face({ kind: 'scene', link: shed.id })).toMatchObject({
      label: 'Scene 1', title: 'INT. SHED - DAY', text: 'She looks for the lamp.', detail: '1 3/8 pages', colour: 'blue', storylines: ['a'],
    });
    expect(face({ kind: 'shot', link: 's' })).toMatchObject({ label: 'Shot 1A', title: 'Wide on the bench.', picture: 'frame.jpg', storylines: ['a'] });
    expect(face({ kind: 'character', text: 'Ivy' })).toMatchObject({ title: 'Ivy', text: 'Rae Quill · 30', picture: 'ivy.jpg', isPerson: true });
  });
  test('for a beat has its goal, and how long it’s come out once it’s a scene', () => {
    expect(face({ kind: 'beat', link: 'loose' })).toMatchObject({ label: 'Beat', title: 'The lamp', text: 'It flickers.', detail: '1 page' });
    expect(face({ kind: 'beat', link: 'done' })).toMatchObject({ label: 'Beat · Scene 1', title: 'The shed', text: 'Cold light', detail: '1 3/8 of 2' });
  });
  test('waits out of sight when what it’s linked to has gone', () => {
    for (const kind of ['scene', 'beat', 'shot'] as const) expect(faceOf(node({ kind, link: 'gone' }), known)).toBeNull();
  });
  test('has your own words, with the first row as its title', () => {
    expect(face({ text: 'The key\nIt’s under the mat.' })).toMatchObject({ label: 'Idea', title: 'The key', text: 'It’s under the mat.' });
    expect(face({ text: 'A long thought that carries on for quite a while without ever stopping for breath.' })).toMatchObject({ title: '' });
    expect(face({ kind: 'note', text: 'Ask about the gate' })).toMatchObject({ title: '', text: 'Ask about the gate' });
    expect(face({ kind: 'image', image: 'sky.jpg' })).toMatchObject({ label: 'Picture', picture: 'sky.jpg' });
  });
});

describe('how tall it is', () => {
  const height = (part: Partial<BoardNode>) => cardHeight(faceOf(node(part), known)!);
  test('goes by what’s on it, and never by much', () => {
    expect(height({ text: 'The key' })).toBe(80);
    expect(height({ text: 'The key\nIt’s under the mat, where it always is, next to the milk.' })).toBe(120);
    expect(height({ text: `Words\n${'and more words '.repeat(80)}` })).toBeLessThanOrEqual(120);
    expect(height({ text: 'x'.repeat(4000) })).toBeLessThanOrEqual(120);
  });
  test('leaves room for a picture, and pictures from before are the size they were', () => {
    expect(height({ kind: 'image', image: 'sky.jpg' })).toBe(160);
    expect(height({ text: 'The key', image: 'key.jpg' })).toBe(160);
    expect(height({ text: 'The key\nIt’s under the mat, where it always is.', image: 'key.jpg' })).toBe(180);
    // Somebody's portrait goes beside their name.
    expect(height({ kind: 'character', text: 'Ivy' })).toBe(80);
  });
  test('is the usual height while what it’s linked to is gone', () => {
    expect(heightsFor(known)(node({ kind: 'scene', link: 'gone' }))).toBe(80);
  });
});
