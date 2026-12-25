import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { unpackFilm } from '../../src/shared/film/file';
import {
  chooseFile, clickMenu, closeApp, filmCard, linesOnPage, makeProject, newFolder, savedFilms, savedScript, saveTo, startWriting, test,
} from '../helpers/app';
import { printGrid, printOddities } from '../helpers/import-pdf';
import { makeWord, paragraph } from '../helpers/make-word';
import { lineTexts, script } from '../helpers/script';

/** Writes a file from another app, and gives back where it is. */
const file = (name: string, contents: Uint8Array | string): string => {
  const path = join(newFolder(), name);
  writeFileSync(path, contents);
  return path;
};
const mine = () => makeProject('Mine', script([['scene', 'INT. ROOM - DAY'], ['action', 'Rain.']]));
const dialog = (page: Page, name: string) => page.getByRole('dialog', { name });

const pages = [
  `
          1.  EXT. ORCHARD - DAWN                                        1.

              A ladder leans on nothing.

                                  WREN
                          (climbing anyway)
                        It held yesterday.

              The ladder thinks about it.`,
  `

              INT. PACKING SHED - DAY

              Crates. A radio that only gets static.

                                  WREN
                        Turn it up.`,
];

test('a PDF’s real pages can be kept, read beside the script, and turned into one later', async ({ openFile }) => {
  const opened = await openFile(mine());
  const { page } = opened;
  await chooseFile(opened, file('Orchard.pdf', await printGrid(pages)), () => clickMenu(opened, 'File > Import…'));
  await dialog(page, 'What’s “Orchard” for?').getByRole('button', { name: 'Open for Reference' }).click();

  // The pages are drawn, and their words can be selected.
  const beside = page.getByRole('region', { name: 'Orchard' });
  await expect(beside.locator('.pdf-page')).toHaveCount(2);
  await expect(beside.locator('.pdf-page canvas').first()).toBeVisible();
  await expect(beside.getByText('A ladder leans on nothing.')).toBeAttached();
  const inked = () =>
    beside.locator('.pdf-page canvas').first().evaluate((canvas: HTMLCanvasElement) => {
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
      return data.some((level, index) => index % 4 === 0 && level < 100);
    });
  await expect.poll(inked).toBe(true);
  // Nothing in it can be changed, and your own script is still there to type in.
  await expect(beside).toContainText('Read only');
  await expect(beside.locator('[contenteditable=true]')).toHaveCount(0);
  expect(await linesOnPage(opened)).toEqual(['INT. ROOM - DAY', 'Rain.']);

  await beside.getByRole('button', { name: 'Turn into a Script…' }).click();
  const checking = dialog(page, 'Turn “Orchard” into a Script');
  await expect(checking).toContainText('2 pages');
  await checking.getByRole('button', { name: 'Every line' }).click();
  await expect(checking.locator('tbody tr')).toHaveCount(10);
  await checking.getByRole('button', { name: 'Add the Script' }).click();
  const read = [
    ['scene', 'EXT. ORCHARD - DAWN'], ['action', 'A ladder leans on nothing.'], ['character', 'WREN'], ['parenthetical', '(climbing anyway)'],
    ['dialogue', 'It held yesterday.'], ['action', 'The ladder thinks about it.'], ['scene', 'INT. PACKING SHED - DAY'],
    ['action', 'Crates. A radio that only gets static.'], ['character', 'WREN'], ['dialogue', 'Turn it up.'],
  ];
  await expect.poll(async () => lineTexts(await savedScript(opened))).toEqual(read);
});

test('a PDF that’s kept with a film is still there next time, exactly as it was', async ({ openFile, openApp }) => {
  const opened = await openFile(mine());
  const { page } = opened;
  const contents = await printGrid(pages);
  await chooseFile(opened, file('Orchard.pdf', contents), () => clickMenu(opened, 'File > Import…'));
  await dialog(page, 'What’s “Orchard” for?').getByRole('button', { name: 'Open for Reference' }).click();
  await expect(page.locator('.pdf-page canvas').first()).toBeVisible();
  await expect(page.locator('.save-state')).toContainText(/^Saved at/);
  const copy = join(newFolder(), 'Copy.scripter');
  await saveTo(opened, copy, () => clickMenu(opened, opened.isWebsite ? 'File > Download a Copy…' : 'File > Save As…'));
  await expect
    .poll(() => {
      const kept = existsSync(copy) ? Object.entries(unpackFilm(readFileSync(copy))).find(([name]) => name.endsWith('.pdf')) : null;
      return kept && Buffer.from(kept[1]).equals(Buffer.from(contents));
    })
    .toBe(true);
  await closeApp(opened);

  const again = await openApp({ folder: opened.folder });
  await filmCard(again, opened.isWebsite ? 'Mine' : 'Copy').click();
  const references = again.page.locator('.film-references');
  await references.getByText('Reference Scripts').click();
  const orchard = references.locator('li').filter({ hasText: 'Orchard' });
  await expect(orchard).toContainText('PDF, read only');
  await references.getByText('Orchard').click();
  await expect(again.page.getByRole('region', { name: 'Orchard' }).locator('.pdf-page canvas').first()).toBeVisible();
  await expect(again.page.getByRole('region', { name: 'Orchard' }).getByText('A ladder leans on nothing.')).toBeAttached();

  // The film's page can turn it into a script too, or take it out again.
  await again.page.getByRole('button', { name: 'Film Page' }).click();
  await references.getByText('Reference Scripts').click();
  const menu = references.getByRole('button', { name: /Orchard/ }).last();
  await menu.click();
  await again.page.getByRole('menuitem', { name: 'Turn into a Script…' }).click();
  await dialog(again.page, 'Turn “Orchard” into a Script').getByRole('button', { name: 'Cancel' }).click();
  await menu.click();
  await again.page.getByRole('menuitem', { name: 'Take Out' }).click();
  await expect(orchard).toHaveCount(0);
  await again.page.locator('.notice').getByRole('button', { name: 'Undo' }).click();
  await expect(orchard).toHaveCount(1);
});

test('what a PDF’s lines are can be changed before a film’s made from it', async ({ openApp }) => {
  const opened = await openApp();
  const { page } = opened;
  await chooseFile(opened, file('Orchard.pdf', await printGrid(pages)), () => page.getByRole('button', { name: 'Import…' }).click());
  await dialog(page, 'What’s “Orchard” for?').getByRole('button', { name: 'Turn into a Script' }).click();
  const checking = dialog(page, 'Turn “Orchard” into a Script');
  await checking.getByRole('button', { name: 'Every line' }).click();
  const row = checking.locator('tbody tr').filter({ hasText: 'The ladder thinks about it.' });
  await row.getByRole('combobox').selectOption('Shot');
  await checking.locator('tbody tr').filter({ hasText: 'Crates.' }).getByRole('checkbox').uncheck();
  await checking.getByRole('button', { name: 'Make the Film' }).click();
  await startWriting(opened);
  await expect(page.locator('.project-name')).toHaveText('Orchard');
  await expect(page.locator('.save-state')).toContainText('Saved');
  const lines = lineTexts(await savedScript(opened, 'Orchard'));
  expect(lines).toContainEqual(['shot', 'The ladder thinks about it.']);
  expect(lines.map(([, text]) => text)).not.toContain('Crates. A radio that only gets static.');
  expect(await savedFilms(opened)).toEqual(['Orchard']);
});

test('a scanned PDF says so, and can still be read', async ({ openFile }) => {
  const opened = await openFile(mine());
  const { page } = opened;
  const blank = file('Scan.pdf', await printGrid(['', '']));
  await chooseFile(opened, blank, () => clickMenu(opened, 'File > Import…'));
  const question = dialog(page, '“Scan” is only pictures of pages');
  await expect(question.getByRole('button', { name: 'Turn into a Script' })).toHaveCount(0);
  await question.getByRole('button', { name: 'Open for Reference' }).click();
  await expect(page.getByRole('region', { name: 'Scan' }).locator('.pdf-page canvas').first()).toBeVisible();

  await chooseFile(opened, file('Broken.pdf', '%PDF-1.7 not really'), () => clickMenu(opened, 'File > Import…'));
  await expect(page.getByText('“Broken” couldn’t be opened.')).toBeVisible();
});

test('old kinds of scan are drawn too, and so are symbols, with nothing from the internet', async ({ openFile }) => {
  const opened = await openFile(mine());
  const { page } = opened;
  const said: string[] = [];
  page.on('console', (message) => said.push(message.text()));
  page.on('pageerror', ({ message }) => said.push(message));
  page.on('requestfailed', (request) => said.push(`${request.url()} failed`));
  await chooseFile(opened, file('Oddities.pdf', await printOddities()), () => clickMenu(opened, 'File > Import…'));
  await page.getByRole('dialog').getByRole('button', { name: 'Open for Reference' }).click();
  const pages = page.locator('.pdf-page');
  await expect(pages).toHaveCount(3);
  /** Whether a page's middle looks different from its corner, or else what's known about why it doesn't. */
  const look = async (index: number) => {
    const state = await pages.nth(index).evaluate(async (page) => {
      const canvas = page.querySelector('canvas');
      if (!canvas) {
        const isMoving = await Promise.race([new Promise((done) => requestAnimationFrame(() => done(true))), new Promise((done) => setTimeout(done, 500, false))]);
        const loaded = performance.getEntriesByType('resource').map(({ name, duration }) => `${name.split('/').at(-1)} ${Math.round(duration)} ms`);
        const { top, bottom } = page.getBoundingClientRect();
        const about = { busy: page.ariaBusy, isMoving, visible: document.visibilityState, top, bottom, loaded: loaded.slice(-8), text: page.textContent };
        return `Not drawn yet: ${JSON.stringify(about)}`;
      }
      const at = (part: number) => canvas.getContext('2d')!.getImageData(canvas.width * part, canvas.height * part, 1, 1).data[0]!;
      return Math.abs(at(0.5) - at(0.05)) > 200 ? 'Drawn' : `Blank: ${at(0.5)} and ${at(0.05)}`;
    });
    return state === 'Drawn' ? state : [state, ...said].join(' · ');
  };
  for (const index of [0, 1, 2]) {
    await pages.nth(index).scrollIntoViewIfNeeded();
    await expect.poll(() => look(index), { message: `page ${index + 1}`, timeout: 10_000 }).toBe('Drawn');
  }
});

test('Word documents and plain text can be imported too', async ({ openFile }) => {
  const opened = await openFile(mine());
  const { page } = opened;
  const word = makeWord([
    paragraph('INT. GREENHOUSE - DAY', { style: 'Scene Heading' }),
    paragraph('Glass, and a great deal of *steam*.', { style: 'Action' }),
    paragraph('IVO', { style: 'Character' }),
    paragraph('Nobody touch the orchids.', { style: 'Dialogue' }),
  ]);
  await chooseFile(opened, file('Greenhouse.docx', word), () => clickMenu(opened, 'File > Import…'));
  const checking = dialog(page, 'Turn “Greenhouse” into a Script');
  await checking.getByRole('button', { name: 'Add the Script' }).click();
  await expect.poll(async () => lineTexts(await savedScript(opened))).toEqual([
    ['scene', 'INT. GREENHOUSE - DAY'], ['action', 'Glass, and a great deal of steam.'], ['character', 'IVO'], ['dialogue', 'Nobody touch the orchids.'],
  ]);
  await expect(page.locator('.script-body b, .script-body strong')).toHaveText(['steam']);

  // Rough notes come in as they are, with Cleanup ready to sort them and ask about any it isn't sure of.
  const notes = file('Ideas.txt', 'the greenhouse, at night\nivo talks to the orchids\n\nmaybe they talk back');
  await chooseFile(opened, notes, () => clickMenu(opened, 'File > Import…'));
  await dialog(page, 'Where should “Ideas” go?').getByRole('button', { name: 'In This Film' }).click();
  await page.getByRole('button', { name: 'Skip all' }).click();
  await dialog(page, 'Format “Ideas”').getByRole('button', { name: 'Leave as Plain Text' }).click();
  await expect.poll(() => linesOnPage(opened)).toEqual(['the greenhouse, at night', 'ivo talks to the orchids', 'maybe they talk back']);
});
