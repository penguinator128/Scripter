import type { Node } from 'prosemirror-model';
import { describe, expect, test } from 'vitest';
import { addToPlan, newBeat } from '../../src/renderer/editor/plan-commands';
import type { ScriptSnapshot } from '../../src/renderer/editor/script-editor';
import {
  amountOf, type ExportChoices, type ExportPart, exportSource, partNames, plannedFiles, printPart, startingChoices, withPart,
} from '../../src/renderer/export/contents';
import { measureWith } from '../../src/renderer/export/measure';
import { textsOn } from '../../src/shared/print/sheet';
import { blankNode, emptyBoard } from '../../src/shared/script/board';
import { layOut } from '../../src/shared/script/layout';
import { listScenes } from '../../src/shared/script/scenes';
import { newScript, settingsOf } from '../../src/shared/script/schema';
import { emptyTitlePage } from '../../src/shared/script/title-page';
import { blankMark, type Watermark } from '../../src/shared/script/watermark';
import { changed } from '../helpers/change';
import { fonts } from '../helpers/fonts';
import { withNote } from '../helpers/notes';
import { script } from '../helpers/script';

const tools = { ...measureWith(fonts), sizeOf: () => null };
const sourceOf = (doc: Node, board = '') =>
  exportSource('The Long Pier', { doc, scenes: listScenes(doc), settings: settingsOf(doc), layout: layOut(doc) } as ScriptSnapshot, board);

const board = (id: string, name: string, text: string) => ({ ...emptyBoard(id, name), nodes: [{ ...blankNode('n', 'idea', { x: 0, y: 0 }), text }] });
const film = withNote(
  changed(
    script(
      [
        ['scene', 'EXT. PIER - DAWN'], ['action', 'Fog on the water.'], ['shot', 'Wide on the pier.'], ['character', 'MARA'], ['dialogue', 'Is it time?'],
        ['scene', 'INT. TICKET OFFICE - DAY'], ['character', 'OLLIE'], ['dialogue', 'There’s only ever one.'],
      ],
      { titlePage: { ...emptyTitlePage, title: 'The Long Pier', credits: [{ id: 'by', role: 'written', label: '', names: ['Oda Marsh', 'Bram Teller'] }] } },
    ),
    (state) => addToPlan(state, newBeat({ title: 'She misses it' })),
    (state) => state.tr.setDocAttribute('boards', [board('one', 'Ideas', 'A lighthouse'), board('two', '', 'A storm'), emptyBoard('three', 'Empty')]),
  ),
  'Fog on the water',
  { text: 'Real fog?' },
);
const source = sourceOf(film);
const choose = (parts: ExportPart[], more: Partial<ExportChoices> = {}): ExportChoices => ({ ...startingChoices, parts, ...more });
const print = (choices: ExportChoices, from = source) => choices.parts.map((id) => ({ id, printed: printPart(id, from, choices, tools) }));
/** What each file's called and how many pages it has. */
const planned = (choices: ExportChoices, watermark: Watermark | null = null, people: string[] = []) =>
  plannedFiles(print(choices), choices, source, watermark, people).flatMap(({ copies, sheets }) => copies.map(({ name }) => [name, sheets.sheets.length]));

describe('what can be exported', () => {
  test('says how much there is of everything', () => {
    expect(partNames.map((part) => amountOf(part, source, startingChoices))).toEqual([
      // The one of beats fills itself in, and the empty one isn't counted. Only the one you had open is ticked.
      '2 scenes', '1 shot', '1 shot', '2 characters', '2 locations', '2 elements', '1 of 3 boards', '1 beat', '1 note',
    ]);
    expect(amountOf('board', source, choose(['board'], { board: { ...startingChoices.board, boards: source.boards.map(({ id }) => id) } }))).toBe('3 boards');
    // A script can be printed before there's anything in it, and nothing else can.
    const blank = sourceOf(newScript());
    expect(partNames.filter((part) => amountOf(part, blank, startingChoices))).toEqual(['script']);
  });

  test('prints every part, on the script’s paper', () => {
    for (const { id, printed } of print(choose(partNames))) {
      expect(printed.instead, id).toBeNull();
      expect(printed.work!.sheets.length, id).toBeGreaterThan(0);
    }
    const wide = sourceOf(changed(film, (state) => state.tr.setDocAttribute('paper', 'letter')));
    for (const { id, printed } of print(choose(['script', 'characters', 'notes']), wide)) expect(printed.work!.paper.width, id).toBe(612);
  });

  test('says what to do when there’s nothing to show', () => {
    const { script, characters, storyboard, board, notes } = startingChoices;
    const instead = (choices: ExportChoices) => print(choices)[0]!.printed.instead;
    expect(instead(choose(['script'], { script: { ...script, which: 'scenes' } }))).toBe('Choose at least one scene to see it here.');
    expect(instead(choose(['characters'], { characters: { ...characters, without: ['MARA', 'OLLIE'] } }))).toContain('at least one character');
    expect(instead(choose(['storyboard'], { storyboard: { ...storyboard, isOnlyPictures: true } }))).toBe('None of your shots have a picture yet.');
    expect(instead(choose(['board'], { board: { ...board, boards: [] } }))).toContain('at least one board');
    expect(instead(choose(['notes'], { notes: { ...notes, hasStickies: false } }))).toBe('There aren’t any notes of these kinds.');
  });

  test('prints the board you had open, or the ones you choose', () => {
    const words = (choices: ExportChoices, inFront = '') => textsOn(print(choices, sourceOf(film, inFront))[0]!.printed.work!.sheets);
    expect(words(choose(['board']))).toContain('A lighthouse');
    expect(words(choose(['board']), 'two')).toContain('A storm');
    // An empty one can't be printed, so it's the first one that can.
    expect(words(choose(['board']), 'three')).toContain('A lighthouse');
    const both = words(choose(['board'], { board: { ...startingChoices.board, boards: ['one', 'two'] } }));
    expect(both).toMatch(/A lighthouse[^]*A storm/);
  });
});

describe('the files it makes', () => {
  test('is one PDF of everything, or one for each part', () => {
    expect(planned(choose(['script']))).toEqual([[undefined, 2]]);
    expect(planned(choose(['script', 'shots', 'notes']))).toEqual([[undefined, 4]]);
    expect(planned(choose(['shots', 'notes']))).toEqual([['Shot List and Notes', 2]]);
    expect(planned(choose(['shots', 'storyboard', 'outline', 'notes']))).toEqual([['Paperwork', 4]]);
    expect(planned(choose(['script', 'shots', 'board'], { isSeparate: true }))).toEqual([[undefined, 2], ['Shot List', 1], ['Ideas', 1]]);
    const { script, elements, board } = startingChoices;
    expect(planned(choose(['script'], { script: { ...script, which: 'character', character: 'OLLIE' } }))).toEqual([['OLLIE', 2]]);
    expect(planned(choose(['elements'], { elements: { ...elements, what: 'breakdown' } }))).toEqual([['Breakdown Sheets', 2]]);
    expect(planned(choose(['board'], { board: { ...board, boards: ['one', 'two'] } }))[0]![0]).toBe('Node Board');
    // Nothing's made for a part with nothing to print.
    expect(planned(choose(['script', 'characters'], { characters: { ...startingChoices.characters, without: ['MARA', 'OLLIE'] } }))).toEqual([[undefined, 2]]);
  });

  test('has the title and whoever wrote it in the details', () => {
    const details = (choices: ExportChoices) => plannedFiles(print(choices), choices, source, null, []).map(({ title, author }) => [title, author]);
    expect(details(choose(['script', 'shots'], { isSeparate: true }))).toEqual([['The Long Pier', 'Oda Marsh and Bram Teller'], ['The Long Pier - Shot List', '']]);
  });

  test('a copy for each person only has to be made of what their name’s on', () => {
    const people = ['Ana', 'Sam'];
    const both = choose(['script', 'shots'], { isSeparate: true });
    expect(planned(both, null, people)).toEqual([['Ana', 2], ['Sam', 2], ['Shot List', 1]]);
    expect(planned(both, { ...blankMark, onOthers: true }, people)).toEqual([['Ana', 2], ['Sam', 2], ['Shot List - Ana', 1], ['Shot List - Sam', 1]]);
    expect(planned({ ...both, isSeparate: false }, null, people)).toEqual([['Ana', 3], ['Sam', 3]]);
    // Each one says whose it is, under your own words.
    const mark = { ...blankMark, lines: [{ ...blankMark.lines[0]!, text: 'SAMPLE' }] };
    const [file] = plannedFiles(print(both), both, source, mark, people);
    expect(file!.copies.map(({ design }) => design!.lines.map(({ text }) => text))).toEqual([['SAMPLE', 'Ana'], ['SAMPLE', 'Sam']]);
  });

  test('opens ready for one part, or just as you left it', () => {
    const last = choose(['script', 'shots']);
    expect(withPart(last, 'shots')).toBe(last);
    expect(withPart(last, 'board').parts).toEqual(['board']);
  });
});
