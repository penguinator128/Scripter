import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Locator } from '@playwright/test';
import { addToPlan, newBeat } from '../../src/renderer/editor/plan-commands';
import { changeShots } from '../../src/renderer/editor/shot-commands';
import { blankNode, emptyBoard } from '../../src/shared/script/board';
import { settingsOf } from '../../src/shared/script/schema';
import { changeCells } from '../../src/shared/script/shots';
import { emptyTitlePage } from '../../src/shared/script/title-page';
import { changed } from '../helpers/change';
import {
  clickMenu, closeApp, makeProject, newFolder, newScript, type OpenApp, press, savedScript, savedText, saveSeveral, saveTo, test,
} from '../helpers/app';
import { difference, drawPage, linesUp, openPicture } from '../helpers/look';
import { withNote } from '../helpers/notes';
import { readPdf } from '../helpers/read-pdf';
import { script } from '../helpers/script';

const plain = script(
  [
    ['scene', 'EXT. PIER - DAWN'], ['action', 'Fog on the water.'], ['shot', 'Wide on the pier.'], ['character', 'MARA'], ['dialogue', 'Is this the six o’clock?'],
    ['scene', 'INT. TICKET OFFICE - DAY'], ['shot', 'Close on the map.'], ['character', 'OLLIE'], ['dialogue', 'There’s only ever one.'],
    ['note', 'Find a real foghorn.'],
  ],
  { titlePage: { ...emptyTitlePage, title: 'The Long Pier', credits: [{ id: 'by', role: 'written', label: '', names: ['Oda Marsh'] }] } },
);
const film = withNote(
  changed(
    plain,
    (state) => changeShots(state, (list, shots) => changeCells(list, shots, shots[0]!.id, { size: 'WS', movement: 'Static' })),
    (state) => addToPlan(state, newBeat({ title: 'She misses it' })),
    (state) => state.tr.setDocAttribute('boards', [{ ...emptyBoard('ideas', 'Ideas'), nodes: [{ ...blankNode('light', 'idea', { x: 40, y: 40 }), text: 'A lighthouse that talks' }] }]),
  ),
  'Fog on the water',
  { text: 'Real fog?', colour: 'blue' },
);

const exporting = ({ page }: OpenApp) => page.getByRole('dialog', { name: 'Export' });
/** The tick beside one part of the film. */
const part = (dialog: Locator, name: string) => dialog.locator('.export-part').getByRole('checkbox', { name, exact: true });
/** Every page in the preview, or only one part's. */
const sheets = (dialog: Locator, name?: string) => (name ? dialog.getByRole('region', { name, exact: true }) : dialog.locator('.preview')).locator('.sheet');
const watermarkTab = (dialog: Locator) => dialog.getByRole('button', { name: 'Watermark', exact: true }).click();
const rowsIn = async (path: string) => (await readPdf(readFileSync(path))).pages.map(({ rows }) => rows.join('\n'));

test('one window prints any part of the film, together or in a file each', async ({ openFile }) => {
  const opened = await openFile(makeProject('Pier', film));
  const { page } = opened;
  const dialog = exporting(opened);
  await press(opened, 'Mod+E');
  await expect(sheets(dialog)).toHaveCount(2);
  await expect(dialog.getByRole('img', { name: 'Page 2 of 2' })).toContainText('EXT. PIER - DAWN');

  for (const name of ['Shot List', 'Storyboard', 'Characters', 'Locations', 'Node Board', 'Outline', 'Notes']) {
    await part(dialog, name).check();
    await expect(sheets(dialog, name).first()).toBeInViewport();
  }
  await part(dialog, 'Elements').check();
  await expect(sheets(dialog, 'Elements')).toContainText('MARA');
  await dialog.getByRole('radio', { name: 'Breakdown Sheets' }).check();
  await expect(sheets(dialog, 'Elements')).toHaveCount(2);
  await part(dialog, 'Elements').uncheck();

  const count = await sheets(dialog).count();
  const together = join(newFolder(), 'all.pdf');
  await saveTo(opened, together, () => dialog.getByRole('button', { name: 'Save PDF…' }).click());
  await expect(dialog).toBeHidden();
  await expect(page.locator('.notice')).toContainText(savedText(opened, opened.isWebsite ? 'The Long Pier.pdf' : 'all.pdf'));
  const pages = await rowsIn(together);
  expect(pages).toHaveLength(count);
  const places = ['EXT. PIER - DAWN', 'Shot List', 'Storyboard', 'Is this', 'A lighthouse', 'She misses it', 'foghorn'].map((words) => pages.findIndex((rows) => rows.includes(words)));
  expect(places.every((place) => place >= 0)).toBe(true);

  // It remembers what you chose. Each part can have a file of its own.
  await press(opened, 'Mod+E');
  await expect(part(dialog, 'Outline')).toBeChecked();
  for (const name of ['Storyboard', 'Characters', 'Locations', 'Outline', 'Notes']) await part(dialog, name).uncheck();
  await dialog.getByRole('button', { name: 'A PDF for Each' }).click();
  const { folder, names } = await saveSeveral(opened, () => dialog.getByRole('button', { name: 'Save 3 PDFs…' }).click());
  expect(names).toEqual(['The Long Pier - Ideas.pdf', 'The Long Pier - Shot List.pdf', 'The Long Pier.pdf']);
  await expect(page.locator('.notice')).toContainText(opened.isWebsite ? 'Downloaded The Long Pier.zip' : 'Saved 3 PDFs in “Exports”');
  expect((await rowsIn(join(folder, 'The Long Pier - Shot List.pdf')))[0]).toContain('Wide on the pier.');
  expect(await rowsIn(join(folder, 'The Long Pier.pdf'))).toHaveLength(2);
});

test('prints notes beside the script, or leaves them out', async ({ openFile }) => {
  const opened = await openFile(makeProject('Noted', film));
  const dialog = exporting(opened);
  const print = async (name: string) => {
    const path = join(newFolder(), `${name}.pdf`);
    await saveTo(opened, path, () => dialog.getByRole('button', { name: 'Save PDF…' }).click());
    await expect(dialog).toBeHidden();
    return (await readPdf(readFileSync(path))).pages[1]!;
  };
  // Each panel has a button of its own, which is ready for just that part.
  await opened.page.getByRole('tab', { name: 'Notes', exact: true }).click();
  await opened.page.getByRole('button', { name: 'Export Notes…' }).click();
  await expect(sheets(dialog)).toHaveCount(1);
  await expect(sheets(dialog)).toContainText('Real fog?');
  await opened.page.keyboard.press('Escape');

  await clickMenu(opened, 'File > Export…');
  await expect(dialog.getByRole('img', { name: 'Page 2 of 2' })).toBeAttached();
  const without = await print('without');
  expect(without.rows.join('\n')).not.toMatch(/Real fog|foghorn/);

  await clickMenu(opened, 'File > Export…');
  await dialog.getByRole('checkbox', { name: /^Sticky notes and arrows/ }).check();
  await dialog.getByRole('checkbox', { name: 'Note lines' }).check();
  await expect(dialog.getByRole('img', { name: 'Page 2 of 2' })).toContainText('Real fog?');
  const beside = await print('beside');
  expect(beside.rows.join('\n')).toContain('Find a real foghorn.');
  // The page is a little smaller, so the note has room beside it.
  const [heading, note] = [beside.texts.find(({ text }) => text.startsWith('EXT.'))!, beside.texts.find(({ text }) => text.startsWith('Real'))!];
  expect(note.x).toBeGreaterThan(400);
  expect(heading.x).toBeLessThan(without.texts.find(({ text }) => text.startsWith('EXT.'))!.x);
  // Choosing what to print never changes the script.
  expect(settingsOf(await savedScript(opened)).printNotes).toBe(false);
});

test('designs a watermark with several lines, and keeps it to use again', async ({ openFile, openApp }) => {
  const opened = await openFile(makeProject('Marked', film));
  const { page } = opened;
  const dialog = exporting(opened);
  await clickMenu(opened, 'File > Export…');
  await watermarkTab(dialog);
  await dialog.getByRole('textbox', { name: 'Line 1' }).fill('GREY HERON');
  await dialog.getByRole('button', { name: 'Add a Line' }).click();
  await dialog.getByRole('textbox', { name: 'Line 2' }).fill('PICTURES');
  await dialog.getByRole('spinbutton', { name: 'Size of line 1' }).fill('60');
  await dialog.getByRole('spinbutton', { name: 'Size of line 2' }).fill('30');
  await dialog.getByRole('combobox', { name: 'Font' }).selectOption('Cinzel');
  await dialog.getByRole('button', { name: 'Bottom right' }).click();
  await dialog.getByRole('button', { name: 'Level' }).click();
  // Each line is a shape, so it looks the same on every computer. It's on the script, and not the title page.
  const [title, first] = [dialog.getByRole('img', { name: 'Page 1 of 2' }), dialog.getByRole('img', { name: 'Page 2 of 2' })];
  await first.scrollIntoViewIfNeeded();
  await expect(first.locator('path')).toHaveCount(2);
  await dialog.getByRole('checkbox', { name: 'The title page' }).check();
  await title.scrollIntoViewIfNeeded();
  await expect(title.locator('path')).toHaveCount(2);

  await dialog.getByRole('button', { name: 'Save This One to Use Again…' }).click();
  await dialog.getByRole('textbox', { name: 'Name for this watermark' }).fill('Heron');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog.getByRole('list', { name: 'Your watermarks' }).getByRole('listitem')).toHaveCount(1);
  // Everything else only has it if you'd like it to.
  await dialog.getByRole('button', { name: 'Contents' }).click();
  await part(dialog, 'Shot List').check();
  await part(dialog, 'Script').uncheck();
  await watermarkTab(dialog);
  const list = dialog.getByRole('img', { name: 'Page 1 of 1' });
  await expect(list).toContainText('Shot List');
  await expect(list.locator('path')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Put It on These Pages' }).click();
  await expect(list.locator('path')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect.poll(async () => settingsOf(await savedScript(opened)).watermark).toMatchObject({
    lines: [{ text: 'GREY HERON', size: 60, font: 'cinzel' }, { text: 'PICTURES', size: 30, font: 'cinzel' }],
    across: 'right', down: 'bottom', angle: 0, onTitlePage: true,
  });

  // It's part of the script, and it's there for the next one too.
  const { folder } = opened;
  await expect(page.locator('.save-state')).toContainText('Saved');
  await closeApp(opened);
  const again = await openApp({ folder });
  await newScript(again);
  await again.page.keyboard.type('INT. BOAT - DAY');
  await clickMenu(again, 'File > Export…');
  const next = exporting(again);
  await watermarkTab(next);
  await expect(next.getByRole('textbox', { name: 'Line 1' })).toHaveValue('');
  await next.getByRole('button', { name: 'Heron', exact: true }).click();
  await expect(next.getByRole('textbox', { name: 'Line 2' })).toHaveValue('PICTURES');
  await expect(next.locator('.preview .sheet path')).toHaveCount(2);
  await again.page.keyboard.press('Escape');
  await expect.poll(async () => settingsOf(await savedScript(again, 'Untitled')).watermark).toMatchObject({ lines: [{ text: 'GREY HERON' }, { text: 'PICTURES' }] });
  // The words stay, and one Undo takes the watermark away.
  await press(again, 'Mod+Z');
  await expect.poll(async () => settingsOf(await savedScript(again, 'Untitled')).watermark).toBeNull();
  await expect(again.page.locator('.line').first()).toHaveText('INT. BOAT - DAY');
});

test('a logo can be the watermark, on its own or with words', async ({ openFile }) => {
  const opened = await openFile(makeProject('Logo', film));
  const { page } = opened;
  const dialog = exporting(opened);
  await press(opened, 'Mod+E');
  await watermarkTab(dialog);
  const logo = join(newFolder(), 'logo.svg');
  writeFileSync(logo, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><path d="M0 100 L100 0 L200 100 Z" fill="#a03020"/></svg>');
  await dialog.getByLabel('Choose a PNG or SVG').setInputFiles(logo);
  const first = dialog.getByRole('img', { name: 'Page 2 of 2' });
  await first.scrollIntoViewIfNeeded();
  await expect(first.locator('image')).toHaveCount(1);
  await dialog.getByRole('textbox', { name: 'Line 1' }).fill('GREY HERON');
  await expect(first.locator('path')).toHaveCount(1);

  // It prints behind the script, and it's kept with the rest of the watermark.
  await dialog.getByRole('button', { name: 'Save This One to Use Again…' }).click();
  await dialog.getByRole('textbox', { name: 'Name for this watermark' }).fill('With a logo');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  const path = join(newFolder(), 'logo.pdf');
  await saveTo(opened, path, () => dialog.getByRole('button', { name: 'Save PDF…' }).click());
  await expect(dialog).toBeHidden();
  const used = async () => settingsOf(await savedScript(opened)).watermark?.logo?.picture;
  await expect.poll(used).toMatch(/^pictures\//);
  const picture = await used();
  const [title, page1] = await Promise.all([1, 2].map((number) => drawPage(readFileSync(path), number, 400)));
  expect(difference(title!, page1!).most).toBeGreaterThan(5);

  // The one you saved has its own copy of the logo, so it can go on any film.
  await press(opened, 'Mod+E');
  await watermarkTab(dialog);
  await dialog.getByRole('button', { name: 'Take Off the Watermark' }).click();
  await expect(sheets(dialog).locator('image')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'With a logo', exact: true }).click();
  await first.scrollIntoViewIfNeeded();
  await expect(first.locator('image')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect.poll(used).toMatch(/^pictures\//);
  expect(picture).toBeDefined();
});

test('makes a PDF for each person, with their name on it', async ({ openFile }) => {
  const opened = await openFile(makeProject('Copies', film));
  const dialog = exporting(opened);
  await press(opened, 'Mod+E');
  await part(dialog, 'Shot List').check();
  await dialog.getByRole('button', { name: 'A PDF for Each' }).click();
  await watermarkTab(dialog);
  await dialog.getByRole('checkbox', { name: /^A PDF for each person/ }).check();
  await dialog.getByRole('textbox', { name: 'Names, one on each line' }).fill('Bram Teller\n\nOda Marsh\nBram Teller');
  // Two of the script, and one shot list for everybody, because the watermark isn't on that.
  const { folder, names } = await saveSeveral(opened, () => dialog.getByRole('button', { name: 'Save 3 PDFs…' }).click());
  expect(names).toEqual(['The Long Pier - Bram Teller.pdf', 'The Long Pier - Oda Marsh.pdf', 'The Long Pier - Shot List.pdf']);
  const [bram, oda] = names.map((name) => readFileSync(join(folder, name)));
  const [one, other] = await Promise.all([bram!, oda!].map((pdf) => drawPage(pdf, 2, 400)));
  expect(difference(one!, other!).most).toBeGreaterThan(5);
  await expect.poll(async () => settingsOf(await savedScript(opened)).copyNames).toContain('Oda Marsh');
});

test('the PDF looks just like the preview', async ({ openFile }) => {
  const opened = await openFile(makeProject('Same', film));
  const dialog = exporting(opened);
  await press(opened, 'Mod+E');
  await dialog.getByRole('checkbox', { name: /^Sticky notes and arrows/ }).check();
  for (const name of ['Shot List', 'Node Board']) await part(dialog, name).check();
  await watermarkTab(dialog);
  await dialog.getByRole('textbox', { name: 'Line 1' }).fill('GREY HERON');
  await dialog.getByRole('checkbox', { name: 'Everything else you export' }).check();

  // Small enough to see all of each page at once.
  const pages = await sheets(dialog).all();
  const pictures = [];
  for (const page of pages) {
    await page.evaluate((page: SVGElement) => {
      const { clientHeight } = page.closest('.preview')!;
      const { width, height } = (page as SVGSVGElement).viewBox.baseVal;
      page.style.maxWidth = `${Math.min(420, ((clientHeight - 40) * width) / height)}px`;
      page.scrollIntoView({ block: 'center' });
    });
    await expect(page.locator('text').first()).toBeAttached();
    await opened.page.waitForTimeout(150);
    pictures.push(await openPicture(await page.screenshot()));
  }
  const path = join(newFolder(), 'same.pdf');
  await saveTo(opened, path, () => dialog.getByRole('button', { name: 'Save PDF…' }).click());
  await expect(dialog).toBeHidden();
  const pdf = readFileSync(path);
  expect((await readPdf(pdf)).pages).toHaveLength(pages.length);
  for (const [index, picture] of pictures.entries()) {
    const printed = await drawPage(pdf, index + 1, picture.width);
    const { most, usual } = difference(picture, printed);
    expect.soft(usual, `page ${index + 1}, all over`).toBeLessThan(1);
    expect.soft(most, `page ${index + 1}, at its most different`).toBeLessThan(35);
    expect.soft(linesUp(picture, printed), `page ${index + 1}, in the same place`).toBe(true);
  }
});
