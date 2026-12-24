import { describe, expect, test } from 'vitest';
import { exportScript, importScript } from '../../src/shared/convert';
import { type ComparedScene, compareScripts, likeness } from '../../src/shared/script/compare';
import { lineOf, newLine, schema, settingsOf } from '../../src/shared/script/schema';
import { script, type TestLine } from '../helpers/script';

/** The same script with IDs of its own, the way one from another app comes in. */
const fromElsewhere = (lines: TestLine[]) => script(lines);
/** Another draft of a script: it keeps every line's ID, unless a line's new. */
function draft(before: ReturnType<typeof script>, change: (texts: [string, string][]) => [string, string][]) {
  const ids = new Map<string, string[]>();
  const lines: [string, string][] = [];
  before.forEach((line) => {
    const { id, type } = lineOf(line);
    lines.push([type, line.textContent]);
    ids.set(line.textContent, [...(ids.get(line.textContent) ?? []), id]);
  });
  const after = script(change(lines) as TestLine[]);
  const nodes = after.content.content.map((line) => {
    const id = ids.get(line.textContent)?.shift();
    return id ? line.type.create({ ...line.attrs, id }, line.content) : line;
  });
  return schema.nodes.doc.create(after.attrs, nodes);
}

/** What it looks like to read: − for what's gone, + for what's new, and the words that changed in [brackets]. */
function show({ kind, older, newer, rows }: ComparedScene): string[] {
  const sign = { same: ' ', added: '+', removed: '-' };
  const head = `${kind}: ${newer?.heading ?? older?.heading ?? 'start'}`;
  return [head, ...rows.map((row) => `${sign[row.kind]} ${row.pieces.map(({ text, isChanged }) => (isChanged ? `[${text}]` : text)).join('')}`)];
}
const shown = (older: ReturnType<typeof script>, newer: ReturnType<typeof script>) => compareScripts(older, newer).scenes.map(show);

const first: TestLine[] = [
  ['scene', 'INT. LAUNDRY - NIGHT'],
  ['action', 'A machine rattles against the wall.'],
  ['character', 'PRIYA'],
  ['dialogue', 'That one always eats the coins.'],
  ['character', 'OTIS'],
  ['dialogue', 'Then why do you keep using it?'],
  ['scene', 'EXT. STREET - NIGHT'],
  ['action', 'Rain runs down the gutters and under a parked van.'],
  ['scene', 'INT. BUS - NIGHT'],
  ['action', 'Otis counts the stops on his fingers.'],
  ['character', 'OTIS'],
  ['dialogue', 'Seven more until the bridge.'],
];

describe('two drafts of a script', () => {
  test('the same script has nothing different in it', () => {
    const doc = script(first);
    const { scenes, changes, lines, moved } = compareScripts(doc, doc);
    expect(scenes.map(({ kind }) => kind)).toEqual(['same', 'same', 'same']);
    expect({ changes, lines, moved }).toEqual({ changes: 0, lines: { added: 0, removed: 0, changed: 0 }, moved: 0 });
  });

  test('new lines, lines that are gone, and the words that changed in the rest', () => {
    const before = script(first);
    const after = draft(before, (lines) => [
      ...lines.slice(0, 3),
      ['dialogue', 'That one always eats the last coins.'],
      ['action', 'She kicks it.'],
      ...lines.slice(4, 6),
      lines[6]!,
      ...lines.slice(8),
    ]);
    const { scenes, lines, changes } = compareScripts(before, after);
    expect(scenes.map(show)).toEqual([
      [
        'changed: INT. LAUNDRY - NIGHT',
        '  INT. LAUNDRY - NIGHT',
        '  A machine rattles against the wall.',
        '  PRIYA',
        '- That one always eats the coins.',
        '+ That one always eats the [last] coins.',
        '+ She kicks it.',
        '  OTIS',
        '  Then why do you keep using it?',
      ],
      ['changed: EXT. STREET - NIGHT', '  EXT. STREET - NIGHT', '- Rain runs down the gutters and under a parked van.'],
      ['same: INT. BUS - NIGHT', '  INT. BUS - NIGHT', '  Otis counts the stops on his fingers.', '  OTIS', '  Seven more until the bridge.'],
    ]);
    expect(lines).toEqual({ added: 1, removed: 1, changed: 1 });
    // What's changed together is one change to go through.
    expect(changes).toBe(2);
    expect(scenes[0]!.rows.map(({ change }) => change)).toEqual([null, null, null, 0, 0, 0, null, null]);
  });

  test('scenes that are new or gone, where they belong', () => {
    const before = script(first);
    const after = draft(before, (lines) => [
      ...lines.slice(0, 6),
      ['scene', 'INT. KITCHEN - LATER'],
      ['action', 'A kettle screams.'],
      ...lines.slice(8),
    ]);
    expect(shown(before, after)).toEqual([
      expect.arrayContaining(['same: INT. LAUNDRY - NIGHT']),
      ['removed: EXT. STREET - NIGHT', '- EXT. STREET - NIGHT', '- Rain runs down the gutters and under a parked van.'],
      ['added: INT. KITCHEN - LATER', '+ INT. KITCHEN - LATER', '+ A kettle screams.'],
      expect.arrayContaining(['same: INT. BUS - NIGHT']),
    ]);
  });

  test('a scene that’s moved is shown as moved, not gone and new again', () => {
    const before = script(first);
    const after = draft(before, (lines) => [...lines.slice(6, 8), ...lines.slice(0, 6), ...lines.slice(8, 11), ['dialogue', 'Six more until the bridge.']]);
    const result = compareScripts(before, after);
    expect(result.moved).toBe(1);
    expect(result.scenes.map(show)).toEqual([
      ['moved: EXT. STREET - NIGHT', '  EXT. STREET - NIGHT', '  Rain runs down the gutters and under a parked van.'],
      expect.arrayContaining(['same: INT. LAUNDRY - NIGHT']),
      ['left: EXT. STREET - NIGHT'],
      expect.arrayContaining(['changed: INT. BUS - NIGHT', '- [Seven] more until the bridge.', '+ [Six] more until the bridge.']),
    ]);
    expect(result.changes).toBe(2);
  });

  test('changing what a line is counts, and so does its style', () => {
    const before = script([['scene', 'INT. HALL'], ['action', 'Footsteps upstairs.'], ['action', 'She runs.']]);
    const [heading, steps, runs] = before.content.content;
    const { bold } = schema.marks;
    const after = schema.nodes.doc.create(before.attrs, [
      heading!,
      steps!.type.create({ ...steps!.attrs, type: 'audio' }, steps!.content),
      runs!.type.create(runs!.attrs, [schema.text('She '), schema.text('runs', [bold!.create()]), schema.text('.')]),
    ]);
    const [scene] = compareScripts(before, after).scenes;
    expect(show(scene!).slice(2)).toEqual(['- Footsteps upstairs.', '+ Footsteps upstairs.', '- She [runs].', '+ She [runs].']);
    expect(scene!.rows[1]!.line.type).toBe('action');
    expect(scene!.rows[2]!.line.type).toBe('audio');
  });

  test('a renamed character, and somebody else’s line under the same name', () => {
    const before = script([['scene', 'INT. HALL'], ['character', 'SAM'], ['dialogue', 'Who left the gate open?'], ['character', 'LEE'], ['dialogue', 'Not me.']]);
    const after = script([
      ['scene', 'INT. HALL'], ['character', 'SAMIRA'], ['dialogue', 'Who left the gate open?'],
      ['character', 'JO'], ['dialogue', 'The wind did it.'], ['character', 'LEE'], ['dialogue', 'Not me.'],
    ]);
    expect(shown(before, after)[0]!.slice(1)).toEqual([
      '  INT. HALL', '- [SAM]', '+ [SAMIRA]', '  Who left the gate open?', '+ JO', '+ The wind did it.', '  LEE', '  Not me.',
    ]);
  });

  test('two that swapped names aren’t mixed up with each other', () => {
    const before = script([['scene', 'INT. HALL'], ['character', 'SAM'], ['dialogue', 'Is it still raining out there?'], ['character', 'LEE'], ['dialogue', 'Buckets.']]);
    const after = script([
      ['scene', 'INT. HALL'], ['character', 'LEE'], ['dialogue', 'We should have stayed home, all of us.'],
      ['character', 'SAM'], ['dialogue', 'Is it still raining out there?'],
    ]);
    expect(shown(before, after)[0]!.slice(1)).toEqual([
      '  INT. HALL', '+ LEE', '+ We should have stayed home, all of us.', '  SAM', '  Is it still raining out there?', '- LEE', '- Buckets.',
    ]);
  });

  test('dual dialogue, omitted scenes and lines before the first heading', () => {
    const before = script([['fade', 'FADE IN:'], ['scene', 'INT. HALL'], ['character', 'SAM'], ['dialogue', 'Now?'], ['scene', 'EXT. YARD'], ['action', 'Dust.']]);
    const lines = before.content.content;
    const yard = lines.slice(4);
    const after = schema.nodes.doc.create(before.attrs, [
      ...lines.slice(0, 4),
      schema.nodes.omitted.create({ id: lineOf(yard[0]!).id, lines: yard.map((line) => line.toJSON()) }),
    ]);
    expect(shown(before, after)).toEqual([
      ['same: start', '  FADE IN:'],
      expect.arrayContaining(['same: INT. HALL']),
      ['changed: EXT. YARD', '- EXT. YARD', '- Dust.', '+ OMITTED'],
    ]);
    const { dual, dualSide } = schema.nodes;
    const both = schema.nodes.doc.create(before.attrs, [
      lines[1]!,
      dual.create(null, [
        dualSide.create(null, [lines[2]!, lines[3]!]),
        dualSide.create(null, [newLine('character', 'LEE'), newLine('dialogue', 'Never.')]),
      ]),
    ]);
    const rows = compareScripts(schema.nodes.doc.create(before.attrs, lines.slice(1, 4)), both).scenes[0]!.rows;
    expect(rows.map(({ kind, line }) => [kind, line.half, line.text])).toEqual([
      ['same', null, 'INT. HALL'],
      ['removed', null, 'SAM'], ['added', 'left', 'SAM'],
      ['removed', null, 'Now?'], ['added', 'left', 'Now?'],
      ['added', 'right', 'LEE'], ['added', 'right', 'Never.'],
    ]);
    // Every line says where it is in its own script.
    for (const { line, kind } of rows) if (kind === 'added') expect(lineOf(both.nodeAt(line.pos)!).id).toBe(line.id);
  });

  test('a tone note that changes is a change to its line', () => {
    const tone = (above: string) => schema.marks.tone.create({ id: 't1', above, below: '' });
    const doc = (above: string) => {
      const [heading, cue, words] = script([['scene', 'INT. HALL'], ['character', 'SAM'], ['dialogue', 'Fine.']]).content.content;
      return schema.nodes.doc.create(null, [heading!, cue!, words!.type.create({ ...words!.attrs, id: 'w' }, schema.text('Fine.', [tone(above)]))]);
    };
    const rows = compareScripts(doc('flat'), doc('warmer')).scenes[0]!.rows;
    expect(rows.slice(2).map(({ kind, line }) => [kind, line.tones])).toEqual([['removed', ['flat']], ['added', ['warmer']]]);
  });
});

describe('scripts from different apps', () => {
  test('are matched by what they say, whatever happened to their quotes, dashes and IDs', () => {
    const before = script([...first, ['action', 'It’s late — “too late” for the last bus…']]);
    const after = fromElsewhere([
      ...first.slice(8), ['action', 'It\'s late -- "too late" for the last bus...'],
      ...first.slice(0, 5), ['dialogue', 'Then why do you even use it?'],
      ...first.slice(6, 8),
    ]);
    const { scenes, moved, lines } = compareScripts(before, after);
    expect(scenes.map(({ kind, newer }) => [kind, newer?.heading])).toEqual([
      ['moved', 'INT. BUS - NIGHT'],
      ['changed', 'INT. LAUNDRY - NIGHT'],
      ['same', 'EXT. STREET - NIGHT'],
      ['left', 'INT. BUS - NIGHT'],
    ]);
    expect(moved).toBe(1);
    expect(lines).toEqual({ added: 0, removed: 0, changed: 1 });
  });

  test('the same scene written again stays one scene, if its heading does', () => {
    const before = fromElsewhere(first);
    const after = fromElsewhere([...first.slice(0, 7), ['action', 'Dry leaves chase each other along the kerb.'], ...first.slice(8)]);
    expect(compareScripts(before, after).scenes.map(({ kind }) => kind)).toEqual(['same', 'changed', 'same']);
  });

  test('a script that’s been through Final Draft and back has nothing different in it', () => {
    const before = script([...first, ['transition', 'CUT TO:'], ['scene', 'INT. HALL'], ['shot', 'CLOSE ON: THE KEY'], ['voiceover', 'OTIS'], ['dialogue', 'I should have waited.']]);
    const after = importScript(exportScript(before, 'fdx'), 'fdx')!;
    expect(compareScripts(before, after).changes).toBe(0);
  });

  test('how much two scripts have in common says whether they’re the same one', () => {
    const before = script(first);
    const rewritten = fromElsewhere([...first.slice(0, 3), ['dialogue', 'Never trust that machine.'], ...first.slice(4), ['scene', 'EXT. BRIDGE - DAWN'], ['action', 'Fog. The river can only be heard.']]);
    const other = fromElsewhere([['scene', 'EXT. DESERT - DAY'], ['action', 'Nothing moves for a long time.'], ['character', 'OTIS'], ['dialogue', 'I think we turned the wrong way at the lighthouse.']]);
    expect(likeness(before, before)).toBe(1);
    expect(likeness(before, rewritten)).toBeGreaterThan(0.6);
    expect(likeness(before, other)).toBe(0);
    expect(likeness(before, script([['scene', '']]))).toBe(0);
  });
});

test('a long script is compared quickly', () => {
  const lines = (draft: number): TestLine[] =>
    Array.from({ length: 150 }, (_, scene): TestLine[] => [
      ['scene', `INT. ROOM ${scene} - DAY`],
      ...Array.from({ length: 7 }, (_, index): TestLine[] => [
        ['action', `Somebody number ${scene * 7 + index} walks across the room and looks for ${(scene * index) % 13} things.`],
        ['character', index % 2 ? 'OTIS' : 'PRIYA'],
        ['dialogue', `I have counted ${scene + index * 3 + (index === 3 ? draft : 0)} of them since the morning, and nobody believes me.`],
      ]).flat(),
    ]).flat();
  const [before, after] = [script(lines(0)), script(lines(1))];
  expect(settingsOf(before).paper).toBe('a4');
  const start = process.cpuUsage();
  const { lines: counts, scenes } = compareScripts(before, after);
  const { user } = process.cpuUsage(start);
  expect(counts).toEqual({ added: 0, removed: 0, changed: 150 });
  expect(scenes.every(({ kind }) => kind === 'changed')).toBe(true);
  expect(user / 1000).toBeLessThan(3000);
});
