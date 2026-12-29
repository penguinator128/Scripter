import type { Node } from 'prosemirror-model';
import type { EditorState } from 'prosemirror-state';
import { describe, expect, test } from 'vitest';
import { changeFields, changeOwn, changePerson, changePlace, connectPeople, labelRelationship } from '../../src/renderer/editor/people-commands';
import { addStoryline, addToPlan, newAct, newBeat } from '../../src/renderer/editor/plan-commands';
import { changeSceneInfo } from '../../src/renderer/editor/scene-commands';
import { changeShots } from '../../src/renderer/editor/shot-commands';
import { measureWith } from '../../src/renderer/export/measure';
import { knownIn } from '../../src/renderer/known';
import { brightness } from '../../src/shared/appearance';
import { emptyDetails } from '../../src/shared/film/details';
import { type BoardChoices, pageStarts, printBoard } from '../../src/shared/print/board';
import { type Paperwork, printPaperwork } from '../../src/shared/print/paperwork';
import { characterProfiles, locationProfiles, type PeopleSource, type ProfileChoices } from '../../src/shared/print/people';
import { margin, type PrintTools } from '../../src/shared/print/printer';
import type { Sheet, Sheets } from '../../src/shared/print/sheet';
import { isColumnEmpty, paperFor, printableColumns, shotList, type ShotSource, storyboard } from '../../src/shared/print/shots';
import { notesList, outline, type StorySource } from '../../src/shared/print/story';
import type { PrintRow } from '../../src/shared/print/table';
import { type Board, type BoardNode, blankNode, emptyBoard, fillBoard } from '../../src/shared/script/board';
import { gatherCast, gatherLocations } from '../../src/shared/script/cast';
import { layOut, papers } from '../../src/shared/script/layout';
import { listScenes } from '../../src/shared/script/scenes';
import { settingsOf } from '../../src/shared/script/schema';
import { columnsIn, type ShotColumn } from '../../src/shared/script/shot-list';
import { changeCells, shotsIn } from '../../src/shared/script/shots';
import { listTones } from '../../src/shared/script/tones';
import { changed } from '../helpers/change';
import { fonts } from '../helpers/fonts';
import { withNote } from '../helpers/notes';
import { script } from '../helpers/script';

const film = 'The Last Ferry';
const { measure } = measureWith(fonts);
const tools: PrintTools = { measure, sizeOf: () => ({ width: 300, height: 200 }) };
const paper = papers.a4;
const wordsOn = (sheet: Sheet) => sheet.texts.map(({ spans }) => spans[0]!.text);
const allWords = ({ sheets }: Sheets) => sheets.flatMap(wordsOn).join(' ').replace(/\s+/g, ' ');

/** Everything the lists are made from, the way the export window finds it. */
function read(doc: Node) {
  const scenes = listScenes(doc);
  const now = { doc, scenes, settings: settingsOf(doc), layout: layOut(doc) };
  return { ...now, known: knownIn(now as Parameters<typeof knownIn>[0]) };
}

const start = script([
  ['scene', 'EXT. PIER - DAWN'], ['action', 'Fog on the water.'], ['shot', 'Wide on the pier.'], ['character', 'MARA'], ['dialogue', 'Is this the six o’clock?'],
  ['scene', 'INT. TICKET OFFICE - DAY'], ['shot', 'Close on the map.'], ['character', 'OLLIE'], ['dialogue', 'There’s only ever one.'], ['shot', 'The kettle.'],
  ['scene', 'EXT. PIER - NIGHT'], ['voiceover', 'KEEPER'], ['dialogue', 'Nobody came.'], ['note', 'Find a real foghorn.'],
]);

describe('the shot list on paper', () => {
  const fill = (cells: Record<string, string>[]) =>
    changed(start, ...cells.map((values, index) => (state: EditorState) => changeShots(state, (list, shots) => changeCells(list, shots, shots[index]!.id, values))));
  const sourceOf = (doc: Node): ShotSource => {
    const { scenes, settings } = read(doc);
    return { film, scenes, shots: shotsIn(doc, scenes), columns: columnsIn(settings.shotList.columns), frameShape: settings.frameShape };
  };
  const tableIn = ({ blocks }: Paperwork) => {
    const [table] = blocks;
    if (table?.kind !== 'table') throw new Error('There isn’t a table.');
    return table;
  };
  const textOf = (cell: PrintRow['cells'][number]) => (typeof cell === 'string' ? cell : 'text' in cell ? cell.text : null);

  const doc = fill([{ size: 'WS', setup: '30 min', time: '15 min', notes: 'Wait for the gulls.' }, { size: 'CU', time: '10 min' }, {}]);

  test('goes by scene, with your columns in your order', () => {
    const table = tableIn(shotList(sourceOf(doc), { columns: ['notes', 'size', 'description'], hasTicks: false }));
    expect(table.columns.map(({ title }) => title)).toEqual(['Shot', 'Description', 'Size', 'Notes']);
    expect(table.groups.map(({ title, detail }) => [title, detail])).toEqual([['1. EXT. PIER - DAWN', '1 shot · 45 min'], ['2. INT. TICKET OFFICE - DAY', '2 shots · 10 min']]);
    expect(table.groups.flatMap(({ rows }) => rows.map(({ cells }) => cells.map(textOf)))).toEqual([
      ['1', 'Wide on the pier.', 'WS', 'Wait for the gulls.'], ['2', 'Close on the map.', 'CU', ''], ['3', 'The kettle.', '', ''],
    ]);
  });
  test('adds up the time, and says nothing when there isn’t any', () => {
    expect(shotList(sourceOf(doc), { columns: [], hasTicks: true }).detail).toBe('The Last Ferry · 3 shots · 55 min');
    expect(shotList(sourceOf(start), { columns: [], hasTicks: true }).detail).toBe('The Last Ferry · 3 shots');
  });
  test('knows which columns have nothing in them', () => {
    const { shots, columns } = sourceOf(doc);
    const empty = printableColumns(columns).filter((column) => column.isShown && isColumnEmpty(shots, column)).map(({ key }) => key);
    expect(empty).toEqual(['angle', 'movement', 'camera', 'dialogue', 'audio']);
  });
  test('turns the page sideways when a table’s too wide, and keeps every word if you’d rather it didn’t', () => {
    const every = (keys: ShotColumn[]) => shotList(sourceOf(doc), { columns: keys, hasTicks: true });
    const all = every(printableColumns(sourceOf(doc).columns).map(({ key }) => key));
    expect(paperFor(every(['description', 'size']), paper, 'auto', measure)).toEqual(paper);
    expect(paperFor(all, paper, 'auto', measure)).toEqual({ width: paper.height, height: paper.width });
    expect(paperFor(all, paper, 'upright', measure)).toEqual(paper);
    const words = allWords(printPaperwork(all, paper, tools));
    for (const one of ['WS', 'CU', '30 min', '15 min', '45 min', 'Wait for the gulls.', 'Close on the map.', 'The kettle.']) expect(words).toContain(one);
    // Columns there wasn't room for are written under the row they belong to.
    expect(words).toContain('Notes: Wait for the gulls.');
  });
  test('the storyboard has a frame for every shot, or only the ones with pictures', () => {
    const drawn = fill([{ frame: 'pier.png', size: 'WS', angle: 'High' }]);
    const work = (isOnlyPictures: boolean) => storyboard(sourceOf(drawn), { across: 3, details: ['shot', 'description'], isOnlyPictures });
    const sheets = printPaperwork(work(false), paper, tools);
    expect(allWords(sheets)).toContain('1 WS · High');
    expect(allWords(sheets)).toContain('The kettle.');
    expect(sheets.sheets[0]!.images.map(({ data }) => data)).toEqual(['pier.png']);
    expect(work(true).detail).toBe('The Last Ferry · 1 shot');
    expect(allWords(printPaperwork(work(true), paper, tools))).not.toContain('The kettle.');
  });
});

describe('characters and locations on paper', () => {
  const doc = changed(
    start,
    (state) => changePerson(state, 'MARA', { age: '34', description: 'Salt in her hair.', picture: 'mara.png' }),
    (state) => changePerson(state, 'KEEPER', { description: 'We never see him.', tone: 'Dry' }),
    (state) => changeFields(state, [{ id: 'wants', name: 'Favourite food' }]),
    (state) => changeOwn(state, 'MARA', 'wants', 'Toast'),
    (state) => connectPeople(state, 'MARA', 'OLLIE').change,
    (state) => labelRelationship(state, settingsOf(state.doc).relationships[0]!.id, 'Old friends'),
    (state) => changePlace(state, 'PIER', { power: 'One socket by the gate', pictures: ['one.png', 'two.png'] }),
  );
  const source = (): PeopleSource => {
    const { scenes, settings, layout } = read(doc);
    return { film, cast: gatherCast(doc, scenes), locations: gatherLocations(doc, scenes), settings, layout, tones: listTones(doc) };
  };
  const choices: ProfileChoices = { hasPictures: true, isPageEach: false, hasTones: true };
  const rowsFor = (work: Paperwork, name: string) => {
    const at = work.blocks.findIndex((block) => block.kind === 'heading' && block.text === name);
    const details = work.blocks[at + 1];
    return details?.kind === 'details' ? Object.fromEntries(details.rows.filter(([, value]) => value)) : null;
  };

  test('says what you’ve written, and leaves out every blank box', () => {
    const people = source();
    const work = characterProfiles(people, people.cast, choices);
    expect(rowsFor(work, 'MARA')).toEqual({ Age: '34', Description: 'Salt in her hair.', Relationships: 'OLLIE: Old friends', 'Favourite food': 'Toast', Scenes: 'Scene 1' });
    const words = allWords(printPaperwork(work, paper, tools));
    for (const blank of ['Fear', 'Personality', 'Accent']) expect(words).not.toContain(blank);
  });
  test('leaves out what somebody looks like when we only hear them, the same as their page', () => {
    const people = source();
    expect(rowsFor(characterProfiles(people, people.cast, choices), 'KEEPER')).toEqual({ Tone: 'Dry', Scenes: 'Scene 3' });
  });
  test('locations have their scenes, who’s there and all their pictures', () => {
    const people = source();
    const work = locationProfiles(people, people.locations, choices);
    expect(rowsFor(work, 'PIER')).toEqual({ Power: 'One socket by the gate', 'Time of day': 'DAWN, NIGHT', Scenes: '2 scenes: 1 and 3', 'Characters here': 'KEEPER, MARA' });
    const pictures = (sheets: Sheets) => sheets.sheets.flatMap(({ images }) => images.map(({ data }) => data));
    expect(pictures(printPaperwork(work, paper, tools))).toEqual(['one.png', 'two.png']);
    expect(pictures(printPaperwork(locationProfiles(people, people.locations, { ...choices, hasPictures: false }), paper, tools))).toEqual([]);
  });
  test('can each have a page of their own', () => {
    const people = source();
    expect(printPaperwork(characterProfiles(people, people.cast, choices), paper, tools).sheets).toHaveLength(1);
    expect(printPaperwork(characterProfiles(people, people.cast, { ...choices, isPageEach: true }), paper, tools).sheets).toHaveLength(3);
  });
});

describe('a node board on paper', () => {
  const { known, settings, scenes } = read(start);
  const board = (nodes: BoardNode[], rest: Partial<Board> = {}): Board => ({ ...emptyBoard('b', 'Ideas'), nodes, ...rest });
  const idea = (id: string, x: number, y: number, text: string): BoardNode => ({ ...blankNode(id, 'idea', { x, y }), text });
  const print = (made: Board, choices: Partial<BoardChoices> = {}) =>
    printBoard({ film, board: made, known, storylines: settings.storylines }, { size: 'auto', hasFullText: true, ...choices }, paper, tools);
  const link = (from: string, to: string, label = '') => ({ id: `${from}-${to}`, from, to, label, colour: null, direction: 'forward' as const });
  /** Cards all over the place, on a board that's far too big for one page. */
  const big = board(Array.from({ length: 80 }, (_one, index) => idea(`n${index}`, ((index * 7) % 11) * 230 + (index % 3) * 37, Math.floor(index / 11) * 190 + (index % 4) * 45, `Card ${index} here`)));

  test('is on white, with everything on it', () => {
    const { sheets } = print(board([idea('a', 0, 0, 'A bell'), idea('b', 400, 0, 'The storm')], {
      links: [link('a', 'b', 'because')], frames: [{ id: 'f', name: 'The night', x: -40, y: -60, width: 300, height: 260, colour: 'blue' }],
    }));
    expect(sheets).toHaveLength(1);
    expect(wordsOn(sheets[0]!)).toEqual(expect.arrayContaining(['Ideas', 'A bell', 'The storm', 'because', 'The night']));
    // Nothing big is dark. Only lines and arrowheads are.
    for (const { fill, opacity = 1 } of sheets[0]!.paths) if (fill && opacity === 1 && /[AH]/.test(fill)) expect(brightness(fill)).toBeGreaterThan(0.2);
    expect(sheets[0]!.boxes).toEqual([]);
  });
  test('has every scene on it, the way the board does', () => {
    const { sheets } = print(fillBoard(settings.boards[0]!, scenes.map(({ id }) => id), known.beatOrder, known.heights));
    expect(wordsOn(sheets[0]!)).toEqual(expect.arrayContaining(['Scene 1', 'EXT. PIER - DAWN', 'Scene 2', 'Scene 3']));
  });
  test('goes over more pages when it’s big, and never cuts a card in half', () => {
    const made = print(big);
    expect(made.sheets.length).toBeGreaterThan(2);
    const found = new Set(made.sheets.flatMap(wordsOn).filter((text) => text.startsWith('Card')));
    expect([...found].sort()).toEqual(big.nodes.map(({ text }) => text).sort());
    // Its words are all inside the page, and still big enough to read.
    for (const sheet of made.sheets) {
      for (const { x, y, size, spans } of sheet.texts) {
        if (!spans[0]!.text.startsWith('Card')) continue;
        expect(size).toBeGreaterThan(7);
        expect(x).toBeGreaterThan(margin - 1);
        expect(x + measure(spans[0]!.text, true) * size!).toBeLessThan(made.paper.width - margin + 1);
        expect(y).toBeLessThan(made.paper.height - margin);
      }
    }
  });
  test('never leaves out the edge of an area, even with nothing else there', () => {
    // The area goes a little way past the last card, on to what would be a page of its own.
    for (const width of [900, 1000, 1100, 1200, 1300, 1500]) {
      const made = print(board([idea('a', 20, 40, 'Left'), idea('b', 700, 900, 'Right')], {
        frames: [{ id: 'f', name: 'All of it', x: 0, y: 0, width, height: 1100, colour: null }],
      }));
      const shown = made.sheets.flatMap(({ paths }) =>
        paths.filter(({ opacity }) => opacity).map(({ x = 0, scale = 1, within }) => ((within!.x + within!.width - x) / scale)));
      expect(Math.max(...shown)).toBeGreaterThanOrEqual(width);
    }
  });
  test('can all be squeezed on to one page', () => {
    expect(print(big, { size: 'one' }).sheets).toHaveLength(1);
  });
  test('every page starts so that each card is whole on one of them', () => {
    const cards = Array.from({ length: 200 }, (_one, index) => ({ from: (index * 137) % 5000, to: ((index * 137) % 5000) + 180 }));
    const room = 700;
    const starts = pageStarts(cards, 0, 5180, room);
    for (const { from, to } of cards) expect(starts.some((start) => start <= from && to <= start + room)).toBe(true);
    for (const [index, start] of starts.entries()) if (index > 0) expect(start).toBeGreaterThan(starts[index - 1]!);
  });
  test('writes out anything that’s too long for its card', () => {
    const long = 'Everybody on the island knows about the light, and nobody will say what it was for. '.repeat(4).trim();
    const made = board([{ ...idea('a', 0, 0, long), kind: 'note' }, idea('b', 300, 0, 'Short')]);
    const { sheets } = print(made);
    expect(sheets).toHaveLength(2);
    expect(wordsOn(sheets[0]!).some((text) => text.endsWith('…'))).toBe(true);
    expect(wordsOn(sheets[1]!).join(' ')).toContain(long);
    expect(wordsOn(sheets[1]!)).not.toContain('Short');
    expect(print(made, { hasFullText: false }).sheets).toHaveLength(1);
  });
  test('an empty board is one page, not an error', () => {
    expect(print(board([])).sheets).toHaveLength(1);
  });
});

describe('the outline and notes on paper', () => {
  const [pier, office] = listScenes(start);
  const planned = changed(
    start,
    (state) => addStoryline(state, { id: 'bell', name: 'The bell', colour: 'teal' }),
    (state) => changeSceneInfo(state, pier!.id, { synopsis: 'She’s early.', notes: 'Shoot this first.', storylines: ['bell'] }),
    (state) => addToPlan(state, { ...newAct(), name: 'Morning' }, pier!.id),
    (state) => addToPlan(state, newBeat({ title: 'She arrives', scene: pier!.id, goal: 8 })),
    (state) => addToPlan(state, newAct(), office!.id),
    (state) => addToPlan(state, newBeat({ title: 'The way back', text: 'It’s quieter now.', goal: 16 })),
  );
  const source = (doc: Node): StorySource => ({ film, ...read(doc) });
  const choices = { hasChart: true, hasPictures: false, hasStorylines: true, hasOtherScenes: true };
  const tableOf = (work: Paperwork) => {
    const table = work.blocks.find((block) => block.kind === 'table');
    if (table?.kind !== 'table') throw new Error('There isn’t a table.');
    return table.groups.map(({ title, rows }) => [title, rows.map(({ cells }) => cells.map((cell) => (typeof cell === 'object' && 'text' in cell ? cell.text : cell)))]);
  };

  test('goes in the order of the story, with what’s written and what isn’t yet', () => {
    expect(tableOf(outline(source(planned), choices))).toEqual([
      ['Morning', [['She arrives', 'She’s early.\n\nShoot this first.', 'The bell', '1/8 of 1 page']]],
      ['Act 2', [
        ['INT. TICKET OFFICE - DAY', '', '', '1/8 page'],
        ['EXT. PIER - NIGHT', '', '', '1/8 page'],
        ['The way back', 'It’s quieter now.', '', '2 pages'],
      ]],
    ]);
    const words = allWords(printPaperwork(outline(source(planned), choices), paper, tools));
    expect(words).toContain('Not written yet');
    expect(words).toContain('Scene 1, EXT. PIER - DAWN');
  });
  test('can be only your beats, without the chart', () => {
    const work = outline(source(planned), { ...choices, hasOtherScenes: false, hasChart: false });
    expect(tableOf(work).map(([, rows]) => (rows as string[][]).map(([name]) => name))).toEqual([['She arrives'], ['The way back']]);
    expect(work.blocks).toHaveLength(1);
  });
  test('works for a script with no plan at all', () => {
    const work = outline(source(start), choices);
    expect(work.detail).toMatch(/^The Last Ferry · 3 scenes · \d\/8 page$/);
    expect(printPaperwork(work, paper, tools).sheets).toHaveLength(1);
  });

  const noted = changed(
    withNote(withNote(planned, 'Fog', { text: 'Real fog?' }), 'kettle', { text: 'Too loud', isDone: true, colour: 'blue' }),
    ({ tr }) => tr.setDocAttribute('details', { ...emptyDetails, notes: 'Ask about the harbour.' }),
  );
  const every = { hasStickies: true, hasDone: true, hasSceneNotes: true, hasNoteLines: true };
  const notes = (part: Partial<typeof every> = {}) =>
    notesList({ ...source(noted), doc: noted }, { ...every, ...part });
  const cards = ({ blocks }: Paperwork) => blocks.flatMap((block) => (block.kind === 'cards' ? block.cards.map(({ text }) => text) : block.kind === 'heading' ? [`# ${block.text}`] : []));

  test('notes go by scene, wherever they were written', () => {
    expect(cards(notes())).toEqual([
      '# The Film', 'Ask about the harbour.', '# 1. EXT. PIER - DAWN', 'Shoot this first.', 'Real fog?', '# 2. INT. TICKET OFFICE - DAY', 'Too loud',
      '# 3. EXT. PIER - NIGHT', 'Find a real foghorn.',
    ]);
    const words = allWords(printPaperwork(notes(), paper, tools));
    expect(words).toContain('About “Fog” · Page 1');
    expect(words).toContain('About “kettle” · Page 1 · Done');
  });
  test('only has the kinds you’ve chosen', () => {
    expect(cards(notes({ hasDone: false, hasSceneNotes: false, hasNoteLines: false }))).toEqual(['# 1. EXT. PIER - DAWN', 'Real fog?']);
    expect(notes({ hasDone: false }).detail).toBe('The Last Ferry · 4 notes');
  });
});
