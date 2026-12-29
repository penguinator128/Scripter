import { expect, type Locator } from '@playwright/test';
import { clickMenu, linesOnPage, makeProject, press, savedScript, test } from '../helpers/app';
import { script } from '../helpers/script';

const film = () =>
  makeProject('Film', script([['scene', 'INT. ONE'], ['action', 'Rain.'], ['scene', 'EXT. TWO'], ['action', 'Sun.'], ['scene', 'INT. THREE'], ['action', 'Snow.']]));

const middleOf = async (locator: Locator) => {
  const { x, y, width, height } = (await locator.boundingBox())!;
  return { x: x + width / 2, y: y + height / 2 };
};

test('scenes are nodes you can move, connect and put in order', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await page.getByRole('button', { name: /^Writing/ }).click();
  await page.getByRole('menuitemradio', { name: 'Planning' }).click();
  const node = (name: string) => page.getByRole('group', { name });
  await expect(page.locator('.board-node')).toHaveCount(3);

  // Side by side in the script's order.
  const [one, two] = [await middleOf(node('Scene: INT. ONE')), await middleOf(node('Scene: EXT. TWO'))];
  expect(two.y).toBe(one.y);
  expect(two.x).toBeGreaterThan(one.x);

  // A click goes to the scene, but the keys stay on the board.
  await node('Scene: EXT. TWO').click();
  await expect(page.locator('.status-bar')).toContainText('Scene 2');
  await expect(page.getByRole('application')).toBeFocused();

  const drag = async (from: Locator, to: { x: number; y: number }) => {
    const start = await middleOf(from);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 5 });
    await page.mouse.up();
  };
  const boards = async () => (await savedScript(opened)).attrs.boards;
  const before = await middleOf(node('Scene: INT. ONE'));
  await drag(node('Scene: INT. ONE'), { x: before.x, y: before.y + 90 });
  await expect.poll(async () => (await boards())[0]?.nodes[0]?.y).toBeGreaterThan(0);
  expect((await linesOnPage(opened))[0]).toBe('INT. ONE');

  // Three, then one. Two has no connections, so it stays in the middle.
  await drag(node('Scene: INT. THREE').locator('.port'), await middleOf(node('Scene: INT. ONE')));
  await expect(page.locator('.board-links [data-link]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Apply Board Order…' }).click();
  await expect(page.locator('.order-preview li')).toHaveText(['3. INT. THREE', '2. EXT. TWO', '1. INT. ONE']);
  expect((await linesOnPage(opened))[0]).toBe('INT. ONE');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  expect(await linesOnPage(opened)).toEqual(['INT. THREE', 'Snow.', 'EXT. TWO', 'Sun.', 'INT. ONE', 'Rain.']);
  await press(opened, 'Mod+Z');
  expect((await linesOnPage(opened))[0]).toBe('INT. ONE');

  // Removing a node leaves the script alone.
  await node('Scene: EXT. TWO').click();
  await page.keyboard.press('Delete');
  await expect(page.locator('.board-node')).toHaveCount(2);
  expect(await linesOnPage(opened)).toHaveLength(6);
  await drag(page.locator('.scene', { hasText: 'EXT. TWO' }), await middleOf(page.getByRole('application')));
  await expect(page.locator('.board-node')).toHaveCount(3);
});

test('an idea can be written on a board, grouped, and turned into a scene', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Node Board');
  await page.getByRole('button', { name: 'Board options' }).click();
  await page.getByRole('menuitem', { name: 'New Board…' }).click();
  await page.getByLabel('Board name').fill('Ideas');
  await page.getByRole('dialog').getByRole('button', { name: 'Add' }).click();
  await expect(page.locator('.board-node')).toHaveCount(0);

  await page.getByRole('application').dblclick();
  await page.getByLabel('Idea text').fill('EXT. BEACH - DAWN');
  await page.keyboard.press('Enter');
  const idea = page.getByRole('group', { name: 'Idea: EXT. BEACH - DAWN' });
  await expect(idea).toBeVisible();
  await page.getByRole('button', { name: 'Area', exact: true }).click();
  await page.keyboard.type('Later');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('group', { name: 'Area: Later' })).toBeVisible();
  expect(await linesOnPage(opened)).toHaveLength(6);

  await idea.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Turn into a Scene' }).click();
  await expect(page.getByRole('group', { name: 'Scene: EXT. BEACH - DAWN' })).toBeVisible();
  expect((await linesOnPage(opened)).at(-1)).toBe('EXT. BEACH - DAWN');
  await clickMenu(opened, 'Edit > Undo');
  await expect(idea).toBeVisible();
  expect(await linesOnPage(opened)).toHaveLength(6);

  const boards = async () => (await savedScript(opened)).attrs.boards as { name: string }[];
  await expect.poll(async () => (await boards()).map(({ name }) => name)).toEqual(['Scenes', 'Beats', 'Ideas']);
});
