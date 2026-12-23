import { join } from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  type MenuItemConstructorOptions,
  nativeTheme,
  session,
  shell,
} from 'electron';
import { homepage, name as fixedName } from '../../package.json';
import type { StartInfo, UpdateAnswer } from '../shared/bridge';
import { type Command, type MenuState, startingMenu } from '../shared/commands';
import { extension } from '../shared/film/names';
import { installAdvice } from './install-advice';
import { menuTemplate } from './menu';
import { Projects } from './projects';
import { PreferenceFile } from './storage/preferences';

const isMac = process.platform === 'darwin';
const releasesPage = `${homepage}/releases`;

let window: BrowserWindow | null = null;
let menuState: MenuState = startingMenu;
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
const projects = new Projects(dataFolder, preferences, () => window);

function run(command: Command): void {
  // On a Mac the menu stays when the window is closed, so New and Open bring a window back.
  if (!window) {
    if (command !== 'new' && command !== 'open' && command !== 'import' && !command.startsWith('open-recent')) return;
    createWindow();
    ipcMain.once('set-menu', () => window?.webContents.send('command', command));
    return;
  }
  window.webContents.send('command', command);
}

function showMenu(): void {
  const template = menuTemplate({
    appName: app.name,
    isMac,
    state: menuState,
    run,
    checkForUpdates: () => void checkForUpdates().then((answer) => {
      if (answer.kind === 'problem') dialog.showErrorBox("Your browser didn't open", answer.message);
    }),
    showLicences,
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function checkForUpdates(): Promise<UpdateAnswer> {
  try {
    await shell.openExternal(releasesPage);
    return { kind: 'opened' };
  } catch {
    return { kind: 'problem', message: `Your browser didn’t open. To check for a new version, go to ${releasesPage}` };
  }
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
  };
}

function createWindow(): void {
  const created = new BrowserWindow({
    title: app.name,
    width: 1320,
    height: 860,
    minWidth: 760,
    minHeight: 480,
    show: false, // Shown once it's drawn, so there's no white flash.
    backgroundColor: preferences.current.theme === 'light' ? '#e9e9e9' : '#1c1c1c',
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

  created.once('ready-to-show', () => created.show());

  // The window only ever shows the app itself, never a web page.
  created.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  created.webContents.on('will-navigate', (event) => {
    const isRefresh = event.url === created.webContents.getURL();
    if (!isRefresh) event.preventDefault();
  });

  created.on('close', (event) => {
    if (isReadyToClose) return;
    // The window saves everything first, then answers with 'finish-closing'.
    event.preventDefault();
    created.webContents.send('close-request');
    clearTimeout(closingTimer);
    closingTimer = setTimeout(() => void askToForceClose(created), 5000);
  });
  created.on('closed', () => {
    window = null;
    menuState = { ...startingMenu, recent: menuState.recent };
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

function close(stuck: BrowserWindow): void {
  isReadyToClose = true;
  stuck.close();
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
  if (!crashed.isDestroyed()) crashed.reload();
}

function projectIn(commandLine: string[]): string | undefined {
  return commandLine.slice(1).find((part) => part.toLowerCase().endsWith(`.${extension}`));
}

// Only one copy of the app runs at a time, so two can never save over the same project.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  nativeTheme.themeSource = preferences.current.theme;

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
      menuState = state;
      showMenu();
    });
    ipcMain.on('set-title', (_event, title: string) => window?.setTitle(title));
    ipcMain.on('finish-closing', (_event, answer: 'close' | 'stay' | 'wait') => {
      clearTimeout(closingTimer);
      if (answer === 'close' && window) close(window);
      if (answer === 'stay') isQuitting = false;
    });
    // The title bar and the system's own menus follow the window.
    ipcMain.on('set-theme', (_event, theme: 'dark' | 'light') => {
      nativeTheme.themeSource = theme === 'light' ? 'light' : 'dark';
    });
    ipcMain.handle('check-for-updates', checkForUpdates);
    ipcMain.on('show-licences', () => void showLicences());
    projects.listen();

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
}
