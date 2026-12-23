import { createServer, type AddressInfo } from 'node:net';
import { _electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { homepage, productName, version } from '../../package.json';

// GitHub sets APP_PATH to test a copy that's been downloaded and installed.
// Without it, these tests open the version built from this folder.
const installedCopy = process.env.APP_PATH;

const outsideConnections: string[] = [];

// Stands in for the internet: anything the app tries to reach arrives here and gets written down.
const recorder = createServer((socket) => {
  socket.on('error', () => {});
  socket.once('data', (data) => {
    outsideConnections.push(data.toString().split('\r\n')[0]!);
    socket.destroy();
  });
});

let app: ElectronApplication;
let page: Page;

test.beforeAll(async () => {
  await new Promise<void>((ready) => recorder.listen(0, '127.0.0.1', ready));
  const { port } = recorder.address() as AddressInfo;

  const args = [`--proxy-server=127.0.0.1:${port}`];
  if (!installedCopy) args.push('.');
  // Linux test machines don't allow Chromium's sandbox. Macs and Windows do, and it's checked below.
  if (process.platform === 'linux') args.push('--no-sandbox');

  app = await _electron.launch({ executablePath: installedCopy, args });
  page = await app.firstWindow();
});

test.afterAll(async () => {
  await app?.close();
  recorder.close();
});

test('opens a window that shows the version', async () => {
  await expect(page).toHaveTitle(productName);
  await expect(page.getByRole('heading', { name: `${productName} is working` })).toBeVisible();
  await expect(page.getByText(version, { exact: true })).toBeVisible();
  await expect
    .poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible()))
    .toBe(true);
  await page.screenshot({ path: 'test-results/window.png' });
});

test('is the right download for this Mac, opened from Applications', async () => {
  test.skip(!installedCopy || process.platform !== 'darwin', 'Only for an installed Mac copy');
  const chip = process.arch === 'arm64' ? 'Macs with Apple silicon' : 'Macs with an Intel processor';
  await expect(page.getByText(chip)).toBeVisible();
  await expect(page.getByText('Applications folder', { exact: true })).toBeVisible();
});

test('keeps the window locked down', async () => {
  // Electron refuses to add this bridge unless context isolation is on.
  expect(await page.evaluate(() => Object.keys(window.bridge))).toEqual(['getInstallFacts']);
  // These only exist when Node integration is on.
  expect(await page.evaluate(() => 'require' in window || 'process' in window)).toBe(false);

  if (process.platform !== 'linux') {
    const sandboxed = await app.evaluate(
      ({ app }) => app.getAppMetrics().find(({ type }) => type === 'Tab')?.sandboxed,
    );
    expect(sandboxed).toBe(true);
  }
});

test('Help > Check for Updates opens the Releases page in the browser', async () => {
  const opened = await app.evaluate(({ Menu, shell }) => {
    const pages: string[] = [];
    shell.openExternal = async (page) => {
      pages.push(page);
    };
    const help = Menu.getApplicationMenu()!.items.find(({ label }) => label === 'Help');
    help!.submenu!.items.find(({ label }) => label === 'Check for Updates')!.click();
    return pages;
  });
  expect(opened).toEqual([`${homepage}/releases`]);
});

test('refuses to load anything from the internet', async () => {
  const refused = await page.evaluate(() => {
    const refusal = new Promise<string>((resolve) =>
      document.addEventListener('securitypolicyviolation', (event) => resolve(event.blockedURI)),
    );
    fetch('https://example.com/').catch(() => {});
    return refusal;
  });
  expect(refused).toBe('https://example.com/');
});

test('never turns into a web page', async () => {
  const ownPage = page.url();
  await page.evaluate(() => {
    window.open('https://example.com/');
    location.href = 'https://example.com/';
  });
  await page.waitForTimeout(500);
  expect(page.url()).toBe(ownPage);
  expect(app.windows()).toHaveLength(1);
});

test('never tries to contact the internet by itself', async () => {
  // Anything Electron does in the background happens just after it opens, so give it time to try.
  await page.waitForTimeout(5000);
  expect(outsideConnections).toEqual([]);
});
