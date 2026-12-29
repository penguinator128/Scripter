import { expect, type Locator, type Page } from '@playwright/test';
import type { Board, BoardNode } from '../../src/shared/script/board';
import { clickMenu, linesOnPage, makeProject, press, savedScript, smallPicture, test } from '../helpers/app';
import { script } from '../helpers/script';

type Opened = Parameters<typeof clickMenu>[0];
type Point = { x: number; y: number };

const film = () => makeProject('Film', script([['scene', 'INT. ONE'], ['action', 'Rain.'], ['scene', 'EXT. TWO'], ['action', 'Sun.']]));
const boardsIn = async (opened: Opened) => (await savedScript(opened)).attrs.boards as Board[];
const middleOf = async (locator: Locator): Promise<Point> => {
  const { x, y, width, height } = (await locator.boundingBox())!;
  return { x: x + width / 2, y: y + height / 2 };
};
const drag = async (page: Page, points: Point[]) => {
  await page.mouse.move(points[0]!.x, points[0]!.y);
  await page.mouse.down();
  for (const { x, y } of points.slice(1)) await page.mouse.move(x, y, { steps: 4 });
  await page.mouse.up();
};

/** A new board with nothing on it, filling the window. The places on it in these tests are for one that's 500 high. */
async function blankBoard(opened: Opened, name = 'Ideas') {
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Node Board');
  await page.locator('.dock-group', { has: page.locator('.board') }).getByRole('button', { name: 'Fill the window' }).click();
  await page.getByRole('button', { name: 'New board' }).click();
  await page.getByLabel('Board name').fill(name);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
  const board = page.getByRole('application');
  const { x, y, height } = (await board.boundingBox())!;
  // On a small screen everything's drawn smaller, so it all fits.
  let zoom = 1;
  for (; height < 500 * zoom && zoom > 0.5; zoom /= 1.25) await page.getByRole('button', { name: 'Zoom out' }).click();
  return { page, board, at: (across: number, down: number): Point => ({ x: x + across * zoom, y: y + down * zoom }) };
}
const card = (page: Page, name: string) => page.getByRole('group', { name, exact: true });

test('adding several cards in a row, with a button or without leaving the keys', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page, at } = await blankBoard(opened);
  // What to start with gets out of the way once you've chosen, so you can click anywhere.
  const start = page.locator('.board-empty');
  await expect(start).toContainText('What would you like to start with?');
  await start.getByRole('button', { name: 'Idea' }).click();
  await expect(start).toHaveCount(0);

  // It stays on until you're done.
  await expect(page.getByRole('toolbar', { name: 'Add to the board' }).getByRole('button', { name: 'Idea' })).toHaveAttribute('aria-pressed', 'true');
  for (const [index, words] of ['A bell', 'A boat', 'A storm'].entries()) {
    const { x, y } = at(200, 100 + index * 120);
    await page.mouse.click(x, y);
    await page.keyboard.type(words);
  }
  await page.keyboard.press('Enter');
  await expect(page.locator('.board-node:not(.ghost)')).toHaveCount(3);
  await expect(page.getByText('as many times as you like')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.ghost')).toHaveCount(0);
  const { x, y } = at(700, 440);
  await page.mouse.click(x, y);
  await expect(page.locator('.board-node')).toHaveCount(3);

  // A shot, an idea, then a shot and an idea again, all joined up.
  await page.keyboard.press('s');
  await page.mouse.click(at(500, 100).x, at(500, 100).y);
  await page.keyboard.type('Wide on the harbour');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Why is nobody here?');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Close on the bell');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Idea text')).toBeFocused();
  await page.keyboard.type('It rings by itself');
  await page.keyboard.press('Tab');
  // Changing your mind about the last one leaves nothing behind.
  await expect(page.getByLabel('Shot text')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.board-node:not(.ghost)')).toHaveCount(7);
  await expect(page.locator('.board-links [data-link]')).toHaveCount(3);

  const board = async () => (await boardsIn(opened)).find(({ name }) => name === 'Ideas')!;
  await expect.poll(async () => (await board())?.links.length).toBe(3);
  const { nodes, links } = await board();
  const named = (id: string) => nodes.find((node: BoardNode) => node.id === id)!;
  expect(links.map(({ from, to }) => `${named(from).kind} ${named(to).kind}`)).toEqual(['shot idea', 'idea shot', 'shot idea']);
  // Nothing on a board has touched the script.
  expect(await linesOnPage(opened)).toHaveLength(4);
});

test('several connections can go into a card, and none of them run through another one', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page, at } = await blankBoard(opened);
  await page.keyboard.press('i');
  for (const [words, x, y] of [['Left', 140, 200], ['Middle', 440, 200], ['Right', 740, 200], ['Below', 140, 380]] as const) {
    await page.mouse.click(at(x, y).x, at(x, y).y);
    await page.keyboard.type(words);
    await page.keyboard.press('Enter');
  }
  await page.keyboard.press('Escape');
  const port = async (name: string) => middleOf(card(page, `Idea: ${name}`).locator('.port'));
  await drag(page, [await port('Left'), at(700, 80), await middleOf(card(page, 'Idea: Right'))]);
  await drag(page, [await port('Below'), at(700, 440), await middleOf(card(page, 'Idea: Right'))]);
  await drag(page, [await port('Left'), await middleOf(card(page, 'Idea: Below'))]);
  await expect(page.locator('.board-links [data-link]')).toHaveCount(3);

  // The line from Left to Right finds a way around Middle, and still does once that's been moved.
  const middle = card(page, 'Idea: Middle');
  const crosses = () =>
    page.evaluate(() => {
      const box = [...document.querySelectorAll('.board-node')].find((node) => node.textContent!.includes('Middle'))!.getBoundingClientRect();
      return [...document.querySelectorAll<SVGPathElement>('.link-reach')].filter((line) => {
        const matrix = line.getScreenCTM()!;
        return Array.from({ length: 200 }, (_one, index) => line.getPointAtLength((line.getTotalLength() * index) / 199).matrixTransform(matrix)).some(
          ({ x, y }) => x > box.left && x < box.right && y > box.top && y < box.bottom,
        );
      }).length;
    });
  expect(await crosses()).toBe(0);
  const from = await middleOf(middle);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 60, { steps: 6 });
  expect(await crosses()).toBe(0);
  await page.mouse.move(from.x + 40, from.y - 50, { steps: 6 });
  await page.mouse.up();
  expect(await crosses()).toBe(0);
});

test('areas you draw move what’s inside them, and can be reshaped', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page, at } = await blankBoard(opened);
  await page.keyboard.press('i');
  await page.mouse.click(at(300, 160).x, at(300, 160).y);
  await page.keyboard.type('Inside');
  await page.mouse.click(at(300, 420).x, at(300, 420).y);
  await page.keyboard.type('Outside');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');

  await page.keyboard.press('r');
  await drag(page, [at(160, 60), at(520, 260)]);
  await page.keyboard.type('Everything in the harbour');
  await page.keyboard.press('Enter');
  const area = card(page, 'Area: Everything in the harbour');
  await expect(area).toBeVisible();
  const [before, outside] = [await middleOf(card(page, 'Idea: Inside')), await middleOf(card(page, 'Idea: Outside'))];
  await drag(page, [await middleOf(area.locator('.frame-name')), at(540, 140)]);
  await expect.poll(async () => (await middleOf(card(page, 'Idea: Inside'))).x).toBeGreaterThan(before.x + 100);
  expect(await middleOf(card(page, 'Idea: Outside'))).toEqual(outside);

  // A corner changes its size. A hand-drawn loop turns into a clean shape.
  const { width } = (await area.boundingBox())!;
  const corner = await middleOf(page.locator('.frame-size.se'));
  await drag(page, [corner, { x: corner.x + 100, y: corner.y + 40 }]);
  await expect.poll(async () => (await area.boundingBox())!.width).toBeGreaterThan(width + 60);
  await page.keyboard.press('Escape');
  await page.keyboard.press('d');
  await drag(page, Array.from({ length: 25 }, (_one, index) => {
    const angle = (index / 24) * 2 * Math.PI;
    // A wobbly bean, bent in the middle.
    return at(280 + Math.cos(angle) * (170 + (index % 3) * 4), 380 + Math.sin(angle) * (50 + (index % 2) * 4) + Math.cos(2 * angle) * 35);
  }));
  await page.keyboard.type('Loose');
  await page.keyboard.press('Enter');
  const loose = card(page, 'Area: Loose');
  await expect(loose.locator('.area-edge')).toHaveAttribute('d', /C/);
  await page.getByRole('button', { name: 'Reshape' }).click();
  const points = page.locator('.area-point:not(.half)');
  const count = await points.count();
  expect(count).toBeGreaterThan(2);
  expect(count).toBeLessThan(13);
  const half = await middleOf(page.locator('.area-point.half').first());
  await drag(page, [half, { x: half.x + 30, y: half.y + 30 }]);
  await expect(points).toHaveCount(count + 1);
  await page.keyboard.press('Delete');
  await expect(points).toHaveCount(count);
  await expect.poll(async () => (await boardsIn(opened)).find(({ name }) => name === 'Ideas')?.frames.map(({ shape }) => shape)).toEqual(['rectangle', 'drawn']);
});

test('Tidy moves as little as it can, leaves areas and locked cards alone, and one Undo puts it back', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page, at } = await blankBoard(opened);
  await page.keyboard.press('i');
  // B is partly on top of A, and D on top of C. E is out of everything's way.
  for (const [words, x, y] of [['A', 200, 100], ['B', 310, 160], ['C', 200, 340], ['D', 310, 400], ['E', 800, 100]] as const) {
    await page.mouse.click(at(x, y).x, at(x, y).y);
    await page.keyboard.type(words);
    await page.keyboard.press('Enter');
  }
  await page.keyboard.press('Escape');
  await page.keyboard.press('r');
  await drag(page, [at(80, 280), at(460, 470)]);
  await page.keyboard.type('On purpose');
  await page.keyboard.press('Enter');
  await drag(page, [await middleOf(card(page, 'Idea: B').locator('.port')), await middleOf(card(page, 'Idea: E'))]);
  await card(page, 'Idea: A').click({ position: { x: 30, y: 30 } });
  await page.getByRole('button', { name: 'Lock in place' }).click();

  const places = () => Promise.all(['A', 'B', 'C', 'D', 'E'].map((name) => middleOf(card(page, `Idea: ${name}`))));
  const before = await places();
  await page.getByRole('button', { name: 'Tidy', exact: true }).click();
  const notice = page.locator('.notice');
  await expect(notice).toContainText('Moved 1 card a little.');
  const after = await places();
  expect(after[1]).not.toEqual(before[1]);
  expect(Math.hypot(after[1]!.x - before[1]!.x, after[1]!.y - before[1]!.y)).toBeLessThan(120);
  expect(after.toSpliced(1, 1)).toEqual(before.toSpliced(1, 1));
  await notice.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(places).toEqual(before);
});

test('any card can have a picture, and several pictures can go on at once', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page, at } = await blankBoard(opened);
  const [sea, sky] = await Promise.all([smallPicture(opened, 'sea.png'), smallPicture(opened, 'sky.png')]);
  const choose = async (act: Promise<void>, pictures: (typeof sea)[]) => {
    const chooser = page.waitForEvent('filechooser');
    await act;
    await (await chooser).setFiles(pictures);
  };
  await page.keyboard.press('i');
  await page.mouse.click(at(300, 300).x, at(300, 300).y);
  await page.keyboard.type('The colour of the water');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  const idea = card(page, 'Idea: The colour of the water');
  await idea.click({ button: 'right' });
  await choose(page.getByRole('menuitem', { name: 'Add a Picture…' }).click(), [sea]);
  await expect(idea.locator('img')).toBeVisible();
  await page.keyboard.press('Escape');
  await choose(page.getByRole('toolbar', { name: 'Add to the board' }).getByRole('button', { name: 'Picture' }).click(), [sea, sky]);
  await expect(page.locator('.image-node img')).toHaveCount(2);
  await press(opened, 'Mod+Z');
  await expect(page.locator('.image-node')).toHaveCount(0);
  await expect(idea.locator('img')).toBeVisible();
});
