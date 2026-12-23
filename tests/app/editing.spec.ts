import { expect } from '@playwright/test';
import { layOut } from '../../src/shared/script/layout';
import {
  clickMenu,
  goToRowEnd,
  goToRowStart,
  linesOnPage,
  makeProject,
  type OpenApp,
  press,
  readProject,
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

test('dragging a scene moves the real script, and Undo puts it back', async ({ openFile }) => {
  const opened = await openFile(makeProject('Film', script(threeScenes)));
  const { page } = opened;
  const original = await linesOnPage(opened);

  await page.locator('.scene').nth(2).dragTo(page.locator('.scene').nth(0), { targetPosition: { x: 60, y: 4 } });
  expect(await headings(opened)).toEqual(['INT. THREE - NIGHT', 'INT. ONE - DAY', 'INT. TWO - DAY']);
  expect((await linesOnPage(opened)).slice(0, 3)).toEqual(['INT. THREE - NIGHT', 'Third.', 'INT. ONE - DAY']);

  await press(opened, 'Mod+Z');
  expect(await linesOnPage(opened)).toEqual(original);

  await page.locator('.scene').nth(0).click();
  await press(opened, 'Mod+Alt+ArrowDown');
  expect(await headings(opened)).toEqual(['INT. TWO - DAY', 'INT. ONE - DAY', 'INT. THREE - NIGHT']);
});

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
  const path = makeProject('Film', script(threeScenes));
  const opened = await openFile(path);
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
  await expect(page.locator('.save-state')).toContainText(/^Saved \d/);
  expect(readProject(path).child(0).attrs.scene).toMatchObject({ synopsis: 'Sam speaks.', label: 'blue' });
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
  await expect(page.locator('.save-state')).toContainText(/^Saved \d/);
  await stopSuddenly(first);

  const other = makeProject('Other', script([['action', 'Zibbo and Zabbo.']]));
  const second = await openFile(other, first.folder);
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
  await page.getByRole('button', { name: 'New Script' }).click();
  // Sent straight to the page, so tests running side by side don't share one clipboard.
  await page.locator('.ProseMirror').evaluate((script) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', 'INT. HALL - DAY\n\nFootsteps.');
    clipboardData.setData(
      'text/html',
      '<h1 style="color:red">INT. HALL - DAY</h1><table><tr><td><b>Footsteps.</b></td></tr></table>',
    );
    script.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('.line')).toHaveCount(2);
  expect(await linesOnPage(opened)).toEqual(['INT. HALL - DAY', 'Footsteps.']);
  await expect(page.locator('.line strong')).toHaveCount(0);
  await expect(page.locator('.line').first()).toHaveAttribute('data-type', 'scene');
});

test('offers names already in the script, and never fills one in by itself', async ({ openFile }) => {
  const opened = await openFile(makeProject('Film', script(threeScenes)));
  const { page } = opened;
  await page.locator('.line').last().click();
  await goToRowEnd(opened);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.type('s');
  await expect(page.getByRole('option', { name: 'SAM' })).toBeVisible();
  await page.keyboard.press('Enter');
  expect((await linesOnPage(opened)).at(-2)).toBe('s');

  await press(opened, 'Mod+3');
  await page.keyboard.type('sa');
  await page.keyboard.press('Tab');
  expect((await linesOnPage(opened)).at(-1)).toBe('SAM');

  // At the bottom of the window, the list opens upwards so you can see all of it.
  await page.keyboard.press('Enter');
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
  await clickMenu(opened, 'Edit > Undo');
  await expect(page.locator('.line').nth(1)).not.toHaveText('First. More.');
});

test('the icon for the line you are on is lit, and clicking one changes the line', async ({ openFile }) => {
  const opened = await openFile(
    makeProject('Film', script([['scene', 'INT. ONE'], ['action', 'Rain.'], ['voiceover', 'SAM'], ['dialogue', 'Hi.']])),
  );
  const { page } = opened;
  const icons = page.getByRole('group', { name: 'Elements' });
  const lit = () => icons.locator('[aria-pressed=true]').evaluateAll((all) => all.map((icon) => icon.ariaLabel));
  await page.locator('.line').nth(1).click();
  await expect.poll(lit).toEqual(['Action', 'Scene Numbers']);
  await page.locator('.line').nth(2).click();
  await expect.poll(lit).toEqual(['Character', 'Scene Numbers']);
  await page.locator('.line').nth(1).click();
  await icons.getByRole('button', { name: 'Quote' }).click();
  await expect(page.locator('.line').nth(1)).toHaveAttribute('data-type', 'quote');
  await expect.poll(lit).toEqual(['Quote', 'Scene Numbers']);
  // The cursor stays in the script, so you can keep typing.
  await page.keyboard.type('Heavy ');
  expect((await linesOnPage(opened))[1]).toContain('Heavy');
  await expect(icons.getByRole('button', { name: 'Shot' })).toHaveAttribute('title', /^Shot \(.+\)$/);
  await icons.getByRole('button', { name: 'Lock Pages' }).click();
  await expect.poll(lit).toEqual(['Quote', 'Scene Numbers', 'Lock Pages']);
});
