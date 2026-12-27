import { expect } from '@playwright/test';
import { addDays, dayOf, type WritingDays, type Written } from '../../src/shared/writing/days';
import {
  clickMenu, closeApp, goHome, goToRowEnd, makeProject, newFolder, newScript, type OpenApp, openFromHome, paste, press, savedSettings,
  settingsMenu, test,
} from '../helpers/app';
import { script } from '../helpers/script';

const settingsOf = ({ page }: OpenApp) => page.getByRole('dialog', { name: 'Settings' });
const openGoals = async (opened: OpenApp) => {
  await clickMenu(opened, settingsMenu(opened));
  const settings = settingsOf(opened);
  await settings.getByRole('navigation').getByRole('button', { name: 'Goals & Stats' }).click();
  return settings;
};
const openStats = async (opened: OpenApp) => {
  await clickMenu(opened, 'View > Panels > Stats');
  return opened.page.locator('.stats');
};
const wrote = (words: number, pages = 0, minutes = 0): Written => ({ words, pages, minutes });
/** What's on the bars that have anything on them. */
const barsIn = ({ page }: OpenApp) =>
  page.locator('.chart-bars > span:has(span)').evaluateAll((bars) => bars.map((bar) => bar.getAttribute('aria-label')!.replace(/^.*: /, '')));

test('a goal fills up as you write, and is still there next time', async ({ openApp }) => {
  const opened = await openApp({ folder: newFolder() });
  const { page } = opened;
  const settings = await openGoals(opened);
  await settings.getByLabel('Words each day').fill('6');
  await settings.getByLabel('Pages each week').fill('2.5');
  await settings.getByRole('button', { name: 'Done' }).click();
  await newScript(opened);
  // Only today's is along the bottom.
  const goal = page.locator('.goals-here');
  await expect(goal).toHaveText('Goal: 6 words today');
  await page.keyboard.type('Rain falls on ');
  await expect(goal).toHaveText('3 of 6 words today');
  await paste(opened, 'a tin roof in the middle of nowhere');
  await page.keyboard.type(' at');
  await expect(goal).toHaveText('4 of 6 words today');
  await page.keyboard.type(' night, softly.');
  await expect(goal).toHaveText('6 words today');
  await expect(page.locator('.notice')).toHaveText('That’s your 6 words for today. Nicely done.');
  // Taking some out again isn't a step back. It's more than one step to undo when there's a pause in it.
  await expect(async () => {
    await press(opened, 'Mod+Z');
    await expect(page.locator('.line')).not.toContainText('softly', { timeout: 500 });
  }).toPass();
  await expect(goal).toHaveText('6 words today');

  await goal.click();
  const goals = page.locator('.goal-list li');
  await expect(goals).toHaveCount(2);
  await expect(goals.first()).toHaveText('6 words today');
  // A line isn't much of a page yet.
  await expect(goals.last()).toHaveText('Goal: 2.5 pages this week');
  await closeApp(opened);

  const again = await openApp({ folder: opened.folder });
  await openFromHome(again, 'Untitled');
  await expect(again.page.locator('.goals-here')).toHaveText('6 words today');
  await again.page.keyboard.type(' One.');
  await expect(again.page.locator('.goals-here')).toHaveText('7 words today');
  // It was only ever said once.
  await expect(again.page.locator('.notice')).toBeHidden();
  const change = await openGoals(again);
  await change.getByLabel('Words each day').fill('');
  await change.getByRole('button', { name: 'Done' }).click();
  await expect(again.page.locator('.goals-here')).toHaveText('Goal: 2.5 pages this week');
  await expect.poll(async () => (await savedSettings(again)).goals).toEqual([{ measure: 'pages', period: 'week', amount: 2.5 }]);
});

test('charts what you’ve written, and days off are only blank', async ({ openApp }) => {
  const today = dayOf(Date.now());
  const writing: WritingDays = {
    [today]: { other: wrote(120, 0.5, 15) },
    [addDays(today, -3)]: { other: wrote(1000, 4, 95), another: wrote(200, 1, 20) },
    [addDays(today, -9)]: { other: wrote(50, 0.2, 5) },
    [addDays(today, -400)]: { other: wrote(30, 0.1, 4) },
  };
  const opened = await openApp({ writing });
  const { page } = opened;
  await newScript(opened);
  const stats = await openStats(opened);
  const said = stats.locator('.chart-said');
  await expect(said).toHaveText('1,320 wordson 2 days');
  expect(await barsIn(opened)).toEqual(['1,200 words', '120 words']);
  await expect(stats.locator('.chart-bars > span').nth(5)).toHaveAttribute('aria-label', /: A day off$/);

  await stats.getByRole('button', { name: 'Minutes' }).click();
  await expect(said).toHaveText('2 h 10 minon 2 days');
  await stats.getByRole('button', { name: 'Month', exact: true }).click();
  expect(await barsIn(opened)).toEqual(['5 min', '1 h 55 min', '15 min']);
  await stats.getByRole('button', { name: 'Words' }).click();
  await stats.getByRole('button', { name: '6 Months' }).click();
  await expect(said).toContainText('1,370 words');
  await stats.getByRole('button', { name: 'Year' }).click();
  await expect(said).toHaveText('1,370 wordson 3 days');

  // Pointing at a bar says what it is, and so does moving to it with the keyboard.
  await stats.getByRole('button', { name: 'Week', exact: true }).click();
  const bars = stats.locator('.chart-bars > span');
  await expect(bars).toHaveCount(7);
  await bars.nth(3).hover();
  await expect(said).toContainText('1,200 words');
  await page.mouse.move(700, 400);
  await expect(said).toContainText('1,320 words');
  await bars.last().focus();
  await expect(said).toContainText('120 words');
  await page.keyboard.press('ArrowLeft');
  await expect(said).toContainText('A day off');
  await page.keyboard.press('Home');
  await expect(bars.first()).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(said).toContainText('1,320 words');

  // Looking back stops where the writing does.
  const earlier = stats.locator('.chart-when button').first();
  await expect(stats.locator('.chart-when button').last()).toBeDisabled();
  await earlier.click();
  await expect(said).toHaveText('50 wordson 1 day');
  await stats.getByRole('button', { name: 'Year' }).click();
  await earlier.click();
  await expect(said).toHaveText('30 wordson 1 day');
  await expect(earlier).toBeDisabled();
  await stats.locator('.chart-when button').last().click();
  await stats.getByText('See it as a list').click();
  await expect(stats.locator('.chart-numbers tr').last()).toContainText('words');

  // This film's brand new, so it has none of that.
  await stats.getByLabel('Only this film').check();
  await expect(said).toHaveText('A fresh pageWhat you write shows up here');
  await expect(stats.locator('.chart-numbers')).toHaveCount(0);
  await page.locator('.ProseMirror').click();
  await page.keyboard.type('The lamp hums.');
  await expect(said).toHaveText('3 wordson 1 day');
  // How it's set up is there next time.
  await expect.poll(async () => (await savedSettings(opened)).writingChart).toEqual({ measure: 'words', range: 'year', isThisFilm: true });
});

test('you choose which stats to see', async ({ openFile }) => {
  const film = makeProject('Film', script([
    ['scene', 'INT. BOATHOUSE - NIGHT'], ['action', 'Oars knock.'], ['character', 'ANA'], ['dialogue', 'Who’s there?'],
    ['character', 'BEN'], ['dialogue', 'Only me, and a very heavy bag.'], ['scene', 'EXT. LAKE - DAWN'], ['action', 'Still water. Ana rows.'],
  ]));
  const opened = await openFile(film);
  const { page } = opened;
  const stats = await openStats(opened);
  await expect(stats).toContainText('1 inside · 1 outside');
  await expect(stats).toContainText('Dialogue 60%');
  const names = stats.locator('.name-list li');
  await expect(names).toContainText(['BEN', 'ANA', 'BOATHOUSE', 'LAKE']);
  await expect(names.first()).toContainText('7 words · 78% of the dialogue · 1 speech · 1 scene');
  await names.first().getByRole('button', { name: 'BEN' }).click();
  await expect(page.locator('.inspector .trail')).toHaveText('Script › BEN');
  await names.nth(1).getByRole('button', { name: 'Scene 2' }).click();
  await expect(page.locator('.status-bar')).toContainText('Scene 2');
  await stats.getByRole('region', { name: 'Dialogue' }).getByRole('button', { name: 'BEN' }).click();
  await expect(page.locator('.status-bar')).toContainText('Scene 1');

  await stats.getByRole('button', { name: 'Choose Stats…' }).click();
  const settings = settingsOf(opened);
  await settings.getByLabel('Locations').uncheck();
  await settings.getByLabel('Longest speech').uncheck();
  const scenes = settings.getByRole('group', { name: 'Scenes' });
  await scenes.getByLabel('Scenes', { exact: true }).uncheck();
  await expect(scenes.getByRole('checkbox')).toHaveCount(1);
  await settings.getByRole('button', { name: 'Done' }).click();
  await expect(names).toHaveCount(2);
  await expect(stats).not.toContainText('Longest speech');
  await expect(stats.getByRole('button', { name: 'Scenes', exact: true })).toHaveCount(0);
  await expect(stats).toContainText('Average speech');

  // One click puts them all back.
  await openGoals(opened);
  await settings.getByRole('button', { name: 'Reset Goals & Stats' }).click();
  await settings.getByRole('button', { name: 'Done' }).click();
  await expect(names).toHaveCount(4);
});

test('counting can be switched off, and what’s been counted can be forgotten', async ({ openApp }) => {
  const today = dayOf(Date.now());
  const opened = await openApp({ writing: { [today]: { other: wrote(120) } }, preferences: { goals: [{ measure: 'words', period: 'day', amount: 200 }] } });
  const { page } = opened;
  await newScript(opened);
  const goal = page.locator('.goals-here');
  await expect(goal).toHaveText('120 of 200 words today');
  const settings = await openGoals(opened);
  await settings.getByRole('switch', { name: 'Count what I write each day' }).click();
  await settings.getByRole('button', { name: 'Done' }).click();
  await expect(goal).toHaveCount(0);
  await page.locator('.ProseMirror').click();
  await page.keyboard.type('Two words.');
  const stats = await openStats(opened);
  await stats.getByRole('button', { name: 'Start Counting' }).click();
  await expect(goal).toHaveText('120 of 200 words today');

  await openGoals(opened);
  await settings.getByRole('button', { name: 'Forget It All…' }).click();
  await settings.getByRole('button', { name: 'Keep It' }).click();
  await settings.getByRole('button', { name: 'Forget It All…' }).click();
  await settings.getByRole('button', { name: 'Forget Every Day' }).click();
  await expect(settings).toContainText('Nothing’s been counted yet.');
  await settings.getByRole('button', { name: 'Done' }).click();
  await expect(goal).toHaveText('Goal: 200 words today');
  await page.locator('.ProseMirror').click();
  await goToRowEnd(opened);
  await page.keyboard.type(' Three more words.');
  await expect(goal).toHaveText('3 of 200 words today');
  await goHome(opened);
  await openFromHome(opened, 'Untitled');
  await expect(goal).toHaveText('3 of 200 words today');
});

test('nothing asks for a goal, and nothing’s said about one you don’t have', async ({ openApp }) => {
  const opened = await openApp();
  const { page } = opened;
  await newScript(opened);
  await page.keyboard.type('Rain.');
  await expect(page.locator('.goals-here')).toHaveCount(0);
  const stats = await openStats(opened);
  await stats.getByRole('button', { name: 'Set a Goal…' }).click();
  const settings = settingsOf(opened);
  await settings.getByLabel('Minutes each day').fill('20');
  await settings.getByRole('switch', { name: 'Show goals while I write' }).click();
  await settings.getByRole('button', { name: 'Done' }).click();
  await expect(stats.locator('.goal-list')).toContainText('20 min today');
  await expect(page.locator('.goals-here')).toHaveCount(0);
});
