import { expect, type Page } from '@playwright/test';
import { clickMenu, goHome, makeProject, newScript, savedScript, test } from '../helpers/app';
import { lineTexts, script } from '../helpers/script';

const film = () => makeProject('The Pier', script([['scene', 'EXT. PIER - DAWN'], ['action', 'A lantern swings.'], ['character', 'NELL'], ['dialogue', 'Who’s there?']]));
/** What the browser's own Back button does. */
const back = (page: Page) => page.evaluate(() => history.back());

test('the browser’s Back goes from the script to the film’s page to the first screen, and saves on the way', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await page.locator('.line', { hasText: 'A lantern swings.' }).click();
  await page.keyboard.press('Home');
  await page.keyboard.type('Fog. ');
  await back(page);
  await expect(page.locator('.film-page')).toBeVisible();
  await back(page);
  await expect(page.locator('.home')).toBeVisible();
  await expect(page.locator('.home .film')).toHaveCount(1);
  await page.locator('.home .film').click();
  await page.locator('#start-writing').click();
  await expect.poll(async () => lineTexts(await savedScript(opened))[1]).toEqual(['action', 'Fog. A lantern swings.']);
});

test('Back closes a window that’s open first, and then carries on as usual', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await clickMenu(opened, 'File > Export…');
  await expect(page.getByRole('dialog')).toBeVisible();
  await back(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.ProseMirror')).toBeVisible();

  // Closing one yourself doesn't leave anything behind that Back has to get through first.
  for (let time = 0; time < 3; time++) {
    await clickMenu(opened, 'File > Settings…');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await back(page);
  await expect(page.locator('.film-page')).toBeVisible();
});

test('Back still works after the page is opened again, and twice quickly is two steps', async ({ openFile }) => {
  const { page } = await openFile(film());
  await page.reload();
  await expect(page.locator('.ProseMirror')).toBeVisible();
  await back(page);
  await expect(page.locator('.film-page')).toBeVisible();
  await page.locator('#start-writing').click();
  await page.locator('.ProseMirror').waitFor();
  await page.evaluate(() => {
    history.back();
    setTimeout(() => history.back(), 30);
  });
  await expect(page.locator('.home')).toBeVisible();
  await expect(page.locator('.home .film')).toHaveCount(1);
});

test('on the first screen, Back leaves for wherever you were before', async ({ openApp }) => {
  const opened = await openApp();
  const { page } = opened;
  // Somewhere else, then Scripter, the way a link or a bookmark would.
  await page.goto('licences.txt');
  await page.goto('/');
  await page.locator('.home').waitFor();
  await newScript(opened);
  await page.keyboard.type('INT. PORCH - NIGHT');
  await goHome(opened);
  await back(page);
  await expect.poll(() => page.url()).toContain('licences.txt');
  await page.locator('pre').waitFor();

  // And forward again, where nothing's been lost.
  await page.goForward();
  await page.locator('.home').waitFor();
  await expect(page.locator('.home .film')).toHaveCount(1);
});

test('with nowhere to go back to, Back on the first screen stays there', async ({ openApp }) => {
  const first = await openApp();
  // A new tab that's never been anywhere else, or the website on a Home Screen.
  const [page] = await Promise.all([
    first.page.context().waitForEvent('page'),
    first.page.evaluate(() => void window.open('/', '_blank', 'noopener')),
  ]);
  const opened = { ...first, page };
  await page.locator('.home').waitFor();
  await newScript(opened);
  await page.keyboard.type('INT. PORCH - NIGHT');
  await goHome(opened);
  await back(page);
  // It tries to leave, and then gets ready for the next time you press it.
  await expect.poll(() => page.evaluate(() => (history.state as { place?: number } | null)?.place ?? 0)).toBe(0);
  await expect(page.locator('.home .film')).toHaveCount(1);
  // Opening the film again, Back works the same as ever.
  await page.locator('.home .film').click();
  await expect(page.locator('.film-page')).toBeVisible();
  await back(page);
  await expect(page.locator('.home')).toBeVisible();
  await expect(page.locator('.film-page')).toHaveCount(0);
});

test('on a phone, Back goes through the panels and closes menus', async ({ openFile }) => {
  const { page } = await openFile(film(), { screen: 'phone' });
  const title = page.locator('.phone-bar h1 > span');
  await page.locator('.phone-tabs').getByText('Scenes').tap();
  await expect(title).toHaveText('Scenes');
  await page.getByRole('button', { name: 'Menu', exact: true }).tap();
  await expect(page.locator('.popup-menu')).toBeVisible();
  await back(page);
  await expect(page.locator('.popup-menu')).toHaveCount(0);
  await expect(title).toHaveText('Scenes');
  await back(page);
  await expect(title).toHaveText('The Pier');
  await expect(page.locator('.ProseMirror')).toBeVisible();
  await back(page);
  await expect(page.locator('.film-page')).toBeVisible();
});
