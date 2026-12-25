import { expect, type Locator } from '@playwright/test';
import { goToRowEnd, linesOnPage, makeProject, type OpenApp, placeOf, press, savedScript, test } from '../helpers/app';
import { notesIn, placeOfWords, pointing, withNote } from '../helpers/notes';
import { script, type TestLine } from '../helpers/script';

const hill: TestLine[] = [
  ['scene', 'EXT. HILL - DAY'], ['action', 'A red kite climbs. June lets out more string.'],
  ['character', 'JUNE'], ['dialogue', 'Nobody tell it about trees.'],
  ['character', 'PAVEL'], ['dialogue', 'It can hear you.'],
  ['scene', 'INT. SHED - NIGHT'], ['action', 'String, everywhere. The kite hangs from a nail.'],
];
/** Small enough for there to be some space beside the page on every computer. */
const settings = { preferences: { zoom: 0.75 } };

const card = ({ page }: OpenApp, text: string) => page.locator('.sticky', { hasText: text });
const notes = async (opened: OpenApp) => notesIn(await savedScript(opened));
const arrows = async (opened: OpenApp) => pointing(await savedScript(opened));
const rect = async (thing: Locator) => (await thing.boundingBox())!;

type Spot = { x: number; y: number };
/** Drags from one place to another. Whatever's checked before letting go happens in between. */
async function drag({ page }: OpenApp, from: Spot, to: Spot, beforeLettingGo?: () => Promise<unknown>): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await beforeLettingGo?.();
  await page.mouse.up();
}
const middle = async (thing: Locator): Promise<Spot> => {
  const { x, y, width, height } = await rect(thing);
  return { x: x + width / 2, y: y + height / 2 };
};
/** Presses on the empty bottom corner of a note, where there are no words or handles. In a narrow window it can be behind a panel until you scroll. */
const holdOf = async (thing: Locator): Promise<Spot> => {
  await thing.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await rect(thing);
  return { x: x + width / 2, y: y + height - 8 };
};

test('dragging in the space beside the page makes a note, which stays beside the same part of the script', async ({ openFile }) => {
  const opened = await openFile(makeProject('Kite', script(hill)), settings);
  const { page } = opened;
  const paper = await rect(page.locator('.page'));
  const line = page.locator('.ProseMirror .line', { hasText: 'A red kite' });
  const start = { x: paper.x + paper.width + 6, y: (await rect(line)).y };
  await drag(opened, start, { x: start.x + 90, y: start.y + 60 }, () => expect(page.locator('.sticky-draft')).toBeVisible());

  // It's ready to write in straight away, and grows to fit what you write.
  const note = page.locator('.sticky');
  await expect(note).toHaveCount(1);
  await expect(note.getByRole('textbox', { name: 'Sticky note' })).toBeFocused();
  const drawn = await rect(note);
  expect(drawn.width).toBeCloseTo(90, -1);
  expect(drawn.height).toBeCloseTo(60, -1);
  await page.keyboard.type('Red, or does it only look red with the sun behind it? Ask whoever made it.');
  expect((await rect(note)).height).toBeGreaterThan(drawn.height + 20);
  await page.keyboard.press('Escape');
  await expect.poll(() => notes(opened)).toMatchObject([
    { text: 'Red, or does it only look red with the sun behind it? Ask whoever made it.', side: 'right', arrows: [], line: placeOfWords(await savedScript(opened), 'A red kite').line },
  ]);

  // Writing above it moves both of them down together.
  const between = async () => (await rect(note)).y - (await rect(line)).y;
  const before = await between();
  const wasAt = (await rect(line)).y;
  const heading = await placeOf(opened, 'EXT. HILL - DAY');
  await page.mouse.click(heading.right - 2, heading.y);
  await goToRowEnd(opened);
  await page.keyboard.press('Enter');
  await page.keyboard.type('Wind.');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await rect(line)).y).toBeGreaterThan(wasAt + 10);
  await expect.poll(async () => Math.abs((await between()) - before)).toBeLessThan(2);
  // A click in the same space isn't a note. It's about the whole script.
  await page.mouse.click(start.x, paper.y + 20);
  await expect(page.locator('.inspector-part[aria-label="Script"]')).toBeVisible();
  await expect(note).toHaveCount(1);
});

test('moves, resizes, recolours, folds and deletes a note, each in one step', async ({ openFile }) => {
  const doc = withNote(script(hill), 'about trees', { text: 'Funny, or sad?' }, null);
  const opened = await openFile(makeProject('Kite', doc), settings);
  const { page } = opened;
  const words = await linesOnPage(opened);
  const note = card(opened, 'Funny, or sad?');
  const undo = async () => {
    await placeOf(opened, 'PAVEL').then(({ x, y }) => page.mouse.click(x, y));
    await press(opened, 'Mod+Z');
  };
  const first = (await notes(opened))[0]!;

  // Down to another line, which it belongs to from now on.
  const hold = await holdOf(note);
  const target = await rect(page.locator('.ProseMirror .line', { hasText: 'String, everywhere' }));
  await drag(opened, hold, { x: hold.x, y: target.y + target.height + 20 });
  await expect.poll(async () => (await notes(opened))[0]!.line).toBe(placeOfWords(doc, 'String, everywhere').line);
  await undo();
  await expect.poll(async () => (await notes(opened))[0]).toEqual(first);

  // To the other side of the page, and the page doesn't jump when it makes room.
  const [from, paper] = [await holdOf(note), await rect(page.locator('.page'))];
  await drag(opened, from, { x: paper.x - 40, y: from.y });
  await expect.poll(async () => (await notes(opened))[0]!.side).toBe('left');
  await expect(note).toBeInViewport({ ratio: 0.95 });
  await expect.poll(async () => { const [at, now] = [await rect(page.locator('.page')), await rect(note)]; return now.x + now.width <= at.x; }).toBe(true);
  await undo();
  await expect.poll(async () => (await notes(opened))[0]).toEqual(first);

  // Wider from its edge, and bigger from its corner.
  await note.click();
  await page.keyboard.press('Escape');
  await note.scrollIntoViewIfNeeded();
  const before = await rect(note);
  const corner = { x: before.x + before.width, y: before.y + before.height };
  await drag(opened, corner, { x: corner.x - 24, y: corner.y + 30 });
  await expect.poll(async () => { const now = await rect(note); return [Math.round(now.width - before.width), Math.round(now.height - before.height)]; }).toEqual([-24, 30]);
  // It never gets too small to read, or for its words.
  const now = await rect(note);
  await drag(opened, { x: now.x + now.width, y: now.y + now.height }, { x: now.x - 200, y: now.y - 200 });
  await expect.poll(async () => (await notes(opened))[0]).toMatchObject({ width: 64, height: 24 });
  expect(await note.locator('.sticky-text').evaluate((text) => text.scrollHeight <= text.clientHeight + 1)).toBe(true);
  await undo();
  await undo();
  await expect.poll(async () => (await notes(opened))[0]).toEqual(first);

  // Escape puts it back while you're still holding it.
  const still = await holdOf(note);
  await drag(opened, still, { x: still.x, y: still.y + 90 }, () => page.keyboard.press('Escape'));
  expect((await notes(opened))[0]).toEqual(first);

  await note.click();
  const tools = page.getByRole('toolbar', { name: 'Sticky note' });
  await tools.getByRole('button', { name: 'Green' }).click();
  await expect(note).toHaveAttribute('data-colour', 'green');
  await tools.getByRole('button', { name: 'Fold' }).click();
  await expect(note).toHaveClass(/folded/);
  await expect.poll(async () => (await notes(opened))[0]).toMatchObject({ colour: 'green', isFolded: true });
  await tools.getByRole('button', { name: 'Fold' }).click();
  await tools.getByRole('button', { name: 'Delete note' }).click();
  await expect(note).toHaveCount(0);
  await expect.poll(() => notes(opened)).toEqual([]);
  await page.locator('.notice').getByRole('button', { name: 'Undo' }).click();
  await expect(note).toBeVisible();

  // None of that touched a word.
  expect(await linesOnPage(opened)).toEqual(words);
});

test('arrows go to the exact word, or the whole line a little further out, and one note can have several', async ({ openFile }) => {
  const doc = withNote(script(hill), 'tell it about', { text: 'Whose line?' }, null);
  const opened = await openFile(makeProject('Kite', doc), settings);
  const { page } = opened;
  const note = card(opened, 'Whose line?');
  const handle = note.getByRole('button', { name: 'Draw an arrow' });
  const aim = page.locator('.arrow.aim');
  await note.hover();

  // Close to a word, a blue box is right round that word.
  const kite = await placeOf(opened, 'kite');
  await drag(opened, await middle(handle), kite, async () => {
    const box = await rect(aim.locator('.arrow-round'));
    expect(Math.abs(box.x - kite.left)).toBeLessThan(4);
    expect(Math.abs(box.x + box.width - kite.right)).toBeLessThan(4);
  });
  await expect.poll(() => arrows(opened)).toEqual({ 'Whose line?': ['kite'] });
  await expect(aim).toBeHidden();

  // A little further out, it's the whole line, with a bracket beside it.
  await note.hover();
  const { right, y } = await placeOf(opened, 'hear you.');
  await drag(opened, await middle(handle), { x: right + 24, y }, async () => {
    await expect(aim.locator('.arrow-bracket')).toHaveAttribute('d', /^M/);
    await expect(aim.locator('.arrow-round')).toHaveAttribute('d', '');
  });
  await expect.poll(() => arrows(opened)).toEqual({ 'Whose line?': ['kite', 'lines: It can hear you.'] });
  await expect(page.locator('.arrow[data-arrow]')).toHaveCount(2);

  // Its tip can be moved to something else, and letting go where there's nothing changes nothing.
  const tip = page.locator('.arrow-tip').first();
  await drag(opened, await middle(tip), await placeOf(opened, 'string'));
  await expect.poll(() => arrows(opened)).toEqual({ 'Whose line?': ['string', 'lines: It can hear you.'] });
  const paper = await rect(page.locator('.page'));
  await drag(opened, await middle(tip), { x: paper.x + paper.width / 2, y: paper.y + 20 });
  expect(await arrows(opened)).toEqual({ 'Whose line?': ['string', 'lines: It can hear you.'] });

  // Clicking works too, for when holding the button down is awkward.
  await page.getByRole('toolbar', { name: 'Sticky note' }).getByRole('button', { name: 'Add an arrow' }).click();
  const nail = await placeOf(opened, 'nail');
  await page.mouse.move(nail.x, nail.y, { steps: 3 });
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(() => arrows(opened)).toEqual({ 'Whose line?': ['string', 'lines: It can hear you.', 'nail'] });
});

test('a bracket covers as many lines as you like', async ({ openFile }) => {
  const doc = withNote(script(hill), 'Nobody tell it about trees.', { text: 'Slower' }, 'lines');
  const opened = await openFile(makeProject('Kite', doc), settings);
  const { page } = opened;
  await card(opened, 'Slower').click();
  await page.keyboard.press('Escape');
  const end = (which: 'first' | 'last') => page.locator(`.arrow-end[data-end=${which}]`);
  const bracket = page.locator('.arrow[data-arrow] .arrow-bracket');

  await drag(opened, await middle(end('last')), await placeOf(opened, 'can hear'));
  await expect.poll(() => arrows(opened)).toEqual({ Slower: ['lines: Nobody tell it about trees. PAVEL It can hear you.'] });
  // As tall as the lines it covers.
  const [top, bottom] = [await placeOf(opened, 'Nobody tell'), await placeOf(opened, 'can hear')];
  const drawn = await rect(bracket);
  expect(Math.abs(drawn.y - (top.y - 7))).toBeLessThan(6);
  expect(Math.abs(drawn.y + drawn.height - (bottom.y + 7))).toBeLessThan(6);

  await drag(opened, await middle(end('first')), await placeOf(opened, 'PAVEL'));
  await expect.poll(() => arrows(opened)).toEqual({ Slower: ['lines: PAVEL It can hear you.'] });
  // Past the other end, it turns over rather than vanishing.
  await drag(opened, await middle(end('last')), await placeOf(opened, 'JUNE'));
  await expect.poll(() => arrows(opened)).toEqual({ Slower: ['lines: JUNE Nobody tell it about trees. PAVEL'] });
});
