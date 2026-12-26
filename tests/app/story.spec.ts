import { expect } from '@playwright/test';
import { blankBeat, type Plan } from '../../src/shared/script/plan';
import { listScenes } from '../../src/shared/script/scenes';
import { clickMenu, goToRowEnd, linesOnPage, makeProject, press, resize, savedScript, test } from '../helpers/app';
import { script } from '../helpers/script';

type Opened = Parameters<typeof clickMenu>[0];

const film = (settings = {}) =>
  makeProject('Film', script([['scene', 'INT. HALL - DAY'], ['action', 'Rain on the roof.'], ['scene', 'EXT. YARD - DAY'], ['action', 'Mud.'], ['scene', 'INT. BARN - NIGHT'], ['action', 'Hay.']], settings));
const inspector = ({ page }: Opened, name: string) =>
  page.getByRole('region', { name: 'Inspector', exact: true }).getByRole('region', { name, exact: true });
const planIn = async (opened: Opened) => (await savedScript(opened)).attrs.plan as Plan;

test('beats can be planned as a list or as cards, then sent to the script with your notes', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Node Board');
  await page.getByRole('tab', { name: 'Beats', exact: true }).click();
  await page.getByRole('group', { name: 'Show beats as' }).getByRole('button', { name: 'List' }).click();
  const list = page.locator('.beat-list');
  await expect(list).toContainText('Plan your story here');

  // Enter goes on to the next one, so several can be written down in a row.
  await list.getByRole('button', { name: 'Beat', exact: true }).click();
  await expect(list.getByLabel('Title')).toBeFocused();
  await page.keyboard.type('The bell rings');
  await page.keyboard.press('Enter');
  await expect(list.getByLabel('Title')).toHaveCount(2);
  await page.keyboard.type('Nobody comes');
  const rows = list.locator('[data-beat]');
  await rows.first().getByLabel('What happens').fill('She pulls the rope twice.');
  await rows.first().getByLabel('Page goal').fill('1 1/2');
  await page.keyboard.press('Enter');
  await expect(list).toContainText('2 beats · 1 4/8 pages planned');
  expect(await linesOnPage(opened)).toHaveLength(6);

  // The same beats are cards on the board.
  await page.getByRole('group', { name: 'Show beats as' }).getByRole('button', { name: 'Cards' }).click();
  const card = page.getByRole('group', { name: 'Beat: The bell rings', exact: true });
  await expect(card).toContainText('She pulls the rope twice.');
  // Even on a small screen, what you can do to a card never covers the card itself.
  for (const height of [700, 590]) {
    await resize(opened, 1024, height);
    await expect(page.locator('.board-node')).toHaveCount(2);
    await card.click();
    await expect(page.getByRole('toolbar', { name: 'What’s picked' })).toBeVisible();
    await card.click({ trial: true });
  }
  await expect(inspector(opened, 'Beat').getByLabel('Page goal')).toHaveValue('1 4/8');
  await inspector(opened, 'Beat').getByLabel('Title').fill('The bell rings twice');

  await inspector(opened, 'Beat').getByRole('button', { name: 'Send to Script' }).click();
  await expect(page.locator('.notice')).toContainText('“The bell rings twice” is scene 4 now, with your notes.');
  expect((await linesOnPage(opened)).at(-1)).toBe('The bell rings twice');
  const last = async () => listScenes(await savedScript(opened)).at(-1)!;
  await expect.poll(async () => (await last()).info.notes).toBe('She pulls the rope twice.');
  // Its notes are the scene's now, so changing them in one place changes both.
  await inspector(opened, 'Beat').getByLabel('What happens').fill('She pulls it three times.');
  await expect.poll(async () => (await last()).info.notes).toBe('She pulls it three times.');
  await expect.poll(async () => (await planIn(opened)).length).toBe(2);
  const [first] = await planIn(opened);
  expect(first).toMatchObject({ title: 'The bell rings twice', goal: 12, scene: (await last()).id });

  // Once for the notes, and once for the scene. The beat's just as it was.
  const renamed = page.getByRole('group', { name: 'Beat: The bell rings twice' });
  await renamed.click();
  await press(opened, 'Mod+Z');
  await press(opened, 'Mod+Z');
  await expect.poll(() => linesOnPage(opened)).toHaveLength(6);
  await expect(renamed).toContainText('She pulls the rope twice.');
});

test('a storyline can be followed through your scenes, the script and the board', async ({ openFile }) => {
  const opened = await openFile(film());
  const { page } = opened;
  const scenes = page.locator('.scene');
  const faded = page.locator('.ProseMirror > .other-storyline');

  await page.getByText('Rain on the roof.').click();
  await inspector(opened, 'Scene').getByRole('button', { name: 'Storyline', exact: true }).click();
  await page.getByRole('menuitem', { name: 'New Storyline…' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('The lost dog');
  await page.getByRole('dialog').getByRole('button', { name: 'Add' }).click();
  await expect(scenes.first().getByRole('img', { name: 'The lost dog' })).toBeVisible();

  // Another scene goes in the same one.
  await page.getByText('Hay.').click();
  await inspector(opened, 'Scene').getByRole('button', { name: 'Storyline', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'The lost dog' }).click();
  await inspector(opened, 'Scene').getByRole('button', { name: 'The lost dog' }).click();
  const line = inspector(opened, 'Storyline');
  await expect(line.getByRole('listitem')).toHaveText(['1. INT. HALL - DAY', '3. INT. BARN - NIGHT']);
  await expect(faded).toHaveCount(0);

  await line.getByRole('button', { name: 'Follow This Storyline' }).click();
  await expect(faded).toHaveText(['EXT. YARD - DAY', 'Mud.']);
  await expect(scenes.nth(1)).toHaveClass(/faded/);
  await expect(scenes.nth(0)).not.toHaveClass(/faded/);
  const bar = page.locator('.follow-bar');
  await expect(bar).toContainText('2 of 2');
  await expect(bar.getByRole('button', { name: 'The next one in this storyline' })).toBeDisabled();
  await bar.getByRole('button', { name: 'The one before in this storyline' }).click();
  await expect(bar).toContainText('1 of 2');
  await expect(page.locator('.status-bar')).toContainText('Scene 1');

  // It's the same one on the board.
  await clickMenu(opened, 'View > Panels > Node Board');
  await expect(page.locator('.board-node.faded')).toHaveCount(1);
  await expect(page.getByRole('group', { name: 'Scene: EXT. YARD - DAY' })).toHaveClass(/faded/);
  await page.locator('.board').getByRole('button', { name: 'Stop following' }).click();
  await expect(page.locator('.faded, .other-storyline')).toHaveCount(0);

  // The Scenes panel can show only the ones in it.
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.getByLabel('Filter by storyline').selectOption('The lost dog');
  await expect(scenes).toHaveCount(2);
  const lines = async () => listScenes(await savedScript(opened)).map(({ info }) => info.storylines.length);
  await expect.poll(lines).toEqual([1, 0, 1]);
});

test('acts, beats and storylines run down the side of the script, and never move a word', async ({ openFile }) => {
  const doc = script([['scene', 'INT. HALL - DAY'], ['action', 'Rain on the roof.'], ['scene', 'EXT. YARD - DAY'], ['action', 'Mud.'], ['scene', 'INT. BARN - NIGHT'], ['action', 'Hay.']]);
  const [hall, yard, barn] = listScenes(doc).map(({ id }) => id) as [string, string, string];
  const plan: Plan = [
    { kind: 'act', id: 'one', name: 'Home', colour: 'blue', before: hall },
    { ...blankBeat('rain'), title: 'It rains', scene: hall, goal: 4 },
    { kind: 'act', id: 'two', name: '', colour: null, before: yard },
    { ...blankBeat('lost'), title: 'The dog is gone', before: barn, storylines: ['dog'] },
  ];
  const planned = doc.type.create({ ...doc.attrs, plan, storylines: [{ id: 'dog', name: 'The lost dog', colour: 'teal' }] }, doc.content);
  const opened = await openFile(makeProject('Film', planned));
  const { page } = opened;
  const structure = page.getByRole('group', { name: 'Structure lines' });
  const box = async (name: string) => (await structure.getByRole('button', { name, exact: true }).boundingBox())!;
  const line = async (text: string) => (await page.locator('.ProseMirror > .line', { hasText: text }).boundingBox())!;
  const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(4);

  // The first act starts beside its first scene, and goes down to where the next one starts.
  const [home, next] = [await box('Home'), await box('Act 2')];
  const [first, second, third] = [await line('INT. HALL'), await line('EXT. YARD'), await line('INT. BARN')];
  near(home.y, first.y);
  near(home.y + home.height, second.y);
  near(next.y, second.y);
  near((await box('It rains')).y, first.y);
  // A beat that isn't written yet waits just above the scene it comes before.
  const waiting = await box('The dog is gone');
  expect(waiting.y).toBeLessThan(third.y);
  expect(waiting.y).toBeGreaterThan(second.y);
  // All of it's beside the page.
  const paper = (await page.locator('.page', { has: page.locator('.ProseMirror') }).boundingBox())!;
  for (const one of [home, next, waiting]) expect(one.x + one.width).toBeLessThanOrEqual(paper.x);

  await structure.getByRole('button', { name: 'Act 2', exact: true }).click();
  await inspector(opened, 'Act').getByLabel('Name').fill('Away');
  await expect(structure.getByRole('button', { name: 'Away', exact: true })).toBeVisible();
  await structure.getByRole('button', { name: 'The lost dog', exact: true }).click();
  await expect(page.locator('.follow-bar')).toContainText('The lost dog');
  await page.locator('.follow-bar').getByRole('button', { name: 'Stop following' }).click();

  // Written somewhere else, it all moves along.
  await page.getByText('Rain on the roof.').click();
  await goToRowEnd(opened);
  for (let index = 0; index < 4; index++) await page.keyboard.press('Enter');
  await expect.poll(async () => Math.abs((await box('Away')).y - (await line('EXT. YARD')).y)).toBeLessThan(4);

  const places = () =>
    page.locator('.ProseMirror > .line').evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().top - all[0]!.getBoundingClientRect().top)));
  const before = await places();
  await clickMenu(opened, 'View > Structure Lines');
  await expect(structure).toHaveCount(0);
  expect(await places()).toEqual(before);
});
