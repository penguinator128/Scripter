import { describe, expect, test } from 'vitest';
import {
  addStoryline, addToPlan, applyStory, changeBeat, linkBeat, moveSteps, newAct, newBeat, newStoryline, removeBeats, removeStoryline, sendBeats, storyIn, toggled, unlinkBeat,
} from '../../src/renderer/editor/plan-commands';
import { keepPlan } from '../../src/renderer/editor/plugins/plan';
import { permanentIds } from '../../src/renderer/editor/plugins/ids';
import { changeSceneInfo, deleteScene, moveScene } from '../../src/renderer/editor/scene-commands';
import { beatBoard, connect, fillBoard } from '../../src/shared/script/board';
import { type Beat, moveStep, type Plan } from '../../src/shared/script/plan';
import { listScenes } from '../../src/shared/script/scenes';
import { settingsOf } from '../../src/shared/script/schema';
import { TestEditor } from '../helpers/editor';
import type { TestLine } from '../helpers/script';

const shed: TestLine[] = [
  ['scene', 'INT. SHED - DAY'], ['action', 'Dust everywhere.'],
  ['scene', 'EXT. LANE - DAY'], ['action', 'A bicycle.'],
  ['scene', 'INT. KITCHEN - NIGHT'], ['action', 'Toast burns.'],
];
const editorWith = (plan: Plan = [], lines = shed) => new TestEditor(lines, { plan }, permanentIds(), keepPlan());

/** The story by name: scenes by their place, and everything else by what it's called. */
function told(editor: TestEditor): string {
  const { plan } = settingsOf(editor.doc);
  const scenes = new Map(listScenes(editor.doc).map(({ id, location }) => [id, location]));
  const title = (id: string) => {
    const item = plan.find((one) => one.id === id)!;
    return item.kind === 'beat' ? item.title : `[${item.name || 'act'}]`;
  };
  return storyIn(editor.state).map(({ kind, id }) => (kind === 'scene' ? scenes.get(id) : title(id))).join(' ');
}
const beatNamed = (editor: TestEditor, title: string) =>
  settingsOf(editor.doc).plan.find((item): item is Beat => item.kind === 'beat' && item.title === title)!;
const sceneOf = (editor: TestEditor, location: string) => listScenes(editor.doc).find((scene) => scene.location === location)!;

test('beats and acts go where you put them in the story, and at the end if you don’t say', () => {
  const editor = editorWith();
  const lane = sceneOf(editor, 'LANE').id;
  editor.apply(addToPlan(editor.state, newBeat({ title: 'last' })));
  editor.apply(addToPlan(editor.state, newBeat({ title: 'middle' }), lane));
  editor.apply(addToPlan(editor.state, { ...newAct(), name: 'two' }, beatNamed(editor, 'middle').id));
  expect(told(editor)).toBe('SHED [two] middle LANE KITCHEN last');
});

describe('sending beats to the script', () => {
  test('makes new scenes where they come in the story, with your notes, colour and storylines', () => {
    const editor = editorWith();
    const kitchen = sceneOf(editor, 'KITCHEN').id;
    editor.apply(addToPlan(editor.state, newBeat({ title: 'one', text: 'Somebody finds the map.', colour: 'teal', storylines: ['s'] }), kitchen));
    editor.apply(addToPlan(editor.state, newBeat({ title: 'two' }), kitchen));
    editor.apply(addToPlan(editor.state, newBeat({ title: 'three' }), kitchen));
    editor.apply(addToPlan(editor.state, newBeat({ title: 'end' })));
    // The middle one goes between the two that are still waiting.
    editor.apply(sendBeats(editor.state, [beatNamed(editor, 'two').id]));
    expect(listScenes(editor.doc).map(({ heading }) => heading)).toEqual(['INT. SHED - DAY', 'EXT. LANE - DAY', 'TWO', 'INT. KITCHEN - NIGHT']);
    expect(told(editor)).toBe('SHED LANE one TWO three KITCHEN end');
    // The cursor's ready at the end of its heading.
    expect(editor.state.selection.$head.parent.textContent).toBe('two');
    editor.apply(sendBeats(editor.state, ['one', 'three', 'end'].map((title) => beatNamed(editor, title).id)));
    expect(listScenes(editor.doc).map(({ heading }) => heading)).toEqual([
      'INT. SHED - DAY', 'EXT. LANE - DAY', 'ONE', 'TWO', 'THREE', 'INT. KITCHEN - NIGHT', 'END',
    ]);
    expect(sceneOf(editor, 'ONE').info).toMatchObject({ notes: 'Somebody finds the map.', label: 'teal', storylines: ['s'] });
    // They're there already, so there's nothing more to send.
    expect(sendBeats(editor.state, [beatNamed(editor, 'one').id])).toBeNull();
  });
  test('starts with the empty heading of a blank script', () => {
    const editor = editorWith([], [['scene', '']]);
    const first = editor.id(0);
    editor.apply(addToPlan(editor.state, newBeat({ title: 'one', text: 'First.' })));
    editor.apply(addToPlan(editor.state, newBeat({ title: 'two' })));
    editor.apply(sendBeats(editor.state, settingsOf(editor.doc).plan.map(({ id }) => id)));
    expect(listScenes(editor.doc).map(({ id, heading, info }) => [id === first, heading, info.notes])).toEqual([[true, 'ONE', 'First.'], [false, 'TWO', '']]);
    expect(told(editor)).toBe('ONE TWO');
  });
});

describe('a beat that’s a scene', () => {
  const written = () => {
    const editor = editorWith();
    editor.apply(addToPlan(editor.state, newBeat({ title: 'one', text: 'First words.' }), sceneOf(editor, 'LANE').id));
    return editor.apply(sendBeats(editor.state, [beatNamed(editor, 'one').id]));
  };
  test('changes the scene, and keeps its own title, picture and goal', () => {
    const editor = written();
    editor.apply(changeBeat(editor.state, beatNamed(editor, 'one').id, { text: 'New words.', colour: 'red', goal: 12 }));
    expect(sceneOf(editor, 'ONE').info).toMatchObject({ notes: 'New words.', label: 'red' });
    expect(beatNamed(editor, 'one')).toMatchObject({ goal: 12 });
  });
  test('has its notes back if the scene’s deleted, and is the same one if that’s undone', () => {
    const editor = written();
    const { id } = sceneOf(editor, 'ONE');
    editor.apply(changeSceneInfo(editor.state, id, { notes: 'Better words.', label: 'green' }));
    editor.apply(deleteScene(editor.state, id));
    expect(beatNamed(editor, 'one')).toMatchObject({ text: 'Better words.', colour: 'green', scene: id });
    expect(told(editor)).toBe('SHED one LANE KITCHEN');
    // It can be sent again, as a new scene.
    editor.apply(sendBeats(editor.state, [beatNamed(editor, 'one').id]));
    expect(sceneOf(editor, 'ONE').info.notes).toBe('Better words.');
    expect(told(editor)).toBe('SHED ONE LANE KITCHEN');
  });
  test('can let go of its scene, and take a different one', () => {
    const editor = written();
    editor.apply(unlinkBeat(editor.state, beatNamed(editor, 'one').id));
    expect(told(editor)).toBe('SHED ONE one LANE KITCHEN');
    editor.apply(changeSceneInfo(editor.state, sceneOf(editor, 'KITCHEN').id, { notes: 'Smoke.', storylines: ['a'] }));
    editor.apply(linkBeat(editor.state, beatNamed(editor, 'one').id, sceneOf(editor, 'KITCHEN').id));
    expect(told(editor)).toBe('SHED ONE LANE KITCHEN');
    expect(sceneOf(editor, 'KITCHEN').info).toMatchObject({ notes: 'Smoke.\n\nFirst words.', storylines: ['a'] });
  });
  test('stays in the script when you delete the beat, and the board joins up around it', () => {
    const editor = written();
    editor.apply(addToPlan(editor.state, newBeat({ title: 'a' }), sceneOf(editor, 'SHED').id));
    editor.apply(addToPlan(editor.state, newBeat({ title: 'b' })));
    const all = ['a', 'one', 'b'].map((title) => beatNamed(editor, title).id);
    const board = fillBoard(beatBoard, [], all);
    expect(board.links.map(({ from, to }) => `${from} ${to}`)).toEqual([`beat-${all[0]} beat-${all[1]}`, `beat-${all[1]} beat-${all[2]}`]);
    editor.apply(editor.state.tr.setDocAttribute('boards', [board]));
    editor.apply(removeBeats(editor.state, [all[1]!]));
    expect(told(editor)).toBe('a SHED ONE LANE KITCHEN b');
    const [now] = settingsOf(editor.doc).boards;
    expect(now!.links.map(({ from, to }) => `${from} ${to}`)).toEqual([`beat-${all[0]} beat-${all[2]}`]);
  });
});

test('moving a scene keeps acts and beats around the ones that stayed', () => {
  const editor = editorWith();
  editor.apply(addToPlan(editor.state, { ...newAct(), name: 'one' }, sceneOf(editor, 'SHED').id));
  editor.apply(addToPlan(editor.state, { ...newAct(), name: 'two' }, sceneOf(editor, 'KITCHEN').id));
  editor.apply(moveScene(editor.state, sceneOf(editor, 'SHED').id, null));
  expect(told(editor)).toBe('[one] LANE [two] KITCHEN SHED');
  editor.apply(deleteScene(editor.state, sceneOf(editor, 'KITCHEN').id));
  expect(told(editor)).toBe('[one] LANE [two] SHED');
});

test('a new order moves the scenes, acts and beats together, and the cursor stays in its words', () => {
  const editor = editorWith();
  editor.apply(addToPlan(editor.state, newBeat({ title: 'one' }), sceneOf(editor, 'LANE').id));
  editor.apply(addToPlan(editor.state, { ...newAct(), name: 'two' }, sceneOf(editor, 'KITCHEN').id));
  editor.clickIn('bicycle');
  const { lane, act } = { lane: sceneOf(editor, 'LANE').id, act: settingsOf(editor.doc).plan.find(({ kind }) => kind === 'act')!.id };
  const story = [{ id: lane, before: null }, { id: beatNamed(editor, 'one').id, before: act }].reduce(moveStep, storyIn(editor.state));
  editor.apply(applyStory(editor.state, story));
  expect(told(editor)).toBe('SHED one [two] KITCHEN LANE');
  const { $head } = editor.state.selection;
  expect($head.parent.textContent.slice(0, $head.parentOffset)).toBe('A bic');
  expect(applyStory(editor.state, storyIn(editor.state))).toBeNull();
});

test('a beat you move in the list moves along the line on the board', () => {
  const editor = editorWith();
  for (const title of ['a', 'b', 'c', 'd']) editor.apply(addToPlan(editor.state, newBeat({ title })));
  const id = (title: string) => beatNamed(editor, title).id;
  const board = fillBoard(beatBoard, [], ['a', 'b', 'c', 'd'].map(id));
  editor.apply(editor.state.tr.setDocAttribute('boards', [connect(board, `beat-${id('a')}`, `beat-${id('d')}`, 'mine')]));
  const joins = () => {
    const names = new Map(settingsOf(editor.doc).plan.map((item) => [`beat-${item.id}`, (item as Beat).title]));
    return settingsOf(editor.doc).boards[0]!.links.map(({ from, to }) => names.get(from)! + names.get(to)!).sort().join(' ');
  };
  expect(joins()).toBe('ab ad bc cd');
  editor.apply(moveSteps(editor.state, [{ id: id('c'), before: id('b') }]));
  // The connection you made yourself is still there.
  expect(joins()).toBe('ac ad bd cb');
  editor.apply(moveSteps(editor.state, [{ id: id('b'), before: null }]));
  expect(joins()).toBe('ac ad cd db');
});

test('taking a storyline away leaves everything that was in it', () => {
  const editor = editorWith();
  const [first, second] = [newStoryline(editor.state, 'Mia'), { ...newStoryline(editor.state, 'Sam'), colour: 'blue' as const }];
  editor.apply(addStoryline(editor.state, first));
  expect(newStoryline(editor.state).colour).not.toBe(first.colour);
  editor.apply(addStoryline(editor.state, second));
  const { storylines } = settingsOf(editor.doc);
  expect(toggled(storylines, [second.id], first.id)).toEqual([first.id, second.id]);
  expect(toggled(storylines, [first.id, second.id], first.id)).toEqual([second.id]);
  editor.apply(changeSceneInfo(editor.state, sceneOf(editor, 'LANE').id, { storylines: [first.id, second.id] }));
  editor.apply(addToPlan(editor.state, newBeat({ title: 'one', storylines: [first.id] })));
  editor.apply(removeStoryline(editor.state, first.id));
  expect(settingsOf(editor.doc).storylines).toEqual([second]);
  expect(sceneOf(editor, 'LANE').info.storylines).toEqual([second.id]);
  expect(beatNamed(editor, 'one').storylines).toEqual([]);
});
