import type { CopyInfo } from '../shared/bridge';
import { type BackupLimits, copiesToRemove } from '../shared/film/backups';
import type { FilmIndex } from '../shared/film/film';
import { isBig, type Parts, sizeOf } from '../shared/film/parts';
import type { FilmSummary } from '../shared/film/summary';
import type { BackupSet } from '../shared/updates/state';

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

/** Films and your settings, just as they were at one moment. It's made before a newer version of the website goes in. */
export interface SetRecord extends Omit<BackupSet, 'films' | 'hasSettings' | 'missed'> {
  films: FilmRecord[];
  settings: string | null;
  /** What you'd written each day, which goes with your settings. */
  writing?: string | null;
  /** Films that bringing back another set put here. Undoing that takes them away again. */
  added: string[];
}

/** One of a film's or a backup's parts. The owner is the film's ID, the backup's key, or a set's key with the film's ID. */
interface PartRecord {
  owner: string;
  name: string;
  bytes: Uint8Array;
}

type StoreName = 'films' | 'parts' | 'pictures' | 'backups' | 'sets';
type Stores = Record<StoreName, IDBObjectStore>;

const answerTo = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const partsOf = (owner: string) => IDBKeyRange.bound([owner], [owner, []]);
const inSet = (key: string, film: string) => `${key} ${film}`;

/** The films and backups kept in this browser. Nothing here ever leaves the device. */
export class Library {
  private constructor(private readonly database: IDBDatabase) {
    // Another tab has a newer version of the website, which needs to change how things are kept.
    database.onversionchange = () => database.close();
  }

  static async open(): Promise<Library> {
    const request = indexedDB.open('scripter', 2);
    request.onupgradeneeded = ({ oldVersion }) => {
      const { result: database } = request;
      if (oldVersion < 1) {
        database.createObjectStore('films', { keyPath: 'id' });
        database.createObjectStore('parts', { keyPath: ['owner', 'name'] });
        database.createObjectStore('pictures');
        database.createObjectStore('backups', { keyPath: 'key' });
      }
      database.createObjectStore('sets', { keyPath: 'key' });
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

  /** A whole film, all as it was at one moment. */
  read(id: string): Promise<{ record: FilmRecord; parts: Parts } | null> {
    return this.#read(['films', 'parts', 'pictures'], async (stores) => {
      const record = await answerTo<FilmRecord | undefined>(stores.films.get(id));
      return record ? { record, parts: await partsWith(stores, id, record.pictures) } : null;
    });
  }

  async isTaken(name: string, exceptId: string): Promise<boolean> {
    return (await this.films()).some((other) => other.name === name && other.id !== exceptId);
  }

  /** That name, or one like it if there's a film with that name already. */
  async freeName(name: string, exceptId = ''): Promise<string> {
    const taken = new Set((await this.films()).flatMap((film) => (film.id === exceptId ? [] : film.name)));
    for (let number = 1; ; number++) {
      const free = number === 1 ? name : `${name} ${number}`;
      if (!taken.has(free)) return free;
    }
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
      for (const name of removed) if (!isBig(name)) stores.parts.delete([film.id, name]);
    });
  }

  /** Puts in a film from somewhere else. False if it's here already. */
  add(film: FilmRecord, parts: Parts): Promise<boolean> {
    return this.#change(['films', 'parts', 'pictures'], async (stores) => {
      if (await answerTo<FilmRecord | undefined>(stores.films.get(film.id))) return false;
      stores.films.put(film);
      putParts(stores, film.id, parts);
      return true;
    });
  }

  /** Puts another version in place of the one that's here, which goes with the backups. False if that isn't the version that's expected. */
  replace(film: FilmRecord, parts: Parts, revision: string): Promise<boolean> {
    return this.#change(['films', 'parts', 'pictures', 'backups'], async (stores) => {
      const before = await answerTo<FilmRecord | undefined>(stores.films.get(film.id));
      if (before?.index.revision !== revision) return false;
      addBackup(stores, before, await partsWith(stores, film.id, before.pictures));
      removeFilm(stores, film.id);
      stores.films.put(film);
      putParts(stores, film.id, parts);
      return true;
    });
  }

  remove(id: string): Promise<void> {
    return this.#change(['films', 'parts'], (stores) => removeFilm(stores, id));
  }

  /** Takes a film away. Its last version stays with the backups, so it can still come back. */
  retire(film: FilmRecord, last: Parts): Promise<void> {
    return this.#change(['films', 'parts', 'pictures', 'backups'], (stores) => {
      addBackup(stores, film, last);
      removeFilm(stores, film.id);
    });
  }

  // Backups

  async backups(): Promise<CopyInfo[]> {
    const all = await this.#read(['backups'], ({ backups }) => answerTo<BackupRecord[]>(backups.getAll()));
    return all.sort((a, b) => b.savedAt - a.savedAt);
  }

  readBackup(key: string): Promise<{ copy: CopyInfo; parts: Parts }> {
    return this.#read(['backups', 'parts', 'pictures'], async (stores) => {
      const copy = await answerTo<BackupRecord | undefined>(stores.backups.get(key));
      if (!copy) throw new Error('That copy is no longer there.');
      return { copy, parts: await partsWith(stores, key, copy.pictures) };
    });
  }

  keepBackup(film: Pick<FilmRecord, 'id' | 'name'>, parts: Parts): Promise<void> {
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
    await this.#change(['films', 'backups', 'sets', 'pictures'], async ({ films, backups, sets, pictures }) => {
      const [here, kept, inSets] = await Promise.all([
        answerTo<FilmRecord[]>(films.getAll()), answerTo<BackupRecord[]>(backups.getAll()), answerTo<SetRecord[]>(sets.getAll()),
      ]);
      const owners = [...here, ...kept, ...inSets.flatMap((set) => set.films)];
      const wanted = new Set(owners.flatMap((owner) => owner.pictures));
      for (const name of await answerTo(pictures.getAllKeys())) if (!wanted.has(String(name))) pictures.delete(name);
    });
  }

  // Backups from before the website changes

  /** The newest first. */
  async sets(): Promise<SetRecord[]> {
    const all = await this.#read(['sets'], ({ sets }) => answerTo<SetRecord[]>(sets.getAll()));
    return all.sort((a, b) => b.madeAt - a.madeAt);
  }

  /** Copies every film, all at one moment. */
  makeSet(about: AboutSet): Promise<SetRecord> {
    return this.#change(['films', 'parts', 'sets'], (stores) => addSet(stores, about));
  }

  removeSet(key: string): Promise<void> {
    return this.#change(['parts', 'sets'], ({ parts, sets }) => {
      sets.delete(key);
      parts.delete(IDBKeyRange.bound([inSet(key, '')], [inSet(key, '\uffff')]));
    });
  }

  /** Puts films back how they are in a set, once the ones here now are in a set of their own. It's all of them or none. */
  bringBack({ key }: SetRecord, films: FilmRecord[], about: AboutSet): Promise<SetRecord> {
    return this.#change(['films', 'parts', 'sets'], async (stores) => {
      const kept = await addSet(stores, about, films.map(({ id }) => id));
      for (const film of films) await putBack(stores, key, film);
      return kept;
    });
  }

  /** Puts everything back how it was before that. Films it added go with the backups. */
  undoBringBack({ key, films, added }: SetRecord): Promise<void> {
    return this.#change(['films', 'parts', 'pictures', 'backups'], async (stores) => {
      for (const film of films) await putBack(stores, key, film);
      for (const id of added) {
        const film = await answerTo<FilmRecord | undefined>(stores.films.get(id));
        if (film) addBackup(stores, film, await partsWith(stores, id, film.pictures));
        removeFilm(stores, id);
      }
    });
  }

  // The database itself

  #open(names: StoreName[], mode: 'readonly' | 'readwrite') {
    // "strict" waits until it's really on the disk, so a flat battery straight after can't undo it.
    const transaction = this.database.transaction(names, mode, { durability: mode === 'readwrite' ? 'strict' : 'default' });
    const stores = Object.fromEntries(names.map((name) => [name, transaction.objectStore(name)])) as Stores;
    return { transaction, stores };
  }

  #read<T>(names: StoreName[], work: (stores: Stores) => Promise<T>): Promise<T> {
    return work(this.#open(names, 'readonly').stores);
  }

  async #change<Result>(names: StoreName[], work: (stores: Stores) => Result | Promise<Result>): Promise<Result> {
    const { transaction, stores } = this.#open(names, 'readwrite');
    const finished = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error('The browser stopped it.'));
    });
    const [result] = await Promise.all([work(stores), finished]);
    return result;
  }
}

async function partsWith({ parts, pictures }: Stores, owner: string, pictureNames: string[]): Promise<Parts> {
  const [words, found] = await Promise.all([
    answerTo<PartRecord[]>(parts.getAll(partsOf(owner))),
    Promise.all(pictureNames.map((name) => answerTo<Uint8Array | undefined>(pictures.get(name)))),
  ]);
  const all: Parts = Object.fromEntries(words.map(({ name, bytes }) => [name, bytes]));
  pictureNames.forEach((name, index) => found[index] && (all[name] = found[index]));
  return all;
}

function removeFilm({ films, parts }: Stores, id: string): void {
  films.delete(id);
  parts.delete(partsOf(id));
}

function putParts({ parts, pictures }: Stores, owner: string, changed: Parts): void {
  for (const [name, bytes] of Object.entries(changed)) {
    if (isBig(name)) pictures.put(bytes, name);
    else parts.put({ owner, name, bytes } satisfies PartRecord);
  }
}

/** When the last backup was made. Each one's at least a moment later, so two at once can't have the same key. */
let lastBackup = 0;
const nextMoment = () => (lastBackup = Math.max(Date.now(), lastBackup + 1));

type AboutSet = Pick<SetRecord, 'version' | 'before' | 'settings' | 'writing'>;

/** Copies films into a set. Their pictures are shared, so only the words take up any more room. */
async function addSet({ films, parts, sets }: Stores, about: AboutSet, only?: string[]): Promise<SetRecord> {
  const madeAt = nextMoment();
  const key = `set ${madeAt}`;
  const here = (await answerTo<FilmRecord[]>(films.getAll())).filter(({ id, isNew }) => (only ? only.includes(id) : !isNew));
  let size = 0;
  for (const { id } of here) {
    for (const part of await answerTo<PartRecord[]>(parts.getAll(partsOf(id)))) {
      size += part.bytes.length;
      parts.put({ ...part, owner: inSet(key, id) } satisfies PartRecord);
    }
  }
  const added = only?.filter((id) => !here.some((film) => film.id === id)) ?? [];
  const set: SetRecord = { ...about, key, madeAt, films: here, added, size };
  sets.put(set);
  return set;
}

async function putBack(stores: Stores, key: string, film: FilmRecord): Promise<void> {
  const parts = await answerTo<PartRecord[]>(stores.parts.getAll(partsOf(inSet(key, film.id))));
  removeFilm(stores, film.id);
  stores.films.put(film);
  for (const part of parts) stores.parts.put({ ...part, owner: film.id } satisfies PartRecord);
}

function addBackup(stores: Stores, { id, name }: Pick<FilmRecord, 'id' | 'name'>, parts: Parts): void {
  const savedAt = nextMoment();
  const key = `${savedAt} ${id}`;
  const pictures = Object.keys(parts).filter(isBig);
  const words = Object.fromEntries(Object.entries(parts).filter(([part]) => !isBig(part)));
  stores.backups.put({ key, projectId: id, projectName: name, savedAt, size: sizeOf(words), pictures } satisfies BackupRecord);
  putParts(stores, key, parts);
}
