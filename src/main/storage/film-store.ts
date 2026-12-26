import { constants } from 'node:fs';
import { copyFile, readFile, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { BackupLimits } from '../../shared/film/backups';
import { FilmFileError, packFilm, unpackFilm } from '../../shared/film/file';
import { readIndex, separateFilm, writeIndex } from '../../shared/film/film';
import { extension, filmName, safeFileName, titleFor } from '../../shared/film/names';
import { applyChange, type FilmChange, indexPart, type Parts } from '../../shared/film/parts';
import { newId } from '../../shared/id';
import { type CameFrom, CopyFolder } from './copies';
import { safeWrite } from './safe-write';
import { type Known, seenAs } from './shelf';

export type SaveOutcome =
  | { kind: 'saved'; at: number; changedElsewhere: boolean; newId?: string }
  /** Only the safety copy was written. The file itself comes a little later. */
  | { kind: 'kept'; at: number }
  /** The film's file couldn't be written. `isSafe` says whether a safety copy was. */
  | { kind: 'problem'; reason: 'no-file' | 'missing' | 'failed'; message: string; isSafe: boolean };

/** A film that's open. */
interface Film {
  id: string;
  name: string;
  /** Null when it couldn't be given a file. It's kept as a safety copy until you choose a place. */
  path: string | null;
  parts: Parts;
  /** What its file looked like when we last read or wrote it, to notice if something else changes it. */
  lastSeen: string | null;
  /** The version that's in the file, which becomes the next backup. */
  inFile: Parts | null;
  lastBackup: number;
  /** Made just now by New Script. If nothing's ever written in it, it can go again. */
  isNew: boolean;
  queue: Promise<unknown>;
}

export interface Opened {
  film: number;
  parts: Parts;
  name: string;
}

/** The name of the film in a file. */
export const nameOf = (path: string) => filmName(basename(path));

/**
 * Looks after the films that are open: where their files are, their backups, and their safety copies.
 * It knows nothing about the window.
 */
export class FilmStore {
  readonly backups: CopyFolder;
  readonly recovery: CopyFolder;
  readonly #films = new Map<number, Film>();
  #last = 0;
  /** Opening a film, and changing the file of one that isn't open, wait for each other. */
  #files: Promise<unknown> = Promise.resolve();

  constructor(
    folder: string,
    private readonly limits: () => BackupLimits,
  ) {
    this.backups = new CopyFolder(join(folder, 'Backups'));
    this.recovery = new CopyFolder(join(folder, 'Recovery'));
  }

  pathOf(film: number): string | null {
    return this.#films.get(film)?.path ?? null;
  }

  /** Which film this is, which version of it, and how big its file is. */
  describe(film: number): { id: string; revision: string; size: number } | null {
    const open = this.#films.get(film);
    if (!open) return null;
    return { id: open.id, revision: readIndex(open.parts).revision, size: Number(open.lastSeen?.split(' ')[1]) || 0 };
  }

  /** What's in a file, without reading it again, if that film's open and nothing else has changed it. */
  readonly known: Known = (path, seen) => {
    const open = this.#openAt(path);
    return open?.lastSeen === seen ? open.inFile : null;
  };

  /** Whether a file is only there because it was made just now, and nothing's been written in it. */
  isBlank(path: string): boolean {
    return this.#openAt(path)?.isNew ?? false;
  }

  #openAt(path: string): Film | undefined {
    return [...this.#films.values()].find((film) => film.path === path);
  }

  open(path: string): Promise<Opened> {
    return this.#withFiles(async () => {
      const lastSeen = await fingerprint(path);
      const parts = unpackFilm(await readFile(path));
      return this.#add({ name: nameOf(path), path, parts, inFile: parts, lastSeen });
    });
  }

  /** Reads a film without opening it, so it can't be changed. */
  async look(path: string): Promise<{ parts: Parts; name: string }> {
    return { parts: unpackFilm(await readFile(path)), name: nameOf(path) };
  }

  /** Makes a new film in a folder, with a file of its own from the start. */
  async create(folder: string, name: string, parts: Parts, isNew: boolean): Promise<{ film: number; outcome: SaveOutcome }> {
    const wanted = safeFileName(name);
    const { film } = this.#add({ name: wanted, path: null, parts, inFile: null, lastSeen: null });
    const made = this.#films.get(film)!;
    try {
      const path = await freePath(folder, wanted);
      await safeWrite(path, packFilm(parts));
      Object.assign(made, { path, name: nameOf(path), inFile: parts, lastSeen: await fingerprint(path), isNew });
      return { film, outcome: { kind: 'saved', at: Date.now(), changedElsewhere: false } };
    } catch (error) {
      return { film, outcome: await this.#problem(made, 'failed', explain(error)) };
    }
  }

  /**
   * Opens a safety copy, and carries on in the film's own file if it's still there. Copies made by 0.2
   * don't say where that is, so `whereIs` does. One that's never had a file gets one in this folder.
   */
  async recover(key: string, folder: string, whereIs: (id: string) => string | null): Promise<Opened> {
    const { copy, parts, from } = await this.recovery.read(key);
    const path = from ? from.path : whereIs(copy.projectId);
    const isThere = path !== null && (await fingerprint(path).catch(() => null)) !== null;
    if (!from && !isThere) {
      const { film } = await this.create(folder, copy.projectName, parts, false);
      return { film, parts, name: this.#films.get(film)!.name };
    }
    const inFile = isThere ? await this.look(path).then(({ parts }) => parts, () => null) : null;
    return this.#add({
      name: isThere ? nameOf(path) : copy.projectName,
      path: isThere ? path : null,
      parts,
      inFile,
      lastSeen: from?.seen ?? null,
    });
  }

  save(film: number, change: FilmChange, isFull = true): Promise<SaveOutcome> {
    return this.#inTurn(film, async (open) => {
      const parts = applyChange(open.parts, change);
      if (!parts) {
        const message = 'Part of this film didn’t reach its file. Saving again usually fixes it.';
        return { kind: 'problem', reason: 'failed', message, isSafe: false };
      }
      open.parts = parts;
      open.isNew = false;
      if (isFull || !open.path) return this.#write(open);
      await this.#keepCopy(open);
      return { kind: 'kept', at: Date.now() };
    });
  }

  saveAs(film: number, change: FilmChange, path: string): Promise<SaveOutcome> {
    return this.#inTurn(film, async (open) => {
      open.parts = applyChange(open.parts, change) ?? open.parts;
      try {
        // If the one it was saved from is still there, they're two different films from here on.
        const isAnother = open.path !== null && !(await isSameFile(open.path, path)) && !(await hasGone(open.path));
        const parts = isAnother ? separateFilm(open.parts) : open.parts;
        // Saving over another project keeps a copy of what was there.
        const existing = await readFile(path).catch(() => null);
        if (existing) await this.backups.addFile(idIn(existing) ?? open.id, nameOf(path), existing);
        await safeWrite(path, packFilm(parts));
        const lastSeen = await fingerprint(path);
        await this.#clearRecovery(open.id);
        const { id } = readIndex(parts);
        Object.assign(open, { id, path, name: nameOf(path), parts, inFile: parts, lastSeen, isNew: false });
        return { kind: 'saved', at: Date.now(), changedElsewhere: false, ...(isAnother && { newId: id }) };
      } catch (error) {
        return this.#problem(open, 'failed', explain(error));
      }
    });
  }

  /** Gives a film's file another name, in the same folder. */
  rename(film: number, name: string): Promise<{ kind: 'renamed'; name: string } | { kind: 'problem'; message: string }> {
    return this.#inTurn(film, async (open) => {
      const wanted = safeFileName(name);
      open.isNew = false;
      if (!open.path) return { kind: 'renamed', name: (open.name = wanted) };
      try {
        const path = await renameFile(open.path, wanted);
        if (path !== open.path) Object.assign(open, { path, name: wanted, lastSeen: await fingerprint(path) });
        return { kind: 'renamed', name: open.name };
      } catch (error) {
        return { kind: 'problem', message: explain(error) };
      }
    });
  }

  // Films that aren't open

  /** Gives a film another name, and gives back where its file is now. */
  renameClosed(path: string, title: string): Promise<string> {
    return this.#withFiles(async () => {
      const name = safeFileName(title);
      const renamed = await renameFile(path, name);
      if (title === name) return renamed;
      // The title only has to go in the file when it can't all go in the file's name.
      const parts = unpackFilm(await readFile(renamed));
      const index = { ...readIndex(parts), title, revision: newId() };
      await safeWrite(renamed, packFilm({ ...parts, [indexPart]: writeIndex(index) }));
      return renamed;
    });
  }

  /** Gives a film the name it has somewhere else, or one like it if that's taken here. Null if it's open. */
  renameLike(path: string, name: string): Promise<string | null> {
    return this.#withFiles(async () => (this.#openAt(path) ? null : renameFreely(path, name)));
  }

  /** Makes a separate film just like another, beside it. */
  duplicate(path: string): Promise<string> {
    return this.#withFiles(async () => {
      const parts = unpackFilm(await readFile(path));
      const name = `${titleFor(readIndex(parts).title, nameOf(path))} copy`;
      const copy = await freePath(dirname(path), safeFileName(name));
      await safeWrite(copy, packFilm(separateFilm(parts, name)));
      return copy;
    });
  }

  /** Puts a film from somewhere else in a folder, just as it is. */
  add(folder: string, name: string, bytes: Uint8Array): Promise<string> {
    return this.#withFiles(async () => {
      const path = await freePath(folder, safeFileName(name));
      await safeWrite(path, bytes);
      return path;
    });
  }

  /** Copies a film's file just as it is, once anything that's being written in it is there. */
  copyTo(path: string, to: string): Promise<void> {
    // On a Mac, a copy doesn't take up any room until one of them changes.
    const copy = () => copyFile(path, to, constants.COPYFILE_FICLONE);
    const open = [...this.#films].find(([, film]) => film.path === path);
    return open ? this.#inTurn(open[0], copy) : this.#withFiles(copy);
  }

  /** Puts other contents in a film's file, just as they are. */
  overwrite(path: string, bytes: Uint8Array): Promise<void> {
    return this.#withFiles(async () => {
      if (this.#openAt(path)) throw new FilmFileError(`“${nameOf(path)}” is open.`);
      await safeWrite(path, bytes);
    });
  }

  /** Puts a film back where it was. If something else is there now, or its folder's gone, it goes in this one. */
  putBack(path: string, folder: string, bytes: Uint8Array): Promise<string> {
    return this.#withFiles(async () => {
      const isFree = !(await stat(path).catch(ifMissing)) && (await stat(dirname(path)).catch(ifMissing));
      const to = isFree ? path : await freePath(folder, safeFileName(nameOf(path)));
      await safeWrite(to, bytes);
      return to;
    });
  }

  /** Puts another version of a film in its file, once the one that's there is in Backups. It has to be the version that's expected. */
  replace(path: string, revision: string, bytes: Uint8Array): Promise<'done' | 'changed' | 'open'> {
    return this.#withFiles(async () => {
      const open = this.#openAt(path);
      if (open) return readIndex(open.parts).revision === revision ? 'open' : 'changed';
      const before = await readFile(path).catch(ifMissing);
      if (!before) return 'changed';
      const parts = unpackFilm(before);
      const { id, revision: now } = readIndex(parts);
      if (now !== revision) return 'changed';
      await this.#backUp(id, nameOf(path), parts);
      await safeWrite(path, bytes);
      return 'done';
    });
  }

  /**
   * Swaps another version into the film that's open, once the one that's there is in Backups. It comes
   * back as if it had just been opened, and the one from before can't reach the file any more. Null if
   * something's changed since.
   */
  swap(film: number, revision: string, bytes: Uint8Array, name: string): Promise<Opened | null> {
    return this.#inTurn(film, async (open) => {
      const { id, path } = open;
      if (!path || readIndex(open.parts).revision !== revision) return null;
      const parts = unpackFilm(bytes);
      const seen = await fingerprint(path);
      if (!seen) return null;
      if (open.lastSeen !== null && seen !== open.lastSeen) await this.backups.addFile(id, open.name, await readFile(path));
      await this.#backUp(id, open.name, open.parts);
      await safeWrite(path, bytes);
      const now = name === open.name ? path : await renameFreely(path, name);
      open.path = null;
      await this.#clearRecovery(id);
      return this.#add({ name: nameOf(now), path: now, parts, inFile: parts, lastSeen: await fingerprint(now) });
    });
  }

  /** Stops looking after a film. One that was never written in is taken away again. */
  close(film: number, isBlank = false): Promise<void> {
    if (!this.#films.has(film)) return Promise.resolve();
    return this.#inTurn(film, async (open) => {
      const isOpenElsewhere = [...this.#films.values()].some((other) => other !== open && other.path === open.path);
      const isUntouched = open.isNew && isBlank && open.path !== null && !isOpenElsewhere;
      if (isUntouched && (await fingerprint(open.path!).catch(() => null)) === open.lastSeen) {
        await rm(open.path!, { force: true });
      }
      if (isBlank && !open.path) await this.#clearRecovery(open.id);
      this.#films.delete(film);
    });
  }

  /** Keeps a copy right now, before something big such as restoring an older version. */
  backUpNow(film: number, change: FilmChange): Promise<void> {
    return this.#inTurn(film, async (open) => {
      await this.#backUp(open.id, open.name, applyChange(open.parts, change) ?? open.parts);
    });
  }

  /** Keeps a version of a film that came from somewhere else. */
  keep(id: string, name: string, bytes: Uint8Array): Promise<void> {
    return this.#backUp(id, name, unpackFilm(bytes));
  }

  #add(details: Pick<Film, 'name' | 'path' | 'parts' | 'inFile' | 'lastSeen'>): Opened {
    const film = ++this.#last;
    const { id } = readIndex(details.parts);
    this.#films.set(film, { ...details, id, lastBackup: 0, isNew: false, queue: Promise.resolve() });
    return { film, parts: details.parts, name: details.name };
  }

  async #write(film: Film): Promise<SaveOutcome> {
    if (!film.path) {
      return this.#problem(film, 'no-file', `“${film.name}” doesn’t have a file yet.`);
    }
    try {
      const seen = await fingerprint(film.path);
      if (!seen) {
        const message = `“${film.name}” has been moved, renamed or deleted, or its drive isn't connected.`;
        return await this.#problem(film, 'missing', message);
      }
      const changedElsewhere = film.lastSeen !== null && seen !== film.lastSeen;
      await this.#backUpFile(film, changedElsewhere);
      await safeWrite(film.path, packFilm(film.parts));
      film.inFile = film.parts;
      film.lastSeen = await fingerprint(film.path);
      await this.#clearRecovery(film.id);
      return { kind: 'saved', at: Date.now(), changedElsewhere };
    } catch (error) {
      return this.#problem(film, 'failed', explain(error));
    }
  }

  async #problem(film: Film, reason: 'no-file' | 'missing' | 'failed', message: string): Promise<SaveOutcome> {
    const isSafe = await this.#keepCopy(film).then(
      () => true,
      () => false,
    );
    return { kind: 'problem', reason, message, isSafe };
  }

  async #backUpFile(film: Film, changedElsewhere: boolean): Promise<void> {
    if (changedElsewhere) {
      // It must be kept, because it's about to be written over and isn't anywhere else.
      await this.backups.addFile(film.id, film.name, await readFile(film.path!));
      return this.backups.tidy(this.limits());
    }
    if (!film.inFile || Date.now() - film.lastBackup < this.limits().every) return;
    try {
      await this.#backUp(film.id, film.name, film.inFile);
      film.lastBackup = Date.now();
    } catch {
      // A missed backup shouldn't stop your latest words being saved.
    }
  }

  async #backUp(id: string, name: string, parts: Parts): Promise<void> {
    await this.backups.add(id, name, parts);
    await this.backups.tidy(this.limits());
  }

  async #keepCopy(film: Film): Promise<void> {
    const from: CameFrom | null = film.path ? { path: film.path, seen: film.lastSeen } : null;
    const kept = await this.recovery.add(film.id, film.name, film.parts, from);
    const copies = await this.recovery.list();
    await this.recovery.remove(copies.filter((copy) => copy.projectId === film.id && copy.key !== kept.key));
  }

  async #clearRecovery(id: string): Promise<void> {
    const copies = (await this.recovery.list()).filter((copy) => copy.projectId === id);
    if (copies.length > 0) await this.recovery.remove(copies);
  }

  #withFiles<T>(work: () => Promise<T>): Promise<T> {
    const result = this.#files.then(work);
    this.#files = result.catch(() => {});
    return result;
  }

  /** Work on one film waits its turn, so two saves can never write the same file at once. */
  #inTurn<T>(film: number, work: (open: Film) => Promise<T>): Promise<T> {
    const open = this.#films.get(film);
    if (!open) return Promise.reject(new Error("That film isn't open."));
    const result = open.queue.then(() => work(open));
    open.queue = result.catch(() => {});
    return result;
  }
}

/** On most computers "film" and "Film" are the same file. */
async function isSameFile(one: string, other: string): Promise<boolean> {
  if (one === other) return true;
  const [here, there] = await Promise.all([one, other].map((path) => stat(path).catch(() => null)));
  return Boolean(here && there && here.ino === there.ino && here.dev === there.dev);
}

/** Whether a file really isn't there any more. If its folder isn't either, its drive might only be unplugged. */
async function hasGone(path: string): Promise<boolean> {
  const isThere = (one: string) => stat(one).then(() => true, () => false);
  return !(await isThere(path)) && (await isThere(dirname(path)));
}

/** Gives a file another name in the same folder, and gives back its new path. */
async function renameFile(from: string, name: string): Promise<string> {
  const to = join(dirname(from), `${name}.${extension}`);
  if (to === from) return from;
  // Only the capitals might be changing.
  if ((await stat(to).catch(ifMissing)) && !(await isSameFile(from, to))) {
    throw new FilmFileError(`There’s already a project called “${name}” in that folder.`);
  }
  await rename(from, to);
  return to;
}

/** The same, but with a name like it if it's taken. */
async function renameFreely(from: string, name: string): Promise<string> {
  const wanted = safeFileName(name);
  try {
    return await renameFile(from, wanted);
  } catch (error) {
    if (!(error instanceof FilmFileError)) throw error;
    const to = await freePath(dirname(from), wanted);
    await rename(from, to);
    return to;
  }
}

/** Finds a name that isn't taken: My Film, then My Film 2, and so on. */
export async function freePath(folder: string, name: string, ending = extension): Promise<string> {
  for (let number = 1; ; number++) {
    const path = join(folder, `${number === 1 ? name : `${name} ${number}`}.${ending}`);
    if (!(await stat(path).catch(ifMissing))) return path;
  }
}

function idIn(file: Uint8Array): string | null {
  try {
    return readIndex(unpackFilm(file)).id;
  } catch {
    return null;
  }
}

/** Nothing there is an answer. Anything else is a problem. */
export function ifMissing(error: unknown): null {
  if (['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) return null;
  throw error;
}

const fingerprint = (path: string): Promise<string | null> => stat(path).then(seenAs, ifMissing);

export function explain(error: unknown): string {
  if (error instanceof FilmFileError) return error.message;
  switch ((error as NodeJS.ErrnoException).code) {
    case 'ENOSPC':
      return "There's no storage space left on this disk.";
    case 'EPERM':
    case 'EACCES':
    case 'EROFS':
      return "The app isn't allowed to write in that folder.";
    default:
      return `The file couldn't be written (${error instanceof Error ? error.message : error}).`;
  }
}
