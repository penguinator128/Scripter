import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { makePdf } from '../../src/renderer/export/pdf';
import { exportScript } from '../../src/shared/convert';
import { makeSheets } from '../../src/shared/script/sheets';
import { chooseFile, clickMenu, goToRowEnd, linesOnPage, makeProject, newFolder, type OpenApp, press, test } from '../helpers/app';
import { fonts } from '../helpers/fonts';
import { script, type TestLine } from '../helpers/script';

const first: TestLine[] = [
  ['scene', 'INT. LIGHTHOUSE - NIGHT'],
  ['action', 'The lamp turns.'],
  ['character', 'MAEVE'],
  ['dialogue', 'Count the ships again.'],
  ['scene', 'EXT. ROCKS - NIGHT'],
  ['action', 'Foam and a single boot.'],
  ['scene', 'INT. STAIRWELL - NIGHT'],
  ['action', 'Two hundred steps, all of them wet.'],
];
const panel = (page: Page) => page.locator('.compare-body');
/** What it shows, one line each, with its sign. */
const shown = (page: Page) =>
  panel(page).locator('.compared').evaluateAll((rows) =>
    rows.map((row) => `${row.querySelector('.sign')!.textContent || '='} ${row.querySelector('.line')!.textContent}`),
  );
/** Keeps the draft as it is, then changes it: a new line, a line that's gone, and different words. */
async function revise(opened: OpenApp): Promise<void> {
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Revisions');
  await page.getByRole('button', { name: 'Start a Blue Revision' }).click();
  const line = (text: string) => page.locator('.script-body .line').filter({ hasText: text });
  await line('Count the ships again.').click();
  await goToRowEnd(opened);
  await page.keyboard.press('Backspace');
  await page.keyboard.type(', slowly.');
  await line('Two hundred steps').click();
  await goToRowEnd(opened);
  await page.keyboard.press('Enter');
  await page.keyboard.type('Somebody is counting them.');
  await line('Foam and a single boot.').click({ clickCount: 3 });
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
}

test('shows what’s new, gone and different since the last draft, and brings lines back', async ({ openFile }) => {
  const opened = await openFile(makeProject('Lamp', script(first)));
  const { page } = opened;
  await revise(opened);
  await page.getByRole('button', { name: 'Compare with First Draft' }).click();

  await expect.poll(() => shown(page)).toEqual([
    '= INT. LIGHTHOUSE - NIGHT',
    '= The lamp turns.',
    '= MAEVE',
    '− Count the ships again.',
    '+ Count the ships again, slowly.',
    '= EXT. ROCKS - NIGHT',
    '− Foam and a single boot.',
    '= INT. STAIRWELL - NIGHT',
    '= Two hundred steps, all of them wet.',
    '+ Somebody is counting them.',
  ]);
  await expect(panel(page).locator('.compared mark')).toHaveText([/slowly/]);
  await expect(panel(page).locator('.counts')).toContainText('+1 line added');
  await expect(panel(page).locator('.counts')).toContainText('−1 line taken out');
  await expect(panel(page).locator('.counts')).toContainText('1 line changed');

  // From one change to the next, and round again. Each is lit up in the script too.
  await press(opened, 'F7');
  await expect(panel(page).getByText('1 of 3')).toBeVisible();
  await expect(page.locator('.script-body .spotlight')).toHaveText('Count the ships again, slowly.');
  await panel(page).getByRole('button', { name: 'Next Change' }).click();
  await panel(page).getByRole('button', { name: 'Next Change' }).click();
  await expect(panel(page).getByText('3 of 3')).toBeVisible();
  await expect(page.locator('.script-body .spotlight')).toHaveText('Somebody is counting them.');
  await press(opened, 'Shift+F7');
  await expect(panel(page).getByText('2 of 3')).toBeVisible();

  const gone = panel(page).locator('.compared.removed').filter({ hasText: 'Foam' });
  await gone.hover();
  await gone.getByRole('button', { name: 'Bring Back' }).click();
  await expect.poll(() => linesOnPage(opened)).toContain('Foam and a single boot.');
  const old = panel(page).locator('.compared.removed').filter({ hasText: 'Count the ships' });
  await old.hover();
  await old.getByRole('button', { name: 'Bring Back' }).click();
  await expect.poll(() => shown(page)).toEqual(['= INT. STAIRWELL - NIGHT', '= Two hundred steps, all of them wet.', '+ Somebody is counting them.']);
  // Each one is a single step to undo.
  await page.getByRole('button', { name: 'Undo', exact: true }).last().click();
  await expect.poll(() => linesOnPage(opened)).toContain('Count the ships again, slowly.');
  expect(await linesOnPage(opened)).toContain('Foam and a single boot.');

  await panel(page).getByRole('button', { name: 'Show Everything' }).click();
  await expect.poll(async () => (await shown(page)).length).toBeGreaterThan(8);
  await page.getByRole('button', { name: 'Close Compare Changes' }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(page.locator('.spotlight')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Scenes' })).toBeVisible();
});

test('scenes that moved or went are shown whole, and can go back', async ({ openFile }) => {
  const opened = await openFile(makeProject('Lamp', script(first)));
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Revisions');
  await page.getByRole('button', { name: 'Start a Blue Revision' }).click();
  const scenes = page.locator('.scenes-body');
  await scenes.getByText('EXT. ROCKS').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Delete' }).first().click();
  await scenes.getByText('INT. STAIRWELL').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move Up' }).first().click();
  await expect.poll(() => linesOnPage(opened)).toEqual([
    'INT. STAIRWELL - NIGHT', 'Two hundred steps, all of them wet.', 'INT. LIGHTHOUSE - NIGHT', 'The lamp turns.', 'MAEVE', 'Count the ships again.',
  ]);
  await clickMenu(opened, 'File > Compare Changes');
  await expect(panel(page).locator('.scene-bar.removed')).toContainText('Scene 2 was taken out');
  await expect(panel(page).locator('.scene-bar.moved')).toHaveCount(1);
  await expect(panel(page).locator('.counts')).toContainText('1 scene moved');
  await panel(page).getByRole('button', { name: 'Move It Back' }).click();
  await panel(page).getByRole('button', { name: 'Bring Back Scene' }).click();
  await expect(panel(page)).toContainText('These two say exactly the same thing.');
  expect(await linesOnPage(opened)).toEqual(first.map((line) => (line as [string, string])[1]));
});

test('a script can be compared with a PDF of it, from the film’s page too', async ({ openFile }) => {
  const opened = await openFile(makeProject('Lamp', script([...first.slice(0, 3), ['dialogue', 'Count the ships.'], ...first.slice(4)])));
  const { page } = opened;
  const path = join(newFolder(), 'Lamp PINK.pdf');
  const sheets = makeSheets(script(first), { titlePage: false, sceneIds: null });
  writeFileSync(path, await makePdf(sheets, { title: 'Lamp', author: '', app: 'Test' }, fonts));
  await chooseFile(opened, path, () => clickMenu(opened, 'File > Import…'));
  await page.getByRole('dialog').getByRole('button', { name: 'Open for Reference' }).click();
  await page.locator('.notice', { hasText: '“Lamp PINK” looks like another draft of “Script 1”.' }).getByRole('button', { name: 'Compare Changes' }).click();
  const different = async () => (await shown(page)).filter((line) => !line.startsWith('='));
  await expect.poll(different).toEqual(['− Count the ships again.', '+ Count the ships.']);
  await expect(panel(page)).toContainText('“Lamp PINK” is a PDF, so a few differences may only come from how the pages were read.');

  await page.getByRole('button', { name: 'Film Page' }).click();
  const references = page.locator('.film-references');
  await references.getByText('Reference Scripts').click();
  await references.getByRole('button', { name: /Lamp PINK/ }).last().click();
  await page.getByRole('menuitem', { name: 'Compare Changes' }).click();
  await expect.poll(different).toEqual(['− Count the ships again.', '+ Count the ships.']);
});

test('two drafts from another app are recognised as the same script', async ({ openFile }) => {
  const opened = await openFile(makeProject('Lamp', script(first)));
  const { page } = opened;
  const path = join(newFolder(), 'Lamp BLUE.fountain');
  const older = script([...first.slice(0, 3), ['dialogue', 'Count the ships.'], ...first.slice(4)]);
  writeFileSync(path, exportScript(older, 'fountain'));
  await chooseFile(opened, path, () => clickMenu(opened, 'File > Import…'));
  await page.getByRole('dialog').getByRole('button', { name: 'As a Reference' }).click();
  await expect(page.getByText('“Lamp BLUE” looks like another draft of “Script 1”.')).toBeVisible();
  await page.getByRole('button', { name: 'Compare Changes' }).last().click();

  await expect(panel(page).getByLabel('Older draft')).toHaveValue(/^reference/);
  await expect(panel(page)).toContainText('These look like two drafts of the same script');
  await expect.poll(async () => (await shown(page)).filter((line) => !line.startsWith('='))).toEqual(['− Count the ships.', '+ Count the ships again.']);
  await panel(page).getByRole('button', { name: 'Swap the two drafts' }).click();
  await expect.poll(async () => (await shown(page)).filter((line) => !line.startsWith('='))).toEqual(['− Count the ships again.', '+ Count the ships.']);
  // It isn't the one you're writing, so there's nothing to bring back into it.
  await expect(panel(page).getByRole('button', { name: 'Bring Back' })).toHaveCount(0);
});

test('a draft can be chosen from the moment it’s finished, before the film’s saved', async ({ openFile }) => {
  const opened = await openFile(makeProject('Lamp', script(first)));
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Revisions');
  await page.getByRole('button', { name: 'Start a Blue Revision' }).click();
  // One press straight after the other, so there's no time to save in between.
  const chosen = await page.evaluate(async () => {
    for (const name of ['Start a Pink Revision', 'Compare with Blue Revision']) {
      [...document.querySelectorAll('button')].find((button) => button.textContent === name)!.click();
      await new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn)));
    }
    return [...document.querySelectorAll<HTMLSelectElement>('.sight-menu select')].map((list) => list.selectedOptions[0]!.text);
  });
  expect(chosen).toEqual(['Blue Revision', 'Script 1 (Pink Revision, now)']);
});
