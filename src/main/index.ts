import { join } from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  session,
  shell,
} from 'electron';
import { homepage } from '../../package.json';
import type { InstallFacts } from '../shared/bridge';
import { menuTemplate } from './menu';

const isMac = process.platform === 'darwin';
const releasesPage = `${homepage}/releases`;

function getInstallFacts(): InstallFacts {
  return {
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    osVersion: process.getSystemVersion(),
    isTranslated: app.runningUnderARM64Translation,
    isInApplicationsFolder: isMac && app.isPackaged ? app.isInApplicationsFolder() : null,
  };
}

async function checkForUpdates(): Promise<void> {
  try {
    await shell.openExternal(releasesPage);
  } catch {
    dialog.showErrorBox(
      "Your browser didn't open",
      `To check for a new version, go to:\n${releasesPage}`,
    );
  }
}

function createWindow(): void {
  const window = new BrowserWindow({
    title: app.name,
    width: 880,
    height: 600,
    minWidth: 520,
    minHeight: 420,
    show: false, // Shown once it's drawn, so there's no white flash.
    backgroundColor: '#1e1f21',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.once('ready-to-show', () => window.show());

  // The window only ever shows the app itself, never a web page.
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => {
    const isRefresh = event.url === window.webContents.getURL();
    if (!isRefresh) event.preventDefault();
  });

  const developmentPage = process.env.ELECTRON_RENDERER_URL;
  if (developmentPage && !app.isPackaged) {
    void window.loadURL(developmentPage);
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

nativeTheme.themeSource = 'dark';

void app.whenReady().then(() => {
  // On Windows, Electron's spellchecker downloads a dictionary from Google for each language it's
  // given, even while it's switched off. No languages means no download.
  session.defaultSession.setSpellCheckerLanguages([]);

  ipcMain.handle('get-install-facts', getInstallFacts);
  Menu.setApplicationMenu(
    Menu.buildFromTemplate(menuTemplate({ appName: app.name, isMac, checkForUpdates })),
  );
  createWindow();

  // On a Mac, clicking the Dock icon brings back a closed window.
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (!isMac) app.quit();
});
