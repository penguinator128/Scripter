import { expect } from '@playwright/test';
import { settingsOf } from '../../src/shared/script/schema';
import { tagsIn } from '../../src/shared/script/tags';
import { clickMenu, linesOnPage, makeProject, type OpenApp, paste, press, savedScript, test } from '../helpers/app';
import { script, type TestLine } from '../helpers/script';

const wharf: TestLine[] = [
  ['scene', 'EXT. WHARF - DAWN'], ['action', 'Rain. Edie shelters under a red umbrella. A gull eyes her sandwich.'],
  ['character', 'EDIE'], ['dialogue', 'Not my sandwich.'],
  ['scene', 'INT. FERRY - DAY'], ['action', 'The umbrella drips on an old armchair.'], ['action', 'A gull taps on the glass.'],
];
const openWharf = (openFile: (path: string) => Promise<OpenApp>, name = 'The Last Ferry') => openFile(makeProject(name, script(wharf)));

const inspector = ({ page }: OpenApp) => page.getByRole('region', { name: 'Inspector', exact: true });
const autoTag = (opened: OpenApp) => inspector(opened).getByRole('region', { name: 'Auto Tag', exact: true });
const line = ({ page }: OpenApp, text: string) => page.locator('.ProseMirror .line', { hasText: text }).first();
const tagged = ({ page }: OpenApp) => page.locator('.ProseMirror .tagged');

test('the Inspector finds what’s in the script, and tags it all at once', async ({ openFile }) => {
  const opened = await openWharf(openFile);
  const { page } = opened;
  const before = await linesOnPage(opened);
  await line(opened, 'Rain. Edie').click();
  const part = autoTag(opened);
  await expect(part).toContainText('5 things to tag, in 7 places.');
  await part.getByRole('button', { name: 'See Them First' }).click();

  // They're in groups, and nothing somebody only talks about is there.
  await expect(part.getByRole('region')).toHaveCount(4);
  await expect(part.getByRole('region', { name: 'Props' }).locator('li')).toHaveText(['red umbrella×2', 'sandwich']);
  await expect(part.getByRole('region', { name: 'Weather' }).locator('li')).toHaveText(['rain']);

  // Clicking one goes to it, and clicking again goes to the next.
  const selected = () => page.evaluate(() => getSelection()!.toString());
  await part.getByRole('button', { name: 'red umbrella', exact: true }).click();
  await expect.poll(selected).toBe('red umbrella');
  await part.getByRole('button', { name: 'red umbrella', exact: true }).click();
  await expect.poll(selected).toBe('umbrella');
  await expect(page.locator('.status-bar')).toContainText('Scene 2');

  // One can be left out, and one can go in another category.
  await part.getByRole('button', { name: 'Leave out rain' }).click();
  await expect(part).toContainText('1 left out.');
  await part.getByRole('button', { name: 'Tag gull', exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Tag It As' }).click();
  await page.getByRole('menuitemradio', { name: 'Extras' }).click();
  await expect(page.locator('.notice')).toContainText('Tagged “gull” in 2 places.');
  await expect(tagged(opened)).toHaveText(['gull', 'gull']);

  await part.getByRole('button', { name: 'Tag Them All' }).click();
  await expect(page.locator('.notice')).toContainText('Tagged 3 things in 4 places.');
  await expect(tagged(opened)).toHaveText(['red umbrella', 'gull', 'sandwich', 'umbrella', 'old armchair', 'gull']);
  await expect(part).toContainText('Nothing to tag right now.');
  expect(await linesOnPage(opened)).toEqual(before);

  // One Undo takes those tags off, and nothing else.
  await page.locator('.notice').getByRole('button', { name: 'Undo' }).click();
  await expect(tagged(opened)).toHaveText(['gull', 'gull']);
  await part.getByRole('button', { name: 'Tag Them All' }).click();
  await part.getByRole('button', { name: 'Bring It Back' }).click();
  await part.getByRole('button', { name: 'Tag rain', exact: true }).click();
  await expect(tagged(opened)).toHaveCount(7);
  await expect.poll(async () => settingsOf(await savedScript(opened)).items.map(({ name, category }) => `${name}, ${category}`)).toEqual([
    'gull, extras', 'red umbrella, props', 'sandwich, props', 'old armchair, set-dressing', 'rain, weather',
  ]);
});

test('a scene shows what it mentions, ready to tag', async ({ openFile }) => {
  const opened = await openWharf(openFile);
  const { page } = opened;
  await line(opened, 'The umbrella drips').click();
  const scene = inspector(opened).getByRole('region', { name: 'Scene', exact: true });
  const waiting = scene.getByRole('group', { name: 'Not tagged yet' }).getByRole('button');
  await expect(waiting).toHaveText(['red umbrella', 'old armchair', 'gull']);
  await waiting.first().click();
  await expect(tagged(opened)).toHaveText(['red umbrella', 'umbrella']);
  await expect(waiting).toHaveText(['old armchair', 'gull']);
  await expect(scene.getByRole('button', { name: 'red umbrella', exact: true })).toBeVisible();

  // Taking a tag off says you don't want it, so it isn't offered again.
  await tagged(opened).last().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Tag Element' }).click();
  await page.getByRole('menuitem', { name: 'Remove Tag' }).click();
  await expect(tagged(opened)).toHaveText(['red umbrella']);
  await expect(waiting).toHaveText(['old armchair', 'gull']);
});

test('tagging as you write waits until you leave the line, and Undo is the last word', async ({ openFile }) => {
  const opened = await openWharf(openFile);
  const { page } = opened;
  await clickMenu(opened, 'Scene > Auto Tag…');
  const part = autoTag(opened);
  await part.getByLabel('Tag as I write').check();
  // What's already written waits for you.
  await expect(part).toContainText('5 things to tag');
  await expect(tagged(opened)).toHaveCount(0);

  await line(opened, 'A gull taps').click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('She opens a blue suitcase.');
  await expect(tagged(opened)).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(tagged(opened)).toHaveText(['blue suitcase']);

  // One step takes the tag off, and what you typed is still there.
  await press(opened, 'Mod+Z');
  await expect(tagged(opened)).toHaveCount(0);
  await expect(line(opened, 'She opens a blue suitcase.')).toBeVisible();
  // It stays off, whatever else is written there.
  await line(opened, 'She opens a blue suitcase.').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' Empty.');
  await line(opened, 'EXT. WHARF').click();
  await page.waitForTimeout(150);
  await expect(tagged(opened)).toHaveCount(0);

  // Something pasted is tagged once you do something else, so there's time to take it back.
  await line(opened, 'Empty.').click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await paste(opened, 'A kite.\nA lighthouse keeper’s lantern.');
  await expect(line(opened, 'A kite.')).toBeVisible();
  await page.waitForTimeout(150);
  await expect(tagged(opened)).toHaveCount(0);
  await line(opened, 'EXT. WHARF').click();
  await expect(tagged(opened)).toHaveText(['kite', 'lantern']);
  await expect.poll(async () => tagsIn(await savedScript(opened)).map(({ text }) => text)).toEqual(['kite', 'lantern']);

  await part.getByLabel('Tag as I write').uncheck();
  await line(opened, 'A kite.').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' And a violin.');
  await line(opened, 'EXT. WHARF').click();
  await page.waitForTimeout(150);
  await expect(tagged(opened)).toHaveCount(2);
});

test('it opens from the Elements panel too, even if you’ve folded it away', async ({ openFile }) => {
  const opened = await openWharf(openFile);
  const { page } = opened;
  await clickMenu(opened, 'Scene > Auto Tag…');
  const part = autoTag(opened);
  await part.getByRole('button', { name: 'Auto Tag', exact: true }).click();
  await expect(part).not.toContainText('things to tag');
  await clickMenu(opened, 'View > Panels > Elements');
  await expect(page.locator('.elements .empty')).toHaveCount(0);
  await page.locator('.elements').getByRole('button', { name: 'Auto Tag…' }).click();
  await expect(part).toContainText('5 things to tag, in 7 places.');
  await part.getByRole('region', { name: 'Animals' }).getByRole('button', { name: 'Tag gull' }).click();
  await expect(page.locator('.elements').getByLabel('Name, gull')).toBeVisible();
});
