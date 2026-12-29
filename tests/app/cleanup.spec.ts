import { expect } from '@playwright/test';
import { chooseIn, clickMenu, goToRowEnd, linesOnPage, makeProject, press, savedScript, test } from '../helpers/app';
import { lineTexts, script } from '../helpers/script';

const rough = ['shot: quote, gold text on black', 'VO - I kept waiting for the knock.', 'note: maybe rain here', 'SAM: You came back.', 'VO - And then it came.'];
const notes = () => makeProject('Notes', script([['scene', 'INT. HALL - NIGHT'], ...rough.map((text): [never, string] => ['action' as never, text])]));

test('sorts rough notes, asking once who the narrator is, and undoes it in one step', async ({ openFile }) => {
  const opened = await openFile(notes());
  const { page } = opened;
  await page.getByRole('button', { name: 'Cleanup' }).click();
  await expect(page.getByText('5 lines to sort')).toBeVisible();
  await page.getByRole('button', { name: 'Start' }).click();

  await expect(page.getByRole('dialog', { name: 'Who’s speaking?' })).toContainText('I kept waiting for the knock.');
  await expect(page.locator('.spotlight')).toContainText('I kept waiting');
  await page.getByLabel('Narrator').check();
  await page.getByLabel('All 2 unnamed VO lines').check();
  await page.getByRole('button', { name: 'Apply' }).click();

  await expect(page.getByRole('dialog', { name: 'Anything to add to this shot?' })).toBeVisible();
  await page.getByLabel('Size', { exact: true }).selectOption('CU');
  await page.getByLabel('Movement', { exact: true }).selectOption('Custom…');
  await page.getByLabel('Movement', { exact: true }).fill('Slow drift');
  await page.getByLabel('Audio').fill('Rain');
  await page.getByRole('button', { name: 'Apply' }).click();
  // Nothing has changed yet.
  expect((await linesOnPage(opened)).slice(1)).toEqual(rough);
  await page.getByRole('button', { name: 'Apply' }).click();

  const tidy = [
    ['scene', 'INT. HALL - NIGHT'],
    ['shot', 'quote, gold text on black'],
    ['character', 'Narrator'],
    ['dialogue', 'I kept waiting for the knock.'],
    ['note', 'maybe rain here'],
    ['character', 'SAM'],
    ['dialogue', 'You came back.'],
    ['character', 'Narrator'],
    ['dialogue', 'And then it came.'],
  ];
  await expect.poll(async () => lineTexts(await savedScript(opened))).toEqual(tidy);

  // The shot is on the list already, with only what was filled in.
  await clickMenu(opened, 'View > Panels > Shot List');
  await expect(page.getByLabel('Description, shot 1')).toHaveValue('quote, gold text on black');
  await expect(page.getByLabel('Size, shot 1')).toHaveValue('CU');
  await expect(page.getByLabel('Angle, shot 1')).toHaveValue('');
  await expect(page.getByLabel('Movement, shot 1')).toHaveValue('Slow drift');

  // Running it again finds nothing to do.
  await page.getByRole('button', { name: 'Cleanup' }).click();
  await expect(page.getByText('Everything here is already in place.')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.getByText('You came back.').click();
  await clickMenu(opened, 'Format > Restore Original Text');
  expect(await linesOnPage(opened)).toContain('SAM: You came back.');
  await press(opened, 'Mod+Z');
  await press(opened, 'Mod+Z');
  expect((await linesOnPage(opened)).slice(1)).toEqual(rough);

  await clickMenu(opened, 'File > Restore Backup…');
  await expect(page.locator('.dialog li').first()).toBeVisible();
});

test('every question can be skipped, and names can be filled in later', async ({ openFile }) => {
  const opened = await openFile(notes());
  const { page } = opened;
  await page.getByRole('button', { name: 'Cleanup' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await page.getByRole('button', { name: 'Skip all' }).click();
  await page.getByLabel('Change “note: maybe rain here”').uncheck();
  await page.getByLabel('Type of “SAM: You came back.”').selectOption('action');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect.poll(() => linesOnPage(opened)).toEqual([
    'INT. HALL - NIGHT', 'quote, gold text on black', '', 'I kept waiting for the knock.', 'note: maybe rain here', 'SAM: You came back.', '', 'And then it came.',
  ]);
  await expect(page.locator('[data-unassigned]')).toHaveCount(2);

  await clickMenu(opened, 'View > Panels > Checks');
  await expect(page.getByRole('heading', { name: 'Missing Details' })).toBeVisible();
  await page.getByLabel('Who’s speaking').first().fill('Kim');
  await page.getByLabel('Who’s speaking').first().press('Enter');
  await expect(page.locator('[data-unassigned]')).toHaveCount(1);
  expect(await linesOnPage(opened)).toContain('Kim');
});

test('the shot list can be edited, and asks before taking changes from the script', async ({ openFile }) => {
  const opened = await openFile(makeProject('Shots', script([['scene', 'INT. HALL - DAY'], ['shot', 'CU phone'], ['shot', 'the gate']])));
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Shot List');
  await expect(page.getByLabel('Size, shot 1')).toHaveValue('CU');
  await page.getByLabel('Notes, shot 1').fill('Borrow a phone');
  await page.locator('.line', { hasText: 'the gate' }).click();
  await page.getByRole('button', { name: 'Add Shot' }).click();
  await page.getByLabel('Description, shot 3').fill('My own shot');
  await page.getByLabel('Shot 1 done').check();
  await expect(page.getByText('1 of 3 shots done')).toBeVisible();

  await page.locator('.line', { hasText: 'CU phone' }).click();
  await goToRowEnd(opened);
  await page.keyboard.type(' ringing');
  const list = page.getByRole('region', { name: 'Shot List' });
  await expect(list.getByText('Update available')).toBeVisible();
  await list.getByRole('button', { name: 'Keep Mine' }).click();
  await expect(page.getByText('Update available')).toHaveCount(0);
  await expect(page.getByLabel('Notes, shot 1')).toHaveValue('Borrow a phone');

  await chooseIn(page.getByLabel('Size, shot 2'), 'LS');
  await page.getByRole('button', { name: 'More for shot 2' }).click();
  await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  await expect(page.getByLabel('Description, shot 3')).toHaveValue('the gate');
  await expect.poll(async () => (await savedScript(opened)).attrs.shotList.rows.map(({ edits }: { edits: object }) => edits)).toEqual([
    { notes: 'Borrow a phone' },
    { size: 'LS' },
    { description: 'the gate', size: 'LS' },
    { description: 'My own shot' },
  ]);
});
