import { expect } from '@playwright/test';
import { clickMenu, goToRowEnd, makeProject, newScript, press, savedFilms, test } from '../helpers/app';
import { script } from '../helpers/script';

const film = script([['scene', 'INT. ROOM - DAY'], ['action', 'Rain.']]);

test('a script that’s never written in doesn’t stay', async ({ openApp }) => {
  const opened = await openApp();
  const { page } = opened;
  await newScript(opened);
  await expect(page.locator('.save-state')).toContainText(/^Saved at/);
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Recent' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Untitled' })).toHaveCount(0);
  expect(await savedFilms(opened)).toEqual([]);
});

test('clicking the name renames the project and its file', async ({ openApp }) => {
  const opened = await openApp();
  const { page } = opened;
  await newScript(opened);
  await page.keyboard.type('int. attic - night');
  await page.locator('.project-name').click();
  await page.keyboard.type('Attic');
  await page.keyboard.press('Enter');
  await expect(page.locator('.project-name')).toHaveText('Attic');
  // Straight back to writing, with nothing added by the Enter that finished the name.
  await expect(page.locator('.line')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await page.keyboard.type('Dust.');
  await expect(page.locator('.save-state')).toContainText(/^Saved at/);
  expect(await savedFilms(opened)).toEqual(['Attic']);
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'Attic' }).click();
  await expect(page.locator('.line')).toHaveText(['int. attic - night', 'Dust.']);
});

test('restores a backup, and Undo brings back the newer version', async ({ openFile }) => {
  const opened = await openFile(makeProject('Film', film));
  const { page } = opened;
  await page.locator('.line').last().click();
  await goToRowEnd(opened);
  await page.keyboard.type(' Newer.');
  await expect(page.locator('.save-state')).toContainText(/^Saved at/);

  await clickMenu(opened, 'File > Restore Backup…');
  await page.getByRole('button', { name: 'Restore', exact: true }).first().click();
  await expect(page.locator('.line').last()).toHaveText('Rain.');
  await press(opened, 'Mod+Z');
  await expect(page.locator('.line').last()).toHaveText('Rain. Newer.');
});
