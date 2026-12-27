import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { homepage, productName, version } from '../../package.json' with { type: 'json' };
import {
  clickMenu, clickToClose, closeApp, goHome, newFolder, newScript, type OpenApp, type OpenOptions, projectsFolder, readProject, savedFilms, test,
} from '../helpers/app';
import { lineTexts } from '../helpers/script';

const installer = 'Scripter-99.0.0-Windows-Setup.exe';
const settingsOf = ({ page }: OpenApp) => page.getByRole('dialog', { name: 'Settings' });
const check = async (opened: OpenApp) => {
  await clickMenu(opened, 'Help > Check for Updates…');
  return settingsOf(opened);
};
const setsIn = (folder: string) => {
  const place = join(folder, 'Before Updates');
  return existsSync(place) ? readdirSync(place) : [];
};
const wordsIn = (path: string) => lineTexts(readProject(path)).map(([, text]) => text);

/** Stands in for the computer opening a file, so nothing's really installed. Writes down what it was. */
const pretendToOpen = ({ app, folder }: OpenApp, problem = '') =>
  app.evaluate(({ shell }, { list, problem }) => {
    shell.openPath = async (path) => {
      process.getBuiltinModule('node:fs').appendFileSync(list, `${path}\n`);
      return problem;
    };
  }, { list: join(folder, 'opened.txt'), problem });
/** A Mac's folder for temporary files goes by two names, so what's compared is where they really are. */
const openedFiles = ({ folder }: OpenApp) => readFileSync(join(folder, 'opened.txt'), 'utf8').trim().split('\n').map((path) => realpathSync(path));

/** Downloads the newest version, ready to go in. */
async function download(opened: OpenApp, button = 'Back Up and Install') {
  const settings = await check(opened);
  await settings.getByRole('button', { name: /^Download/ }).click();
  const install = settings.getByRole('button', { name: button });
  await expect(install).toBeEnabled();
  return install;
}

test('finds a newer version by itself, and says what’s new in it', async ({ openApp, github }) => {
  github.publish('98.0.0', { notes: '## What’s new\n\n- Notes that stick' });
  github.publish('99.0.0', {
    at: '2026-12-20T12:00:00Z',
    notes: 'Goals, and more.\n\n## Which file to download\n\nThe one for your computer.\n\n## What’s new\n\n- **Goals** for each day',
  });
  github.publish('100.0.0', { isTest: true });
  const options = { github, computer: 'win32' } satisfies OpenOptions;
  const opened = await openApp(options);
  const { page } = opened;
  const card = page.getByRole('region', { name: 'Update' });
  await expect(card).toContainText(`${productName} 99.0.0 is out, and you have ${version}.`);
  await card.getByRole('button', { name: 'See What’s New' }).click();
  const settings = settingsOf(opened);
  await expect(settings).toContainText('It came out on 20 December 2026.');
  await expect(settings.getByRole('region', { name: 'What’s new in 99.0.0' })).toContainText('Goals for each day');
  await expect(settings.getByRole('region', { name: 'What’s new in 98.0.0' })).toContainText('Notes that stick');
  await expect(settings).not.toContainText('The one for your computer');
  // It's one plain question, and nothing comes here until you ask for it.
  expect(github.asked.map(({ path }) => path)).toEqual(['/releases']);
  const { 'user-agent': agent, cookie, authorization } = github.asked[0]!.headers;
  expect([agent, cookie, authorization]).toEqual([productName, undefined, undefined]);

  await settings.getByRole('button', { name: 'Done' }).click();
  await card.getByRole('button', { name: 'Not Now' }).click();
  await expect(card).toHaveCount(0);
  await closeApp(opened);

  // It isn't brought up again, but it's still there in Settings.
  const again = await openApp({ ...options, folder: opened.folder });
  await again.page.getByRole('button', { name: 'Settings' }).click();
  await expect(settingsOf(again).getByRole('button', { name: /^Updates/ })).toContainText('Update available');
  await expect(again.page.getByRole('region', { name: 'Update', exact: true })).toHaveCount(0);
  // An even newer one is worth a mention.
  github.publish('101.0.0');
  await settingsOf(again).getByRole('button', { name: 'Done' }).click();
  await check(again);
  await expect(settingsOf(again)).toContainText(`${productName} 101.0.0`);
  await settingsOf(again).getByRole('button', { name: 'Done' }).click();
  await expect(again.page.getByRole('region', { name: 'Update', exact: true })).toContainText('101.0.0');
});

test('only looks when it’s time to, and not at all once it’s turned off', async ({ openApp, github }) => {
  github.publish('99.0.0');
  const memory = (lastLooked: number) => {
    const folder = newFolder();
    writeFileSync(join(folder, 'updates.json'), JSON.stringify({ version, lastLooked, found: [], ready: null }));
    return folder;
  };
  const day = 24 * 60 * 60_000;
  const today = await openApp({ github, folder: memory(Date.now() - day / 2) });
  const turnedOff = await openApp({ github, folder: memory(Date.now() - 2 * day), preferences: { lookForUpdates: false } });
  // It would have looked half a second after opening.
  await turnedOff.page.waitForTimeout(1500);
  expect(github.asked).toEqual([]);
  await closeApp(today);
  await openApp({ github, folder: memory(Date.now() - 2 * day) });
  await expect.poll(() => github.asked.length).toBe(1);

  // Asking for it yourself always works.
  await check(turnedOff);
  await expect(settingsOf(turnedOff)).toContainText(`${productName} 99.0.0`);
  await expect(settingsOf(turnedOff).getByRole('switch', { name: 'Look for updates' })).not.toBeChecked();
});

test('says so when it can’t find out', async ({ openApp, github }) => {
  const opened = await openApp({ github });
  const settings = await check(opened);
  await expect(settings).toContainText('This is the newest version. Last checked today');
  github.status = 403;
  const again = settings.getByRole('button', { name: 'Check Now' });
  await again.click();
  await expect(settings.getByRole('alert')).toContainText('Try again in an hour');
  await github.stop();
  await again.click();
  await expect(settings.getByRole('alert')).toContainText('You seem to be offline');
});

test('only keeps a download that’s exactly right, and you can stop it', async ({ openApp, github }) => {
  let goOn = () => {};
  github.pause = new Promise((resolve) => (goOn = resolve));
  github.publish('99.0.0', { file: Buffer.alloc(300_000, 7) });
  const opened = await openApp({ github, computer: 'win32' });
  const downloads = join(opened.folder, 'Updates');
  const settings = await check(opened);
  const start = settings.getByRole('button', { name: 'Download (300 KB)' });
  await start.click();
  await expect(settings.getByRole('progressbar', { name: 'Downloading' })).toBeVisible();
  await settings.getByRole('button', { name: 'Stop' }).click();
  await expect(start).toBeEnabled();
  expect(existsSync(downloads)).toBe(false);
  goOn();

  // The same size, but there's something else in it.
  github.sent = Buffer.alloc(300_000, 8);
  await start.click();
  await expect(settings.getByRole('alert')).toContainText('didn’t match the one on the Releases page');
  expect(existsSync(downloads)).toBe(false);
  // It stops partway.
  github.sent = Buffer.alloc(200_000, 7);
  await start.click();
  await expect(settings.getByRole('alert')).toContainText('didn’t match the one on the Releases page');

  github.sent = null;
  await start.click();
  await expect(settings.getByRole('button', { name: 'Back Up and Install' })).toBeEnabled();
  await expect(settings.getByRole('alert')).toHaveCount(0);
  expect(readdirSync(downloads)).toEqual([installer]);
  // It's still there next time, without being asked for again.
  const asked = github.asked.length;
  await closeApp(opened);
  const again = await openApp({ github, computer: 'win32', folder: opened.folder });
  await again.page.getByRole('region', { name: 'Update' }).getByRole('button', { name: 'See What’s New' }).click();
  await expect(settingsOf(again).getByRole('button', { name: 'Back Up and Install' })).toBeEnabled();
  expect(github.asked).toHaveLength(asked);

  // Something's happened to it since.
  writeFileSync(join(downloads, installer), 'Not the same');
  await pretendToOpen(again);
  await settingsOf(again).getByRole('button', { name: 'Back Up and Install' }).click();
  await expect(settingsOf(again).getByRole('alert')).toContainText('needs downloading again');
  expect(existsSync(join(opened.folder, 'opened.txt'))).toBe(false);
});

test('backs up and leaves the rest to the installer, and you carry on where you were', async ({ openApp, github }) => {
  github.publish('99.0.0');
  const options = { github, computer: 'win32' } satisfies OpenOptions;
  const opened = await openApp(options);
  const { folder } = opened;
  await newScript(opened);
  await opened.page.keyboard.type('The lamp hums.');
  const install = await download(opened);
  await pretendToOpen(opened);
  let closed = opened.app.waitForEvent('close');
  await clickToClose(install);
  await closed;
  expect(openedFiles(opened)).toEqual([realpathSync(join(folder, 'Updates', installer))]);
  const [set] = setsIn(folder);
  expect(set).toMatch(/before 99\.0\.0$/);
  expect(readdirSync(join(folder, 'Before Updates', set!)).sort()).toEqual(['Films', 'about.json', 'settings.json', 'writing.json']);
  expect(wordsIn(join(folder, 'Before Updates', set!, 'Films', 'Untitled.scripter'))).toEqual(['The lamp hums.']);

  // Windows asked if it should run, and you said no. It's the same version, right where you were.
  const same = await openApp({ ...options, folder });
  await expect(same.page.locator('.line')).toHaveText('The lamp hums.');
  await expect(same.page.getByRole('status')).toContainText(`so you still have version ${version}. Nothing’s been lost.`);
  await same.page.getByRole('button', { name: 'Updates' }).click();
  await pretendToOpen(same);
  closed = same.app.waitForEvent('close');
  await clickToClose(settingsOf(same).getByRole('button', { name: 'Back Up and Install' }));
  await closed;

  // This time it went in. The newer version is only this one again, so it's told that's what was expected.
  const note = join(folder, 'updating.json');
  writeFileSync(note, JSON.stringify({ ...JSON.parse(readFileSync(note, 'utf8')), from: '0.2.0', to: version }));
  const sets = setsIn(folder);
  const newer = await openApp({ folder, lastVersion: '0.2.0' });
  await expect(newer.page.getByRole('status')).toContainText(`You have ${productName} ${version} now.`);
  await expect(newer.page.locator('.ProseMirror-focused .line')).toHaveText('The lamp hums.');
  await newer.page.keyboard.type(' It flickers.');
  await expect(newer.page.locator('.line')).toHaveText('The lamp hums. It flickers.');
  // The backup from before it is the one that was made then, and the download's done with.
  await expect.poll(() => [existsSync(note), existsSync(join(folder, 'Updates'))]).toEqual([false, false]);
  expect(setsIn(folder)).toEqual(sets);
});

test('if the installer doesn’t start, nothing’s changed', async ({ openApp, github }) => {
  github.publish('99.0.0');
  const opened = await openApp({ github, computer: 'win32' });
  const { folder, page } = opened;
  await newScript(opened);
  await page.keyboard.type('The lamp hums.');
  const install = await download(opened);
  await pretendToOpen(opened, 'The file could not be opened.');
  await install.click();
  await expect(settingsOf(opened).getByRole('alert')).toContainText('The update didn’t start, so nothing’s changed.');
  await expect(install).toBeEnabled();
  expect(setsIn(folder)).toEqual([]);
  expect(existsSync(join(folder, 'updating.json'))).toBe(false);
  await settingsOf(opened).getByRole('button', { name: 'Done' }).click();
  await page.locator('.line').click();
  await page.keyboard.type(' It flickers.');
  await expect(page.locator('.line')).toHaveText('The lamp hums. It flickers.');
});

test('asks what to do about a film that can’t be copied', async ({ openApp, github }) => {
  github.publish('99.0.0');
  const opened = await openApp({ github, computer: 'win32' });
  const { app, folder, page } = opened;
  for (const words of ['The lamp hums.', 'It flickers.']) {
    await newScript(opened);
    await page.keyboard.type(words);
    await goHome(opened);
  }
  const install = await download(opened);
  await pretendToOpen(opened);
  // As if it's only online, and there's no internet.
  await app.evaluate(() => {
    const files = process.getBuiltinModule('node:fs/promises');
    const { copyFile } = files;
    files.copyFile = (from, ...rest) =>
      String(from).endsWith('Untitled 2.scripter') ? Promise.reject(Object.assign(new Error('Not here'), { code: 'EIO' })) : copyFile(from, ...rest);
  });
  await install.click();
  const question = page.getByRole('dialog', { name: 'Not everything could be backed up' });
  await expect(question).toContainText('“Untitled 2” couldn’t be copied');
  await question.getByRole('button', { name: 'Not Now' }).click();
  expect(setsIn(folder)).toEqual([]);
  expect(existsSync(join(folder, 'opened.txt'))).toBe(false);

  await (await check(opened)).getByRole('button', { name: 'Back Up and Install' }).click();
  const closed = app.waitForEvent('close');
  await clickToClose(question.getByRole('button', { name: 'Update Without It' }));
  await closed;
  expect(readdirSync(join(folder, 'Before Updates', setsIn(folder)[0]!, 'Films'))).toEqual(['Untitled.scripter']);
});

test('on a Mac, it opens the download and says how to finish', async ({ openApp, github }) => {
  github.publish('99.0.0');
  const opened = await openApp({ github, computer: 'darwin' });
  const { app, folder } = opened;
  await app.evaluate(({ shell }) => {
    shell.openExternal = async (page) => void Object.assign(globalThis, { openedPage: page });
  });
  const openedPage = () => app.evaluate(() => (globalThis as { openedPage?: string }).openedPage);
  const install = await download(opened, 'Back Up and Quit');
  const settings = settingsOf(opened);
  for (const step of ['drag Scripter onto Applications, and choose Replace', 'choose Open Anyway', 'their IT team can help']) {
    await expect(settings.locator('.update-steps')).toContainText(step);
  }
  await settings.getByRole('button', { name: 'Open these steps in your web browser' }).click();
  await expect.poll(openedPage).toBe(`${homepage}#update-it`);
  await settings.getByRole('button', { name: 'Open the Releases Page' }).click();
  await expect.poll(openedPage).toBe(`${homepage}/releases`);
  await pretendToOpen(opened);
  const closed = app.waitForEvent('close');
  await clickToClose(install);
  await closed;
  expect(openedFiles(opened)).toEqual([realpathSync(join(folder, 'Updates', 'Scripter-99.0.0-Mac-Apple-silicon.dmg'))]);
});

test('the computer’s own security still gets to check a download', async ({ openApp, github }) => {
  const { platform } = process;
  test.skip(platform !== 'win32' && platform !== 'darwin', 'Only Windows and Macs mark what’s been downloaded');
  github.publish('99.0.0');
  const opened = await openApp({ github });
  await download(opened, platform === 'win32' ? 'Back Up and Install' : 'Back Up and Quit');
  const [name] = readdirSync(join(opened.folder, 'Updates'));
  const path = join(opened.folder, 'Updates', name!);
  if (platform === 'win32') expect(readFileSync(`${path}:Zone.Identifier`, 'utf8')).toContain('ZoneId=3');
  else expect(execFileSync('/usr/bin/xattr', ['-p', 'com.apple.quarantine', path], { encoding: 'utf8' })).toMatch(/^0083;[0-9a-f]+;Scripter;/);
});

test('a film opened from inside a backup is a copy, so the backup stays as it was', async ({ openApp }) => {
  const first = await openApp();
  await newScript(first);
  await first.page.keyboard.type('The lamp hums.');
  await closeApp(first);
  const { folder } = first;
  const newer = await openApp({ folder, lastVersion: '0.2.0' });
  await expect(newer.page.getByRole('status')).toContainText('now.');
  await closeApp(newer);
  // It's still a backup when the folder's reached another way.
  const link = join(newFolder(), 'Shortcut');
  symlinkSync(folder, link, 'junction');
  const path = join(link, 'Before Updates', setsIn(folder)[0]!, 'Films', 'Untitled.scripter');
  const before = readFileSync(path);
  const opened = await openApp({ folder, args: [path] });
  await opened.page.locator('#start-writing').click();
  await expect(opened.page.locator('.line')).toHaveText('The lamp hums.');
  await opened.page.keyboard.type(' It flickers.');
  await goHome(opened);
  expect(await savedFilms(opened)).toEqual(['Untitled', 'Untitled (backup)']);
  await expect.poll(() => wordsIn(join(projectsFolder({ folder }), 'Untitled (backup).scripter'))).toEqual(['The lamp hums. It flickers.']);
  expect(readFileSync(path)).toEqual(before);
});
