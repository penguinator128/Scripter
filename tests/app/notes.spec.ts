import { expect } from '@playwright/test';
import type { Node } from 'prosemirror-model';
import {
  clickMenu, closeApp, makeProject, newFolder, type OpenApp, openFromHome, placeOf, press, savedScript, selectWords, test,
} from '../helpers/app';
import { notesIn, pointing, withNote } from '../helpers/notes';
import { script, type TestLine } from '../helpers/script';

const hill: TestLine[] = [
  ['scene', 'EXT. HILL - DAY'], ['action', 'A red kite climbs. June lets out more string.'],
  ['character', 'JUNE'], ['dialogue', 'Nobody tell it about trees.'],
  ['character', 'PAVEL'], ['dialogue', 'It can hear you.'],
  ['scene', 'INT. SHED - NIGHT'], ['action', 'String, everywhere. The kite hangs from a nail.'],
];
/** Long enough that its end isn't on screen when you're at the start. */
const long: TestLine[] = [...hill, ...Array.from({ length: 60 }, (_, day): TestLine => ['action', `Day ${day + 1}. The nail holds.`])];

const card = ({ page }: OpenApp, text: string) => page.locator('.sticky', { hasText: text });
/** The note you're writing in. */
const writing = ({ page }: OpenApp) => page.locator('.sticky').getByRole('textbox');
const list = ({ page }: OpenApp) => page.getByRole('region', { name: 'Sticky notes' });
const arrows = async (opened: OpenApp) => pointing(await savedScript(opened));

/** Everything that's highlighted, and in what colour. */
function highlights(doc: Node): [string, string][] {
  const found: [string, string][] = [];
  doc.descendants((node) => {
    const mark = node.marks.find(({ type }) => type.name === 'highlight');
    if (mark) found.push([node.text!, mark.attrs.colour]);
  });
  return found;
}

test('adds a note about what’s selected, and the Inspector has all of it', async ({ openApp, openFile }) => {
  const folder = newFolder();
  const opened = await openFile(makeProject('Kite', script(hill)), { folder });
  const { page } = opened;
  await selectWords(opened, 'red kite');
  await press(opened, 'Mod+Alt+M');
  await expect(writing(opened)).toBeFocused();
  await page.keyboard.type('Which red?');
  await expect.poll(() => arrows(opened)).toEqual({ 'Which red?': ['red kite'] });

  // It's the same note in both places, so it can be written in from either.
  const inspector = page.getByRole('region', { name: 'Sticky Note' });
  const box = inspector.getByRole('textbox', { name: 'Note' });
  await expect(box).toHaveValue('Which red?');
  await box.fill('Which red? Ask Pavel.');
  await expect(card(opened, 'Ask Pavel.')).toBeVisible();

  // How many lines it's about.
  await inspector.getByRole('button', { name: 'Include the whole line' }).click();
  await expect(inspector.getByText('1 line', { exact: true })).toBeVisible();
  await inspector.getByRole('button', { name: 'One line more' }).click();
  await expect.poll(() => arrows(opened)).toEqual({ 'Which red? Ask Pavel.': ['lines: A red kite climbs. June lets out more string. JUNE'] });
  await inspector.getByRole('button', { name: 'One line fewer' }).click();
  await expect.poll(() => arrows(opened)).toEqual({ 'Which red? Ask Pavel.': ['lines: A red kite climbs. June lets out more string.'] });

  await inspector.getByRole('button', { name: 'Purple' }).click();
  await inspector.getByLabel('Folded, so only its first few words show').check();
  await expect(card(opened, 'Which red?')).toHaveClass(/folded/);
  await inspector.getByRole('button', { name: 'Remove this arrow' }).click();
  await expect(inspector.getByText('Nothing yet.')).toBeVisible();

  // The next one's the same colour, and both are there next time.
  const nail = await placeOf(opened, 'nail');
  await page.mouse.click(nail.x, nail.y);
  await clickMenu(opened, 'Scene > Add Sticky Note');
  await expect(writing(opened)).toBeFocused();
  await page.keyboard.type('Rusty');
  await expect.poll(async () => notesIn(await savedScript(opened)).map(({ text, colour, isFolded, arrows }) => [text, colour, isFolded, arrows])).toEqual([
    ['Which red? Ask Pavel.', 'purple', true, []],
    ['Rusty', 'purple', false, []],
  ]);
  await closeApp(opened);
  const again = await openApp({ folder });
  await openFromHome(again, 'Kite');
  await expect(again.page.locator('.sticky')).toHaveCount(2);
  await expect(card(again, 'Rusty')).toHaveAttribute('data-colour', 'purple');
});

test('the list goes to each note, and they can be marked as done or hidden', async ({ openFile }) => {
  let doc = withNote(script(long), 'red kite', { text: 'Which red?' });
  doc = withNote(doc, 'Day 60', { text: 'Too many days\nTen would do', colour: 'blue' });
  const opened = await openFile(makeProject('Kite', doc));
  const { page } = opened;
  await page.getByRole('tab', { name: 'Notes' }).click();
  await expect(list(opened).getByRole('listitem')).toHaveText([/^Which red\?Scene 1 · “red kite”/, /^Too many daysScene 2 · “Day 60”/]);

  const last = card(opened, 'Too many days');
  await expect(last).not.toBeInViewport();
  await list(opened).getByRole('button', { name: /^Too many days/ }).click();
  await expect(last).toBeInViewport({ ratio: 0.95 });
  await expect(last).toHaveClass(/picked/);
  await list(opened).getByRole('button', { name: /^Which red/ }).click();
  await expect(card(opened, 'Which red?')).toBeInViewport({ ratio: 0.95 });

  // Done ones stay, a little fainter, until you'd rather not see them.
  await list(opened).getByRole('button', { name: 'Done: Which red?' }).click();
  await expect(card(opened, 'Which red?')).toHaveClass(/done/);
  await expect.poll(async () => notesIn(await savedScript(opened)).map(({ isDone }) => isDone)).toEqual([true, false]);
  await list(opened).getByLabel('Show the one that’s done').uncheck();
  await expect(card(opened, 'Which red?')).toHaveCount(0);
  await expect(list(opened).getByRole('listitem')).toHaveCount(1);
  await list(opened).getByLabel('Show the one that’s done').check();
  await expect(card(opened, 'Which red?')).toBeVisible();

  // All of them can be out of the way while you write. The list brings one back.
  await list(opened).getByRole('button', { name: 'Notes and Highlights' }).click();
  await expect(page.locator('.sticky')).toHaveCount(0);
  await expect(list(opened).getByText('They’re hidden beside the script for now.')).toBeVisible();
  await list(opened).getByRole('button', { name: /^Too many days/ }).click();
  await expect(last).toBeInViewport({ ratio: 0.95 });

  await list(opened).getByRole('button', { name: /^Which red/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Delete Note' }).click();
  await expect(list(opened).getByRole('listitem')).toHaveCount(1);
  await page.locator('.notice').getByRole('button', { name: 'Undo' }).click();
  await expect(list(opened).getByRole('listitem')).toHaveCount(2);
});

test('an arrow stays on the same words, and says so when they’re deleted', async ({ openFile }) => {
  const opened = await openFile(makeProject('Kite', withNote(script(hill), 'kite climbs', { text: 'How high?' })));
  const { page } = opened;
  const isAround = async () => {
    const [box, words] = [(await page.locator('.arrow[data-arrow] .arrow-round').boundingBox())!, await placeOf(opened, 'kite climbs')];
    return Math.abs(box.x - words.left) < 5 && Math.abs(box.x + box.width - words.right) < 5 && box.y < words.y && words.y < box.y + box.height;
  };
  await expect.poll(isAround).toBe(true);
  const before = await placeOf(opened, 'red kite');
  await page.mouse.click(before.left, before.y);
  await page.keyboard.type('ragged, very ');
  await expect.poll(async () => (await placeOf(opened, 'kite climbs')).left - before.left).toBeGreaterThan(60);
  await expect.poll(isAround).toBe(true);

  await selectWords(opened, 'red kite climbs');
  await page.keyboard.press('Backspace');
  await expect(card(opened, 'How high?').locator('.sticky-lost')).toHaveText('“kite climbs”');
  await expect(page.locator('.arrow[data-arrow]')).toHaveCount(0);
  await expect.poll(() => arrows(opened)).toEqual({ 'How high?': ['lost: kite climbs'] });
  await page.getByRole('tab', { name: 'Notes' }).click();
  await expect(list(opened).getByRole('listitem')).toHaveText(/Not attached/);

  // Undo brings back the words, and what the note was pointing at.
  await press(opened, 'Mod+Z');
  await expect(card(opened, 'How high?').locator('.sticky-lost')).toHaveCount(0);
  await expect.poll(() => arrows(opened)).toEqual({ 'How high?': ['kite climbs'] });
  await expect.poll(isAround).toBe(true);
});

test('highlights words in different colours, and takes them off again', async ({ openFile }) => {
  const opened = await openFile(makeProject('Kite', script(hill)));
  const { page } = opened;
  const colours = page.getByRole('menu', { name: 'Highlight' });
  const saved = async () => highlights(await savedScript(opened));

  await selectWords(opened, 'lets out more string');
  await press(opened, 'Mod+Shift+H');
  await colours.getByRole('menuitemradio', { name: 'Pink' }).click();
  await expect(page.locator('.ProseMirror mark')).toHaveText('lets out more string');
  await expect.poll(saved).toEqual([['lets out more string', 'pink']]);

  // Your last colour's ready, so Enter's enough. With nothing selected, it's the word you're in.
  const trees = await placeOf(opened, 'trees');
  await page.mouse.click(trees.x, trees.y);
  await press(opened, 'Mod+Shift+H');
  await page.keyboard.press('Enter');
  await expect.poll(saved).toEqual([['lets out more string', 'pink'], ['trees', 'pink']]);

  // Clicking in one and choosing another colour changes all of it.
  const more = await placeOf(opened, 'more');
  await page.mouse.click(more.x, more.y);
  await page.getByRole('toolbar', { name: 'Tools' }).getByRole('button', { name: 'Highlight' }).click();
  await colours.getByRole('menuitemradio', { name: 'Green' }).click();
  await expect.poll(saved).toEqual([['lets out more string', 'green'], ['trees', 'pink']]);
  await press(opened, 'Mod+Z');
  await expect.poll(saved).toEqual([['lets out more string', 'pink'], ['trees', 'pink']]);
  await press(opened, 'Mod+Shift+H');
  await colours.getByRole('menuitem', { name: 'No Highlight' }).click();
  await expect.poll(saved).toEqual([['trees', 'pink']]);

  // Hiding the notes hides these too, without losing any.
  const paint = () => page.locator('.ProseMirror mark').evaluate((mark) => getComputedStyle(mark).backgroundColor);
  const shown = await paint();
  await clickMenu(opened, 'View > Notes and Highlights');
  await expect.poll(paint).not.toBe(shown);
  expect(await saved()).toEqual([['trees', 'pink']]);
});
