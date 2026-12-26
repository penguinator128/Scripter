import { expect, type Page } from '@playwright/test';
import { emptyTitlePage } from '../../src/shared/script/title-page';
import { markFromWords } from '../../src/shared/script/watermark';
import {
  clickMenu, closeApp, goHome, linesOnPage, makeProject, newFolder, newScript, type OpenApp, press, savedScript, settingsMenu,
  test,
} from '../helpers/app';
import { script } from '../helpers/script';

const film = () => makeProject('Film', script([['scene', 'INT. ONE - DAY'], ['action', 'Rain.']]));
const settings = (page: Page) => page.getByRole('dialog', { name: 'Settings' });
/** Opens Settings at one of its sections. */
async function open(opened: OpenApp, section: string) {
  await press(opened, 'Mod+,');
  const dialog = settings(opened.page);
  await dialog.getByRole('navigation').getByRole('button', { name: section }).click();
  return dialog;
}
const colourOf = (page: Page, name: string) =>
  page.evaluate((name) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim(), name);

test('is one step away from anywhere', async ({ openApp }) => {
  const opened = await openApp();
  const { page } = opened;
  const done = settings(page).getByRole('button', { name: 'Done' });
  // From the first screen, then the top bar, the menu and the keyboard.
  await page.getByRole('button', { name: 'Settings' }).click();
  await done.click();
  await press(opened, 'Mod+,');
  await done.click();
  await newScript(opened);
  await page.getByRole('button', { name: 'Settings' }).click();
  await done.click();
  await clickMenu(opened, settingsMenu(opened));
  await expect(settings(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(settings(page)).toHaveCount(0);
  // It gives the cursor back, so you can carry on typing.
  await page.locator('.ProseMirror-focused').waitFor();
  await page.keyboard.type('Rain.');
  await expect.poll(() => linesOnPage(opened)).toEqual(['Rain.']);
});

test('looks change straight away, can be put back, and are still there next time', async ({ openFile, openApp }) => {
  const folder = newFolder();
  const opened = await openFile(film(), { folder });
  const { page } = opened;
  const dialog = await open(opened, 'Appearance');
  await dialog.getByLabel('Darkness').fill('100');
  await expect.poll(() => colourOf(page, 'panel')).toBe('#000000');
  await dialog.getByRole('button', { name: 'Plum', exact: true }).first().click();
  await dialog.getByRole('button', { name: 'Gold' }).click();
  await dialog.getByRole('group', { name: 'Around the page' }).getByRole('button', { name: 'Navy' }).click();
  await expect.poll(() => colourOf(page, 'accent')).toBe('#cfa32e');
  await expect(page.locator('.desk')).toHaveCSS('background-color', 'rgb(31, 44, 66)');
  await dialog.getByLabel('Interface size').selectOption('125%');
  await expect(page.locator('html')).toHaveCSS('font-size', '12.5px');

  await dialog.getByRole('button', { name: 'Reset Appearance' }).click();
  await expect.poll(() => colourOf(page, 'panel')).toBe('#262626');
  await expect(page.locator('html')).toHaveCSS('font-size', '10px');
  await dialog.getByRole('button', { name: 'Put Mine Back' }).click();
  await expect.poll(() => colourOf(page, 'accent')).toBe('#cfa32e');

  await dialog.getByRole('button', { name: 'Light', exact: true }).click();
  await dialog.getByLabel('Lightness').fill('100');
  await expect.poll(() => colourOf(page, 'window')).toBe('#ffffff');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await closeApp(opened);
  const again = await openApp({ folder });
  await expect.poll(() => colourOf(again.page, 'window')).toBe('#ffffff');
  await expect(again.page.locator('html')).toHaveCSS('font-size', '12.5px');
});

test('a dark page takes the title page with it', async ({ openFile }) => {
  const opened = await openFile(makeProject('Night', script([['action', 'One.']], { titlePage: { ...emptyTitlePage, title: 'NIGHT' } })));
  const { page } = opened;
  const colour = (selector: string) => page.locator(selector).evaluate((element) => getComputedStyle(element).backgroundColor);
  const light = await colour('.page');
  expect(await colour('.title-sheet')).toBe(light);
  await expect(page.locator('.title-sheet .sheet')).toHaveCSS('filter', 'none');
  await clickMenu(opened, 'View > Dark Page');
  await expect.poll(() => colour('.page')).not.toBe(light);
  expect(await colour('.title-sheet')).toBe(await colour('.page'));
  await expect(page.locator('.title-sheet .sheet')).not.toHaveCSS('filter', 'none');
});

test('a script’s own page settings stay with it, and new scripts start with your usual ones', async ({ openFile }) => {
  const watermarks = [{ name: 'Draft', design: markFromWords('DRAFT')! }];
  const opened = await openFile(film(), { preferences: { watermarks } });
  const { page } = opened;
  const dialog = await open(opened, 'Page & Writing');
  const [here, next] = ['The script that’s open', 'Scripts you start from now on'];
  await expect(dialog.getByRole('heading', { name: here })).toContainText('This script only');
  await expect(dialog.getByRole('heading', { name: next })).toContainText('New scripts');

  await dialog.getByRole('button', { name: 'US Letter' }).first().click();
  await dialog.getByLabel('Bold scene headings').first().click();
  await dialog.getByLabel('Watermark').last().selectOption('Draft');
  await dialog.getByLabel('Scene numbers').last().click();
  await dialog.getByLabel('Bold scene headings').last().click();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.line').first()).toHaveCSS('font-weight', '400');
  await expect.poll(async () => (await savedScript(opened)).attrs).toMatchObject({
    paper: 'letter', boldHeadings: false, watermark: null, sceneNumbers: true,
  });
  // A script's settings can be undone like anything else in it.
  await page.locator('.line').last().click();
  await press(opened, 'Mod+Z');
  await expect(page.locator('.line').first()).toHaveCSS('font-weight', '700');

  await goHome(opened);
  await newScript(opened);
  await page.keyboard.type('INT. TWO');
  await expect.poll(async () => (await savedScript(opened, 'Untitled')).attrs).toMatchObject({
    paper: 'a4', boldHeadings: false, watermark: { lines: [{ text: 'DRAFT' }] }, sceneNumbers: false,
  });
});

test('works out what a line is by itself, only when asked, or not at all', async ({ openApp }) => {
  const opened = await openApp({ preferences: { detection: 'ask' } });
  const { page } = opened;
  await newScript(opened);
  await page.keyboard.press('Enter');
  const offer = page.getByRole('status').filter({ hasText: 'Make this a' });
  await page.keyboard.type('INT. CAR - NIGHT');
  await expect(offer).toContainText('Make this a Scene Heading?');
  await page.keyboard.press('Tab');
  await expect(offer).toHaveCount(0);
  await expect(page.locator('.line').last()).toHaveAttribute('data-type', 'scene');
  await page.keyboard.press('Enter');
  await page.keyboard.type('CUT TO:');
  await expect(offer).toContainText('Make this a Transition?');
  await page.keyboard.press('Escape');
  await expect(offer).toHaveCount(0);
  // It only asks once about a line.
  await page.keyboard.type(' the bone');
  await expect(page.locator('.line').last()).toHaveAttribute('data-type', 'action');

  const dialog = await open(opened, 'Page & Writing');
  await dialog.getByRole('button', { name: 'Off', exact: true }).click();
  await dialog.getByLabel('Curly quotes and long dashes').click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await page.keyboard.type('EXT. "Moon"--it\'s');
  await expect(page.locator('.line').last()).toHaveAttribute('data-type', 'action');
  expect((await linesOnPage(opened)).at(-1)).toBe('EXT. “Moon”—it’s');
  // Undo gives back what was typed.
  await press(opened, 'Mod+Z');
  await expect.poll(async () => (await linesOnPage(opened)).at(-1)).toContain("“Moon”—it");
});

test('changes a shortcut, warns about a clash, and puts it back', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  const dialog = await open(opened, 'Shortcuts');
  const keysFor = (name: string) => dialog.getByRole('button', { name: `Keys for ${name}:` });

  await keysFor('Focus').click();
  await page.keyboard.press('a');
  await expect(dialog).toContainText('so it doesn’t get in the way of typing');
  await page.keyboard.press('F8');
  await expect(keysFor('Focus')).toHaveText('F8');
  await keysFor('Typewriter').click();
  await page.keyboard.press('F8');
  await expect(dialog.getByRole('alert')).toContainText('F8 is already used by Focus.');
  await dialog.getByRole('button', { name: 'Use It Here Instead' }).click();
  await expect(keysFor('Typewriter')).toHaveText('F8');
  await expect(keysFor('Focus')).toHaveText('None');
  await dialog.getByRole('button', { name: 'Usual keys for Focus' }).click();
  await expect(keysFor('Focus')).not.toHaveText('None');
  await dialog.getByRole('button', { name: 'Done' }).click();

  await page.locator('.line').last().click();
  await page.keyboard.press('F8');
  await expect(page.locator('[data-typewriter]')).toHaveCount(1);
  await page.keyboard.press('F8');
  await expect(page.locator('[data-typewriter]')).toHaveCount(0);

  await press(opened, 'Mod+,');
  await dialog.getByRole('button', { name: 'Reset Shortcuts' }).click();
  await expect(keysFor('Typewriter')).not.toHaveText('F8');
});

test('search finds a setting in any section', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await press(opened, 'Mod+,');
  const dialog = settings(page);
  await dialog.getByLabel('Search settings').fill('bold');
  const sections = () => dialog.getByRole('region').evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')));
  await expect.poll(sections).toEqual(['Appearance', 'Page & Writing', 'Shortcuts']);
  await expect(dialog.getByRole('region', { name: 'Page & Writing' }).getByLabel('Bold scene headings')).toHaveCount(2);
  await expect(dialog.getByRole('region', { name: 'Shortcuts' })).toContainText('Bold');
  await dialog.getByLabel('Search settings').fill('zebra');
  await expect(dialog).toContainText('Nothing matches “zebra”.');
  // The first Escape only clears the search.
  await page.keyboard.press('Escape');
  await expect(dialog.getByRole('region', { name: 'Appearance' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('the top bar, the bottom bar and the labels are yours to choose', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  const dialog = await open(opened, 'Top Bar');
  const bar = () => page.locator('.tool-slot').evaluateAll((all) => all.map((slot) => (slot as HTMLElement).dataset.tool));
  await dialog.getByRole('checkbox', { name: 'Typewriter' }).check();
  await expect.poll(async () => (await bar()).at(-1)).toBe('typewriter');
  await dialog.getByRole('option', { name: 'Undo' }).click();
  await dialog.getByRole('button', { name: 'Move Right' }).click();
  await expect.poll(async () => (await bar()).slice(0, 2)).toEqual(['redo', 'undo']);
  await dialog.getByRole('button', { name: 'Take Out' }).click();
  await expect.poll(async () => (await bar()).slice(0, 1)).toEqual(['redo']);
  await dialog.getByRole('button', { name: 'Reset Top Bar' }).click();
  await expect.poll(async () => (await bar()).slice(0, 2)).toEqual(['undo', 'redo']);

  await dialog.getByRole('navigation').getByRole('button', { name: 'Appearance' }).click();
  await dialog.getByRole('checkbox', { name: 'About how long it runs' }).check();
  await dialog.getByRole('checkbox', { name: 'How many words' }).uncheck();
  await dialog.getByLabel('Labels when you point at something').click();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.status-bar')).toContainText('About 1 min');
  await expect(page.locator('.status-bar')).not.toContainText('words');
  await page.locator('[data-tool=undo]').hover();
  await page.waitForTimeout(500);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
});

test('checks spelling with the English you choose, and remembers your words', async ({ openFile }) => {
  const path = makeProject('Film', script([['action', 'The colour and the color of Mulgrave.']]));
  const opened = await openFile(path);
  const { page } = opened;
  const wrong = () => page.locator('.misspelled').allTextContents();
  await expect.poll(wrong).toEqual(['color', 'Mulgrave']);
  const dialog = await open(opened, 'Page & Writing');
  await dialog.getByLabel('English').selectOption('American');
  await expect.poll(wrong).toEqual(['colour', 'Mulgrave']);
  await dialog.getByLabel('Add a word').fill('Mulgrave');
  await page.keyboard.press('Enter');
  await expect.poll(wrong).toEqual(['colour']);
  await dialog.getByRole('button', { name: 'Take out Mulgrave' }).click();
  await expect.poll(wrong).toEqual(['colour', 'Mulgrave']);
  await dialog.getByLabel('Check spelling').click();
  await expect.poll(wrong).toEqual([]);
});

test('backups and exports follow your choices', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  const dialog = await open(opened, 'Files & Saving');
  await dialog.getByLabel('Name for exports').fill('[title]');
  await dialog.getByRole('button', { name: 'Add Date' }).click();
  await expect(dialog).toContainText(/This gives you Film - \d{4}-\d\d-\d\d\.pdf/);
  await dialog.getByLabel('How many to keep').selectOption('The newest 100');
  await expect(dialog.getByRole('group', { name: 'Your backups' })).toContainText('None yet');
  await dialog.getByRole('button', { name: 'Restore One…' }).click();
  // A window that Settings opened goes back to it.
  await page.getByRole('dialog', { name: 'Restore Backup' }).getByRole('button', { name: 'Close' }).click();
  await expect(dialog.getByLabel('How many to keep')).toHaveValue('100');
});
