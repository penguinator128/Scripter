import { join } from 'node:path';
import { app, type BrowserWindow, ipcMain, net, powerMonitor, shell } from 'electron';
import { type Fetch, GoogleDrive } from '../shared/drive/google-drive';
import type { LocalFilms } from '../shared/drive/local-films';
import { ChangedMind, DriveError } from '../shared/drive/problems';
import type { DriveState, Settled } from '../shared/drive/state';
import { DriveSync } from '../shared/drive/sync';
import type { Answer } from './answer';
import { type GoogleDetails, GoogleSignIn } from './google';
import { DriveMemoryFile } from './storage/drive-memory';
import { secretFile } from './storage/secret';

/** This app's sign-in ID and its secret, from the settings it was built with. Blank when there aren't any. */
declare const __GOOGLE__: { id: string; secret: string };

/** How often it looks for changes from your other computers, while you're using the app. */
const often = 60_000;

const devices: Partial<Record<NodeJS.Platform, string>> = { darwin: 'Mac', win32: 'Windows PC' };

export interface Google extends GoogleDetails {
  drive: string;
  /** For tests. What it keeps goes in files of its own, so a real sign-in can never be shown to it. */
  isPretend: boolean;
}

/**
 * Where Google is, and what it knows this app by. Null until there's an ID and a secret, because it
 * needs both, and then nothing about Google Drive is shown. They're put in when the app's built, so
 * they're never in its code.
 */
export function findGoogle(): Google | null {
  const standIn = app.commandLine.getSwitchValue('google-stand-in');
  if (standIn === 'none') return null;
  // Only ever somewhere on this computer.
  if (/^http:\/\/127\.0\.0\.1:\d+$/.test(standIn)) {
    return {
      id: 'pretend-desktop.apps.example', secret: 'pretend-secret', isPretend: true,
      signInPage: `${standIn}/o/oauth2/v2/auth`, tokens: `${standIn}/token`, drive: standIn,
    };
  }
  if (!__GOOGLE__.id || !__GOOGLE__.secret) return null;
  return {
    ...__GOOGLE__, isPretend: false,
    signInPage: 'https://accounts.google.com/o/oauth2/v2/auth', tokens: 'https://oauth2.googleapis.com/token', drive: 'https://www.googleapis.com',
  };
}

interface Needs {
  /** Where the app keeps things of its own. */
  folder: string;
  google: Google;
  films: LocalFilms;
  keepsNew: () => boolean;
  getWindow: () => BrowserWindow | null;
}

/** Google Drive in the desktop app: signing in, when to sync, and telling the window how it's going. */
export class Drive {
  readonly sync: DriveSync;
  readonly #fetch: Fetch;
  readonly #signIn: GoogleSignIn;
  readonly #memory: DriveMemoryFile;
  /** Whether it's looked at both places since the app started. */
  #hasStarted = false;

  constructor(private readonly need: Needs) {
    const { folder, google, films, keepsNew } = need;
    const file = (name: string) => join(folder, `${name}${google.isPretend ? '-pretend' : ''}`);
    // The computer's own network settings are used, so it works wherever your browser does.
    const fetch: Fetch = (address, init) => net.fetch(address, { ...init, credentials: 'omit' });
    this.#fetch = fetch;
    this.#memory = new DriveMemoryFile(`${file('drive')}.json`);
    this.#signIn = new GoogleSignIn({
      google, fetch, openPage: (page) => shell.openExternal(page), secret: secretFile(file('google'), google),
    });
    this.sync = new DriveSync({
      drive: new GoogleDrive(this.#signIn, fetch, google.drive),
      films,
      memory: this.#memory,
      device: devices[process.platform] ?? 'Linux PC',
      keepsNew,
      onState: (state) => this.#tell(state),
    });
    this.sync.start();
  }

  get state(): DriveState {
    return this.sync.state;
  }

  #tell(state: DriveState): void {
    this.need.getWindow()?.webContents.send('drive-state', state);
  }

  listen(answer: Answer): void {
    const { sync } = this;
    ipcMain.on('drive-watch', () => {
      this.#tell(sync.state);
      if (this.#hasStarted) return;
      this.#hasStarted = true;
      void sync.sync();
    });
    answer('drive-sign-in', () => this.#start());
    ipcMain.on('drive-cancel-sign-in', () => this.#signIn.cancel());
    ipcMain.on('drive-open-sign-in', () => this.#signIn.openAgain());
    answer('drive-sign-out', async () => {
      sync.signOut();
      await this.#signIn.forget();
    });
    answer('drive-sync', () => sync.sync());
    ipcMain.on('drive-wake', () => sync.wake());
    answer('drive-keep', (film: string, isOn: boolean) => sync.keep(film, isOn));
    answer('drive-look', (film: string) => sync.look(film));
    answer('drive-settle', (film: string, choice: Settled, version?: string) => sync.settle(film, choice, version));
    ipcMain.on('drive-show-folder', () => {
      const page = sync.folder ? `/drive/folders/${sync.folder}` : '';
      void shell.openExternal(`https://drive.google.com${page}`).catch(() => {});
    });

    const isInFront = () => this.need.getWindow()?.isFocused() ?? false;
    setInterval(() => isInFront() && sync.wake(), often).unref();
    app.on('browser-window-focus', () => sync.wake());
    powerMonitor.on('resume', () => isInFront() && sync.wake());
  }

  /** Signs in. Gives back a message if there's something to say about it. */
  async #start(): Promise<string | null> {
    if (this.state.isSigningIn) {
      this.#signIn.openAgain();
      return null;
    }
    this.sync.setSigningIn(true);
    try {
      const next = await this.#signIn.signIn();
      const account = await new GoogleDrive({ token: async () => next.token }, this.#fetch, this.need.google.drive).account();
      await this.sync.signedIn(account, () => {
        this.#signIn.current = next;
      });
      // You're still in your web browser.
      app.focus({ steal: true });
      this.need.getWindow()?.focus();
      return (await this.#signIn.keep()) ? null : `You’re signed in until you close ${app.name}. This computer has nowhere safe to keep it for next time.`;
    } catch (error) {
      if (error instanceof ChangedMind) return null;
      return error instanceof DriveError ? error.message : new DriveError('failed').message;
    } finally {
      this.sync.setSigningIn(false);
    }
  }

  /** Lets anything that's still waiting go up, for as long as that. */
  async finish(limit: number): Promise<void> {
    this.#signIn.cancel();
    await this.sync.finish(limit);
    await this.#memory.finish();
  }
}
