import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { picturesIn } from '../../src/shared/film/parts';
import { settingsOf } from '../../src/shared/script/schema';
import { clickMenu, goToRowEnd, linesOnPage, newFolder, press, readProject, savedScript, test } from '../helpers/app';

/** A copy, because opening and saving one turns it into the newest kind of project. */
function madeIn(version: string, title = 'The Paper Boat'): string {
  const path = join(newFolder(), `${title}.scripter`);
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

// This one was made with the desktop app, a step at a time, so the website has to show the same film.
test('a film from 0.3 opens with everything in it, just as it was left', async ({ openFile }) => {
  const path = madeIn('0.3', 'The Last Tram Home');
  const before = readProject(path);
  const opened = await openFile(path);
  const { page } = opened;
  await expect(page.locator('.script-body .tagged')).toHaveText(['brass bell', 'paper lantern']);
  await expect(page.locator('.script-body .linked')).toHaveText(['You look like you’ve seen a ghost.']);
  await expect(page.locator('.tone-note')).toHaveText(['(softer, almost to herself)']);
  await expect(page.locator('.shot-mark')).toHaveCount(3);
  await expect(page.locator('.sticky')).toHaveCount(2);
  const { items, watermark, revisions } = settingsOf(before);
  expect(items.map(({ name, category }) => [name, category])).toEqual([['brass bell', 'props'], ['paper lantern', 'props']]);
  expect(watermark?.lines.map(({ text }) => text)).toEqual(['PAPER LANTERN', 'PICTURES']);
  expect(revisions.map(({ name }) => name)).toEqual(['Blue Revision', 'Goldenrod Revision']);

  await clickMenu(opened, 'View > Panels > Storyboard');
  await expect(page.locator('.story-card')).toHaveCount(3);
  const sketches = () => page.locator('.story-card img').evaluateAll((all) => all.map((one) => (one as HTMLImageElement).naturalWidth > 0));
  await expect.poll(sketches).toEqual([true]);
  await clickMenu(opened, 'View > Panels > Node Board');
  await expect(page.getByRole('tablist', { name: 'Boards' }).getByRole('tab', { selected: true })).toHaveText('Where it goes');
  await expect(page.locator('.board-node')).toHaveCount(5);
  await clickMenu(opened, 'View > Panels > Revisions');
  await page.getByRole('button', { name: 'Compare with Blue Revision' }).click();
  await expect(page.getByRole('region', { name: 'Compare Changes' })).toContainText('+1 line added');

  // Looking round changes nothing, and neither does something you've undone.
  expect((await savedScript(opened)).toJSON()).toEqual(before.toJSON());
  await page.locator('.script-body .line', { hasText: 'Rows of sleeping trams' }).click({ position: { x: 20, y: 6 } });
  await goToRowEnd(opened);
  await page.keyboard.type('!');
  await expect.poll(async () => (await savedScript(opened)).textContent.includes('!')).toBe(true);
  expect((await savedScript(opened)).attrs).toEqual(before.attrs);
  await press(opened, 'Mod+Z');
  await expect.poll(async () => (await savedScript(opened)).textContent).toBe(before.textContent);
});

/** Each time an old file is read its pictures get new names, so those are left out when comparing. */
function picturesOf(doc: ReturnType<typeof readProject>) {
  const { titlePage, boards, shotList } = settingsOf(doc);
  return { titlePage, boards, shotList };
}
