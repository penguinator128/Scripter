import type { Node } from 'prosemirror-model';
import { EditorState } from 'prosemirror-state';
import { describe, expect, test } from 'vitest';
import { measureWith } from '../../src/renderer/export/measure';
import { stack } from '../../src/shared/print/notes-beside';
import type { PrintTools } from '../../src/shared/print/printer';
import type { Sheet } from '../../src/shared/print/sheet';
import { listScenes } from '../../src/shared/script/scenes';
import { schema, settingsOf } from '../../src/shared/script/schema';
import { type ExportOptions, makeSheets, type NoteChoices } from '../../src/shared/script/sheets';
import { type Sticky, stickyColours } from '../../src/shared/script/stickies';
import { stickyPalette } from '../../src/shared/script/sticky-colours';
import { fonts } from '../helpers/fonts';
import { placeOfWords, withNote } from '../helpers/notes';
import { script, type TestLine } from '../helpers/script';

const tools: PrintTools = { ...measureWith(fonts), sizeOf: () => null };
const everything: NoteChoices = { stickies: true, done: false, highlights: true, lines: false };

const lines: TestLine[] = [
  ['scene', 'EXT. HARBOUR - DAWN'],
  ['action', 'Rain beads on the ropes. A gull shakes its wings.'],
  ['character', 'EDIE'],
  ['dialogue', 'Is the ferry late?'],
  ['note', 'Ask about the slipway.'],
  ['scene', 'INT. TICKET OFFICE - DAY'],
  ['action', 'A kettle ticks on the shelf.'],
];
const doc = script(lines);
const print = (doc: Node, notes = everything, options: Partial<ExportOptions> = {}) =>
  makeSheets(doc, { titlePage: false, sceneIds: null, notes, tools, ...options });

const wordsOn = (sheet: Sheet) => sheet.texts.map(({ spans }) => spans.map(({ text }) => text).join(''));
const notesOn = (sheet: Sheet) => sheet.texts.filter(({ font }) => font === 'sans').map(({ spans }) => spans[0]!.text);
const inks = new Set(stickyColours.map((colour) => stickyPalette[colour].line[0]));

/** The first corner and the size of each note's paper. */
const cardsOn = (sheet: Sheet) =>
  sheet.paths
    .filter(({ fill, stroke }) => fill && stroke)
    .map(({ d }) => {
      const [, x, y, across, corner, down] = /^M([\d.]+) ([\d.]+)h([\d.]+)q([\d.]+)[^v]*v([\d.]+)/.exec(d)!.map(Number);
      return { x: x! - corner!, y: y!, width: across! + 2 * corner!, height: down! + 2 * corner! };
    });
/** Where each arrow ends: the tip of its head. */
const tipsOn = (sheet: Sheet) =>
  sheet.paths
    .filter(({ fill, stroke, opacity }) => fill && inks.has(fill) && !stroke && !opacity)
    .map(({ d, x = 0, y = 0, scale = 1 }) => {
      const points = [...d.matchAll(/([\d.-]+)[ ,]([\d.-]+)/g)].map((found) => [Number(found[1]), Number(found[2])] as const);
      return points.map(([left, top]) => ({ x: x + left * scale, y: y + top * scale }));
    });

function staysInside({ sheets, paper }: ReturnType<typeof print>) {
  for (const sheet of sheets) {
    const cards = cardsOn(sheet).sort((a, b) => a.y - b.y);
    cards.forEach((card, index) => {
      expect(card.x + card.width).toBeLessThanOrEqual(paper.width - 13);
      expect(card.y).toBeGreaterThanOrEqual(13.9);
      expect(card.y + card.height).toBeLessThanOrEqual(paper.height - 13.9);
      const next = cards[index + 1];
      if (next) expect(next.y - card.y - card.height).toBeGreaterThan(0);
    });
  }
}

describe('the script with your notes beside it', () => {
  test('the page gets a little smaller, and nothing on it moves', () => {
    const plain = makeSheets(doc, { titlePage: false, sceneIds: null });
    const noted = print(withNote(doc, 'gull', { text: 'Which gull?' }));
    const [before, after] = [plain.sheets[0]!, noted.sheets[0]!];
    const typed = after.texts.filter(({ font }) => font !== 'sans');
    expect(typed.map(({ spans }) => spans)).toEqual(before.texts.map(({ spans }) => spans));
    const scale = typed[0]!.size! / 12;
    expect(scale).toBeGreaterThan(0.75);
    typed.forEach(({ x, y }, index) => {
      expect(x - typed[0]!.x).toBeCloseTo((before.texts[index]!.x - before.texts[0]!.x) * scale);
      expect(y - typed[0]!.y).toBeCloseTo((before.texts[index]!.y - before.texts[0]!.y) * scale);
    });
  });

  test('it stays full size when there aren’t any, or they’re left out', () => {
    const plain = makeSheets(doc, { titlePage: false, sceneIds: null });
    expect(print(doc)).toEqual(plain);
    const noted = withNote(doc, 'gull', { text: 'Which gull?' });
    expect(print(noted, { ...everything, stickies: false })).toEqual(plain);
    expect(print(withNote(doc, 'gull', { text: 'Sorted', isDone: true }))).toEqual(plain);
  });

  test('a giant note that only says a little becomes a small one', () => {
    const giant = { width: 400, height: 600 };
    const { sheets } = print(withNote(withNote(doc, 'gull', { text: 'Ring them', ...giant }), 'kettle', { text: 'Ring them about the boat, the ropes and whether it floats', width: 60 }));
    const [small, longer] = cardsOn(sheets[0]!).sort((a, b) => a.width - b.width);
    expect(small!.width).toBeLessThan(50);
    expect(small!.height).toBeLessThan(18);
    expect(longer!.width).toBeGreaterThan(90);
    expect(longer!.height).toBeGreaterThan(30);
  });

  test('arrows still point at the same words', () => {
    const { sheets } = print(withNote(doc, 'gull', { text: 'Which gull?', side: 'left' }));
    const [sheet] = sheets as [Sheet];
    const row = sheet.texts.find(({ spans }) => spans[0]!.text.startsWith('Rain'))!;
    const letter = 7.195 * (row.size! / 12);
    const first = row.x + 'Rain beads on the ropes. A '.length * letter;
    const [head] = tipsOn(sheet);
    // Its tip touches the top or the bottom of the box round them, in the middle.
    const middle = first + (4 * letter) / 2;
    expect(head!.some(({ x, y }) => Math.abs(x - middle) < 0.6 && Math.abs(y - row.y) < 9)).toBe(true);
    const round = sheet.paths.find(({ opacity }) => opacity)!;
    const [, x, , across] = /^M([\d.]+) ([\d.]+)h([\d.]+)/.exec(round.d)!.map(Number);
    expect(round.x! + (x! - 1.5) * round.scale!).toBeCloseTo(first - 1.5 * round.scale!, 0);
    expect((across! + 3) * round.scale!).toBeCloseTo(4 * letter + 3 * round.scale!, 0);
  });

  test('a bracket still goes beside the same lines', () => {
    const { sheets } = print(withNote(doc, 'Is the ferry late?', { text: 'Slower' }, 'lines'));
    const [sheet] = sheets as [Sheet];
    const bracket = sheet.paths.find(({ d, stroke, fill }) => stroke && !fill && /^M[\d.]+ [\d.]+L[\d.]+ [\d.]+L/.test(d))!;
    const top = bracket.y! + Number(/^M[\d.]+ ([\d.]+)/.exec(bracket.d)![1]) * bracket.scale!;
    const row = sheet.texts.find(({ spans }) => spans[0]!.text.startsWith('Is the ferry'))!;
    expect(row.y - top).toBeGreaterThan(0);
    expect(row.y - top).toBeLessThan(9);
  });

  test('ones that don’t fit are on the next page, with the same numbers, and none are cut off', () => {
    const colours = [...stickyColours, 'yellow'] as const;
    let many = script(Array.from({ length: 24 }, (_, index): TestLine => ['action', `Thing number ${index} is on the table.`]));
    for (let index = 0; index < 24; index++) {
      const text = Array.from({ length: 4 + (index % 6) * 9 }, (_, word) => `n${index}w${word}`).join(' ');
      many = withNote(many, `number ${index} `, { text, colour: colours[index % colours.length]! });
    }
    const work = print(many);
    staysInside(work);
    const [page, ...extra] = work.sheets as [Sheet, ...Sheet[]];
    const all = work.sheets.flatMap(notesOn).join(' ');
    for (let index = 0; index < 24; index++) {
      const words = Array.from({ length: 4 + (index % 6) * 9 }, (_, word) => `n${index}w${word}`);
      for (const word of words) expect(all.split(' ').filter((one) => one === word)).toHaveLength(1);
    }
    expect(tipsOn(page)).toHaveLength(24);
    const badges = notesOn(page).flatMap((text) => /^Note (\d+)/.exec(text)?.[1] ?? []);
    expect(badges.length).toBeGreaterThan(3);
    expect(badges).toEqual(badges.map((_number, index) => String(index + 1)));
    expect(extra.flatMap(notesOn).filter((text) => /^\d+$/.test(text))).toEqual(badges);
    expect(notesOn(extra[0]!)[0]).toBe('Notes for page 1');
    // Nothing's too small to read.
    for (const { size = 12 } of work.sheets.flatMap(({ texts }) => texts)) expect(size).toBeGreaterThanOrEqual(7);
  });

  test('even with far too many on one page, every one’s there', () => {
    let many = script(lines);
    for (let index = 0; index < 90; index++) many = withNote(many, 'gull', { text: `Thought ${index}, which goes on for a while so that it needs more than a row or two.` });
    const work = print(many);
    staysInside(work);
    const all = work.sheets.slice(1).flatMap(notesOn).join(' ');
    for (let index = 0; index < 90; index++) expect(all).toContain(`Thought ${index},`);
    expect(cardsOn(work.sheets[0]!)).toHaveLength(90);
  });

  test('with only some of the scenes, notes about the others stay behind', () => {
    const [, office] = listScenes(doc);
    const noted = withNote(withNote(doc, 'gull', { text: 'About the gull' }), 'kettle', { text: 'About the kettle' });
    const words = print(noted, everything, { sceneIds: [office!.id] }).sheets.flatMap(notesOn);
    expect(words).toEqual(['About the kettle']);
  });

  test('a note says what it’s about when that isn’t on the page', () => {
    const [harbour] = listScenes(doc);
    const { line } = placeOfWords(doc, 'gull');
    const far = withNote(doc, 'kettle', { text: 'Louder?', line });
    expect(print(far, everything, { sceneIds: [harbour!.id] }).sheets.flatMap(notesOn)).toEqual(['Louder?', 'About “kettle”']);
    // Note lines are only there if you print them.
    const about = withNote(doc, 'slipway', { text: 'Rang them' });
    expect(print(about).sheets.flatMap(notesOn)).toEqual(['Rang them', 'About “slipway”']);
    expect(print(about, { ...everything, lines: true }).sheets.flatMap(notesOn)).toEqual(['Rang them']);
  });

  test('one whose words have gone says what they were', () => {
    const sticky = settingsOf(withNote(doc, 'gull', { text: 'Which?' })).stickies[0]!;
    const lost: Sticky = { ...sticky, arrows: [{ id: 'gone', kind: 'words', lost: 'a heron' }] };
    const work = print(schema.nodes.doc.create({ ...doc.attrs, stickies: [lost, { ...lost, id: 'two', text: 'Kept', isDone: true }] }, doc.content), { ...everything, done: true });
    const words = work.sheets.flatMap(notesOn);
    expect(words.join(' ')).toContain('Not attached. It was “a heron”');
    expect(words).toContain('Done');
    expect(tipsOn(work.sheets[0]!)).toHaveLength(0);
  });
});

test('note lines are printed or left out, whatever the page you write on does', () => {
  for (const printNotes of [true, false]) {
    const made = script(lines, { printNotes });
    const has = (lines: boolean) => print(made, { ...everything, lines }).sheets.flatMap(wordsOn).some((text) => text.includes('slipway'));
    expect([has(true), has(false)]).toEqual([true, false]);
  }
});

test('highlights are behind exactly the same words, and don’t need any more room', () => {
  const { from, to } = placeOfWords(doc, 'gull shakes');
  const { tr } = EditorState.create({ doc });
  const marked = tr.addMark(from, to, schema.marks.highlight.create({ colour: 'green' })).addMark(from, from + 4, schema.marks.bold.create()).doc;
  const { sheets } = print(marked);
  const [box, ...others] = sheets[0]!.boxes.filter(({ fill }) => fill === stickyPalette.green.highlight[0]);
  expect(others).toEqual([]);
  const row = sheets[0]!.texts.find(({ spans }) => spans[0]!.text.startsWith('Rain'))!;
  expect(row.size).toBeUndefined();
  expect(box!.x).toBeCloseTo(row.x + 'Rain beads on the ropes. A '.length * 7.195, 0);
  expect(box!.width).toBeCloseTo('gull shakes'.length * 7.195, 0);
  expect(row.y).toBeGreaterThan(box!.y);
  expect(row.y).toBeLessThan(box!.y + box!.height);
  expect(print(marked, { ...everything, highlights: false }).sheets[0]!.boxes).toEqual([]);
});

describe('stacking notes', () => {
  const random = (seed: number) => () => ((seed = (seed * 48271) % 2147483647) / 2147483647);

  test('they keep their order, never touch, and stay as near as they can', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const next = random(seed);
      const boxes = Array.from({ length: 1 + Math.floor(next() * 12) }, () => ({ y: next() * 700, height: 10 + next() * 50 })).sort((a, b) => a.y - b.y);
      const total = boxes.reduce((sum, { height }) => sum + height + 5, -5);
      const [top, bottom] = [20, 20 + Math.max(total, 700)];
      const places = stack(boxes, top, bottom, 5);
      const cost = (all: number[]) => all.reduce((sum, y, index) => sum + (y - boxes[index]!.y) ** 2, 0);
      const isAllowed = (all: number[]) =>
        all.every((y, index) => y >= top - 1e-6 && y + boxes[index]!.height <= bottom + 1e-6 && (index === 0 || y - all[index - 1]! - boxes[index - 1]!.height >= 5 - 1e-6));
      expect(isAllowed(places)).toBe(true);
      // Nothing nearby is any better.
      for (let attempt = 0; attempt < 40; attempt++) {
        const [first, last] = [Math.floor(next() * boxes.length), Math.floor(next() * boxes.length)].sort((a, b) => a - b) as [number, number];
        const by = (next() - 0.5) * 6;
        const moved = places.map((y, index) => (index >= first && index <= last ? y + by : y));
        if (isAllowed(moved)) expect(cost(moved)).toBeGreaterThanOrEqual(cost(places) - 1e-6);
      }
    }
  });
});
