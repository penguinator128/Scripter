import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { packFilm, unpackFilm } from '../../src/shared/film/file';
import { filmWith, readIndex, scriptIn } from '../../src/shared/film/film';
import {
  chooseFile, clickMenu, filmCard, filmsInBrowser, goHome, goToRowEnd, linesOnPage, makeProject, newFolder, newScript, type OpenApp,
  openFromHome, press, readProject, savedFilms, savedScript, saveTo, startWriting, test,
} from '../helpers/app';
import { lineTexts, script } from '../helpers/script';

const film = () => makeProject('Kettle', script([['scene', 'INT. ROOM - DAY'], ['action', 'Rain.']]));
const wordsIn = async (opened: OpenApp) => lineTexts(await savedScript(opened)).map(([, text]) => text);
const openAnother = (opened: OpenApp, path: string) => chooseFile(opened, path, () => clickMenu(opened, 'File > Open…'));
const addWords = async (opened: OpenApp, words: string) => {
  await opened.page.locator('.line').last().click();
  await goToRowEnd(opened);
  await opened.page.keyboard.type(words);
};

test('says clearly that films are only on this device', async ({ openApp }) => {
  const opened = await openApp();
  await expect(opened.page.locator('.home')).toContainText('saved in this browser, on this device only');
  await newScript(opened);
  await opened.page.keyboard.type('Dust.');
  await expect(opened.page.locator('.save-state')).toContainText(/^Saved at .* on this device only$/);
});

test('a reload opens the same film, with the words you had only just typed', async ({ openApp }) => {
  const opened = await openApp();
  const { page } = opened;
  await newScript(opened);
  await page.keyboard.type('The kettle clicks off.');
  await expect(page.locator('.save-state')).toContainText(/^Saved at/);
  await page.keyboard.type(' Nobody moves.');
  // Straight away, before it's had time to save.
  await page.reload();
  await expect(page.locator('.line')).toHaveText('The kettle clicks off. Nobody moves.');
  await expect.poll(() => wordsIn(opened)).toEqual(['The kettle clicks off. Nobody moves.']);

  // The same when the tab is closed, and opened again another time.
  await page.keyboard.type(' Then a creak.');
  await page.close();
  const again = await openApp({ folder: opened.folder });
  await openFromHome(again, 'Untitled');
  await expect(again.page.locator('.line')).toHaveText('The kettle clicks off. Nobody moves. Then a creak.');
});

test('a file moves between the desktop app and the website with nothing lost', async ({ openFile }) => {
  const opened = await openFile(film());
  await addWords(opened, ' Thunder.');
  const path = join(newFolder(), 'Kettle.scripter');
  await saveTo(opened, path, () => clickMenu(opened, 'File > Download a Copy…'));
  await expect(opened.page.getByText('Downloaded a copy of “Kettle”')).toBeVisible();
  expect(lineTexts(readProject(path)).map(([, text]) => text)).toEqual(['INT. ROOM - DAY', 'Rain. Thunder.']);

  // Changed somewhere else, then opened here again: the newer one wins, and the older one is a backup.
  const parts = unpackFilm(readFileSync(path));
  const index = { ...readIndex(parts), revision: 'elsewhere' };
  const changed = script([['scene', 'INT. ROOM - DAY'], ['action', 'Rain. Thunder. Lightning.']]);
  writeFileSync(path, packFilm(filmWith(changed, index)));
  await openAnother(opened, path);
  await startWriting(opened);
  await expect(opened.page.locator('.line').last()).toHaveText('Rain. Thunder. Lightning.');
  expect(await savedFilms(opened)).toEqual(['Kettle']);
  await clickMenu(opened, 'File > Restore Backup…');
  await opened.page.getByRole('button', { name: 'Restore', exact: true }).first().click();
  await expect(opened.page.locator('.line').last()).toHaveText('Rain. Thunder.');
});

test('asks which one you want when the film here has changes the file doesn’t', async ({ openFile }) => {
  const path = film();
  const opened = await openFile(path);
  const { page } = opened;
  await addWords(opened, ' Thunder.');
  await openAnother(opened, path);
  const question = page.getByRole('dialog', { name: '“Kettle” is already here' });
  await question.getByRole('button', { name: 'Open the One Here' }).click();
  await startWriting(opened);
  await expect(page.locator('.line').last()).toHaveText('Rain. Thunder.');

  await openAnother(opened, path);
  await question.getByRole('button', { name: 'Open the File as a Separate Film' }).click();
  await startWriting(opened);
  await expect(page.locator('.line').last()).toHaveText('Rain.');
  expect(await savedFilms(opened)).toEqual(['Kettle', 'Kettle 2']);
});

test('a film can only be open in one tab at a time, so two can’t save over each other', async ({ openFile, openApp }) => {
  const opened = await openFile(film());
  await addWords(opened, ' Thunder.');
  const second = await openApp({ folder: opened.folder });
  await filmCard(second, 'Kettle').click();
  await expect(second.page.getByRole('dialog')).toContainText('already open in another tab');
  await second.page.getByRole('button', { name: 'OK' }).click();
  await opened.page.close();
  await openFromHome(second, 'Kettle');
  await expect(second.page.locator('.line').last()).toHaveText('Rain. Thunder.');
});

test('dropping a project on the page opens it, and a damaged one is explained', async ({ openApp }) => {
  const opened = await openApp();
  const { page } = opened;
  const drop = (name: string, bytes: number[]) =>
    page.evaluate(
      ({ name, bytes }) => {
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(new File([new Uint8Array(bytes)], name));
        document.body.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }));
      },
      { name, bytes },
    );
  await drop('Kettle.scripter', [...readFileSync(film())]);
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Kettle');
  await drop('Broken.scripter', [1, 2, 3]);
  await expect(page.getByRole('dialog')).toContainText('damaged');
  await page.getByRole('button', { name: 'OK' }).click();
  expect(await savedFilms(opened)).toEqual(['Kettle']);
});

test('suggests downloading a copy when it’s been a while, and leaves it for a few days if you’d rather', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await addWords(opened, ' Thunder.');
  await expect.poll(() => wordsIn(opened)).toContain('Rain. Thunder.');
  const reminder = page.locator('.reminder');
  await expect(reminder).toHaveCount(0);
  const daysLater = async (days: number) => {
    await page.clock.setSystemTime(Date.now() + days * 24 * 60 * 60 * 1000);
    await page.reload();
    await page.locator('.line').first().waitFor();
  };
  await daysLater(8);
  await expect(reminder).toContainText('You last downloaded a copy of this film on');
  await reminder.getByRole('button', { name: 'Not Now' }).click();
  await expect(reminder).toHaveCount(0);
  await daysLater(9);
  await expect(reminder).toHaveCount(0);
  await daysLater(12);
  await saveTo(opened, join(newFolder(), 'Kettle.scripter'), () => reminder.getByRole('button').first().click());
  await expect(reminder).toHaveCount(0);
  await daysLater(13);
  await expect(reminder).toHaveCount(0);
});

test('its menus work with the mouse and the keyboard, without losing your place', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await page.locator('.line').last().click();
  await clickMenu(opened, 'Edit > Select All');
  await clickMenu(opened, 'Format > Bold');
  await expect(page.locator('.line strong')).toHaveCount(2);
  await goToRowEnd(opened);

  await page.keyboard.press('F10');
  const file = page.getByRole('menu', { name: 'File' });
  await expect(file).toBeVisible();
  await page.keyboard.press('p');
  await expect(file.locator('.lit')).toHaveText(/^Page Size/);
  await page.keyboard.press('ArrowRight');
  const sizes = page.getByRole('menu', { name: 'Page Size' });
  await expect(sizes.getByRole('menuitemradio', { name: 'A4' })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.keyboard.type(' More.');
  expect(await linesOnPage(opened)).toEqual(['INT. ROOM - DAY', 'Rain. More.']);

  await page.keyboard.press('F10');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('menu', { name: 'Edit' })).toBeVisible();
  await page.keyboard.press('Escape');
  await clickMenu(opened, 'Help > Check for Updates…');
  await expect(page.getByRole('dialog')).toContainText('This is the newest version');
});

test('never contacts anywhere but its own website', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  const elsewhere: string[] = [];
  page.on('request', (request) => {
    const { protocol, host } = new URL(request.url());
    if (protocol.startsWith('http') && host !== new URL(page.url()).host) elsewhere.push(request.url());
  });
  await page.reload();
  await addWords(opened, ' A mispeled word.');
  await expect(page.locator('.misspelled')).toBeVisible();
  await press(opened, 'Mod+E');
  await expect(page.locator('.sheet')).toBeVisible();
  expect(elsewhere).toEqual([]);
  // And the browser would refuse if something tried.
  const refused = await page.evaluate(() => {
    const refusal = new Promise<string>((resolve) =>
      document.addEventListener('securitypolicyviolation', (event) => resolve(event.blockedURI)),
    );
    fetch('https://example.com/').catch(() => {});
    return refusal;
  });
  expect(refused).toContain('https://example.com');
});

test('keeps pictures once, and lets go of ones nothing uses', async ({ openFile, openApp }) => {
  const opened = await openFile('tests/files/made-in-0.2.scripter');
  const [film] = await filmsInBrowser(opened.page);
  expect(film!.pictures).toHaveLength(1);
  await expect(opened.page.locator('.title-sheet image')).toHaveAttribute('href', /^blob:/);
  await opened.page.close();
  const again = await openApp({ folder: opened.folder });
  await openFromHome(again, film!.name);
  await expect(again.page.locator('.title-sheet image')).toHaveAttribute('href', /^blob:/);
  expect(scriptIn(film!.parts, readIndex(film!.parts).open).childCount).toBeGreaterThan(10);
});

test('deleting a film leaves its last version in Backups, in case you want it back', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await addWords(opened, ' Thunder.');
  await goHome(opened);
  await page.getByRole('button', { name: 'More for Kettle' }).click();
  await page.getByRole('menuitem', { name: 'Delete…' }).click();
  // Enter presses the blue button, whichever one's first.
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Delete' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(filmCard(opened, 'Kettle')).toHaveCount(0);
  expect(await savedFilms(opened)).toEqual([]);

  await page.getByRole('button', { name: 'Backups of your films' }).click();
  await page.getByRole('region', { name: 'Kettle' }).getByRole('button', { name: 'Open a Copy' }).first().click();
  await startWriting(opened);
  await expect(page.locator('.line').last()).toHaveText('Rain. Thunder.');
});

test('says what’s different in a browser, from Help and from Settings', async ({ openApp }) => {
  const opened = await openApp();
  const { page } = opened;
  await clickMenu(opened, 'Help > What’s Different in a Browser');
  const list = page.getByRole('dialog', { name: 'What’s Different in a Browser' });
  await expect(list).toContainText('Fonts on your computer');
  await expect(list.getByRole('button', { name: 'OK' })).toBeFocused();
  // Google Drive isn't set up here, so there's nothing about it.
  await expect(list).not.toContainText('Google');
  await page.keyboard.press('Enter');
  await expect(list).toHaveCount(0);

  await clickMenu(opened, 'File > Settings…');
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('button', { name: 'About', exact: true }).click();
  await settings.getByRole('button', { name: 'See What’s Different' }).click();
  await list.getByRole('button', { name: 'OK' }).click();
  await expect(settings).toContainText('Without the internet');
});
