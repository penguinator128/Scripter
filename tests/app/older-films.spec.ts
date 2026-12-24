import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { picturesIn } from '../../src/shared/film/parts';
import { settingsOf } from '../../src/shared/script/schema';
import { clickMenu, goToRowEnd, linesOnPage, newFolder, press, readProject, savedScript, test } from '../helpers/app';

/** A copy, because opening and saving one turns it into the newest kind of project. */
function madeIn(version: string): string {
  const path = join(newFolder(), 'The Paper Boat.scripter');
  copyFileSync(`tests/files/made-in-${version}.scripter`, path);
  return path;
}

for (const version of ['0.1', '0.2']) {
  test(`a project from ${version} opens, keeps everything, and saves as the new kind`, async ({ openFile }) => {
    const path = madeIn(version);
    const before = readProject(path);
    const opened = await openFile(path);
    const { page } = opened;
    const lines = await linesOnPage(opened);
    expect(lines).toHaveLength(version === '0.1' ? 16 : 21);
    await expect(page.locator('.omitted')).toHaveCount(1);
    await expect(page.locator('.scene').first()).toContainText('Ines finds the boat.');
    await expect(page.locator('.title-sheet')).toBeVisible();

    if (version === '0.2') {
      // Its pictures are on the title page, in the shot list and on the board.
      await expect(page.locator('.title-sheet image')).toHaveAttribute('href', /^blob:/);
      await clickMenu(opened, 'View > Panels > Shot List');
      await clickMenu(opened, 'View > Panels > Node Board');
      // The four that were put there, and one for each of the other two scenes.
      await expect(page.locator('.board-node')).toHaveCount(6);
      const sizes = () => page.locator('.board-node img').evaluateAll((all) => all.map((one) => (one as HTMLImageElement).naturalWidth));
      // One's a card of its own, and the other's on the card for its shot.
      await expect.poll(sizes).toEqual([4, 4]);
      await expect(page.getByText('What if it sinks?')).toBeVisible();
    }

    await page.locator('.line').nth(1).click();
    await goToRowEnd(opened);
    await page.keyboard.type('!');
    await expect(page.locator('.save-state')).toContainText(/^Saved at/);
    const after = await savedScript(opened);
    expect(after.attrs).toEqual({ ...before.attrs, ...picturesOf(after) });
    expect(after.childCount).toBe(before.childCount);
    expect(settingsOf(after).titlePage.title).toBe('The Paper Boat');
    if (version === '0.2') {
      expect(picturesIn(JSON.stringify(after.attrs))).toHaveLength(1);
    }
    await press(opened, 'Mod+Z');
    expect(await linesOnPage(opened)).toEqual(lines);
  });
}

/** Each time an old file is read its pictures get new names, so those are left out when comparing. */
function picturesOf(doc: ReturnType<typeof readProject>) {
  const { titlePage, boards, shotList } = settingsOf(doc);
  return { titlePage, boards, shotList };
}
