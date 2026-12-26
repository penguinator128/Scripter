import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { deflateSync } from 'node:zlib';
import {
  chooseFile, clickMenu, closeApp, filmCard, goHome, goToRowEnd, linesOnPage, makeProject, newFolder, newScript, type OpenApp,
  openFromHome, press, resize, savedFilms, savedScript, startWriting, test,
} from '../helpers/app';
import { script } from '../helpers/script';

const film = () => script([['scene', 'INT. ROOM - DAY'], ['action', 'Rain.']]);
const cards = (page: Page) => page.locator('.home .film b');
const section = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
/** Chooses something from the menu beside a script, a draft, a reference or a film. */
const choose = async (page: Page, name: string, choice: string) => {
  await page.getByRole('button', { name: `More for ${name}`, exact: true }).click();
  await page.getByRole('menuitem', { name: choice, exact: true }).click();
};
const answer = async (page: Page, words: string) => {
  await page.getByRole('dialog').getByRole('textbox').fill(words);
  await page.keyboard.press('Enter');
};
/** Makes a film with a line in it, and goes home again. */
const make = async (opened: OpenApp, name: string, words: string) => {
  await newScript(opened);
  await opened.page.keyboard.type(words);
  await opened.page.locator('.project-name').click();
  await opened.page.keyboard.type(name);
  await opened.page.keyboard.press('Enter');
  await expect(opened.page.locator('.project-name')).toHaveText(name);
  await goHome(opened);
};

/** A small picture, made here so there's nothing of anyone's in it. */
function picture(): string {
  const [width, height] = [64, 40];
  const chunk = (name: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(name, 'latin1'), data]);
    let crc = ~0;
    for (const byte of body) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    check.writeUInt32BE(~crc >>> 0);
    return Buffer.concat([length, body, check]);
  };
  const size = Buffer.alloc(13);
  size.writeUInt32BE(width, 0);
  size.writeUInt32BE(height, 4);
  size.set([8, 2], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, Buffer.from([200, 90, 40]))]);
  const path = join(newFolder(), 'Poster.png');
  const rows = deflateSync(Buffer.concat(Array(height).fill(row)));
  const start = Buffer.from('89504e470d0a1a0a', 'hex');
  writeFileSync(path, Buffer.concat([start, chunk('IHDR', size), chunk('IDAT', rows), chunk('IEND', Buffer.alloc(0))]));
  return path;
}

test('every film is on the first screen, to search, sort, pin, archive, rename and copy', async ({ openApp }) => {
  const folder = newFolder();
  const opened = await openApp({ folder });
  const { page } = opened;
  await expect(page.getByRole('heading', { name: 'Scripter' })).toBeVisible();
  await expect(page.locator('.home')).toContainText(/Version \d/);
  for (const name of ['Boat', 'Attic', 'Kettle']) await make(opened, name, `${name} words.`);
  await expect(cards(page)).toHaveText(['Kettle', 'Attic', 'Boat']);
  await expect(filmCard(opened, 'Boat')).toContainText('1 page');
  await expect(filmCard(opened, 'Boat')).toContainText(/Today at/);

  await page.getByLabel('Sort by').selectOption('Name');
  await expect(cards(page)).toHaveText(['Attic', 'Boat', 'Kettle']);
  await page.getByLabel('Search your films').fill('att');
  await expect(cards(page)).toHaveText(['Attic']);
  await page.getByLabel('Search your films').fill('zebra');
  await expect(page.getByText('Nothing here matches “zebra”.')).toBeVisible();
  await page.getByLabel('Search your films').fill('');

  await choose(page, 'Kettle', 'Pin to Top');
  await expect(cards(page)).toHaveText(['Kettle', 'Attic', 'Boat']);
  await choose(page, 'Boat', 'Rename…');
  await answer(page, 'Who’s There?');
  await expect(cards(page)).toHaveText(['Kettle', 'Attic', 'Who’s There?']);
  await choose(page, 'Attic', 'Duplicate');
  await expect(cards(page)).toHaveText(['Kettle', 'Attic', 'Attic copy', 'Who’s There?']);

  await choose(page, 'Attic copy', 'Archive');
  await expect(page.locator('.home-archived')).toContainText('Archived (1)');
  await expect(filmCard(opened, 'Attic copy')).not.toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(filmCard(opened, 'Attic copy')).toBeVisible();
  await choose(page, 'Attic copy', 'Archive');
  // A search looks in there too.
  await page.getByLabel('Search your films').fill('copy');
  await expect(filmCard(opened, 'Attic copy')).toBeVisible();
  await page.getByLabel('Search your films').fill('');

  await page.getByRole('button', { name: 'List', exact: true }).click();
  await expect(page.locator('.film-rows .film').first()).toBeVisible();

  // All of it's still like that next time.
  await closeApp(opened);
  const again = await openApp({ folder });
  await expect(again.page.locator('.film-rows b:visible')).toHaveText(['Kettle', 'Attic', 'Who’s There?']);
  await openFromHome(again, 'Who’s There?');
  await expect.poll(() => linesOnPage(again)).toEqual(['Boat words.']);
  expect(await savedFilms(again)).toHaveLength(4);
});

test('a film’s page keeps everything you write about it, and Undo works there', async ({ openApp }) => {
  const folder = newFolder();
  const opened = await openApp({ folder });
  const { page } = opened;
  await page.getByRole('button', { name: 'New Film' }).click();
  // It's ready for a title, and Enter is all it takes to start writing.
  await expect(page.getByLabel('Title', { exact: true })).toBeFocused();
  await page.keyboard.type('Paper Boat');
  await page.keyboard.press('Enter');
  await expect(page.locator('#start-writing')).toBeFocused();
  await expect(page.locator('#start-writing')).toHaveText('Start Writing');

  const details = {
    Logline: 'One boat a day.', Synopsis: 'It rains.\nIt stops.', Description: 'Shot in one room.', Notes: 'Ask about the canal.',
    Status: 'Writing', Genre: 'Drama', Length: '10 minutes', Deadline: '2031-03-12',
  };
  for (const [name, words] of Object.entries(details)) await page.getByLabel(name, { exact: true }).fill(words);
  await page.getByRole('button', { name: 'Add Someone' }).click();
  const crew = section(page, 'Crew');
  await crew.getByLabel('Name', { exact: true }).fill('Sam Lee');
  await crew.getByLabel('Job').fill('Editor');
  await crew.getByLabel('Contact').fill('sam@example.com');
  await page.locator('.film-picture input[type=file]').setInputFiles(picture());
  await expect(page.locator('.film-picture img')).toHaveAttribute('src', /^blob:/);

  // Undo takes back the last thing you changed here, one step at a time.
  await page.getByRole('button', { name: 'Take out the picture' }).click();
  await expect(page.locator('.film-picture img')).toHaveCount(0);
  await page.getByRole('heading', { name: 'Details' }).click();
  await press(opened, 'Mod+Z');
  await expect(page.locator('.film-picture img')).toBeVisible();

  await goHome(opened);
  await expect(filmCard(opened, 'Paper Boat').locator('img')).toHaveAttribute('src', /^blob:/);
  await expect(filmCard(opened, 'Paper Boat')).toContainText('Writing · Due 12 Mar 2031');
  await page.getByLabel('Search your films').fill('one boat');
  await expect(cards(page)).toHaveText(['Paper Boat']);
  await closeApp(opened);

  const again = await openApp({ folder });
  await filmCard(again, 'Paper Boat').click();
  await expect(again.page.getByLabel('Title', { exact: true })).toHaveValue('Paper Boat');
  for (const [name, words] of Object.entries(details)) {
    await expect(again.page.getByLabel(name, { exact: true })).toHaveValue(words);
  }
  await expect(section(again.page, 'Crew').getByLabel('Name', { exact: true })).toHaveValue('Sam Lee');
  await expect(again.page.locator('.film-picture img')).toBeVisible();
});

test('a film can have several scripts, each with its own words and settings', async ({ openFile, openApp }) => {
  const folder = newFolder();
  const opened = await openFile(makeProject('Boat', film()), { folder, staysOnFilmPage: true });
  const { page } = opened;
  await page.getByLabel('Logline').fill('One boat a day.');
  await page.getByRole('button', { name: 'New Script', exact: true }).click();
  await expect(page.locator('.ProseMirror-focused')).toBeVisible();
  await page.keyboard.type('EXT. CANAL - DAWN');
  await clickMenu(opened, 'File > Page Size > US Letter');
  await expect(page.locator('.save-state')).toContainText(/^Saved at/);

  // The names of its scripts are at the top, once there's more than one.
  await page.getByRole('button', { name: 'Script: Script 2' }).click();
  await page.getByRole('menuitemradio', { name: 'Script 1' }).click();
  await expect(page.locator('.line')).toHaveText(['INT. ROOM - DAY', 'Rain.']);
  await expect.poll(async () => (await savedScript(opened)).attrs).toMatchObject({ paper: 'a4' });
  await page.locator('.line').last().click();
  await goToRowEnd(opened);
  await page.keyboard.type(' Wind.');

  await page.getByRole('button', { name: 'Film Page' }).click();
  const scripts = section(page, 'Scripts');
  const names = scripts.locator('.film-list b');
  await choose(page, 'Script 2', 'Rename…');
  await answer(page, 'The Canal Version');
  await choose(page, 'The Canal Version', 'Pin to Top');
  await expect(names).toHaveText(['The Canal Version', 'Script 1']);
  await choose(page, 'Script 1', 'Duplicate');
  await expect(names).toHaveText(['The Canal Version', 'Script 1', 'Script 1 copy']);
  await choose(page, 'Script 1', 'Delete');
  await expect(names).toHaveText(['The Canal Version', 'Script 1 copy']);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(names).toHaveText(['The Canal Version', 'Script 1', 'Script 1 copy']);
  await closeApp(opened);

  const again = await openApp({ folder });
  await filmCard(again, 'Boat').click();
  const words = async (name: string) => {
    await section(again.page, 'Scripts').locator('.film-row').filter({ has: again.page.getByText(name, { exact: true }) }).click();
    const lines = await linesOnPage(again);
    await again.page.getByRole('button', { name: 'Film Page' }).click();
    return lines;
  };
  expect(await words('The Canal Version')).toEqual(['EXT. CANAL - DAWN']);
  expect(await words('Script 1')).toEqual(['INT. ROOM - DAY', 'Rain. Wind.']);
  expect(await words('Script 1 copy')).toEqual(['INT. ROOM - DAY', 'Rain. Wind.']);
  // What's written about the film is the same whichever script is open.
  await expect(again.page.getByLabel('Logline')).toHaveValue('One boat a day.');
});

test('every revision keeps the draft before it, to read beside the one you’re writing', async ({ openFile }) => {
  const opened = await openFile(makeProject('Boat', film()));
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Revisions');
  await page.getByRole('button', { name: 'Start a Blue Revision' }).click();
  await page.locator('.line').last().click();
  await goToRowEnd(opened);
  await page.keyboard.type(' Wind.');
  await page.getByRole('button', { name: 'Start a Pink Revision' }).click();
  await page.locator('.line').last().click();
  await goToRowEnd(opened);
  await page.keyboard.type(' Snow.');
  await page.getByRole('button', { name: 'Film Page' }).click();

  const drafts = section(page, 'Revisions').locator('li');
  await expect(drafts.locator('b')).toHaveText(['Pink Revision', 'Blue Revision', 'First Draft']);
  await expect(drafts.first()).toContainText('What you’re writing now');
  await expect(drafts.first()).toContainText(String(new Date().getFullYear()));
  await drafts.getByText('Blue Revision').click();
  const beside = page.locator('.beside');
  await expect(beside.locator('.line')).toHaveText(['INT. ROOM - DAY', 'Rain. Wind.']);
  await expect(beside).toContainText('Read only');
  await expect(page.locator('.script-body .line')).toHaveText(['INT. ROOM - DAY', 'Rain. Wind. Snow.']);
  await beside.getByLabel('What to read').selectOption('First Draft');
  await expect(beside.locator('.line')).toHaveText(['INT. ROOM - DAY', 'Rain.']);

  // Only the script can be typed in, and closing the other side puts the panels back.
  await beside.locator('.line').last().click();
  await page.keyboard.type('Nothing.');
  await expect(beside.locator('.line').last()).toHaveText('Rain.');
  await page.getByRole('button', { name: 'Close Side by Side' }).click();
  await expect(page.getByRole('tab', { name: 'Scenes' })).toBeVisible();
  await expect(beside).toHaveCount(0);
});

test('reference scripts can be imported, or come from another film, and are only to read', async ({ openApp }) => {
  const opened = await openApp();
  const { page } = opened;
  await make(opened, 'Kettle', 'The kettle clicks off.');
  await make(opened, 'Boat', 'Rain.');
  await filmCard(opened, 'Boat').click();
  const references = page.locator('.film-references');
  await references.getByText('Reference Scripts').click();

  const path = join(newFolder(), 'A Classic.fountain');
  writeFileSync(path, 'INT. SHOP - DAY\n\nA bell rings.\n');
  await chooseFile(opened, path, () => references.getByRole('button', { name: 'Import a Reference…' }).click());
  await expect(references.locator('b')).toHaveText(['A Classic', 'Kettle']);
  await references.getByText('A Classic').click();
  const beside = page.locator('.beside');
  await expect(beside.locator('.line')).toHaveText(['INT. SHOP - DAY', 'A bell rings.']);

  await beside.getByLabel('What to read').selectOption('Kettle');
  await expect(beside.locator('.line')).toHaveText(['The kettle clicks off.']);
  await expect(page.locator('.script-body .line')).toHaveText(['Rain.']);

  await page.getByRole('button', { name: 'Film Page' }).click();
  await references.getByText('Reference Scripts').click();
  await choose(page, 'A Classic', 'Take Out');
  await expect(references.locator('b')).toHaveText(['Kettle']);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(references.locator('b')).toHaveText(['A Classic', 'Kettle']);
  // A reference is only something to read, so it's never a film of its own.
  await goHome(opened);
  await expect(cards(page)).toHaveText(['Boat', 'Kettle']);
});

test('any two can be opened side by side from the film’s page', async ({ openFile }) => {
  const opened = await openFile(makeProject('Boat', film()), { staysOnFilmPage: true });
  const { page } = opened;
  await page.getByRole('button', { name: 'New Script', exact: true }).click();
  await page.keyboard.type('EXT. CANAL - DAWN');
  await page.getByRole('button', { name: 'Film Page' }).click();
  await page.getByRole('button', { name: 'Side by Side' }).click();
  const dialog = page.getByRole('dialog', { name: 'Side by Side' });
  await dialog.getByLabel('Left').selectOption('Script 1');
  await dialog.getByLabel('Right').selectOption('Script 2');
  await dialog.getByRole('button', { name: 'Open Side by Side' }).click();
  await expect(page.locator('.script-body .line')).toHaveText(['INT. ROOM - DAY', 'Rain.']);
  await expect(page.locator('.beside .line')).toHaveText(['EXT. CANAL - DAWN']);
  // The two fit next to each other without scrolling sideways.
  const fits = () => page.locator('.desk').evaluateAll((desks) => desks.map((desk) => desk.scrollWidth <= desk.clientWidth + 1));
  await expect.poll(fits).toEqual([true, true]);
  await page.getByRole('button', { name: 'Write in This One' }).click();
  await expect(page.locator('.script-body .line')).toHaveText(['EXT. CANAL - DAWN']);
  await expect(page.locator('.beside .line')).toHaveText(['INT. ROOM - DAY', 'Rain.']);
});

test('a film opens again on the board you had open', async ({ openApp }) => {
  const opened = await openApp();
  const { page } = opened;
  await newScript(opened);
  await page.keyboard.type('One.');
  await clickMenu(opened, 'View > Panels > Node Board');
  await page.getByRole('button', { name: 'New board' }).click();
  await answer(page, 'Where it goes');
  const boards = page.getByRole('tablist', { name: 'Boards' });
  await expect(boards.getByRole('tab', { selected: true })).toHaveText('Where it goes');
  // Changing something, or only looking at another one, is remembered either way.
  for (const name of ['Where it goes', 'Beats']) {
    await boards.getByRole('tab', { name }).click();
    await goHome(opened);
    await openFromHome(opened, 'Untitled');
    await expect(boards.getByRole('tab', { selected: true })).toHaveText(name);
  }
});

test('Continue Writing goes back to where you left off, and the links on a film’s page go where they say', async ({ openApp }) => {
  const opened = await openApp({ preferences: { openAtPlace: false } });
  const { page } = opened;
  await resize(opened, 1320, 860);
  await newScript(opened);
  await page.keyboard.type('One.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Two.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Three.');
  // Everything's saved before the cursor moves, so where it goes is all there is to remember.
  await expect(page.locator('.save-state')).toContainText(/^Saved/);
  await page.locator('.line', { hasText: 'Two.' }).click();
  await expect(page.locator('.current-line')).toHaveText('Two.');
  await goToRowEnd(opened);
  await goHome(opened);
  await page.getByRole('button', { name: 'Continue Writing Untitled' }).click();
  await page.locator('.ProseMirror-focused').waitFor();
  await page.keyboard.type(' And a half.');
  await expect(page.locator('.line')).toHaveText(['One.', 'Two. And a half.', 'Three.']);

  for (const [link, panel] of [['Shot List', 'Shot List'], ['Storyboard', 'Storyboard'], ['Node Board', 'Node Board']] as const) {
    await page.getByRole('button', { name: 'Film Page' }).click();
    await page.getByRole('button', { name: link, exact: true }).click();
    await expect(page.getByRole('tab', { name: panel })).toHaveAttribute('aria-selected', 'true');
  }
  await page.getByRole('button', { name: 'Film Page' }).click();
  await startWriting(opened);
});
