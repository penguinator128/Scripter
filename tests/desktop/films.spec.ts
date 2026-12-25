import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { comeBack, filmCard, goHome, linesOnPage, makeProject, newFolder, projectsFolder, startWriting, test } from '../helpers/app';
import { script } from '../helpers/script';

const film = () => script([['scene', 'INT. ROOM - DAY'], ['action', 'Rain.']]);

test('lists every film in your folder, from any version, and says which files it couldn’t read', async ({ openApp }) => {
  const folder = newFolder();
  const projects = projectsFolder({ folder });
  mkdirSync(join(projects, 'Uni'), { recursive: true });
  cpSync('tests/files/made-in-0.1.scripter', join(projects, 'Old Boat.scripter'));
  cpSync('tests/files/made-in-0.2.scripter', join(projects, 'Uni', 'Newer Boat.scripter'));
  writeFileSync(join(projects, 'Broken.scripter'), 'half a file');
  // One from somewhere else stays on the list once it's been opened.
  const elsewhere = makeProject('Attic', film());

  const opened = await openApp({ folder, args: [elsewhere] });
  const { page } = opened;
  await page.locator('.film-page').waitFor();
  await goHome(opened);
  await expect(page.locator('.home .film b')).toHaveCount(3);
  await expect(filmCard(opened, 'Old Boat')).toContainText('1 page');
  await expect(filmCard(opened, 'Attic')).toBeVisible();
  await page.getByText('1 file couldn’t be read').click();
  await expect(page.locator('.home-problems')).toContainText('Broken:');

  // Only looking at them changes nothing, even when they're from an older version.
  await filmCard(opened, 'Old Boat').click();
  await expect(page.getByRole('region', { name: 'Scripts' }).locator('.film-list b')).toHaveText(['Script 1']);
  await startWriting(opened);
  await expect.poll(async () => (await linesOnPage(opened)).length).toBe(16);
  await goHome(opened);
  const untouched = readFileSync(join(projects, 'Uni', 'Newer Boat.scripter'));
  expect(untouched.equals(readFileSync('tests/files/made-in-0.2.scripter'))).toBe(true);

  // One you put in the folder yourself is there when you come back to the window.
  cpSync(makeProject('Cellar', film()), join(projects, 'Cellar.scripter'));
  await comeBack(page);
  await expect(filmCard(opened, 'Cellar')).toBeVisible();
});

test('deleting a film moves its file to the Bin, after asking', async ({ openApp }) => {
  const folder = newFolder();
  const projects = projectsFolder({ folder });
  mkdirSync(projects, { recursive: true });
  const path = join(projects, 'Boat.scripter');
  cpSync(makeProject('Boat', film()), path);
  const opened = await openApp({ folder });
  const { app, page } = opened;
  // Notes what would go, so tests never fill up a real Bin.
  await app.evaluate(({ shell }) => {
    shell.trashItem = async (path) => void ((globalThis as { binned?: string }).binned = path);
  });
  const askToDelete = async () => {
    await filmCard(opened, 'Boat').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Delete…' }).click();
  };
  await askToDelete();
  await page.getByRole('dialog', { name: 'Delete “Boat”?' }).getByRole('button', { name: 'Cancel' }).click();
  expect(await app.evaluate(() => (globalThis as { binned?: string }).binned)).toBeUndefined();

  await askToDelete();
  await rm(path);
  await page.getByRole('dialog').getByRole('button', { name: /^Move to/ }).click();
  await expect(page.getByText(/“Boat” is in the (Recycle )?Bin\./)).toBeVisible();
  expect(await app.evaluate(() => (globalThis as { binned?: string }).binned)).toBe(path);
  await expect(filmCard(opened, 'Boat')).toHaveCount(0);
  expect(existsSync(path)).toBe(false);
});
