import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { startingCategories } from '../../src/shared/film/items';
import { settingsOf } from '../../src/shared/script/schema';
import { tagsIn } from '../../src/shared/script/tags';
import {
  clickMenu, linesOnPage, makeProject, newFolder, type OpenApp, placeOf, press, savedScript, savedText, saveTo, selectWords, test,
} from '../helpers/app';
import { readPdf } from '../helpers/read-pdf';
import { script, type TestLine } from '../helpers/script';

const ferry: TestLine[] = [
  ['scene', 'EXT. HARBOUR - DAWN'], ['action', 'Edie shelters under a red umbrella.'],
  ['character', 'EDIE'], ['dialogue', 'It was here a minute ago.'],
  ['scene', 'INT. FERRY - DAY'], ['action', 'The red umbrella drips by the door. A gull taps the glass.'],
  ['character', 'SOL'], ['dialogue', 'Is that a red umbrella or a small boat?'],
];
const openFerry = (openFile: (path: string) => Promise<OpenApp>, name = 'The Last Ferry') => openFile(makeProject(name, script(ferry)));

const panel = ({ page }: OpenApp) => page.locator('.elements');
const inspector = ({ page }: OpenApp) => page.getByRole('region', { name: 'Inspector', exact: true });
const words = (opened: OpenApp, text: string) => opened.page.locator('.ProseMirror .line', { hasText: text }).first();

async function tagFromMenu(opened: OpenApp, text: string, category: string): Promise<void> {
  const { page } = opened;
  const { x, y } = await selectWords(opened, text);
  await page.mouse.click(x, y, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Tag Element' }).click();
  await page.getByRole('menuitemradio', { name: category }).click();
}

test('tagging some words puts them on the list, and offers to tag the others', async ({ openFile }) => {
  const opened = await openFerry(openFile);
  const { page } = opened;
  const before = await linesOnPage(opened);
  await tagFromMenu(opened, 'red umbrella', 'Props');
  await expect(page.locator('.tagged')).toHaveText(['red umbrella']);
  await expect(page.locator('.notice')).toContainText('“red umbrella” is in Props. It’s in 2 other places too.');
  await page.getByRole('button', { name: 'Tag Those Too' }).click();
  await expect(page.locator('.tagged')).toHaveCount(3);
  // One step takes back all of them, and another takes back the first.
  await words(opened, 'It was here').click();
  await press(opened, 'Mod+Z');
  await expect(page.locator('.tagged')).toHaveCount(1);
  await press(opened, 'Mod+Z');
  await expect(page.locator('.tagged')).toHaveCount(0);
  await press(opened, 'Mod+Shift+Z');
  await press(opened, 'Mod+Shift+Z');
  await expect(page.locator('.tagged')).toHaveCount(3);
  expect(await linesOnPage(opened)).toEqual(before);

  // The keyboard way, for the word the cursor's in, with a category of your own.
  const glass = await placeOf(opened, 'glass');
  await page.mouse.click(glass.left + 8, glass.y);
  await press(opened, 'Mod+Shift+E');
  await expect(page.getByRole('menu', { name: 'Tag Element' })).toContainText('“glass”');
  await page.getByRole('menuitem', { name: 'New Category…' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Breakables');
  await page.keyboard.press('Enter');
  await expect(page.locator('.tagged')).toHaveText(['red umbrella', 'red umbrella', 'glass', 'red umbrella']);

  // Clicking a tagged word shows all about it, and its tag can come off again.
  await page.locator('.tagged', { hasText: 'glass' }).click();
  const element = inspector(opened).getByRole('region', { name: 'Element', exact: true });
  await expect(element.getByLabel('Name')).toHaveValue('glass');
  await expect(element.getByLabel('Category')).toHaveValue(/.+/);
  await page.locator('.tagged', { hasText: 'glass' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Tag Element' }).click();
  await expect(page.getByRole('menuitemradio', { name: 'Breakables' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('menuitem', { name: 'Remove Tag' }).click();
  await expect(page.locator('.tagged')).toHaveCount(3);

  // The colours can be hidden, and the tags stay.
  await expect(page.locator('.desk')).toHaveAttribute('data-tags', 'true');
  await clickMenu(opened, 'View > Tag Colours');
  await expect(page.locator('.desk')).not.toHaveAttribute('data-tags');
  await expect.poll(async () => settingsOf(await savedScript(opened)).itemCategories.at(-1)!.name).toBe('Breakables');
  await expect.poll(async () => tagsIn(await savedScript(opened)).map(({ text }) => text)).toEqual(['red umbrella', 'red umbrella', 'red umbrella']);
  expect(settingsOf(await savedScript(opened)).items.map(({ name }) => name)).toEqual(['red umbrella']);
});

test('the Elements list can be filled in, sorted, searched and jumped from', async ({ openFile }) => {
  const opened = await openFerry(openFile);
  const { page } = opened;
  await tagFromMenu(opened, 'gull', 'Animals');
  await clickMenu(opened, 'View > Panels > Elements');
  const list = panel(opened);
  // Everyone who speaks is there by themselves.
  await expect(list.locator('.person')).toHaveCount(2);

  await list.getByLabel('Add an element').fill('Gaffer tape');
  await list.getByLabel('Its category').selectOption('Equipment');
  await page.keyboard.press('Enter');
  if (!(await list.getByLabel('Name, Gaffer tape').isVisible())) await list.getByRole('button', { name: 'Add', exact: true }).click();
  await list.getByLabel('Quantity, Gaffer tape').fill('3 rolls');
  await list.getByLabel('Cost, Gaffer tape').fill('$12.50');
  await list.getByLabel('Status, Gaffer tape').selectOption('Need');
  await list.getByLabel('Who’s bringing it, gull').fill('Sunny');
  await list.getByLabel('Cost, gull').fill('$7.50');
  await list.getByLabel('Notes, gull').click();
  await expect(list.getByRole('status')).toHaveText('4 elements · $20');

  // It's the same element in the Inspector.
  const element = inspector(opened).getByRole('region', { name: 'Element', exact: true });
  await expect(element.getByLabel('Name')).toHaveValue('gull');
  await expect(element.getByLabel('Who’s bringing it')).toHaveValue('Sunny');
  await element.getByLabel('Description').fill('Or a very good puppet');
  await element.getByLabel('Name').click();
  await expect(list.getByLabel('Description, gull')).toHaveValue('Or a very good puppet');
  await element.getByLabel('Add it to a scene').selectOption({ label: '1. EXT. HARBOUR - DAWN' });
  await expect(list.locator('tr', { has: page.getByLabel('Name, gull') }).locator('.chip')).toHaveText(['1', '2']);

  await list.getByLabel('Search elements').fill('sun');
  await expect(list.getByRole('status')).toHaveText('1 of 4 elements · $7.50');
  await list.getByLabel('Search elements').fill('');
  await list.getByLabel('Show scene').selectOption({ label: 'Not in a scene' });
  await expect(list.locator('tbody tr:not(.group-row)')).toHaveCount(1);
  await list.getByLabel('Show scene').selectOption({ label: 'All scenes' });
  await list.getByLabel('Group by').selectOption('scene');
  await expect(list.locator('.group-row')).toHaveText(['1. EXT. HARBOUR - DAWN 2', '2. INT. FERRY - DAY 2', 'Not in a Scene 1']);
  await list.locator('.group-row').nth(1).getByRole('button').click();
  await expect(page.locator('.status-bar')).toContainText('Scene 2');

  // Filling the window, then a scene's number goes back to the script.
  await page.getByRole('button', { name: 'Fill the window with Elements' }).click();
  await expect(page.locator('.desk')).toBeHidden();
  await list.getByRole('button', { name: 'Scene 1, EXT. HARBOUR - DAWN' }).first().click();
  await expect(page.locator('.desk')).toBeVisible();
  await expect(page.locator('.status-bar')).toContainText('Scene 1');

  // And it's all in the film.
  await expect.poll(async () => settingsOf(await savedScript(opened)).items).toMatchObject([
    { name: 'gull', category: 'animals', who: 'Sunny', description: 'Or a very good puppet', scenes: [expect.any(String)] },
    { name: 'Gaffer tape', category: 'equipment', quantity: '3 rolls', status: 'Need' },
  ]);
});

test('packing for some scenes, and everything as a PDF or a spreadsheet', async ({ openFile }) => {
  const opened = await openFerry(openFile);
  const { page } = opened;
  const folder = newFolder();
  await tagFromMenu(opened, 'red umbrella', 'Props');
  await tagFromMenu(opened, 'gull', 'Animals');
  await clickMenu(opened, 'View > Panels > Elements');
  const list = panel(opened);
  await list.getByRole('button', { name: 'Packing', exact: true }).click();
  await expect(list.getByRole('status')).toHaveText('0 of 2 packed');
  await list.getByRole('button', { name: 'Scene 2, INT. FERRY - DAY' }).click();
  await expect(list.getByRole('checkbox')).toHaveCount(1);
  await list.getByRole('checkbox', { name: 'gull' }).check();
  await expect(list.getByRole('status')).toHaveText('1 of 1 packed');
  // The panel's Export button starts with the list you're looking at.
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Export Elements…' }).click();
  await expect(dialog.getByRole('radio', { name: 'Packing Checklist' })).toBeChecked();
  await expect(dialog.getByRole('img', { name: 'Page 1 of 1' })).toContainText('gull');
  await expect(dialog.getByRole('img', { name: 'Page 1 of 1' })).not.toContainText('red umbrella');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await list.getByRole('button', { name: 'Everything', exact: true }).click();
  await expect(list.getByLabel('Status, gull')).toHaveValue('Packed');
  await list.getByLabel('Show scene').selectOption('1. EXT. HARBOUR - DAWN');
  await page.getByRole('button', { name: 'Export Elements…' }).click();
  await expect(dialog.getByRole('img', { name: 'Page 1 of 1' })).toContainText('red umbrella');
  await expect(dialog.getByRole('img', { name: 'Page 1 of 1' })).not.toContainText('gull');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await list.getByLabel('Show scene').selectOption('All scenes');

  await page.getByRole('button', { name: 'Export Elements…' }).click();
  await expect(dialog.getByRole('img', { name: 'Page 1 of 1' })).toContainText('red umbrella');
  await expect(dialog.getByRole('img', { name: 'Page 1 of 1' })).toContainText('gull');
  const spreadsheet = join(folder, 'list.csv');
  await saveTo(opened, spreadsheet, () => dialog.getByRole('button', { name: 'Save Spreadsheet…' }).click());
  await expect(page.locator('.notice')).toContainText(savedText(opened, opened.isWebsite ? 'The Last Ferry - Element List.csv' : 'list.csv'));
  const rows = readFileSync(spreadsheet, 'utf8').trim().split('\r\n');
  expect(rows[0]).toContain('Element,Category,Description,Quantity');
  expect(rows.slice(1).map((row) => row.split(',').slice(0, 2))).toEqual([['red umbrella', 'Props'], ['EDIE', 'Cast'], ['SOL', 'Cast'], ['gull', 'Animals']]);

  await clickMenu(opened, 'File > Export Elements…');
  await dialog.getByRole('radio', { name: 'Breakdown Sheets' }).check();
  await expect(dialog.getByRole('img', { name: 'Page 2 of 2' })).toContainText('INT. FERRY - DAY');
  const pdf = join(folder, 'breakdown.pdf');
  await saveTo(opened, pdf, () => dialog.getByRole('button', { name: 'Save PDF…' }).click());
  await expect(dialog).toBeHidden();
  const { title, pages } = await readPdf(readFileSync(pdf));
  expect(title).toBe('The Last Ferry - Breakdown Sheets');
  expect(pages.map(({ width }) => Math.round(width))).toEqual([595, 595]);
  expect(pages[0]!.rows.join('\n')).toContain('red umbrella');
  expect(pages[1]!.rows.join('\n')).toContain('gull');
});

test('categories can be renamed, recoloured, added and deleted', async ({ openFile }) => {
  const opened = await openFerry(openFile);
  const { page } = opened;
  await tagFromMenu(opened, 'gull', 'Animals');
  await clickMenu(opened, 'View > Panels > Elements');
  const list = panel(opened);
  await list.getByRole('button', { name: 'Categories…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Categories' });
  await dialog.getByRole('button', { name: 'Delete Animals' }).click();
  await dialog.getByRole('button', { name: 'Add a Category' }).click();
  await page.keyboard.type('Puppets');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(list.locator('.group-row')).toHaveText(['Cast 2', 'No Category 1']);
  await list.getByLabel('Category, gull').isHidden();
  await list.getByLabel('Group by').selectOption('status');
  await list.getByLabel('Category, gull').selectOption('Puppets');
  await list.getByLabel('Group by').selectOption('category');
  await expect(list.locator('.group-row')).toHaveText(['Cast 2', 'Puppets 1']);
  // The usual ones can come back.
  await list.getByRole('button', { name: 'Categories…' }).click();
  await dialog.getByRole('button', { name: 'Bring Back the Usual Ones' }).click();
  await expect(dialog.locator('li')).toHaveCount(startingCategories.length + 1);
});
