import { existsSync } from 'node:fs';
import { copyFile, mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import {
  answerSaveDialog,
  clickMenu,
  closeApp,
  closeWindow,
  filmCard,
  goHome,
  goToRowEnd,
  linesOnPage,
  makeProject,
  newFolder,
  newScript,
  type OpenApp,
  press,
  projectsFolder,
  readProject,
  savedSettings,
  startWriting,
  stopSuddenly,
  test,
} from '../helpers/app';
import { lineTexts, script } from '../helpers/script';

const film = () => script([['scene', 'INT. ROOM - DAY'], ['action', 'Rain.']]);
const wordsIn = (path: string) => lineTexts(readProject(path)).map(([, text]) => text);
/** Keeps the app waiting for a file, the way a very slow disk does. Gives back what lets it carry on. */
async function holdUp({ app }: OpenApp, work: 'readFile' | 'open', name: string): Promise<() => Promise<void>> {
  await app.evaluate((_, [work, name]) => {
    const files = process.getBuiltinModule('node:fs/promises') as unknown as Record<string, (...all: unknown[]) => unknown>;
    const usual = files[work]!;
    const held = new Promise<void>((letGo) => Object.assign(globalThis, { letGo }));
    files[work] = async (...all) => {
      if (String(all[0]).includes(name)) await held;
      return usual(...all);
    };
  }, [work, name] as const);
  return () => app.evaluate(() => (globalThis as unknown as { letGo: () => void }).letGo());
}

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
  await closeApp(second);
  const third = await openApp({ folder: first.folder });
  await expect(filmCard(third, 'Untitled')).toBeVisible();
  await expect(third.page.getByText('kept safe')).toHaveCount(0);
});

test('a window that’s closed while it’s still opening just closes', async ({ openApp }) => {
  // The first time a new version's used, it takes a moment longer.
  await closeApp(await openApp({ lastVersion: '0.1.0' }));
});

test('settings you change just before closing are kept, even when the disk is slow', async ({ openApp }) => {
  const opened = await openApp();
  const { app, page } = opened;
  await app.evaluate(() => {
    const files = process.getBuiltinModule('node:fs/promises');
    const { open } = files;
    files.open = async (...file) => {
      await new Promise((done) => setTimeout(done, 700));
      return open(...file);
    };
  });
  await page.getByRole('button', { name: 'Settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('navigation').getByRole('button', { name: 'Appearance' }).click();
  await settings.getByRole('button', { name: 'Light', exact: true }).click();
  for (const lightness of ['20', '40', '60']) await settings.getByLabel('Lightness').fill(lightness);
  await settings.getByLabel('Interface size').selectOption('125%');
  await closeApp(opened);
  expect(await savedSettings(opened)).toMatchObject({ theme: 'light', lightness: 60, interfaceSize: 1.25 });
});

test('a film you start while it’s still finding the others is left alone', async ({ openApp }) => {
  // Nothing can be saved in here, so leaving the film would ask you about it.
  const blocked = join(newFolder(), 'not-a-folder');
  await writeFile(blocked, '');
  const opened = await openApp({ preferences: { projectsFolder: blocked } });
  const { page } = opened;
  await page.locator('.home').waitFor();
  const letGo = await holdUp(opened, 'open', 'films.json');
  await page.reload();
  await newScript(opened);
  await page.keyboard.type('int. shed - dawn');
  await letGo();
  await page.waitForTimeout(1000);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await linesOnPage(opened)).toEqual(['int. shed - dawn']);
});

test('what you open while your last film’s opening by itself stays open', async ({ openApp }) => {
  const recent = ['Orchard', 'Kettle'].map((name) => makeProject(name, film()));
  const opened = await openApp({ preferences: { openLast: true, recent } });
  const { page } = opened;
  await expect(page.locator('.project-name')).toHaveText('Orchard');
  await goHome(opened);
  for (const [last, yours, button] of [
    ['Orchard', 'Kettle', filmCard(opened, 'Kettle')],
    ['Kettle', 'Untitled', page.getByRole('button', { name: 'New Film' })],
  ] as const) {
    const letGo = await holdUp(opened, 'readFile', last);
    await page.reload();
    await expect(filmCard(opened, last)).toBeVisible();
    await button.click();
    await letGo();
    await startWriting(opened);
    await page.waitForTimeout(1000);
    await expect(page.locator('.project-name')).toHaveText(yours);
    await goHome(opened);
  }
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

test('a film that was never saved in 0.2 is waiting on the first screen, and gets a file of its own', async ({ openApp }) => {
  const folder = newFolder();
  await mkdir(join(folder, 'Recovery'));
  await copyFile('tests/files/made-in-0.2.scripter', join(folder, 'Recovery', '1798279907819 film00000002 Untitled.scripter'));
  const opened = await openApp({ folder });
  const { page } = opened;
  await page.getByRole('button', { name: /^Open “Untitled” from/ }).click();
  await expect(page.locator('.save-state')).toContainText(/^Saved at/);
  await goHome(opened);
  await expect(filmCard(opened, 'Untitled')).toBeVisible();
  await expect(page.getByText('kept safe')).toHaveCount(0);
  expect(wordsIn(join(projectsFolder(opened), 'Untitled.scripter'))).toEqual(wordsIn('tests/files/made-in-0.2.scripter'));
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

test('opens a project that was double-clicked, and explains one it can’t open', async ({ openApp }) => {
  const opened = await openApp();
  const { app, page } = opened;
  await expect(page.getByRole('button', { name: 'New Film' })).toBeVisible();
  // What the app is told when it's already running and a project is double-clicked.
  const doubleClick = (path: string) =>
    app.evaluate(({ app }, path) => void app.emit('second-instance', {}, ['app', path]), path);

  await doubleClick(makeProject('Film', film()));
  const title = page.getByRole('textbox', { name: 'Title' });
  await expect(title).toHaveValue('Film');

  const damaged = join(newFolder(), 'Damaged.scripter');
  await writeFile(damaged, 'not a project');
  await doubleClick(damaged);
  await expect(page.getByRole('dialog')).toContainText('damaged');
  await page.getByRole('button', { name: 'OK' }).click();
  await expect(title).toHaveValue('Film');
});

test('keeps new films in the folder you choose, and leaves the others where they are', async ({ openApp }) => {
  const opened = await openApp();
  const { app, page } = opened;
  await newScript(opened);
  await page.keyboard.type('Rain.');
  await expect(page.locator('.save-state')).toContainText(/^Saved at/);
  await goHome(opened);

  const folder = join(newFolder(), 'My Films');
  await mkdir(folder);
  await app.evaluate(({ dialog, shell }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }) as never;
    shell.openPath = async (path) => ((globalThis as { shown?: string }).shown = path) && '';
  }, folder);
  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByRole('button', { name: 'Files & Saving', exact: true }).click();
  const main = dialog.getByRole('group', { name: 'Main projects folder' });
  await main.getByRole('button', { name: 'Choose…' }).click();
  await expect(main).toContainText(folder);
  await main.getByRole('button', { name: 'Open Folder' }).click();
  await expect.poll(() => app.evaluate(() => (globalThis as { shown?: string }).shown)).toBe(folder);
  await dialog.getByRole('button', { name: 'Done' }).click();

  await newScript(opened);
  await page.keyboard.type('Thunder.');
  await expect.poll(() => wordsIn(join(folder, 'Untitled.scripter'))[0]).toBe('Thunder.');
  expect(wordsIn(join(projectsFolder(opened), 'Untitled.scripter'))).toEqual(['Rain.']);

  // Exports start in a folder of their own, once there is one.
  await app.evaluate(({ dialog }, folder) => {
    dialog.showSaveDialog = async (...all: unknown[]) => {
      const { defaultPath } = all.at(-1) as { defaultPath: string };
      (globalThis as { asked?: string }).asked = defaultPath;
      return { canceled: false, filePath: `${folder}/Untitled.fountain` } as never;
    };
  }, folder);
  await press(opened, 'Mod+,');
  const exportFolder = dialog.getByRole('group', { name: 'Export folder' });
  await expect(exportFolder).toContainText('Beside the film');
  await exportFolder.getByRole('button', { name: 'Choose…' }).click();
  await expect(exportFolder).toContainText(folder);
  await dialog.getByRole('button', { name: 'Done' }).click();
  await clickMenu(opened, 'File > Export Fountain…');
  await expect.poll(() => app.evaluate(() => (globalThis as { asked?: string }).asked)).toBe(join(folder, 'Untitled.fountain'));
});

test('writes the film’s own file as often as you choose, and still loses nothing in a crash', async ({ openFile, openApp }) => {
  const folder = newFolder();
  const path = makeProject('Film', film());
  const opened = await openFile(path, { folder, preferences: { autosave: 60 } });
  const { page } = opened;
  await page.locator('.line').last().click();
  await goToRowEnd(opened);
  await page.keyboard.type(' First.');
  await expect.poll(() => wordsIn(path)[1]).toBe('Rain. First.');
  await page.keyboard.type(' Second.');
  await expect(page.locator('.save-state')).toContainText('Kept safe');
  expect(wordsIn(path)[1]).toBe('Rain. First.');
  await stopSuddenly(opened);

  const again = await openApp({ folder });
  await expect(again.page.locator('.line').last()).toHaveText('Rain. First. Second.');
  // Save Now doesn't wait.
  await again.page.keyboard.type(' ');
  await press(again, 'Mod+S');
  await expect.poll(() => wordsIn(path)[1]).toContain('Second.');
});

test('opens your last film by itself if you like, and backups of any film from the first screen', async ({ openApp }) => {
  const folder = newFolder();
  const path = makeProject('Boat', film());
  const first = await openApp({ folder, args: [path], preferences: { openLast: true } });
  await startWriting(first);
  await expect(first.page.locator('.project-name')).toHaveText('Boat');
  await first.page.locator('.line').last().click();
  await first.page.keyboard.type('More.');
  await expect.poll(() => wordsIn(path)[1]).toContain('More.');
  await closeApp(first);

  const second = await openApp({ folder });
  const { page } = second;
  await expect(page.locator('.project-name')).toHaveText('Boat');
  await goHome(second);
  await page.getByRole('button', { name: 'Backups of your films' }).click();
  const backups = page.getByRole('dialog', { name: 'Backups of Your Films' });
  await expect(backups.getByRole('region', { name: 'Boat' })).toBeVisible();
  await backups.getByRole('button', { name: 'Open a Copy' }).first().click();
  await startWriting(second);
  await expect(page.locator('.line')).toHaveCount(2);
  // The film itself is still exactly as it was.
  expect(wordsIn(path)[1]).toContain('More.');
});
