import { EditorState, type Transaction } from 'prosemirror-state';
import { describe, expect, test } from 'vitest';
import {
  addScene,
  changeSceneInfo,
  deleteScene,
  duplicateScene,
  moveScene,
  omitScene,
  restoreScene,
} from '../../src/renderer/editor/scene-commands';
import { layOut } from '../../src/shared/script/layout';
import { characterName, count, listScenes, parseHeading } from '../../src/shared/script/scenes';
import { readScript } from '../../src/shared/script/schema';
import { lineTexts, pageText, script } from '../helpers/script';

const doc = script([
  ['action', 'FADE IN:'],
  ['scene', 'INT. ROOM - NIGHT'], ['action', 'Rain.'], ['voiceover', 'Sam'], ['dialogue', 'Hi.'],
  ['scene', 'EXT. PARK - DAY'], ['character', 'ALEX (O.S.)'], ['dialogue', 'Over here.'],
  ['scene', 'INT. CAR'], ['action', 'Quiet.'],
]);
const [room, park, car] = listScenes(doc);
const state = EditorState.create({ doc });
const after = (tr: Transaction | null) => {
  const next = state.apply(tr!);
  next.doc.check();
  return next;
};
const headings = (next: EditorState) => listScenes(next.doc).map(({ heading }) => heading);

test('lists scenes with their numbers, places and characters', () => {
  expect(listScenes(doc)).toMatchObject([
    { number: '1', heading: 'INT. ROOM - NIGHT', location: 'ROOM', characters: ['SAM'] },
    { number: '2', heading: 'EXT. PARK - DAY', location: 'PARK', characters: ['ALEX'] },
    { number: '3', heading: 'INT. CAR', location: 'CAR', characters: [] },
  ]);
  expect(count(doc)).toEqual({ words: 18, scenes: 3 });
});

test.each([
  ['int. sam’s house - kitchen - night', 'int.', 'SAM’S HOUSE - KITCHEN', 'NIGHT'],
  ['INT./EXT. CAR - DAY', 'INT./EXT.', 'CAR', 'DAY'],
  ['EXT PARK', 'EXT', 'PARK', ''],
  ['MONTAGE', '', 'MONTAGE', ''],
])('reads the heading %s', (text, prefix, location, time) => {
  expect(parseHeading(text)).toEqual({ prefix, location, time });
});

test('counts every way of cueing someone as the same person', () => {
  expect(['Sam', 'SAM (O.S.)', "sam (cont'd)"].map(characterName)).toEqual(['SAM', 'SAM', 'SAM']);
});

describe('changing scenes', () => {
  test('moving a scene moves its real content and keeps its identity', () => {
    const last = after(moveScene(state, room!.id, null));
    expect(headings(last)).toEqual(['EXT. PARK - DAY', 'INT. CAR', 'INT. ROOM - NIGHT']);
    expect(lineTexts(last.doc).slice(-3)).toEqual([['action', 'Rain.'], ['character', 'Sam'], ['dialogue', 'Hi.']]);
    expect(listScenes(last.doc).at(-1)?.id).toBe(room!.id);
    // Anything before the first scene stays at the top.
    expect(lineTexts(last.doc)[0]).toEqual(['action', 'FADE IN:']);
    expect(headings(after(moveScene(state, car!.id, room!.id)))[0]).toBe('INT. CAR');
  });

  test('moving a scene to where it already is does nothing', () => {
    expect(moveScene(state, room!.id, room!.id)).toBeNull();
    expect(moveScene(state, room!.id, park!.id)).toBeNull();
    expect(moveScene(state, car!.id, null)).toBeNull();
  });

  test('a duplicate has the same words and its own IDs', () => {
    const next = after(duplicateScene(state, park!.id));
    expect(headings(next)).toEqual(['INT. ROOM - NIGHT', 'EXT. PARK - DAY', 'EXT. PARK - DAY', 'INT. CAR']);
    const ids: string[] = [];
    next.doc.descendants((node) => void (node.type.name === 'line' && ids.push(node.attrs.id)));
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('an omitted scene keeps its number and comes back exactly as it was', () => {
    const omitted = after(omitScene(state, park!.id));
    expect(listScenes(omitted.doc)[1]).toMatchObject({ number: '2', omitted: true, id: park!.id });
    expect(pageText(layOut(omitted.doc), 1)).toContain('OMITTED');
    // It survives being saved while it's omitted, with details changed along the way.
    const noted = omitted.apply(changeSceneInfo(omitted, park!.id, { synopsis: 'Cut for time' })!);
    const reopened = EditorState.create({ doc: readScript(JSON.parse(JSON.stringify(noted.doc))) });
    const restored = reopened.apply(restoreScene(reopened, park!.id)!);
    expect(lineTexts(restored.doc)).toEqual(lineTexts(doc));
    expect(listScenes(restored.doc)[1]!.info.synopsis).toBe('Cut for time');
  });

  test('adding and deleting', () => {
    expect(headings(after(addScene(state, room!.id)))).toEqual(['INT. ROOM - NIGHT', '', 'EXT. PARK - DAY', 'INT. CAR']);
    expect(headings(after(deleteScene(state, park!.id)))).toEqual(['INT. ROOM - NIGHT', 'INT. CAR']);
    const only = EditorState.create({ doc: script([['scene', 'INT. A']]) });
    expect(deleteScene(only, listScenes(only.doc)[0]!.id)!.doc.childCount).toBe(1);
  });
});
