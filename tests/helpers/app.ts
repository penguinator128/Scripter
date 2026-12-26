import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { unzipSync } from 'fflate';
import { _electron, type Browser, type BrowserContext, type ElectronApplication, expect, type Locator, type Page, test as base } from '@playwright/test';
import type { MenuItem } from 'electron';
import type { Node } from 'prosemirror-model';
import { version } from '../../package.json' with { type: 'json' };
import type { Preferences } from '../../src/shared/preferences';
import { packFilm, unpackFilm } from '../../src/shared/film/file';
import { filmWith, readIndex, scriptIn } from '../../src/shared/film/film';
import type { Parts } from '../../src/shared/film/parts';
import type { WritingDays } from '../../src/shared/writing/days';
import { websiteWithGoogle } from './addresses';
import { PretendGitHub } from './github';
import { PretendGoogle } from './google';
import { pretendInBrowser } from './google-in-browser';
import type { Site } from './site';
import { pretendToBeTouched, type TouchScreen, touchScreens } from './touch';

// GitHub sets APP_PATH to test a copy that's been downloaded and installed.
// Without it, these tests open the version built from this folder.
export const installedCopy = process.env.APP_PATH;
/** How long to wait for something. GitHub's computers can be slow. */
const patience = process.env.CI ? 15_000 : 5000;
const isMac = process.platform === 'darwin';

export const newFolder = () => mkdtempSync(join(tmpdir(), 'app-test-'));

/** Writes a script to a real project file, and gives back where it is. */
export function makeProject(name: string, doc: Node): string {
  const path = join(newFolder(), `${name}.scripter`);
  writeFileSync(path, packFilm(filmWith(doc)));
  return path;
}

/** The script that was open last in a project file. */
export const readProject = (path: string): Node => openScript(unpackFilm(readFileSync(path)));
const openScript = (parts: Parts) => scriptIn(parts, readIndex(parts).open);

/** Where a copy of the app that's being tested keeps new projects. It's never your real folder. */
export const projectsFolder = ({ folder }: { folder: string }) => join(folder, 'Projects');

/** The desktop app or the website, open and ready to use. Most of this file works with both. */
export interface OpenApp {
  isWebsite: boolean;
  /** The desktop app itself. A test that runs on the website too can't use this. */
  app: ElectronApplication;
  page: Page;
  /** Where this copy keeps its settings, backups and recovery files. The website has a browser of its own for each. */
  folder: string;
  /** The project file it was opened with. */
  path?: string;
  /** What it's being used on, if that has a touch screen. */
  screen?: TouchScreen;
}

export interface OpenOptions {
  folder?: string;
  args?: string[];
  /** Settings to start with, the first time a folder is used. */
  preferences?: Partial<Preferences>;
  /** What was written on the days before, the first time a folder is used. */
  writing?: WritingDays;
  /** Without one, the app has no way to sign in, even if it was built with an ID. 'as built' leaves it alone. */
  google?: PretendGoogle | 'as built';
  /** Where the desktop app looks for new versions, and which computer it thinks it's on. Without one, it's as if it's offline. */
  github?: PretendGitHub | 'as built';
  computer?: 'win32' | 'darwin';
  /** The version that was used last, if it wasn't this one. */
  lastVersion?: string;
  /** The website on a server of its own, where it can keep itself in the browser to use without the internet. */
  site?: Site;
  /** The website on an iPad or a phone. Tap things there, because a click counts as a mouse. */
  screen?: TouchScreen;
  /** Whether that's one of Apple's. */
  isApple?: boolean;
}

/** Opens the desktop app. Most tests use `openApp` below, which closes everything it opened. */
export async function start(options: OpenOptions): Promise<OpenApp> {
  const { folder = newFolder(), args = [], preferences, writing, google, github, computer, lastVersion } = options;
  const settings = join(folder, 'settings.json');
  if (!existsSync(settings)) {
    mkdirSync(folder, { recursive: true });
    writeFileSync(settings, JSON.stringify({ projectsFolder: projectsFolder({ folder }), ...preferences }));
    if (writing) writeFileSync(join(folder, 'writing.json'), JSON.stringify(writing));
  }
  const memory = join(folder, 'updates.json');
  if (lastVersion || !existsSync(memory)) writeFileSync(memory, JSON.stringify({ version: lastVersion ?? version }));
  const all = [`--user-data-dir=${folder}`, ...args];
  if (google !== 'as built') all.push(`--google-stand-in=${google ? await google.listen() : 'none'}`);
  if (github !== 'as built') all.push(`--github-stand-in=${github ? [await github.listen(), computer].filter(Boolean).join('/') : 'none'}`);
  if (!installedCopy) all.unshift('.');
  // Linux test machines don't allow Chromium's sandbox. Macs and Windows do, and it's checked.
  if (process.platform === 'linux') all.push('--no-sandbox');
  const app = await _electron.launch({ executablePath: installedCopy, args: all });
  const page = await app.firstWindow();
  page.setDefaultTimeout(patience);
  // Google's page isn't really shown in the web browser. `signIn` visits it instead.
  if (google instanceof PretendGoogle) {
    await app.evaluate(({ shell }) => {
      shell.openExternal = async (page) => void Object.assign(globalThis, { signInPage: page });
    });
  }
  return { isWebsite: false, app, page, folder };
}

/** Presses a button on the pretend Google's page. When it's in a window of its own, that closes at once. */
export const answerGoogle = (window: Page, button: 'Continue' | 'Cancel'): Promise<void> =>
  clickToClose(window.getByRole('button', { name: button }));

/** Clicks something that closes its window. That can be gone before the click's been answered. */
export async function clickToClose(button: Locator): Promise<void> {
  await button.click().catch((error) => {
    if (!String(error).includes('has been closed')) throw error;
  });
}

/** Comes back to the window or the tab from somewhere else. */
export const comeBack = (page: Page): Promise<boolean> => page.evaluate(() => window.dispatchEvent(new Event('focus')));

/** Signs in to the pretend Google: in a window of its own on the website, and in your web browser from the desktop app. */
export async function signIn(opened: OpenApp, act = () => opened.page.getByRole('button', { name: 'Sign in with Google' }).click()): Promise<void> {
  const { isWebsite, page } = opened;
  if (isWebsite) {
    const opening = page.waitForEvent('popup');
    await act();
    await answerGoogle(await opening, 'Continue');
  } else {
    const { app } = opened;
    await app.evaluate(() => Object.assign(globalThis, { signInPage: '' }));
    await act();
    const signInPage = () => app.evaluate(() => (globalThis as unknown as { signInPage: string }).signInPage);
    await expect.poll(signInPage).not.toBe('');
    await fetch(await signInPage());
  }
  await page.getByText('Signed in as robin@example.com.').waitFor();
}

/** Opens the website in a new tab. */
async function visit(context: BrowserContext, folder: string, { preferences, writing }: OpenOptions): Promise<OpenApp> {
  const page = await context.newPage();
  page.setDefaultTimeout(patience);
  await page.goto('/');
  await page.locator('.home').waitFor();
  if (preferences || writing) {
    await page.evaluate(async ([change, days]) => {
      await window.bridge.changePreferences(change);
      await window.bridge.addWriting(days);
    }, [preferences ?? {}, writing ?? {}] as const);
    await page.reload();
    await page.locator('.home').waitFor();
  }
  const opened = { isWebsite: true, page, folder } as OpenApp;
  Object.defineProperty(opened, 'app', { get: () => { throw new Error('The website has no desktop app'); } });
  return opened;
}

/** Ends the app at once, the way a crash or a power cut would. Nothing gets a chance to save. */
export async function stopSuddenly(opened: OpenApp): Promise<void> {
  if (opened.isWebsite) return opened.page.close();
  const { app } = opened;
  const stopped = app.waitForEvent('close');
  const running = app.process();
  // On Windows, Playwright opens the app from a command window, so this stops that and the app too.
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', `${running.pid}`, '/T', '/F']);
  else running.kill('SIGKILL');
  await stopped;
}

/** Closes the window or the tab in the usual way, once everything's saved. */
export async function closeApp(opened: OpenApp): Promise<void> {
  if (opened.isWebsite) return opened.page.close();
  const closed = opened.app.waitForEvent('close');
  await opened.app.evaluate(({ app }) => app.on('window-all-closed', () => app.quit()));
  await closeWindow(opened);
  await closed;
}

/** Opens the app with its own empty settings folder, so tests never touch real projects. */
export const test = base.extend<{
  /** Somewhere to sign in that's nothing to do with the real one. */
  google: PretendGoogle;
  /** Somewhere to find new versions, with none to start with. */
  github: PretendGitHub;
  openApp: (options?: OpenOptions) => Promise<OpenApp>;
  /** Opens a film's file, and goes to its script unless you'd like to stay on the film's own page. */
  openFile: (path: string, options?: OpenOptions & { staysOnFilmPage?: boolean }) => Promise<OpenApp>;
}, {
  /** Set by playwright.website.config.ts, so the same tests run on both versions. */
  isWebsite: boolean;
  /** The browser the website opens in. The desktop app doesn't need one. */
  visitor: Browser | null;
}>({
  isWebsite: [false, { option: true, scope: 'worker' }],
  visitor: [
    async ({ isWebsite, browserName, launchOptions, playwright }, use) => {
      const browser = isWebsite ? await playwright[browserName].launch(launchOptions) : null;
      await use(browser);
      await browser?.close();
    },
    { scope: 'worker' },
  ],
  google: async ({}, use) => {
    const google = new PretendGoogle();
    await use(google);
    await google.stop();
  },
  github: async ({}, use) => {
    const github = new PretendGitHub();
    await github.listen();
    await use(github);
    await github.stop();
  },
  openApp: async ({ visitor, baseURL }, use) => {
    if (visitor) {
      const contexts = new Map<string, BrowserContext>();
      await use(async ({ folder = newFolder(), preferences, writing, google, site, screen, isApple = false } = {}) => {
        const isFirst = !contexts.has(folder);
        if (isFirst) {
          const isPretend = google instanceof PretendGoogle;
          const address = site ? site.address : isPretend ? websiteWithGoogle.address : baseURL;
          // Each test has a browser of its own, and keeping the whole website in every one would be slow.
          const serviceWorkers = site ? 'allow' : 'block';
          const size = screen ? { viewport: touchScreens[screen], hasTouch: true, isMobile: true } : { viewport: { width: 1320, height: 860 } };
          const context = await visitor.newContext({ baseURL: address, ...size, serviceWorkers });
          contexts.set(folder, context);
          if (screen) await pretendToBeTouched(context, isApple);
          if (isPretend) await pretendInBrowser(context, google);
        }
        return Object.assign(await visit(contexts.get(folder)!, folder, isFirst ? { preferences, writing } : {}), { screen });
      });
      for (const context of contexts.values()) await context.close();
      return;
    }
    const stillOpen = new Set<OpenApp>();
    await use(async (options = {}) => {
      const opened = await start(options);
      stillOpen.add(opened);
      opened.app.on('close', () => stillOpen.delete(opened));
      return opened;
    });
    for (const opened of stillOpen) await stopSuddenly(opened);
  },
  openFile: async ({ openApp, isWebsite }, use) => {
    await use(async (path, options) => {
      const opened = await openApp({ ...options, args: [path] });
      if (isWebsite) await chooseFile(opened, path, () => opened.page.getByRole('button', { name: 'Open…' }).click());
      await opened.page.locator('.film-page').waitFor();
      if (!options?.staysOnFilmPage) await startWriting(opened);
      return Object.assign(opened, { path });
    });
  },
});

/** Goes from a film's own page to its script, and waits until you could type in it. */
export async function startWriting({ page, screen }: OpenApp): Promise<void> {
  const start = page.locator('#start-writing');
  if (!screen) {
    await start.click();
    return page.locator('.ProseMirror-focused').waitFor();
  }
  // The on-screen keyboard would cover half of the script, so it waits until you tap where you'd like to write.
  await start.tap();
  await page.locator('.ProseMirror').waitFor();
}

/** Starts a new film from the first screen, and goes to its script. */
export async function newScript(opened: OpenApp): Promise<void> {
  await opened.page.getByRole('button', { name: 'New Film' }).click();
  await startWriting(opened);
}

/** Goes from the script to the film's page, and from there to the first screen. */
export async function goHome({ page }: OpenApp): Promise<void> {
  if (await page.locator('.workspace').isVisible()) await page.getByRole('button', { name: 'Film Page' }).click();
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await page.locator('.home').waitFor();
}

/** Opens a film from the first screen, and goes to its script. */
export async function openFromHome(opened: OpenApp, name: string): Promise<void> {
  await filmCard(opened, name).click();
  await startWriting(opened);
}

/** A film on the first screen. */
export const filmCard = ({ page }: OpenApp, name: string) =>
  page.locator('.home .film').filter({ has: page.getByText(name, { exact: true }) });

/** Clicks something in the menu bar, such as "File > Save As…". */
export async function clickMenu(opened: OpenApp, path: string): Promise<void> {
  const labels = path.split(' > ');
  if (opened.isWebsite) {
    const { page } = opened;
    await page.getByRole('menubar').getByRole('menuitem', { name: labels[0], exact: true }).click();
    for (const label of labels.slice(1)) {
      await page.locator('.menu-list button > span:first-child').getByText(label, { exact: true }).last().click();
    }
    return;
  }
  await opened.app.evaluate(async ({ BrowserWindow, Menu }, labels) => {
    let items = Menu.getApplicationMenu()!.items;
    let found: MenuItem | undefined;
    for (const label of labels) {
      found = items.find((item) => item.label === label);
      items = found?.submenu?.items ?? [];
    }
    if (!found?.enabled) throw new Error(`${labels.join(' > ')} isn't available`);
    found.click();
    // The window hears about it a moment later. This gets there after that does, so nothing the test
    // does next can get in first.
    await BrowserWindow.getAllWindows()[0]?.webContents.executeJavaScript('0').catch(() => {});
  }, labels);
}

/** Where Settings is in the menu bar. A Mac keeps it in the app's own menu. */
export const settingsMenu = ({ isWebsite }: OpenApp): string =>
  process.platform === 'darwin' && !isWebsite ? 'Scripter > Settings…' : 'File > Settings…';

/** Answers the next "where should this go?" question without showing it. Null means Cancel. */
export async function answerSaveDialog({ app }: OpenApp, path: string | null): Promise<void> {
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () =>
      ({ canceled: filePath === null, filePath: filePath ?? '' }) as never;
  }, path);
}

/** Does something that saves a file, and puts it at `path`. The website downloads it instead of asking where. */
export async function saveTo(opened: OpenApp, path: string, act: () => Promise<void>): Promise<void> {
  if (!opened.isWebsite) {
    await answerSaveDialog(opened, path);
    return act();
  }
  const download = opened.page.waitForEvent('download');
  await act();
  await (await download).saveAs(path);
}

/** The same for several files at once, and gives back what each one's called. The website puts them in one zip. */
export async function saveSeveral(opened: OpenApp, act: () => Promise<void>): Promise<{ folder: string; names: string[] }> {
  const folder = join(newFolder(), 'Exports');
  mkdirSync(folder);
  if (opened.isWebsite) {
    const download = opened.page.waitForEvent('download');
    await act();
    const zip = join(newFolder(), 'all.zip');
    await (await download).saveAs(zip);
    for (const [name, contents] of Object.entries(unzipSync(readFileSync(zip)))) writeFileSync(join(folder, name), contents);
  } else {
    await opened.app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] }) as never;
    }, folder);
    await act();
    await opened.page.getByRole('dialog').waitFor({ state: 'hidden' });
  }
  return { folder, names: readdirSync(folder).sort() };
}

/** Does something that asks for a file, and chooses the one at `path`. */
export async function chooseFile(opened: OpenApp, path: string, act: () => Promise<void>): Promise<void> {
  if (!opened.isWebsite) {
    await opened.app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }) as never;
    }, path);
    return act();
  }
  const chooser = opened.page.waitForEvent('filechooser');
  await act();
  await (await chooser).setFiles(path);
}

/** The words for an export that's finished. */
export const savedText = ({ isWebsite }: OpenApp, name: string) => `${isWebsite ? 'Downloaded' : 'Saved'} ${name}`;

interface SavedFilm {
  name: string;
  parts: Parts;
  pictures: string[];
}

/** The films in the website's own storage, the last one opened first. */
export async function filmsInBrowser(page: Page): Promise<SavedFilm[]> {
  const films = await page.evaluate(async () => {
    const answerTo = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const database = await answerTo(indexedDB.open('scripter'));
    const stores = database.transaction(['films', 'parts']);
    const films = await answerTo(stores.objectStore('films').getAll());
    const parts = await answerTo(stores.objectStore('parts').getAll());
    database.close();
    return films
      .sort((a, b) => b.openedAt - a.openedAt)
      .map(({ id, name, pictures }) => ({
        name: name as string,
        pictures: pictures as string[],
        texts: parts.filter(({ owner }) => owner === id).map(({ name, bytes }): [string, string] => [name, new TextDecoder().decode(bytes)]),
      }));
  });
  return films.map(({ name, pictures, texts }) => ({
    name,
    pictures,
    parts: Object.fromEntries(texts.map(([part, text]) => [part, new TextEncoder().encode(text)])),
  }));
}

/**
 * The script that's open, as it's saved right now: in its file, or in the browser on the website.
 * A film that wasn't opened from a file needs its name as well.
 */
export async function savedScript({ isWebsite, page, path, folder }: OpenApp, madeHere?: string): Promise<Node> {
  if (isWebsite) return openScript((await filmsInBrowser(page))[0]!.parts);
  return readProject(madeHere ? join(projectsFolder({ folder }), `${madeHere}.scripter`) : path!);
}

/** The names of the films Scripter has made, in the projects folder or in the browser. */
export async function savedFilms(opened: OpenApp): Promise<string[]> {
  if (opened.isWebsite) return (await filmsInBrowser(opened.page)).map(({ name }) => name).sort();
  const folder = projectsFolder(opened);
  if (!existsSync(folder)) return [];
  // While a film's being saved, there's a second file beside it for a moment.
  const files = readdirSync(folder).filter((file) => file.endsWith('.scripter'));
  return files.map((file) => basename(file, '.scripter')).sort();
}

/** Your settings as they're saved right now. */
export async function savedSettings({ isWebsite, page, folder }: OpenApp): Promise<Preferences> {
  const text = isWebsite ? await page.evaluate(() => localStorage.getItem('settings')) : readFileSync(join(folder, 'settings.json'), 'utf8');
  return JSON.parse(text!) as Preferences;
}

/** Changes the size of what's inside the window. */
export async function resize(opened: OpenApp, width: number, height: number): Promise<void> {
  if (opened.isWebsite) return opened.page.setViewportSize({ width, height });
  await opened.app.evaluate(
    ({ BrowserWindow }, [width, height]) => BrowserWindow.getAllWindows()[0]!.setContentSize(width!, height!),
    [width, height],
  );
}

/** Presses a shortcut written as "Mod+Shift+F", where Mod is Command on a Mac and Ctrl elsewhere. */
export async function press({ isWebsite, page }: OpenApp, keys: string): Promise<void> {
  // The website goes by what the browser says it's running on.
  const usesCommand = isWebsite ? await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform)) : isMac;
  await page.keyboard.press(keys.replace('Mod', usesCommand ? 'Meta' : 'Control'));
}

/** Pastes straight into the page, so tests running side by side don't share one clipboard. */
export const paste = ({ page }: OpenApp, text: string, html = '') =>
  page.locator('.ProseMirror').evaluate(
    async (script, [text, html]) => {
      // The script hears where the cursor is a moment after it's moved, and this can be quicker than any person.
      await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', text!);
      if (html) clipboardData.setData('text/html', html);
      script.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    },
    [text, html],
  );
/** Moves the cursor to the start or end of the row. A Mac uses Command and an arrow for this. */
export const goToRowStart = ({ page }: OpenApp) => page.keyboard.press(isMac ? 'Meta+ArrowLeft' : 'Home');
export const goToRowEnd = ({ page }: OpenApp) => page.keyboard.press(isMac ? 'Meta+ArrowRight' : 'End');

/** Chooses something from a drop-down in a table. What's in one is only there once you're about to open it. */
export async function chooseIn(box: Locator, choice: string | { label: string }): Promise<void> {
  await box.focus();
  await box.selectOption(choice);
}

/** The words on the page, one entry for each line. */
export const linesOnPage = ({ page }: OpenApp) =>
  page.locator('.line').evaluateAll((lines) =>
    lines.map((line) => {
      const copy = line.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('.page-break, .tone-note').forEach((drawn) => drawn.remove());
      return copy.textContent;
    }),
  );

/** Where some words in the script are on the screen. */
export const placeOf = ({ page }: OpenApp, text: string) =>
  page.locator('.ProseMirror').evaluate((script, text) => {
    for (const line of script.querySelectorAll('.line')) {
      // Part of a line can be bold or highlighted, so its words can be in several pieces.
      const pieces: { node: globalThis.Node; from: number; to: number }[] = [];
      const inLine = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      let words = '';
      while (inLine.nextNode()) {
        const node = inLine.currentNode;
        pieces.push({ node, from: words.length, to: words.length + node.textContent!.length });
        words += node.textContent;
      }
      const from = words.indexOf(text);
      if (from < 0) continue;
      const to = from + text.length;
      const range = document.createRange();
      const [first, last] = [pieces.find((piece) => from < piece.to)!, pieces.find((piece) => to <= piece.to)!];
      range.setStart(first.node, from - first.from);
      range.setEnd(last.node, to - last.from);
      const { left, right, top, bottom } = range.getBoundingClientRect();
      return { left, right, x: (left + right) / 2, y: (top + bottom) / 2 };
    }
    throw new Error(`“${text}” isn't on the page`);
  }, text);

/** A small picture file, drawn in the page. */
export async function smallPicture({ page }: OpenApp, name: string) {
  const picture = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 32, height: 18 });
    const pen = canvas.getContext('2d')!;
    pen.fillStyle = '#c33';
    pen.fillRect(0, 0, 32, 18);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  return { name, mimeType: 'image/png', buffer: Buffer.from(picture, 'base64') };
}

/** Selects some words the way you would, by dragging across them. Gives back where they are. */
export async function selectWords(opened: OpenApp, text: string): Promise<{ x: number; y: number }> {
  const { mouse } = opened.page;
  const { left, right, x, y } = await placeOf(opened, text);
  // The computer has a pointer of its own. When another test's window opens under it, it says it's moved
  // there with nothing pressed, which would stop this partway through.
  await opened.page.evaluate(() => {
    const ignore = (event: MouseEvent) => event.buttons === 0 && event.stopImmediatePropagation();
    window.addEventListener('mousedown', () => window.addEventListener('mousemove', ignore, true), { capture: true, once: true });
    window.addEventListener('mouseup', () => window.removeEventListener('mousemove', ignore, true), { capture: true, once: true });
  });
  await mouse.move(left + 1, y);
  await mouse.down();
  await mouse.move(right - 1, y, { steps: 4 });
  await mouse.up();
  // The browser says what's selected a moment later.
  await opened.page.evaluate(() => new Promise(requestAnimationFrame));
  return { x, y };
}

/** Asks the window to close, the way its close button does. */
export const closeWindow = ({ app }: OpenApp) =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close());
