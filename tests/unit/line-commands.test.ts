import { closeHistory, history, undo } from 'prosemirror-history';
import type { Node } from 'prosemirror-model';
import { EditorState, type Transaction } from 'prosemirror-state';
import { describe, expect, test } from 'vitest';
import { restoreOriginal } from '../../src/renderer/editor/cleanup-commands';
import {
  applyFix, directionMove, ignore, markShot, rename, setLine, settleLine, sortLine, switchDirection,
} from '../../src/renderer/editor/line-commands';
import { omitScene } from '../../src/renderer/editor/scene-commands';
import { findProblems, type Problem } from '../../src/shared/checks';
import { emptyBoard } from '../../src/shared/script/board';
import { listScenes } from '../../src/shared/script/scenes';
import { lineOf, settingsOf } from '../../src/shared/script/schema';
import { gatherShots } from '../../src/shared/script/shots';
import { lineTexts, script, type TestLine } from '../helpers/script';

/** An editor with Undo, and a way to say which line. */
function open(lines: TestLine[], settings = {}) {
  let state = EditorState.create({ doc: script(lines, settings), plugins: [history()] });
  const first = state.doc;
  return {
    get state() {
      return state;
    },
    id: (index: number) => lineOf(state.doc.child(index)).id,
    /** Applies a change, and checks that one Undo puts everything back. */
    apply(change: Transaction | null) {
      expect(change).not.toBeNull();
      const before = state.doc;
      state = state.apply(closeHistory(change!));
      let after = state;
      undo(state, (tr) => (after = state.apply(tr)));
      expect(after.doc.eq(before)).toBe(true);
      return lineTexts(state.doc);
    },
    isBack: () => state.doc.eq(first),
  };
}
const problem = (doc: Node, kind: string): Problem => findProblems(doc, listScenes(doc)).find((one) => one.kind === kind)!;

describe('(pause)', () => {
  const speech: TestLine[] = [['character', 'ROSE'], ['dialogue', 'Forty one.'], ['parenthetical', '(pause)'], ['dialogue', 'Forty two.']];

  test('out of the middle of a speech, then back in, ends up just as it was', () => {
    const editor = open(speech);
    const id = editor.id(2);
    expect(directionMove(editor.state.doc, id)).toBe('out');
    expect(editor.apply(switchDirection(editor.state, id))).toEqual([
      ['character', 'ROSE'], ['dialogue', 'Forty one.'], ['action', '(pause)'], ['character', 'ROSE'], ['dialogue', 'Forty two.'],
    ]);
    expect(directionMove(editor.state.doc, id)).toBe('in');
    editor.apply(switchDirection(editor.state, id));
    expect(editor.isBack()).toBe(true);
  });
  test('a voiceover carries on as a voiceover', () => {
    const editor = open([['voiceover', 'ROSE'], ...speech.slice(1)]);
    editor.apply(switchDirection(editor.state, editor.id(2)));
    expect(lineOf(editor.state.doc.child(3)).vo).toBe(true);
  });
  test('at the end of a speech nothing else changes', () => {
    const editor = open([...speech.slice(0, 3), ['action', 'She stops.']]);
    expect(editor.apply(switchDirection(editor.state, editor.id(2)))[2]).toEqual(['action', '(pause)']);
    expect(editor.state.doc.childCount).toBe(4);
  });
  test('between two people it only joins the one above', () => {
    const editor = open([['character', 'ROSE'], ['dialogue', 'One.'], ['action', '(pause)'], ['character', 'THEO'], ['dialogue', 'Two.']]);
    expect(editor.apply(switchDirection(editor.state, editor.id(2)))[3]).toEqual(['character', 'THEO']);
  });
  test('it can’t move into a speech that isn’t there', () => {
    const editor = open([['action', 'Rain.'], ['action', '(pause)'], ['action', 'She waits (still).']]);
    expect([0, 1, 2].map((index) => directionMove(editor.state.doc, editor.id(index)))).toEqual([null, null, null]);
    expect(switchDirection(editor.state, editor.id(1))).toBeNull();
  });
});

describe('one name instead of another', () => {
  test('changes it everywhere they speak, on boards and in omitted scenes, but not in the action', () => {
    const board = {
      ...emptyBoard('board', 'People', false),
      nodes: [{ id: 'node', kind: 'character' as const, x: 0, y: 0, text: 'Samm', link: null, colour: null, image: '' }],
    };
    const editor = open(
      [
        ['scene', 'INT. BAKERY - DAY'], ['character', 'SAMM (O.S.)'], ['dialogue', 'Hi.'], ['action', 'Samm waits.'],
        ['scene', 'EXT. LANE - DAY'], ['character', 'samm'], ['dialogue', 'Bye.'],
      ],
      { boards: [board] },
    );
    const second = listScenes(editor.state.doc)[1]!.id;
    editor.apply(omitScene(editor.state, second));
    editor.apply(rename(editor.state, 'character', 'SAMM', 'Sam'));
    expect(lineTexts(editor.state.doc).slice(1, 4)).toEqual([
      ['character', 'Sam (O.S.)'], ['dialogue', 'Hi.'], ['action', 'Samm waits.'],
    ]);
    expect(settingsOf(editor.state.doc).boards[0]!.nodes[0]!.text).toBe('Sam');
    const omitted = JSON.stringify(editor.state.doc.lastChild!.attrs.lines);
    expect(omitted).toContain('"Sam"');
    expect(omitted).not.toContain('samm');
  });
  test('changes a place in its headings, and keeps INT. and the time', () => {
    const editor = open([['scene', 'int. bakrey - night'], ['scene', 'EXT. LANE - DAY']]);
    expect(editor.apply(rename(editor.state, 'location', 'BAKREY', 'bakery'))).toEqual([
      ['scene', 'int. bakery - night'], ['scene', 'EXT. LANE - DAY'],
    ]);
  });
  test('says when there’s nothing to change', () => {
    expect(rename(open([['character', 'ROSE']]).state, 'character', 'THEO', 'Theo')).toBeNull();
  });
});

describe('fixing what the checks find', () => {
  const fixed = (lines: TestLine[], kind: string, name: string) => {
    const editor = open(lines);
    const found = problem(editor.state.doc, kind);
    return editor.apply(applyFix(editor.state, found, found.fixes.find((fix) => fix.name === name)!));
  };
  test('an empty line', () => {
    expect(fixed([['action', 'Rain.'], ['action', ''], ['action', 'Sun.']], 'layout', 'Take It Out')).toEqual([['action', 'Rain.'], ['action', 'Sun.']]);
  });
  test('a heading with no INT. or time of day', () => {
    expect(fixed([['scene', 'the bakery - day']], 'layout', 'INT.')).toEqual([['scene', 'INT. the bakery - day']]);
    expect(fixed([['scene', 'INT. BAKERY - DAY'], ['scene', 'EXT. LANE']], 'missing', 'NIGHT')[1]).toEqual(['scene', 'EXT. LANE - NIGHT']);
  });
  test('somebody with nothing to say', () => {
    const lines: TestLine[] = [['character', 'ROSE'], ['action', 'She waits.']];
    expect(fixed(lines, 'layout', 'Add a Dialogue Line')).toEqual([['character', 'ROSE'], ['dialogue', ''], ['action', 'She waits.']]);
    expect(fixed(lines, 'layout', 'Make It Action')[0]).toEqual(['action', 'ROSE']);
  });
  test('a pause with nothing after it keeps its brackets', () => {
    const lines: TestLine[] = [['character', 'ROSE'], ['dialogue', 'One.'], ['parenthetical', '(pause)'], ['action', 'Rain.']];
    expect(fixed(lines, 'layout', 'Make It Action')[2]).toEqual(['action', '(pause)']);
  });
  test('two names for one person', () => {
    const lines: TestLine[] = [['character', 'ROSE'], ['dialogue', 'One.'], ['character', 'ROSE'], ['dialogue', 'Two.'], ['character', 'ROS'], ['dialogue', 'Three.']];
    expect(fixed(lines, 'names', 'Yes, Use ROSE')[4]).toEqual(['character', 'ROSE']);
  });
});

test('ignoring is remembered once, however often you ask', () => {
  const editor = open([['action', 'Rain.']]);
  editor.apply(ignore(editor.state, 'long:action', 'long:action'));
  expect(settingsOf(editor.state.doc).ignored).toContain('long:action');
  expect(ignore(editor.state, 'long:action')).toBeNull();
});

describe('one line from the Inspector', () => {
  test('changing what it is keeps your words', () => {
    const editor = open([['action', 'Rose'], ['action', 'Hello.']]);
    editor.apply(setLine(editor.state, editor.id(0), 'voiceover'));
    expect(lineOf(editor.state.doc.child(0))).toMatchObject({ type: 'character', vo: true });
    expect(editor.apply(setLine(editor.state, editor.id(1), 'parenthetical'))[1]).toEqual(['parenthetical', '(Hello.)']);
  });
  test('sorting it splits a label off, and restoring brings every word back', () => {
    const editor = open([['action', 'Rose: Who left the door open?'], ['action', 'Rain.']]);
    expect(editor.apply(sortLine(editor.state, editor.id(0), 'dialogue')).slice(0, 2)).toEqual([
      ['character', 'Rose'], ['dialogue', 'Who left the door open?'],
    ]);
    expect(editor.apply(restoreOriginal(editor.state))).toEqual([['action', 'Rose: Who left the door open?'], ['action', 'Rain.']]);
  });
  test('saying it’s fine means it isn’t asked about again', () => {
    const editor = open([['action', 'I counted every loaf twice.']]);
    editor.apply(settleLine(editor.state, editor.id(0)));
    expect(lineOf(editor.state.doc.child(0)).original).toMatchObject({ text: 'I counted every loaf twice.' });
  });
});

test('choosing a shot type fills in the shot list and leaves the script’s words alone', () => {
  const editor = open([['scene', 'INT. BAKERY - NIGHT'], ['action', 'Slow pan along the shelves'], ['character', 'ROSE'], ['dialogue', 'Hi.']]);
  const id = editor.id(1);
  expect(editor.apply(markShot(editor.state, id, { size: 'MS' }))[1]).toEqual(['shot', 'Slow pan along the shelves']);
  const shots = () => gatherShots(editor.state.doc, listScenes(editor.state.doc), settingsOf(editor.state.doc).shotList);
  expect(shots()[0]!.cells).toMatchObject({ size: 'MS', movement: 'Slow pan', description: 'Slow pan along the shelves' });
  editor.apply(markShot(editor.state, id, { size: 'CU' }));
  expect(shots()).toHaveLength(1);
  expect(shots()[0]!.cells.size).toBe('CU');
  // Somebody talking is never a shot.
  expect(markShot(editor.state, editor.id(3), { size: 'CU' })).toBeNull();
});
