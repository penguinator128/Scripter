import { expect, type Locator } from '@playwright/test';
import { lineOf } from '../../src/shared/script/schema';
import { linesIn, shotsIn } from '../../src/shared/script/shots';
import {
  clickMenu, goToRowEnd, goToRowStart, linesOnPage, makeProject, type OpenApp, press, savedScript, selectWords, test,
} from '../helpers/app';
import { script, type TestLine } from '../helpers/script';

const harbour: TestLine[] = [
  ['scene', 'EXT. HARBOUR - DAWN'], ['shot', 'WS THE EMPTY HARBOUR'], ['action', 'A bicycle leans on the ticket window.'],
  ['character', 'EDIE'], ['dialogue', 'It was here a minute ago.'],
  ['character', 'SOL'], ['dialogue', 'Things leave.'],
  ['scene', 'INT. FERRY - DAY'], ['shot', 'CU A DENTED THERMOS'], ['action', 'Tea steams.'],
];

const line = ({ page }: OpenApp, text: string) => page.locator('.ProseMirror .line', { hasText: text }).first();
const mark = ({ page }: OpenApp, number: number) => page.getByRole('button', { name: new RegExp(`^Shot ${number}, beside`) });
const row = ({ page }: OpenApp, number: number) => page.locator('tr[data-shot]').nth(number - 1);

/** The words each shot covers, as saved. Null when it isn't placed. */
async function covered(opened: OpenApp): Promise<(string[] | null)[]> {
  const doc = await savedScript(opened);
  const lines = linesIn(doc);
  return shotsIn(doc).map(({ place }) => {
    if (!place) return null;
    const [first, last] = [place.first, place.last].map((id) => lines.findIndex((one) => one.id === id));
    return lines.slice(first, last! + 1).map(({ node }) => node.textContent);
  });
}

const middleOf = async (thing: Locator) => {
  const { x, y, width, height } = (await thing.boundingBox())!;
  return { x: x + width / 2, y: y + height / 2 };
};
async function drag({ page }: OpenApp, from: Locator, to: Locator | { x: number; y: number }): Promise<void> {
  const start = await middleOf(from);
  const end = 'boundingBox' in to ? await middleOf(to) : to;
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, { steps: 4 });
  await page.mouse.move(end.x, end.y, { steps: 4 });
  await page.mouse.up();
}

test('markers show which lines each shot covers, and can be dragged to change that', async ({ openFile }) => {
  const opened = await openFile(makeProject('Harbour', script(harbour)));
  const { page } = opened;
  const words = await linesOnPage(opened);
  const places = () => page.locator('.ProseMirror .line').evaluateAll((all) => all.map((one) => (one as HTMLElement).offsetTop));
  const before = await places();
  await expect(page.locator('.shot-mark')).toHaveCount(2);

  // Each one is just as tall as the lines it covers.
  const isBeside = async (number: number, first: string, last: string) => {
    const [bar, top, bottom] = await Promise.all([mark(opened, number), line(opened, first), line(opened, last)].map((one) => one.boundingBox()));
    expect(Math.abs(bar!.y - top!.y)).toBeLessThan(2);
    expect(Math.abs(bar!.y + bar!.height - bottom!.y - bottom!.height)).toBeLessThan(2);
  };
  await isBeside(1, 'THE EMPTY HARBOUR', 'THE EMPTY HARBOUR');

  // Down to cover more, then back to cover fewer.
  await drag(opened, mark(opened, 1).locator('[data-end="last"]'), line(opened, 'It was here'));
  await expect.poll(() => covered(opened)).toEqual([['WS THE EMPTY HARBOUR', 'A bicycle leans on the ticket window.', 'EDIE', 'It was here a minute ago.'], ['CU A DENTED THERMOS']]);
  await isBeside(1, 'THE EMPTY HARBOUR', 'It was here');
  await drag(opened, mark(opened, 1).locator('[data-end="first"]'), line(opened, 'EDIE'));
  await expect.poll(async () => (await covered(opened))[0]).toEqual(['EDIE', 'It was here a minute ago.']);

  // The whole marker moves with the same number of lines. Escape puts it back while you're dragging.
  await drag(opened, mark(opened, 1), line(opened, 'Things leave'));
  await expect.poll(async () => (await covered(opened))[0]).toHaveLength(2);
  await mark(opened, 1).focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(async () => (await covered(opened))[0]).toHaveLength(3);
  const now = (await covered(opened))[0];
  const start = await middleOf(mark(opened, 1).locator('[data-end="last"]'));
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y + 120, { steps: 5 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect.poll(async () => (await covered(opened))[0]).toEqual(now);

  // Nothing in the script has moved, and one step undoes each change.
  expect(await linesOnPage(opened)).toEqual(words);
  expect(await places()).toEqual(before);
  await line(opened, 'Tea steams').click();
  for (let step = 0; step < 5; step++) await press(opened, 'Mod+Z');
  await expect.poll(async () => (await covered(opened))[0]).toEqual(['WS THE EMPTY HARBOUR']);

  // They can be hidden, which doesn't move anything either.
  await clickMenu(opened, 'View > Shot Markers');
  await expect(page.locator('.shot-mark')).toHaveCount(0);
  expect(await places()).toEqual(before);
});

test('overlapping shots sit side by side, and a click opens the shot', async ({ openFile }) => {
  const opened = await openFile(makeProject('Harbour', script(harbour)));
  const { page } = opened;
  await line(opened, 'A bicycle').click();
  await press(opened, 'Mod+Alt+S');
  await expect(page.locator('.notice')).toContainText('Shot 2 is beside this line. Drag either end of its marker to change that.');
  await press(opened, 'Mod+Alt+S');
  await drag(opened, mark(opened, 1).locator('[data-end="last"]'), line(opened, 'It was here'));
  await expect.poll(async () => (await covered(opened)).map((lines) => lines?.length)).toEqual([4, 1, 1, 1]);
  const boxes = await Promise.all([1, 2, 3].map(async (number) => (await mark(opened, number).boundingBox())!));
  const [long, one, other] = boxes as [typeof boxes[0], typeof boxes[0], typeof boxes[0]];
  // The longest is nearest the words, and none of them share any space.
  expect(one.x + one.width).toBeLessThanOrEqual(long.x + 1);
  expect(other.x + other.width).toBeLessThanOrEqual(one.x + 1);

  await mark(opened, 4).click();
  const inspector = page.getByRole('region', { name: 'Shot 4', exact: true });
  await expect(inspector.getByLabel('Description')).toHaveValue('CU A DENTED THERMOS');
  await clickMenu(opened, 'View > Panels > Shot List');
  await mark(opened, 1).click();
  await expect(row(opened, 1)).toHaveClass(/chosen/);
  // And a shot's number goes back to its line.
  await row(opened, 4).getByRole('button', { name: 'Shot 4', exact: true }).click();
  await expect(page.locator('.current-line')).toHaveText('CU A DENTED THERMOS');

  // A new line in the middle of what a shot covers is part of it too.
  await line(opened, 'EDIE').click();
  await goToRowStart(opened);
  await page.keyboard.press('ArrowUp');
  await goToRowEnd(opened);
  await page.keyboard.press('Enter');
  await page.keyboard.type('Rain.');
  await expect.poll(async () => (await covered(opened))[0]).toEqual([
    'WS THE EMPTY HARBOUR', 'A bicycle leans on the ticket window.', 'Rain.', 'EDIE', 'It was here a minute ago.',
  ]);
});

test('shots and words can be dragged between the script, the shot list and the storyboard', async ({ openFile }) => {
  const opened = await openFile(makeProject('Harbour', script(harbour)));
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Shot List');
  const list = page.locator('.shots');

  // One that isn't placed waits at the top, and goes wherever it's dropped.
  await line(opened, 'EDIE').click();
  await list.getByRole('button', { name: 'Add Shot' }).click();
  await page.keyboard.type('Rope');
  await expect(list.getByLabel('Description, shot 2')).toHaveValue('Rope');
  await list.getByRole('button', { name: 'More for shot 2' }).click();
  await page.getByRole('menuitem', { name: 'Take It Off the Script' }).click();
  const waiting = list.getByRole('group', { name: 'Not placed' });
  await expect(waiting.getByRole('button')).toHaveText(['3 · Rope']);
  await expect(page.locator('.shot-mark')).toHaveCount(2);
  await drag(opened, waiting.getByRole('button'), line(opened, 'Things leave'));
  await expect(waiting).toHaveCount(0);
  await expect.poll(async () => (await covered(opened))[1]).toEqual(['Things leave.']);

  // A shot's number does the same. The very next press works as well, which Safari would have lost.
  await drag(opened, row(opened, 2).locator('.shot-number'), line(opened, 'It was here'));
  await expect.poll(async () => (await covered(opened))[1]).toEqual(['It was here a minute ago.']);
  await drag(opened, mark(opened, 2).locator('[data-end="last"]'), line(opened, 'Things leave'));
  await expect.poll(async () => (await covered(opened))[1]).toEqual(['It was here a minute ago.', 'SOL', 'Things leave.']);

  // Selected words link to whatever they're dropped on: a marker, or a shot in the list.
  const picked = 'Things';
  const from = await selectWords(opened, picked);
  const dragWords = async (to: { x: number; y: number }) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    // Starting too fast would select something else instead. A Mac waits for the button to be held.
    await page.waitForTimeout(250);
    await page.mouse.move(from.x - 6, from.y, { steps: 3 });
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await page.mouse.up();
  };
  const linked = async () => shotsIn(await savedScript(opened)).map(({ words }) => words.map(({ text }) => text));
  await dragWords(await middleOf(mark(opened, 1)));
  await expect.poll(linked).toEqual([[picked], [], []]);
  await dragWords(await middleOf(row(opened, 2).locator('.shot-number')));
  await expect.poll(linked).toEqual([[picked], [picked], []]);
  const doc = await savedScript(opened);
  expect(linesIn(doc).map(({ node }) => [lineOf(node).type, node.textContent])).toEqual(harbour);

  // Rows change places. So do cards.
  await page.getByRole('button', { name: 'Fill the window with Shot List' }).click();
  await drag(opened, row(opened, 1).locator('.shot-number'), {
    x: (await middleOf(row(opened, 2).locator('.shot-number'))).x,
    y: (await row(opened, 2).boundingBox())!.y + (await row(opened, 2).boundingBox())!.height - 4,
  });
  const order = async () => shotsIn(await savedScript(opened)).map(({ cells }) => cells.description);
  await expect.poll(order).toEqual(['Rope', 'WS THE EMPTY HARBOUR', 'CU A DENTED THERMOS']);
  await clickMenu(opened, 'View > Panels > Storyboard');
  const card = (number: number) => page.locator('.story-card').nth(number - 1);
  const first = (await card(1).boundingBox())!;
  await drag(opened, card(3).locator('.shot-number'), { x: first.x + 20, y: first.y + 40 });
  await expect.poll(order).toEqual(['CU A DENTED THERMOS', 'Rope', 'WS THE EMPTY HARBOUR']);
});
