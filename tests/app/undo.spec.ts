import { expect } from '@playwright/test';
import { listScenes } from '../../src/shared/script/scenes';
import { clickMenu, goToRowEnd, linesOnPage, makeProject, type OpenApp, paste, placeOf, press, savedScript, test } from '../helpers/app';
import { script } from '../helpers/script';

const film = () => makeProject('Kite', script([['scene', 'EXT. HILL - DAY'], ['action', 'A kite climbs.']]));
const start = ['EXT. HILL - DAY', 'A kite climbs.'];
const wetter = ['EXT. HILL - DAY', 'A kite climbs. Rain.'];

/** Adds a little to the script in one step, so there's something for Undo to take back. */
async function write(opened: OpenApp): Promise<void> {
  const { x, y } = await placeOf(opened, 'A kite');
  await opened.page.mouse.click(x, y);
  await goToRowEnd(opened);
  await paste(opened, ' Rain.');
  await expect.poll(() => linesOnPage(opened)).toEqual(wetter);
}

test('Undo in a box takes back what you typed there, and then whatever you did before it', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  const synopsis = page.getByRole('region', { name: 'Inspector' }).getByLabel('Synopsis');
  await write(opened);

  // You haven't typed in this one, so it's the script's turn, and you stay where you are.
  await synopsis.click();
  await press(opened, 'Mod+Z');
  await expect.poll(() => linesOnPage(opened)).toEqual(start);
  await expect(synopsis).toBeFocused();
  await press(opened, 'Mod+Shift+Z');
  await expect.poll(() => linesOnPage(opened)).toEqual(wetter);

  await page.keyboard.type('Up it goes.');
  await press(opened, 'Mod+Z');
  await expect(synopsis).toHaveValue('');
  expect(await linesOnPage(opened)).toEqual(wetter);
  await press(opened, 'Mod+Z');
  await expect.poll(() => linesOnPage(opened)).toEqual(start);
  // There's nothing before that, so it does nothing at all.
  await press(opened, 'Mod+Z');
  expect(await linesOnPage(opened)).toEqual(start);
  await press(opened, 'Mod+Shift+Z');
  await press(opened, 'Mod+Shift+Z');
  await expect(synopsis).toHaveValue('Up it goes.');
  expect(await linesOnPage(opened)).toEqual(wetter);
  await expect.poll(async () => listScenes(await savedScript(opened))[0]!.info.synopsis).toBe('Up it goes.');
});

test('a search and a dialog have steps of their own, and never touch the script', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await write(opened);

  const search = page.getByPlaceholder('Search scenes');
  await search.click();
  await page.keyboard.type('hill');
  await press(opened, 'Mod+Z');
  await expect(search).toHaveValue('');
  await press(opened, 'Mod+Shift+Z');
  await expect(search).toHaveValue('hill');
  expect(await linesOnPage(opened)).toEqual(wetter);
  await search.fill('');

  await clickMenu(opened, 'View > Workspace > Save Workspace…');
  const name = page.getByRole('dialog').getByRole('textbox');
  await name.fill('Mornings');
  // What you type after a pause is a step of its own.
  await page.waitForTimeout(800);
  await page.keyboard.type(' only');
  await press(opened, 'Mod+Z');
  await expect(name).toHaveValue('Mornings');
  // However many times you press it.
  for (let time = 0; time < 4; time++) await press(opened, 'Mod+Z');
  expect(await linesOnPage(opened)).toEqual(wetter);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await linesOnPage(opened)).toEqual(wetter);
});
