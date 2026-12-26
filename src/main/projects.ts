import { readFileSync } from 'node:fs';
import { mkdir, readFile, realpath, rm, stat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { app, type BrowserWindow, dialog, ipcMain, shell } from 'electron';
import type {
  CopyInfo,
  ExportFile,
  ExportFormat,
  ExportResult,
  FilmAction,
  FolderName,
  Home,
  ImportResult,
  OpenResult,
  OpenSource,
  Places,
  SaveResult,
} from '../shared/bridge';
import type { Preferences } from '../shared/preferences';
import { biggestImport, importEndings, importFileFrom, tooBig } from '../shared/convert';
import { swappedIn } from '../shared/drive/words';
import { backupLimits } from '../shared/film/backups';
import { FilmFileError } from '../shared/film/file';
import { readIndex, separateFilm } from '../shared/film/film';
import { extension, safeFileName, titleFor } from '../shared/film/names';
import type { FilmChange, Parts } from '../shared/film/parts';
import { readDays } from '../shared/writing/days';
import { answerFor } from './answer';
import { Drive, findGoogle } from './drive';
import { explain, FilmStore, freePath, ifMissing, nameOf, type Opened, type SaveOutcome } from './storage/film-store';
import { filmFiles, filmsHere } from './storage/films-here';
import type { PreferenceFile } from './storage/preferences';
import { safeWrite } from './storage/safe-write';
import { folderText, isInside, Shelf } from './storage/shelf';
import { UpdateBackups } from './storage/update-backups';
import type { WritingFile } from './storage/writing';
import type { OpenFilm } from './updates';

const mostRecent = 8;
const projectFilter = { name: `${app.name} project`, extensions: [extension] };

/** The setting each folder is kept in. You can't move the backups. */
const folderSettings = { projects: 'projectsFolder', exports: 'exportFolder' } as const;
type MovableFolder = keyof typeof folderSettings;

/** The only kinds of file the window can save. */
const exportFilters: Record<ExportFormat, { name: string; extensions: string[] }> = {
  pdf: { name: 'PDF', extensions: ['pdf'] },
  csv: { name: 'Spreadsheet', extensions: ['csv'] },
  fdx: { name: 'Final Draft', extensions: ['fdx'] },
  fountain: { name: 'Fountain', extensions: ['fountain'] },
};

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
  /** Google Drive, once it's been set up. */
  readonly drive: Drive | null;
  /** Copies of everything, made before a new version of the app goes in. */
  readonly updateBackups: UpdateBackups;
  /** What has to be finished before any film's opened or changed. */
  ready: Promise<unknown> = Promise.resolve();
  /** The film to go back to after an update. */
  beforeUpdate: () => OpenFilm | null = () => null;
  readonly #store: FilmStore;
  readonly #shelf: Shelf;
  readonly #noteFile: string;
  /** A project double-clicked in Finder or File Explorer, waiting to be opened. */
  #fromOutside: string | null = null;
  #interrupted: OpenNote | null = null;
  #calmDown: NodeJS.Timeout | undefined;

  constructor(
    folder: string,
    private readonly preferences: PreferenceFile,
    private readonly writing: WritingFile,
    private readonly getWindow: () => BrowserWindow | null,
  ) {
    this.#store = new FilmStore(folder, () => backupLimits(preferences.current));
    this.#shelf = new Shelf(join(folder, 'films.json'));
    this.#noteFile = join(folder, 'open.json');
    const needs = {
      store: this.#store,
      shelf: this.#shelf,
      places: () => ({ folder: this.folder, others: preferences.current.recent }),
      bin: (path: string) => shell.trashItem(path),
      onMove: (from: string, to: string | null) => this.#moved(from, to),
    };
    this.updateBackups = new UpdateBackups(join(folder, 'Before Updates'), filmFiles(needs), {
      read: () => readFile(preferences.path).catch(ifMissing),
      write: (text) => preferences.restore(text),
      readWriting: () => writing.text,
      bringBackWriting: (text) => writing.bringBack(text),
    });
    const google = findGoogle();
    const films = filmsHere(needs);
    this.drive = google && new Drive({
      folder,
      google,
      films: {
        ...films,
        list: async () => {
          await this.ready;
          return films.list();
        },
      },
      keepsNew: () => preferences.current.keepInDrive,
      getWindow,
    });
  }

  /** Where new films go, unless you've chosen somewhere else. */
  get folder(): string {
    return this.preferences.current.projectsFolder || join(app.getPath('documents'), app.name);
  }

  get #folders(): NonNullable<Places['folders']> {
    return {
      projects: this.folder,
      exports: this.preferences.current.exportFolder || null,
      backups: this.#store.backups.folder,
    };
  }

  openFromOutside(path: string): void {
    this.#fromOutside = path;
    this.getWindow()?.webContents.send('open-from-outside');
  }

  listen(): void {
    const answer = answerFor(this.getWindow);
    this.drive?.listen(answer);
    answer('get-home', () => this.#home());
    answer('change-film', (key: string, action: FilmAction) => this.#changeFilm(key, action));
    answer('look-at-film', async (id: string) => {
      try {
        const path = this.#shelf.pathOfFilm(id);
        if (!path) return { kind: 'problem', message: 'That film isn’t where it was. It may have been moved or deleted.' };
        const { parts, name } = await this.#store.look(path);
        return { kind: 'read', parts, name: titleFor(readIndex(parts).title, name) };
      } catch (error) {
        return { kind: 'problem', message: explainOpening(error) };
      }
    });
    ipcMain.on('show-film', (_event, key: string) => {
      const path = this.#shelf.pathFor(key);
      if (path) shell.showItemInFolder(path);
    });
    answer('create-film', (parts: Parts, name: string, isNew: boolean) => this.#create(parts, name, isNew));
    answer('open-film', (source: OpenSource) => this.#open(source));
    answer('save', (film: number, change: FilmChange, isFull: boolean) => this.#save(film, change, isFull));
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
    answer('save-exports', (files: ExportFile[], format: ExportFormat, film: number | null) => this.#saveExports(files, format, film));
    answer('change-preferences', async (change: Partial<Preferences>) => {
      // Paths are only ever changed here, so the window can't point the app at anything it likes.
      const { recent: _recent, projectsFolder: _projects, exportFolder: _exports, ...allowed } = change;
      await this.preferences.change(allowed);
      if (change.backupLimitMB || change.backupCount) await this.#store.backups.tidy(backupLimits(this.preferences.current));
      if (change.keepInDrive !== undefined) this.drive?.sync.hurry();
    });
    answer('get-writing', () => this.writing.days);
    answer('add-writing', (more: unknown) => this.writing.add(readDays(more)));
    answer('forget-writing', () => this.writing.forget());
    answer('get-places', async (): Promise<Places> => {
      const copies = await this.#store.backups.list();
      const size = copies.reduce((total, copy) => total + copy.size, 0);
      return { folders: this.#folders, backups: { count: copies.length, size }, used: null, offline: null };
    });
    answer('choose-folder', (name: MovableFolder) => this.#chooseFolder(name));
    answer('reset-folder', (name: MovableFolder) => this.preferences.change({ [folderSettings[name]]: '' }));
    ipcMain.on('show-folder', (_event, name: FolderName) => void this.#showFolder(name));
    void this.#store.recovery.clearPictures().catch(() => {});
  }

  async #chooseFolder(name: MovableFolder): Promise<boolean> {
    const { filePaths } = await dialog.showOpenDialog(this.getWindow()!, {
      defaultPath: this.#folders[name] ?? app.getPath('documents'),
      buttonLabel: 'Use This Folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    const folder = filePaths[0];
    if (!folder) return false;
    await this.preferences.change({ [folderSettings[name]]: folder });
    return true;
  }

  async #showFolder(name: FolderName): Promise<void> {
    const folder = this.#folders[name];
    if (!folder) return;
    // The usual folders are only made once there's something to put in them.
    await mkdir(folder, { recursive: true }).catch(() => {});
    await shell.openPath(folder);
  }

  /** The names of the films opened lately. */
  recent(): string[] {
    return this.preferences.current.recent.map(nameOf);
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
    await this.ready;
    const { films, problems } = await this.#shelf.list(this.folder, this.preferences.current.recent, this.#store.known);
    return {
      films: films.map(({ key, path, changedAt, summary: { title, picture: _name, ...summary }, picture }) => ({
        ...summary,
        key,
        name: titleFor(title, nameOf(path)),
        folder: folderText(path, this.folder),
        // Films from before 0.3 don't say when they were edited, but their files do.
        editedAt: summary.editedAt || changedAt,
        createdAt: summary.createdAt || changedAt,
        picture,
      })),
      problems: problems.map(({ path, message }) => ({ name: nameOf(path), message })),
      recent: this.recent(),
      recoverable: await this.#store.recovery.list(),
    };
  }

  /** Renames, duplicates or deletes a film from the first screen. */
  async #changeFilm(key: string, action: FilmAction): Promise<string | null> {
    const path = this.#shelf.pathFor(key);
    if (!path) return 'That film isn’t there any more.';
    try {
      if (action.kind === 'rename') {
        await this.#moved(path, await this.#store.renameClosed(path, action.name.trim()));
      } else if (action.kind === 'duplicate') {
        await this.#store.duplicate(path);
      } else {
        const id = this.#shelf.idAt(path);
        // It goes to the Bin, so you can always get it back.
        await shell.trashItem(path);
        if (id) this.drive?.sync.removed({ id, key }, action.isEverywhere);
        await this.#moved(path, null);
      }
      this.drive?.sync.hurry();
      return null;
    } catch (error) {
      return isGone(error) ? explainOpening(error) : explain(error);
    }
  }

  /** A film's file has another name now, or it's gone. */
  #moved(from: string, to: string | null): Promise<void> {
    const { recent } = this.preferences.current;
    return this.preferences.change({ recent: recent.flatMap((one) => (one === from ? (to ?? []) : one)) });
  }

  async #save(film: number, change: FilmChange, isFull: boolean): Promise<SaveResult> {
    const outcome = await this.#store.save(film, change, isFull);
    const saved = this.#store.describe(film);
    if (saved) this.drive?.sync.saved({ ...saved, key: this.#keyOf(film) }, outcome.kind === 'saved');
    return this.#describe(film, outcome);
  }

  async #create(parts: Parts, name: string, isNew: boolean) {
    const { film, outcome } = await this.#store.create(this.folder, name, parts, isNew);
    const path = this.#store.pathOf(film);
    const made = path ? nameOf(path) : safeFileName(name);
    if (path) await this.#remember(path);
    if (!isNew) this.drive?.sync.hurry();
    await this.#noteOpen({ film, parts, name: made });
    return { film, name: made, key: this.#keyOf(film), result: this.#describe(film, outcome) };
  }

  async #open(source: OpenSource): Promise<OpenResult> {
    await this.ready;
    try {
      const before = source.from === 'drive' ? this.#store.pathOf(source.film) : null;
      const { opened, isRecovered, note } = await this.#find(source);
      if (!opened) return { kind: 'cancelled' };
      const path = this.#store.pathOf(opened.film);
      // There might be a newer version waiting, from another computer.
      if (source.from !== 'drive') this.drive?.sync.hurry();
      if (path) await this.#remember(path, before);
      await this.#noteOpen(opened, source.from === 'interrupted' ? (this.#interrupted?.tries ?? 0) + 1 : 0);
      return { kind: 'opened', ...opened, key: this.#keyOf(opened.film), isRecovered, note };
    } catch (error) {
      if (source.from === 'interrupted') await rm(this.#noteFile, { force: true });
      return { kind: 'problem', message: explainOpening(error) };
    }
  }

  async #find(source: OpenSource): Promise<{ opened: Opened | null; isRecovered: boolean; note?: string }> {
    switch (source.from) {
      case 'recovery':
        return { opened: await this.#recover(source.key), isRecovered: true };
      case 'interrupted': {
        const note = this.#interrupted;
        if (!note) return { opened: null, isRecovered: false };
        const copy = (await this.#store.recovery.list()).find(({ projectId }) => projectId === note.id);
        if (copy) return { opened: await this.#recover(copy.key, note.path), isRecovered: true };
        return { opened: note.path ? await this.#store.open(note.path) : null, isRecovered: true };
      }
      case 'updated': {
        const film = this.beforeUpdate();
        const path = film && (this.#shelf.pathOfFilm(film.id) ?? film.path);
        return { opened: path ? await this.#store.open(path) : null, isRecovered: false };
      }
      case 'backup': {
        const { copy, parts } = await this.#store.backups.read(source.key);
        return { opened: await this.#openCopy(`${copy.projectName} (backup)`, parts), isRecovered: false };
      }
      case 'drive': {
        const key = this.#keyOf(source.film);
        let found: { opened: Opened | null; note?: string } = { opened: null };
        await this.drive?.sync.take(key, async ({ bytes, version, name, from }) => {
          const opened = await this.#store.swap(source.film, version, bytes, name);
          if (!opened) return null;
          found = { opened, note: swappedIn(titleFor(readIndex(opened.parts).title, opened.name), from) };
          return { key: this.#keyOf(opened.film), name: opened.name };
        });
        return { ...found, isRecovered: false };
      }
      default: {
        const path = await this.#choosePath(source);
        // A backup stays just as it is, so what opens is a copy of it.
        if (path && (await this.#isBackup(path))) return { opened: await this.#openCopy(`${nameOf(path)} (backup)`, (await this.#store.look(path)).parts), isRecovered: false };
        return { opened: path ? await this.#store.open(path) : null, isRecovered: false };
      }
    }
  }

  #recover(key: string, path: string | null = null): Promise<Opened> {
    return this.#store.recover(key, this.folder, (id) => path ?? this.#shelf.pathOfFilm(id));
  }

  /** A folder can go by more than one name, when part of the way there is a shortcut to somewhere else. */
  async #isBackup(path: string): Promise<boolean> {
    const real = (path: string) => realpath(path).catch(() => path);
    return isInside(await real(this.updateBackups.folder), await real(path));
  }

  /** Puts a copy of a film in your projects folder, as a film of its own, and opens that. */
  async #openCopy(name: string, parts: Parts): Promise<Opened> {
    const separate = separateFilm(parts);
    const { film } = await this.#store.create(this.folder, name, separate, false);
    const path = this.#store.pathOf(film);
    return { film, parts: separate, name: path ? nameOf(path) : name };
  }

  async #choosePath(source: OpenSource): Promise<string | null> {
    if (source.from === 'home') return this.#shelf.pathFor(source.key);
    if (source.from === 'recent') return this.preferences.current.recent[source.index] ?? null;
    if (source.from === 'last') return this.preferences.current.recent[0] ?? null;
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
      this.drive?.sync.hurry();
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
      this.drive?.sync.hurry();
    }
    return result.kind === 'renamed' ? { ...result, key: this.#keyOf(film) } : result;
  }

  async #close(film: number, isBlank: boolean): Promise<void> {
    const path = this.#store.pathOf(film);
    const key = this.#keyOf(film);
    await this.#store.close(film, isBlank);
    if (key) this.drive?.sync.hurry(key);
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

  /** The film that's open now, to come back to after an update. */
  get openNow(): OpenFilm | null {
    if (!this.#openNow) return null;
    const { id, name, path } = this.#openNow;
    return { id, name, path };
  }

  /** Everything's saved and the app's about to close, so nothing's been interrupted. */
  async forgetOpen(): Promise<void> {
    clearTimeout(this.#calmDown);
    this.#openNow = null;
    await rm(this.#noteFile, { force: true });
  }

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
    Object.assign(this.#openNow, { id: this.#store.describe(film)!.id, path, name: nameOf(path) });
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

  /** What an open film's card is known by, or nothing when it hasn't got a file. */
  #keyOf(film: number): string {
    const path = this.#store.pathOf(film);
    return path ? this.#shelf.keyOf(path) : '';
  }

  #describe(film: number, outcome: SaveOutcome): SaveResult {
    if (outcome.kind !== 'saved') return outcome;
    return { ...outcome, name: nameOf(this.#store.pathOf(film)!), key: this.#keyOf(film) };
  }

  async #readImport(): Promise<ImportResult> {
    const { filePaths } = await dialog.showOpenDialog(this.getWindow()!, {
      filters: [{ name: 'Scripts', extensions: importEndings }],
      properties: ['openFile'],
    });
    const path = filePaths[0];
    if (!path) return { kind: 'cancelled' };
    try {
      if ((await stat(path)).size > biggestImport) {
        return { kind: 'problem', message: tooBig };
      }
      return { kind: 'read', ...importFileFrom(basename(path), await readFile(path)) };
    } catch (error) {
      return { kind: 'problem', message: explainOpening(error) };
    }
  }

  async #saveExport(
    contents: Uint8Array,
    suggestedName: string,
    format: ExportFormat,
    film: number | null,
  ): Promise<ExportResult | null> {
    const filter = exportFilters[format];
    if (!filter) throw new Error('Unknown format');
    const path = await this.#askWhere(join(this.#exportsFor(film), `${safeFileName(suggestedName)}.${filter.extensions[0]}`), filter);
    if (!path) return null;
    try {
      await safeWrite(path, contents);
      return { kind: 'saved', name: basename(path) };
    } catch {
      return { kind: 'problem', message: "The file couldn't be saved there. If it's open in another app, close it first." };
    }
  }

  /** Puts several files in a folder you choose. Any name that's taken gets a number, so nothing's ever replaced. */
  async #saveExports(files: ExportFile[], format: ExportFormat, film: number | null): Promise<ExportResult | null> {
    const ending = exportFilters[format]?.extensions[0];
    if (!ending) throw new Error('Unknown format');
    const { filePaths } = await dialog.showOpenDialog(this.getWindow()!, {
      defaultPath: this.#exportsFor(film),
      buttonLabel: 'Save Here',
      properties: ['openDirectory', 'createDirectory'],
    });
    const folder = filePaths[0];
    if (!folder) return null;
    try {
      for (const { name, contents } of files) await safeWrite(await freePath(folder, safeFileName(name), ending), contents);
      return { kind: 'saved', name: basename(folder) };
    } catch {
      return { kind: 'problem', message: 'Some of the files couldn’t be saved there. Check there’s enough space, or try another folder.' };
    }
  }

  /** Where exports go: the folder you've chosen in Settings, or beside the film. */
  #exportsFor(film: number | null): string {
    const current = film === null ? null : this.#store.pathOf(film);
    return this.#folders.exports ?? (current ? dirname(current) : app.getPath('documents'));
  }

  async #remember(path: string, before: string | null = null): Promise<void> {
    const others = this.preferences.current.recent.filter((recent) => recent !== path && recent !== before);
    await this.preferences.change({ recent: [path, ...others].slice(0, mostRecent) });
    app.addRecentDocument(path);
  }
}

const isGone = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

function explainOpening(error: unknown): string {
  if (error instanceof FilmFileError) return error.message;
  if (isGone(error)) {
    return "That project isn't there any more. It may have been moved, renamed or deleted.";
  }
  return `That project couldn't be opened (${error instanceof Error ? error.message : error}).`;
}
