import { EditorState } from 'prosemirror-state';
import { expect, test } from 'vitest';
import { markRevisions } from '../../src/renderer/editor/plugins/revisions';
import { permanentIds } from '../../src/renderer/editor/plugins/ids';
import { moveScene, removeRevision } from '../../src/renderer/editor/scene-commands';
import { listScenes } from '../../src/shared/script/scenes';
import { lineOf } from '../../src/shared/script/schema';
import { textsOn } from '../../src/shared/print/sheet';
import { makeSheets } from '../../src/shared/script/sheets';
import { script } from '../helpers/script';

const blue = { id: 'r1', name: 'Blue Revision', colour: 'blue' as const, date: '1 May' };
const start = (markChanges = true) =>
  EditorState.create({
    doc: script([['scene', 'INT. A - DAY'], ['action', 'One.'], ['scene', 'INT. B - DAY'], ['action', 'Two.']], {
      revisions: [blue],
      markChanges,
    }),
    plugins: [permanentIds(), markRevisions()],
  });
const marked = (state: EditorState) => {
  const lines: string[] = [];
  state.doc.forEach((line) => void (lineOf(line).revision && lines.push(line.textContent)));
  return lines;
};

test('marks only the lines you change, and only while it’s on', () => {
  let state = start();
  state = state.apply(state.tr.insertText('X', 16));
  expect(marked(state)).toEqual(['OXne.']);
  const off = start(false);
  expect(marked(off.apply(off.tr.insertText('X', 16)))).toEqual([]);
});

test('moving a scene isn’t a change to its words, and a deleted line marks the next one', () => {
  let state = start();
  const [first, second] = listScenes(state.doc);
  state = state.apply(moveScene(state, second!.id, first!.id)!);
  expect(marked(state)).toEqual([]);
  state = start();
  state = state.apply(state.tr.delete(listScenes(state.doc)[1]!.from - state.doc.child(1).nodeSize, listScenes(state.doc)[1]!.from));
  expect(marked(state)).toEqual(['INT. B - DAY']);
});

test('changed pages print in the revision colour with stars, and removing it clears them', () => {
  let state = start();
  state = state.apply(state.tr.insertText('X', 16));
  const { sheets } = makeSheets(state.doc, { titlePage: false, sceneIds: null });
  expect(sheets[0]!.colour).toBe('blue');
  expect(textsOn(sheets)).toContain('*');
  expect(textsOn(sheets)).toContain('Blue Revision 1 May');
  state = state.apply(removeRevision(state, 'r1'));
  expect(marked(state)).toEqual([]);
  expect(makeSheets(state.doc, { titlePage: false, sceneIds: null }).sheets[0]!.colour).toBeUndefined();
});
