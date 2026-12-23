import { expect } from '@playwright/test';
import { makeProject, newFolder, type OpenApp, stopSuddenly, test } from '../helpers/app';
import { script } from '../helpers/script';

const film = () => makeProject('Film', script([['scene', 'INT. ONE'], ['action', 'Rain.'], ['note', 'Buy a kettle']]));
const layout = ({ page }: OpenApp) =>
  page.locator('.dock-group').evaluateAll((groups) =>
    groups
      .map((group) => ({ x: group.getBoundingClientRect().x, y: group.getBoundingClientRect().y, tabs: [...group.querySelectorAll('[role=tab]')].map((tab) => tab.textContent).join('+') }))
      .sort((a, b) => a.x - b.x || a.y - b.y)
      .map(({ tabs }) => tabs),
  );

test('drags, resizes, folds and saves panels, and remembers them next time', async ({ openFile }) => {
  const folder = newFolder();
  const path = film();
  const opened = await openFile(path, folder);
  const { page } = opened;
  await expect.poll(() => layout(opened)).toEqual(['Scenes', 'Script', 'Inspector+Notes']);

  // Out of its group, to the bottom half of the one on the left.
  const left = page.getByRole('region', { name: 'Scenes' });
  const { x, y, width, height } = (await left.boundingBox())!;
  await page.getByRole('tab', { name: 'Notes' }).hover();
  await page.mouse.down();
  await page.mouse.move(x + width / 2, y + height / 2, { steps: 4 });
  // The places you can drop it appear a moment after the drag starts.
  await page.locator('.drop-area').first().waitFor();
  await page.mouse.move(x + width / 2, y + height - 20, { steps: 4 });
  await expect(page.locator('.drop-hint.bottom')).toBeVisible();
  await page.mouse.up();
  await expect.poll(() => layout(opened)).toEqual(['Scenes', 'Notes', 'Script', 'Inspector']);
  await expect(page.locator('.notes-body')).toContainText('Buy a kettle');

  const handle = (await page.locator('.handle.row').last().boundingBox())!;
  const before = (await page.getByRole('region', { name: 'Inspector' }).boundingBox())!.width;
  await page.mouse.move(handle.x, handle.y + 200);
  await page.mouse.down();
  await page.mouse.move(handle.x - 60, handle.y + 200, { steps: 4 });
  await page.mouse.up();
  const inspectorWidth = async () => (await page.getByRole('region', { name: 'Inspector' }).boundingBox())!.width;
  await expect.poll(async () => Math.round((await inspectorWidth()) - before)).toBe(60);

  await page.getByRole('button', { name: 'Fold Inspector' }).click();
  await expect.poll(async () => (await page.locator('.strip').boundingBox())!.width).toBe(26);

  await page.getByRole('button', { name: /Writing/ }).click();
  await page.getByRole('menuitem', { name: 'Save Workspace…' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Mine');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: /^Mine/ }).click();
  await page.getByRole('menuitem', { name: 'Review' }).click();
  await expect.poll(() => layout(opened)).toEqual(['Script', 'Formatting+Revisions', 'Notes+Inspector']);
  await page.getByRole('button', { name: /^Review/ }).click();
  await page.getByRole('menuitem', { name: 'Mine' }).click();
  await expect.poll(() => layout(opened)).toEqual(['Scenes', 'Notes', 'Script', 'Inspector']);

  await page.waitForTimeout(300);
  await stopSuddenly(opened);
  const again = await openFile(path, folder);
  await expect.poll(() => layout(again)).toEqual(['Scenes', 'Notes', 'Script', 'Inspector']);
});

test('closes and reopens panels, and Focus leaves only the script', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await page.getByRole('button', { name: 'Close Scenes' }).click();
  await expect.poll(() => layout(opened)).toEqual(['Script', 'Inspector+Notes']);
  await page.getByRole('tab', { name: 'View', exact: true }).click();
  await page.getByRole('button', { name: 'Scenes', exact: true }).click();
  await expect.poll(() => layout(opened)).toEqual(['Scenes', 'Script', 'Inspector+Notes']);

  await page.getByRole('button', { name: 'Focus' }).click();
  await expect(page.locator('.dock-group')).toHaveCount(1);
  await expect(page.locator('.ribbon')).toHaveCount(0);
  await page.getByRole('button', { name: 'Leave Focus' }).click();
  await expect(page.locator('.dock-group')).toHaveCount(3);

  await page.getByRole('button', { name: 'Light Window' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});
