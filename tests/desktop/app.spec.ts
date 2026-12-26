import { createServer, type AddressInfo } from 'node:net';
import { expect } from '@playwright/test';
import { productName, version } from '../../package.json';
import { clickMenu, installedCopy, newScript, type OpenApp, start, stopSuddenly, test } from '../helpers/app';

const outsideConnections: string[] = [];

// Stands in for the internet: anything the app tries to reach arrives here and gets written down.
const recorder = createServer((socket) => {
  socket.on('error', () => {});
  socket.once('data', (data) => {
    outsideConnections.push(data.toString().split('\r\n')[0]!);
    socket.destroy();
  });
});

// These share one window, so they run in order.
test.describe.configure({ mode: 'serial' });

let opened: OpenApp;
let internet: string;

test.beforeAll(async () => {
  await new Promise<void>((ready) => recorder.listen(0, '127.0.0.1', ready));
  const { port } = recorder.address() as AddressInfo;
  internet = `--proxy-server=127.0.0.1:${port}`;
  opened = await start({ args: [internet], google: 'as built', github: 'as built', preferences: { lookForUpdates: false } });
});

test.afterAll(async () => {
  if (opened) await stopSuddenly(opened);
  recorder.close();
});

test('opens a window that shows the version', async () => {
  const { app, page } = opened;
  await expect(page).toHaveTitle(productName);
  await expect(page.getByRole('heading', { name: productName })).toBeVisible();
  await expect(page.getByText(`Version ${version}`)).toBeVisible();
  await expect
    .poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible()))
    .toBe(true);
  await page.screenshot({ path: 'test-results/window.png' });
});

test('is the right download for this Mac, opened from Applications', async () => {
  test.skip(!installedCopy || process.platform !== 'darwin', 'Only for an installed Mac copy');
  const copy = await opened.app.evaluate(({ app }) => ({
    chip: process.arch,
    isTranslated: app.runningUnderARM64Translation,
    isInApplicationsFolder: app.isInApplicationsFolder(),
  }));
  expect(copy).toEqual({ chip: process.arch, isTranslated: false, isInApplicationsFolder: true });
});

test('keeps the window locked down', async () => {
  const { app, page } = opened;
  // Electron refuses to add this bridge unless context isolation is on. Anything added to it
  // widens what the window can do, so it's listed here as well.
  expect((await page.evaluate(() => Object.keys(window.bridge))).sort()).toEqual([
    'addWriting',
    'changeFilm',
    'changePreferences',
    'chooseFolder',
    'closeFilm',
    'createFilm',
    'drive',
    'edit',
    'finishClosing',
    'forgetWriting',
    'getHome',
    'getPlaces',
    'getWriting',
    'keepBackup',
    'listBackups',
    'lookAtFilm',
    'needsCopy',
    'onCloseRequest',
    'onCommand',
    'onFileReady',
    'onHide',
    'onOpenFromOutside',
    'openFilm',
    'readBackup',
    'readImport',
    'renameFilm',
    'resetFolder',
    'save',
    'saveAs',
    'saveExport',
    'saveExports',
    'setLook',
    'setMenu',
    'setTitle',
    'showFilm',
    'showFolder',
    'showGuide',
    'showLicences',
    'start',
    'updates',
  ]);
  // These only exist when Node integration is on.
  expect(await page.evaluate(() => 'require' in window || 'process' in window)).toBe(false);

  if (process.platform !== 'linux') {
    const sandboxed = await app.evaluate(
      ({ app }) => app.getAppMetrics().find(({ type }) => type === 'Tab')?.sandboxed,
    );
    expect(sandboxed).toBe(true);
  }
});

test('Help > Open-Source Licences opens a file with every licence in it', async () => {
  const licences = await opened.app.evaluate(async ({ Menu, shell }) => {
    const path = new Promise<string>((resolve) => {
      shell.openPath = async (path) => {
        resolve(path);
        return '';
      };
    });
    const help = Menu.getApplicationMenu()!.items.find(({ label }) => label === 'Help');
    help!.submenu!.items.find(({ label }) => label === 'Open-Source Licences')!.click();
    return process.getBuiltinModule('node:fs').readFileSync(await path, 'utf8');
  });
  expect(licences).toContain('SIL OPEN FONT LICENSE');
  for (const name of ['prosemirror-view', 'pdf-lib', 'react', 'dictionary-en-au', 'fflate']) {
    expect(licences).toContain(name);
  }
});

test('refuses to load anything from the internet', async () => {
  const { page } = opened;
  const refused = await page.evaluate(() => {
    const refusal = new Promise<string>((resolve) =>
      document.addEventListener('securitypolicyviolation', (event) => resolve(event.blockedURI)),
    );
    fetch('https://example.com/').catch(() => {});
    return refusal;
  });
  expect(refused).toBe('https://example.com/');
});

test('never tries to contact the internet, even while writing and exporting', async () => {
  const { page } = opened;
  await newScript(opened);
  await page.keyboard.type('int. room - day');
  await page.keyboard.press('Enter');
  await page.keyboard.type('A mispeled word.');
  await expect(page.locator('.misspelled')).toBeVisible();
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.locator('.sheet')).toBeVisible();
  // Anything Electron does in the background happens just after it opens, so give it time to try.
  await page.waitForTimeout(5000);
  expect(outsideConnections).toEqual([]);
});

test('never turns into a web page', async () => {
  const { app, page } = opened;
  const ownPage = page.url();
  await page.evaluate(() => {
    window.open('https://example.com/');
    location.href = 'https://example.com/';
  });
  await page.waitForTimeout(500);
  expect(page.url()).toBe(ownPage);
  expect(app.windows()).toHaveLength(1);
  expect(outsideConnections).toEqual([]);
});

test('checking for updates only ever asks GitHub', async ({ openApp }) => {
  const asking = await openApp({ args: [internet], google: 'as built', github: 'as built', preferences: { lookForUpdates: false } });
  await clickMenu(asking, 'Help > Check for Updates…');
  await expect(asking.page.getByRole('alert')).toContainText('You seem to be offline');
  expect(new Set(outsideConnections)).toEqual(new Set(['CONNECT api.github.com:443 HTTP/1.1']));
});
