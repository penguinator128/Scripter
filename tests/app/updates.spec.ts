import { expect } from '@playwright/test';
import { productName, version } from '../../package.json' with { type: 'json' };
import {
  clickMenu, closeApp, filmCard, goHome, newScript, type OpenApp, openFromHome, type OpenOptions, savedFilms, savedSettings, settingsMenu,
  test,
} from '../helpers/app';

const settingsOf = ({ page }: OpenApp) => page.getByRole('dialog', { name: 'Settings' });
const openUpdates = async (opened: OpenApp) => {
  await clickMenu(opened, 'Help > Check for Updates…');
  const settings = settingsOf(opened);
  await expect(settings.getByRole('button', { name: /^Updates/ })).toHaveAttribute('aria-current', 'page');
  return settings;
};
const useLight = async (opened: OpenApp) => {
  await clickMenu(opened, settingsMenu(opened));
  const settings = settingsOf(opened);
  await settings.getByRole('button', { name: 'Appearance' }).click();
  await settings.getByRole('button', { name: 'Light', exact: true }).click();
  await settings.getByRole('button', { name: 'Done' }).click();
};

/** Opens it again as if it was an older version the last time. */
async function openUpdated(openApp: (options?: OpenOptions) => Promise<OpenApp>, opened: OpenApp, from: string): Promise<OpenApp> {
  if (opened.isWebsite) {
    await opened.page.evaluate((from) => localStorage.setItem('updates', JSON.stringify({ version: from, build: 'older' })), from);
    await opened.page.reload();
    return opened;
  }
  await closeApp(opened);
  return openApp({ folder: opened.folder, lastVersion: from });
}

test('a newer version backs everything up before it starts, and you can bring any of it back', async ({ openApp }) => {
  const before = await openApp({ preferences: { theme: 'dark' } });
  for (const words of ['Rain on a tin roof.', 'The kettle boils.', 'A paper boat.']) {
    await newScript(before);
    await before.page.keyboard.type(words);
    await goHome(before);
  }
  const opened = await openUpdated(openApp, before, '0.1.0');
  const { page } = opened;
  const words = page.locator('.line').first();
  await expect(page.getByRole('status')).toContainText(`You have ${productName} ${version} now.`);
  await page.getByRole('button', { name: 'What’s New' }).click();
  await expect(settingsOf(opened)).toContainText('3 films and your settings');
  await page.keyboard.press('Escape');

  // One's changed, one's gone, and so is the way it looked.
  await useLight(opened);
  await page.getByRole('button', { name: 'More for Untitled 2', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Delete…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^(Delete|Move to)/ }).click();
  await expect(filmCard(opened, 'Untitled 2')).toHaveCount(0);
  await openFromHome(opened, 'Untitled');
  await page.keyboard.type(' No more.');
  await expect(words).toHaveText('Rain on a tin roof. No more.');

  // It's asked for with the film still open.
  const bring = page.getByRole('dialog', { name: 'Bring Back a Backup' });
  const film = (name: string) => bring.getByRole('listitem').filter({ hasText: new RegExp(`^${name}Edited`) });
  await (await openUpdates(opened)).getByRole('button', { name: 'Bring Back…' }).click();
  await expect(film('Untitled')).toContainText('Changed since');
  await expect(film('Untitled 2')).toContainText('Not here any more');
  await expect(film('Untitled 3')).toContainText('Just the same now');
  await expect(film('Untitled 3').getByRole('checkbox')).toBeDisabled();
  await expect(bring.getByRole('button', { name: 'Bring Back 1 Film' })).toBeEnabled();
  await bring.getByLabel('Every film that’s different now').check();
  await bring.getByLabel('Your settings').check();
  await bring.getByRole('button', { name: 'Bring Back 2 Films and Your Settings' }).click();
  await expect(page.getByRole('status')).toContainText('Brought back 2 films and your settings.');
  await expect(filmCard(opened, 'Untitled 2')).toBeVisible();
  await expect.poll(async () => (await savedSettings(opened)).theme).toBe('dark');

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('status')).toContainText('Everything’s back how it was.');
  await expect(filmCard(opened, 'Untitled 2')).toHaveCount(0);
  expect(await savedFilms(opened)).toEqual(['Untitled', 'Untitled 3']);
  await expect.poll(async () => (await savedSettings(opened)).theme).toBe('light');
  await openFromHome(opened, 'Untitled');
  await expect(words).toHaveText('Rain on a tin roof. No more.');

  // There's one from before that now too. This time it's only the film.
  const settings = await openUpdates(opened);
  await expect(settings.getByRole('listitem').filter({ hasText: 'Before bringing back a backup' })).toContainText('1 film and your settings');
  await settings.getByRole('listitem').filter({ hasText: `Before ${version}` }).getByRole('button', { name: 'Bring Back…' }).click();
  await film('Untitled 2').getByRole('checkbox').uncheck();
  await film('Untitled').getByRole('checkbox').check();
  await bring.getByRole('button', { name: 'Bring Back 1 Film' }).click();
  await expect(page.getByRole('status')).toContainText('Brought back 1 film.');
  await openFromHome(opened, 'Untitled');
  await expect(words).toHaveText('Rain on a tin roof.');
  expect((await savedSettings(opened)).theme).toBe('light');
});

test('a backup’s only made the first time, and never when it’s brand new', async ({ openApp }) => {
  const first = await openApp({ preferences: { theme: 'light' } });
  await expect(await openUpdates(first)).toContainText('There’ll be one here from your next update onwards.');
  await first.page.keyboard.press('Escape');
  const second = await openUpdated(openApp, first, '0.1.0');
  await expect(second.page.getByRole('status')).toContainText('now.');
  // There aren't any films yet, but there are settings.
  await expect((await openUpdates(second)).getByRole('listitem').filter({ hasText: 'Before' })).toContainText('Your settings');
  await second.page.keyboard.press('Escape');
  let third = second;
  if (second.isWebsite) await second.page.reload();
  else {
    await closeApp(second);
    third = await openApp({ folder: second.folder });
  }
  await expect(third.page.getByRole('heading', { name: productName })).toBeVisible();
  await expect(third.page.getByRole('status')).toHaveCount(0);
  await expect((await openUpdates(third)).getByRole('button', { name: 'Bring Back…' })).toHaveCount(1);
});
