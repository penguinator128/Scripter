import { existsSync } from 'node:fs';
import { readdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import {
  answerSaveDialog,
  clickMenu,
  closeWindow,
  goToRowEnd,
  linesOnPage,
  makeProject,
  newFolder,
  newScript,
  press,
  projectsFolder,
  readProject,
  stopSuddenly,
  test,
} from '../helpers/app';
import { lineTexts, script } from '../helpers/script';

const film = () => script([['scene', 'INT. ROOM - DAY'], ['action', 'Rain.']]);
const wordsIn = (path: string) => lineTexts(readProject(path)).map(([, text]) => text);

test('a new script has its own file at once, and force-quitting mid-sentence loses a second at most', async ({ openApp }) => {
  const first = await openApp();
  await newScript(first);
  const path = join(projectsFolder(first), 'Untitled.scripter');
  await expect.poll(() => existsSync(path)).toBe(true);
  await expect(first.page.locator('.save-state')).toContainText(/^Saved at/);

  const sentence = 'The kettle clicks off and nobody moves, because the light on the landing has just gone out.';
  await first.page.keyboard.type(sentence, { delay: 40 });
  await stopSuddenly(first);

  // It opens again by itself, with nothing to find or press.
  const second = await openApp({ folder: first.folder });
  await expect(second.page.getByText('stopped suddenly')).toBeVisible();
  const [recovered] = await linesOnPage(second);
  expect(sentence.startsWith(recovered!)).toBe(true);
  // At 25 letters a second, this is about a second and a half of typing.
  expect(sentence.length - recovered!.length).toBeLessThan(38);

  // It carries on in the same file.
  await second.page.keyboard.type(' Then a creak.');
  await expect(second.page.locator('.save-state')).toContainText(/^Saved at/);
  await expect.poll(() => wordsIn(path)[0]).toContain('Then a creak.');

  // After closing in the usual way, it starts at the first screen, and nothing needs recovering.
  await closeWindow(second);
  await second.app.waitForEvent('close').catch(() => {});
  const third = await openApp({ folder: first.folder });
  await expect(third.page.getByRole('button', { name: 'Untitled' })).toBeVisible();
  await expect(third.page.getByText('kept safe')).toHaveCount(0);
});

test('a script that’s never written in doesn’t leave a file behind', async ({ openApp }) => {
  const opened = await openApp();
  const { page } = opened;
  await newScript(opened);
  await expect(page.locator('.save-state')).toContainText(/^Saved at/);
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Recent' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Untitled' })).toHaveCount(0);
  expect(await readdir(projectsFolder(opened))).toEqual([]);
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
  // Straight back to writing.
  await page.keyboard.press('Enter');
  await page.keyboard.type('Dust.');
  await expect(page.locator('.save-state')).toContainText(/^Saved at/);
  expect(await readdir(projectsFolder(opened))).toEqual(['Attic.scripter']);
  expect(wordsIn(join(projectsFolder(opened), 'Attic.scripter'))).toEqual(['int. attic - night', 'Dust.']);
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'Attic' }).click();
  await expect(page.locator('.line')).toHaveText(['int. attic - night', 'Dust.']);
});

test('says so plainly when it can’t save, keeps the words safe, and lets you choose a place', async ({ openApp }) => {
  const folder = newFolder();
  const blocked = join(folder, 'not-a-folder');
  await writeFile(blocked, '');
  const opened = await openApp({ folder, preferences: { projectsFolder: blocked } });
  const { page } = opened;
  await newScript(opened);
  await page.keyboard.type('int. shed - dawn');
  await expect(page.locator('.save-state')).toContainText('Couldn’t save');
  // Long enough for the copy that's kept as you type.
  await page.waitForTimeout(1500);
  await stopSuddenly(opened);

  const again = await openApp({ folder });
  await expect(again.page.locator('.line')).toHaveText('int. shed - dawn');
  const path = join(newFolder(), 'Shed.scripter');
  await answerSaveDialog(again, path);
  await again.page.getByRole('button', { name: 'Couldn’t save' }).click();
  await expect(again.page.locator('.save-state')).toContainText(/^Saved at/);
  await expect(again.page.locator('.project-name')).toHaveText('Shed');
  expect(wordsIn(path)).toEqual(['int. shed - dawn']);
});

test('saves by itself, so a crash loses nothing you can see is saved', async ({ openFile }) => {
  const path = makeProject('Film', film());
  const opened = await openFile(path);
  await opened.page.locator('.line').last().click();
  await goToRowEnd(opened);
  await opened.page.keyboard.type(' Then thunder.');
  await expect(opened.page.locator('.save-state')).toContainText(/^Saved at/);
  await stopSuddenly(opened);
  expect(wordsIn(path)).toEqual(['INT. ROOM - DAY', 'Rain. Then thunder.']);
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
  await expect(page.locator('.save-state')).toContainText('Couldn’t save');

  await closeWindow(opened);
  await expect(page.getByRole('dialog')).toContainText('safe in a recovery copy');
  await page.getByRole('button', { name: 'Go Back' }).click();
  const newPath = join(newFolder(), 'Film again.scripter');
  await answerSaveDialog(opened, newPath);
  await page.locator('.save-state').click();
  await expect(page.locator('.save-state')).toContainText(/^Saved at/);
  expect(wordsIn(newPath)).toEqual(['INT. ROOM - DAY', 'Rain. More.']);
});

test('restores a backup, and Undo brings back the newer version', async ({ openFile }) => {
  const path = makeProject('Film', film());
  const opened = await openFile(path);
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
