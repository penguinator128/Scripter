import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type Locator } from '@playwright/test';
import { settingsOf } from '../../src/shared/script/schema';
import { shotsIn } from '../../src/shared/script/shots';
import {
  clickMenu, goToRowEnd, newFolder, type OpenApp, openFromHome, paste, press, savedScript, saveTo, selectWords, stopSuddenly, test,
} from '../helpers/app';
import { pointing } from '../helpers/notes';
import { readPdf } from '../helpers/read-pdf';
import { lineTexts } from '../helpers/script';

// One made-up film, all the way from notes on a phone to a PDF of everything.

const title = 'The Last Tram Home';
const roughNotes = [
  'int tram depot - night',
  '',
  'Rows of sleeping trams. Nora walks between them with a torch and an old brass bell.',
  'VO - Every night I count them twice.',
  '(pause)',
  'mid shot of Nora at the last tram',
  'Nora: Twenty three.',
  '   slow pan along the empty track',
  '',
  'NORA',
  'Who moved you? I only turned my back for a minute.',
  '',
  'ext. depot gates - dawn',
  'A paper lantern swings by the gate. It is still warm.',
  'V.O.: The twenty fourth one comes home on its own.',
  'GUS: You look like you’ve seen a ghost.',
  'NORA (quietly): No. Just a timetable.',
].join('\n');

type Spot = { x: number; y: number };
const middleOf = async (thing: Locator): Promise<Spot> => {
  const { x, y, width, height } = (await thing.boundingBox())!;
  return { x: x + width / 2, y: y + height / 2 };
};

async function drag({ page }: OpenApp, from: Spot, ...through: Spot[]): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (const { x, y } of through) await page.mouse.move(x, y, { steps: 5 });
  await page.mouse.up();
}

/** Picks from the menu that's open, going into a smaller one for each name but the last. */
async function choose({ page }: OpenApp, ...names: (string | RegExp)[]): Promise<void> {
  for (const [index, hasText] of names.entries()) await page.getByRole('menu').nth(index).locator('[role^="menuitem"]', { hasText }).first().click();
}

const line = ({ page }: OpenApp, words: string) => page.locator('.script-body .line', { hasText: words }).first();
const saved = (opened: OpenApp) => savedScript(opened, title);
/** Goes to some words in the script, and selects them with the mouse. */
async function select(opened: OpenApp, words: string): Promise<Spot> {
  // A small window can be scrolled to the side, to show a note.
  await line(opened, words).evaluate((one) => one.scrollIntoView({ block: 'center', inline: 'center' }));
  return selectWords(opened, words);
}

/** Every part of the film in one PDF, with its sticky notes and watermark. */
async function exportEverything(opened: OpenApp, name: string): Promise<string[][]> {
  const { page } = opened;
  await clickMenu(opened, 'File > Export…');
  const dialog = page.getByRole('dialog', { name: 'Export' });
  const parts = dialog.locator('.export-part');
  await expect(parts).toHaveCount(9);
  for (const part of await parts.getByRole('checkbox').all()) await part.check();
  // Its choices are under the arrow beside it.
  await parts.first().getByRole('button').click();
  await dialog.getByRole('checkbox', { name: /^Sticky notes and arrows/ }).check();
  await dialog.getByRole('button', { name: 'Watermark', exact: true }).click();
  const first = dialog.getByRole('textbox', { name: 'Line 1' });
  if (!(await first.inputValue())) {
    await first.fill('PAPER LANTERN');
    await dialog.getByRole('button', { name: 'Add a Line' }).click();
    await dialog.getByRole('textbox', { name: 'Line 2' }).fill('PICTURES');
    await dialog.getByRole('checkbox', { name: 'Everything else you export' }).check();
  }
  const path = join(newFolder(), `${name}.pdf`);
  await saveTo(opened, path, () => dialog.getByRole('button', { name: 'Save PDF…' }).click());
  await expect(dialog).toBeHidden();
  const { pages } = await readPdf(await readFile(path));
  return pages.map(({ rows }) => rows);
}

test('a whole film, from rough notes to a PDF, is all still there after a sudden stop', async ({ openApp }) => {
  test.slow();
  const folder = newFolder();
  const opened = await openApp({ folder });
  const { page } = opened;
  const dialog = page.getByRole('dialog');

  await test.step('rough notes are pasted and formatted, and its questions are answered', async () => {
    await page.getByRole('button', { name: 'New Film' }).click();
    await page.getByLabel('Title', { exact: true }).fill(title);
    await page.locator('#start-writing').click();
    await expect(page.locator('.ProseMirror')).toBeFocused();
    await paste(opened, roughNotes);
    await expect(dialog).toContainText('Every night I count them twice.');
    await dialog.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(dialog).toContainText('The twenty fourth one comes home on its own.');
    await dialog.getByRole('button', { name: 'Skip', exact: true }).click();
    await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
    await expect.poll(async () => lineTexts(await saved(opened))).toEqual([
      ['scene', 'int tram depot - night'],
      ['action', 'Rows of sleeping trams. Nora walks between them with a torch and an old brass bell.'],
      ['character', ''],
      ['dialogue', 'Every night I count them twice.'],
      ['action', '(pause)'],
      ['shot', 'mid shot of Nora at the last tram'],
      ['character', 'Nora'],
      ['dialogue', 'Twenty three.'],
      ['shot', 'slow pan along the empty track'],
      ['character', 'NORA'],
      ['dialogue', 'Who moved you? I only turned my back for a minute.'],
      ['scene', 'ext. depot gates - dawn'],
      ['action', 'A paper lantern swings by the gate. It is still warm.'],
      ['character', ''],
      ['dialogue', 'The twenty fourth one comes home on its own.'],
      ['character', 'GUS'],
      ['dialogue', 'You look like you’ve seen a ghost.'],
      ['character', 'NORA'],
      ['parenthetical', '(quietly)'],
      ['dialogue', 'No. Just a timetable.'],
    ]);
  });

  await test.step('the narrator gets a name, and the tone changes partway through', async () => {
    await page.locator('.script-body .line[data-type="character"]').first().click();
    await page.keyboard.type('Narrator');
    await clickMenu(opened, 'View > Panels > Checks');
    await page.getByLabel('Who’s speaking').fill('Narrator');
    await page.keyboard.press('Enter');
    await page.getByRole('tab', { name: 'Inspector' }).click();
    await select(opened, 'I only turned');
    await page.getByRole('region', { name: 'Tone', exact: true }).getByLabel('Above').fill('softer, almost to herself');
    await page.keyboard.press('Enter');
    await expect(page.locator('.script-body .tone-note > *')).toHaveText('(softer, almost to herself)');
    await expect.poll(async () => lineTexts(await saved(opened)).filter(([, words]) => words === 'Narrator')).toHaveLength(2);
  });

  await test.step('two props are tagged', async () => {
    const bell = await select(opened, 'brass bell');
    await page.mouse.click(bell.x, bell.y, { button: 'right' });
    await choose(opened, 'Tag Element', 'Props');
    await select(opened, 'paper lantern');
    await press(opened, 'Mod+Shift+E');
    await choose(opened, 'Props');
    await expect(page.locator('.script-body .tagged')).toHaveText(['brass bell', 'paper lantern']);
  });

  const shotList = page.locator('.shots');
  await test.step('a shot is added, put in the script and linked to what’s said', async () => {
    await clickMenu(opened, 'View > Panels > Shot List');
    await line(opened, 'A paper lantern').click();
    await shotList.getByRole('button', { name: 'Add Shot' }).click();
    await page.keyboard.type('Over her shoulder, the gate and the light');
    await expect(shotList.locator('tr[data-shot]')).toHaveCount(3);
    await line(opened, 'You look like you').scrollIntoViewIfNeeded();
    await drag(opened, await middleOf(shotList.locator('tr[data-shot]').nth(2).locator('.shot-number')), await middleOf(line(opened, 'A paper lantern')));
    const mark = page.getByRole('button', { name: /^Shot 3, beside/ });
    await mark.scrollIntoViewIfNeeded();
    await drag(opened, await middleOf(mark.locator('[data-end="last"]')), await middleOf(line(opened, 'You look like you')));
    await expect(mark).toHaveAccessibleName('Shot 3, beside 5 lines');
    await line(opened, 'You look like you').click({ button: 'right' });
    await choose(opened, 'Link to Shot', /^3 · Over her/);
    await expect(page.locator('.script-body .linked')).toHaveText('You look like you’ve seen a ghost.');
  });

  await test.step('the shot gets a sketch', async () => {
    await shotList.getByRole('button', { name: 'Storyboard', exact: true }).click();
    await page.getByRole('button', { name: 'Fill the window with Storyboard' }).click();
    await page.getByRole('button', { name: 'Sketch shot 3' }).click();
    const pad = page.getByRole('dialog', { name: 'Sketch for Shot 3' });
    const { x, y, width, height } = (await pad.getByRole('img', { name: 'Drawing' }).boundingBox())!;
    const at = (across: number, down: number) => ({ x: x + width * across, y: y + height * down });
    await drag(opened, at(0.05, 0.8), at(0.95, 0.8));
    await drag(opened, at(0.3, 0.8), at(0.42, 0.18), at(0.54, 0.8));
    await pad.getByRole('button', { name: 'Done' }).click();
    await expect(pad).toBeHidden();
    await expect(page.locator('.story-card img')).toHaveCount(1);
  });

  await test.step('five cards and an area are joined up and tidied', async () => {
    await clickMenu(opened, 'View > Panels > Node Board');
    await page.getByRole('button', { name: 'New board' }).click();
    await page.getByLabel('Board name').fill('Where it goes');
    await page.keyboard.press('Enter');
    const box = (await page.getByRole('application').boundingBox())!;
    const at = (across: number, down: number) => ({ x: box.x + across, y: box.y + down });
    const cards = [['Twenty four trams', 150, 110], ['One is missing', 260, 170], ['The lantern', 480, 120], ['Gus knows', 530, 190], ['It comes home', 780, 300]] as const;
    await page.keyboard.press('i');
    for (const [name, across, down] of cards) {
      const { x, y } = at(across, down);
      await page.mouse.click(x, y);
      await page.keyboard.type(name);
      await page.keyboard.press('Enter');
    }
    await page.keyboard.press('Escape');
    const card = (name: string) => page.getByRole('group', { name: `Idea: ${name}`, exact: true });
    for (const [index, [name]] of cards.slice(1).entries()) {
      const before = card(cards[index]![0]);
      await before.hover({ position: { x: 20, y: 20 } });
      await drag(opened, await middleOf(before.locator('.port')), await middleOf(card(name)));
    }
    await page.keyboard.press('Escape');
    await page.keyboard.press('r');
    await drag(opened, at(660, 230), at(920, 380));
    await page.keyboard.type('The end');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('group', { name: 'Area: The end' })).toBeVisible();
    await page.getByRole('button', { name: 'Tidy', exact: true }).click();
    await expect(page.locator('.notice')).toContainText(/^Moved \d cards? a little\./);
    const board = async () => settingsOf(await saved(opened)).boards.find(({ name }) => name === 'Where it goes');
    await expect.poll(async () => (await board())?.frames.length).toBe(1);
    expect(await board()).toMatchObject({ nodes: { length: 5 }, links: { length: 4 } });
    for (const panel of ['Node Board', 'Storyboard', 'Shot List']) await clickMenu(opened, `View > Panels > ${panel}`);
  });

  await test.step('one note points at a word, and another holds three lines', async () => {
    await select(opened, 'timetable');
    await press(opened, 'Mod+Alt+M');
    await page.keyboard.type('Say it like it is a secret');
    await page.keyboard.press('Escape');
    await select(opened, 'Every night');
    await press(opened, 'Mod+Alt+M');
    await page.keyboard.type('All one breath');
    const inspector = page.getByRole('region', { name: 'Sticky Note' });
    await inspector.getByRole('button', { name: 'Include the whole line' }).click();
    for (const _line of [2, 3]) await inspector.getByRole('button', { name: 'One line more' }).click();
    await expect.poll(async () => pointing(await saved(opened))).toEqual({
      'Say it like it is a secret': ['timetable'],
      'All one breath': ['lines: Every night I count them twice. (pause) mid shot of Nora at the last tram'],
    });
  });

  await test.step('a Blue draft and a Gold one are compared', async () => {
    await clickMenu(opened, 'View > Panels > Revisions');
    await page.getByRole('button', { name: 'Start a Blue Revision' }).click();
    await line(opened, 'Twenty three.').click();
    await goToRowEnd(opened);
    await page.keyboard.press('Backspace');
    await page.keyboard.type(', and a gap.');
    await page.getByRole('button', { name: 'Start a Pink Revision' }).click();
    // It's named after its colour until you call it something else.
    await page.getByRole('combobox', { name: 'Colour' }).first().selectOption('Goldenrod');
    await expect(page.getByLabel('Name', { exact: true }).first()).toHaveValue('Goldenrod Revision');
    await line(opened, 'A paper lantern').click();
    await goToRowEnd(opened);
    await page.keyboard.press('Enter');
    await page.keyboard.type('Far off, a bell that nobody rang.');
    await page.getByRole('button', { name: 'Compare with Blue Revision' }).click();
    const changes = page.getByRole('region', { name: 'Compare Changes' });
    await expect(changes).toContainText('+1 line added');
    await expect(changes).toContainText('Far off, a bell that nobody rang.');
  });

  const printed = await test.step('all of it goes in one PDF', () => exportEverything(opened, 'before'));
  await test.step('the PDF has a page for each part', () => {
    const starts = ['Goldenrod Revision', 'Shot List', 'Storyboard', 'Characters', 'Locations', 'Elements', 'Where it goes', 'Outline', 'Notes'];
    expect(printed.map(([first]) => first).map((first, index) => first?.startsWith(starts[index]!) || first)).toEqual(starts.map(() => true));
    const script = printed[0]!.join('\n');
    for (const words of ['NARRATOR (V.O.)', '(softer, almost to herself)', 'All one breath', 'Say it like it is a secret', 'Twenty three, and a gap. *']) {
      expect(script).toContain(words);
    }
  });

  await test.step('nothing’s missing after it stops suddenly', async () => {
    await expect.poll(async () => settingsOf(await saved(opened)).watermark).toMatchObject({ lines: [{ text: 'PAPER LANTERN' }, { text: 'PICTURES' }] });
    const before = await saved(opened);
    await stopSuddenly(opened);
    const again = await openApp({ folder });
    // The desktop app goes straight back to it. A browser can't tell a sudden stop from a closed tab.
    if (again.isWebsite) await openFromHome(again, title);
    await expect(line(again, 'Far off, a bell')).toBeVisible();
    const after = await saved(again);
    expect(after.toJSON()).toEqual(before.toJSON());
    expect(shotsIn(after)).toHaveLength(3);
    expect(settingsOf(after).items).toMatchObject([{ name: 'brass bell', category: 'props' }, { name: 'paper lantern', category: 'props' }]);
    expect(await exportEverything(again, 'after')).toEqual(printed);
  });
});
