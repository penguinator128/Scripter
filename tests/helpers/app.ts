import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron, type ElectronApplication, type Page, test as base } from '@playwright/test';
import type { MenuItem } from 'electron';
import type { Node } from 'prosemirror-model';
import type { Preferences } from '../../src/shared/preferences';
import { packFilm, unpackFilm } from '../../src/shared/film/file';
import { filmWith, readIndex, scriptIn } from '../../src/shared/film/film';

// GitHub sets APP_PATH to test a copy that's been downloaded and installed.
// Without it, these tests open the version built from this folder.
export const installedCopy = process.env.APP_PATH;
const isMac = process.platform === 'darwin';

export const newFolder = () => mkdtempSync(join(tmpdir(), 'app-test-'));

/** Writes a script to a real project file, and gives back where it is. */
export function makeProject(name: string, doc: Node): string {
  const path = join(newFolder(), `${name}.scripter`);
  writeFileSync(path, packFilm(filmWith(doc)));
  return path;
}

/** The script that was open last in a project file. */
export function readProject(path: string): Node {
  const parts = unpackFilm(readFileSync(path));
  return scriptIn(parts, readIndex(parts).open);
}

/** Where a copy of the app that's being tested keeps new projects. It's never your real folder. */
export const projectsFolder = ({ folder }: { folder: string }) => join(folder, 'Projects');

export interface OpenApp {
  app: ElectronApplication;
  page: Page;
  /** Where this copy keeps its settings, backups and recovery files. */
  folder: string;
}

interface OpenOptions {
  folder?: string;
  args?: string[];
  /** Settings to start with, the first time a folder is used. */
  preferences?: Partial<Preferences>;
}

/** Most tests use `openApp` below, which closes everything it opened. */
export async function start({ folder = newFolder(), args = [], preferences }: OpenOptions): Promise<OpenApp> {
  const settings = join(folder, 'settings.json');
  if (!existsSync(settings)) {
    mkdirSync(folder, { recursive: true });
    writeFileSync(settings, JSON.stringify({ projectsFolder: projectsFolder({ folder }), ...preferences }));
  }
  const all = [`--user-data-dir=${folder}`, ...args];
  if (!installedCopy) all.unshift('.');
  // Linux test machines don't allow Chromium's sandbox. Macs and Windows do, and it's checked.
  if (process.platform === 'linux') all.push('--no-sandbox');
  const app = await _electron.launch({ executablePath: installedCopy, args: all });
  const page = await app.firstWindow();
  page.setDefaultTimeout(5000);
  return { app, page, folder };
}

/** Ends the app at once, the way a crash or a power cut would. Nothing gets a chance to save. */
export async function stopSuddenly({ app }: OpenApp): Promise<void> {
  const stopped = app.waitForEvent('close');
  const running = app.process();
  // On Windows, Playwright opens the app from a command window, so this stops that and the app too.
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', `${running.pid}`, '/T', '/F']);
  else running.kill('SIGKILL');
  await stopped;
}

/** Opens the app with its own empty settings folder, so tests never touch real projects. */
export const test = base.extend<{
  openApp: (options?: OpenOptions) => Promise<OpenApp>;
  /** Opens a project file, and waits until it's on the page. */
  openFile: (path: string, folder?: string) => Promise<OpenApp>;
}>({
  openApp: async ({}, use) => {
    const stillOpen = new Set<OpenApp>();
    await use(async (options = {}) => {
      const opened = await start(options);
      stillOpen.add(opened);
      opened.app.on('close', () => stillOpen.delete(opened));
      return opened;
    });
    for (const opened of stillOpen) await stopSuddenly(opened);
  },
  openFile: async ({ openApp }, use) => {
    await use(async (path, folder) => {
      const opened = await openApp({ folder, args: [path] });
      await opened.page.locator('.line').first().waitFor();
      return opened;
    });
  },
});

/** Starts a new script from the first screen, and waits until you could type in it. */
export async function newScript({ page }: OpenApp): Promise<void> {
  await page.getByRole('button', { name: 'New Script' }).click();
  await page.locator('.ProseMirror-focused').waitFor();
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

/** Moves the cursor to the start or end of the row. A Mac uses Command and an arrow for this. */
export const goToRowStart = ({ page }: OpenApp) => page.keyboard.press(isMac ? 'Meta+ArrowLeft' : 'Home');
export const goToRowEnd = ({ page }: OpenApp) => page.keyboard.press(isMac ? 'Meta+ArrowRight' : 'End');

/** The words on the page, one entry for each line. */
export const linesOnPage = ({ page }: OpenApp) =>
  page.locator('.line').evaluateAll((lines) =>
    lines.map((line) => {
      const copy = line.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('.page-break').forEach((pageBreak) => pageBreak.remove());
      return copy.textContent;
    }),
  );

/** Asks the window to close, the way its close button does. */
export const closeWindow = ({ app }: OpenApp) =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close());
