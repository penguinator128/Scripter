import { expect, type Locator, type Page } from '@playwright/test';
import type { Board } from '../../src/shared/script/board';
import type { Plan } from '../../src/shared/script/plan';
import { columnsIn } from '../../src/shared/script/shot-list';
import { settingsOf } from '../../src/shared/script/schema';
import { clickMenu, goToRowEnd, goToRowStart, linesOnPage, makeProject, type OpenApp, press, savedScript, test } from '../helpers/app';
import { notesIn, pointing } from '../helpers/notes';
import { script } from '../helpers/script';

// Everything here is done with the keyboard, apart from opening a panel.

const film = () =>
  makeProject('Film', script([
    ['scene', 'INT. KITCHEN - DAY'], ['shot', 'CU THE KETTLE'], ['action', 'Rain on the window.'], ['character', 'SAM'], ['dialogue', 'Kettle’s on.'],
    ['scene', 'EXT. GARDEN - NIGHT'], ['action', 'A fox crosses the lawn.'],
  ]));

const width = async (region: Locator) => Math.round((await region.boundingBox())!.width);
const isOn = (locator: Locator) => locator.evaluate((one) => one === document.activeElement);
/** Long enough for the script to see where its cursor is, by the page's own clock. Nobody's fingers are quicker. */
const aMoment = (page: Page) => page.evaluate(() => new Promise((done) => setTimeout(done, 60)));

async function goToScript({ page }: OpenApp): Promise<void> {
  await page.locator('.ProseMirror').focus();
  await aMoment(page);
}

/** Goes down a menu, into smaller ones, and chooses the last. */
async function choose({ page }: OpenApp, ...names: string[]): Promise<void> {
  for (const [index, name] of names.entries()) {
    const choice = page.getByRole('menu').nth(index).getByRole('menuitem', { name, exact: true });
    await expect(choice).toBeVisible();
    for (let times = 0; times < 40 && !(await isOn(choice)); times++) await page.keyboard.press('ArrowDown');
    await expect(choice).toBeFocused();
    await page.keyboard.press(index < names.length - 1 ? 'ArrowRight' : 'Enter');
  }
}

test('panels can be made bigger and moved, and F6 goes round them', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  const region = (name: string) => page.getByRole('region', { name, exact: true });
  const before = await width(region('Scenes'));
  const bar = page.getByRole('separator', { name: 'Between Scenes and Script' });
  await bar.focus();
  for (let times = 0; times < 3; times++) await page.keyboard.press('ArrowRight');
  await expect.poll(() => width(region('Scenes'))).toBe(before + 60);
  await page.keyboard.press('Shift+ArrowLeft');
  await expect.poll(() => width(region('Scenes'))).toBe(before + 59);
  expect(Number(await bar.getAttribute('aria-valuenow'))).toBeGreaterThan(0);

  await goToScript(opened);
  await page.keyboard.press('F6');
  await expect(page.getByRole('tab', { name: 'Inspector' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  const notes = page.getByRole('tab', { name: 'Notes' });
  await expect(notes).toBeFocused();

  // The same menu as a right-click, in every browser. Escape goes back out of it, one step at a time.
  await page.keyboard.press('Shift+F10');
  const menus = page.getByRole('menu');
  await expect(menus.first()).toBeFocused();
  await page.keyboard.press('m');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('menuitem', { name: 'Scenes', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menuitem', { name: 'Move', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menus).toHaveCount(0);
  await expect(notes).toBeFocused();
  await page.keyboard.press('Shift+F10');
  await choose(opened, 'Move', 'Script', 'Below It');
  await expect(notes).toBeFocused();
  const [above, below] = [(await region('Script').boundingBox())!, (await region('Notes').boundingBox())!];
  expect(below.y).toBeGreaterThan(above.y + above.height - 2);
  expect(Math.abs(below.x - above.x)).toBeLessThan(2);
  await page.keyboard.press('ContextMenu');
  await choose(opened, 'Move', 'Inspector', 'Into the Same Place, as a Tab');
  await expect(notes).toBeFocused();
  await expect(page.locator('.dock-group')).toHaveCount(3);

  // With one filling the window, the ones behind it are left out.
  await page.keyboard.press('Shift+F10');
  await choose(opened, 'Fill the Window');
  await page.locator('.status-bar button').first().focus();
  await page.keyboard.press('Shift+F6');
  await expect(notes).toBeFocused();
});

test('a menu’s about whatever you’re on', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  const editor = page.locator('.ProseMirror');
  await goToScript(opened);
  await press(opened, 'Mod+ArrowUp');
  await goToRowEnd(opened);
  await page.keyboard.press('Shift+F10');
  const menu = page.getByRole('menu').first();
  await expect(menu).toBeVisible();
  const [there, heading] = [(await menu.boundingBox())!, (await page.locator('.line').first().boundingBox())!];
  expect(there.y).toBeGreaterThan(heading.y);
  expect(there.y).toBeLessThan(heading.y + heading.height + 30);
  await page.keyboard.press('Escape');
  await expect(editor).toBeFocused();
  // If you've scrolled away, it comes back to where you were writing.
  await page.locator('.desk').first().evaluate((desk) => desk.scrollTo(0, desk.scrollHeight));
  await expect(page.locator('.line').first()).not.toBeInViewport();
  await page.keyboard.press('Shift+F10');
  await expect(menu).toBeVisible();
  await expect(page.locator('.line').first()).toBeInViewport();
  await page.keyboard.press('Escape');

  await page.locator('[data-scene]').nth(1).getByRole('button').first().focus();
  await page.keyboard.press('ContextMenu');
  await choose(opened, 'Move Up');
  await expect.poll(async () => (await linesOnPage(opened))[0]).toBe('EXT. GARDEN - NIGHT');
});

test('keys only end up in the script while you’re in it', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  const before = await linesOnPage(opened);
  await goToRowEnd(opened);
  const places = [page.getByRole('tab', { name: 'Inspector' }), page.getByRole('separator', { name: 'Between Scenes and Script' })];
  for (const place of places) {
    await goToScript(opened);
    await place.focus();
    for (const key of ['x', 'Backspace', 'Delete', 'Home', 'ArrowUp', 'y', 'Enter']) {
      await page.keyboard.press(key);
      await expect(place).toBeFocused();
    }
  }
  expect(await linesOnPage(opened)).toEqual(before);
  // Going back to it carries on from where you were.
  await goToScript(opened);
  await page.keyboard.type('!');
  expect((await linesOnPage(opened))[0]).toBe('INT. KITCHEN - DAY!');
});

test('a board can be filled, joined up and moved around', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Node Board');
  await page.getByRole('button', { name: 'New board' }).focus();
  await page.keyboard.press('Enter');
  await page.getByLabel('Board name').fill('Ideas');
  await page.keyboard.press('Enter');
  const board = page.getByRole('application');
  await board.focus();
  const card = (name: string) => page.getByRole('group', { name, exact: true });
  const saved = async () => ((await savedScript(opened)).attrs.boards as Board[]).find(({ name }) => name === 'Ideas')!;
  const nodeOf = async (text: string) => (await saved()).nodes.find((node) => node.text === text)!;

  await page.keyboard.press('i');
  for (const words of ['A bell', 'A boat', 'A storm']) {
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Idea text')).toBeFocused();
    await page.keyboard.type(words);
    await page.keyboard.press('Enter');
    await expect(board).toBeFocused();
  }
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.locator('.board-node')).toHaveCount(3);
  await expect(page.locator('.board-node.selected')).toHaveCount(0);

  // An arrow key picks one, Alt goes on to the others, and Shift as well keeps them all.
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.board-node.selected')).toHaveCount(1);
  const seen = new Set<string>();
  const ways = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'];
  for (let times = 0; times < 12; times++) {
    seen.add((await page.locator('.board-node.selected').getAttribute('aria-label'))!);
    await page.keyboard.press(`Alt+${ways[times % 4]}`);
  }
  expect(seen).toEqual(new Set(['Idea: A bell', 'Idea: A boat', 'Idea: A storm']));
  for (const way of ways) await page.keyboard.press(`Alt+Shift+${way}`);
  await page.keyboard.press('Alt+Shift+ArrowRight');
  await page.keyboard.press('Alt+Shift+ArrowLeft');
  await expect.poll(() => page.locator('.board-node.selected').count()).toBeGreaterThan(1);

  // Its menu joins it to the others.
  const pick = async (name: string) => {
    for (let times = 0; times < 12 && !(await card(name).evaluate((one) => one.classList.contains('selected'))); times++) {
      await page.keyboard.press('Escape');
      await page.keyboard.press('ArrowRight');
      for (let step = 0; step <= times && !(await card(name).evaluate((one) => one.classList.contains('selected'))); step++) {
        await page.keyboard.press(`Alt+${ways[step % 4]}`);
      }
    }
    await expect(card(name)).toHaveClass(/selected/);
    await expect(page.locator('.board-node.selected')).toHaveCount(1);
  };
  await page.keyboard.press('Escape');
  await pick('Idea: A bell');
  await page.keyboard.press('Shift+F10');
  await choose(opened, 'Connect To', 'A storm');
  await expect(page.locator('.board-links [data-link]')).toHaveCount(1);
  await expect(board).toBeFocused();
  await expect.poll(async () => (await saved())?.links.length).toBe(1);
  const [bell, storm] = [await nodeOf('A bell'), await nodeOf('A storm')];
  expect((await saved()).links.map(({ from, to }) => [from, to])).toEqual([[bell.id, storm.id]]);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(async () => ((one) => [one.x - bell.x, one.y - bell.y])(await nodeOf('A bell'))).toEqual([20, 1]);
  await page.keyboard.press('Shift+F10');
  await choose(opened, 'Disconnect From', 'A storm');
  await expect(page.locator('.board-links [data-link]')).toHaveCount(0);

  // An area goes around what's picked, and its points can be moved one at a time.
  await page.keyboard.press('r');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Harbour');
  await page.keyboard.press('Enter');
  await expect(card('Area: Harbour')).toBeVisible();
  await page.keyboard.press('Shift+F10');
  await choose(opened, 'Reshape');
  const points = page.locator('.area-point:not(.half)');
  await expect(points).toHaveCount(4);
  const corner = async () => (await points.first().boundingBox())!;
  await page.keyboard.press('Tab');
  const start = await corner();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await corner()).x).toBeLessThan(start.x);
  await page.keyboard.press('Insert');
  await expect(points).toHaveCount(5);
  await page.keyboard.press('Delete');
  await expect(points).toHaveCount(4);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Delete');
  await expect(card('Area: Harbour')).toHaveCount(0);
  await expect(page.locator('.board-node')).toHaveCount(3);
});

test('a right-click’s about the card you clicked, not the one you’d picked', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Node Board');
  const [first, second] = [page.getByRole('group', { name: 'Scene: INT. KITCHEN - DAY' }), page.getByRole('group', { name: 'Scene: EXT. GARDEN - NIGHT' })];
  await page.getByRole('application').focus();
  await page.keyboard.press('Escape');
  for (let times = 0; times < 6 && !(await first.evaluate((one) => one.classList.contains('selected'))); times++) await page.keyboard.press(times === 0 ? 'ArrowLeft' : 'Alt+ArrowLeft');
  await expect(first).toHaveClass(/selected/);
  await second.click({ button: 'right', position: { x: 30, y: 30 } });
  await page.getByRole('menuitem', { name: 'Lock in Place' }).click();
  await expect(second).toHaveClass(/locked/);
  await expect(first).not.toHaveClass(/locked/);
});

test('a note can be sized and pointed at something', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await goToScript(opened);
  await press(opened, 'Mod+Alt+M');
  await page.keyboard.type('Too small?');
  await goToScript(opened);
  await goToRowStart(opened);
  for (const _letter of 'INT.') await page.keyboard.press('Shift+ArrowRight');
  await aMoment(page);
  const [notes, inspector] = [page.getByRole('tab', { name: 'Notes' }), page.getByRole('tab', { name: 'Inspector' })];
  await notes.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('region', { name: 'Sticky notes' }).getByRole('button', { name: /^Too small/ }).focus();
  await page.keyboard.press('Enter');
  await inspector.focus();
  await page.keyboard.press('Enter');
  const section = page.getByRole('region', { name: 'Sticky Note' });
  await section.getByRole('button', { name: 'Point at What’s Selected' }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(async () => pointing(await savedScript(opened))).toEqual({ 'Too small?': ['INT.'] });
  await section.getByLabel('Width').focus();
  await press(opened, 'Mod+A');
  await page.keyboard.type('150');
  await page.keyboard.press('Enter');
  await expect.poll(async () => notesIn(await savedScript(opened))[0]!.width).toBe(150);
});

test('beats and columns can be put in order and sized', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Node Board');
  await page.getByRole('tab', { name: 'Beats', exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('group', { name: 'Show beats as' }).getByRole('button', { name: 'List' }).focus();
  await page.keyboard.press('Enter');
  const list = page.locator('.beat-list');
  await list.getByRole('button', { name: 'Beat', exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.type('The bell rings');
  await page.keyboard.press('Enter');
  await expect(list.getByLabel('Title')).toHaveCount(2);
  await page.keyboard.type('Nobody comes');
  const titles = async () => ((await savedScript(opened)).attrs.plan as Plan).flatMap((step) => ('title' in step ? [step.title] : []));
  const grip = list.getByRole('button', { name: 'Move Nobody comes' });
  await grip.focus();
  await page.keyboard.press('ArrowUp');
  await expect(grip).toBeFocused();
  await expect.poll(titles).toEqual(['Nobody comes', 'The bell rings']);
  await list.getByRole('button', { name: 'More for Nobody comes' }).focus();
  await page.keyboard.press('Enter');
  await choose(opened, 'Move Down');
  await expect.poll(titles).toEqual(['The bell rings', 'Nobody comes']);

  await clickMenu(opened, 'View > Panels > Shot List');
  const size = page.locator('.shots').getByRole('button', { name: 'Size', exact: true });
  const wide = async () => columnsIn(settingsOf(await savedScript(opened)).shotList.columns).find(({ name }) => name === 'Size')!.width;
  const before = await wide();
  await size.focus();
  await page.keyboard.press('Shift+F10');
  await choose(opened, 'Make It Wider');
  await expect.poll(wide).toBe(before + 40);
});
