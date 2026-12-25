import { expect, type Locator, type Page } from '@playwright/test';
import { shotsIn } from '../../src/shared/script/shots';
import { makeProject, type OpenApp, savedScript, test } from '../helpers/app';
import { notesIn, withNote } from '../helpers/notes';
import { lineTexts, script, type TestLine } from '../helpers/script';
import { showKeyboard, touchScreens } from '../helpers/touch';

const pier: TestLine[] = [
  ['scene', 'EXT. PIER - DAWN'], ['shot', 'WS THE EMPTY PIER'], ['action', 'A lantern swings. NELL pulls her coat tight against the wind coming off the water.'],
  ['character', 'NELL'], ['dialogue', 'You could have picked anywhere.'],
  ['shot', 'CU THE LANTERN'], ['action', 'It goes out.'],
  ['scene', 'INT. BOATHOUSE - DAY'], ['shot', 'MS NELL AT THE WORKBENCH'], ['action', 'Sawdust. A half-built boat.'],
];
const film = () => makeProject('The Pier', withNote(script(pier), 'A lantern', { text: 'Real flame or a bulb?' }));

const box = async (thing: Locator) => (await thing.boundingBox())!;
const tabs = (page: Page) => page.getByRole('navigation', { name: 'Panels' });
const goTo = (page: Page, name: string) => tabs(page).getByRole('button', { name, exact: true }).tap();
const title = (page: Page) => page.locator('.phone-bar h1 > span');
const line = (page: Page, words: string) => page.locator('.ProseMirror .line', { hasText: words });
const lines = async (opened: OpenApp) => lineTexts(await savedScript(opened));

test('a phone has one panel at a time, and Back goes through them', async ({ openFile }) => {
  const { page } = await openFile(film(), { screen: 'phone' });
  await expect(title(page)).toHaveText('The Pier');
  await expect(tabs(page).getByRole('button', { name: 'Script' })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.dock-group:visible')).toHaveCount(1);
  // The menu bar and the top bar are both in one button here.
  await expect(page.locator('.menu-bar, .tool-row')).toHaveCount(0);

  await goTo(page, 'Scenes');
  await expect(title(page)).toHaveText('Scenes');
  await expect(page.locator('.ProseMirror')).not.toBeVisible();
  await expect(page.locator('.scene')).toHaveCount(2);
  // Tapping one goes to it in the script.
  await page.locator('.scene', { hasText: 'INT. BOATHOUSE' }).tap();
  await expect(title(page)).toHaveText('The Pier');
  await expect(page.locator('.phone-bar small')).toHaveText('Page 1 of 1 · Scene 2');

  // The rest are under More, and the one you're in takes its place.
  await tabs(page).getByRole('button', { name: 'More' }).tap();
  const menu = page.getByRole('menu', { name: 'More Panels' });
  // It comes up from the bottom, across the whole screen.
  const { width, height } = touchScreens.phone;
  const place = await box(menu);
  expect([place.x, place.width, Math.round(place.y + place.height)]).toEqual([0, width, height]);
  await menu.getByRole('menuitemradio', { name: 'Characters' }).tap();
  await expect(title(page)).toHaveText('Characters');
  await expect(tabs(page).getByRole('button', { name: 'Characters' })).toHaveAttribute('aria-current', 'page');

  // Everything about somebody is one step further in. Back goes the same way out.
  await page.getByRole('button', { name: /^NELL/ }).first().tap();
  await expect(title(page)).toHaveText('Inspector');
  await page.getByRole('button', { name: 'Back to Characters' }).tap();
  await page.getByRole('button', { name: 'Back to Script' }).tap();
  await expect(title(page)).toHaveText('The Pier');
  await page.getByRole('button', { name: 'Film Page' }).tap();
  await expect(page.locator('.film-page')).toBeVisible();
});

test('a menu on a phone goes away when you tap beside it, without pressing what’s there', async ({ openFile }) => {
  const { page } = await openFile(film(), { screen: 'phone' });
  await page.getByRole('button', { name: 'Menu', exact: true }).tap();
  const menu = page.locator('.popup-menu').first();
  await expect(menu).toBeVisible();
  // A smaller menu takes its place, and has a way back.
  await menu.getByRole('menuitem', { name: 'View' }).tap();
  await expect(menu.locator('header b').last()).toHaveText('View');
  await page.getByRole('button', { name: 'Back', exact: true }).tap();
  await expect(menu.getByRole('menuitem', { name: 'View' })).toBeVisible();
  await page.touchscreen.tap(26, 26);
  await expect(menu).toHaveCount(0);
  // That's where the way back to the film's page is, and it wasn't pressed.
  await expect(page.locator('.ProseMirror')).toBeVisible();
});

test('a page’s words fit the phone, and the whole page does when it’s on its side', async ({ openFile }) => {
  const { page } = await openFile(film(), { screen: 'phone' });
  const { width } = touchScreens.phone;
  const words = await box(page.locator('.ProseMirror'));
  expect(words.x).toBeGreaterThanOrEqual(4);
  expect(words.x + words.width).toBeLessThanOrEqual(width);
  // They're as big as that allows.
  expect(words.width).toBeGreaterThan(width * 0.9);

  const side = touchScreens['phone on its side'];
  await page.setViewportSize(side);
  // The tabs go down the side, to leave room for the script.
  await expect.poll(async () => (await box(tabs(page))).height).toBe(side.height);
  const across = await box(tabs(page));
  const paper = page.locator('.page').first();
  await expect.poll(async () => (await box(paper)).width).toBeGreaterThan(words.width * 1.5);
  await expect.poll(async () => { const { x, width } = await box(paper); return [x >= across.width, x + width <= side.width]; }).toEqual([true, true]);
});

test('quick edits: tap a line and type, with the tools just above the keyboard', async ({ openFile }) => {
  const opened = await openFile(film(), { screen: 'phone' });
  const { page } = opened;
  const { height } = touchScreens.phone;
  await expect(page.locator('.ProseMirror')).not.toBeFocused();
  await line(page, 'It goes out.').tap();
  await expect(page.locator('.ProseMirror')).toBeFocused();
  await showKeyboard(page, 336);
  const tools = page.getByRole('toolbar', { name: 'Tools' });
  await expect(tools).toBeVisible();
  await expect(tabs(page)).toHaveCount(0);
  const { y, height: tall } = await box(tools);
  expect(Math.round(y + tall)).toBe(height - 336);
  // What you're writing is above them.
  const here = await box(line(page, 'It goes out.'));
  expect(here.y + here.height).toBeLessThanOrEqual(y);

  await page.keyboard.press('End');
  await page.keyboard.type(' Then it comes back.');
  const kind = tools.getByRole('button', { name: 'Line type' });
  await expect(kind).toHaveText('Action');
  await kind.tap();
  // The menu goes over the tools, above the keyboard, and the cursor stays where it was.
  const menu = page.locator('.popup-menu');
  const { y: top, height: long } = await box(menu);
  expect(Math.round(top + long)).toBe(height - 336);
  await expect(page.locator('.ProseMirror')).toBeFocused();
  await menu.getByText('Shot', { exact: true }).tap();
  await expect(kind).toHaveText('Shot');
  await tools.getByRole('button', { name: 'Done' }).tap();
  await expect(page.locator('.ProseMirror')).not.toBeFocused();
  await showKeyboard(page, 0);
  await expect(tabs(page)).toBeVisible();
  await expect.poll(async () => (await lines(opened))[6]).toEqual(['shot', 'It goes out. Then it comes back.']);
  await page.getByRole('button', { name: 'Undo' }).tap();
  await expect.poll(async () => (await lines(opened))[6]).toEqual(['action', 'It goes out. Then it comes back.']);
});

test('on its side, the line you tap stays in view above the keyboard', async ({ openFile }) => {
  const { page } = await openFile(film(), { screen: 'phone on its side' });
  const { height } = touchScreens['phone on its side'];
  await line(page, 'You could have').scrollIntoViewIfNeeded();
  await line(page, 'You could have').tap();
  await showKeyboard(page, 200);
  await expect(page.locator('.phone-bar')).not.toBeVisible();
  const tools = await box(page.getByRole('toolbar', { name: 'Tools' }));
  expect(Math.round(tools.y + tools.height)).toBe(height - 200);
  const here = await box(line(page, 'You could have'));
  expect(here.y).toBeGreaterThanOrEqual(0);
  // A row's slightly taller than the words in it.
  expect(here.y + here.height).toBeLessThanOrEqual(tools.y + 3);
});

test('notes on a phone: write one for the scene, and tick one off', async ({ openFile }) => {
  const opened = await openFile(film(), { screen: 'phone' });
  const { page } = opened;
  await goTo(page, 'Notes');
  const notes = page.getByLabel('Notes for scene 1');
  await notes.tap();
  await showKeyboard(page, 336);
  // There's no use for the script's tools here.
  await expect(page.getByRole('toolbar', { name: 'Tools' })).toHaveCount(0);
  await page.keyboard.type('Ask about the tide.');
  await showKeyboard(page, 0);
  await page.getByRole('button', { name: /^Done: Real flame/ }).tap();
  await expect.poll(async () => notesIn(await savedScript(opened)).map(({ text, isDone }) => [text, isDone])).toEqual([['Real flame or a bulb?', true]]);
  await expect.poll(async () => JSON.stringify((await savedScript(opened)).toJSON())).toContain('Ask about the tide.');
});

test('ticking off shots on a phone, scene by scene', async ({ openFile }) => {
  const opened = await openFile(film(), { screen: 'phone' });
  const { page } = opened;
  await goTo(page, 'Shots');
  const scene = (name: string) => page.locator('.shots').getByRole('region', { name });
  await expect(scene('EXT. PIER').getByText('2 shots to go')).toBeVisible();
  const tick = page.getByRole('checkbox', { name: 'Shot 1 done' });
  // It's easy to press, even in a hurry.
  const { width, height } = await box(tick);
  expect(Math.min(width, height)).toBeGreaterThanOrEqual(28);
  await tick.tap();
  await expect(scene('EXT. PIER').getByText('1 shot to go')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Shot 2 done' }).tap();
  await expect(scene('EXT. PIER').getByText('All done')).toBeVisible();
  await expect(page.locator('.shots')).toContainText('2 of 3 shots done');
  const done = async () => shotsIn(await savedScript(opened)).map(({ isDone }) => isDone);
  await expect.poll(done).toEqual([true, true, false]);
  await page.getByRole('button', { name: 'Undo' }).tap();
  await expect.poll(done).toEqual([true, false, false]);

  // Everything about a shot is a tap away.
  await page.getByRole('button', { name: 'Shot 3', exact: true }).tap();
  await expect(title(page)).toHaveText('Inspector');
  await expect(page.locator('.details-body')).toContainText('Shot 3');
});

test('windows with a lot in them have the whole of a phone’s screen', async ({ openFile }) => {
  const { page } = await openFile(film(), { screen: 'phone' });
  const { width, height } = touchScreens.phone;
  const pick = async (...names: string[]) => {
    await page.getByRole('button', { name: 'Menu', exact: true }).tap();
    for (const name of names) await page.getByRole('menuitem', { name, exact: true }).tap();
  };
  await pick('File', 'Export…');
  const dialog = page.getByRole('dialog');
  expect(await box(dialog)).toEqual({ x: 0, y: 0, width, height });
  // There's room for the choices or the preview, and a button to go between them.
  await expect(dialog.locator('.options')).toBeVisible();
  await expect(dialog.locator('.preview')).not.toBeVisible();
  await dialog.getByRole('button', { name: 'Preview', exact: true }).tap();
  await expect(dialog.locator('.preview .sheet').first()).toBeVisible();
  await expect(dialog.locator('.options')).not.toBeVisible();
  await dialog.getByRole('button', { name: 'Choices', exact: true }).tap();
  await dialog.getByRole('button', { name: 'Cancel' }).tap();

  await pick('File', 'Settings…');
  expect(await box(dialog)).toEqual({ x: 0, y: 0, width, height });
  await dialog.getByRole('button', { name: 'About' }).tap();
  await expect(dialog.getByText('Without the internet')).toBeVisible();
  await dialog.getByRole('button', { name: 'Done' }).tap();
  await expect(dialog).toHaveCount(0);
});

test('nothing on a phone runs off the side of the screen', async ({ openFile }) => {
  const { page } = await openFile(film(), { screen: 'phone' });
  const sticksOut = () =>
    page.evaluate(() => {
      // What's inside something that slides sideways is meant to be wider.
      const slides = (element: Element | null): boolean =>
        element !== null && (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(element).overflowX) || slides(element.parentElement));
      return [...document.querySelectorAll('#root *')]
        .filter((element) => element.checkVisibility() && element.getBoundingClientRect().right > innerWidth + 1 && !slides(element.parentElement))
        .map(({ tagName, className }) => `${tagName} ${className}`);
    });
  for (const name of ['Script', 'Scenes', 'Notes', 'Shots']) {
    await goTo(page, name);
    expect([name, await sticksOut()]).toEqual([name, []]);
  }
  await tabs(page).getByRole('button', { name: 'More' }).tap();
  const names = await page.getByRole('menu', { name: 'More Panels' }).getByRole('menuitemradio').allTextContents();
  await page.getByRole('button', { name: 'Close', exact: true }).tap();
  for (const name of names) {
    await tabs(page).getByRole('button').last().tap();
    await page.getByRole('menuitemradio', { name, exact: true }).tap();
    expect([name, await sticksOut()]).toEqual([name, []]);
  }
  await page.locator('.phone-bar').getByRole('button').first().tap();
  await page.getByRole('button', { name: 'Film Page' }).tap();
  expect(await sticksOut()).toEqual([]);
  await page.getByRole('button', { name: 'Home' }).tap();
  await page.locator('.home').waitFor();
  expect(await sticksOut()).toEqual([]);
});
