import { expect, type Locator } from '@playwright/test';
import { settingsOf } from '../../src/shared/script/schema';
import { columnsIn, shotColours } from '../../src/shared/script/shot-list';
import { shotsIn } from '../../src/shared/script/shots';
import {
  clickMenu, goHome, goToRowEnd, linesOnPage, makeProject, newScript, type OpenApp, press, savedScript, test,
} from '../helpers/app';
import { script, type TestLine } from '../helpers/script';

const harbour: TestLine[] = [
  ['scene', 'EXT. HARBOUR - DAWN'], ['shot', 'WS THE EMPTY HARBOUR'], ['action', 'A bicycle leans on the ticket window.'],
  ['character', 'EDIE'], ['dialogue', 'It was here a minute ago.'],
  ['character', 'SOL'], ['dialogue', 'Things leave.'],
  ['scene', 'INT. FERRY - DAY'], ['shot', 'CU A DENTED THERMOS'], ['action', 'Tea steams.'],
  ['character', 'SOL'], ['dialogue', 'Is that yours?'],
];
const openHarbour = (openFile: (path: string) => Promise<OpenApp>) => openFile(makeProject('Harbour', script(harbour)));

const panel = ({ page }: OpenApp) => page.locator('.shots');
/** Shows the shot list, if it isn't already. */
async function showList(opened: OpenApp): Promise<Locator> {
  const list = panel(opened);
  if (!(await list.isVisible())) await clickMenu(opened, 'View > Panels > Shot List');
  await list.waitFor();
  return list;
}
const row = (opened: OpenApp, number: number) => panel(opened).locator('tr[data-shot]').nth(number - 1);
const line = ({ page }: OpenApp, text: string) => page.locator('.ProseMirror .line', { hasText: text }).first();
const shots = async (opened: OpenApp) => shotsIn(await savedScript(opened));
/** Picks something from the menu that's open, going into a smaller one first if there is one. */
async function choose({ page }: OpenApp, ...names: (string | RegExp)[]): Promise<void> {
  for (const name of names) {
    const words = typeof name === 'string' ? new RegExp(`^${name.replace(/[.()]/g, '\\$&')}›?$`) : name;
    await page.locator('.popup-menu').last().locator('[role^="menuitem"]', { hasText: words }).click();
  }
}

test('columns can be added, made, renamed, moved, removed and kept as a layout', async ({ openFile }) => {
  const opened = await openHarbour(openFile);
  const { page } = opened;
  const list = await showList(opened);
  await page.getByRole('button', { name: 'Fill the window with Shot List' }).click();
  const headings = list.locator('th .heading');
  const usual = ['Scene', 'Description', 'Size', 'Angle', 'Movement', 'Camera', 'Dialogue', 'Audio', 'Notes', 'Setup Time', 'Filming Time', 'Total Time'];
  await expect(headings).toHaveText(usual);

  // One of Scripter's, then one of your own with choices to pick from.
  const more = list.getByRole('button', { name: 'Add a column' });
  await more.click();
  await choose(opened, 'Lens');
  await expect(headings).toHaveText([...usual, 'Lens']);
  await more.click();
  await choose(opened, 'New Column…');
  const dialog = page.getByRole('dialog', { name: 'New Column' });
  await dialog.getByLabel('Name').fill('Tide');
  await dialog.getByLabel('What goes in it').selectOption('Drop-Down');
  await dialog.getByLabel('Choices, one on each line').fill('Low\nHigh\nlow');
  await dialog.getByRole('button', { name: 'Add Column' }).click();
  await list.getByLabel('Tide, shot 1').selectOption('High');
  await expect(list.getByLabel('Tide, shot 2').locator('option')).toHaveText(['', 'Low', 'High', 'Custom…']);

  // And one of every other kind.
  for (const [name, kind] of [['Permit', 'Tick Box'], ['Extras', 'Number'], ['Travel', 'Time'], ['Weather', 'Text'], ['Costume photo', 'Picture']] as const) {
    await more.click();
    await choose(opened, 'New Column…');
    await dialog.getByLabel('Name').fill(name);
    await dialog.getByLabel('What goes in it').selectOption(kind);
    await dialog.getByLabel('Name').press('Enter');
  }
  await list.getByLabel('Permit, shot 2').check();
  await list.getByLabel('Extras, shot 1').fill('12');
  await list.getByLabel('Travel, shot 1').fill('1 h 30');
  await list.getByLabel('Travel, shot 2').fill('45');
  await list.getByLabel('Weather, shot 1').fill('Overcast');
  await expect(list.locator('tfoot td').nth(usual.length + 4)).toHaveText('2 h 15 min');
  await list.getByLabel('Picture, Costume photo for shot 1').setInputFiles({
    name: 'coat.png', mimeType: 'image/png', buffer: Buffer.from(await smallPicture(opened), 'base64'),
  });
  await expect(list.getByRole('img', { name: 'Costume photo for shot 1' })).toBeVisible();

  await headings.getByText('Notes').click();
  await choose(opened, 'Rename…');
  await page.getByRole('dialog').getByLabel('Name').fill('To remember');
  await page.keyboard.press('Enter');
  await headings.getByText('To remember').click();
  await choose(opened, 'Move Left');
  await list.getByRole('button', { name: 'Remove the Audio column' }).click();
  await headings.getByText('Weather').click();
  await choose(opened, 'Delete Column and What’s in It');
  const mine = ['Scene', 'Description', 'Size', 'Angle', 'Movement', 'Camera', 'Dialogue', 'To remember', 'Setup Time', 'Filming Time', 'Total Time', 'Lens', 'Tide', 'Permit', 'Extras', 'Travel', 'Costume photo'];
  await expect(headings).toHaveText(mine);
  await page.locator('.notice').getByRole('button', { name: 'Undo' }).click();
  await expect(headings).toHaveText([...mine.slice(0, -1), 'Weather', 'Costume photo']);
  await expect(list.getByLabel('Weather, shot 1')).toHaveValue('Overcast');

  // A wider column, by dragging its edge.
  await list.locator('.shot-table').evaluate((table) => (table.scrollLeft = 0));
  const edge = (await list.locator('th', { hasText: 'Size' }).locator('.column-edge').boundingBox())!;
  const widthOf = async () => columnsIn(settingsOf(await savedScript(opened)).shotList.columns).find(({ key }) => key === 'size')!.width;
  await page.mouse.move(edge.x + edge.width / 2, edge.y + 5);
  await page.mouse.down();
  await page.mouse.move(edge.x + edge.width / 2 + 40, edge.y + 5, { steps: 4 });
  await page.mouse.up();
  await expect.poll(widthOf).toBeGreaterThan(100);

  // Kept as a layout, and used again in another film.
  await more.click();
  await choose(opened, 'Layouts', 'Save This Layout…');
  await page.getByRole('dialog').getByLabel('Name').fill('Harbour days');
  await page.keyboard.press('Enter');
  await more.click();
  await choose(opened, 'Layouts', 'Usual Columns');
  await expect(headings).toHaveText(usual);
  await more.click();
  await choose(opened, 'Tide');
  await expect(list.getByLabel('Tide, shot 1')).toHaveValue('High');
  await expect.poll(async () => columnsIn(settingsOf(await savedScript(opened)).shotList.columns).filter(({ isShown }) => isShown).map(({ name }) => name)).toEqual([...usual, 'Tide']);

  await goHome(opened);
  await newScript(opened);
  await (await showList(opened)).getByRole('button', { name: 'Add Shot' }).click();
  await more.click();
  await choose(opened, 'Layouts', 'Harbour days');
  await expect(headings).toHaveText([...mine.slice(0, -1), 'Weather', 'Costume photo']);
});

/** A small picture, made in the page. */
const smallPicture = ({ page }: OpenApp) =>
  page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 32, height: 18 });
    const pen = canvas.getContext('2d')!;
    pen.fillStyle = '#c33';
    pen.fillRect(0, 0, 32, 18);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });

test('every drop-down takes your own words, and offers them from then on', async ({ openFile }) => {
  const opened = await openHarbour(openFile);
  const { page } = opened;
  const list = await showList(opened);
  const write = async (box: Locator, words: string) => {
    await box.selectOption('Custom…');
    await page.keyboard.type(words);
    await page.keyboard.press('Enter');
  };
  await expect(list.getByLabel('Size, shot 1')).toHaveValue('WS');
  await write(list.getByLabel('Size, shot 1'), 'Tiny figure');
  await expect(list.getByLabel('Size, shot 1')).toHaveValue('Tiny figure');
  await list.getByLabel('Size, shot 2').selectOption('Tiny figure');
  await write(list.getByLabel('Camera, shot 1'), 'Old phone');
  // Escape leaves it how it was.
  await list.getByLabel('Angle, shot 1').selectOption('Custom…');
  await page.keyboard.type('Nothing');
  await page.keyboard.press('Escape');
  await expect(list.getByLabel('Angle, shot 1')).toHaveValue('');
  await expect.poll(async () => (await shots(opened)).map(({ edits }) => edits)).toEqual([{ size: 'Tiny figure', camera: 'Old phone' }, { size: 'Tiny figure' }]);

  // The same words are offered in the Inspector, and in every other film.
  await line(opened, 'THE EMPTY HARBOUR').click();
  const inspector = page.getByRole('region', { name: 'Shot 1', exact: true });
  await expect(inspector.getByLabel('Camera', { exact: true })).toHaveValue('Old phone');
  await goHome(opened);
  await newScript(opened);
  await showList(opened);
  await list.getByRole('button', { name: 'Add Shot' }).click();
  await list.getByLabel('Camera, shot 1').selectOption('Old phone');
  await expect(list.getByLabel('Size, shot 1').locator('option', { hasText: 'Tiny figure' })).toHaveCount(1);
});

test('shots can be added anywhere, moved, copied, locked, ticked off and deleted, and their times add up', async ({ openFile }) => {
  const opened = await openHarbour(openFile);
  const { page } = opened;
  const words = await linesOnPage(opened);
  await line(opened, 'Tea steams').click();
  const list = await showList(opened);
  const described = () => list.locator('tr[data-shot] [data-column="description"] textarea').evaluateAll((all) => all.map((one) => (one as HTMLTextAreaElement).value));

  // It starts beside the line you last clicked, ready to describe.
  await list.getByRole('button', { name: 'Add Shot' }).click();
  await expect(list.getByLabel('Description, shot 3')).toBeFocused();
  await page.keyboard.type('Steam');
  await expect(list.getByLabel('Scene, shot 3').locator('option:checked')).toHaveText('2. INT. FERRY - DAY');
  // Then above, below and between.
  await row(opened, 1).click({ button: 'right', position: { x: 12, y: 12 } });
  await choose(opened, 'Add a Shot Above');
  await page.keyboard.type('Gulls');
  await list.getByRole('button', { name: 'Add a shot after shot 2' }).click();
  await page.keyboard.type('Ropes');
  await expect.poll(described).toEqual(['Gulls', 'WS THE EMPTY HARBOUR', 'Ropes', 'CU A DENTED THERMOS', 'Steam']);

  await list.getByLabel('Setup Time, shot 1').fill('20 min');
  await list.getByLabel('Filming Time, shot 1').fill('1 h');
  await list.getByLabel('Filming Time, shot 5').fill('a while');
  await list.getByLabel('Filming Time, shot 4').fill('0:45');
  await expect(row(opened, 1).locator('[data-column="total"]')).toHaveText('1 h 20 min');
  await expect(row(opened, 5)).toContainText('Not added up');
  await expect(list.locator('tfoot')).toContainText('2 h 5 min');

  await list.getByRole('button', { name: 'Lock Numbers' }).click();
  await list.getByRole('button', { name: 'More for shot 5' }).click();
  await choose(opened, 'Duplicate');
  await expect(list.locator('.shot-number')).toHaveText(['1', '2', '3', '4', '5', '5A']);
  await list.getByRole('button', { name: 'More for shot 5A' }).click();
  await choose(opened, 'Move Up');
  await expect(list.locator('.shot-number')).toHaveText(['1', '2', '3', '4', '5A', '5']);
  await list.getByLabel('Shot 5A done').check();
  await expect(list).toContainText('1 of 6 shots done');
  await list.getByRole('button', { name: 'Lock Numbers' }).click();
  // Beside the same line, the script's own shot comes first.
  await list.getByRole('button', { name: 'Use Script Order' }).click();
  await expect.poll(described).toEqual(['WS THE EMPTY HARBOUR', 'Gulls', 'Ropes', 'CU A DENTED THERMOS', 'Steam', 'Steam']);

  await list.getByRole('button', { name: 'More for shot 2' }).click();
  await choose(opened, 'Delete Shot');
  await expect.poll(described).toEqual(['WS THE EMPTY HARBOUR', 'Ropes', 'CU A DENTED THERMOS', 'Steam', 'Steam']);
  await page.locator('.notice').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(described).toHaveLength(6);

  // Taking one that's written in the script off the list leaves your script alone.
  await list.getByRole('button', { name: 'More for shot 1' }).click();
  await choose(opened, 'Delete Shot');
  await expect.poll(described).toHaveLength(5);
  expect(await linesOnPage(opened)).toEqual(words);
  await list.getByRole('button', { name: 'Put Back 1 Removed Shot' }).click();
  await expect.poll(described).toHaveLength(6);

  // Choosing another scene moves a shot there.
  await list.getByLabel('Scene, shot 2').selectOption({ label: '2. INT. FERRY - DAY' });
  await expect.poll(async () => (await shots(opened)).map(({ cells }) => `${cells.description} / ${cells.scene}`)).toEqual([
    'WS THE EMPTY HARBOUR / 1 EXT. HARBOUR - DAWN', 'Ropes / 1 EXT. HARBOUR - DAWN', 'Gulls / 2 INT. FERRY - DAY',
    'CU A DENTED THERMOS / 2 INT. FERRY - DAY', 'Steam / 2 INT. FERRY - DAY', 'Steam / 2 INT. FERRY - DAY',
  ]);
});

test('dialogue linked to a shot shares its colour, and keeps up with the script', async ({ openFile }) => {
  const opened = await openHarbour(openFile);
  const { page } = opened;
  const words = await linesOnPage(opened);
  const linkTo = async (text: string, name: string | RegExp) => {
    await line(opened, text).click({ button: 'right' });
    await choose(opened, 'Link to Shot', name);
  };
  // Any words, whether or not somebody says them. The whole speech, unless you've selected part of it.
  await linkTo('It was here', /^1 · WS/);
  await expect(page.locator('.linked')).toHaveText(['It was here a minute ago.']);
  await linkTo('Things leave', 'New Shot');
  await expect(page.locator('.notice')).toContainText('Shot 2 is beside this line.');
  await page.locator('.notice').getByRole('button', { name: 'Fill It In' }).click();
  const list = panel(opened);
  await expect(list.getByLabel('Description, shot 2')).toBeFocused();
  await page.keyboard.type('Sol shrugs');
  await expect(row(opened, 1).locator('.shot-words')).toContainText('EDIE It was here a minute ago.');
  await expect(row(opened, 2).locator('.shot-words')).toContainText('SOL Things leave.');
  const colours = async () => (await shots(opened)).map(({ colour }) => colour);
  await expect.poll(async () => new Set(await colours()).size).toBe(3);
  expect(Object.values(shotColours)).toEqual(expect.arrayContaining(await colours()));

  // Editing the script changes the shot list.
  await line(opened, 'Things leave').click();
  await goToRowEnd(opened);
  await page.keyboard.type(' All the time.');
  await expect(row(opened, 2).locator('.shot-words')).toContainText('SOL Things leave. All the time.');

  // One line in two shots, and one shot with two lines, from the list's own Dialogue box.
  await list.getByRole('button', { name: 'Link dialogue to shot 1' }).click();
  await choose(opened, 'SOL: Things leave. All the time.');
  await expect(row(opened, 1).locator('.shot-words p')).toHaveCount(2);
  await expect(row(opened, 2).locator('.shot-words p')).toHaveCount(1);
  await expect.poll(async () => (await shots(opened)).map(({ words }) => words.map(({ speaker, text }) => `${speaker}: ${text}`))).toEqual([
    ['EDIE: It was here a minute ago.', 'SOL: Things leave. All the time.'], ['SOL: Things leave. All the time.'], [],
  ]);
  await row(opened, 1).getByRole('button', { name: 'EDIE It was here a minute ago.' }).click();
  await expect(page.locator('.current-line')).toHaveText('It was here a minute ago.');
  await row(opened, 1).getByRole('button', { name: 'Unlink “It was here a minute ago.” from shot 1' }).click();
  await expect(row(opened, 1).locator('.shot-words p')).toHaveCount(1);
  expect(await linesOnPage(opened)).toEqual(words.map((one) => (one === 'Things leave.' ? 'Things leave. All the time.' : one)));

  // The shortcut does the same, and does nothing where nobody's speaking or writing.
  await line(opened, 'Is that yours').click();
  await press(opened, 'Mod+Alt+K');
  await expect(page.getByRole('menu', { name: 'Link to Shot' })).toContainText('“Is that yours?”');
  await page.keyboard.press('Escape');
});

test('the storyboard has a card for each shot, with a sketch you can undo and a frame of any shape', async ({ openFile }) => {
  const opened = await openHarbour(openFile);
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Storyboard');
  await page.getByRole('button', { name: 'Fill the window with Storyboard' }).click();
  const board = page.locator('.storyboard');
  await expect(board.locator('h4')).toHaveText(['1. EXT. HARBOUR - DAWN', '2. INT. FERRY - DAY']);
  await expect(board.locator('.story-card')).toHaveCount(2);

  await board.getByRole('button', { name: 'Sketch shot 1' }).click();
  const pad = page.getByRole('dialog', { name: 'Sketch for Shot 1' });
  const paper = pad.getByRole('img', { name: 'Drawing' });
  const { x, y, width, height } = (await paper.boundingBox())!;
  expect(width / height).toBeCloseTo(16 / 9, 1);
  const draw = async (...points: [number, number][]) => {
    const [first, ...rest] = points.map(([across, down]) => [x + width * across, y + height * down] as const);
    await page.mouse.move(...first!);
    await page.mouse.down();
    for (const point of rest) await page.mouse.move(...point, { steps: 4 });
    await page.mouse.up();
  };
  /** The colour at a point of the paper, from 0 to 1 each way. */
  const at = (across: number, down: number) =>
    paper.evaluate((canvas, [across, down]) => {
      const { width, height } = canvas as HTMLCanvasElement;
      const [red, green, blue] = (canvas as HTMLCanvasElement).getContext('2d')!.getImageData(width * across!, height * down!, 1, 1).data;
      return [red, green, blue];
    }, [across, down]);
  const white = [255, 255, 255];
  await pad.getByRole('button', { name: 'Marker' }).click();
  await pad.getByRole('button', { name: 'Red', exact: true }).click();
  await draw([0.1, 0.5], [0.5, 0.5], [0.9, 0.5]);
  expect(await at(0.5, 0.5)).toEqual([203, 79, 71]);
  await pad.getByRole('button', { name: 'Eraser' }).click();
  await draw([0.5, 0.4], [0.5, 0.6]);
  expect(await at(0.5, 0.5)).toEqual(white);
  expect(await at(0.2, 0.5)).toEqual([203, 79, 71]);
  await press(opened, 'Mod+Z');
  expect(await at(0.5, 0.5)).toEqual([203, 79, 71]);
  await pad.getByRole('button', { name: 'Undo' }).click();
  expect(await at(0.2, 0.5)).toEqual(white);
  await pad.getByRole('button', { name: 'Redo' }).click();
  await pad.getByRole('button', { name: 'Clear' }).click();
  expect(await at(0.2, 0.5)).toEqual(white);
  await press(opened, 'Mod+Z');
  expect(await at(0.2, 0.5)).toEqual([203, 79, 71]);
  await pad.getByRole('button', { name: 'Done' }).click();
  await expect(board.getByRole('button', { name: 'Storyboard for shot 1' })).toBeVisible();
  await expect(board).toContainText('1 of 2 shots with a picture');

  // A picture from your files, then drawing on top of it.
  await board.getByLabel('Add a picture to shot 2').setInputFiles({
    name: 'thermos.png', mimeType: 'image/png', buffer: Buffer.from(await smallPicture(opened), 'base64'),
  });
  await expect(board).toContainText('2 of 2 shots with a picture');
  await expect.poll(async () => (await shots(opened)).map(({ cells }) => cells.frame)).toEqual([expect.stringMatching(/\.png$/), expect.stringMatching(/\.(png|jpg)$/)]);

  // The whole film's frame shape.
  const shape = async () => {
    const { width, height } = (await board.locator('.story-frame').first().boundingBox())!;
    return width / height;
  };
  await board.getByLabel('Frame').selectOption('9:16');
  await expect.poll(shape).toBeCloseTo(9 / 16, 1);
  await board.getByLabel('Frame').selectOption('Custom…');
  await page.keyboard.type('2:1');
  await page.keyboard.press('Enter');
  await expect.poll(shape).toBeCloseTo(2, 1);
  await expect.poll(async () => settingsOf(await savedScript(opened)).frameShape).toBe('2:1');

  // It's the same shot as in the list, and one step puts the drawing back how it was.
  await board.getByLabel('Description, shot 1').fill('Nobody about');
  await board.locator('.story-card').first().getByRole('button', { name: 'Remove' }).click();
  await expect(board.getByRole('button', { name: 'Sketch shot 1' })).toBeVisible();
  await board.getByRole('button', { name: 'Shot List' }).click();
  await expect(panel(opened).getByLabel('Description, shot 1')).toHaveValue('Nobody about');
});
