import { expect } from '@playwright/test';
import { clickMenu, linesOnPage, makeProject, newFolder, type OpenApp, press, savedSettings, stopSuddenly, test } from '../helpers/app';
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
  const opened = await openFile(path, { folder });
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

  const inspectorWidth = async () => (await page.getByRole('region', { name: 'Inspector' }).boundingBox())!.width;
  // Straight after a drop, Safari's engine can miss the next press, so this tries again.
  await expect(async () => {
    const handle = (await page.locator('.handle.row').last().boundingBox())!;
    const before = await inspectorWidth();
    await page.mouse.move(handle.x, handle.y + 200);
    await page.mouse.down();
    await page.mouse.move(handle.x - 60, handle.y + 200, { steps: 4 });
    await page.mouse.up();
    expect(Math.round((await inspectorWidth()) - before)).toBe(60);
  }).toPass();

  await page.getByRole('button', { name: 'Fold Inspector' }).click();
  await expect.poll(async () => (await page.locator('.strip').boundingBox())!.width).toBe(26);

  await page.getByRole('button', { name: /Writing/ }).click();
  await page.getByRole('menuitem', { name: 'Save Workspace…' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Mine');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: /^Mine/ }).click();
  await page.getByRole('menuitemradio', { name: 'Review' }).click();
  await expect.poll(() => layout(opened)).toEqual(['Script', 'Checks+Revisions', 'Notes+Inspector']);
  await page.getByRole('button', { name: /^Review/ }).click();
  await page.getByRole('menuitemradio', { name: 'Mine' }).click();
  await expect.poll(() => layout(opened)).toEqual(['Scenes', 'Notes', 'Script', 'Inspector']);

  await expect.poll(async () => (await savedSettings(opened)).workspace).toBe('Mine');
  await stopSuddenly(opened);
  const again = await openFile(path, { folder });
  await expect.poll(() => layout(again)).toEqual(['Scenes', 'Notes', 'Script', 'Inspector']);
});

test('closes and reopens panels, and Focus leaves only the script', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await page.getByRole('button', { name: 'Close Scenes' }).click();
  await expect.poll(() => layout(opened)).toEqual(['Script', 'Inspector+Notes']);
  await clickMenu(opened, 'View > Panels > Scenes');
  await expect.poll(() => layout(opened)).toEqual(['Scenes', 'Script', 'Inspector+Notes']);

  await page.getByRole('button', { name: 'Focus' }).click();
  await expect(page.locator('.dock-group')).toHaveCount(1);
  await expect(page.locator('.top-bar')).toHaveCount(0);
  await page.getByRole('button', { name: 'Leave Focus' }).click();
  await expect(page.locator('.dock-group')).toHaveCount(3);

  await clickMenu(opened, 'View > Light Window');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('drags icons along the top bar, in from the list of tools, and out again', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  const tools = () => page.locator('.tool-slot').evaluateAll((all) => all.map((slot) => (slot as HTMLElement).dataset.tool!));
  const middle = async (selector: string) => {
    const { x, y, width, height } = (await page.locator(selector).first().boundingBox())!;
    return { x: x + width / 2, y: y + height / 2, left: x + 2 };
  };
  const drag = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
    await page.mouse.move(to.x, to.y, { steps: 4 });
  };

  const undo = await middle('[data-tool=undo]');
  await drag(await middle('[data-tool=cleanup]'), { x: undo.left, y: undo.y });
  await expect(page.locator('.drop-line')).toBeVisible();
  await page.mouse.up();
  expect((await tools()).slice(0, 3)).toEqual(['cleanup', 'undo', 'redo']);
  // Letting go doesn't press the button as well.
  await expect(page.getByRole('dialog', { name: 'Cleanup' })).toHaveCount(0);

  await page.getByRole('button', { name: 'All Tools' }).click();
  const list = page.getByRole('dialog', { name: 'All Tools' });
  await list.getByLabel('Search tools').fill('typewriter');
  await drag(await middle('.tool-groups li .use'), { x: undo.left, y: undo.y });
  await page.mouse.up();
  expect((await tools()).slice(0, 3)).toEqual(['typewriter', 'cleanup', 'undo']);

  // Off the bar while the list is open takes it out. Otherwise it stays where it was.
  await drag(await middle('[data-tool=typewriter]'), { x: 500, y: 500 });
  await page.mouse.up();
  expect((await tools()).slice(0, 2)).toEqual(['cleanup', 'undo']);
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await drag(await middle('[data-tool=cleanup]'), { x: 500, y: 500 });
  await page.mouse.up();
  expect((await tools()).slice(0, 2)).toEqual(['cleanup', 'undo']);
});

test('two things to read can be resized by the line between them', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Revisions');
  await page.getByRole('button', { name: 'Start a Blue Revision' }).click();
  await clickMenu(opened, 'File > Side by Side…');
  const dialog = page.getByRole('dialog', { name: 'Side by Side' });
  await dialog.getByLabel('Left').selectOption('First Draft');
  await dialog.getByLabel('Right').selectOption('First Draft');
  await dialog.getByRole('button', { name: 'Open Side by Side' }).click();
  const widths = () => page.locator('.beside > section').evaluateAll((sides) => sides.map((side) => Math.round(side.getBoundingClientRect().width)));
  const [left, right] = (await widths()) as [number, number];
  expect(Math.abs(left - right)).toBeLessThan(3);
  const line = (await page.locator('.side-handle').boundingBox())!;
  await page.mouse.move(line.x, line.y + 200);
  await page.mouse.down();
  await page.mouse.move(line.x - 60, line.y + 200, { steps: 3 });
  await page.mouse.move(line.x - 120, line.y + 200, { steps: 3 });
  await page.mouse.up();
  await expect.poll(async () => Math.abs((await widths())[0]! - (left - 120))).toBeLessThan(4);
  await page.locator('.side-handle').dblclick({ position: { x: 0, y: 100 } });
  await expect.poll(async () => Math.abs((await widths())[0]! - left)).toBeLessThan(3);
});

test('dragging a scene moves the real script, and Undo puts it back', async ({ openFile }) => {
  const opened = await openFile(
    makeProject('Film', script([
      ['scene', 'INT. ONE - DAY'], ['action', 'First.'],
      ['scene', 'INT. TWO - DAY'], ['character', 'SAM'], ['dialogue', 'Second.'],
      ['scene', 'INT. THREE - NIGHT'], ['action', 'Third.'],
    ])),
  );
  const { page } = opened;
  const headings = () => page.locator('.scene .heading').allTextContents();
  const original = await linesOnPage(opened);

  await page.locator('.scene').nth(2).dragTo(page.locator('.scene').nth(0), { targetPosition: { x: 60, y: 4 } });
  await expect.poll(headings).toEqual(['INT. THREE - NIGHT', 'INT. ONE - DAY', 'INT. TWO - DAY']);
  expect((await linesOnPage(opened)).slice(0, 3)).toEqual(['INT. THREE - NIGHT', 'Third.', 'INT. ONE - DAY']);

  await press(opened, 'Mod+Z');
  expect(await linesOnPage(opened)).toEqual(original);

  await page.locator('.scene').nth(0).click();
  await press(opened, 'Mod+Alt+ArrowDown');
  await expect.poll(headings).toEqual(['INT. TWO - DAY', 'INT. ONE - DAY', 'INT. THREE - NIGHT']);
});
