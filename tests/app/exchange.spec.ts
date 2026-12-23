import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { decodeProject } from '../../src/main/storage/project-file';
import { readScript, settingsOf } from '../../src/shared/script/schema';
import { answerSaveDialog, clickMenu, linesOnPage, makeProject, newFolder, test } from '../helpers/app';
import { readPdf } from '../helpers/read-pdf';
import { script } from '../helpers/script';

test('exports to Final Draft and Fountain, and imports them again', async ({ openFile }) => {
  const doc = script([['scene', 'INT. HALL - DAY'], ['action', 'Sam & Ana wait.'], ['voiceover', 'NARRATOR'], ['dialogue', 'Hello.']]);
  const opened = await openFile(makeProject('Swap', doc));
  const before = await linesOnPage(opened);
  for (const [name, ending] of [['Final Draft', 'fdx'], ['Fountain', 'fountain']]) {
    const path = join(newFolder(), `Swap.${ending}`);
    await answerSaveDialog(opened, path);
    await clickMenu(opened, `File > Export ${name}…`);
    await expect(opened.page.getByText(`Saved Swap.${ending}`)).toBeVisible();
    expect(readFileSync(path, 'utf8')).toContain('INT. HALL - DAY');
    await opened.app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }) as never;
    }, path);
    await clickMenu(opened, 'File > Import Final Draft or Fountain…');
    await expect(opened.page.locator('.save-state')).toContainText('Kept safe');
    expect(await linesOnPage(opened)).toEqual(before);
    // Back to a saved project, so the next import doesn't ask about this one.
    const saved = join(newFolder(), 'Swap.scripter');
    await answerSaveDialog(opened, saved);
    await clickMenu(opened, 'File > Save As…');
    await expect(opened.page.locator('.save-state')).toContainText('Saved');
    expect(settingsOf(readScript(decodeProject(readFileSync(saved)).script)).paper).toBe('a4');
  }
});

test('says so when a file isn’t a script', async ({ openFile }) => {
  const opened = await openFile(makeProject('Swap', script([['action', 'Mine.']])));
  const path = join(newFolder(), 'Odd.fdx');
  writeFileSync(path, 'not a script');
  await opened.app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }) as never;
  }, path);
  await clickMenu(opened, 'File > Import Final Draft or Fountain…');
  await expect(opened.page.getByText('couldn’t be read as a script')).toBeVisible();
  expect(await linesOnPage(opened)).toEqual(['Mine.']);
});

test('prints the watermark, header, footer and revision on script pages only', async ({ openFile }) => {
  const opened = await openFile(makeProject('Marked', script([['scene', 'INT. HALL - DAY'], ['action', 'Rain.']])));
  const { page } = opened;
  await page.getByRole('tab', { name: 'Review', exact: true }).click();
  await page.getByRole('button', { name: 'Revisions', exact: true }).click();
  await page.getByRole('button', { name: 'Start a Blue Revision' }).click();
  await page.getByText('Rain.').click();
  await page.keyboard.press('End');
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
  await answerSaveDialog(opened, path);
  await page.getByRole('button', { name: 'Save PDF…' }).click();
  await expect(page.getByText('Saved Hall.pdf')).toBeVisible();
  const { pages } = await readPdf(readFileSync(path));
  expect(pages[0]!.rows).toEqual(['HALL']);
  const words = pages[1]!.rows.join('\n');
  for (const part of ['SECRET', 'Top words', 'Blue Revision', 'Bottom words', 'Rain. Wind.', '*']) expect(words).toContain(part);
});
