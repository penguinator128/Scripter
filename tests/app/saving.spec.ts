import { rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import {
  answerQuestions,
  answerSaveDialog,
  clickMenu,
  closeWindow,
  goToRowEnd,
  linesOnPage,
  makeProject,
  newFolder,
  press,
  readProject,
  stopSuddenly,
  test,
} from '../helpers/app';
import { lineTexts, script } from '../helpers/script';

const film = () => script([['scene', 'INT. ROOM - DAY'], ['action', 'Rain.']]);
const wordsIn = (path: string) => lineTexts(readProject(path)).map(([, text]) => text);

test('offers unsaved work back after a crash', async ({ openApp }) => {
  const first = await openApp();
  await first.page.getByRole('button', { name: 'New Script' }).click();
  await first.page.keyboard.type('int. attic - night');
  await expect(first.page.locator('.save-state')).toContainText('Kept safe');
  await stopSuddenly(first);

  const second = await openApp({ folder: first.folder });
  await second.page.getByRole('button', { name: /Recover “Untitled”/ }).click();
  expect(await linesOnPage(second)).toEqual(['int. attic - night']);

  const path = join(newFolder(), 'Attic.scripter');
  await answerSaveDialog(second, path);
  await press(second, 'Mod+S');
  await expect(second.page.locator('.save-state')).toContainText(/^Saved \d/);
  expect(wordsIn(path)).toEqual(['int. attic - night']);
  await stopSuddenly(second);

  // Once it's saved as a file, there's nothing left to recover.
  const third = await openApp({ folder: first.folder });
  await expect(third.page.getByRole('button', { name: 'Attic' })).toBeVisible();
  await expect(third.page.getByRole('button', { name: /Recover/ })).toHaveCount(0);
});

test('saves by itself, so a crash loses nothing you can see is saved', async ({ openFile }) => {
  const path = makeProject('Film', film());
  const opened = await openFile(path);
  await opened.page.locator('.line').last().click();
  await goToRowEnd(opened);
  await opened.page.keyboard.type(' Then thunder.');
  await expect(opened.page.locator('.save-state')).toContainText(/^Saved \d/);
  await stopSuddenly(opened);
  expect(wordsIn(path)).toEqual(['INT. ROOM - DAY', 'Rain. Then thunder.']);
});

test('asks before closing a script that has no file, and keeps it either way', async ({ openApp }) => {
  const opened = await openApp();
  const { page } = opened;
  await page.getByRole('button', { name: 'New Script' }).click();
  await page.keyboard.type('int. shed - dawn');

  await answerQuestions(opened, 'Cancel');
  await closeWindow(opened);
  await page.waitForTimeout(300);
  await page.keyboard.type('!');
  expect(await linesOnPage(opened)).toEqual(['int. shed - dawn!']);

  await answerQuestions(opened, "Don't Save");
  await press(opened, 'Mod+N');
  await expect(page.locator('.line')).toHaveText('');
  await clickMenu(opened, 'File > Restore Backup…');
  await page.getByRole('button', { name: /Show backups of other projects/ }).click();
  await page.getByRole('button', { name: 'Open a Copy' }).click();
  await expect(page.locator('.line')).toHaveText('int. shed - dawn!');
});

test("never drops your words when the project's file goes missing", async ({ openFile }) => {
  const path = makeProject('Film', film());
  const opened = await openFile(path);
  const { page } = opened;
  await expect(page.locator('.line')).toHaveCount(2);
  await rename(path, `${path}.moved`);
  await page.locator('.line').last().click();
  await goToRowEnd(opened);
  await page.keyboard.type(' More.');
  await expect(page.locator('.save-state')).toContainText('File not found');

  await closeWindow(opened);
  await expect(page.getByRole('dialog')).toContainText('safe in a recovery copy');
  await page.getByRole('button', { name: 'Go Back' }).click();
  const newPath = join(newFolder(), 'Film again.scripter');
  await answerSaveDialog(opened, newPath);
  await page.locator('.save-state').click();
  await expect(page.locator('.save-state')).toContainText(/^Saved \d/);
  expect(wordsIn(newPath)).toEqual(['INT. ROOM - DAY', 'Rain. More.']);
});

test('restores a backup, and Undo brings back the newer version', async ({ openFile }) => {
  const path = makeProject('Film', film());
  const opened = await openFile(path);
  const { page } = opened;
  await page.locator('.line').last().click();
  await goToRowEnd(opened);
  await page.keyboard.type(' Newer.');
  await expect(page.locator('.save-state')).toContainText(/^Saved \d/);

  await clickMenu(opened, 'File > Restore Backup…');
  await page.getByRole('button', { name: 'Restore', exact: true }).first().click();
  await expect(page.locator('.line').last()).toHaveText('Rain.');
  await press(opened, 'Mod+Z');
  await expect(page.locator('.line').last()).toHaveText('Rain. Newer.');
});

test('opens a project that was double-clicked, and explains one it can’t open', async ({ openApp }) => {
  const opened = await openApp();
  const { app, page } = opened;
  await expect(page.getByRole('button', { name: 'New Script' })).toBeVisible();
  // What the app is told when it's already running and a project is double-clicked.
  const doubleClick = (path: string) =>
    app.evaluate(({ app }, path) => void app.emit('second-instance', {}, ['app', path]), path);

  await doubleClick(makeProject('Film', film()));
  await expect(page.locator('.project-name')).toHaveText('Film');

  const damaged = join(newFolder(), 'Damaged.scripter');
  await writeFile(damaged, 'not a project');
  await doubleClick(damaged);
  await expect(page.getByRole('dialog')).toContainText('damaged');
  await page.getByRole('button', { name: 'OK' }).click();
  await expect(page.locator('.project-name')).toHaveText('Film');
});
