import type { Node } from 'prosemirror-model';
import { describe, expect, test } from 'vitest';
import { bringBack, bringBackScene, moveBack } from '../../src/renderer/editor/compare-commands';
import { type ComparedRow, type ComparedScene, compareScripts } from '../../src/shared/script/compare';
import { bringBackable, entriesOf, placesOf } from '../../src/shared/script/compare-view';
import { listScenes } from '../../src/shared/script/scenes';
import { schema, type ScriptSettings } from '../../src/shared/script/schema';
import { TestEditor } from '../helpers/editor';
import { lineTexts, script, type TestLine } from '../helpers/script';

/** An older draft, and one that was made from it, so lines with the same words keep their IDs. */
function drafts(before: TestLine[], after: TestLine[], settings: Partial<ScriptSettings> = {}) {
  const older = script(before, settings);
  const ids = new Map<string, string[]>();
  older.descendants((node) => {
    if (node.type.name === 'line') ids.set(node.textContent, [...(ids.get(node.textContent) ?? []), node.attrs.id as string]);
  });
  const editor = new TestEditor([], settings);
  const same = (node: Node): Node => {
    if (node.isText) return node;
    const id = node.type.name === 'line' ? ids.get(node.textContent)?.shift() : undefined;
    return node.type.create({ ...node.attrs, ...(id && { id }) }, node.children.map(same), node.marks);
  };
  const newer = same(script(after, settings));
  editor.state = editor.state.apply(editor.state.tr.replaceWith(0, editor.doc.content.size, newer.content));
  return { older, editor, comparison: compareScripts(older, editor.doc) };
}

const words = (rows: ComparedRow[]) => rows.map(({ line }) => line.text);
/** What can be brought back, as the words in each lot. */
const offered = (scenes: ComparedScene[]) => scenes.flatMap((scene) => [...bringBackable(scene).values()].map(words));
/** Brings back whatever starts with these words. */
function bring({ older, editor, comparison }: ReturnType<typeof drafts>, text: string): void {
  const scene = comparison.scenes.find((one) => one.rows.some((row) => row.kind === 'removed' && row.line.text === text))!;
  const row = scene.rows.find(({ kind, line }) => kind === 'removed' && line.text === text)!;
  editor.apply(bringBack(editor.state, older, scene.rows, bringBackable(scene).get(row)!));
}

const kitchen: TestLine[] = [
  ['scene', 'INT. KITCHEN - DAY'],
  ['action', 'The kettle screams.'],
  ['character', 'NELL'],
  ['parenthetical', '(over it)'],
  ['dialogue', 'Somebody get that!'],
  ['action', 'Nobody does.'],
];
const porch: TestLine[] = [
  ['scene', 'EXT. PORCH - DAY'],
  ['action', 'A bike lies on its side.'],
];
const shed: TestLine[] = [
  ['scene', 'INT. SHED - NIGHT'],
  ['action', 'One bulb swings.'],
  ['character', 'ABEL'],
  ['dialogue', 'You found it.'],
];

test('each change has a place in both drafts, even when it’s only in one of them', () => {
  const { older, editor, comparison } = drafts([...kitchen, ...porch, ...shed], [
    ...shed,
    ...kitchen.with(1, ['action', 'The kettle sings.']).slice(0, 5),
    ['action', 'NELL turns it off herself.'],
  ]);
  const text = (doc: Node, id: string) => {
    let found = '';
    doc.descendants((node) => void (node.attrs.id === id && (found = node.textContent)));
    return found;
  };
  const places = Array.from({ length: comparison.changes }, (_, change) => {
    const { older: before, newer: after } = placesOf(comparison, change);
    return [before.map((id) => text(older, id)), after.map((id) => text(editor.doc, id))];
  });
  expect(places).toEqual([
    // The shed's the scene that moved, because it's shorter.
    [['INT. SHED - NIGHT'], ['INT. SHED - NIGHT']],
    [['The kettle screams.'], ['The kettle sings.']],
    [['Nobody does.'], ['NELL turns it off herself.']],
    // The porch is gone, so it's just after the last thing they share.
    [['EXT. PORCH - DAY', 'A bike lies on its side.'], ['NELL turns it off herself.']],
  ]);
});

describe('what to show', () => {
  const lines = (count: number): TestLine[] => Array.from({ length: count }, (_, index) => ['action', `Step ${index + 1}.`]);
  const show = ({ comparison }: ReturnType<typeof drafts>, isEverything = false) =>
    entriesOf(comparison, isEverything).map((entry) =>
      entry.kind === 'fold' ? `… ${entry.label}` : entry.kind === 'scene' ? `# ${entry.scene.kind}` : `${{ same: ' ', added: '+', removed: '-' }[entry.row.kind]} ${entry.row.line.text}`,
    );

  test('a change has the lines around it, and the rest folds away', () => {
    const before: TestLine[] = [['scene', 'EXT. STAIRS - DAY'], ...lines(12)];
    const found = drafts(before, before.with(7, ['action', 'He trips on seven.']));
    expect(show(found)).toEqual([
      '  EXT. STAIRS - DAY',
      '… 4 lines the same',
      '  Step 5.',
      '  Step 6.',
      '- Step 7.',
      '+ He trips on seven.',
      '  Step 8.',
      '  Step 9.',
      '… 3 lines the same',
    ]);
    expect(show(found, true)).toHaveLength(14);
  });

  test('somebody’s name stays with what they say', () => {
    const talk: TestLine[] = [...lines(6), ['character', 'NELL'], ['dialogue', 'One.'], ['parenthetical', '(beat)'], ['dialogue', 'Two.'], ['parenthetical', '(beat)'], ['dialogue', 'Three.']];
    const found = drafts(talk, talk.with(-1, ['dialogue', 'Three and a half.']));
    expect(show(found)).toEqual(['… 6 lines the same', '  NELL', '  One.', '  (beat)', '  Two.', '  (beat)', '- Three.', '+ Three and a half.']);
  });

  test('whole scenes that are the same are counted as scenes', () => {
    const hall: TestLine[] = [['scene', 'INT. HALL - DAY'], ['action', 'Coats.']];
    const found = drafts([...kitchen, ...porch, ...shed, ...hall], [...kitchen, ...porch, ...shed]);
    expect(show(found)).toEqual(['… Scenes 1 to 3 are the same', '# removed', '- INT. HALL - DAY', '- Coats.']);
    const after = drafts([...kitchen, ...shed], [...kitchen, ...shed.slice(0, 3), ['dialogue', 'You lost it.']]);
    expect(show(after)[0]).toBe('… Scene 1 is the same');
    // The end of one scene and all of the next.
    const longer = drafts([...lines(1), ...kitchen, ...porch], [...lines(1), ['scene', 'INT. PANTRY - DAY'], ...kitchen.slice(1), ...porch]);
    expect(show(longer).at(-1)).toBe('… 3 lines and scene 2 are the same');
    const last = drafts([...kitchen, ...porch, ...shed], [...kitchen, ...porch, ...shed.slice(0, 3), ['dialogue', 'You lost it.']]);
    expect(show(last)[0]).toBe('… Scenes 1 and 2 are the same');
  });

  test('two that are the same have one fold and nothing else', () => {
    expect(show(drafts(kitchen, kitchen))).toEqual(['… Scene 1 is the same']);
  });
});

describe('bringing things back', () => {
  test('the old words of a line, keeping its place and its ID', () => {
    const found = drafts(kitchen, kitchen.with(1, ['action', 'The kettle hums a tune.']));
    expect(offered(found.comparison.scenes)).toEqual([['The kettle screams.']]);
    const id = found.editor.id(1);
    bring(found, 'The kettle screams.');
    expect(lineTexts(found.editor.doc)).toEqual(lineTexts(found.older));
    expect(found.editor.id(1)).toBe(id);
  });

  test('everything somebody said comes back together, where it was', () => {
    const found = drafts(kitchen, [...kitchen.slice(0, 2), kitchen[5]!]);
    expect(offered(found.comparison.scenes)).toEqual([['NELL', '(over it)', 'Somebody get that!']]);
    bring(found, 'NELL');
    expect(lineTexts(found.editor.doc)).toEqual(lineTexts(found.older));
    expect(compareScripts(found.older, found.editor.doc).changes).toBe(0);
  });

  test('a line that’s now something else goes back to what it was', () => {
    const found = drafts(kitchen, kitchen.with(5, ['shot', 'Nobody does.']));
    bring(found, 'Nobody does.');
    expect(lineTexts(found.editor.doc).at(-1)).toEqual(['action', 'Nobody does.']);
  });

  test('two people talking at once come back as a pair, and one half comes back to its own half', () => {
    const left: TestLine[] = [['character', 'NELL'], ['dialogue', 'Out!']];
    const right: TestLine[] = [['character', 'ABEL'], ['dialogue', 'Never!'], ['dialogue', 'Not today.']];
    const both: TestLine[] = [...porch, { left, right }, ['action', 'The bike wins.']];
    const gone = drafts(both, [...porch, ['action', 'The bike wins.']]);
    expect(offered(gone.comparison.scenes)).toEqual([['NELL', 'Out!', 'ABEL', 'Never!', 'Not today.']]);
    bring(gone, 'NELL');
    expect(gone.editor.doc.child(2).type.name).toBe('dual');
    expect(lineTexts(gone.editor.doc)).toEqual(lineTexts(gone.older));

    const shorter = drafts(both, [...porch, { left, right: right.slice(0, 2) }, ['action', 'The bike wins.']]);
    bring(shorter, 'Not today.');
    expect(shorter.editor.doc.child(2).child(1).textContent).toBe('ABELNever!Not today.');
    expect(lineTexts(shorter.editor.doc)).toEqual(lineTexts(shorter.older));
  });

  test('a scene that was taken out, in the same place', () => {
    for (const after of [[...porch, ...shed], [...kitchen, ...shed], [...kitchen, ...porch]]) {
      const found = drafts([...kitchen, ...porch, ...shed], after);
      const scene = found.comparison.scenes.find(({ kind }) => kind === 'removed')!;
      // Its own button brings all of it back, so its lines don't have one each.
      expect(bringBackable(scene).size).toBe(0);
      found.editor.apply(bringBackScene(found.editor.state, found.older, found.comparison, scene));
      expect(lineTexts(found.editor.doc)).toEqual(lineTexts(found.older));
      expect(listScenes(found.editor.doc).map(({ id }) => id)).toEqual(listScenes(found.older).map(({ id }) => id));
    }
  });

  test('a scene that moved goes back to where it was', () => {
    const orders = [[porch, shed, kitchen], [shed, kitchen, porch], [kitchen, shed, porch]];
    for (const order of orders) {
      const found = drafts([...kitchen, ...porch, ...shed], order.flat());
      const left = found.comparison.scenes.filter(({ kind }) => kind === 'left');
      expect(left).toHaveLength(1);
      found.editor.apply(moveBack(found.editor.state, found.comparison, left[0]!));
      expect(lineTexts(found.editor.doc)).toEqual(lineTexts(found.older));
    }
  });

  test('something that’s been written since doesn’t get in the way', () => {
    const found = drafts(kitchen, [...kitchen.slice(0, 2), kitchen[5]!]);
    const { state } = found.editor;
    // The line it came after has gone, so it goes just before the one that came next.
    const [, action] = found.editor.doc.content.content;
    const from = found.editor.doc.child(0).nodeSize;
    found.editor.state = state.apply(state.tr.delete(from, from + action!.nodeSize));
    bring(found, 'NELL');
    expect(lineTexts(found.editor.doc).map(([, text]) => text)).toEqual(['INT. KITCHEN - DAY', 'NELL', '(over it)', 'Somebody get that!', 'Nobody does.']);
    // With neither there, nothing's guessed.
    const scene = found.comparison.scenes[0]!;
    const [unit] = bringBackable(scene).values();
    expect(bringBack(new TestEditor([['action', 'All new.']]).state, found.older, scene.rows, unit!)).toBeNull();
  });

  test('links to things this film hasn’t got are left behind, and an ID that’s in use isn’t used twice', () => {
    const tone = schema.marks.tone.create({ id: 't1', above: 'Loud', below: '' });
    const item = schema.marks.item.create({ id: 'lost' });
    const shot = schema.marks.shot.create({ id: 'nowhere' });
    const { doc } = new TestEditor([['scene', 'INT. BARN - DAY'], ['dialogue', 'A lantern waits.']], { revisions: [{ id: 'blue', name: 'Blue', date: '', colour: 'blue' }] });
    const marked = schema.text('A lantern waits.', [tone, item, shot]);
    const old = doc.child(1).type.create({ ...doc.child(1).attrs, revision: 'blue' }, marked);
    const older = schema.nodes.doc.create(doc.attrs, [doc.child(0), old]);

    // The same line, without its words. The tone and the revision aren't in this one.
    const editor = new TestEditor([]);
    editor.state = editor.state.apply(editor.state.tr.replaceWith(0, editor.doc.content.size, [doc.child(0)]));
    const comparison = compareScripts(older, editor.doc);
    const scene = comparison.scenes[0]!;
    editor.apply(bringBack(editor.state, older, scene.rows, [...bringBackable(scene).values()][0]!));
    const back = editor.doc.child(1);
    expect(back.attrs).toMatchObject({ id: old.attrs.id, revision: null });
    expect(back.firstChild!.marks.map(({ type, attrs }) => [type.name, attrs.id])).toEqual([['tone', 't1']]);

    // Now its ID and its tone are both in use, so bringing it back again makes new ones.
    editor.apply(bringBack(editor.state, older, scene.rows, [...bringBackable(scene).values()][0]!));
    const [, one, other] = editor.doc.content.content;
    expect([one!.textContent, other!.textContent]).toEqual(['A lantern waits.', 'A lantern waits.']);
    expect(one!.attrs.id).not.toBe(other!.attrs.id);
    expect(one!.firstChild!.marks[0]!.attrs).not.toEqual(other!.firstChild!.marks[0]!.attrs);
  });
});
