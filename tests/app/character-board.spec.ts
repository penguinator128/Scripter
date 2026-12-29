import { expect, type Locator } from '@playwright/test';
import type { Person, Relationship } from '../../src/shared/film/people';
import { clickMenu, linesOnPage, makeProject, press, resize, savedScript, test } from '../helpers/app';
import { script } from '../helpers/script';

const film = () =>
  makeProject('Harbour', script([
    ['scene', 'EXT. HARBOUR - DAWN'],
    ['character', 'EDIE'], ['dialogue', 'You came.'],
    ['character', 'SOL'], ['dialogue', 'Nearly.'],
    ['character', 'PIP'], ['dialogue', 'Fish!'],
  ]));

const middleOf = async (locator: Locator) => {
  const { x, y, width, height } = (await locator.boundingBox())!;
  return { x: x + width / 2, y: y + height / 2 };
};

test('a map of everyone, with lines you draw and label yourself', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  const card = (name: string) => page.locator(`.map-card[data-person="${name}"]`);
  const drag = async (from: Locator, to: { x: number; y: number }) => {
    const start = await middleOf(from);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 5 });
    await page.mouse.up();
  };
  await clickMenu(opened, 'View > Panels > Characters');
  await page.getByRole('button', { name: 'Fill the window with Characters' }).click();
  await page.locator('.cast').getByRole('button', { name: 'Map', exact: true }).click();
  await expect(card('EDIE')).toBeVisible();
  await expect(page.locator('.map-card')).toHaveCount(3);
  await expect(page.locator('.map-hint')).toBeVisible();

  // Dragging the dot joins two people, then asks how.
  await drag(card('EDIE').locator('.port'), await middleOf(card('SOL')));
  await page.getByLabel('How EDIE and SOL are connected').fill('Old friends');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'EDIE and SOL: Old friends' })).toBeVisible();
  const relationships = async () => (await savedScript(opened)).attrs.relationships as Relationship[];
  await expect.poll(async () => (await relationships()).map(({ from, to, label }) => [from, to, label])).toEqual([['EDIE', 'SOL', 'Old friends']]);

  // The label can be changed where it is, and Escape leaves it alone.
  await page.getByRole('button', { name: 'EDIE and SOL: Old friends' }).click();
  await page.getByLabel('How EDIE and SOL are connected').fill('Enemies');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'EDIE and SOL: Old friends' })).toBeVisible();

  // Cards go where you put them, and stay there. One Undo puts it back.
  const before = await middleOf(card('PIP'));
  await drag(card('PIP'), { x: before.x + 120, y: before.y + 60 });
  await expect.poll(async () => Math.round((await middleOf(card('PIP'))).x - before.x)).toBe(120);
  const people = async () => (await savedScript(opened)).attrs.people as Person[];
  await expect.poll(async () => (await people()).filter(({ at }) => at).length).toBe(3);
  await clickMenu(opened, 'Edit > Undo');
  await expect.poll(async () => Math.round((await middleOf(card('PIP'))).x - before.x)).toBe(0);

  // A click opens their page beside it, once there's room.
  await page.getByRole('button', { name: 'Put Characters back' }).click();
  await card('EDIE').click();
  const inspector = page.getByRole('region', { name: 'Inspector', exact: true });
  await expect(inspector.getByLabel('How they’re connected to SOL')).toHaveValue('Old friends');

  // Taking the line away is on the label too.
  await page.getByRole('button', { name: 'EDIE and SOL: Old friends' }).click();
  await page.getByRole('button', { name: 'Disconnect EDIE and SOL' }).click();
  await expect(page.locator('.map-label')).toHaveCount(0);
  await press(opened, 'Mod+Z');
  await expect(page.locator('.map-label')).toHaveCount(1);
});

test('a character on the node board is the same character', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await resize(opened, 1400, 900);
  await clickMenu(opened, 'View > Panels > Characters');
  await page.locator('.card', { hasText: 'SOL' }).click();
  const inspector = page.getByRole('region', { name: 'Inspector', exact: true });
  await inspector.getByLabel('Actor', { exact: true }).fill('Ari Moss');
  await inspector.getByRole('button', { name: 'Add to Node Board' }).click();
  const node = page.getByRole('group', { name: 'Character: SOL' });
  await expect(node).toContainText('Ari Moss');
  // Asking again shows the one that's there.
  await page.getByRole('tab', { name: 'Characters' }).click();
  await page.locator('.card', { hasText: 'SOL' }).click();
  await inspector.getByRole('button', { name: 'Add to Node Board' }).click();
  await expect(page.getByRole('group', { name: /^Character: / })).toHaveCount(1);

  // Clicking the node opens their page, and a new name changes everywhere.
  await node.click();
  await inspector.getByRole('region', { name: 'Character', exact: true }).getByLabel('Name').fill('SOLOMON');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('group', { name: 'Character: SOLOMON' })).toContainText('Ari Moss');
  expect(await linesOnPage(opened)).toContain('SOLOMON');
});
