import type { CopyInfo } from '../shared/bridge';
import { type BackupLimits, copiesToRemove } from '../shared/film/backups';
import type { FilmIndex } from '../shared/film/film';
import { isPicture, type Parts } from '../shared/film/parts';
import type { FilmSummary } from '../shared/film/summary';

/** What's known about a film without opening it. */
export interface FilmRecord {
  id: string;
  name: string;
  index: FilmIndex;
  /** What the first screen shows about it. */
  summary: FilmSummary;
  createdAt: number;
  openedAt: number;
  savedAt: number;
  /** The names of its pictures. The pictures themselves are shared with its backups. */
  pictures: string[];
  /** Made by New Script, and never written in. */
  isNew: boolean;
  /** Its revision when it was last downloaded, or opened from a file. */
  copied: { revision: string; at: number } | null;
}

interface BackupRecord extends CopyInfo {
  pictures: string[];
}

/** One of a film's or a backup's parts. The owner is the film's ID or the backup's key. */
interface PartRecord {
  owner: string;
  name: string;
  bytes: Uint8Array;
}

type StoreName = 'films' | 'parts' | 'pictures' | 'backups';
type Stores = Record<StoreName, IDBObjectStore>;

const answerTo = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const partsOf = (owner: string) => IDBKeyRange.bound([owner], [owner, []]);
const sizeOf = (parts: Parts) => Object.values(parts).reduce((sum, bytes) => sum + bytes.length, 0);

/** The films and backups kept in this browser. Nothing here ever leaves the device. */
export class Library {
  private constructor(private readonly database: IDBDatabase) {
    // Another tab has a newer version of the website, which needs to change how things are kept.
    database.onversionchange = () => database.close();
  }

  static async open(): Promise<Library> {
    const request = indexedDB.open('scripter', 1);
    request.onupgradeneeded = () => {
      const { result: database } = request;
      database.createObjectStore('films', { keyPath: 'id' });
      database.createObjectStore('parts', { keyPath: ['owner', 'name'] });
      database.createObjectStore('pictures');
      database.createObjectStore('backups', { keyPath: 'key' });
    };
    return new Library(await answerTo(request));
  }

  // Films

  films(): Promise<FilmRecord[]> {
    return this.#read(['films'], ({ films }) => answerTo<FilmRecord[]>(films.getAll()));
  }

  film(id: string): Promise<FilmRecord | undefined> {
    return this.#read(['films'], ({ films }) => answerTo<FilmRecord | undefined>(films.get(id)));
  }

  partsOfFilm({ id, pictures }: FilmRecord): Promise<Parts> {
    return this.#partsWith(id, pictures);
  }

  /** Some pictures by name, for the first screen. */
  pictures(names: string[]): Promise<(Uint8Array | undefined)[]> {
    return this.#read(['pictures'], ({ pictures }) =>
      Promise.all(names.map((name) => answerTo<Uint8Array | undefined>(pictures.get(name)))),
    );
  }

  /** Saves a film's new parts all together, so it's never left half-written. */
  write(film: FilmRecord, changed: Parts, removed: string[], backup?: Parts): Promise<void> {
    return this.#change(['films', 'parts', 'pictures', 'backups'], (stores) => {
      if (backup) addBackup(stores, film, backup);
      stores.films.put(film);
      putParts(stores, film.id, changed);
      for (const name of removed) if (!isPicture(name)) stores.parts.delete([film.id, name]);
    });
  }

  remove(id: string): Promise<void> {
    return this.#change(['films', 'parts'], ({ films, parts }) => {
      films.delete(id);
      parts.delete(partsOf(id));
    });
  }

  // Backups

  async backups(): Promise<CopyInfo[]> {
    const all = await this.#read(['backups'], ({ backups }) => answerTo<BackupRecord[]>(backups.getAll()));
    return all.sort((a, b) => b.savedAt - a.savedAt);
  }

  async readBackup(key: string): Promise<{ copy: CopyInfo; parts: Parts }> {
    const copy = await this.#read(['backups'], ({ backups }) => answerTo<BackupRecord | undefined>(backups.get(key)));
    if (!copy) throw new Error('That copy is no longer there.');
    return { copy, parts: await this.#partsWith(key, copy.pictures) };
  }

  keepBackup(film: FilmRecord, parts: Parts): Promise<void> {
    return this.#change(['parts', 'pictures', 'backups'], (stores) => addBackup(stores, film, parts));
  }

  /** Lets old backups go once there are too many, then any pictures that nothing uses any more. */
  async tidy(limits: BackupLimits): Promise<void> {
    const unwanted = copiesToRemove(await this.backups(), limits);
    if (unwanted.length > 0) {
      await this.#change(['backups', 'parts'], ({ backups, parts }) => {
        for (const { key } of unwanted) {
          backups.delete(key);
          parts.delete(partsOf(key));
        }
      });
    }
    await this.#change(['films', 'backups', 'pictures'], async ({ films, backups, pictures }) => {
      const owners = await Promise.all([answerTo<FilmRecord[]>(films.getAll()), answerTo<BackupRecord[]>(backups.getAll())]);
      const wanted = new Set(owners.flat().flatMap((owner) => owner.pictures));
      for (const name of await answerTo(pictures.getAllKeys())) if (!wanted.has(String(name))) pictures.delete(name);
    });
  }

  // The database itself

  #partsWith(owner: string, pictureNames: string[]): Promise<Parts> {
    return this.#read(['parts', 'pictures'], async ({ parts, pictures }) => {
      const [words, found] = await Promise.all([
        answerTo<PartRecord[]>(parts.getAll(partsOf(owner))),
        Promise.all(pictureNames.map((name) => answerTo<Uint8Array | undefined>(pictures.get(name)))),
      ]);
      const all: Parts = Object.fromEntries(words.map(({ name, bytes }) => [name, bytes]));
      pictureNames.forEach((name, index) => found[index] && (all[name] = found[index]));
      return all;
    });
  }

  #open(names: StoreName[], mode: 'readonly' | 'readwrite') {
    // "strict" waits until it's really on the disk, so a flat battery straight after can't undo it.
    const transaction = this.database.transaction(names, mode, { durability: mode === 'readwrite' ? 'strict' : 'default' });
    const stores = Object.fromEntries(names.map((name) => [name, transaction.objectStore(name)])) as Stores;
    return { transaction, stores };
  }

  #read<T>(names: StoreName[], work: (stores: Stores) => Promise<T>): Promise<T> {
    return work(this.#open(names, 'readonly').stores);
  }

  async #change(names: StoreName[], work: (stores: Stores) => void | Promise<void>): Promise<void> {
    const { transaction, stores } = this.#open(names, 'readwrite');
    const finished = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error('The browser stopped it.'));
    });
    await Promise.all([finished, work(stores)]);
  }
}

function putParts({ parts, pictures }: Stores, owner: string, changed: Parts): void {
  for (const [name, bytes] of Object.entries(changed)) {
    if (isPicture(name)) pictures.put(bytes, name);
    else parts.put({ owner, name, bytes } satisfies PartRecord);
  }
}

function addBackup(stores: Stores, { id, name }: FilmRecord, parts: Parts): void {
  const savedAt = Date.now();
  const key = `${savedAt} ${id}`;
  const pictures = Object.keys(parts).filter(isPicture);
  const words = Object.fromEntries(Object.entries(parts).filter(([part]) => !isPicture(part)));
  stores.backups.put({ key, projectId: id, projectName: name, savedAt, size: sizeOf(words), pictures } satisfies BackupRecord);
  putParts(stores, key, parts);
}
