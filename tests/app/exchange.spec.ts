import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { settingsOf } from '../../src/shared/script/schema';
import {
  chooseFile, clickMenu, goToRowEnd, linesOnPage, makeProject, newFolder, savedFilms, savedScript, savedText, saveTo,
  startWriting, test,
} from '../helpers/app';
import { readPdf } from '../helpers/read-pdf';
import { script } from '../helpers/script';

test('exports to Final Draft and Fountain, and imports them again', async ({ openFile }) => {
  const doc = script([['scene', 'INT. HALL - DAY'], ['action', 'Sam & Ana wait.'], ['voiceover', 'NARRATOR'], ['dialogue', 'Hello.']]);
  const opened = await openFile(makeProject('Swap', doc));
  const before = await linesOnPage(opened);
  for (const [name, ending] of [['Final Draft', 'fdx'], ['Fountain', 'fountain']]) {
    const path = join(newFolder(), `Swap.${ending}`);
    // Every film in the browser has a name of its own, so the website's is "Swap 2" the second time.
    const film = opened.isWebsite ? await opened.page.locator('.project-name').textContent() : 'Swap';
    await saveTo(opened, path, () => clickMenu(opened, `File > Export ${name}…`));
    await expect(opened.page.getByText(savedText(opened, `${film}.${ending}`))).toBeVisible();
    expect(readFileSync(path, 'utf8')).toContain('INT. HALL - DAY');

    const films = await savedFilms(opened);
    await chooseFile(opened, path, () => clickMenu(opened, 'File > Import Final Draft or Fountain…'));
    // An imported script can be a film of its own, saved straight away.
    await opened.page.getByRole('dialog').getByRole('button', { name: 'As a New Film' }).click();
    await expect.poll(async () => (await savedFilms(opened)).length).toBe(films.length + 1);
    const added = (await savedFilms(opened)).find((film) => !films.includes(film))!;
    await startWriting(opened);
    await expect(opened.page.locator('.project-name')).toHaveText(added);
    await expect(opened.page.locator('.save-state')).toContainText('Saved');
    expect(await linesOnPage(opened)).toEqual(before);
    expect(settingsOf(await savedScript(opened, added)).paper).toBe('a4');
  }
});

test('says so when a file isn’t a script', async ({ openFile }) => {
  const opened = await openFile(makeProject('Swap', script([['action', 'Mine.']])));
  const path = join(newFolder(), 'Odd.fdx');
  writeFileSync(path, 'not a script');
  await chooseFile(opened, path, () => clickMenu(opened, 'File > Import Final Draft or Fountain…'));
  await expect(opened.page.getByText('couldn’t be read as a script')).toBeVisible();
  expect(await linesOnPage(opened)).toEqual(['Mine.']);
});

test('prints the watermark, header, footer and revision on script pages only', async ({ openFile }) => {
  const opened = await openFile(makeProject('Marked', script([['scene', 'INT. HALL - DAY'], ['action', 'Rain.']])));
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Revisions');
  await page.getByRole('button', { name: 'Start a Blue Revision' }).click();
  await page.getByText('Rain.').click();
  await goToRowEnd(opened);
  await page.keyboard.type(' Wind.');
  await expect(page.locator('.revision-mark')).toHaveCount(1);
  await expect(page.getByText('1 changed line')).toBeVisible();

  await clickMenu(opened, 'File > Title Page…');
  await page.getByLabel('Title', { exact: true }).fill('Hall');
  await page.getByRole('button', { name: 'Done' }).click();
  await clickMenu(opened, 'File > Export PDF…');
  await page.getByLabel('Watermark').fill('SECRET');
  await page.getByLabel('Header').fill('Top words');
  await page.getByLabel('Footer').fill('Bottom words');
  const path = join(newFolder(), 'Hall.pdf');
  await saveTo(opened, path, () => page.getByRole('button', { name: 'Save PDF…' }).click());
  await expect(page.getByText(savedText(opened, 'Hall.pdf'))).toBeVisible();
  const { pages } = await readPdf(readFileSync(path));
  expect(pages[0]!.rows).toEqual(['HALL']);
  const words = pages[1]!.rows.join('\n');
  for (const part of ['SECRET', 'Top words', 'Blue Revision', 'Bottom words', 'Rain. Wind.', '*']) expect(words).toContain(part);
});
