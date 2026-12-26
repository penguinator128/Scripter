import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import {
  clickMenu, filmCard, goHome, makeProject, newFolder, newScript, type OpenApp, openFromHome, savedScript, saveTo, test as base,
} from '../helpers/app';
import { lineTexts, script } from '../helpers/script';
import { Site } from '../helpers/site';

/** The website on a server that can be switched off, or be given a newer version. */
const test = base.extend<{ site: Site }>({
  site: async ({}, use) => {
    const site = await new Site().start();
    await use(site);
    await site.stop();
  },
});

test.describe.configure({ timeout: 90_000 });

const wordsIn = async (opened: OpenApp) => lineTexts(await savedScript(opened)).map(([, text]) => text);
/** Which version the page is. A newer one's main file has a different name. */
const versionOf = (page: Page) => page.evaluate(() => Number(/-v(\d+)\.js$/.exec(document.querySelector('script')!.src)?.[1] ?? 1));
/**
 * Waits until the page comes from the browser and nothing's on its way, or a second version's ready
 * beside it. Safari doesn't always say when a version's finished starting, so this doesn't ask.
 */
const ready = async (page: Page, { isWaiting }: { isWaiting: boolean }) => {
  const states = () =>
    page.evaluate(async () => {
      const { installing, waiting } = (await navigator.serviceWorker.getRegistration()) ?? {};
      return [navigator.serviceWorker.controller !== null, installing === null, Boolean(waiting)];
    });
  await expect.poll(states).toEqual([true, true, isWaiting]);
};
const lookAgain = (page: Page) => page.evaluate(async () => void (await (await navigator.serviceWorker.getRegistration())!.update()));
/** What happens when you go to another tab. */
const lookAway = (page: Page) =>
  page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });

/** What each backup from before an update is called, newest first. */
const backupsIn = async (opened: OpenApp) => {
  const { page } = opened;
  await clickMenu(opened, 'File > Settings…');
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('button', { name: 'Updates' }).click();
  const rows = settings.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Bring Back…' }) });
  await rows.first().waitFor();
  const names = await rows.evaluateAll((rows) => rows.map((row) => row.querySelector('span')!.firstChild!.textContent));
  await settings.getByRole('button', { name: 'Done' }).click();
  return names;
};

test('works without the internet after the first visit', async ({ openApp, site }) => {
  const opened = await openApp({ site });
  const { page } = opened;
  await ready(page, { isWaiting: false });
  // It's only just arrived, so it isn't newer than anything.
  await expect(page.getByRole('region', { name: 'Update' })).toHaveCount(0);
  await clickMenu(opened, 'File > Settings…');
  await page.getByRole('button', { name: 'About' }).click();
  await expect(page.getByText('It’s ready, and opens without it')).toBeVisible();
  await page.keyboard.press('Escape');

  await site.stop();
  await page.reload();
  await newScript(opened);
  await page.keyboard.type('The lamp hums.');
  await expect(page.locator('.save-state')).toContainText(/^Saved at/);
  await page.reload();
  await expect(page.locator('.line')).toHaveText('The lamp hums.');

  // Parts of it that are only fetched when they're needed, such as for making PDFs.
  const path = join(newFolder(), 'Lamp.pdf');
  await clickMenu(opened, 'File > Export…');
  await saveTo(opened, path, () => page.getByRole('button', { name: /^Save .*PDF/ }).click());
  expect(readFileSync(path).subarray(0, 5).toString()).toBe('%PDF-');

  await clickMenu(opened, 'Help > Check for Updates…');
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('You seem to be offline');
});

test('a newer version waits while you’re writing, and is there once you’re not', async ({ openApp, site }) => {
  const opened = await openApp({ site });
  const { page } = opened;
  await ready(page, { isWaiting: false });
  await newScript(opened);
  await page.keyboard.type('The lamp hums.');
  site.update();
  await lookAgain(page);
  await ready(page, { isWaiting: true });
  // Clearing out older versions leaves the one that's waiting alone.
  await page.evaluate(() => navigator.serviceWorker.controller!.postMessage({ tidy: 'none' }));
  await lookAway(page);
  await page.keyboard.type(' It flickers.');
  await expect.poll(() => wordsIn(opened)).toEqual(['The lamp hums. It flickers.']);
  expect(await versionOf(page)).toBe(1);
  // The parts it hasn't needed yet are still the ones that go with it, even though they've gone from the website.
  await clickMenu(opened, 'File > Export…');
  await expect(page.locator('.preview .sheet')).toHaveCount(1);
  await page.keyboard.press('Escape');

  // Nobody's looking at the first screen, and nothing's open.
  await goHome(opened);
  await expect(page.getByRole('region', { name: 'Update' })).toBeVisible();
  const reloaded = page.waitForEvent('load');
  await lookAway(page);
  await reloaded;
  await expect(filmCard(opened, 'Untitled')).toBeVisible();
  expect(await versionOf(page)).toBe(2);
  await expect(page.getByRole('region', { name: 'Update' })).toHaveCount(0);
  // It's a small one, so it doesn't make a fuss, but everything was still backed up first.
  await expect(page.getByRole('status')).toHaveCount(0);
  expect(await backupsIn(opened)).toEqual(['Before the website was updated']);

  // "Not Now" means it won't change over just because you look away.
  site.update('99.0.0');
  await lookAgain(page);
  await ready(page, { isWaiting: true });
  await page.getByRole('region', { name: 'Update' }).getByRole('button', { name: 'Not Now' }).click();
  await lookAway(page);
  await openFromHome(opened, 'Untitled');
  expect(await versionOf(page)).toBe(2);

  // Opening the website starts with the newest one that's here, after another backup.
  // It doesn't wait for the browser to change over, and the address never says which version it is.
  await page.reload();
  await expect(page.locator('.line')).toHaveText('The lamp hums. It flickers.');
  expect(await versionOf(page)).toBe(3);
  expect(page.url()).toBe(`${site.address}/`);
  await expect(page.getByRole('status')).toContainText('You have Scripter 99.0.0 now.');
  expect(await backupsIn(opened)).toEqual(['Before 99.0.0', 'Before the website was updated']);
  // Older ones go once the browser's changed over. That can take until the next time the website's opened.
  await expect(async () => {
    await page.reload();
    await expect(page.locator('.line')).toBeVisible();
    expect(await versionOf(page)).toBe(3);
    await expect.poll(() => page.evaluate(async () => (await caches.keys()).length), { timeout: 8000 }).toBe(1);
  }).toPass({ timeout: 60_000 });
  await site.stop();
  await page.reload();
  await expect(page.locator('.line')).toHaveText('The lamp hums. It flickers.');
});

test('Check for Updates says what’s new, backs up, and comes straight back to the film', async ({ openApp, site }) => {
  const opened = await openApp({ site });
  const { page } = opened;
  await ready(page, { isWaiting: false });
  await clickMenu(opened, 'Help > Check for Updates…');
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await expect(settings).toContainText('This is the newest version. Last checked today');
  await settings.getByRole('button', { name: 'Done' }).click();
  await newScript(opened);
  await page.keyboard.type('The lamp hums.');
  site.update('99.0.0', '## What’s new\n\n- **Goals** for each day');
  await clickMenu(opened, 'Help > Check for Updates…');
  const update = settings.getByRole('button', { name: 'Update Now' });
  await expect(update).toBeEnabled();
  await expect(settings.getByRole('region', { name: 'What’s new in 99.0.0' })).toHaveText('Goals for each day');
  // It's your choice, so nothing's changed until then.
  await settings.getByRole('button', { name: 'Done' }).click();
  await page.locator('.line').click();
  await page.keyboard.type(' It flickers.');
  expect(await versionOf(page)).toBe(1);
  await clickMenu(opened, 'Help > Check for Updates…');
  await update.click();
  await expect.poll(() => versionOf(page).catch(() => 0)).toBe(2);
  await expect(page.locator('.line')).toHaveText('The lamp hums. It flickers.');
  await expect(page.getByRole('status')).toContainText('You have Scripter 99.0.0 now.');
  expect(await backupsIn(opened)).toEqual(['Before 99.0.0']);
});

test('if there’s no room for a backup, it stays as it is', async ({ openApp, site }) => {
  const opened = await openApp({ site });
  const { page } = opened;
  await ready(page, { isWaiting: false });
  await newScript(opened);
  await page.keyboard.type('The lamp hums.');
  site.update();
  await page.evaluate(() => {
    const { put } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.put = function (...given) {
      if (this.name === 'sets') throw new DOMException('Full', 'QuotaExceededError');
      return put.apply(this, given);
    };
  });
  await clickMenu(opened, 'Help > Check for Updates…');
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('button', { name: 'Update Now' }).click();
  await expect(settings.getByRole('alert')).toContainText('Your films couldn’t be backed up, so nothing’s changed.');
  await expect(settings.getByRole('button', { name: 'Update Now' })).toBeEnabled();
  expect(await versionOf(page)).toBe(1);
  await settings.getByRole('button', { name: 'Done' }).click();
  await page.locator('.line').click();
  await page.keyboard.type(' It flickers.');
  await expect.poll(() => wordsIn(opened)).toEqual(['The lamp hums. It flickers.']);
});

test('it never changes while a film’s open in another tab', async ({ openFile, openApp, site }) => {
  const film = makeProject('Kettle', script([['scene', 'INT. ROOM - DAY'], ['action', 'Rain.']]));
  const opened = await openFile(film, { site });
  await ready(opened.page, { isWaiting: false });
  const second = await openApp({ folder: opened.folder });
  site.update();
  await lookAgain(second.page);
  const offer = second.page.getByRole('region', { name: 'Update' });
  await offer.getByRole('button', { name: 'Update Now' }).click();
  const settings = second.page.getByRole('dialog', { name: 'Settings' });
  await expect(settings.getByRole('alert')).toContainText('open in another tab');
  // The backup it made first isn't needed.
  await expect(settings).toContainText('There’ll be one here from your next update onwards.');
  await settings.getByRole('button', { name: 'Done' }).click();
  expect([await versionOf(opened.page), await versionOf(second.page)]).toEqual([1, 1]);
  await opened.page.close();
  await offer.getByRole('button', { name: 'Update Now' }).click();
  await expect.poll(() => versionOf(second.page).catch(() => 0)).toBe(2);
  await openFromHome(second, 'Kettle');
});

test('your films never go to the website’s server', async ({ openFile, site }) => {
  const words = 'Rain on a tin roof.';
  const opened = await openFile(makeProject('Kettle', script([['scene', 'INT. ROOM - DAY'], ['action', words]])), { site });
  const { page } = opened;
  const elsewhere: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith(site.address) && !/^(blob|data):/.test(request.url())) elsewhere.push(request.url());
  });
  await page.locator('.line').last().click();
  await page.keyboard.type('Then nothing. ');
  await expect(page.locator('.save-state')).toContainText(/^Saved at/);
  await saveTo(opened, join(newFolder(), 'Kettle.scripter'), () => clickMenu(opened, 'File > Download a Copy…'));
  await clickMenu(opened, 'File > Export…');
  await saveTo(opened, join(newFolder(), 'Kettle.pdf'), () => page.getByRole('button', { name: /^Save .*PDF/ }).click());
  await clickMenu(opened, 'Help > Check for Updates…');
  await expect(page.getByRole('dialog')).toContainText('This is the newest version');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.reload();
  await expect(page.locator('.line').first()).toBeVisible();
  await goHome(opened);
  expect(elsewhere).toEqual([]);
  // It only ever asks for the website's own files, and there's nothing with any of those questions.
  expect(site.asked.filter(({ method, sent }) => method !== 'GET' || sent > 0)).toEqual([]);
  expect(site.asked.filter(({ path }) => !/^\/(assets\/[\w.-]+|[\w-]+\.(js|json|png|txt|webmanifest))?$/.test(path))).toEqual([]);
});

test('can go on a Home Screen, with a name and an icon', async ({ openApp }) => {
  const { page } = await openApp();
  const found = await page.evaluate(async () => {
    const address = (document.querySelector('link[rel=manifest]') as HTMLLinkElement).href;
    const manifest = (await (await fetch(address)).json()) as { name: string; display: string; icons: { src: string; sizes: string }[] };
    const icons = [...manifest.icons, { src: (document.querySelector('link[rel=apple-touch-icon]') as HTMLLinkElement).href, sizes: '180x180' }];
    const sizes = [];
    for (const { src, sizes: said } of icons) {
      const image = new Image();
      image.src = new URL(src, address).href;
      await image.decode();
      sizes.push([said, `${image.naturalWidth}x${image.naturalHeight}`]);
    }
    return { name: manifest.name, display: manifest.display, sizes };
  });
  expect(found).toMatchObject({ name: 'Scripter', display: 'standalone' });
  expect(found.sizes.map(([said]) => said)).toEqual(['192x192', '512x512', '512x512', '180x180']);
  for (const [said, real] of found.sizes) expect(real).toBe(said);
});

test('from an iPhone’s Home Screen, you choose where a file goes', async ({ openFile }) => {
  const opened = await openFile(makeProject('Kettle', script([['scene', 'INT. ROOM - DAY'], ['action', 'Rain.']])));
  const { page } = opened;
  await page.addInitScript(() => {
    const given: string[] = [];
    Object.defineProperties(navigator, {
      platform: { value: 'iPhone' },
      standalone: { value: true },
      canShare: { value: () => true },
      share: {
        value: async ({ files }: { files: File[] }) => {
          if (!navigator.userActivation.isActive) throw new DOMException('Needs a tap', 'NotAllowedError');
          given.push(files[0]!.name);
        },
      },
    });
    Object.assign(window, { given });
  });
  await page.reload();
  await clickMenu(opened, 'File > Download a Copy…');
  const question = page.getByRole('dialog', { name: '“Kettle.scripter” is ready' });
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toHaveCount(0);
  await clickMenu(opened, 'File > Export Fountain…');
  await page.getByRole('dialog', { name: '“Kettle.fountain” is ready' }).getByRole('button', { name: 'Save or Share…' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { given: string[] }).given)).toEqual(['Kettle.fountain']);
  await startWritingAgain(opened);
});

/** The script's still there, and still works. */
async function startWritingAgain(opened: OpenApp): Promise<void> {
  await opened.page.locator('.line').last().click();
  await opened.page.keyboard.type('More ');
  await expect(opened.page.locator('.line').last()).toContainText('More');
}
