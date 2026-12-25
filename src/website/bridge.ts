import { zipSync } from 'fflate';
import { homepage, productName, version } from '../../package.json';
import type {
  Bridge, CopyInfo, ExportFile, ExportFormat, ExportResult, FilmAction, Home, ImportResult, OpenResult, OpenSource, Places, SaveResult, StartInfo,
  UpdateAnswer,
} from '../shared/bridge';
import { biggestImport, importEndings, importFileFrom, tooBig } from '../shared/convert';
import { backupLimits } from '../shared/film/backups';
import { FilmFileError, packFilm, unpackFilm } from '../shared/film/file';
import { readIndex, writeIndex } from '../shared/film/film';
import { differentNames, extension, filmName, safeFileName, titleFor } from '../shared/film/names';
import { applyChange, type FilmChange, indexPart, isBig, type Parts } from '../shared/film/parts';
import { summaryOf } from '../shared/film/summary';
import { newId } from '../shared/id';
import type { Preferences } from '../shared/preferences';
import { download, pickFile, readFile } from './files';
import { type FilmRecord, Library } from './library';
import { claimFilm } from './locks';
import { changeSettings, readSettings } from './settings';
import { clearNote, notedFilms, noteUnsaved, readNote } from './unsaved';

interface OpenFilm {
  record: FilmRecord;
  parts: Parts;
  /** What's in the browser's storage now, which becomes the next backup. */
  stored: Parts;
  lastBackup: number;
  release: () => void;
}

const day = 24 * 60 * 60 * 1000;
const fileNameOf = ({ id, name }: FilmRecord) => ({ name, key: id });
const exportTypes: Record<ExportFormat, string> = {
  pdf: 'application/pdf',
  csv: 'text/csv',
  fdx: 'application/xml',
  fountain: 'text/plain',
};

/** The website's half of the bridge. Films are kept in this browser, and files are opened and downloaded. */
export class BrowserBridge implements Bridge {
  #library: Library | null = null;
  #preferences = readSettings();
  readonly #films = new Map<number, OpenFilm>();
  #last = 0;
  /** The films on the first screen, in the order they're shown. */
  #listed: string[] = [];
  /** A file that's been dropped on the page, waiting to be opened. */
  #dropped: File | null = null;
  /** A file whose film is here already, while you're asked which one you'd like. */
  #chosen: { parts: Parts; name: string } | null = null;
  readonly drive = null;

  async start(): Promise<StartInfo> {
    let advice: string | null = null;
    try {
      this.#library = await Library.open();
      await this.#recoverUnsaved();
      await this.#removeBlank();
      void this.#library.tidy(backupLimits(this.#preferences)).catch(() => {});
    } catch {
      advice = `This browser isn’t letting ${productName} save anything. Check that it allows this website to store data, then reload the page.`;
    }
    const open = tabNote.read();
    const film = open && (await this.#library?.film(open.id));
    return {
      version,
      isMac: /Mac|iPhone|iPad|iPod/.test(navigator.platform),
      preferences: this.#preferences,
      advice,
      interrupted: film ? { name: film.name, isAutomatic: !open.tries } : null,
      drive: null,
    };
  }

  async getHome(): Promise<Home> {
    const films = (await this.#library?.films()) ?? [];
    films.sort((a, b) => Math.max(b.openedAt, b.savedAt) - Math.max(a.openedAt, a.savedAt));
    this.#listed = films.map(({ id }) => id);
    const pictures = (await this.#library?.pictures(films.map(({ summary }) => summary.picture ?? ''))) ?? [];
    const names = films.map(({ summary, name }) => titleFor(summary.title, name));
    return {
      films: films.map(({ id, summary: { title: _title, ...summary } }, index) => ({
        ...summary,
        id,
        key: id,
        name: names[index]!,
        folder: null,
        picture: pictures[index] ?? null,
      })),
      problems: [],
      recent: names.slice(0, 8),
      recoverable: [],
    };
  }

  /** Renames, duplicates or deletes a film from the first screen. */
  async changeFilm(id: string, action: FilmAction): Promise<string | null> {
    // A film that's open in another tab is that tab's to change.
    const release = await claimFilm(id, 0);
    if (!release) return 'That film is open in another tab or window. Close it there first.';
    try {
      const record = await this.#kept.film(id);
      if (!record) return 'That film isn’t in this browser any more.';
      const parts = await this.#kept.partsOfFilm(record);
      if (action.kind === 'delete') {
        // Its last version stays with the backups, so it can still come back.
        await this.#kept.keepBackup(record, parts);
        await this.#kept.remove(id);
      } else if (action.kind === 'duplicate') {
        const title = `${titleFor(record.index.title, record.name)} copy`;
        const index = { ...record.index, id: newId(), title };
        const copy = await this.#add({ ...parts, [indexPart]: writeIndex(index) }, title, false);
        const saved = await this.#write(copy);
        copy.release();
        if (saved.kind === 'problem') return saved.message;
      } else {
        const title = action.name.trim();
        const name = safeFileName(title);
        if (await this.#isTaken(name, id)) return `There’s already a film called “${name}” in this browser.`;
        const index = { ...record.index, title };
        const summary = { ...record.summary, title };
        await this.#kept.write({ ...record, name, index, summary, isNew: false }, { [indexPart]: writeIndex(index) }, []);
      }
      return null;
    } catch (error) {
      return explain(error);
    } finally {
      release();
    }
  }

  /** There aren't any files to show. */
  showFilm(): void {}

  async lookAtFilm(id: string) {
    const record = await this.#library?.film(id).catch(() => undefined);
    if (!record) return { kind: 'problem' as const, message: 'That film isn’t in this browser any more.' };
    try {
      const parts = await this.#kept.partsOfFilm(record);
      return { kind: 'read' as const, name: titleFor(record.index.title, record.name), parts };
    } catch (error) {
      return { kind: 'problem' as const, message: explain(error) };
    }
  }

  // Films

  async createFilm(parts: Parts, name: string, isNew: boolean) {
    const open = await this.#add(parts, name, isNew);
    void navigator.storage?.persist?.().catch(() => {});
    const film = this.#open(open);
    return { film, ...fileNameOf(open.record), result: await this.#write(open) };
  }

  async openFilm(source: OpenSource): Promise<OpenResult> {
    try {
      switch (source.from) {
        case 'home':
          return await this.#openHere(source.key);
        case 'recent':
          return await this.#openHere(this.#listed[source.index]!);
        case 'last':
          return this.#listed[0] ? await this.#openHere(this.#listed[0]) : { kind: 'cancelled' };
        case 'interrupted': {
          const { id, tries } = tabNote.read()!;
          return await this.#openHere(id, tries + 1);
        }
        case 'backup': {
          const { copy, parts } = await this.#kept.readBackup(source.key);
          return await this.#openSeparate(parts, `${copy.projectName} (backup)`);
        }
        case 'chosen-file': {
          const { parts, name } = this.#chosen!;
          this.#chosen = null;
          return source.as === 'here' ? await this.#openHere(readIndex(parts).id) : await this.#openSeparate(parts, name);
        }
        case 'outside': {
          const file = this.#dropped;
          this.#dropped = null;
          return file ? await this.#openFile(file) : { kind: 'cancelled' };
        }
        default: {
          const file = await pickFile([`.${extension}`]);
          return file ? await this.#openFile(file) : { kind: 'cancelled' };
        }
      }
    } catch (error) {
      if (source.from === 'interrupted') tabNote.clear();
      return { kind: 'problem', message: explain(error) };
    }
  }

  async save(film: number, change: FilmChange): Promise<SaveResult> {
    const open = this.#films.get(film)!;
    const parts = applyChange(open.parts, change);
    if (!parts) {
      const message = 'Part of this film wasn’t saved. Saving again usually fixes it.';
      return { kind: 'problem', reason: 'failed', message, isSafe: false };
    }
    open.parts = parts;
    open.record = { ...open.record, isNew: false };
    return this.#write(open);
  }

  /** On the website, Save As downloads a copy. The film itself stays in this browser. */
  async saveAs(film: number, change: FilmChange): Promise<SaveResult> {
    const result = await this.save(film, change);
    const open = this.#films.get(film)!;
    download(packFilm(open.parts), `${safeFileName(open.record.name)}.${extension}`, 'application/zip');
    if (result.kind === 'problem') {
      return { ...result, message: `A copy was downloaded, but the film still isn’t saved in this browser. ${result.message}` };
    }
    open.record = { ...open.record, copied: { revision: open.record.index.revision, at: Date.now() } };
    await this.#library?.write(open.record, {}, []).catch(() => {});
    return result;
  }

  async renameFilm(film: number, name: string) {
    const open = this.#films.get(film)!;
    const wanted = safeFileName(name);
    if (wanted === open.record.name) return { kind: 'renamed' as const, ...fileNameOf(open.record) };
    if (await this.#isTaken(wanted, open.record.id)) {
      return { kind: 'problem' as const, message: `There’s already a film called “${wanted}” in this browser.` };
    }
    open.record = { ...open.record, name: wanted, isNew: false };
    try {
      await this.#kept.write(open.record, {}, []);
      return { kind: 'renamed' as const, ...fileNameOf(open.record) };
    } catch (error) {
      return { kind: 'problem' as const, message: explain(error) };
    }
  }

  async closeFilm(film: number, isBlank: boolean): Promise<void> {
    const open = this.#films.get(film);
    if (!open) return;
    this.#films.delete(film);
    const { id, isNew } = open.record;
    const isStillOpen = [...this.#films.values()].some(({ record }) => record.id === id);
    if (!isStillOpen && tabNote.read()?.id === id) tabNote.clear();
    if (!isStillOpen && isNew && isBlank) await this.#library?.remove(id).catch(() => {});
    open.release();
  }

  // Backups, and files from other apps

  async listBackups(): Promise<CopyInfo[]> {
    return (await this.#library?.backups()) ?? [];
  }

  async keepBackup(film: number, change: FilmChange): Promise<void> {
    const { record, parts } = this.#films.get(film)!;
    await this.#kept.keepBackup(record, applyChange(parts, change) ?? parts);
  }

  async readBackup(key: string) {
    try {
      return { kind: 'read' as const, parts: (await this.#kept.readBackup(key)).parts };
    } catch (error) {
      return { kind: 'problem' as const, message: explain(error) };
    }
  }

  async readImport(): Promise<ImportResult> {
    const file = await pickFile(importEndings.map((ending) => `.${ending}`));
    if (!file) return { kind: 'cancelled' };
    if (file.size > biggestImport) return { kind: 'problem', message: tooBig };
    try {
      return { kind: 'read', ...importFileFrom(file.name, await readFile(file)) };
    } catch (error) {
      return { kind: 'problem', message: explain(error) };
    }
  }

  async saveExport(contents: Uint8Array, suggestedName: string, format: ExportFormat): Promise<ExportResult> {
    const name = `${safeFileName(suggestedName)}.${format}`;
    download(contents, name, exportTypes[format]);
    return { kind: 'saved', name };
  }

  /** Browsers don't like several downloads at once, so they come in one zip file. */
  async saveExports(files: ExportFile[], suggestedName: string, format: ExportFormat): Promise<ExportResult> {
    const names = differentNames(files.map(({ name }) => safeFileName(name)));
    // PDFs are already as small as they'll go.
    const packed = zipSync(Object.fromEntries(files.map(({ contents }, index) => [`${names[index]}.${format}`, contents])), { level: 0 });
    const name = `${safeFileName(suggestedName)}.zip`;
    download(packed, name, 'application/zip');
    return { kind: 'saved', name };
  }

  // The window

  async changePreferences(change: Partial<Preferences>): Promise<void> {
    this.#preferences = changeSettings(change);
    if (change.backupLimitMB || change.backupCount) {
      await this.#library?.tidy(backupLimits(this.#preferences)).catch(() => {});
    }
  }

  async getPlaces(): Promise<Places> {
    const copies = await this.listBackups();
    const size = copies.reduce((total, copy) => total + copy.size, 0);
    const used = await navigator.storage?.estimate?.().then(({ usage }) => usage ?? null).catch(() => null);
    return { folders: null, backups: { count: copies.length, size }, used: used ?? null };
  }

  /** A website can't choose folders. Files go wherever your browser puts downloads. */
  async chooseFolder(): Promise<boolean> {
    return false;
  }
  async resetFolder(): Promise<void> {}
  showFolder(): void {}

  /** The page draws its own menus, so there's nothing to pass on. */
  setMenu(): void {}

  setTitle(title: string): void {
    document.title = title === productName ? title : `${title} – ${productName}`;
  }

  setLook({ bar }: { bar: string }): void {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bar);
  }

  finishClosing(): void {}

  async checkForUpdates(): Promise<UpdateAnswer> {
    try {
      const newest = (await (await fetch('version.json', { cache: 'no-store' })).json()) as { build: string };
      return { kind: newest.build === __BUILD__ ? 'newest' : 'ready' };
    } catch {
      return { kind: 'problem', message: 'You seem to be offline. Try again once you’re connected.' };
    }
  }

  showLicences(): void {
    window.open('licences.txt', '_blank', 'noopener');
  }

  edit(): boolean {
    return false;
  }

  showGuide(): void {
    window.open(`${homepage}#readme`, '_blank', 'noopener');
  }

  async needsCopy(film: number): Promise<{ since: number | null } | null> {
    const { record } = this.#films.get(film)!;
    const { copied, createdAt, index, isNew } = record;
    const { copyReminders, remindAfter } = this.#preferences;
    if (isNew || !copyReminders || Date.now() < remindAfter) return null;
    if (!copied) return Date.now() - createdAt > day ? { since: null } : null;
    return index.revision !== copied.revision && Date.now() - copied.at > 7 * day ? { since: copied.at } : null;
  }

  /** The menus are in the page, and they run commands themselves. */
  onCommand(): void {}
  onCloseRequest(): void {}

  onOpenFromOutside(listener: () => void): void {
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
    window.addEventListener('dragover', (event) => hasFiles(event) && event.preventDefault(), true);
    window.addEventListener(
      'drop',
      (event) => {
        const file = [...(event.dataTransfer?.files ?? [])].find(({ name }) => name.toLowerCase().endsWith(`.${extension}`));
        if (!file) return;
        event.preventDefault();
        event.stopPropagation();
        this.#dropped = file;
        listener();
      },
      true,
    );
  }

  onHide(listener: () => { film: number; change: FilmChange } | null): void {
    const hide = () => {
      const unsaved = listener();
      const open = unsaved && this.#films.get(unsaved.film);
      if (open) noteUnsaved(open.record.id, unsaved.change);
    };
    window.addEventListener('pagehide', () => {
      hide();
      // Leaving in the usual way means the film is fine to open again by itself.
      const open = tabNote.read();
      if (open) tabNote.write({ ...open, tries: 0 });
    });
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && hide());
  }

  // Inside

  /** The library, for things that can't work without it. */
  get #kept(): Library {
    if (!this.#library) throw new Error('this browser isn’t letting the website store anything');
    return this.#library;
  }

  #open(film: OpenFilm, tries = 0): number {
    this.#films.set(++this.#last, film);
    tabNote.write({ id: film.record.id, tries });
    return this.#last;
  }

  async #add(parts: Parts, name: string, isNew: boolean, copied: FilmRecord['copied'] = null): Promise<OpenFilm> {
    const index = readIndex(parts);
    const now = Date.now();
    const record: FilmRecord = {
      id: index.id,
      name: await this.#freeName(safeFileName(name)),
      index,
      summary: summaryOf(parts, index),
      createdAt: now,
      openedAt: now,
      savedAt: now,
      pictures: [],
      isNew,
      copied,
    };
    const release = await claimFilm(index.id);
    return { record, parts, stored: {}, lastBackup: 0, release: release ?? (() => {}) };
  }

  async #openNew(parts: Parts, name: string, copied: FilmRecord['copied'] = null): Promise<OpenResult> {
    const open = await this.#add(parts, name, false, copied);
    const saved = await this.#write(open);
    if (saved.kind === 'problem') {
      open.release();
      return { kind: 'problem', message: saved.message };
    }
    return { kind: 'opened', film: this.#open(open), parts, ...fileNameOf(open.record), isRecovered: false };
  }

  async #openHere(id: string, tries = 0): Promise<OpenResult> {
    const found = await this.#kept.film(id);
    if (!found) return { kind: 'problem', message: 'That film isn’t in this browser any more.' };
    const release = await claimFilm(id);
    if (!release) {
      return { kind: 'problem', message: `“${found.name}” is already open in another tab or window. Close it there first.` };
    }
    const open = await this.#withUnsaved({ ...found, openedAt: Date.now() }, release);
    const { record, parts } = open;
    await this.#kept.write(record, {}, []);
    const film = this.#open(open, tries);
    // If it stays open for a while, opening it by itself again after a reload is safe.
    if (tries > 0) setTimeout(() => tabNote.read()?.id === id && tabNote.write({ id, tries: 0 }), 20_000);
    return { kind: 'opened', film, parts, ...fileNameOf(record), isRecovered: false };
  }

  /** A film with a new ID, so it and the one it came from never get in each other's way. */
  #openSeparate(parts: Parts, name: string): Promise<OpenResult> {
    return this.#openNew({ ...parts, [indexPart]: writeIndex({ ...readIndex(parts), id: newId() }) }, name);
  }

  /** Opens a file from this device. If the film's here already, nothing you've written is ever lost. */
  async #openFile(file: File): Promise<OpenResult> {
    const parts = unpackFilm(await readFile(file));
    const { id, revision } = readIndex(parts);
    const name = filmName(file.name);
    const copied = { revision, at: Date.now() };
    const here = await this.#kept.film(id);
    if (!here) return this.#openNew(parts, name, copied);

    if (here.index.revision === revision) return this.#openHere(id);
    if (here.copied?.revision !== here.index.revision) {
      // The one here has changes the file doesn't, so you choose.
      this.#chosen = { parts, name };
      return { kind: 'newer-here', name: here.name, savedAt: here.savedAt };
    }
    // Nothing's changed here since it was last in a file, so the file has the newest version. The
    // one here is kept as a backup.
    const opened = await this.#openHere(id);
    if (opened.kind !== 'opened') return opened;
    const open = this.#films.get(opened.film)!;
    open.parts = parts;
    open.record = { ...open.record, copied };
    const saved = await this.#write(open);
    if (saved.kind === 'saved') {
      return { ...opened, parts, note: 'This is the version from your file. The one that was here is in Restore Backup.' };
    }
    await this.closeFilm(opened.film, false);
    return { kind: 'problem', message: saved.kind === 'problem' ? saved.message : '' };
  }

  async #write(open: OpenFilm): Promise<SaveResult> {
    const { parts, stored } = open;
    const at = Date.now();
    const changed = Object.fromEntries(Object.entries(parts).filter(([name, bytes]) => stored[name] !== bytes));
    const removed = Object.keys(stored).filter((name) => !(name in parts));
    const isBackupDue = stored[indexPart] !== undefined && at - open.lastBackup >= backupLimits(this.#preferences).every;
    const index = readIndex(parts);
    const summary = summaryOf(parts, index);
    const record = { ...open.record, index, summary, savedAt: at, pictures: Object.keys(parts).filter(isBig) };
    try {
      await this.#kept.write(record, changed, removed, isBackupDue ? stored : undefined);
    } catch (error) {
      return { kind: 'problem', reason: 'failed', message: explain(error), isSafe: false };
    }
    open.stored = parts;
    open.record = { ...open.record, index, summary, savedAt: at, pictures: record.pictures };
    clearNote(record.id, at);
    if (isBackupDue) {
      open.lastBackup = at;
      void this.#library!.tidy(backupLimits(this.#preferences)).catch(() => {});
    }
    return { kind: 'saved', at, ...fileNameOf(record), changedElsewhere: false };
  }

  async #isTaken(name: string, exceptId: string): Promise<boolean> {
    return (await this.#library?.films())?.some((other) => other.name === name && other.id !== exceptId) ?? false;
  }

  async #freeName(name: string): Promise<string> {
    const taken = new Set((await this.#library?.films())?.map((film) => film.name));
    for (let number = 1; ; number++) {
      const free = number === 1 ? name : `${name} ${number}`;
      if (!taken.has(free)) return free;
    }
  }

  /** Puts back the last words from other tabs that closed before they could save them. */
  async #recoverUnsaved(): Promise<void> {
    const mine = tabNote.read()?.id;
    for (const id of notedFilms()) {
      if (id === mine) continue;
      const release = await claimFilm(id, 0);
      if (!release) continue;
      const record = await this.#kept.film(id);
      if (record) await this.#withUnsaved(record, release);
      clearNote(id, Infinity);
      release();
    }
  }

  /** Reads a film, with any words that were noted down as its tab closed. Those are saved now. */
  async #withUnsaved(record: FilmRecord, release: () => void): Promise<OpenFilm> {
    const stored = await this.#kept.partsOfFilm(record);
    const open: OpenFilm = { record, parts: stored, stored, lastBackup: 0, release };
    const note = readNote(record.id);
    if (!note || note.at <= record.savedAt) return open;
    const keep = note.change.keep.filter((name) => note.change.parts[name] ?? stored[name]);
    open.parts = applyChange(stored, { ...note.change, keep })!;
    open.record = { ...record, isNew: false };
    await this.#write(open);
    return open;
  }

  /** A tab that's closed can't tidy up a script that was never written in, so it's done here. */
  async #removeBlank(): Promise<void> {
    const open = tabNote.read()?.id;
    for (const { id, isNew } of await this.#kept.films()) {
      if (!isNew || id === open) continue;
      const release = await claimFilm(id, 0);
      if (!release) continue;
      await this.#kept.remove(id);
      release();
    }
  }
}

/** Which film this tab has open, so it's still there after a reload. A new tab starts on the first screen. */
const tabNote = {
  read(): { id: string; tries: number } | null {
    try {
      return JSON.parse(sessionStorage.getItem('film') ?? 'null');
    } catch {
      return null;
    }
  },
  write(note: { id: string; tries: number }): void {
    try {
      sessionStorage.setItem('film', JSON.stringify(note));
    } catch {
      // Only means a reload goes to the first screen.
    }
  },
  clear(): void {
    try {
      sessionStorage.removeItem('film');
    } catch {
      // Nothing was written, so there's nothing to clear.
    }
  },
};

function explain(error: unknown): string {
  if (error instanceof FilmFileError) return error.message;
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return 'There’s no room left for this website on your device. Make some space, then try again.';
  }
  if (error instanceof DOMException && error.name === 'InvalidStateError') {
    return `A newer version of ${productName} is open in another tab. Reload this page to carry on.`;
  }
  return `That didn’t work (${error instanceof Error ? error.message : error}).`;
}
