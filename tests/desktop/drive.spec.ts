import { expect } from '@playwright/test';
import { chooseFile, closeApp, filmCard, goHome, goToRowEnd, linesOnPage, makeProject, newFolder, newScript, type OpenApp, openFromHome, press, signIn, test } from '../helpers/app';
import { Computer, wordsIn } from '../helpers/computer';
import type { PretendGoogle } from '../helpers/google';
import { script, type TestLine } from '../helpers/script';

// Google Drive, with a pretend Google that's as fussy as the real one. The other computer is pretend too.

/** How it's going, in the top bar or on the first screen. */
const badge = ({ page }: OpenApp, says = '') => page.locator('.title-row, .home-page > header').getByRole('button', { name: `Google Drive: ${says}` });
async function choose(opened: OpenApp, choice: string): Promise<void> {
  await badge(opened).click();
  await opened.page.getByRole('menu', { name: 'Google Drive' }).getByRole('menuitem', { name: choice }).or(opened.page.getByRole('menuitemradio', { name: choice })).click();
}
const syncNow = (opened: OpenApp) => choose(opened, 'Sync Now');
/** What's in Google Drive, by the name of each file. */
const inDrive = (google: PretendGoogle) => Object.fromEntries(google.films.map((file) => [file.name, wordsIn(google.latest(file))]));

/** Another computer that's signed in already, with some films. */
async function otherComputer(google: PretendGoogle, films: Record<string, string>): Promise<Computer> {
  const computer = new Computer(google, 'Windows PC');
  for (const [name, words] of Object.entries(films)) computer.write(name, words, { id: name.toLowerCase().replaceAll(' ', ''), editedAt: Date.now() - 60_000 });
  return computer.signIn();
}
/** Writes in a film there, and sends it to Google Drive. */
async function writeThere(computer: Computer, name: string, before: string, after: string): Promise<void> {
  computer.rewrite(name, before, after);
  await computer.sync.sync();
}

test('films go to Google Drive once you’ve signed in, and signing out leaves them all where they are', async ({ openApp, google }) => {
  const folder = newFolder();
  const opened = await openApp({ folder, google });
  const { page } = opened;
  await newScript(opened);
  await page.keyboard.type('The tide goes out.');
  // It's up to you, so nothing's gone anywhere yet.
  await expect(badge(opened)).toHaveCount(0);
  await goHome(opened);
  await signIn(opened);
  await expect(badge(opened, 'Synced')).toBeVisible();
  await expect.poll(() => inDrive(google)).toEqual({ 'Untitled.scripter': 'The tide goes out.' });
  expect(google.folders.map(({ name }) => name)).toEqual(['Scripter']);
  await expect(filmCard(opened, 'Untitled').getByRole('img', { name: 'Google Drive: Synced' })).toBeVisible();

  await openFromHome(opened, 'Untitled');
  await goToRowEnd(opened);
  await page.keyboard.type(' It comes back.');
  await expect(badge(opened, 'Syncing')).toBeVisible();
  await syncNow(opened);
  await expect.poll(() => inDrive(google)).toEqual({ 'Untitled.scripter': 'The tide goes out. It comes back.' });
  await expect(badge(opened, 'Synced')).toBeVisible();

  await choose(opened, 'Account…');
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await expect(settings).toContainText('Robin Sample');
  await expect(settings).toContainText('robin@example.com');
  await expect(settings).toContainText(/Last synced today at/);
  await settings.getByRole('button', { name: 'Sign Out' }).click();
  await expect(settings.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(badge(opened)).toHaveCount(0);
  expect((await linesOnPage(opened))[0]).toBe('The tide goes out. It comes back.');
  expect(Object.keys(inDrive(google))).toEqual(['Untitled.scripter']);
  await goHome(opened);
  await expect(filmCard(opened, 'Untitled')).toBeVisible();
});

test('a film from another computer is ready to open, and what you write goes back to it', async ({ openApp, google }) => {
  const pc = await otherComputer(google, { Lighthouse: 'The lamp turns.' });
  const opened = await openApp({ google });
  const { page } = opened;
  await signIn(opened);
  await openFromHome(opened, 'Lighthouse');
  expect((await linesOnPage(opened))[0]).toBe('The lamp turns.');
  await goToRowEnd(opened);
  await page.keyboard.type(' Then it stops.');
  await syncNow(opened);
  await expect.poll(() => inDrive(google)).toEqual({ 'Lighthouse.scripter': 'The lamp turns. Then it stops.' });
  await pc.sync.sync();
  expect(pc.films).toEqual({ Lighthouse: 'The lamp turns. Then it stops.' });
});

test('a newer version of the film that’s open is swapped in when you pause, and you keep your place', async ({ openApp, google }) => {
  const opened = await openApp({ google });
  const { page } = opened;
  await signIn(opened);
  const steps = Array.from({ length: 90 }, (_, i): TestLine => ['action', `Step ${i + 1}.`]);
  await chooseFile(opened, makeProject('Stairs', script([['scene', 'INT. STAIRS - DAY'], ...steps])), () => page.getByRole('button', { name: 'Open…' }).click());
  await page.locator('#start-writing').click();
  if (!opened.isWebsite) await choose(opened, 'Keep in Google Drive');
  await expect(badge(opened, 'Synced')).toBeVisible();
  const line = page.getByText('Step 60.', { exact: true });
  await line.click();
  await goToRowEnd(opened);
  const placeOf = () => line.evaluate((element) => Math.round(element.getBoundingClientRect().top));
  const place = await placeOf();

  await writeThere(await otherComputer(google, {}), 'Stairs', 'Step 2.', 'Step 2, twice.');
  await syncNow(opened);
  await expect(page.getByText('“Stairs” was changed on your Windows PC, so this is the newest version.')).toBeVisible();
  await expect(page.getByText('Step 2, twice.')).toHaveCount(1);
  expect(await placeOf()).toBe(place);
  await expect(badge(opened, 'Synced')).toBeVisible();
  // The cursor's where it was, so you can carry straight on.
  await page.keyboard.type(' Out of breath.');
  await expect(page.getByText('Step 60. Out of breath.')).toBeVisible();
  await press(opened, 'Mod+Z');
  await press(opened, 'Mod+Z');
  await expect(page.getByText('Step 2, twice.')).toHaveCount(1);
});

test('when a film was changed in two places you see both, and choose', async ({ openApp, google }) => {
  const pc = await otherComputer(google, { Lighthouse: 'The lamp turns.', Harbour: 'Boats knock together.' });
  const opened = await openApp({ google });
  const { page } = opened;
  await signIn(opened);
  await openFromHome(opened, 'Lighthouse');
  await goToRowEnd(opened);
  await page.keyboard.type(' It stops.');
  await writeThere(pc, 'Lighthouse', 'turns.', 'turns. It flickers.');
  await syncNow(opened);
  await expect(badge(opened, 'Needs attention')).toBeVisible();
  await expect(page.getByText('“Lighthouse” was changed here and on your Windows PC.')).toBeVisible();
  await page.getByRole('button', { name: 'Choose What to Do…' }).click();
  const versions = page.getByRole('dialog', { name: '“Lighthouse” was changed in two places' });
  const sides = versions.locator('.versions-pages > section');
  await expect(sides.first()).toContainText('The lamp turns. It stops.');
  await expect(sides.last()).toContainText('The lamp turns. It flickers.');
  await expect(versions.locator('.differs-words')).toHaveText(['stops', 'flickers']);
  await expect(versions).toContainText('on your Windows PC');
  // There's no hurry.
  await versions.getByRole('button', { name: 'Decide Later' }).click();
  expect((await linesOnPage(opened))[0]).toBe('The lamp turns. It stops.');

  await choose(opened, 'Choose What to Do…');
  await versions.getByRole('button', { name: 'Use the one from Google Drive' }).click();
  await expect(page.getByText('Carrying on with the one from Google Drive.')).toBeVisible();
  expect((await linesOnPage(opened))[0]).toBe('The lamp turns. It flickers.');
  await expect(badge(opened, 'Synced')).toBeVisible();

  // The first screen lists the ones that need you too. Keeping both makes the other one a film of its own.
  await goHome(opened);
  await openFromHome(opened, 'Harbour');
  await goToRowEnd(opened);
  await page.keyboard.type(' Gulls.');
  await writeThere(pc, 'Harbour', 'together.', 'together. Fog.');
  await goHome(opened);
  await expect(page.getByRole('region', { name: 'Films that need you' })).toContainText('“Harbour” was changed here and on your Windows PC.');
  await page.getByRole('region', { name: 'Films that need you' }).getByRole('button').click();
  await page.getByRole('button', { name: 'Keep Both' }).click();
  await expect(page.getByText('Kept both.')).toBeVisible();
  await expect(filmCard(opened, 'Harbour (from Google Drive)')).toBeVisible();
  await expect
    .poll(() => inDrive(google))
    .toEqual({
      'Lighthouse.scripter': 'The lamp turns. It flickers.',
      'Harbour.scripter': 'Boats knock together. Gulls.',
      'Harbour (from Google Drive).scripter': 'Boats knock together. Fog.',
    });
  await expect(page.getByRole('region', { name: 'Films that need you' })).toHaveCount(0);
});

test('offline, everything still works, and it catches up by itself', async ({ openApp, google }) => {
  await otherComputer(google, { Lighthouse: 'The lamp turns.' });
  const opened = await openApp({ google });
  const { page } = opened;
  await signIn(opened);
  await openFromHome(opened, 'Lighthouse');
  google.instead(() => true, null, 1000);
  await goToRowEnd(opened);
  await page.keyboard.type(' Nobody sees.');
  await syncNow(opened);
  await expect(badge(opened, 'Offline')).toBeVisible();
  await expect(page.locator('.save-state')).toContainText('Saved');
  await page.keyboard.type(' Not yet.');
  google.calm();
  // The window hears that the internet's back.
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(badge(opened, 'Offline')).toHaveCount(0);
  await syncNow(opened);
  await expect.poll(() => inDrive(google)).toEqual({ 'Lighthouse.scripter': 'The lamp turns. Nobody sees. Not yet.' });
  await expect(badge(opened, 'Synced')).toBeVisible();
});

test('a film that’s deleted from Google Drive stays here until you’ve decided', async ({ openApp, google }) => {
  const pc = await otherComputer(google, { Lighthouse: 'The lamp turns.' });
  const opened = await openApp({ google });
  const { page } = opened;
  await signIn(opened);
  await expect(filmCard(opened, 'Lighthouse')).toBeVisible();
  pc.delete('Lighthouse', true);
  await pc.sync.sync();
  expect(inDrive(google)).toEqual({});
  await syncNow(opened);
  await expect(page.getByRole('region', { name: 'Films that need you' })).toContainText('“Lighthouse” was deleted from Google Drive.');
  await page.getByRole('region', { name: 'Films that need you' }).getByRole('button').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Put Back in Google Drive' }).click();
  await expect.poll(() => inDrive(google)).toEqual({ 'Lighthouse.scripter': 'The lamp turns.' });

  // Deleting one yourself asks where from.
  await page.getByRole('button', { name: 'More for Lighthouse' }).click();
  await page.getByRole('menuitem', { name: 'Delete…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete Only Here' }).click();
  await expect(filmCard(opened, 'Lighthouse')).toHaveCount(0);
  await expect(page.getByText('Only in Google Drive (1)')).toBeVisible();
  await page.getByText('Only in Google Drive (1)').click();
  await page.getByRole('button', { name: 'Download Lighthouse' }).click();
  await expect(filmCard(opened, 'Lighthouse')).toBeVisible();
  await page.getByRole('button', { name: 'More for Lighthouse' }).click();
  await page.getByRole('menuitem', { name: 'Delete…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete Everywhere' }).click();
  await expect(filmCard(opened, 'Lighthouse')).toHaveCount(0);
  await expect.poll(() => inDrive(google)).toEqual({});
});

test('when Google wants you to sign in again, it says so and nothing stops', async ({ openApp, google }) => {
  const opened = await openApp({ google });
  const { page } = opened;
  await signIn(opened);
  await newScript(opened);
  await page.keyboard.type('Low tide.');
  google.endAll(true);
  await goHome(opened);
  await expect(badge(opened, 'Needs attention')).toBeVisible();
  await expect(filmCard(opened, 'Untitled')).toBeVisible();
  await signIn(opened, () => page.getByRole('button', { name: 'Sign In Again' }).click());
  await expect.poll(() => inDrive(google)).toEqual({ 'Untitled.scripter': 'Low tide.' });
  await expect(badge(opened, 'Synced')).toBeVisible();
});

test('a copy that hasn’t been set up for Google Drive never mentions it', async ({ openApp }) => {
  const opened = await openApp();
  const { page } = opened;
  await expect(page.getByRole('button', { name: 'New Film' })).toBeVisible();
  await expect(page.getByText(/Google/)).toHaveCount(0);
  await press(opened, 'Mod+,');
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await expect(settings.getByRole('button', { name: 'Appearance', exact: true })).toBeVisible();
  await expect(settings.getByRole('button', { name: 'Account' })).toHaveCount(0);
  await settings.getByRole('searchbox').fill('google');
  await expect(settings).toContainText(/Nothing/);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await newScript(opened);
  await expect(badge(opened)).toHaveCount(0);
  await closeApp(opened);
});
