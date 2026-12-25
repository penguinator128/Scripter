import { GoogleDrive } from '../../src/shared/drive/google-drive';
import type { LocalFilm, LocalFilms } from '../../src/shared/drive/local-films';
import { type DriveMemory, noMemory } from '../../src/shared/drive/memory';
import { DriveError } from '../../src/shared/drive/problems';
import type { DriveState, FilmInDrive } from '../../src/shared/drive/state';
import { DriveSync } from '../../src/shared/drive/sync';
import { lookInside, packFilm, unpackFilm } from '../../src/shared/film/file';
import { filmWith, newFilm, readIndex, scriptIn, writeIndex } from '../../src/shared/film/film';
import { indexPart, scriptPart } from '../../src/shared/film/parts';
import type { PretendGoogle } from './google';
import { script } from './script';

interface File {
  name: string;
  bytes: Uint8Array;
  isInFolder: boolean;
}

/** A film with one line in it, as a file. */
export function filmFile(id: string, words: string, revision: string, editedAt = 1): Uint8Array {
  const doc = script([['action', words]]);
  return packFilm(filmWith(doc, { ...newFilm(), id, title: '', revision, editedAt }));
}

export const wordsIn = (bytes: Uint8Array): string => {
  const parts = unpackFilm(bytes);
  return scriptIn(parts, readIndex(parts).open).textContent;
};

/** A computer with some films on it, signed in to a pretend Google. Its files and memory are only pretend too. */
export class Computer {
  /** Files by their key, which is where they are. */
  readonly files = new Map<string, File>();
  readonly backups: { id: string; name: string; words: string }[] = [];
  readonly bin: { name: string; words: string }[] = [];
  readonly states: DriveState[] = [];
  /** The key of the film that's open, if one is. */
  open: string | null = null;
  isPluggedIn = true;
  isOnline = true;
  keepsNew = true;
  memory: DriveMemory = noMemory();
  token: string;
  sync: DriveSync;
  #clock = 1;

  constructor(
    readonly google: PretendGoogle,
    readonly device: string,
  ) {
    this.token = google.token();
    this.sync = this.#start();
  }

  #start(): DriveSync {
    const person = {
      token: async (isNew?: boolean) => {
        if (isNew) throw new DriveError('sign-in');
        return this.token;
      },
    };
    const fetch = (address: string, init: RequestInit) =>
      this.isOnline ? this.google.fetch(address, init) : Promise.reject(new TypeError('offline'));
    return new DriveSync({
      drive: new GoogleDrive(person, fetch, undefined, 1),
      films: this.#films,
      memory: {
        read: () => structuredClone(this.memory),
        change: (change) => {
          const memory = structuredClone(this.memory);
          change(memory);
          this.memory = memory;
        },
      },
      device: this.device,
      keepsNew: () => this.keepsNew,
      onState: (state) => this.states.push(state),
    });
  }

  /** Signs in, and waits for the first look at both places. */
  async signIn(): Promise<this> {
    await this.sync.signedIn(this.google.account, () => {});
    await this.sync.sync();
    return this;
  }

  /** Closes the app, opens it again, and waits for the first look at both places. */
  async restart(): Promise<void> {
    const { memory } = this;
    this.sync.signOut();
    this.memory = memory;
    this.sync = this.#start();
    this.sync.start();
    await this.sync.sync();
  }

  /** What each film here is called, with the words in it. */
  get films(): Record<string, string> {
    return Object.fromEntries([...this.files.values()].map(({ name, bytes }) => [name, wordsIn(bytes)]));
  }

  /** How a film is doing, by its name. */
  film(name: string): FilmInDrive | undefined {
    return this.sync.state.films.find((film) => film.name === name);
  }

  /** Writes a film, the way saving it would. */
  write(name: string, words: string, { id = name, isInFolder = true, editedAt = this.#clock++ } = {}): string {
    const before = this.#keyOf(name);
    const key = before ?? this.#place(name, isInFolder);
    const film = before ? lookInside(this.files.get(before)!.bytes).id : id;
    const revision = `${this.device.replace(/\W/g, '')}${this.#clock++}`;
    this.files.set(key, { name, isInFolder: key.startsWith('Films'), bytes: filmFile(film, words, revision, editedAt) });
    return key;
  }

  /** Writes in the film that's open, the way the window's saves do. */
  type(words: string): void {
    const { name } = this.files.get(this.open!)!;
    this.write(name, words);
    const { bytes } = this.files.get(this.open!)!;
    const { id, revision } = lookInside(bytes);
    this.sync.saved({ id, key: this.open!, revision, size: bytes.length }, true);
  }

  /** Changes some words in a film, and leaves the rest of it just as it was. */
  rewrite(name: string, before: string, after: string): void {
    const file = this.files.get(this.#keyOf(name)!)!;
    const parts = unpackFilm(file.bytes);
    const index = readIndex(parts);
    const script = scriptPart(index.open);
    const words = new TextDecoder().decode(parts[script]).replace(before, after);
    const revision = `${this.device.replace(/\W/g, '')}${this.#clock++}`;
    file.bytes = packFilm({ ...parts, [script]: new TextEncoder().encode(words), [indexPart]: writeIndex({ ...index, revision, editedAt: Date.now() }) });
  }

  rename(from: string, to: string): void {
    const key = this.#keyOf(from)!;
    const file = this.files.get(key)!;
    this.files.delete(key);
    this.files.set(this.#place(to, file.isInFolder), { ...file, name: to });
  }

  /** Deletes a film from the first screen. */
  delete(name: string, isEverywhere: boolean): void {
    const key = this.#keyOf(name)!;
    const { bytes } = this.files.get(key)!;
    this.bin.push({ name, words: wordsIn(bytes) });
    this.files.delete(key);
    this.sync.removed({ id: lookInside(bytes).id, key }, isEverywhere);
  }

  /** Closes the film that's open. */
  close(): void {
    const key = this.open!;
    this.open = null;
    this.sync.hurry(key);
  }

  /** What the window does at a good moment, when there's a newer version of the film that's open. */
  takeNewer(): Promise<boolean> {
    return this.sync.take(this.open!, async ({ bytes, version, name }) => {
      const file = this.files.get(this.open!)!;
      const { id, revision } = lookInside(file.bytes);
      if (revision !== version) return null;
      this.backups.push({ id, name: file.name, words: wordsIn(file.bytes) });
      this.files.delete(this.open!);
      const key = this.#place(name, file.isInFolder);
      this.files.set(key, { ...file, name, bytes });
      this.open = key;
      return { key, name };
    });
  }

  #keyOf = (name: string) => [...this.files].find(([, file]) => file.name === name)?.[0];
  #place = (name: string, isInFolder: boolean) => `${isInFolder ? 'Films' : 'SSD'}/${name}`;
  #free = (name: string, isInFolder: boolean) => {
    for (let number = 1; ; number++) {
      const free = number === 1 ? name : `${name} ${number}`;
      if (!this.files.has(this.#place(free, isInFolder))) return free;
    }
  };

  readonly #films: LocalFilms = {
    list: async () =>
      [...this.files].map(([key, { name, bytes, isInFolder }]): LocalFilm => {
        const { id, revision, editedAt } = lookInside(bytes);
        return { id, key, name, revision, editedAt, isInFolder, isAway: !isInFolder && !this.isPluggedIn };
      }),
    read: async ({ key }) => this.files.get(key)?.bytes ?? null,
    add: async (wanted, bytes) => {
      const name = this.#free(wanted, true);
      const key = this.#place(name, true);
      this.files.set(key, { name, bytes, isInFolder: true });
      return { key, name };
    },
    replace: async ({ id, key, name, revision }, bytes) => {
      const file = this.files.get(key);
      if (!file || lookInside(file.bytes).revision !== revision) return 'changed';
      if (this.open === key) return 'open';
      this.backups.push({ id, name, words: wordsIn(file.bytes) });
      this.files.set(key, { ...file, bytes });
      return 'done';
    },
    rename: async ({ key }, wanted) => {
      if (this.open === key) return null;
      const file = this.files.get(key)!;
      this.files.delete(key);
      const name = this.#free(wanted, file.isInFolder);
      const now = this.#place(name, file.isInFolder);
      this.files.set(now, { ...file, name });
      return { key: now, name };
    },
    backUp: async ({ id, name }, bytes) => {
      this.backups.push({ id, name, words: wordsIn(bytes) });
    },
    remove: async ({ key, name }) => {
      this.bin.push({ name, words: wordsIn(this.files.get(key)!.bytes) });
      this.files.delete(key);
    },
    explain: (error) => (error instanceof Error ? error.message : String(error)),
  };
}

/** A film saved by a version of the app that's newer than this one. */
export function fromTheFuture(bytes: Uint8Array): Uint8Array {
  const parts = unpackFilm(bytes);
  const index = new TextDecoder().decode(writeIndex(readIndex(parts))).replace(/"version":\d+/, '"version":99');
  return packFilm({ ...parts, [indexPart]: new TextEncoder().encode(index) });
}
