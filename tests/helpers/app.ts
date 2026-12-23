import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron, type ElectronApplication, type Page } from '@playwright/test';
import type { MenuItem } from 'electron';

// GitHub sets APP_PATH to test a copy that's been downloaded and installed.
// Without it, these tests open the version built from this folder.
export const installedCopy = process.env.APP_PATH;
const isMac = process.platform === 'darwin';

export const newFolder = () => mkdtempSync(join(tmpdir(), 'app-test-'));

export interface OpenApp {
  app: ElectronApplication;
  page: Page;
  /** Where this copy keeps its settings, backups and recovery files. */
  folder: string;
}

/** Opens the app with its own empty settings folder, so tests never touch real projects. */
export async function openApp(options: { folder?: string; args?: string[] } = {}): Promise<OpenApp> {
  const folder = options.folder ?? newFolder();
  const args = [`--user-data-dir=${folder}`, ...(options.args ?? [])];
  if (!installedCopy) args.unshift('.');
  // Linux test machines don't allow Chromium's sandbox. Macs and Windows do, and it's checked.
  if (process.platform === 'linux') args.push('--no-sandbox');
  const app = await _electron.launch({ executablePath: installedCopy, args });
  return { app, page: await app.firstWindow(), folder };
}

/** Clicks something in the menu bar, such as "File > Save As…". */
export async function clickMenu({ app }: OpenApp, path: string): Promise<void> {
  await app.evaluate(({ Menu }, labels) => {
    let items = Menu.getApplicationMenu()!.items;
    let found: MenuItem | undefined;
    for (const label of labels) {
      found = items.find((item) => item.label === label);
      items = found?.submenu?.items ?? [];
    }
    if (!found?.enabled) throw new Error(`${labels.join(' > ')} isn't available`);
    found.click();
  }, path.split(' > '));
}

/** Answers the next "where should this go?" question without showing it. Null means Cancel. */
export async function answerSaveDialog({ app }: OpenApp, path: string | null): Promise<void> {
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () =>
      ({ canceled: filePath === null, filePath: filePath ?? '' }) as never;
  }, path);
}

/** Answers questions such as "Do you want to save?" by the text on the button. */
export async function answerQuestions({ app }: OpenApp, button: string): Promise<void> {
  await app.evaluate(({ dialog }, button) => {
    dialog.showMessageBox = async (...details: unknown[]) => {
      const { buttons } = details.at(-1) as { buttons: string[] };
      return { response: buttons.indexOf(button), checkboxChecked: false } as never;
    };
  }, button);
}

const modifier = isMac ? 'Meta' : 'Control';

/** Presses a shortcut written as "Mod+Shift+F", where Mod is Command on a Mac and Ctrl elsewhere. */
export const press = ({ page }: OpenApp, keys: string) =>
  page.keyboard.press(keys.replace('Mod', modifier));

/** Types whole lines, with Enter between them. */
export async function typeLines({ page }: OpenApp, lines: string[]): Promise<void> {
  for (const [index, line] of lines.entries()) {
    if (index > 0) await page.keyboard.press('Enter');
    await page.keyboard.type(line);
  }
}
