import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { productName } from '../../package.json' with { type: 'json' };
import { clickMenu, clickToClose, installedCopy, newScript, test } from '../helpers/app';

// GitHub's computers have the finished download in this folder, and have installed the app from it.
const { platform } = process;
const isWindows = platform === 'win32';
const downloads = 'download';
test.skip(!process.env.CI || !installedCopy || !existsSync(downloads), 'Only for a finished download on one of GitHub’s computers');

const run = (program: string, ...args: string[]) => execFileSync(program, args, { encoding: 'utf8' });
const isRunning = () => run('tasklist', '/FI', `IMAGENAME eq ${productName}.exe`).includes(productName);

test('the real download goes in the way it will for everyone', async ({ openApp, github }) => {
  test.setTimeout(240_000);
  const name = readdirSync(downloads).find((name) => /\.(exe|dmg)$/.test(name))!;
  github.publish('99.0.0', { file: readFileSync(join(downloads, name)) });
  const opened = await openApp({ github });
  const { app, page } = opened;
  await newScript(opened);
  await page.keyboard.type('The lamp hums.');
  await clickMenu(opened, 'Help > Check for Updates…');
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('button', { name: /^Download/ }).click();
  const install = settings.getByRole('button', { name: /^Back Up and/ });
  await expect(install).toBeEnabled({ timeout: 90_000 });
  const before = statSync(installedCopy!).ctimeMs;
  const disksBefore = isWindows ? [] : readdirSync('/Volumes');
  // Windows would ask if it should run, and there's nobody here to say yes. That it's marked so that
  // Windows does ask is checked in tests/desktop/updates.spec.ts.
  await app.evaluate(({ shell }, isWindows) => {
    const { openPath } = shell;
    shell.openPath = async (path) => {
      if (isWindows) process.getBuiltinModule('node:fs').writeFileSync(`${path}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=0\r\n');
      return openPath(path);
    };
  }, isWindows);
  const closed = app.waitForEvent('close');
  await clickToClose(install);
  await closed;

  if (isWindows) {
    // It installs by itself and opens the new version, which takes the old one's place.
    const isIn = () => existsSync(installedCopy!) && statSync(installedCopy!).ctimeMs > before && isRunning();
    await expect.poll(isIn, { timeout: 120_000 }).toBe(true);
    run('taskkill', '/IM', `${productName}.exe`, '/T', '/F');
  } else {
    // The disk opens in Finder, with the app in it.
    const disk = () => readdirSync('/Volumes').find((name) => name.startsWith(productName) && !disksBefore.includes(name));
    await expect.poll(disk, { timeout: 60_000 }).toBeTruthy();
    const place = join('/Volumes', disk()!);
    expect(readdirSync(place)).toEqual(expect.arrayContaining([`${productName}.app`, 'Applications']));
    run('hdiutil', 'detach', place, '-force');
  }
});
