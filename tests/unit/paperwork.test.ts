import { describe, expect, test } from 'vitest';
import { measureWith } from '../../src/renderer/export/measure';
import { makePdf } from '../../src/renderer/export/pdf';
import { newItem, startingCategories } from '../../src/shared/film/items';
import { pictureSize } from '../../src/shared/picture-size';
import { makeCsv } from '../../src/shared/print/csv';
import { breakdown, type ItemChoices, itemList, itemRows, type ItemSource, notPacked, packingList } from '../../src/shared/print/items';
import { type Block, type Cell, type Paperwork, printPaperwork, type PrintTools, shareOut, wrapText } from '../../src/shared/print/paperwork';
import { layOut, papers } from '../../src/shared/script/layout';
import { listScenes } from '../../src/shared/script/scenes';
import { settingsOf } from '../../src/shared/script/schema';
import { textsOn } from '../../src/shared/script/sheets';
import { gatherItems } from '../../src/shared/script/tags';
import { fonts } from '../helpers/fonts';
import { readPdf } from '../helpers/read-pdf';
import { script } from '../helpers/script';

const { measure, missingFrom } = measureWith(fonts);
const tools: PrintTools = { measure, sizeOf: () => ({ width: 200, height: 100 }) };
const paper = papers.a4;
const print = (blocks: Block[]) => printPaperwork({ title: 'Test', footer: 'My Film', blocks }, paper, tools).sheets;
const wordsOn = (sheet: ReturnType<typeof print>[number]) => sheet.texts.map(({ spans }) => spans[0]!.text);

describe('fitting words', () => {
  test('keeps every word, and no row is too long', () => {
    const text = 'The umbrella belongs to Edie, who lost it at the harbour. '.repeat(6).trim();
    const rows = wrapText(text, 120, 9, measure);
    expect(rows.join(' ')).toBe(text);
    for (const row of rows) expect(measure(row) * 9).toBeLessThanOrEqual(120);
  });
  test('splits a word that’s longer than the row, and keeps your line breaks', () => {
    expect(wrapText('a'.repeat(50), 60, 9, measure).join('')).toBe('a'.repeat(50));
    expect(wrapText('one\n\ntwo', 200, 9, measure)).toEqual(['one', '', 'two']);
  });
  test('gives each column room for its longest word, then shares out the rest', () => {
    const columns = [{ least: 20, share: 0 }, { least: 60, share: 1 }, { least: 30, share: 1 }, { least: 30, share: 4 }];
    const widths = shareOut(columns, 260);
    expect(widths).toEqual([20, 60, 36, 144]);
    // When there isn't enough room for everybody, it's still all shared out.
    const tight = shareOut(columns, 90);
    expect(tight.reduce((total, width) => total + width)).toBeCloseTo(90);
    expect(tight.every((width) => width > 0)).toBe(true);
  });
  test('says which characters it can’t print', () => {
    expect(missingFrom('Café – “naïve” 🦘')).toEqual(['🦘']);
  });
});

describe('tables', () => {
  const rows = (count: number): Cell[][] => Array.from({ length: count }, (_, index) => [`Thing ${index + 1}`, 'A few words about it']);
  const columns = [{ title: 'Name' }, { title: 'Notes', share: 2 }];

  test('repeat their headings on every page, and lose nothing', () => {
    const sheets = print([{ kind: 'table', columns, groups: [{ title: 'Props', rows: rows(100) }] }]);
    expect(sheets.length).toBeGreaterThan(2);
    for (const sheet of sheets) expect(wordsOn(sheet)).toEqual(expect.arrayContaining(['Name', 'Notes', 'My Film']));
    const all = sheets.flatMap(wordsOn).filter((text) => text.startsWith('Thing'));
    expect(all).toEqual(rows(100).map(([name]) => name));
    expect(wordsOn(sheets[1]!)).toContain(`2 of ${sheets.length}`);
  });

  test('stay on the page', () => {
    for (const { texts, boxes } of print([{ kind: 'table', columns, groups: [{ title: 'Props', colour: '#8e6bd1', rows: rows(90) }] }])) {
      for (const { x, y, spans, size } of texts) {
        expect(x + measure(spans[0]!.text, spans[0]!.bold) * size!).toBeLessThanOrEqual(paper.width - 39);
        expect(y).toBeLessThanOrEqual(paper.height - 30);
      }
      for (const box of boxes) expect(box.y + box.height).toBeLessThan(paper.height - 40);
    }
  });

  test('a group’s title is never left alone at the bottom of a page', () => {
    for (let count = 20; count < 40; count++) {
      const sheets = print([{ kind: 'table', columns, groups: [{ title: 'First', rows: rows(count) }, { title: 'Second', rows: rows(3) }] }]);
      const words = wordsOn(sheets.find((sheet) => wordsOn(sheet).includes('Second'))!);
      expect(words[words.indexOf('Second') + 1]).toBe('Thing 1');
    }
  });

  test('a row that’s taller than a page carries on over the next one', () => {
    const long = Array.from({ length: 150 }, (_, index) => `Row ${index}`);
    const sheets = print([{ kind: 'table', columns, groups: [{ rows: [['Long', long.join('\n')], ['After', '']] }] }]);
    const words = sheets.flatMap(wordsOn);
    expect(words.filter((text) => text.startsWith('Row '))).toEqual(long);
    expect(words).toContain('After');
    for (const { texts } of sheets) for (const { y } of texts) expect(y).toBeLessThanOrEqual(paper.height - 30);
  });

  test('so does a box with too much in it', () => {
    const lines = Array.from({ length: 140 }, (_, index) => `Line ${index}`);
    const sheets = print([{ kind: 'boxes', boxes: [{ title: 'Props', lines }, { title: 'Cast', lines: ['EDIE'] }] }]);
    expect(sheets.length).toBeGreaterThan(2);
    expect(sheets.flatMap(wordsOn).filter((text) => text.startsWith('Line '))).toEqual(lines);
    expect(wordsOn(sheets[1]!)).toContain('Props (continued)');
  });

  test('pictures keep their shape', () => {
    const [sheet] = print([{ kind: 'table', columns: [{ title: '', width: 63 }], groups: [{ rows: [[{ picture: 'a.png' }]] }] }]);
    const [picture] = sheet!.images;
    expect(picture!.width / picture!.height).toBeCloseTo(2);
    expect(picture!.width).toBeLessThanOrEqual(63);
  });
});

const doc = script(
  [
    ['scene', 'EXT. HARBOUR - DAWN'], ['action', 'Gulls.'], ['character', 'EDIE'], ['dialogue', 'Where is it?'],
    ['scene', 'INT. FERRY - DAY'], ['action', 'Rain.'],
  ],
  {},
);
const [harbour, ferry] = listScenes(doc);
const items = [
  newItem('Red umbrella', 'props', {
    quantity: '2', status: 'Packed', who: 'Sunny', cost: '$12.50', description: 'One with a broken handle', notes: 'Keep dry, "please"', scenes: [harbour!.id, ferry!.id],
  }),
  newItem('Tin of buttons', 'props', { quantity: 'a few', scenes: [ferry!.id] }),
  newItem('Raincoat', 'wardrobe', { scenes: [harbour!.id] }),
];
const source: ItemSource = {
  film: 'Low Tide',
  scenes: listScenes(doc),
  settings: { ...settingsOf(doc), items },
  items: gatherItems(doc, listScenes(doc), { ...settingsOf(doc), items }),
  layout: layOut(doc),
};
const choices: ItemChoices = { order: 'category', sceneIds: null, without: [], hasPictures: false, hasEmptyBoxes: false };
const words = (work: Paperwork) => textsOn(printPaperwork(work, paper, tools).sheets);
const table = ({ blocks }: Paperwork) => blocks.find((block) => block.kind === 'table')!;

describe('lists of elements', () => {
  test('have only the columns you’ve used, and the total cost', () => {
    const work = itemList(source, choices);
    expect(table(work).columns.map(({ title }) => title)).toEqual([
      'Element', 'Quantity', 'Status', 'Who’s bringing it', 'Cost', 'Scenes', 'Notes',
    ]);
    expect(table(work).groups.map(({ title, rows }) => [title, rows.length])).toEqual([['Props', 2], ['Wardrobe', 1], ['Cast', 1]]);
    expect(words(work)).toContain('Total cost: $12.50');
  });

  test('by scene lists something under every scene it’s in', () => {
    const work = itemList(source, { ...choices, order: 'scene' });
    expect(table(work).groups.map(({ title, rows }) => [title, rows.length])).toEqual([['1. EXT. HARBOUR - DAWN', 3], ['2. INT. FERRY - DAY', 2]]);
    expect(table(work).columns.map(({ title }) => title)).toContain('Category');
  });

  test('a packing checklist is for the scenes you choose, and leaves people out', () => {
    const work = packingList(source, { ...choices, sceneIds: [ferry!.id], without: notPacked });
    expect(work.detail).toBe('Low Tide · Scene 2 · 2 things');
    const rows = table(work).groups.flatMap(({ rows }) => rows);
    expect(rows.map(([tick]) => tick)).toEqual([{ isTicked: true }, { isTicked: false }]);
    expect(words(work)).not.toContain('EDIE');
    expect(words(work)).toContain('Tin of buttons');
  });

  test('breakdown sheets start a new page for each scene', () => {
    const { sheets } = printPaperwork(breakdown(source, choices), paper, tools);
    expect(sheets).toHaveLength(2);
    expect(textsOn([sheets[0]!])).toMatch(/1\. EXT\. HARBOUR - DAWN.*DAWN.*2 × Red umbrella: One with a broken/s);
    expect(textsOn([sheets[1]!])).toMatch(/2\. INT\. FERRY - DAY.*Tin of buttons \(a few\)/s);
    expect(textsOn([sheets[1]!])).not.toContain('EDIE');
  });

  test('with a box for every category if you want to write in them', () => {
    const boxes = (work: Paperwork) => work.blocks.filter((block) => block.kind === 'boxes').map(({ boxes }) => boxes.length);
    expect(boxes(breakdown(source, choices))).toEqual([3, 1]);
    expect(boxes(breakdown(source, { ...choices, hasEmptyBoxes: true, without: ['music'] }))).toEqual([startingCategories.length - 1, startingCategories.length - 1]);
  });

  test('a spreadsheet has every column, and copes with commas and quotes', () => {
    const rows = itemRows('list', source, choices);
    expect(rows[0]).toHaveLength(10);
    expect(rows[1]).toEqual(['Red umbrella', 'Props', 'One with a broken handle', '2', 'Packed', 'Sunny', '', '$12.50', '1, 2', 'Keep dry, "please"']);
    const text = makeCsv(rows);
    expect(text.startsWith('\uFEFFElement,Category')).toBe(true);
    expect(text).toContain('$12.50,"1, 2","Keep dry, ""please"""\r\n');
    expect(itemRows('breakdown', source, choices).map(([scene, , name]) => [scene, name])).toEqual([
      ['Scene', 'Element'], ['1', 'Red umbrella'], ['1', 'Raincoat'], ['1', 'EDIE'], ['2', 'Red umbrella'], ['2', 'Tin of buttons'],
    ]);
    expect(itemRows('packing', source, { ...choices, without: notPacked }).map(([packed]) => packed)).toEqual(['Packed', 'Yes', '', '']);
  });

  test('the PDF says the same, in the same places as the preview', async () => {
    const pages = printPaperwork(itemList(source, choices), paper, tools);
    const pdf = await readPdf(await makePdf(pages, { title: 'Elements', author: '', app: 'Test' }, fonts));
    expect(pdf.pages).toHaveLength(1);
    expect(pdf.pages[0]!.width).toBeCloseTo(595.28, 1);
    const drawn = pages.sheets[0]!.texts.map(({ x, y, spans }) => ({ text: spans[0]!.text, x, y }));
    for (const { text, x, y } of drawn) {
      const found = pdf.pages[0]!.texts.find((one) => Math.abs(one.x - x) < 0.5 && Math.abs(one.y - y) < 0.5);
      expect(text.startsWith(found?.text ?? 'nothing here'), text).toBe(true);
    }
  });
});

test('a picture’s size is read from its file', () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 1, 44, 0, 0, 0, 200, 8, 2]);
  expect(pictureSize(png)).toEqual({ width: 300, height: 200 });
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc0, 0, 17, 8, 0, 90, 0, 160, 3, 1, 0x22, 0, 0]);
  expect(pictureSize(jpeg)).toEqual({ width: 160, height: 90 });
  expect(pictureSize(new Uint8Array(3))).toBeNull();
});
