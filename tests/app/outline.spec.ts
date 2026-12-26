import { expect, type Locator } from '@playwright/test';
import { type Beat, blankBeat, type Plan, storyOf } from '../../src/shared/script/plan';
import { listScenes } from '../../src/shared/script/scenes';
import { clickMenu, linesOnPage, makeProject, press, savedScript, test } from '../helpers/app';
import { script, type TestLine } from '../helpers/script';

type Opened = Parameters<typeof clickMenu>[0];

const rows = (count: number): TestLine[] => Array.from({ length: count }, (_one, index) => ['action', `Row ${index + 1}.`]);
/** Three scenes about a page long each, in two acts, with a beat that isn't written yet between the last two. */
function film() {
  const doc = script([['scene', 'INT. HALL - DAY'], ...rows(24), ['scene', 'EXT. YARD - DAY'], ...rows(24), ['scene', 'INT. BARN - NIGHT'], ...rows(24)]);
  const [hall, , barn] = listScenes(doc).map(({ id }) => id) as [string, string, string];
  const plan: Plan = [
    { kind: 'act', id: 'one', name: 'Home', colour: 'blue', before: hall },
    { ...blankBeat('rain'), title: 'It rains', scene: hall },
    { kind: 'act', id: 'two', name: 'Away', colour: 'orange', before: barn },
    { ...blankBeat('lost'), title: 'The dog is gone', before: barn, goal: 8 },
  ];
  return makeProject('Film', doc.type.create({ ...doc.attrs, plan, storylines: [{ id: 'dog', name: 'The lost dog', colour: 'teal' }] }, doc.content));
}
async function openOutline(opened: Opened) {
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Outline');
  const row = (name: string) => page.getByRole('group', { name, exact: true });
  const block = (rowName: string, name: string) => row(rowName).getByRole('button', { name, exact: true });
  await expect(block('Scenes', '1. INT. HALL - DAY')).toBeVisible();
  return { page, row, block };
}
/** The story by name, the way it's saved. */
async function told(opened: Opened) {
  const doc = await savedScript(opened);
  const scenes = new Map(listScenes(doc).map(({ id, location }) => [id, location]));
  const plan = doc.attrs.plan as Plan;
  const name = (id: string) => plan.map((item) => (item.id === id ? (item.kind === 'act' ? `[${item.name}]` : item.title) : '')).join('');
  return storyOf(plan, [...scenes.keys()]).map(({ id }) => scenes.get(id) ?? name(id)).join(' ');
}
const boxOf = async (block: Locator) => (await block.boundingBox())!;
/** Drags a block by a point near its left, so what's under the pointer is where it goes. */
async function drag({ page }: Opened, from: Locator, x: number, y?: number, { grab = 12, drop = true } = {}) {
  const start = await boxOf(from);
  const at = { x: start.x + grab, y: start.y + start.height / 2 };
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 8, at.y, { steps: 3 });
  await page.mouse.move(x, y ?? at.y, { steps: 6 });
  if (drop) await page.mouse.up();
}

test('a scene can be tried somewhere else, and the script only changes if you say so', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page, block } = await openOutline(opened);
  const headings = async () => (await linesOnPage(opened)).filter((line) => /^(INT|EXT)/.test(line));
  const asWritten = ['INT. HALL - DAY', 'EXT. YARD - DAY', 'INT. BARN - NIGHT'];
  const hall = block('Scenes', '1. INT. HALL - DAY');
  const barn = block('Scenes', '3. INT. BARN - NIGHT');

  // Longer things are longer on the outline, and the whole story's added up.
  const [one, beat] = [await boxOf(hall), await boxOf(block('Beats', 'The dog is gone'))];
  expect(one.width).toBeGreaterThan(20);
  expect(beat.x).toBeGreaterThan(one.x + one.width);

  await drag(opened, barn, (await boxOf(hall)).x + 2);
  await expect(page.getByRole('alert')).toContainText('Scene 3 would go before 1. INT. HALL - DAY.');
  expect(await headings()).toEqual(asWritten);
  await page.getByRole('button', { name: 'Keep It as It Was' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);

  await drag(opened, barn, (await boxOf(hall)).x + 2);
  await page.getByRole('button', { name: 'Change the Script' }).click();
  await expect.poll(headings).toEqual(['INT. BARN - NIGHT', 'INT. HALL - DAY', 'EXT. YARD - DAY']);
  await press(opened, 'Mod+Z');
  await expect.poll(headings).toEqual(asWritten);
});

test('beats and acts move straight away, and page goals can be dragged', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page, block } = await openOutline(opened);
  const lost = block('Beats', 'The dog is gone');
  const yard = block('Scenes', '2. EXT. YARD - DAY');
  await expect.poll(async () => told(opened)).toBe('[Home] HALL YARD [Away] The dog is gone BARN');

  await drag(opened, lost, (await boxOf(yard)).x + 3);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect.poll(async () => told(opened)).toBe('[Home] HALL The dog is gone YARD [Away] BARN');
  // Only the start of the act moves, so more of the story's in it.
  const away = block('Acts', 'Away');
  await drag(opened, away, (await boxOf(yard)).x + 3, undefined, { grab: 2 });
  await expect.poll(async () => told(opened)).toBe('[Home] HALL The dog is gone [Away] YARD BARN');

  // Twice as long.
  const { x, y, width, height } = await boxOf(lost);
  await page.mouse.move(x + width - 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width * 2 - 2, y + height / 2, { steps: 6 });
  await page.mouse.up();
  const goal = async () => ((await savedScript(opened)).attrs.plan as Plan).find((item): item is Beat => item.id === 'lost')?.goal;
  await expect.poll(goal).toBe(16);
  expect(await linesOnPage(opened)).toHaveLength(75);

  // An act takes everything in it along, but the script waits for you to say so.
  await drag(opened, away, (await boxOf(block('Acts', 'Home'))).x + 2);
  await expect(page.getByRole('alert')).toContainText('Scene 1 would go to the end of your script.');
  await page.getByRole('button', { name: 'Change the Script' }).click();
  await expect.poll(async () => told(opened)).toBe('[Away] YARD BARN [Home] HALL The dog is gone');
});

test('storylines are lanes you can name, colour and fill in', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page, row, block } = await openOutline(opened);
  const lines = async () => listScenes(await savedScript(opened)).map(({ info }) => info.storylines.length);
  const yard = await boxOf(block('Scenes', '2. EXT. YARD - DAY'));
  const lane = async (name: string) => {
    await row(name).scrollIntoViewIfNeeded();
    return boxOf(row(name));
  };

  // A click under a scene puts it in.
  const dog = await lane('The lost dog');
  await page.mouse.click(yard.x + 20, dog.y + dog.height / 2);
  await expect.poll(lines).toEqual([0, 1, 0]);

  await page.getByRole('region', { name: 'Outline' }).getByRole('button', { name: 'Storyline', exact: true }).click();
  await page.getByLabel('Name').fill('The storm');
  await page.getByRole('dialog').getByRole('button', { name: 'Add' }).click();
  await page.getByRole('button', { name: 'More for The storm' }).click();
  await page.getByRole('menuitem', { name: 'Colour' }).click();
  await page.getByRole('menuitemradio', { name: 'Purple' }).click();
  await expect(row('The storm')).toHaveAttribute('data-label', 'purple');

  // Dragged from one lane to the other.
  const storm = await lane('The storm');
  await drag(opened, block('The lost dog', '2. EXT. YARD - DAY'), yard.x + 14, storm.y + storm.height / 2);
  await expect(block('The storm', '2. EXT. YARD - DAY')).toBeVisible();
  await expect(block('The lost dog', '2. EXT. YARD - DAY')).toHaveCount(0);
  await expect.poll(lines).toEqual([0, 1, 0]);

  // From the keyboard too: along to the beat that's next, then past the end of the story.
  await block('Beats', 'It rains').focus();
  await page.keyboard.press('ArrowRight');
  await expect(block('Beats', 'The dog is gone')).toBeFocused();
  await page.keyboard.press('Alt+ArrowRight');
  await expect.poll(async () => told(opened)).toBe('[Home] HALL YARD [Away] BARN The dog is gone');
  await expect(block('Beats', 'The dog is gone')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Beat', exact: true }).getByLabel('Title')).toHaveValue('The dog is gone');

  // An empty space under a scene is somewhere to write a beat for it.
  const barn = await boxOf(block('Scenes', '3. INT. BARN - NIGHT'));
  const beats = await lane('Beats');
  await page.mouse.click(barn.x + barn.width / 2, beats.y + beats.height / 2);
  await expect(page.getByRole('region', { name: 'Beat', exact: true }).getByLabel('Title')).toBeFocused();
  await page.keyboard.type('Found');
  await expect(block('Beats', 'Found')).toBeVisible();
});
