import { type DecorationSet } from 'prosemirror-view';
import { expect, test } from 'vitest';
import { changeSceneInfo } from '../../src/renderer/editor/scene-commands';
import { followed, setFollowed } from '../../src/renderer/editor/plugins/follow';
import { TestEditor } from '../helpers/editor';

const plugin = followed();
/** The start of every line that's faded. */
const faded = ({ state, doc }: TestEditor) =>
  (plugin.props.decorations!.call(plugin, state) as DecorationSet).find().map(({ from }) => doc.nodeAt(from)!.textContent);

test('following a storyline fades the scenes that aren’t in it, but never the one you’re in', () => {
  const editor = new TestEditor(
    [['action', 'Before it all.'], ['scene', 'INT. SHED'], ['action', 'Dust.'], ['scene', 'EXT. LANE'], ['action', 'Mud.'], ['scene', 'INT. BARN'], ['action', 'Hay.']],
    { storylines: [{ id: 's', name: 'The dog', colour: 'teal' }] },
    plugin,
  );
  const lane = editor.id(3);
  editor.apply(changeSceneInfo(editor.state, lane, { storylines: ['s'] }));
  expect(faded(editor)).toEqual([]);

  editor.clickIn('Mud');
  editor.state = editor.state.apply(setFollowed(editor.state, 's'));
  // Anything before the first scene isn't in one, so it stays.
  expect(faded(editor)).toEqual(['INT. SHED', 'Dust.', 'INT. BARN', 'Hay.']);
  editor.clickIn('Hay');
  expect(faded(editor)).toEqual(['INT. SHED', 'Dust.']);

  // Typing keeps everything in its place, and a new scene is faded once you leave it.
  editor.apply(editor.state.tr.insertText('Dry ', editor.state.selection.from - 1));
  expect(faded(editor)).toEqual(['INT. SHED', 'Dust.']);
  editor.apply(changeSceneInfo(editor.state, editor.id(5), { storylines: ['s'] }));
  editor.clickIn('Dust');
  expect(faded(editor)).toEqual([]);
  editor.apply(changeSceneInfo(editor.state, lane, { storylines: [] }));
  expect(faded(editor)).toEqual(['EXT. LANE', 'Mud.']);

  editor.state = editor.state.apply(setFollowed(editor.state, null));
  expect(faded(editor)).toEqual([]);
});
