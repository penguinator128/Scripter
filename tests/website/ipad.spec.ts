import { expect, type Locator } from '@playwright/test';
import type { Board } from '../../src/shared/script/board';
import { shotsIn } from '../../src/shared/script/shots';
import { clickMenu, makeProject, savedScript, savedSettings, startWriting, test } from '../helpers/app';
import { withNote } from '../helpers/notes';
import { script, type TestLine } from '../helpers/script';
import { longPress, moveFingers, showKeyboard, touchScreens } from '../helpers/touch';

const lines: TestLine[] = [
  ['scene', 'EXT. ORCHARD - DAY'], ['shot', 'WS ROWS OF APPLE TREES'], ['action', 'A ladder leans on the tallest tree. IVO climbs it with a basket.'],
  ['character', 'IVO'], ['dialogue', 'They’re always better at the top.'],
  ['scene', 'INT. KITCHEN - NIGHT'], ['action', 'Apples on every surface.'],
];
const film = () => makeProject('Orchard', withNote(script(lines), 'A ladder', { text: 'Safe one from the theatre?' }));
const box = async (thing: Locator) => (await thing.boundingBox())!;
const middle = async (thing: Locator) => {
  const { x, y, width, height } = await box(thing);
  return [x + width / 2, y + height / 2] as const;
};

test('an iPad has the whole app, with everything big enough to press', async ({ openFile }) => {
  const { page } = await openFile(film(), { screen: 'iPad' });
  await expect(page.locator('.menu-bar')).toBeVisible();
  await expect(page.locator('.tool-row')).toBeVisible();
  const tooSmall = () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('#root button, #root select')]
        .filter((element) => element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !element.closest('.page, .title-sheet'))
        .map((element) => ({ name: element.getAttribute('aria-label') ?? element.textContent, ...element.getBoundingClientRect().toJSON() } as { name: string; width: number; height: number }))
        // Links in the middle of words, dots and swatches are smaller, with space round them.
        .filter(({ width, height }) => width > 0 && (height < 28 || width < 28))
        .map(({ name, width, height }) => `${name} ${Math.round(width)}×${Math.round(height)}`),
    );
  expect(await tooSmall()).toEqual([]);
  await page.getByRole('button', { name: 'Film Page' }).tap();
  expect(await tooSmall()).toEqual([]);
});

test('panels fold away on an iPad when there isn’t room for them, and what you’ve written always fits', async ({ openFile }) => {
  const opened = await openFile(film(), { screen: 'iPad upright' });
  const { page } = opened;
  const fits = async (what: string) => {
    const [inside, desk] = [await box(page.locator(what).first()), await box(page.locator('.desk'))];
    return inside.x >= desk.x && inside.x + inside.width <= desk.x + desk.width + 1;
  };
  const open = page.locator('.dock-group:not(.strip) .panel-body:not([hidden], .script-body)');
  // The script has the screen to itself, and the panels beside it are a tap away.
  await expect(open).toHaveCount(0);
  await expect.poll(() => fits('.page')).toBe(true);
  await page.getByRole('tab', { name: 'Scenes' }).tap();
  await expect(page.locator('.scene')).toHaveCount(2);
  await clickMenu(opened, 'View > Panels > Notes');
  await expect(page.locator('.notes-body')).toBeVisible();
  await expect.poll(() => fits('.ProseMirror')).toBe(true);
  // Turned on its side there's room for more.
  await page.setViewportSize(touchScreens.iPad);
  await expect(page.locator('.notes-body')).toBeVisible();
  await expect.poll(() => fits('.ProseMirror')).toBe(true);
});

test('a keyboard attached to an iPad has the same shortcuts', async ({ openFile }) => {
  const opened = await openFile(film(), { screen: 'iPad', isApple: true });
  const { page } = opened;
  await page.locator('.line', { hasText: 'Apples on every surface.' }).tap();
  await expect(page.locator('.ProseMirror')).toBeFocused();
  // An iPad says it's a Mac, so these are ⌘.
  await page.keyboard.press('End');
  await page.keyboard.type(' Pie.');
  await page.keyboard.press('Meta+z');
  await expect(page.locator('.line', { hasText: 'Apples on every surface.' })).toHaveText('Apples on every surface.');
  await page.keyboard.press('Meta+f');
  await expect(page.getByRole('search').getByLabel('Find', { exact: true })).toBeFocused();
  await page.keyboard.type('apple');
  await expect(page.getByRole('search')).toContainText('2 matches');
});

/** Draws a line the way a Pencil does, pressing harder as it goes. */
const draw = (pad: Locator, from: readonly [number, number], to: readonly [number, number], how: { pointerType: 'pen' | 'touch'; pointerId: number }) =>
  pad.evaluate(
    (canvas, { from, to, how }) => {
      const send = (kind: string, part: number) =>
        canvas.dispatchEvent(
          new PointerEvent(kind, {
            bubbles: true, cancelable: true, isPrimary: true, ...how, button: kind === 'pointermove' ? -1 : 0, buttons: kind === 'pointerup' ? 0 : 1,
            clientX: from[0] + (to[0] - from[0]) * part, clientY: from[1] + (to[1] - from[1]) * part, pressure: how.pointerType === 'pen' ? 0.1 + part * 0.9 : 0,
          }),
        );
      send('pointerdown', 0);
      for (let part = 0.1; part < 1; part += 0.1) send('pointermove', part);
      send('pointerup', 1);
    },
    { from, to, how },
  );
/** How many dark dots are in some part of the drawing, from 0 to 1 each way. */
const inkIn = (pad: Locator, left: number, top: number, right: number, bottom: number) =>
  pad.evaluate(
    (canvas: HTMLCanvasElement, [left, top, right, bottom]) => {
      const { width, height } = canvas;
      const [x, y] = [Math.round(left! * width), Math.round(top! * height)];
      const { data } = canvas.getContext('2d')!.getImageData(x, y, Math.round(right! * width) - x, Math.round(bottom! * height) - y);
      let dark = 0;
      for (let at = 0; at < data.length; at += 4) if (data[at]! < 128) dark++;
      return dark;
    },
    [left, top, right, bottom],
  );

test('an Apple Pencil draws sketches, thicker as you press harder, and your hand can rest on the screen', async ({ openFile }) => {
  const opened = await openFile(film(), { screen: 'iPad', isApple: true });
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Storyboard');
  await page.getByRole('button', { name: 'Sketch shot 1' }).tap();
  const dialog = page.getByRole('dialog', { name: 'Sketch for Shot 1' });
  const pad = dialog.locator('canvas');
  const { x, y, width, height } = await box(pad);
  const at = (across: number, down: number) => [x + width * across, y + height * down] as const;

  await draw(pad, at(0.1, 0.5), at(0.9, 0.5), { pointerType: 'pen', pointerId: 70 });
  const [light, heavy] = [await inkIn(pad, 0.1, 0, 0.3, 1), await inkIn(pad, 0.7, 0, 0.9, 1)];
  expect(light).toBeGreaterThan(0);
  expect(heavy).toBeGreaterThan(light * 1.5);

  // A hand on the glass isn't a line, once there's a Pencil.
  await draw(pad, at(0.1, 0.9), at(0.9, 0.9), { pointerType: 'touch', pointerId: 80 });
  expect(await inkIn(pad, 0, 0.8, 1, 1)).toBe(0);
  await dialog.getByRole('button', { name: 'Undo' }).tap();
  expect(await inkIn(pad, 0, 0, 1, 1)).toBe(0);
  await dialog.getByRole('button', { name: 'Redo' }).tap();
  await dialog.getByRole('button', { name: 'Done' }).tap();
  await expect.poll(async () => shotsIn(await savedScript(opened))[0]!.cells.frame).toMatch(/\.png$/);
});

test('a hand that lands just before the Pencil doesn’t leave a mark', async ({ openFile }) => {
  const opened = await openFile(film(), { screen: 'iPad' });
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Storyboard');
  await page.getByRole('button', { name: 'Sketch shot 1' }).tap();
  const pad = page.getByRole('dialog').locator('canvas');
  const { x, y, width, height } = await box(pad);
  await pad.evaluate((canvas, [x, y, width, height]) => {
    const send = (kind: string, pointerType: string, pointerId: number, across: number, down: number) =>
      canvas.dispatchEvent(new PointerEvent(kind, {
        bubbles: true, cancelable: true, isPrimary: true, pointerType, pointerId, pressure: 0.5,
        button: kind === 'pointermove' ? -1 : 0, clientX: x! + width! * across, clientY: y! + height! * down,
      }));
    const [hand, pen] = [80, 70];
    send('pointerdown', 'touch', hand, 0.8, 0.9);
    send('pointermove', 'touch', hand, 0.85, 0.9);
    send('pointerdown', 'pen', pen, 0.1, 0.2);
    send('pointermove', 'touch', hand, 0.9, 0.9);
    send('pointermove', 'pen', pen, 0.6, 0.2);
    send('pointerup', 'touch', hand, 0.9, 0.9);
    send('pointerup', 'pen', pen, 0.6, 0.2);
  }, [x, y, width, height]);
  expect(await inkIn(pad, 0, 0, 1, 0.5)).toBeGreaterThan(0);
  expect(await inkIn(pad, 0, 0.6, 1, 1)).toBe(0);
});

test('the page is the right size from the moment it opens', async ({ openFile }) => {
  for (const screen of ['iPad', 'iPad upright', 'phone'] as const) {
    const opened = await openFile(film(), { screen, staysOnFilmPage: true });
    const sizes = await opened.page.evaluateHandle(() => {
      const seen = new Set<number>();
      const look = () => {
        const paper = document.querySelector('.desk .page');
        if (paper) seen.add(Math.round(paper.getBoundingClientRect().width));
        requestAnimationFrame(look);
      };
      look();
      return seen;
    });
    await startWriting(opened);
    await expect.poll(() => sizes.evaluate(({ size }) => size)).toBeGreaterThan(0);
    await opened.page.waitForTimeout(300);
    expect(await sizes.evaluate((seen) => [...seen]), screen).toHaveLength(1);
  }
});

test('two fingers zoom the page and the board, and one finger moves the board', async ({ openFile }) => {
  const opened = await openFile(film(), { screen: 'iPad' });
  const { page } = opened;
  const paper = page.locator('.page').first();
  const before = await box(paper);
  const [x, y] = await middle(page.locator('.desk'));
  await moveFingers(page.locator('.desk'), [[x - 60, y], [x + 60, y]], [[x - 90, y], [x + 90, y]]);
  await expect.poll(async () => (await box(paper)).width / before.width).toBeCloseTo(1.5, 1);
  await expect.poll(async () => (await savedSettings(opened)).zoom).toBeCloseTo(1.5, 1);

  await clickMenu(opened, 'View > Panels > Node Board');
  const board = page.getByRole('application');
  await expect(page.locator('.board-node')).toHaveCount(2);
  const node = page.getByRole('group', { name: 'Scene: EXT. ORCHARD' });
  const [size, [left, top]] = [await box(node), await middle(board)];
  await moveFingers(board, [[left - 50, top + 150], [left + 50, top + 150]], [[left - 25, top + 150], [left + 25, top + 150]]);
  await expect.poll(async () => (await box(node)).width / size.width).toBeCloseTo(0.5, 1);
  const here = await box(node);
  await moveFingers(board, [[left, top + 150]], [[left + 60, top + 190]]);
  await expect.poll(async () => { const now = await box(node); return [Math.round(now.x - here.x), Math.round(now.y - here.y)]; }).toEqual([60, 40]);
  // Nothing on it has moved from its own place.
  expect((await savedScript(opened)).attrs.boards.flatMap(({ nodes }: Board) => nodes)).toEqual([]);
});

test('holding a finger down on an iPad opens the same menu as a right-click', async ({ openFile }) => {
  const opened = await openFile(film(), { screen: 'iPad', isApple: true });
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Notes');
  await longPress(page.locator('.sticky-list li').first());
  await expect(page.locator('.popup-menu')).toBeVisible();
  // Letting go didn't press anything, and a tap somewhere else closes it.
  await page.locator('.status-bar').tap();
  await expect(page.locator('.popup-menu')).toHaveCount(0);
});

test('the on-screen keyboard makes room for itself on an iPad', async ({ openFile }) => {
  const { page } = await openFile(film(), { screen: 'iPad' });
  await page.locator('.line', { hasText: 'Apples on every surface.' }).tap();
  await showKeyboard(page, 420);
  const [bar, line] = [await box(page.locator('.status-bar')), await box(page.locator('.line', { hasText: 'Apples on every surface.' }))];
  expect(Math.round(bar.y + bar.height)).toBe(820 - 420);
  expect(line.y + line.height).toBeLessThanOrEqual(bar.y);
  await showKeyboard(page, 0);
  const down = await box(page.locator('.status-bar'));
  expect(Math.round(down.y + down.height)).toBe(820);
});
