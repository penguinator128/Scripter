import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { chooseFile, clickMenu, linesOnPage, makeProject, newFolder, type OpenApp, test } from '../helpers/app';
import { printGrid } from '../helpers/import-pdf';
import { script } from '../helpers/script';

const steps = (count: number, words: string) => Array.from({ length: count }, (_, i): ['action', string] => ['action', `${words} ${i + 1}.`]);
const long = () => makeProject('Stairs', script([['scene', 'INT. STAIRS - DAY'], ...steps(150, 'Step')]));
/** A PDF with this many pages, and the number of each one on it. */
async function pdf(name: string, pages: number): Promise<string> {
  const path = join(newFolder(), `${name}.pdf`);
  writeFileSync(path, await printGrid(Array.from({ length: pages }, (_, i) => `\n\n              Page ${i + 1} of the reference.`)));
  return path;
}
/** Which page each side is at, such as 1.5 for halfway down the second, from left to right. */
const places = ({ page }: OpenApp) =>
  page.locator('.desk').evaluateAll((desks) =>
    desks
      .filter((desk) => desk.clientHeight > 0 && !desk.closest('[hidden]'))
      .map((desk) => {
        const pages = desk.querySelectorAll('.pdf-page').length || Number(/of (\d+)/.exec(document.querySelector('.status-bar')!.textContent!)![1]);
        return { x: desk.getBoundingClientRect().x, place: (desk.scrollTop / desk.scrollHeight) * pages };
      })
      .sort((one, other) => one.x - other.x)
      .map(({ place }) => Math.round(place * 10) / 10),
  );
/** Scrolls one of them down by this many pages of its own. */
const scroll = ({ page }: OpenApp, desk: string, by: number) =>
  page.locator(desk).evaluate((one, by) => {
    const pages = one.querySelectorAll('.pdf-page').length || Number(/of (\d+)/.exec(document.querySelector('.status-bar')!.textContent!)![1]);
    one.scrollTop += (one.scrollHeight / pages) * by;
  }, by);

test('swaps sides, scrolls separately or together, and can be kept as a workspace', async ({ openFile }) => {
  const opened = await openFile(long());
  const { page } = opened;
  await chooseFile(opened, await pdf('Ladder', 8), () => clickMenu(opened, 'File > Import…'));
  await page.getByRole('dialog').getByRole('button', { name: 'Open for Reference' }).click();
  await expect(page.locator('.pdf-page')).toHaveCount(8);
  const [mine, reading] = ['.script-body .desk', '.beside .desk'];

  // Each one scrolls by itself, to line them up.
  await scroll(opened, reading, 2);
  await expect.poll(() => places(opened)).toEqual([0, 2]);
  await page.getByRole('button', { name: 'Scroll Together' }).click();
  await expect(page.getByRole('button', { name: 'Scroll Together' })).toHaveAttribute('aria-pressed', 'true');
  await scroll(opened, mine, 1);
  await expect.poll(() => places(opened)).toEqual([1, 3]);
  await scroll(opened, reading, 0.5);
  await expect.poll(() => places(opened)).toEqual([1.5, 3.5]);

  // They change places, and neither loses its page.
  const left = async (desk: string) => (await page.locator(desk).boundingBox())!.x;
  expect(await left(mine)).toBeLessThan(await left(reading));
  await page.getByRole('button', { name: 'Swap Sides' }).click();
  await expect.poll(async () => (await left(mine)) > (await left(reading))).toBe(true);
  await expect.poll(() => places(opened)).toEqual([3.5, 1.5]);
  await page.getByRole('button', { name: 'Scroll Together' }).click();
  await scroll(opened, mine, 1);
  await expect.poll(() => places(opened)).toEqual([3.5, 2.5]);

  await page.locator('.side-tools').getByRole('button', { name: 'Save Workspace…' }).click();
  await page.getByRole('dialog', { name: 'Save Workspace' }).getByRole('textbox').fill('Reading');
  await page.keyboard.press('Enter');
  await clickMenu(opened, 'View > Workspace > Writing');
  await expect(page.locator('.beside')).toHaveCount(0);
  await clickMenu(opened, 'View > Workspace > Reading');
  await expect(page.locator('.beside .pdf-page')).toHaveCount(8);
  expect(await left(mine)).toBeGreaterThan(await left(reading));
  // The script's still the one that's open for writing.
  expect((await linesOnPage(opened))[1]).toBe('Step 1.');
});

test('two to read fill the window, and the script waits behind them', async ({ openFile }) => {
  const opened = await openFile(long());
  const { page } = opened;
  await clickMenu(opened, 'File > Side by Side…');
  const dialog = page.getByRole('dialog', { name: 'Side by Side' });
  // They can be brought in straight from here.
  await chooseFile(opened, await pdf('Ladder', 3), () => dialog.getByRole('button', { name: 'Import a file to read' }).first().click());
  await expect(dialog.getByLabel('Left')).toHaveValue(/^reference/);
  await chooseFile(opened, await pdf('Ropes', 5), () => dialog.getByRole('button', { name: 'Import a file to read' }).last().click());
  await expect(dialog.getByLabel('Right')).toHaveValue(/^reference/);
  await dialog.getByRole('button', { name: 'Open Side by Side' }).click();

  const sides = page.locator('.beside > section');
  await expect(sides).toHaveCount(2);
  await expect(sides.first()).toHaveAccessibleName('Ladder');
  await expect(page.locator('.script-body')).toBeHidden();
  await expect(sides.last().locator('.pdf-page')).toHaveCount(5);
  await sides.last().locator('.desk').evaluate((desk) => (desk.scrollTop = desk.scrollHeight / 2));
  await page.getByRole('button', { name: 'Swap Sides' }).click();
  await expect(sides.first()).toHaveAccessibleName('Ropes');
  await expect.poll(() => places(opened)).toEqual([2.5, 0]);
  await page.getByRole('button', { name: 'Close this side' }).last().click();
  await expect(sides).toHaveCount(1);
  await page.getByRole('button', { name: 'Close Side by Side' }).click();
  await expect(page.getByRole('tab', { name: 'Scenes' })).toBeVisible();
});
