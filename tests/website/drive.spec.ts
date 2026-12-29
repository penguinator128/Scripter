import { expect, type Page } from '@playwright/test';
import { websiteWithGoogle } from '../helpers/addresses';
import { readIndex } from '../../src/shared/film/film';
import { answerGoogle, closeApp, comeBack, filmCard, filmsInBrowser, goHome, goToRowEnd, linesOnPage, newScript, openFromHome, signIn, test } from '../helpers/app';
import { badge, choose, inDrive, otherComputer, syncNow, writeThere } from '../helpers/drive';
import { driveScope } from '../helpers/google';

// The parts of Google Drive that are only on the website: Google's window, its page when a window
// can't open, and several tabs at once.

const home = `${websiteWithGoogle.address}/`;
const signInButton = (page: Page) => page.getByRole('button', { name: 'Sign in with Google' });
/** Browsers can be set to never let a website open windows. */
const blockWindows = (page: Page) => page.evaluate(() => void (window.open = () => null));
/** Everything this browser's keeping for the website, apart from the films themselves. */
const kept = (page: Page) => page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]));

test('nothing of Google’s is loaded until you sign in, and changing your mind is fine', async ({ openApp, google }) => {
  const opened = await openApp({ google });
  const { page } = opened;
  await expect(signInButton(page)).toBeVisible();
  expect(google.asked).toEqual([]);

  for (const act of [(window: Page) => window.close(), (window: Page) => answerGoogle(window, 'Cancel')]) {
    const opening = page.waitForEvent('popup');
    await signInButton(page).click();
    const popup = await opening;
    await expect(page.getByText('Carry on in Google’s window…')).toBeVisible();
    await act(popup);
    await expect(signInButton(page)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  // Or from here. Without the one thing it asks for, there's nothing it can do.
  const opening = page.waitForEvent('popup');
  await signInButton(page).click();
  const popup = await opening;
  await page.getByRole('button', { name: 'Cancel' }).click();
  await signInButton(page).click();
  google.scope = 'openid';
  // The same window again, with the newest question in it.
  await expect.poll(() => google.asked.filter((asked) => asked.includes('/auth')).length).toBe(4);
  await answerGoogle(popup, 'Continue');
  await expect(page.getByRole('dialog', { name: 'That didn’t work' })).toBeVisible();
});

test('if Google’s window can’t open, its page comes instead and brings you straight back', async ({ openApp, google }) => {
  const opened = await openApp({ google });
  const { page } = opened;
  await newScript(opened);
  await page.keyboard.type('Fog.');
  await goHome(opened);
  await blockWindows(page);
  await signInButton(page).click();
  await page.waitForURL('https://accounts.google.com/**');
  // Going back is the same as changing your mind.
  await page.goBack();
  await expect(signInButton(page)).toBeVisible();

  // It keeps what you've only just written, and the film's open again when you're back.
  await openFromHome(opened, 'Untitled');
  await goToRowEnd(opened);
  await page.keyboard.type(' A foghorn.');
  await blockWindows(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('button', { name: 'Account', exact: true }).click();
  await signInButton(page).click();
  await answerGoogle(page, 'Continue');
  await expect(page.getByText('Signed in as robin@example.com.')).toBeVisible();
  // What came back from Google isn't left in the address.
  expect(page.url()).toBe(home);
  await expect.poll(async () => (await linesOnPage(opened))[0]).toBe('Fog. A foghorn.');
  await expect.poll(() => inDrive(google)).toEqual({ 'Untitled.scripter': 'Fog. A foghorn.' });
  await page.goBack();
  expect(page.url()).not.toContain('access_token');
});

test('an answer from Google only counts if this browser asked for it a moment ago', async ({ openApp, google }) => {
  const opened = await openApp({ google });
  const { page } = opened;
  const answer = (state: string) => `${home}#${new URLSearchParams({ access_token: google.token(), expires_in: '3600', scope: driveScope, state })}`;
  const isIgnored = async (address: string) => {
    // Only what's after the # is different, so it has to be somewhere else first.
    await page.goto('about:blank');
    await page.goto(address);
    await expect(signInButton(page)).toBeVisible();
    expect(page.url()).toBe(home);
    await expect(page.getByText(/Signed in as/)).toHaveCount(0);
  };
  // Made up by somebody else, to put your films in their Google Drive.
  await isIgnored(answer('made-up'));
  const ask = async () => {
    await blockWindows(page);
    await signInButton(page).click();
    await page.waitForURL('https://accounts.google.com/**');
    return new URL(page.url()).searchParams.get('state')!;
  };
  const state = await ask();
  expect(state).toMatch(/^[\da-f-]{36}$/);
  await isIgnored(answer('another'));
  // That one used up the question, so the right answer's too late as well.
  await isIgnored(answer(state));
  const old = await ask();
  await page.goto(home);
  await page.evaluate(() => {
    const asked = JSON.parse(localStorage.getItem('google sign-in')!);
    localStorage.setItem('google sign-in', JSON.stringify({ ...asked, at: asked.at - 11 * 60_000 }));
  });
  await isIgnored(answer(old));
  expect(google.asked.filter((asked) => asked.includes('/drive/'))).toEqual([]);
});

test('coming back to the website takes one click, and what it needs to sign in is never kept', async ({ openApp, google }) => {
  const opened = await openApp({ google });
  const { page } = opened;
  await signIn(opened);
  await newScript(opened);
  await page.keyboard.type('Low tide.');
  await syncNow(opened);
  await expect.poll(() => inDrive(google)).toEqual({ 'Untitled.scripter': 'Low tide.' });
  expect(await kept(page)).toContain('robin@example.com');
  expect(await kept(page)).not.toContain('pretend-');

  await page.reload();
  await expect(page.locator('.line').first()).toHaveText('Low tide.');
  await goToRowEnd(opened);
  await page.keyboard.type(' Gulls.');
  await expect(badge(opened, 'Needs attention')).toBeVisible();
  await expect(page.locator('.save-state')).toContainText('Saved');
  await badge(opened).click();
  await expect(page.getByRole('menu', { name: 'Google Drive' })).toContainText('It only takes a click.');
  const opening = page.waitForEvent('popup');
  await page.getByRole('menuitem', { name: 'Sign In Again' }).click();
  // Google's told who it was, so there's no need to choose again.
  await expect((await opening).getByText('robin@example.com')).toBeVisible();
  await answerGoogle(await opening, 'Continue');
  await expect.poll(() => inDrive(google)).toEqual({ 'Untitled.scripter': 'Low tide. Gulls.' });
  await expect(badge(opened, 'Synced')).toBeVisible();
});

test('every open tab shares one sign-in, and signing out in one signs out of all of them', async ({ openApp, google }) => {
  const opened = await openApp({ google });
  const other = await openApp({ folder: opened.folder, google });
  await newScript(other);
  await other.page.keyboard.type('Low tide.');
  await expect(other.page.locator('.save-state')).toContainText('Saved');
  await signIn(opened);
  await expect(badge(other, 'Synced')).toBeVisible();
  await expect.poll(() => inDrive(google)).toEqual({ 'Untitled.scripter': 'Low tide.' });
  // A tab that's opened later gets it from the others.
  const later = await openApp({ folder: opened.folder, google });
  await expect(badge(later, 'Synced')).toBeVisible();
  expect(google.asked.filter((asked) => asked.includes('/auth'))).toHaveLength(1);

  // When it stops working, one click is enough for all of them.
  google.endAll();
  await other.page.keyboard.type(' Gulls.');
  await syncNow(other);
  await expect(badge(other, 'Needs attention')).toBeVisible();
  await signIn(other, async () => {
    await badge(other).click();
    await other.page.getByRole('menuitem', { name: 'Sign In Again' }).click();
  });
  await expect.poll(() => inDrive(google)).toEqual({ 'Untitled.scripter': 'Low tide. Gulls.' });
  for (const tab of [opened, other, later]) await expect(badge(tab, 'Synced')).toBeVisible();

  await choose(later, 'Account…');
  await later.page.getByRole('button', { name: 'Sign Out' }).click();
  for (const tab of [opened, other, later]) await expect(badge(tab)).toHaveCount(0);
  expect((await linesOnPage(other))[0]).toBe('Low tide. Gulls.');
  await comeBack(opened.page);
  await expect(filmCard(opened, 'Untitled')).toBeVisible();
});

test('a newer version waits for the tab that has the film open', async ({ openApp, google }) => {
  const pc = await otherComputer(google, { Lighthouse: 'The lamp turns.', Harbour: 'Boats knock together.' });
  const opened = await openApp({ google });
  const { page } = opened;
  await signIn(opened);
  await openFromHome(opened, 'Lighthouse');
  const other = await openApp({ folder: opened.folder, google });
  await expect(badge(other, 'Synced')).toBeVisible();
  await writeThere(pc, 'Lighthouse', 'turns.', 'turns. It flickers.');
  await writeThere(pc, 'Harbour', 'together.', 'together. Fog.');
  await syncNow(other);
  const revisions = async () => Object.fromEntries((await filmsInBrowser(other.page)).map(({ name, parts }) => [name, readIndex(parts).revision]));
  const there = Object.fromEntries(google.films.map((file) => [file.name.replace('.scripter', ''), file.properties.revision]));
  // The one that's closed is the newest straight away.
  await expect.poll(async () => (await revisions()).Harbour).toBe(there.Harbour);
  expect((await revisions()).Lighthouse).not.toBe(there.Lighthouse);
  await syncNow(opened);
  await expect(page.getByText('“Lighthouse” was changed on your Windows PC, so this is the newest version.')).toBeVisible();
  expect((await linesOnPage(opened))[0]).toBe('The lamp turns. It flickers.');
  expect(await revisions()).toEqual(there);

  // What you write there goes up when you close it, and the other tab can open it then.
  await goToRowEnd(opened);
  await page.keyboard.type(' Then dark.');
  await closeApp(opened);
  await openFromHome(other, 'Lighthouse');
  expect((await linesOnPage(other))[0]).toBe('The lamp turns. It flickers. Then dark.');
  await expect.poll(() => inDrive(google)).toMatchObject({ 'Lighthouse.scripter': 'The lamp turns. It flickers. Then dark.' });
});
