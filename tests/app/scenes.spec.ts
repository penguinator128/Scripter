import { expect } from '@playwright/test';
import { makeProject, test } from '../helpers/app';
import { script } from '../helpers/script';

test('tags scenes, filters by them, and tracks who appears where', async ({ openFile }) => {
  const { page } = await openFile(
    makeProject('Tags', script([
      ['scene', 'INT. HALL - DAY'], ['voiceover', 'SAM'], ['dialogue', 'Hello.'],
      ['scene', 'EXT. PARK - DAY'], ['action', 'Sam runs.'],
    ])),
  );
  const items = page.locator('.scene');
  await expect(items.nth(0)).toContainText('Page 1');
  await expect(items.nth(0)).toContainText('VO');
  await items.nth(1).getByRole('button').first().click();
  await page.getByLabel('Add a tag').fill('Stunt');
  await page.getByLabel('Add a tag').press('Enter');
  await expect(items.nth(1)).toContainText('Stunt');
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.getByLabel('Filter by tag').selectOption('Stunt');
  await expect(items).toHaveCount(1);
  await expect(items).toContainText('PARK');
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(items).toHaveCount(2);

  await page.getByRole('tab', { name: 'Review', exact: true }).click();
  await page.getByRole('button', { name: 'Tracker', exact: true }).click();
  const sam = page.locator('.tracker-list li', { hasText: 'SAM' });
  await expect(sam).toContainText('1 scene, 1 speech');
  await sam.getByRole('button', { name: 'Scene 2' }).click();
  await expect(page.locator('.status-bar')).toContainText('Scene 2');
});
