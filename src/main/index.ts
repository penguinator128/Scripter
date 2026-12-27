import { join } from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  type MenuItemConstructorOptions,
  nativeTheme,
  powerMonitor,
  session,
  shell,
} from 'electron';
import { homepage, name as fixedName } from '../../package.json';
import type { StartInfo } from '../shared/bridge';
import { coloursFor, lookOf } from '../shared/appearance';
import { type Command, type MenuState, startingMenu } from '../shared/commands';
import { extension } from '../shared/film/names';
import type { Preferences } from '../shared/preferences';
import { shortcutsWith } from '../shared/shortcuts';
import { answerFor } from './answer';
import { installAdvice } from './install-advice';
import { menuTemplate } from './menu';
import { Projects } from './projects';
import { PreferenceFile } from './storage/preferences';
import { WritingFile } from './storage/writing';
import { Updates } from './updates';

const isMac = process.platform === 'darwin';
const guidePage = `${homepage}#readme`;

let window: BrowserWindow | null = null;
let isQuitting = false;
let isReadyToClose = false;
let closingTimer: NodeJS.Timeout | undefined;

// Named after the lower-case name in package.json, which never changes. If the app is renamed one
// day, it still finds your settings, backups and recovery copies.
if (!app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', join(app.getPath('appData'), fixedName));
}
const dataFolder = app.getPath('userData');
const preferences = new PreferenceFile(join(dataFolder, 'settings.json'));
const writing = new WritingFile(join(dataFolder, 'writing.json'));
const projects = new Projects(dataFolder, preferences, writing, () => window);
const updates = new Updates({
  folder: dataFolder,
  preferences,
  backups: projects.updateBackups,
  openFilm: () => projects.openNow,
  onChange: () => projects.drive?.sync.hurry(),
  getWindow: () => window,
  finish: () => Promise.all([preferences.finish(), writing.finish(), projects.drive?.finish(5000)]),
  leave: async () => {
    await projects.forgetOpen().catch(() => {});
    app.exit(0);
  },
});
projects.beforeUpdate = () => updates.film;

/** The menus while no script is open. */
const emptyMenu = (): MenuState => ({
  ...startingMenu,
  recent: projects.recent(),
  shortcuts: shortcutsWith(preferences.current.shortcuts),
});
let menuState = emptyMenu();
/** False while the window's still opening. Anything you click in the menus by then waits for it. */
let isListening = false;
/** What the menus can do with no window open. They bring one back first. */
const withoutWindow = new Set<string>(['new', 'open', 'import', 'settings', 'restore-backup', 'check-for-updates']);

function run(command: Command): void {
  // On a Mac the menu stays when the window is closed, so New and Open bring a window back.
  if (!window) {
    if (!withoutWindow.has(command) && !command.startsWith('open-recent')) return;
    createWindow();
  }
  const send = () => window?.webContents.send('command', command);
  if (isListening) send();
  else ipcMain.once('set-menu', send);
}

function showMenu(): void {
  const template = menuTemplate({
    appName: app.name,
    isMac,
    state: menuState,
    run,
    showLicences,
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function showLicences(): Promise<void> {
  const file = join(__dirname, '../licences.txt').replace('app.asar', 'app.asar.unpacked');
  const problem = await shell.openPath(file);
  if (problem) dialog.showErrorBox("The licences couldn't be opened", problem);
}

function startInfo(): StartInfo {
  return {
    version: app.getVersion(),
    isMac,
    preferences: preferences.current,
    advice: installAdvice({
      isInApplicationsFolder: isMac && app.isPackaged ? app.isInApplicationsFolder() : null,
      isTranslated: app.runningUnderARM64Translation,
    }),
    interrupted: projects.interrupted(),
    drive: projects.drive?.state ?? null,
    isNewVersion: updates.isFirstTime,
  };
}

function createWindow(): void {
  isListening = false;
  const created = new BrowserWindow({
    title: app.name,
    width: 1320,
    height: 860,
    minWidth: 760,
    minHeight: 480,
    show: false, // Shown once it's drawn, so there's no white flash.
    backgroundColor: coloursFor(lookOf(preferences.current, nativeTheme.shouldUseDarkColors)).window,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false, // The app has its own, which works offline.
    },
  });
  window = created;
  isReadyToClose = false;
  isQuitting = false;

  created.once('ready-to-show', () => created.show());

  // The window only ever shows the app itself, never a web page.
  created.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  created.webContents.on('will-navigate', (event) => {
    const isRefresh = event.url === created.webContents.getURL();
    if (!isRefresh) event.preventDefault();
  });

  created.on('close', (event) => {
    // Nothing can have changed yet in one that's still opening, and it wouldn't hear the question.
    if (isReadyToClose || !isListening) return;
    // The window saves everything first, then answers with 'finish-closing'.
    event.preventDefault();
    created.webContents.send('close-request');
    clearTimeout(closingTimer);
    closingTimer = setTimeout(() => void askToForceClose(created), 5000);
  });
  created.on('closed', () => {
    window = null;
    menuState = emptyMenu();
    showMenu();
  });
  created.webContents.on('context-menu', (_event, { isEditable, selectionText }) => {
    if (!isEditable && !selectionText) return;
    const items: MenuItemConstructorOptions[] = isEditable
      ? [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { type: 'separator' }, { role: 'selectAll' }]
      : [{ role: 'copy' }];
    Menu.buildFromTemplate(items).popup({ window: created });
  });
  created.webContents.on('render-process-gone', () => void recoverWindow(created));

  const developmentPage = process.env.ELECTRON_RENDERER_URL;
  if (developmentPage && !app.isPackaged) {
    void created.loadURL(developmentPage);
  } else {
    void created.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

/**
 * The last setting you changed and the last words you wrote might still be on their way to the disk.
 * That's hardly ever more than a moment, but a slow one gets a few seconds.
 */
async function finishAndClose(closing: BrowserWindow): Promise<void> {
  const finished = Promise.all([preferences.finish(), writing.finish()]);
  await Promise.race([finished, new Promise((resolve) => setTimeout(resolve, 5000))]);
  close(closing);
}

function close(stuck: BrowserWindow): void {
  isReadyToClose = true;
  if (!stuck.isDestroyed()) stuck.close();
  if (isQuitting) app.quit();
}

async function askToForceClose(stuck: BrowserWindow): Promise<void> {
  if (stuck.isDestroyed()) return;
  const { response } = await dialog.showMessageBox(stuck, {
    type: 'warning',
    message: `${app.name} is taking a while to save and close.`,
    detail: 'If you close it now, you might lose the last few seconds of typing.',
    buttons: ['Keep Waiting', 'Close Now'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  if (stuck.isDestroyed()) return;
  if (response === 1) close(stuck);
  else closingTimer = setTimeout(() => void askToForceClose(stuck), 10000);
}

async function recoverWindow(crashed: BrowserWindow): Promise<void> {
  if (crashed.isDestroyed()) return;
  clearTimeout(closingTimer);
  await dialog.showMessageBox(crashed, {
    type: 'error',
    message: 'Something went wrong and the script had to close.',
    detail: 'Your work was being saved as you typed. Open the project again to carry on.',
    buttons: ['OK'],
  });
  isListening = false;
  if (!crashed.isDestroyed()) crashed.reload();
}

/** The title bar and the computer's own menus go dark or light with the window. */
function followTheme(theme: Preferences['theme']): void {
  nativeTheme.themeSource = theme === 'auto' ? 'system' : theme;
}

function projectIn(commandLine: string[]): string | undefined {
  return commandLine.slice(1).find((part) => part.toLowerCase().endsWith(`.${extension}`));
}

// Only one copy of the app runs at a time, so two can never save over the same project.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  followTheme(preferences.current.theme);

  app.on('second-instance', (_event, commandLine) => {
    if (!window) createWindow();
    if (window!.isMinimized()) window!.restore();
    window!.focus();
    const path = projectIn(commandLine);
    if (path) projects.openFromOutside(path);
  });

  // How a Mac says that a project was double-clicked. This can arrive before the app is ready.
  app.on('open-file', (event, path) => {
    event.preventDefault();
    projects.openFromOutside(path);
    if (app.isReady() && !window) createWindow();
  });

  void app.whenReady().then(() => {
    // On Windows, Electron's spellchecker downloads a dictionary from Google for each language it's
    // given, even while it's switched off. No languages means no download.
    session.defaultSession.setSpellCheckerLanguages([]);
    // The only thing the window may ask for is the list of installed fonts, for the title page. The
    // app never needs the camera, location, notifications or anything else.
    const isFonts = (permission: string) => permission === 'local-fonts';
    session.defaultSession.setPermissionRequestHandler((_contents, permission, answer) => answer(isFonts(permission)));
    session.defaultSession.setPermissionCheckHandler((_contents, permission) => isFonts(permission));

    ipcMain.handle('start', startInfo);
    ipcMain.on('set-menu', (_event, state: MenuState) => {
      isListening = true;
      menuState = state;
      showMenu();
    });
    ipcMain.on('set-title', (_event, title: string) => window?.setTitle(title));
    ipcMain.on('finish-closing', (_event, answer: 'close' | 'stay' | 'wait') => {
      clearTimeout(closingTimer);
      if (answer === 'close' && window) void finishAndClose(window);
      if (answer === 'stay') isQuitting = false;
    });
    ipcMain.on('set-look', (_event, look: { theme: Preferences['theme']; window: string }) => {
      followTheme(look.theme);
      window?.setBackgroundColor(look.window);
    });
    ipcMain.on('show-licences', () => void showLicences());
    ipcMain.on('show-guide', () => void shell.openExternal(guidePage).catch(() => {}));
    ipcMain.on('edit', ({ sender }, action: string) => {
      if (action === 'cut') sender.cut();
      if (action === 'copy') sender.copy();
      if (action === 'paste') sender.paste();
      if (action === 'paste-plain') sender.pasteAndMatchStyle();
    });
    // Nothing opens until there's a backup from before this version, if it's a new one.
    projects.ready = updates.begin().catch(() => {});
    projects.listen();
    updates.listen(answerFor(() => window));

    showMenu();
    const path = projectIn(process.argv);
    if (path) projects.openFromOutside(path);
    createWindow();

    // On a Mac, clicking the Dock icon brings back a closed window.
    app.on('activate', () => {
      if (!window) createWindow();
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });
  app.on('window-all-closed', () => {
    if (!isMac) app.quit();
  });

  // Your last few words are safe on this computer already. This gives them a moment to reach Google
  // Drive as well.
  let isFinished = false;
  app.on('will-quit', (event) => {
    if (isFinished || !projects.drive) return;
    event.preventDefault();
    void projects.drive.finish(10_000).then(() => {
      // You might have opened it again in the meantime.
      isFinished = !window;
      if (isFinished) app.quit();
    });
  });
  // If the whole computer's turning off, it isn't kept waiting. They go next time instead.
  void app.whenReady().then(() => powerMonitor.on('shutdown', () => (isFinished = true)));
}
