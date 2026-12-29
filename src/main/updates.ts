import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync } from 'node:fs';
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import { app, type BrowserWindow, ipcMain, net, shell } from 'electron';
import { homepage, productName } from '../../package.json';
import { type Download, readReleases, type Release } from '../shared/updates/releases';
import { type InstallAnswer, noUpdate, type Updated, type UpdateState, type Wanted } from '../shared/updates/state';
import { isNewer } from '../shared/updates/versions';
import type { Answer } from './answer';
import { explain } from './storage/film-store';
import type { PreferenceFile } from './storage/preferences';
import { safeWrite } from './storage/safe-write';
import type { UpdateBackups } from './storage/update-backups';

/** How long to wait before looking again by itself: once a day, whatever time you open it. */
const longEnough = 20 * 60 * 60_000;
const hour = 60 * 60_000;
/** Lets the app finish opening first. */
const afterOpening = 10_000;
const longestAnswer = 20_000;

/** Where new versions are, and which kind of computer to find them for. */
interface GitHub {
  list: string;
  /** The project's own page. */
  pages: string;
  computer: string;
  isPretend: boolean;
}

/** Null means there's nobody to ask, as if there were no internet. */
function findGitHub(): GitHub | null {
  const standIn = app.commandLine.getSwitchValue('github-stand-in');
  if (standIn === 'none') return null;
  // For tests. Only ever somewhere on this computer.
  const pretend = /^(http:\/\/127\.0\.0\.1:\d+)(?:\/(win32|darwin))?$/.exec(standIn);
  if (pretend) {
    const [, address, computer = process.platform] = pretend;
    return { list: `${address}/releases`, pages: `${address}/project`, computer, isPretend: true };
  }
  const list = `${homepage.replace('https://github.com/', 'https://api.github.com/repos/')}/releases?per_page=20`;
  return { list, pages: homepage, computer: process.platform, isPretend: false };
}

/** What's worth keeping between one time and the next. */
interface Memory {
  /** The version that was used last. */
  version: string | null;
  lastLooked: number | null;
  found: Release[];
  /** The version whose download is here and has been checked. */
  ready: string | null;
}

/** Left for the next version to find when it starts. */
interface Note {
  from: string;
  to: string;
  /** The backup that was made first. */
  backup: string;
  film: OpenFilm | null;
  view: 'film' | 'script';
}

export interface OpenFilm {
  id: string;
  name: string;
  path: string | null;
}

interface Needs {
  /** Where the app keeps things of its own. */
  folder: string;
  preferences: PreferenceFile;
  backups: UpdateBackups;
  /** The film that's open now, if there is one. */
  openFilm: () => OpenFilm | null;
  /** Something's been put back, so Google Drive should hear about it. */
  onChange: () => void;
  getWindow: () => BrowserWindow | null;
  /** Waits for anything that's still being written. */
  finish: () => Promise<unknown>;
  leave: () => Promise<void>;
}

class WrongFile extends Error {}

const wrongFile = 'The download didn’t match the one on the Releases page, so it’s been deleted. Try again, or get it from the Releases page.';

/** Whether a file is exactly the one GitHub has. */
async function isExactly(path: string, { size, sha256 }: Download): Promise<boolean> {
  const file = await stat(path).catch(() => null);
  if (file?.size !== size) return false;
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(path)) hash.update(bytes as Buffer);
  return hash.digest('hex') === sha256;
}

/**
 * Marks a file as coming from the internet, the way a web browser does. The computer's own security
 * then looks at it before it runs, just as if you'd downloaded it yourself.
 */
async function markAsDownloaded(path: string, address: string): Promise<void> {
  if (process.platform === 'win32') {
    const mark = `${path}:Zone.Identifier`;
    await writeFile(mark, `[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=${address}\r\n`);
    if (!(await readFile(mark, 'utf8')).includes('ZoneId=3')) throw new Error('No mark');
  } else if (process.platform === 'darwin') {
    const now = Math.floor(Date.now() / 1000).toString(16);
    await promisify(execFile)('/usr/bin/xattr', ['-w', 'com.apple.quarantine', `0083;${now};${productName};`, path]);
  }
}

/**
 * Finds new versions on the project's public Releases page. It only ever downloads one when you ask,
 * and it never gets in the way of the computer's own checks: opening the download is just like
 * opening one from your web browser.
 */
export class Updates {
  readonly #version = app.getVersion();
  readonly #github = findGitHub();
  readonly #memoryFile: string;
  readonly #noteFile: string;
  /** Downloads go here, and nothing else does. */
  readonly #downloads: string;
  readonly #memory: Memory;
  readonly #note: Note | null;
  #state: UpdateState = noUpdate;
  #looking: Promise<void> = Promise.resolve();
  #stop: AbortController | null = null;
  #beginning: Promise<Updated | null> | undefined;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly need: Needs) {
    const { folder } = need;
    this.#memoryFile = join(folder, 'updates.json');
    this.#noteFile = join(folder, 'updating.json');
    this.#downloads = join(folder, 'Updates');
    const { version = null, lastLooked = null, found, ready = null } = readJsonFile<Memory>(this.#memoryFile) ?? {};
    this.#memory = { version, lastLooked, found: Array.isArray(found) ? found : [], ready };
    this.#note = readJsonFile<Note>(this.#noteFile) as Note | null;
  }

  /** Whether you had another version the last time you used the app on this computer. */
  get isFirstTime(): boolean {
    return this.need.preferences.asFound !== null && this.#memory.version !== this.#version;
  }

  /** The film that was open before the update. */
  get film(): OpenFilm | null {
    return this.#note?.film ?? null;
  }

  /** What to do before anything's opened. Everyone who asks waits for the same one. */
  begin(): Promise<Updated | null> {
    this.#beginning ??= this.#begin();
    return this.#beginning;
  }

  async #begin(): Promise<Updated | null> {
    const { need: { backups, preferences }, isFirstTime } = this;
    const note = this.#note;
    const { version: from } = this.#memory;
    let problem: string | null = null;
    if (isFirstTime) {
      const isKept = note?.to === this.#version && (await backups.pathOf(note.backup)) !== null;
      // If you put this version in yourself, this is the first chance there's been to make one.
      if (!isKept) await backups.make(from, this.#version, preferences.asFound).catch((error) => (problem = explain(error)));
      this.#memory.ready = null;
    }
    // Windows can still be using the installer the first time, and then it goes the time after.
    if (this.#memory.ready === null) await rm(this.#downloads, { recursive: true, force: true }).catch(() => {});
    this.#memory.version = this.#version;
    this.#memory.found = this.#memory.found.filter(({ version }) => isNewer(version, this.#version));
    await this.#keepMemory();
    await rm(this.#noteFile, { force: true }).catch(() => {});
    await this.#checkReady();
    this.#change({ lastLooked: this.#memory.lastLooked });
    if (!isFirstTime && !note) return null;
    return { from, isDone: isFirstTime, film: note?.film ? { name: note.film.name, view: note.view } : null, problem };
  }

  listen(answer: Answer): void {
    const { backups, getWindow, preferences } = this.need;
    let isTold = false;
    answer('update-begin', async () => {
      const updated = await this.begin();
      // Only the first window needs to hear about it.
      if (isTold) return null;
      isTold = true;
      return updated;
    });
    ipcMain.on('update-watch', () => getWindow()?.webContents.send('update-state', this.#state));
    answer('update-look', () => this.look(true));
    answer('update-download', () => this.#download());
    ipcMain.on('update-stop', () => this.#stop?.abort());
    answer('update-install', (view: 'film' | 'script', withoutMissed: boolean) => this.#install(view, withoutMissed));
    ipcMain.on('update-page', (_event, page: 'releases' | 'steps') => {
      void shell.openExternal(page === 'steps' ? `${homepage}#update-it` : `${homepage}/releases`).catch(() => {});
    });
    answer('list-sets', () => backups.list());
    answer('look-in-set', (key: string) => backups.lookIn(key));
    answer('bring-back', async (key: string, wanted: Wanted) => {
      const result = await backups.bringBack(key, wanted, this.#version);
      this.need.onChange();
      return result;
    });
    answer('undo-bring-back', async (key: string) => {
      const result = await backups.undo(key);
      this.need.onChange();
      return result;
    });
    ipcMain.on('show-set', (_event, key: string) => void backups.pathOf(key).then((path) => path && shell.openPath(path)));

    // It never looks by itself while it's being worked on, or if you'd rather it didn't.
    if (!this.#github || (!app.isPackaged && !this.#github.isPretend)) return;
    const lookIfDue = () => {
      const { lastLooked } = this.#memory;
      const isDue = lastLooked === null || Math.abs(Date.now() - lastLooked) > longEnough;
      if (preferences.current.lookForUpdates && isDue) void this.look(false);
    };
    setTimeout(lookIfDue, this.#github.isPretend ? 500 : afterOpening);
    setInterval(lookIfDue, hour).unref();
  }

  // Finding a new version

  /** Asks GitHub what there is. It says so if that doesn't work, but only when you asked. */
  look(isAsked: boolean): Promise<void> {
    if (isAsked) this.#change({ isLooking: true, problem: null });
    // One at a time, and the one you asked for still has its say.
    const looking = this.#looking.then(() => this.#look(isAsked));
    this.#looking = looking;
    return looking;
  }

  async #look(isAsked: boolean): Promise<void> {
    try {
      const found = await this.#ask();
      const { step } = this.#state;
      // Whatever's under way is left to finish.
      if (step === 'downloading' || step === 'installing') return;
      Object.assign(this.#memory, { found, lastLooked: Date.now() });
      await this.#keepMemory();
      await this.#checkReady();
      this.#change({ lastLooked: this.#memory.lastLooked, problem: null });
    } catch (error) {
      if (isAsked) this.#change({ problem: error instanceof Problem ? error.message : offline });
    } finally {
      if (isAsked) this.#change({ isLooking: false });
    }
  }

  async #ask(): Promise<Release[]> {
    const { list, computer, pages } = this.#github ?? {};
    if (!list) throw new Problem(offline);
    const response = await this.#fetch(list, AbortSignal.timeout(longestAnswer), 'application/vnd.github+json');
    if (response.status === 403 || response.status === 429) throw new Problem(tooMany);
    if (!response.ok) throw new Problem(notNow);
    const found = readReleases(await response.json().catch(() => null), computer!, pages!);
    return found.filter(({ version }) => isNewer(version, this.#version));
  }

  /** Nothing about you or your films goes with it, and GitHub needs a name to answer. */
  #fetch(address: string, signal: AbortSignal, accept = '*/*'): Promise<Response> {
    // The computer's own network settings are used, so it works wherever your browser does.
    return net.fetch(address, { headers: { Accept: accept, 'User-Agent': productName }, credentials: 'omit', cache: 'no-store', signal });
  }

  /** Where the download is, once it's here. */
  get #downloaded(): string | null {
    const { found: [newest], ready } = this.#memory;
    return newest?.download && ready === newest.version ? join(this.#downloads, basename(newest.download.name)) : null;
  }

  /** What there is to say about what's been found, and whether it's here already. */
  async #checkReady(): Promise<void> {
    const { found } = this.#memory;
    const [newest] = found;
    const path = this.#downloaded;
    const isHere = path !== null && (await stat(path).catch(() => null)) !== null;
    if (this.#memory.ready !== null && !isHere) await this.#forgetDownload();
    this.#change({
      newer: newest ? {
        id: newest.version,
        version: newest.version,
        at: newest.at,
        notes: found.map(({ version, notes }) => ({ version, text: notes })),
        how: !newest.download ? 'page' : this.#github?.computer === 'win32' ? 'installer' : 'disk-image',
        size: newest.download?.size ?? null,
      } : null,
      step: isHere ? 'ready' : 'idle',
      progress: isHere ? 1 : 0,
    });
  }

  // Bringing it here

  async #download(): Promise<void> {
    const { found: [newest] } = this.#memory;
    const download = newest?.download;
    if (!download || this.#state.step !== 'idle') return;
    const stop = new AbortController();
    this.#stop = stop;
    this.#change({ step: 'downloading', progress: 0, problem: null });
    const path = join(this.#downloads, basename(download.name));
    const partial = `${path}.part`;
    try {
      await rm(this.#downloads, { recursive: true, force: true });
      await mkdir(this.#downloads, { recursive: true });
      await this.#fetchTo(partial, download, stop.signal);
      await rename(partial, path);
      await markAsDownloaded(path, download.address).catch(() => {
        throw new Problem(notMarked);
      });
      this.#memory.ready = newest!.version;
      await this.#keepMemory();
      this.#change({ step: 'ready', progress: 1 });
    } catch (error) {
      await this.#forgetDownload();
      const problem = error instanceof WrongFile ? wrongFile
        : error instanceof Problem ? error.message
        : (error as NodeJS.ErrnoException).syscall ? explain(error)
        : 'The download stopped partway. Check your internet connection, then try again.';
      this.#change({ step: 'idle', progress: 0, problem: stop.signal.aborted ? null : problem });
    } finally {
      this.#stop = null;
    }
  }

  /** Writes the download to a file as it arrives, and checks that it's exactly what it should be. */
  async #fetchTo(path: string, { address, size, sha256 }: Download, signal: AbortSignal): Promise<void> {
    const response = await this.#fetch(address, signal);
    if (!response.ok || !response.body) throw new Problem(notNow);
    const hash = createHash('sha256');
    const file = await open(path, 'w');
    let here = 0;
    let toldAt = 0;
    try {
      for await (const bytes of response.body as unknown as AsyncIterable<Uint8Array>) {
        here += bytes.length;
        if (here > size) throw new WrongFile();
        hash.update(bytes);
        await file.write(bytes);
        if (Date.now() - toldAt < 150) continue;
        toldAt = Date.now();
        this.#change({ progress: here / size });
      }
      await file.sync();
    } finally {
      await file.close();
    }
    if (here !== size || hash.digest('hex') !== sha256) throw new WrongFile();
  }

  async #forgetDownload(): Promise<void> {
    await rm(this.#downloads, { recursive: true, force: true }).catch(() => {});
    this.#memory.ready = null;
    await this.#keepMemory();
  }

  // Letting it in

  /** Backs everything up, opens the download, and leaves. If any of that can't be done, nothing's changed. */
  async #install(view: 'film' | 'script', withoutMissed: boolean): Promise<InstallAnswer> {
    const { backups, finish, leave, openFilm } = this.need;
    const { found: [release] } = this.#memory;
    const path = this.#downloaded;
    if (this.#state.step !== 'ready' || !path || !release?.download) return { kind: 'problem', message: 'It needs to be downloaded first.' };
    const stay = (message: string): InstallAnswer => {
      this.#change({ step: this.#memory.ready ? 'ready' : 'idle', problem: message });
      return { kind: 'problem', message };
    };
    this.#change({ step: 'installing', problem: null });
    if (!(await isExactly(path, release.download))) {
      await this.#forgetDownload();
      return stay('The download has changed or gone, so it needs downloading again.');
    }
    await finish();
    let backup: string;
    try {
      const set = await backups.make(this.#version, release.version);
      if (set.missed.length > 0 && !withoutMissed) {
        await backups.remove(set.key);
        this.#change({ step: 'ready' });
        return { kind: 'missed', films: set.missed };
      }
      backup = set.key;
    } catch (error) {
      return stay(`Your films couldn’t be backed up, so the update hasn’t started. ${explain(error)}`);
    }
    try {
      const note: Note = { from: this.#version, to: release.version, backup, film: openFilm(), view };
      await safeWrite(this.#noteFile, JSON.stringify(note));
      const problem = await shell.openPath(path);
      if (problem) throw new Error(problem);
    } catch {
      await rm(this.#noteFile, { force: true }).catch(() => {});
      // It's not from before anything now, and older ones would go to make room for it.
      await backups.remove(backup).catch(() => {});
      return stay('The update didn’t start, so nothing’s changed. You can try again whenever you like.');
    }
    await leave();
    return { kind: 'leaving' };
  }

  #change(change: Partial<UpdateState>): void {
    this.#state = { ...this.#state, ...change };
    this.need.getWindow()?.webContents.send('update-state', this.#state);
  }

  #keepMemory(): Promise<void> {
    const contents = JSON.stringify(this.#memory);
    const kept = this.#queue.then(() => safeWrite(this.#memoryFile, contents)).catch(() => {});
    this.#queue = kept;
    return kept;
  }
}

/** Something worth saying in plain English. */
class Problem extends Error {}

const offline = 'You seem to be offline. Try again once you’re connected.';
const tooMany = 'GitHub has had a lot of requests from your internet connection, which can happen at a school. Try again in an hour, or look on the Releases page.';
const notNow = 'GitHub couldn’t answer just now. Try again in a while, or look on the Releases page.';
const notMarked = 'This computer couldn’t mark the download as coming from the internet, which its security needs. You can get it from the Releases page instead.';

function readJsonFile<T>(path: string): T | null {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    return null;
  }
}
