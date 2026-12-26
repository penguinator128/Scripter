import { expect } from '@playwright/test';
import { bigFilm } from '../helpers/big-film';
import { clickMenu, goToRowEnd, makeProject, press, savedScript, test } from '../helpers/app';
import { lineTexts } from '../helpers/script';

const words = ' She waits for the tide to turn, and it does.';

test('a film with 120 pages, 300 shots and 200 nodes keeps up with you', async ({ openFile }) => {
  const opened = await openFile(makeProject('Signal House', bigFilm()), { staysOnFilmPage: true });
  const { page } = opened;
  // On a busy computer this much script takes a moment to open.
  await page.locator('#start-writing').click({ timeout: 20_000 });
  await page.locator('.ProseMirror-focused').waitFor();
  await expect(page.locator('.status-bar')).toContainText(/of 12\d/);

  const line = page.locator('.ProseMirror p', { hasText: 'A long quiet.' }).nth(18);
  // It's two rows long.
  await line.click({ position: { x: 40, y: 6 } });
  await press(opened, 'ArrowDown');
  await goToRowEnd(opened);
  const start = Date.now();
  await page.keyboard.type(words);
  // This is only here to catch it getting much slower, because how long it takes depends on the computer.
  expect((Date.now() - start) / words.length).toBeLessThan(250);
  await expect(line).toContainText(words);

  // Everything's in every panel.
  await expect(page.locator('li[data-scene]')).toHaveCount(150);
  await clickMenu(opened, 'View > Panels > Shot List');
  await expect(page.locator('.shot-table tbody tr')).toHaveCount(300);
  await clickMenu(opened, 'View > Panels > Storyboard');
  await expect(page.locator('.story-card')).toHaveCount(300);
  await clickMenu(opened, 'View > Panels > Node Board');
  await expect(page.locator('.board-node')).toHaveCount(200);
  await expect.poll(async () => lineTexts(await savedScript(opened)).filter(([, text]) => text.endsWith(words)).length).toBe(1);
});
