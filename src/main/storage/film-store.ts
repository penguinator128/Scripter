import { readFile, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { BackupLimits } from '../../shared/film/backups';
import { FilmFileError, packFilm, unpackFilm } from '../../shared/film/file';
import { type FilmIndex, readIndex, writeIndex } from '../../shared/film/film';
import { extension, filmName, safeFileName, titleFor } from '../../shared/film/names';
import { applyChange, type FilmChange, indexPart, type Parts } from '../../shared/film/parts';
import { newId } from '../../shared/id';
import { type CameFrom, CopyFolder } from './copies';
import { safeWrite } from './safe-write';

export type SaveOutcome =
  | { kind: 'saved'; at: number; changedElsewhere: boolean }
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

  async open(path: string): Promise<Opened> {
    const lastSeen = await fingerprint(path);
    const parts = unpackFilm(await readFile(path));
    return this.#add({ name: nameOf(path), path, parts, inFile: parts, lastSeen });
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

  /** Opens a safety copy, and carries on in the film's own file if it's still there. */
  async recover(key: string): Promise<Opened> {
    const { copy, parts, from } = await this.recovery.read(key);
    const isThere = from !== null && (await fingerprint(from.path).catch(() => null)) !== null;
    const inFile = isThere ? await this.look(from.path).then(({ parts }) => parts, () => null) : null;
    return this.#add({
      name: isThere ? nameOf(from.path) : copy.projectName,
      path: isThere ? from.path : null,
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
        // Saving over another project keeps a copy of what was there.
        const existing = await readFile(path).catch(() => null);
        if (existing) await this.backups.addFile(idIn(existing) ?? open.id, nameOf(path), existing);
        await safeWrite(path, packFilm(open.parts));
        const lastSeen = await fingerprint(path);
        Object.assign(open, { path, name: nameOf(path), inFile: open.parts, lastSeen, isNew: false });
        await this.#clearRecovery(open.id);
        return { kind: 'saved', at: Date.now(), changedElsewhere: false };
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

  /** Gives a film that isn't open another name, and gives back where its file is now. */
  async renameClosed(path: string, title: string): Promise<string> {
    const name = safeFileName(title);
    const renamed = await renameFile(path, name);
    // The title only has to go in the file when it can't all go in the file's name.
    if (title !== name) await changeIndex(renamed, renamed, { title });
    return renamed;
  }

  /** Makes a separate film just like another, beside it. */
  async duplicate(path: string): Promise<string> {
    const { title } = readIndex(unpackFilm(await readFile(path)));
    const name = `${titleFor(title, nameOf(path))} copy`;
    const copy = await freePath(dirname(path), safeFileName(name));
    // A new ID, so the two never share backups.
    await changeIndex(path, copy, { id: newId(), title: name });
    return copy;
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

  /** Work on one film waits its turn, so two saves can never write the same file at once. */
  #inTurn<T>(film: number, work: (open: Film) => Promise<T>): Promise<T> {
    const open = this.#films.get(film);
    if (!open) return Promise.reject(new Error("That film isn't open."));
    const result = open.queue.then(() => work(open));
    open.queue = result.catch(() => {});
    return result;
  }
}

/** Gives a file another name in the same folder, and gives back its new path. */
async function renameFile(from: string, name: string): Promise<string> {
  const to = join(dirname(from), `${name}.${extension}`);
  if (to === from) return from;
  const [here, there] = await Promise.all([stat(from), stat(to).catch(() => null)]);
  // On most computers "film" and "Film" are the same file, and only the capitals change.
  if (there && !(there.ino === here.ino && there.dev === here.dev)) {
    throw new FilmFileError(`There’s already a project called “${name}” in that folder.`);
  }
  await rename(from, to);
  return to;
}

/** Reads a film, changes something in its list, and writes it. */
async function changeIndex(from: string, to: string, change: Partial<FilmIndex>): Promise<void> {
  const parts = unpackFilm(await readFile(from));
  await safeWrite(to, packFilm({ ...parts, [indexPart]: writeIndex({ ...readIndex(parts), ...change }) }));
}

/** Finds a name that isn't taken: My Film, then My Film 2, and so on. */
export async function freePath(folder: string, name: string, ending = extension): Promise<string> {
  for (let number = 1; ; number++) {
    const path = join(folder, `${number === 1 ? name : `${name} ${number}`}.${ending}`);
    if (!(await stat(path).catch((error) => (isMissing(error) ? null : Promise.reject(error))))) return path;
  }
}

function idIn(file: Uint8Array): string | null {
  try {
    return readIndex(unpackFilm(file)).id;
  } catch {
    return null;
  }
}

const isMissing = (error: unknown) => ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '');

/** Changes whenever something else writes the file. */
async function fingerprint(path: string): Promise<string | null> {
  try {
    const { mtimeMs, size } = await stat(path);
    return `${mtimeMs} ${size}`;
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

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
