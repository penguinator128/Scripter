import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { layOut } from '../../src/shared/script/layout';
import {
  closeApp,
  goToRowEnd,
  newFolder,
  newScript,
  press,
  savedScript,
  savedText,
  saveTo,
  test,
} from '../helpers/app';
import { readPdf } from '../helpers/read-pdf';
import { lineTexts, pageText } from '../helpers/script';

const scenes = 14;
const squash = (rows: string[]) => rows.map((row) => row.replace(/\s+/g, ' ').trim()).filter(Boolean);

/** The goal of the first version: everything a short film needs, from the first word to the PDF. */
test('writes a 7-page film, closes, reopens and exports a correct PDF', async ({ openApp }) => {
  test.setTimeout(60_000);
  const pdfPath = join(newFolder(), 'My Film.pdf');

  const first = await openApp();
  const { page } = first;
  await newScript(first);
  const { keyboard } = page;
  for (let scene = 1; scene <= scenes; scene++) {
    // Real key presses wherever the editor reacts to them, and whole sentences elsewhere.
    await keyboard.type(`int. room ${scene} - night`);
    await keyboard.press('Enter');
    await keyboard.insertText(`Action for scene ${scene}. ${'Rain on the window. '.repeat(15)}`);
    await keyboard.press('Enter');
    await keyboard.press('Tab');
    await keyboard.type(scene % 3 === 0 ? 'narrator (v.o.)' : 'sam');
    await keyboard.press('Enter');
    if (scene % 2 === 0) {
      await keyboard.type('(quietly)');
      await keyboard.press('Enter');
    }
    await keyboard.insertText(`Speech ${scene}. ${'I kept waiting for the knock at the door. '.repeat(3 + (scene % 6) * 3)}`);
    await keyboard.press('Enter');
    if (scene === 7) {
      await keyboard.type('CUT TO:');
      await keyboard.press('Enter');
    } else if (scene < scenes) await keyboard.press('Enter');
  }
  await keyboard.type('The end.');

  await expect(page.locator('.status-bar')).toContainText('Page 7 of 7');
  await expect(page.locator('.status-bar')).toContainText(`${scenes} scenes`);
  await expect(page.locator('.scene')).toHaveCount(scenes);
  // Scene numbers from 10 up need to stay on one row, on both sides of the page.
  const numberHeights = await page.locator('[data-number]').evaluateAll((headings) =>
    headings.flatMap((heading) =>
      ['::before', '::after'].map((side) => {
        const { height, lineHeight } = getComputedStyle(heading, side);
        return parseFloat(height) / parseFloat(lineHeight);
      }),
    ),
  );
  expect(numberHeights).toHaveLength(scenes * 2);
  for (const rows of numberHeights) expect(rows).toBeCloseTo(1, 1);

  await page.getByRole('button', { name: 'Title Page' }).click();
  await page.getByLabel('Title', { exact: true }).fill('My Film');
  await page.getByLabel('Add credit').selectOption('written');
  await page.getByLabel('Written, name 1').fill('A Writer');
  await page.getByLabel('Add credit').selectOption('directed');
  await page.getByLabel('Directed, name 1').fill('a writer');
  await page.screenshot({ path: 'test-results/title-page.png' });
  await page.getByRole('button', { name: 'Done' }).click();

  await page.locator('.project-name').click();
  await keyboard.type('My Film');
  await keyboard.press('Enter');
  await expect(page.locator('.project-name')).toHaveText('My Film');
  await expect(page.locator('.save-state')).toContainText('Saved');

  // Closing straight after typing must still save the last words.
  await goToRowEnd(first);
  await keyboard.type(' Really.');
  await closeApp(first);

  const second = await openApp({ folder: first.folder });
  await second.page.getByRole('button', { name: 'My Film' }).click();
  await expect(second.page.locator('.line').last()).toHaveText('The end. Really.');
  const saved = await savedScript(second, 'My Film');
  expect(lineTexts(saved).at(-1)).toEqual(['action', 'The end. Really.']);
  await expect(second.page.locator('.line')).toHaveCount(lineTexts(saved).length);
  await second.page.screenshot({ path: 'test-results/script.png' });

  await press(second, 'Mod+E');
  await expect(second.page.locator('.preview .sheet')).toHaveCount(8);
  await second.page.screenshot({ path: 'test-results/export.png' });
  await saveTo(second, pdfPath, () => second.page.getByRole('button', { name: 'Save PDF…' }).click());
  await expect(second.page.getByText(savedText(second, 'My Film.pdf'))).toBeVisible();
  await closeApp(second);

  const pdf = await readPdf(readFileSync(pdfPath));
  const layout = layOut(saved);
  expect(pdf.title).toBe('My Film');
  expect(pdf.pages).toHaveLength(8);
  expect(pdf.pages[0]!.rows).toEqual(['MY FILM', 'Written and Directed by A Writer']);
  for (let number = 1; number <= 7; number++) {
    const { rows, width, height } = pdf.pages[number]!;
    expect([width, height]).toEqual([595.28, 841.89]);
    // Leaves out what's in the margins: the page number at the top, and the scene numbers.
    const printed = squash(number > 1 ? rows.slice(1) : rows);
    expect(printed.map((row) => row.replace(/^(\d+) (INT\..*) \1$/, '$2'))).toEqual(
      squash(pageText(layout, number)),
    );
  }
  const words = pdf.pages.flatMap(({ rows }) => rows).join(' ');
  expect(words).toContain('NARRATOR (V.O.)');
  expect(words).toContain("(CONT'D)");
  expect(words).toContain('CUT TO:');
  expect(words).toContain('Really.');
});
