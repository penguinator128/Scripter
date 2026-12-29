import { zipSync } from 'fflate';
import { homepage, productName, version } from '../../package.json';
import type {
  Bridge, CopyInfo, ExportFile, ExportFormat, ExportResult, FilmAction, Home, ImportResult, OpenResult, OpenSource, Places, SaveResult, StartInfo,
} from '../shared/bridge';
import { biggestImport, importEndings, importFileFrom, tooBig } from '../shared/convert';
import { swappedIn } from '../shared/drive/words';
import { backupLimits } from '../shared/film/backups';
import { FilmFileError, packFilm, unpackFilm } from '../shared/film/file';
import { readIndex, separateFilm, writeIndex } from '../shared/film/film';
import { differentNames, extension, filmName, safeFileName, titleFor } from '../shared/film/names';
import { applyChange, type FilmChange, indexPart, type Parts, sizeOf } from '../shared/film/parts';
import { newId } from '../shared/id';
import type { Preferences } from '../shared/preferences';
import type { WritingDays } from '../shared/writing/days';
import { BrowserDrive } from './drive';
import { explain } from './explain';
import { giveFile, pickFile, readFile, whenReady } from './files';
import { detailsOf } from './films-here';
import { GoogleSignIn } from './google';
import { type FilmRecord, Library } from './library';
import { claimFilm } from './locks';
import { changeSettings, readSettings } from './settings';
import { clearNote, notedFilms, noteUnsaved, readNote } from './unsaved';
import { UpdateBackups } from './update-backups';
import { Updates } from './updates';
import { forgetWriting, noteWriting, readWriting } from './writing';

/** What Google knows the website by, from the settings it was built with. Blank when there isn't one, and then there's no Google Drive. */
declare const __GOOGLE_ID__: string;

interface OpenFilm {
  record: FilmRecord;
  parts: Parts;
  /** What's in the browser's storage now, which becomes the next backup. */
  stored: Parts;
  lastBackup: number;
  release: () => void;
  /** A newer version has taken over from this one, so anything this one still saves only goes to Backups. */
  isReplaced?: boolean;
}

const day = 24 * 60 * 60 * 1000;
const fileNameOf = ({ id, name }: FilmRecord) => ({ name, key: id });
const gone = 'That film isn’t in this browser any more.';
const taken = (name: string) => `There’s already a film called “${name}” in this browser.`;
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
  /** What's being saved right now. */
  readonly #writing = new Set<Promise<unknown>>();
  #queue: Promise<unknown> = Promise.resolve();
  /** Made straight away, because it reads what Google's page has brought back from the address. */
  readonly #google = __GOOGLE_ID__ ? new GoogleSignIn(__GOOGLE_ID__) : null;
  #updateBackups: UpdateBackups | null = null;
  readonly updates = new Updates({ backups: () => this.#updateBackups, onChange: () => this.drive?.syncing.hurry() });
  /** There from the start, once the website has an ID and somewhere to keep films. */
  drive: BrowserDrive | null = null;

  async start(): Promise<StartInfo> {
    let advice: string | null = null;
    try {
      this.#library = await Library.open();
      const tab = { inTurn: this.#inTurn.bind(this), isOpen: this.#isOpen.bind(this), tidy: () => this.#tidy() };
      this.#updateBackups = new UpdateBackups(this.#library, tab);
      // The one this tab had open is about to be opened again, and gets its last words back then.
      await this.#recoverUnsaved(tabNote.read()?.id);
      await this.#removeBlank();
      void this.#tidy();
      if (__GOOGLE_ID__) this.drive = new BrowserDrive(this.#google!, this.#library, {
        ...tab,
        recover: () => this.#inTurn(() => this.#recoverUnsaved()),
        saving: async () => {
          while (this.#writing.size > 0) await Promise.allSettled(this.#writing);
        },
      });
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
      drive: this.drive?.state ?? null,
      isNewVersion: this.updates.isNewVersion,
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
    try {
      return await this.#inTurn(() => this.#changeFilm(id, action));
    } catch (error) {
      return explain(error);
    }
  }

  async #changeFilm(id: string, action: FilmAction): Promise<string | null> {
    // A film that's open in another tab is that tab's to change.
    const release = await claimFilm(id, 0);
    if (!release) return 'That film is open in another tab or window. Close it there first.';
    try {
      const found = await this.#kept.read(id);
      if (!found) return gone;
      const { record, parts } = found;
      if (action.kind === 'delete') {
        await this.#kept.retire(record, parts);
        this.drive?.syncing.removed({ id, key: id }, action.isEverywhere);
      } else if (action.kind === 'duplicate') {
        const title = `${titleFor(record.index.title, record.name)} copy`;
        const copy = await this.#add(separateFilm(parts, title), title, false);
        const saved = await this.#write(copy);
        copy.release();
        if (saved.kind === 'problem') return saved.message;
      } else {
        const title = action.name.trim();
        const name = safeFileName(title);
        if (await this.#kept.isTaken(name, id)) return taken(name);
        // A title that can't all be a file's name has to go to your other devices inside the film.
        const index = { ...record.index, title, ...(title !== name && { revision: newId() }) };
        const summary = { ...record.summary, title };
        await this.#kept.write({ ...record, name, index, summary, isNew: false }, { [indexPart]: writeIndex(index) }, []);
      }
      this.drive?.syncing.hurry();
      return null;
    } finally {
      release();
    }
  }

  /** There aren't any files to show. */
  showFilm(): void {}

  async lookAtFilm(id: string) {
    try {
      const found = await this.#kept.read(id);
      if (!found) return { kind: 'problem' as const, message: gone };
      const { record, parts } = found;
      return { kind: 'read' as const, name: titleFor(record.index.title, record.name), parts };
    } catch (error) {
      return { kind: 'problem' as const, message: explain(error) };
    }
  }

  // Films

  async createFilm(parts: Parts, name: string, isNew: boolean) {
    void navigator.storage?.persist?.().catch(() => {});
    const made = await this.#inTurn(async () => {
      const open = await this.#add(parts, name, isNew);
      return { film: this.#open(open), ...fileNameOf(open.record), result: await this.#write(open) };
    });
    if (!isNew) this.drive?.syncing.hurry();
    return made;
  }

  async openFilm(source: OpenSource): Promise<OpenResult> {
    try {
      const dropped = this.#dropped;
      if (source.from === 'outside') this.#dropped = null;
      const file = source.from === 'outside' ? dropped : source.from === 'dialog' ? await pickFile([`.${extension}`]) : null;
      const result = await this.#inTurn(() => (file ? this.#openFile(file) : this.#find(source)));
      // There might be a newer version waiting, from another device.
      if (result.kind === 'opened' && source.from !== 'drive') this.drive?.syncing.hurry();
      return result;
    } catch (error) {
      if (source.from === 'interrupted') tabNote.clear();
      return { kind: 'problem', message: explain(error) };
    }
  }

  async #find(source: OpenSource): Promise<OpenResult> {
    switch (source.from) {
      case 'home':
        return this.#openHere(source.key);
      case 'recent':
        return this.#openHere(this.#listed[source.index]!);
      case 'last':
        return this.#listed[0] ? this.#openHere(this.#listed[0]) : { kind: 'cancelled' };
      case 'interrupted': {
        const { id, tries } = tabNote.read()!;
        return this.#openHere(id, tries + 1);
      }
      case 'backup': {
        const { copy, parts } = await this.#kept.readBackup(source.key);
        return this.#openNew(separateFilm(parts), `${copy.projectName} (backup)`);
      }
      case 'chosen-file': {
        const { parts, name } = this.#chosen!;
        this.#chosen = null;
        return source.as === 'here' ? this.#openHere(readIndex(parts).id) : this.#openNew(separateFilm(parts), name);
      }
      case 'drive':
        return this.#takeNewer(source.film);
      default:
        return { kind: 'cancelled' };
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
    const result = await this.#write(open);
    const { id, index } = open.record;
    if (!open.isReplaced) this.drive?.saved({ id, key: id, revision: index.revision, size: sizeOf(parts) }, result.kind === 'saved');
    return result;
  }

  /** On the website, Save As downloads a copy. The film itself stays in this browser. */
  async saveAs(film: number, change: FilmChange): Promise<SaveResult | null> {
    const result = await this.save(film, change);
    const open = this.#films.get(film)!;
    if (!(await giveFile(packFilm(open.parts), `${safeFileName(open.record.name)}.${extension}`, 'application/zip'))) return null;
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
    try {
      if (await this.#kept.isTaken(wanted, open.record.id)) return { kind: 'problem' as const, message: taken(wanted) };
      open.record = { ...open.record, name: wanted, isNew: false };
      await this.#kept.write(open.record, {}, []);
      this.drive?.syncing.hurry();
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
    if (!this.#isOpen(id)) {
      if (tabNote.read()?.id === id) tabNote.clear();
      if (isNew && isBlank) await this.#library?.remove(id).catch(() => {});
      this.drive?.syncing.hurry(id);
    }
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

  async saveExport(contents: Uint8Array, suggestedName: string, format: ExportFormat): Promise<ExportResult | null> {
    const name = `${safeFileName(suggestedName)}.${format}`;
    return (await giveFile(contents, name, exportTypes[format])) ? { kind: 'saved', name } : null;
  }

  /** Browsers don't like several downloads at once, so they come in one zip file. */
  async saveExports(files: ExportFile[], suggestedName: string, format: ExportFormat): Promise<ExportResult | null> {
    const names = differentNames(files.map(({ name }) => safeFileName(name)));
    // PDFs are already as small as they'll go.
    const packed = zipSync(Object.fromEntries(files.map(({ contents }, index) => [`${names[index]}.${format}`, contents])), { level: 0 });
    const name = `${safeFileName(suggestedName)}.zip`;
    return (await giveFile(packed, name, 'application/zip')) ? { kind: 'saved', name } : null;
  }

  // The window

  async getWriting(): Promise<WritingDays> {
    return readWriting();
  }

  async addWriting(more: WritingDays): Promise<void> {
    noteWriting(more);
  }

  async forgetWriting(): Promise<void> {
    forgetWriting();
  }

  async changePreferences(change: Partial<Preferences>): Promise<void> {
    this.#preferences = changeSettings(change);
    if (change.backupLimitMB || change.backupCount) await this.#tidy();
    if (change.keepInDrive !== undefined) this.drive?.syncing.hurry();
  }

  async getPlaces(): Promise<Places> {
    const copies = await this.listBackups();
    const size = copies.reduce((total, copy) => total + copy.size, 0);
    const used = await navigator.storage?.estimate?.().then(({ usage }) => usage ?? null).catch(() => null);
    return { folders: null, backups: { count: copies.length, size }, used: used ?? null, offline: this.updates.offline };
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

  onFileReady(listener: (name: string) => Promise<boolean>): void {
    whenReady(listener);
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
      if (open && !open.isReplaced) noteUnsaved(open.record.id, unsaved.change);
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

  /** Opening films, and changing ones that aren't open, happen one at a time, so neither can get in the other's way. */
  #inTurn<Result>(work: () => Promise<Result>): Promise<Result> {
    const result = this.#queue.then(work);
    this.#queue = result.catch(() => {});
    return result;
  }

  /** Whether this tab has a film open. */
  #isOpen(id: string): boolean {
    return [...this.#films.values()].some(({ record }) => record.id === id);
  }

  #tidy(): Promise<void> {
    return this.#library?.tidy(backupLimits(this.#preferences)).catch(() => {}) ?? Promise.resolve();
  }

  #open(film: OpenFilm, tries = 0): number {
    this.#films.set(++this.#last, film);
    tabNote.write({ id: film.record.id, tries });
    return this.#last;
  }

  async #add(parts: Parts, wanted: string, isNew: boolean, copied: FilmRecord['copied'] = null): Promise<OpenFilm> {
    const details = detailsOf(parts);
    const { id } = details.index;
    const name = (await this.#library?.freeName(safeFileName(wanted))) ?? safeFileName(wanted);
    const now = Date.now();
    const record = { id, name, ...details, createdAt: now, openedAt: now, savedAt: now, isNew, copied };
    return { record, parts, stored: {}, lastBackup: 0, release: (await claimFilm(id)) ?? (() => {}) };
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

  /**
   * Swaps the newer version from Google Drive into the film that's open, once the one that's there is
   * with the backups. It comes back as if it had just been opened.
   */
  async #takeNewer(film: number): Promise<OpenResult> {
    const before = this.#films.get(film)!;
    const { id } = before.record;
    let result: OpenResult = { kind: 'cancelled' };
    await this.drive?.syncing.take(id, async ({ bytes, version, name: wanted, from }) => {
      if (readIndex(before.parts).revision !== version) return null;
      const parts = unpackFilm(bytes);
      const details = detailsOf(parts);
      const name = await this.#kept.freeName(safeFileName(wanted), id);
      const record = { ...before.record, ...details, name, savedAt: details.index.editedAt || Date.now() };
      if (!(await this.#kept.replace(record, parts, version))) return null;
      before.isReplaced = true;
      clearNote(id, Infinity);
      void this.#tidy();
      const open = { record, parts, stored: parts, lastBackup: 0, release: (await claimFilm(id)) ?? (() => {}) };
      const note = swappedIn(titleFor(record.index.title, name), from);
      result = { kind: 'opened', film: this.#open(open), parts, ...fileNameOf(record), isRecovered: false, note };
      return fileNameOf(record);
    });
    return result;
  }

  async #openHere(id: string, tries = 0): Promise<OpenResult> {
    const release = await claimFilm(id);
    if (!release) {
      const { name = 'That film' } = (await this.#kept.film(id)) ?? {};
      return { kind: 'problem', message: `“${name}” is already open in another tab or window. Close it there first.` };
    }
    try {
      const open = await this.#withUnsaved(id, release);
      if (!open) throw new FilmFileError(gone);
      open.record = { ...open.record, openedAt: Date.now() };
      const { record, parts } = open;
      await this.#kept.write(record, {}, []);
      const film = this.#open(open, tries);
      // If it stays open for a while, opening it by itself again after a reload is safe.
      if (tries > 0) setTimeout(() => tabNote.read()?.id === id && tabNote.write({ id, tries: 0 }), 20_000);
      return { kind: 'opened', film, parts, ...fileNameOf(record), isRecovered: false };
    } catch (error) {
      release();
      throw error;
    }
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
    const writing = this.#writeNow(open);
    this.#writing.add(writing);
    try {
      return await writing;
    } finally {
      this.#writing.delete(writing);
    }
  }

  async #writeNow(open: OpenFilm): Promise<SaveResult> {
    const { parts, stored } = open;
    const at = Date.now();
    const changed = Object.fromEntries(Object.entries(parts).filter(([name, bytes]) => stored[name] !== bytes));
    const removed = Object.keys(stored).filter((name) => !(name in parts));
    const isBackupDue = stored[indexPart] !== undefined && at - open.lastBackup >= backupLimits(this.#preferences).every;
    const details = { ...detailsOf(parts), savedAt: at };
    const record = { ...open.record, ...details };
    try {
      if (open.isReplaced) await this.#kept.keepBackup(record, parts);
      else await this.#kept.write(record, changed, removed, isBackupDue ? stored : undefined);
    } catch (error) {
      return { kind: 'problem', reason: 'failed', message: explain(error), isSafe: false };
    }
    open.stored = parts;
    open.record = { ...open.record, ...details };
    if (!open.isReplaced) clearNote(record.id, at);
    if (isBackupDue) {
      open.lastBackup = at;
      void this.#tidy();
    }
    return { kind: 'saved', at, ...fileNameOf(record), changedElsewhere: false };
  }

  /** Puts back the last words from tabs that closed before they could save them. */
  async #recoverUnsaved(except?: string): Promise<void> {
    for (const id of notedFilms()) {
      if (id === except || this.#isOpen(id)) continue;
      const release = await claimFilm(id, 0);
      if (!release) continue;
      await this.#withUnsaved(id, release);
      clearNote(id, Infinity);
      release();
    }
  }

  /** Reads a film, with any words that were noted down as its tab closed. Those are saved now. Null if it's gone. */
  async #withUnsaved(id: string, release: () => void): Promise<OpenFilm | null> {
    const found = await this.#kept.read(id);
    if (!found) return null;
    const { record, parts: stored } = found;
    const open: OpenFilm = { record, parts: stored, stored, lastBackup: 0, release };
    const note = readNote(id);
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
