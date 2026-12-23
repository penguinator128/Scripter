import { readFileSync } from 'node:fs';
import { readFile, rm, stat } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { app, type BrowserWindow, dialog, type IpcMainInvokeEvent, ipcMain } from 'electron';
import type {
  CopyInfo,
  ExportFormat,
  Home,
  ImportResult,
  OpenResult,
  OpenSource,
  RecentProject,
  SaveResult,
} from '../shared/bridge';
import type { Preferences } from '../shared/preferences';
import { FilmFileError } from '../shared/film/file';
import { readIndex, writeIndex } from '../shared/film/film';
import { type FilmChange, indexPart, type Parts } from '../shared/film/parts';
import { newId } from '../shared/id';
import { extension, filmName, FilmStore, type Opened, safeFileName, type SaveOutcome } from './storage/film-store';
import type { PreferenceFile } from './storage/preferences';
import { safeWrite } from './storage/safe-write';

const mostRecent = 8;
const projectFilter = { name: `${app.name} project`, extensions: [extension] };

/** The only kinds of file the window can save. */
const exportFilters: Record<ExportFormat, { name: string; extensions: string[] }> = {
  pdf: { name: 'PDF', extensions: ['pdf'] },
  fdx: { name: 'Final Draft', extensions: ['fdx'] },
  fountain: { name: 'Fountain', extensions: ['fountain'] },
};
const biggestImport = 50e6;

/** Says which film is open. If it's still there when the app starts, the app stopped suddenly. */
interface OpenNote {
  id: string;
  name: string;
  path: string | null;
  /** How many times in a row it's been opened again by itself. */
  tries: number;
}

/** Connects the window's requests to the project files. Every path is chosen here, never by the window. */
export class Projects {
  readonly #store: FilmStore;
  readonly #noteFile: string;
  /** A project double-clicked in Finder or File Explorer, waiting to be opened. */
  #fromOutside: string | null = null;
  #interrupted: OpenNote | null = null;
  #calmDown: NodeJS.Timeout | undefined;

  constructor(
    folder: string,
    private readonly preferences: PreferenceFile,
    private readonly getWindow: () => BrowserWindow | null,
  ) {
    this.#store = new FilmStore(folder, () => preferences.current.backupLimitMB * 1e6);
    this.#noteFile = join(folder, 'open.json');
  }

  /** Where new films go, unless you've chosen somewhere else. */
  get folder(): string {
    return this.preferences.current.projectsFolder || join(app.getPath('documents'), app.name);
  }

  openFromOutside(path: string): void {
    this.#fromOutside = path;
    this.getWindow()?.webContents.send('open-from-outside');
  }

  listen(): void {
    const answer = <Arguments extends unknown[], Answer>(
      channel: string,
      work: (...details: Arguments) => Answer,
    ) => {
      ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...details: unknown[]) => {
        if (event.sender !== this.getWindow()?.webContents) throw new Error('Unknown window');
        return work(...(details as Arguments));
      });
    };

    answer('get-home', () => this.#home());
    answer('create-film', (parts: Parts, name: string, isNew: boolean) => this.#create(parts, name, isNew));
    answer('open-film', (source: OpenSource) => this.#open(source));
    answer('save', async (film: number, change: FilmChange, isFull: boolean) =>
      this.#describe(film, await this.#store.save(film, change, isFull)),
    );
    answer('save-as', (film: number, change: FilmChange, name: string) => this.#saveAs(film, change, name));
    answer('rename-film', (film: number, name: string) => this.#rename(film, name));
    answer('close-film', (film: number, isBlank: boolean) => this.#close(film, isBlank));
    answer('list-backups', (): Promise<CopyInfo[]> => this.#store.backups.list());
    answer('keep-backup', (film: number, change: FilmChange) => this.#store.backUpNow(film, change));
    answer('read-backup', async (key: string) => {
      try {
        return { kind: 'read', parts: (await this.#store.backups.read(key)).parts };
      } catch (error) {
        return { kind: 'problem', message: explainOpening(error) };
      }
    });
    answer('read-import', () => this.#readImport());
    answer('save-export', (contents: Uint8Array, name: string, format: ExportFormat, film: number | null) =>
      this.#saveExport(contents, name, format, film),
    );
    answer('change-preferences', async (change: Partial<Preferences>) => {
      // The list of recent files is only ever changed here, because it's used to open them.
      const { recent: _recent, projectsFolder: _folder, ...allowed } = change;
      await this.preferences.change(allowed);
      if (change.backupLimitMB) await this.#store.backups.tidy(change.backupLimitMB * 1e6);
    });
    void this.#store.recovery.clearPictures().catch(() => {});
  }

  recent(): RecentProject[] {
    return this.preferences.current.recent.map((path) => ({
      name: filmName(path),
      folder: basename(dirname(path)),
    }));
  }

  /** Whether a film was still open the last time the app stopped. Asked each time a window starts. */
  interrupted(): { name: string; isAutomatic: boolean } | null {
    try {
      const note = JSON.parse(readFileSync(this.#noteFile, 'utf8')) as OpenNote;
      this.#interrupted = typeof note.id === 'string' && typeof note.name === 'string' ? note : null;
    } catch {
      this.#interrupted = null;
    }
    // If opening it by itself didn't go well last time, it waits for you to choose.
    return this.#interrupted && { name: this.#interrupted.name, isAutomatic: !this.#interrupted.tries };
  }

  async #home(): Promise<Home> {
    return { recent: this.recent(), recoverable: await this.#store.recovery.list() };
  }

  async #create(parts: Parts, name: string, isNew: boolean) {
    const { film, outcome } = await this.#store.create(this.folder, name, parts, isNew);
    const path = this.#store.pathOf(film);
    const made = path ? filmName(path) : safeFileName(name);
    if (path) await this.#remember(path);
    await this.#noteOpen({ film, parts, name: made });
    return { film, name: made, result: this.#describe(film, outcome) };
  }

  async #open(source: OpenSource): Promise<OpenResult> {
    try {
      const { opened, isRecovered } = await this.#find(source);
      if (!opened) return { kind: 'cancelled' };
      const path = this.#store.pathOf(opened.film);
      if (path) await this.#remember(path);
      await this.#noteOpen(opened, source.from === 'interrupted' ? (this.#interrupted?.tries ?? 0) + 1 : 0);
      return { kind: 'opened', ...opened, isRecovered };
    } catch (error) {
      if (source.from === 'interrupted') await rm(this.#noteFile, { force: true });
      return { kind: 'problem', message: explainOpening(error) };
    }
  }

  async #find(source: OpenSource): Promise<{ opened: Opened | null; isRecovered: boolean }> {
    switch (source.from) {
      case 'recovery':
        return { opened: await this.#store.recover(source.key), isRecovered: true };
      case 'interrupted': {
        const note = this.#interrupted;
        if (!note) return { opened: null, isRecovered: false };
        const copy = (await this.#store.recovery.list()).find(({ projectId }) => projectId === note.id);
        if (copy) return { opened: await this.#store.recover(copy.key), isRecovered: true };
        return { opened: note.path ? await this.#store.open(note.path) : null, isRecovered: true };
      }
      case 'backup': {
        const { copy, parts } = await this.#store.backups.read(source.key);
        // A new ID, so the original project and this copy keep separate backups.
        const index = { ...readIndex(parts), id: newId() };
        const name = `${copy.projectName} (backup)`;
        const separate = { ...parts, [indexPart]: writeIndex(index) };
        const { film } = await this.#store.create(this.folder, name, separate, false);
        const path = this.#store.pathOf(film);
        return { opened: { film, parts: separate, name: path ? filmName(path) : name }, isRecovered: false };
      }
      default: {
        const path = await this.#choosePath(source);
        return { opened: path ? await this.#store.open(path) : null, isRecovered: false };
      }
    }
  }

  async #choosePath(source: OpenSource): Promise<string | null> {
    if (source.from === 'recent') return this.preferences.current.recent[source.index] ?? null;
    if (source.from === 'outside') {
      const path = this.#fromOutside;
      this.#fromOutside = null;
      return path;
    }
    const { filePaths } = await dialog.showOpenDialog(this.getWindow()!, {
      filters: [projectFilter],
      properties: ['openFile'],
    });
    return filePaths[0] ?? null;
  }

  async #saveAs(film: number, change: FilmChange, suggestedName: string): Promise<SaveResult | null> {
    const current = this.#store.pathOf(film);
    const folder = current ? dirname(current) : app.getPath('documents');
    const path = await this.#askWhere(join(folder, `${safeFileName(suggestedName)}.${extension}`), projectFilter);
    if (!path) return null;
    const outcome = await this.#store.saveAs(film, change, path);
    if (outcome.kind === 'saved') {
      await this.#remember(path);
      await this.#noteMoved(film);
    }
    return this.#describe(film, outcome);
  }

  async #rename(film: number, name: string) {
    const before = this.#store.pathOf(film);
    const result = await this.#store.rename(film, name);
    const after = this.#store.pathOf(film);
    if (after && after !== before) {
      await this.#remember(after, before);
      await this.#noteMoved(film);
    }
    return result;
  }

  async #close(film: number, isBlank: boolean): Promise<void> {
    const path = this.#store.pathOf(film);
    await this.#store.close(film, isBlank);
    // The next film opens before the last one closes, so only a note about this one goes.
    if (this.#openNow?.film === film) {
      clearTimeout(this.#calmDown);
      this.#openNow = null;
      await rm(this.#noteFile, { force: true });
    }
    // A blank film that's been taken away shouldn't stay in the list either.
    if (isBlank && path && !(await stat(path).catch(() => null))) {
      await this.preferences.change({ recent: this.preferences.current.recent.filter((recent) => recent !== path) });
    }
  }

  // Remembering what's open, in case the app stops suddenly

  #openNow: (OpenNote & { film: number }) | null = null;

  async #noteOpen({ film, parts, name }: Opened, tries = 0): Promise<void> {
    this.#openNow = { film, id: readIndex(parts).id, name, path: this.#store.pathOf(film), tries };
    await this.#writeNote();
    clearTimeout(this.#calmDown);
    // It's been fine for a while, so if the app stops now, opening it again by itself is safe.
    if (tries > 0) this.#calmDown = setTimeout(() => void this.#noteCalm(), 20_000);
  }

  #noteCalm(): Promise<void> | undefined {
    if (!this.#openNow) return undefined;
    this.#openNow.tries = 0;
    return this.#writeNote();
  }

  async #noteMoved(film: number): Promise<void> {
    const path = this.#store.pathOf(film);
    if (this.#openNow?.film !== film || !path) return;
    Object.assign(this.#openNow, { path, name: filmName(path) });
    await this.#writeNote();
  }

  async #writeNote(): Promise<void> {
    if (!this.#openNow) return;
    const { film: _film, ...note } = this.#openNow;
    await safeWrite(this.#noteFile, JSON.stringify(note)).catch(() => {});
  }

  async #askWhere(
    defaultPath: string,
    filter: { name: string; extensions: string[] },
  ): Promise<string | null> {
    const { filePath, canceled } = await dialog.showSaveDialog(this.getWindow()!, {
      defaultPath,
      filters: [filter],
    });
    if (canceled || !filePath) return null;
    const ending = `.${filter.extensions[0]}`;
    return filePath.toLowerCase().endsWith(ending) ? filePath : filePath + ending;
  }

  #describe(film: number, outcome: SaveOutcome): SaveResult {
    if (outcome.kind !== 'saved') return outcome;
    return { ...outcome, name: filmName(this.#store.pathOf(film)!) };
  }

  async #readImport(): Promise<ImportResult> {
    const { filePaths } = await dialog.showOpenDialog(this.getWindow()!, {
      filters: [{ name: 'Final Draft or Fountain', extensions: ['fdx', 'fountain', 'spmd', 'txt'] }],
      properties: ['openFile'],
    });
    const path = filePaths[0];
    if (!path) return { kind: 'cancelled' };
    try {
      if ((await stat(path)).size > biggestImport) {
        return { kind: 'problem', message: 'That file is too big to be a script.' };
      }
      const bytes = await readFile(path);
      const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8';
      const ending = extname(path);
      return {
        kind: 'read',
        name: basename(path, ending),
        format: ending.toLowerCase() === '.fdx' ? 'fdx' : 'fountain',
        text: new TextDecoder(encoding).decode(bytes),
      };
    } catch (error) {
      return { kind: 'problem', message: explainOpening(error) };
    }
  }

  async #saveExport(
    contents: Uint8Array,
    suggestedName: string,
    format: ExportFormat,
    film: number | null,
  ): Promise<SaveResult | null> {
    const filter = exportFilters[format];
    if (!filter) throw new Error('Unknown format');
    const current = film === null ? null : this.#store.pathOf(film);
    const folder = current ? dirname(current) : app.getPath('documents');
    const path = await this.#askWhere(join(folder, `${safeFileName(suggestedName)}.${filter.extensions[0]}`), filter);
    if (!path) return null;
    try {
      await safeWrite(path, contents);
      return { kind: 'saved', at: Date.now(), name: basename(path), changedElsewhere: false };
    } catch {
      const message = "The file couldn't be saved there. If it's open in another app, close it first.";
      return { kind: 'problem', reason: 'failed', message, isSafe: true };
    }
  }

  async #remember(path: string, before: string | null = null): Promise<void> {
    const others = this.preferences.current.recent.filter((recent) => recent !== path && recent !== before);
    await this.preferences.change({ recent: [path, ...others].slice(0, mostRecent) });
    app.addRecentDocument(path);
  }
}

function explainOpening(error: unknown): string {
  if (error instanceof FilmFileError) return error.message;
  if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
    return "That project isn't there any more. It may have been moved, renamed or deleted.";
  }
  return `That project couldn't be opened (${error instanceof Error ? error.message : error}).`;
}
