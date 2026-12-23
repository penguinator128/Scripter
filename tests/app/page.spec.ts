import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import type { Node } from 'prosemirror-model';
import { encodeProject } from '../../src/main/storage/project-file';
import { elementLayouts, elementTypes, voiceoverMark } from '../../src/shared/script/elements';
import { continued, layOut, margins, more, rowHeight } from '../../src/shared/script/layout';
import type { ScriptSettings } from '../../src/shared/script/schema';
import { newId } from '../../src/shared/script/schema';
import { characterWidth } from '../../src/shared/script/sheets';
import { newFolder, openApp } from '../helpers/app';
import { script, type TestLine } from '../helpers/script';

interface PlacedRow {
  page: number;
  /** Rows down from the top margin, and characters across from the left one. */
  y: number;
  column: number;
  text: string;
}

const inOrder = (rows: PlacedRow[]) =>
  rows.sort((a, b) => a.page - b.page || a.y - b.y || a.column - b.column);

/** Where the layout engine says every row of your words goes. The PDF uses the same rows. */
function rowsFromEngine(doc: Node): PlacedRow[] {
  const layout = layOut(doc);
  const generated = new Set([more, 'OMITTED', ...Object.values(elementLayouts).map(({ label }) => label)]);
  const rows: PlacedRow[] = [];
  for (let page = 1; page <= layout.pageCount; page++) {
    for (const { y, column, spans } of layout.rowsOn(page)) {
      const text = spans.map(({ text }) => text).join('');
      if (generated.has(text) || text.endsWith(continued)) continue;
      rows.push({ page, y, column, text: text.replace(voiceoverMark, '') });
    }
  }
  // A long name can push its (V.O.) onto a row of its own.
  return inOrder(rows.filter(({ text }) => text.trim() && text !== voiceoverMark.trim()));
}

/** Where the editor really drew them, measured on the screen. */
async function rowsOnScreen(page: Page, zoom: number): Promise<PlacedRow[]> {
  await page.evaluate(() => document.fonts.ready);
  const rows = await page.evaluate(
    ({ margins, rowHeight, characterWidth, zoom }) => {
      const point = (4 / 3) * zoom;
      const left = document.querySelector('.page')!.getBoundingClientRect().left + margins.left * point;
      const pageTops = [document.querySelector('.page')!, ...document.querySelectorAll('.page-break-top')].map(
        (element) => element.getBoundingClientRect().top + margins.top * point,
      );
      const rows = new Map<string, { page: number; y: number; column: number; text: string }>();
      document.querySelectorAll('.line').forEach((line, lineIndex) => {
        const isCapitals = getComputedStyle(line).textTransform === 'uppercase';
        const words = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
        while (words.nextNode()) {
          const node = words.currentNode as Text;
          if (node.parentElement!.closest('.page-break')) continue;
          for (let index = 0; index < node.length; index++) {
            const range = document.createRange();
            range.setStart(node, index);
            range.setEnd(node, index + 1);
            const box = range.getBoundingClientRect();
            const middle = (box.top + box.bottom) / 2;
            const page = pageTops.findLastIndex((top) => top <= middle);
            const y = Math.floor((middle - pageTops[page]!) / (rowHeight * point));
            const key = `${lineIndex} ${page} ${y}`;
            const column = (box.left - left) / (characterWidth * point);
            if (!rows.has(key)) rows.set(key, { page: page + 1, y, column, text: '' });
            const character = node.data[index]!;
            rows.get(key)!.text += isCapitals ? character.toUpperCase() : character;
          }
        }
      });
      return [...rows.values()];
    },
    { margins, rowHeight, characterWidth, zoom },
  );
  return inOrder(
    rows
      .filter(({ text }) => text.trim())
      .map((row) => ({ ...row, column: Math.round(Math.abs(row.column)), text: row.text.trimEnd() })),
  );
}

async function showsTheSamePages(lines: TestLine[], settings: Partial<ScriptSettings>, zoom: number) {
  const doc = script([...lines, ['action', 'Mispeled']], settings);
  const folder = newFolder();
  writeFileSync(join(folder, 'settings.json'), JSON.stringify({ zoom }));
  const path = join(newFolder(), 'Layout.scripter');
  writeFileSync(path, encodeProject({ id: newId(), script: doc.toJSON() }));
  const { app, page } = await openApp({ folder, args: [path] });
  // Spelling marks arrive last, and mustn't move anything.
  await expect(page.locator('.misspelled').first()).toBeVisible();
  const expected = rowsFromEngine(doc);
  const actual = await rowsOnScreen(page, zoom);
  await app.evaluate(({ app }) => app.exit());
  expect(expected.at(-1)!.page).toBeGreaterThan(3);
  expect(actual).toEqual(expected);
}

const words =
  'a I at the rain window (quietly) “Finally” well-lit 11:45 24/7 INT./EXT. — and—then half - open ... wait… what?! don’t stop; go: yes, extraordinarily unquestionably café 50% #3 me@example.com A/B/C -5 --'.split(
    ' ',
  );

/** Awkward but repeatable: the same seed always makes the same script. */
function randomLines(seed: number, count: number): TestLine[] {
  let state = seed;
  const random = (limit: number) => {
    state = (state * 48271) % 2147483647;
    return state % limit;
  };
  const text = (most: number) =>
    Array.from({ length: 1 + random(most) }, () => words[random(words.length)]).join(' ');
  const speech = (): TestLine[] => [
    [random(4) ? 'character' : 'voiceover', text(2)],
    ...(random(3) ? [] : [['parenthetical', `(${text(6)})`] as TestLine]),
    ['dialogue', text(90)],
  ];
  return Array.from({ length: count }, (): TestLine[] => {
    const kind = random(10);
    if (kind < 3) return speech();
    if (kind === 3) return [{ left: speech().slice(0, 3), right: speech() }];
    const type = elementTypes[random(elementTypes.length)]!;
    return [[type, text(type === 'scene' || type === 'transition' ? 8 : 60)]];
  }).flat();
}

const samples = [
  { seed: 1, paper: 'a4', zoom: 1 },
  { seed: 2, paper: 'letter', zoom: 1 },
  { seed: 3, paper: 'a4', zoom: 1.1 },
  { seed: 4, paper: 'a4', zoom: 0.67 },
] as const;
for (const { seed, paper, zoom } of samples) {
  test(`the editor and the PDF put every word in the same place (${paper}, zoom ${zoom})`, async () => {
    await showsTheSamePages(randomLines(seed, 60), { paper, printNotes: true }, zoom);
  });
}
