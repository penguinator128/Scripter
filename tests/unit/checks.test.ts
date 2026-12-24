import { readFileSync } from 'node:fs';
import fontkit from '@pdf-lib/fontkit';
import type { Node } from 'prosemirror-model';
import { describe, expect, test } from 'vitest';
import { alwaysKey, type CheckKind, findProblems, onceKey, worthShowing } from '../../src/shared/checks';
import { checkLayout, unprintable } from '../../src/shared/checks/layout';
import { looksAlike } from '../../src/shared/checks/names';
import { type Board, emptyBoard } from '../../src/shared/script/board';
import { listScenes } from '../../src/shared/script/scenes';
import { schema, settingsOf } from '../../src/shared/script/schema';
import type { ShotRow } from '../../src/shared/script/shot-list';
import { newShot } from '../../src/shared/script/shots';
import { script, type TestLine } from '../helpers/script';

const problemsIn = (doc: Node, kind: CheckKind) => findProblems(doc, listScenes(doc)).filter((problem) => problem.kind === kind);
const messages = (lines: TestLine[], kind: CheckKind) => problemsIn(script(lines), kind).map(({ message }) => message);

test('points out layout slips', () => {
  const doc = script([
    ['scene', 'THE PARK'],
    ['character', 'SAM'], ['action', 'Nothing.'],
    ['dialogue', 'Who said this?'],
    ['character', 'ALEX'], ['parenthetical', '(beat)'],
    ['action', ''],
    ['action', 'A 🎬 slate.'],
    ['character', 'SAM'], ['note', 'loud'], ['dialogue', 'Fine.'],
    ['action', ''],
  ]);
  expect(checkLayout(doc).map(({ message }) => message)).toEqual([
    'This heading doesn’t start with INT. or EXT.',
    'This character has no dialogue',
    'This Dialogue has no character above it',
    'This parenthetical has no dialogue after it',
    'This Action is empty',
    'Courier Prime can’t print 🎬',
  ]);
});

test('knows exactly which characters the font can print', () => {
  for (const style of ['400Regular', '400Regular_Italic', '700Bold', '700Bold_Italic']) {
    const file = `node_modules/@expo-google-fonts/courier-prime/${style}/CourierPrime_${style}.ttf`;
    const font = fontkit.create(readFileSync(file));
    for (let code = 0x20; code < 0x1f000; code++) {
      if (code >= 0xd800 && code < 0xe000) continue;
      const character = String.fromCodePoint(code);
      if (unprintable(character).length === 0) expect(font.hasGlyphForCodePoint(code)).toBe(true);
    }
  }
});

describe('missing details', () => {
  test('a speech with nobody’s name on it', () => {
    const lines: TestLine[] = [['voiceover', ''], ['dialogue', 'The bell never rang again.'], ['character', ''], ['dialogue', 'Hello?']];
    expect(messages(lines, 'missing')).toEqual(['Whose voiceover is this?', 'Who’s speaking here?']);
    // It's waiting for a name, so it isn't a layout slip as well.
    expect(messages(lines, 'layout')).toEqual([]);
  });
  test('a heading that doesn’t say where or when', () => {
    expect(messages([['scene', 'INT.'], ['scene', 'INT. BAKERY - NIGHT'], ['scene', 'EXT. LANE']], 'missing')).toEqual([
      'This heading doesn’t say where it is',
      'This heading doesn’t say what time it is',
    ]);
  });
  test('no time of day is fine when none of your headings have one', () => {
    expect(messages([['scene', 'INT. BAKERY'], ['scene', 'EXT. LANE']], 'missing')).toEqual([]);
  });
});

describe('names that look alike', () => {
  test.each([
    ['SAM', 'SAMM', 1],
    ['ROSE', 'ROES', 1],
    ['ANNA', 'ANA', 6],
    ['HARTLEY', 'HARTELY', 2],
    ['SAM', 'SAM LEE', 3],
    ['MR. FINCH', 'MR FINCH', 9],
  ])('asks about %s and %s', (a, b, uses) => expect(looksAlike(a, b, uses, true)).toBe(true));
  test.each([
    ['SAM', 'ALEX', 1],
    ['GUARD 1', 'GUARD 2', 1],
    ['WOMAN A', 'WOMAN B', 1],
    ['MR FINCH', 'MRS FINCH', 4],
    ['TOM', 'TIM', 5],
    ['JO', 'BO', 1],
  ])('leaves %s and %s alone', (a, b, uses) => expect(looksAlike(a, b, uses, true)).toBe(false));

  test('asks once for each pair, and never joins them by itself', () => {
    const doc = script([
      ['character', 'Rose'], ['dialogue', 'One.'], ['character', 'ROSE'], ['dialogue', 'Two.'], ['character', 'ROS'], ['dialogue', 'Three.'],
    ]);
    const [problem, ...others] = problemsIn(doc, 'names');
    expect(others).toEqual([]);
    expect(problem!.message).toBe('Are ROSE and ROS the same person?');
    expect(problem!.fixes.map(({ name }) => name)).toEqual(['Yes, Use ROSE', 'Yes, Use ROS', 'No, They’re Different']);
    // The one it's already asking about isn't mentioned a second time.
    expect(problemsIn(doc, 'once')).toEqual([]);
  });
});

test('points out a character or place used once, but only when others are used more', () => {
  const scenes: TestLine[] = [['scene', 'INT. BAKERY - DAY'], ['character', 'ROSE'], ['dialogue', 'Hi.']];
  expect(messages(scenes, 'once')).toEqual([]);
  const more: TestLine[] = [...scenes, ...scenes, ['scene', 'EXT. LANE - DAY'], ['character', 'THEO'], ['dialogue', 'Hey.']];
  expect(messages(more, 'once')).toEqual(['THEO speaks only once', 'LANE is used only once']);
});

describe('time of day between connected scenes', () => {
  const connected = (headings: string[], direction: 'forward' | 'none' = 'forward') => {
    const doc = script(headings.map((heading) => ['scene', heading]));
    const ids = listScenes(doc).map(({ id }) => id);
    const board: Board = {
      ...emptyBoard('board', 'Plan', false),
      nodes: ids.map((link) => ({ id: `node ${link}`, kind: 'scene', x: 0, y: 0, text: '', link, colour: null, image: '' })),
      links: ids.slice(1).map((id, index) => ({
        id: `link ${id}`, from: `node ${ids[index]}`, to: `node ${id}`, label: '', colour: null, direction,
      })),
    };
    return problemsIn(schema.nodes.doc.create({ boards: [board] }, doc.content), 'time').map(({ message }) => message);
  };
  test('a jump is pointed out', () => {
    expect(connected(['INT. BAKERY - DAY', 'EXT. LANE - NIGHT'])).toEqual(['Scene 1 is DAY, and it leads to scene 2, which is NIGHT']);
    expect(connected(['INT. BAKERY - NIGHT', 'EXT. LANE - MORNING'])).toHaveLength(1);
  });
  test('time passing isn’t', () => {
    expect(connected(['INT. BAKERY - DAY', 'EXT. LANE - AFTERNOON', 'INT. CAR - SUNSET', 'INT. FLAT - NIGHT'])).toEqual([]);
    expect(connected(['INT. BAKERY - NIGHT', 'EXT. LANE - CONTINUOUS', 'INT. FLAT - NIGHT'])).toEqual([]);
    expect(connected(['INT. BAKERY - DAY', 'EXT. LANE'])).toEqual([]);
  });
  test('neither is a connection with no direction', () => {
    expect(connected(['INT. BAKERY - DAY', 'EXT. LANE - NIGHT'], 'none')).toEqual([]);
  });
});

describe('shots and dialogue that aren’t linked to anything', () => {
  const doc = script([
    ['scene', 'INT. BAKERY - DAY'], ['shot', 'Close on the bell'], ['character', 'ROSE'], ['dialogue', 'Good morning.'],
    ['character', 'TOM'], ['parenthetical', '(yawning)'], ['dialogue', 'Is it?'],
    ['scene', 'EXT. LANE - DAY'], ['character', 'ROSE'], ['dialogue', 'Come on, then.'],
  ]);
  const lineAt = (index: number): string => doc.child(index).attrs.id;
  const withShots = (...rows: Partial<ShotRow>[]) => {
    const shotList = { ...settingsOf(doc).shotList, rows: rows.map((row, index) => ({ ...newShot(`own${index}`), ...row })) };
    return problemsIn(schema.nodes.doc.create({ shotList }, doc.content), 'links').map(({ message, line, shot }) => [message, line ?? shot]);
  };
  test('a shot that isn’t placed yet', () => {
    expect(problemsIn(doc, 'links')).toEqual([]);
    expect(withShots({})).toEqual([['Shot 2 isn’t placed in the script yet', 'own0']]);
    expect(withShots({ covers: [lineAt(0)] })).toEqual([]);
  });
  test('a speech without a shot, once you’ve started on its scene', () => {
    expect(withShots({ covers: [lineAt(3)] })).toEqual([['What TOM says here isn’t in a shot yet', lineAt(6)]]);
    expect(withShots({ covers: [lineAt(1), lineAt(5)] })).toEqual([['What TOM says here isn’t in a shot yet', lineAt(6)]]);
    expect(withShots({ covers: [lineAt(1), lineAt(6)] })).toEqual([]);
  });
});

test('long speeches and action get a gentle heads-up', () => {
  expect(messages([['character', 'ROSE'], ['dialogue', 'I counted them all again. '.repeat(20)]], 'long')).toEqual([
    expect.stringMatching(/^ROSE talks for \d+ lines here$/),
  ]);
  expect(messages([['action', 'Flour hangs in the light. '.repeat(20)]], 'long')).toEqual([
    expect.stringMatching(/^This action is \d+ lines long$/),
  ]);
  expect(messages([['character', 'ROSE'], ['dialogue', 'Hello.'], ['action', 'She waits.']], 'long')).toEqual([]);
});

test('anything can be ignored once, ignored always, or turned off', () => {
  const doc = script([['action', ''], ['action', 'Rain.'], ['action', ''], ['action', 'Sun.'], ['character', 'ROSE'], ['action', 'She waits.']]);
  const problems = problemsIn(doc, 'layout');
  const left = (ignored: string[], off: string[] = []) => worthShowing(problems, ignored, off).map(({ subject }) => subject);
  expect(left([])).toEqual(['empty', 'empty', 'silent']);
  expect(left([onceKey(problems[0]!)])).toEqual(['empty', 'silent']);
  expect(left([alwaysKey(problems[0]!)])).toEqual(['silent']);
  expect(left([], ['layout'])).toEqual([]);
});
