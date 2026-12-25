import { expect } from '@playwright/test';
import { startingTopBar } from '../../src/shared/preferences';
import { clickMenu, linesOnPage, makeProject, newFolder, type OpenApp, press, resize, savedSettings, stopSuddenly, test } from '../helpers/app';
import { script } from '../helpers/script';

const film = () => makeProject('Film', script([['scene', 'INT. ONE'], ['action', 'Rain.']]));
const tools = ({ page }: OpenApp) =>
  page.locator('.tool-slot').evaluateAll((all) => all.map((slot) => (slot as HTMLElement).dataset.tool));

test('pointing at any icon quickly shows its name, what it does and its shortcut', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  const label = page.getByRole('tooltip');
  // On a small screen, the last few are behind the arrow.
  const more = page.getByRole('button', { name: 'Show the rest of your icons' });
  if (await more.isVisible()) await more.click();
  for (const name of startingTopBar) {
    const target = page.locator(`[data-tool="${name}"] [data-tip]`).first();
    const { left, top } = (await target.evaluate((element) => element.getBoundingClientRect().toJSON())) as DOMRect;
    const tip = (await target.getAttribute('data-tip'))!;
    await page.mouse.move(left + 6, top + 6);
    await expect(label.locator('b')).toHaveText(tip, { timeout: 600 });
    // What it does, on a line of its own.
    await expect(label.locator('p')).toHaveCount(2);
    const box = (await label.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  }
  await page.locator('[data-tool=undo]').hover();
  await expect(label).toHaveText(/^Undo(⌘Z|Ctrl\+Z)Take back the last thing you did$/);
  await page.mouse.move(400, 400);
  await expect(label).toHaveCount(0);
  // Nothing uses the slow, plain labels any more.
  await expect(page.locator('[title]')).toHaveCount(0);
});

test('chooses which icons are in the top bar, remembers them, and resets them', async ({ openFile }) => {
  const folder = newFolder();
  const path = film();
  const opened = await openFile(path, { folder });
  const { page } = opened;
  await expect.poll(() => tools(opened)).toEqual(startingTopBar);

  await page.getByRole('button', { name: 'All Tools' }).click();
  const all = page.getByRole('dialog', { name: 'All Tools' });
  await all.getByLabel('Search tools').fill('dual');
  await expect(all.locator('.use')).toHaveText(['Dual Dialogue']);
  await all.getByRole('button', { name: 'Dual Dialogue in my top bar' }).click();
  await all.getByLabel('Search tools').fill('underline');
  await all.getByRole('button', { name: 'Underline in my top bar' }).click();
  await page.keyboard.press('Escape');
  const wanted = [...startingTopBar.filter((name) => name !== 'underline'), 'dual'];
  await expect.poll(() => tools(opened)).toEqual(wanted);

  await page.locator('[data-tool=bold]').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Take Out of Top Bar' }).click();
  await expect.poll(() => tools(opened)).toEqual(wanted.filter((name) => name !== 'bold'));

  // Alt and an arrow moves one along without a mouse.
  await page.locator('[data-tool=redo] button').focus();
  await page.keyboard.press('Alt+ArrowLeft');
  await expect.poll(async () => (await tools(opened)).slice(0, 2)).toEqual(['redo', 'undo']);

  await expect.poll(async () => (await savedSettings(opened)).topBar.slice(0, 2)).toEqual(['redo', 'undo']);
  await stopSuddenly(opened);
  const again = await openFile(path, { folder });
  await expect.poll(async () => (await tools(again)).slice(0, 2)).toEqual(['redo', 'undo']);
  await again.page.locator('[data-tool=redo]').click({ button: 'right' });
  await again.page.getByRole('menuitem', { name: 'Reset Top Bar' }).click();
  await expect.poll(() => tools(again)).toEqual(startingTopBar);
});

test('every tool in the list has a name and an icon, and clicking one uses it', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await page.locator('.line').last().click();
  await clickMenu(opened, 'View > All Tools…');
  const all = page.getByRole('dialog', { name: 'All Tools' });
  await expect(all).toBeVisible();
  const withoutIcon = await all.locator('.use').evaluateAll((items) => items.filter((item) => !item.querySelector('svg')).map((item) => item.textContent));
  expect(withoutIcon).toEqual(['(V.O.)', '(O.S.)', '(O.C.)', "(CONT'D)"]);
  await all.getByRole('button', { name: 'Transition', exact: true }).click();
  await expect(all).toHaveCount(0);
  await expect(page.locator('.line').last()).toHaveAttribute('data-type', 'transition');
  expect(await linesOnPage(opened)).toEqual(['INT. ONE', 'Rain.']);
});

test('text size changes the screen but never the page breaks', async ({ openFile }) => {
  const long = script([['scene', 'INT. ONE'], ...Array.from({ length: 60 }, () => ['action', 'Rain keeps falling on the tin roof. '.repeat(3).trim()] as ['action', string])]);
  const opened = await openFile(makeProject('Film', long));
  const { page } = opened;
  const width = async () => (await page.locator('.page').boundingBox())!.width;
  const pages = async () => (await page.locator('.status-bar span').first().textContent())!.split(' of ')[1];
  const [before, count] = [await width(), await pages()];
  await page.getByRole('button', { name: 'Bigger text' }).click();
  await expect(page.locator('.text-size .size')).toHaveText('110%');
  expect((await width()) / before).toBeCloseTo(1.1, 2);
  await page.locator('.text-size .size').click();
  await page.getByRole('menuitemradio', { name: '75%', exact: true }).click();
  expect((await width()) / before).toBeCloseTo(0.75, 2);
  expect(await pages()).toBe(count);
  await page.locator('.text-size .size').click();
  await page.getByRole('menuitem', { name: 'Fit Page Width' }).click();
  const desk = (await page.locator('.desk').boundingBox())!;
  // There's room left on both sides, for a scrollbar, and for rounding down to a whole percentage.
  expect(await width()).toBeGreaterThan(desk.width - 40 - 17 - 9);
  expect(await width()).toBeLessThanOrEqual(desk.width);
  await press(opened, 'Mod+0');
  await expect.poll(width).toBeCloseTo(before, 0);
});

test('icons that don’t fit are one click away, and Back is always in the corner', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await resize(opened, 780, 560);
  const more = page.getByRole('button', { name: 'Show the rest of your icons' });
  await more.click();
  for (const name of startingTopBar) await expect(page.locator(`[data-tool="${name}"]`)).toBeInViewport();
  const back = page.getByRole('button', { name: 'Film Page', exact: true });
  const box = (await back.boundingBox())!;
  const bar = (await page.locator('.top-bar').boundingBox())!;
  expect(box.x - bar.x).toBeLessThan(12);
  expect(box.y - bar.y).toBeLessThan(12);
  await page.locator('.line').last().click();
  // From the script to the film's own page, then to all your films.
  await press(opened, 'Mod+[');
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeVisible();
  await press(opened, 'Mod+[');
  await expect(page.getByRole('heading', { name: 'Your Films' })).toBeVisible();
});
