import { expect } from '@playwright/test';
import { layOut } from '../../src/shared/script/layout';
import {
  clickMenu,
  goToRowEnd,
  goToRowStart,
  linesOnPage,
  makeProject,
  newScript,
  type OpenApp,
  paste,
  press,
  savedScript,
  stopSuddenly,
  test,
} from '../helpers/app';
import { script, type TestLine } from '../helpers/script';

const threeScenes: TestLine[] = [
  ['scene', 'INT. ONE - DAY'],
  ['action', 'First.'],
  ['scene', 'INT. TWO - DAY'],
  ['character', 'SAM'],
  ['dialogue', 'Second.'],
  ['scene', 'INT. THREE - NIGHT'],
  ['action', 'Third.'],
];
const headings = ({ page }: OpenApp) => page.locator('.scene .heading').allTextContents();

test('omits, restores, duplicates and filters scenes', async ({ openFile }) => {
  const opened = await openFile(makeProject('Film', script(threeScenes)));
  const { page } = opened;
  const original = await linesOnPage(opened);
  const choose = async (scene: number, name: string) => {
    await page.locator('.scene').nth(scene).click({ button: 'right' });
    await page.getByRole('menuitem', { name, exact: true }).click();
  };

  await choose(1, 'Omit');
  await expect(page.locator('.omitted')).toHaveText('OMITTED');
  await expect(page.locator('.scene .number')).toHaveText(['1', '2', '3']);
  await choose(1, 'Restore');
  expect(await linesOnPage(opened)).toEqual(original);

  await choose(1, 'Duplicate');
  await expect(page.locator('.scene')).toHaveCount(4);

  await page.getByRole('button', { name: 'Filter' }).click();
  await page.getByLabel('Filter by character').selectOption('SAM');
  await expect(page.locator('.scene')).toHaveCount(2);
  await page.getByLabel('Filter by character').selectOption('');
  await page.getByLabel('Search scenes').fill('three');
  await expect(page.locator('.scene')).toHaveCount(1);
});

test('keeps scene details with the scene', async ({ openFile }) => {
  const opened = await openFile(makeProject('Film', script(threeScenes)));
  const { page } = opened;
  await page.locator('.scene').nth(1).click();
  await page.getByLabel('Synopsis').fill('Sam speaks.');
  await page.getByRole('button', { name: 'blue' }).click();
  await page.getByLabel('Label name').fill('Needs rain');
  // Going to another scene straight away mustn't lose what was just typed.
  await page.locator('.scene').nth(0).click();
  await expect(page.locator('.scene').nth(1)).toContainText('Sam speaks.');
  await expect(page.locator('.scene').nth(1)).toContainText('Needs rain');

  await page.locator('.scene').nth(1).click();
  await press(opened, 'Mod+Alt+ArrowUp');
  await expect(page.locator('.scene').nth(0)).toContainText('Sam speaks.');
  await expect(page.locator('.save-state')).toContainText(/^Saved at/);
  expect((await savedScript(opened)).child(0).attrs.scene).toMatchObject({ synopsis: 'Sam speaks.', label: 'blue' });
});

test('the cursor crosses a page break in the middle of a speech', async ({ openFile }) => {
  const doc = script([
    ['scene', 'INT. ROOM - DAY'],
    ['character', 'SAM'],
    ['dialogue', 'Every word of this speech has to stay exactly where it was. '.repeat(45).trim()],
  ]);
  const layout = layOut(doc);
  expect(layout.breaks[0]!.inside).toBe(true);
  const opened = await openFile(makeProject('Film', doc));
  const { page } = opened;
  const before = await linesOnPage(opened);

  await expect(page.locator('.page-break').first()).toContainText("SAM (CONT'D)");
  await page.locator('.line').last().click({ position: { x: 5, y: 5 } });
  await goToRowStart(opened);
  const cursor = () =>
    page.evaluate(() => {
      const { anchorNode, anchorOffset } = getSelection()!;
      const range = document.createRange();
      range.setStart(document.querySelectorAll('.line')[2]!, 0);
      range.setEnd(anchorNode!, anchorOffset);
      const words = range.cloneContents();
      words.querySelectorAll('.page-break').forEach((pageBreak) => pageBreak.remove());
      return words.textContent.length;
    });
  const places = [await cursor()];
  const rows = layout.pageCount * 58;
  for (let press = 0; press < rows; press++) {
    await page.keyboard.press('ArrowDown');
    const place = await cursor();
    if (place === places.at(-1)) break;
    places.push(place);
  }
  // Every press moves on by about one row, and it gets all the way to the end.
  const steps = places.slice(1).map((place, index) => place - places[index]!);
  expect(Math.max(...steps)).toBeLessThanOrEqual(70);
  expect(Math.min(...steps)).toBeGreaterThan(0);
  expect(before[2]!.length - places.at(-1)!).toBeLessThan(36);
  // And exactly the same rows on the way back up.
  await goToRowStart(opened);
  for (const place of places.slice(0, -2).toReversed()) {
    await page.keyboard.press('ArrowUp');
    expect(await cursor()).toBe(place);
  }

  await goToRowStart(opened);
  await page.keyboard.type('Now. ');
  expect(await linesOnPage(opened)).toEqual([before[0], before[1], `Now. ${before[2]}`]);
});

test('checks spelling without the internet, and remembers your own words', async ({ openFile }) => {
  const path = makeProject('Film', script([['action', 'The colour of the harbour looked wierd to Zibbo.']]));
  const first = await openFile(path);
  const { page } = first;
  await expect(page.locator('.misspelled')).toHaveText(['wierd', 'Zibbo']);
  await page.locator('.misspelled').nth(1).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Add “Zibbo” to Dictionary' }).click();
  await expect(page.locator('.misspelled')).toHaveText(['wierd']);
  await page.locator('.misspelled').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'weird' }).click();
  await expect(page.locator('.misspelled')).toHaveCount(0);
  expect(await linesOnPage(first)).toEqual(['The colour of the harbour looked weird to Zibbo.']);
  await expect(page.locator('.save-state')).toContainText(/^Saved at/);
  await stopSuddenly(first);

  const other = makeProject('Other', script([['action', 'Zibbo and Zabbo.']]));
  const second = await openFile(other, { folder: first.folder });
  await expect(second.page.locator('.misspelled')).toHaveText(['Zabbo']);
});

test('finds and replaces, and one Undo puts everything back', async ({ openFile }) => {
  const opened = await openFile(makeProject('Film', script(threeScenes)));
  const { page } = opened;
  const original = await linesOnPage(opened);
  await press(opened, 'Mod+F');
  await page.getByLabel('Find', { exact: true }).fill('day');
  await expect(page.locator('.found')).toContainText('2 matches');
  await page.getByLabel('Replace with').fill('DUSK');
  await page.getByRole('button', { name: 'Replace All' }).click();
  expect(await headings(opened)).toEqual(['INT. ONE - DUSK', 'INT. TWO - DUSK', 'INT. THREE - NIGHT']);
  await page.keyboard.press('Escape');
  await press(opened, 'Mod+Z');
  expect(await linesOnPage(opened)).toEqual(original);
});

test('pastes text from other apps without their fonts or layout', async ({ openApp }) => {
  const opened = await openApp();
  const { page } = opened;
  await newScript(opened);
  const html = '<h1 style="color:red">INT. HALL - DAY</h1><table><tr><td><b>Footsteps.</b></td></tr></table>';
  await paste(opened, 'INT. HALL - DAY\n\nFootsteps.', html);
  await expect(page.locator('.line')).toHaveCount(2);
  expect(await linesOnPage(opened)).toEqual(['INT. HALL - DAY', 'Footsteps.']);
  await expect(page.locator('.line strong')).toHaveCount(0);
  await expect(page.locator('.line').first()).toHaveAttribute('data-type', 'scene');
});

test('offers names and places already in the script: Enter or Tab uses one, Escape ignores it', async ({ openFile }) => {
  const opened = await openFile(makeProject('Film', script(threeScenes)));
  const { page } = opened;
  const offered = page.locator('.suggestions [role=option]');
  const last = async () => (await linesOnPage(opened)).at(-1);
  await page.locator('.line').last().click();
  await goToRowEnd(opened);
  await page.keyboard.press('Enter');

  // On a new line, before it's a character name. Enter uses it, and goes on to what they say.
  await page.keyboard.type('sa');
  await expect(offered).toHaveText(['SAM']);
  await page.keyboard.press('Enter');
  expect((await linesOnPage(opened)).slice(-2)).toEqual(['SAM', '']);
  await expect(page.locator('.line').last()).toHaveAttribute('data-type', 'dialogue');
  await page.keyboard.type('Hello.');
  // Undo goes back to exactly what was typed.
  for (let step = 0; step < 6 && (await last()) !== 'sa'; step++) await press(opened, 'Mod+Z');
  expect(await last()).toBe('sa');
  await expect(page.locator('.line').last()).toHaveAttribute('data-type', 'action');
  await expect(offered).toHaveCount(0);

  await page.keyboard.type('m');
  await expect(offered).toHaveCount(0);
  await page.keyboard.press('Backspace');
  await expect(offered).toHaveText(['SAM']);
  await page.keyboard.press('Tab');
  expect(await last()).toBe('SAM');

  await page.keyboard.press('Enter');
  await press(opened, 'Mod+3');
  await page.keyboard.type('s');
  await expect(offered).toHaveText(['SAM']);
  await page.keyboard.press('Escape');
  await expect(offered).toHaveCount(0);
  await page.keyboard.press('Enter');
  expect((await linesOnPage(opened)).slice(-2)).toEqual(['s', '']);

  // Places and times are only ones that are already here. "Attic" and "Evening" aren't.
  await press(opened, 'Mod+1');
  await page.keyboard.type('int. a');
  await expect(offered).toHaveCount(0);
  await page.keyboard.press('Backspace');
  await page.keyboard.type('t');
  await expect(offered).toHaveText(['TWO', 'THREE']);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  expect(await last()).toBe('int. THREE');
  await page.keyboard.type(' - e');
  await expect(offered).toHaveCount(0);
  await page.keyboard.press('Backspace');
  await page.keyboard.type('n');
  await expect(offered).toHaveText(['NIGHT']);
  await page.keyboard.press('Enter');
  expect((await linesOnPage(opened)).slice(-2)).toEqual(['int. THREE - NIGHT', '']);
});

test('the list of suggestions opens upwards at the bottom of the window', async ({ openFile }) => {
  const opened = await openFile(makeProject('Film', script(threeScenes)));
  const { page } = opened;
  await page.locator('.line').last().click();
  await goToRowEnd(opened);
  for (let line = 0; line < 14; line++) await page.keyboard.type('More.\n');
  await press(opened, 'Mod+3');
  await page.keyboard.type('sa');
  const list = (await page.getByRole('listbox', { name: 'Suggestions' }).boundingBox())!;
  const typed = (await page.locator('.line').last().boundingBox())!;
  const statusBar = (await page.locator('.status-bar').boundingBox())!;
  expect(typed.y + typed.height).toBeGreaterThan(statusBar.y - 40);
  expect(list.y + list.height).toBeLessThanOrEqual(typed.y);
});

test('Undo belongs to whatever you are typing in', async ({ openFile }) => {
  const opened = await openFile(makeProject('Film', script(threeScenes)));
  const { page } = opened;
  await page.locator('.line').nth(1).click();
  await goToRowEnd(opened);
  await page.keyboard.type(' More.');
  await page.getByLabel('Synopsis').click();
  await page.keyboard.type('Something');
  await clickMenu(opened, 'Edit > Undo');
  await expect(page.getByLabel('Synopsis')).toHaveValue('');
  expect((await linesOnPage(opened))[1]).toBe('First. More.');
  await page.locator('.line').nth(1).click();
  // On a busy computer the synopsis may have been passed on already, which is a step of its own.
  await expect(async () => {
    await clickMenu(opened, 'Edit > Undo');
    expect((await linesOnPage(opened))[1]).not.toBe('First. More.');
  }).toPass();
});

test('the icon for the line you are on is lit, and clicking one changes the line', async ({ openFile }) => {
  const opened = await openFile(
    makeProject('Film', script([['scene', 'INT. ONE'], ['action', 'Rain.'], ['voiceover', 'SAM'], ['dialogue', 'Hi.']])),
  );
  const { page } = opened;
  const icons = page.getByRole('toolbar', { name: 'Tools' });
  const isLit = (name: string) => icons.getByRole('button', { name, exact: true }).and(page.locator('[aria-pressed=true]'));
  const litElements = () =>
    icons.locator('[data-tool^=element-] [aria-pressed=true]').evaluateAll((all) => all.map((icon) => icon.ariaLabel));
  await page.locator('.line').nth(1).click();
  await expect.poll(litElements).toEqual(['Action']);
  await page.locator('.line').nth(2).click();
  await expect.poll(litElements).toEqual(['Voiceover']);
  await page.locator('.line').nth(1).click();
  await icons.getByRole('button', { name: 'Quote' }).click();
  await expect(page.locator('.line').nth(1)).toHaveAttribute('data-type', 'quote');
  await expect.poll(litElements).toEqual(['Quote']);
  // The cursor stays in the script, so you can keep typing.
  await page.keyboard.type('Heavy ');
  expect((await linesOnPage(opened))[1]).toContain('Heavy');
  await expect(isLit('Scene Numbers')).toHaveCount(1);
  await expect(isLit('Dark Page')).toHaveCount(0);
  await icons.getByRole('button', { name: 'Dark Page' }).click();
  await expect(isLit('Dark Page')).toHaveCount(1);

  // The shortcut opens the same list at the cursor, and typing a letter jumps to a choice.
  await press(opened, 'Mod+K');
  await expect(page.getByRole('menu', { name: 'Line Type' })).toBeVisible();
  await page.keyboard.press('t');
  await page.keyboard.press('Enter');
  await expect(page.locator('.line').nth(1)).toHaveAttribute('data-type', 'transition');
});

test('the button a menu hangs from stays lit, and clicking it again puts the menu away', async ({ openFile }) => {
  const opened = await openFile(makeProject('Menus', script(threeScenes)));
  const { page } = opened;
  for (const name of ['Text size, 100%', 'More for scene 2']) {
    const button = page.getByRole('button', { name });
    await button.click();
    await expect(page.getByRole('menu')).toBeVisible();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await button.click();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(button).not.toHaveAttribute('aria-expanded', 'true');
    await button.click();
    await expect(page.getByRole('menu')).toBeVisible();
    // Anywhere else puts it away too, such as beside the bottom of the page.
    const { height } = (await page.locator('.desk').boundingBox())!;
    await page.locator('.desk').click({ position: { x: 5, y: height - 30 } });
    await expect(page.getByRole('menu')).toHaveCount(0);
  }
});

test('you can carry on typing after choosing something from a menu, or closing it', async ({ openFile }) => {
  const opened = await openFile(makeProject('Menus', script([['action', 'One']])));
  const { page } = opened;
  await goToRowEnd(opened);
  await page.getByRole('button', { name: 'Text size, 100%' }).click();
  await page.getByRole('menuitemradio', { name: '125%' }).click();
  await expect(page.getByRole('button', { name: 'Text size, 125%' })).toBeVisible();
  await page.keyboard.type(' two');
  await page.getByRole('button', { name: 'Text size, 125%' }).click();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.keyboard.type(' three');
  await expect(page.getByText('One two three')).toBeVisible();
});
