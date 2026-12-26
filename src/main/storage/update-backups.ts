import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { checkFilm, lookInside } from '../../shared/film/file';
import { differentNames, extension, filmName } from '../../shared/film/names';
import type { Preferences } from '../../shared/preferences';
import { setsToRemove } from '../../shared/updates/keep';
import type { BackedUpFilm, BackupSet, BringBackAnswer, Wanted } from '../../shared/updates/state';
import { explain } from './film-store';
import { renameWhenFree, safeWrite } from './safe-write';

/** A film's file, as it is now. One that can't be read has no ID. */
export interface FilmFile {
  path: string;
  id: string | null;
  editedAt: number;
}

/** The films a backup's made from, and gets put back into. */
export interface FilmFiles {
  /** Every film there is, whether or not it can be read. Any on a drive that isn't plugged in are left out. */
  list(): Promise<FilmFile[]>;
  /** Copies a film's file just as it is. */
  copy(path: string, to: string): Promise<void>;
  /** Puts another version in a film's file. */
  replace(path: string, bytes: Uint8Array): Promise<void>;
  /** Puts a film that isn't here any more where it was, or in your projects folder. Gives back where it went. */
  add(path: string, bytes: Uint8Array): Promise<string>;
  /** Moves a film's file to the Bin. */
  remove(path: string): Promise<void>;
}

export interface SettingsFile {
  read(): Promise<Uint8Array | string | null>;
  /** Uses the settings in a copy of their file, and gives them back. */
  write(text: string): Promise<Preferences>;
  /** What you've written each day, which is kept beside them. Null when there isn't anything. */
  readWriting(): string | null;
  /** Puts back any days that aren't here any more. */
  bringBackWriting(text: string): Promise<void>;
}

interface SavedFilm extends FilmFile {
  /** Its name in this backup. */
  file: string;
}

/** What's kept beside the films, to know what they are. */
interface About extends Omit<BackupSet, 'key' | 'films'> {
  films: SavedFilm[];
  /** Films that bringing back another backup put here. Undoing that takes them away again. */
  added?: string[];
}

/** A film that's in a backup, and the one you have now. */
interface Place {
  here: FilmFile | null;
  now: BackedUpFilm['now'];
}

interface Making {
  version: string | null;
  before: string | null;
  films: FilmFile[];
  settings: Uint8Array | string | null;
}

const aboutFile = 'about.json';
const settingsFile = 'settings.json';
const writingFile = 'writing.json';
const filmsFolder = 'Films';
/** The end of a folder's name while it's still being made. */
const unfinished = '.part';

/** Older ones go once all of them together are bigger than this. */
const mostBytes = 2e9;
/** Room to leave on the disk for everything else. */
const spare = 50e6;

const codeOf = (error: unknown) => (error as NodeJS.ErrnoException).code;

/** Tells whether two files are the same without holding both of them in memory. */
async function summaryOf(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(path)) hash.update(bytes as Buffer);
  return hash.digest('hex');
}

async function areSame(one: string, other: string): Promise<boolean> {
  const [here, there] = await Promise.all([stat(one), stat(other)]);
  return here.size === there.size && (await summaryOf(one)) === (await summaryOf(other));
}

/**
 * A copy of every film and your settings, made before a new version of the app goes in. Each one's an
 * ordinary folder with ordinary `.scripter` files in it, so it's there even if the app won't open.
 */
export class UpdateBackups {
  #queue: Promise<unknown> = Promise.resolve();
  #lastMade = 0;

  constructor(
    readonly folder: string,
    private readonly films: FilmFiles,
    private readonly settings: SettingsFile,
  ) {}

  /** The newest first. */
  async list(): Promise<BackupSet[]> {
    const names = await readdir(this.folder).catch(() => []);
    const found = await Promise.all(names.filter((name) => !name.endsWith(unfinished)).map((name) => this.#about(name).catch(() => null)));
    return found.filter((set) => set !== null).sort((a, b) => b.madeAt - a.madeAt).map(({ about, key }) => describe(key, about));
  }

  /** Copies everything. It's either all there at the end or not there at all, apart from films that couldn't be copied, which it lists. */
  make(version: string | null, before: string, settings?: Uint8Array | string | null): Promise<BackupSet> {
    return this.#inTurn(async () => {
      const making = { version, before, films: await this.films.list(), settings: settings === undefined ? await this.settings.read() : settings };
      const { key, about } = await this.#make(making);
      return describe(key, about);
    });
  }

  /** What's in one, and how each film compares with the one you have now. */
  lookIn(key: string): Promise<BackedUpFilm[]> {
    return this.#inTurn(async () => {
      const { about, places } = await this.#compare(key);
      return about.films.map((film) => ({ file: film.file, name: filmName(film.file), editedAt: film.editedAt, now: places.get(film)!.now }));
    });
  }

  /** Puts back what you've chosen. Whatever that changes is kept in a backup of its own first. */
  bringBack(key: string, wanted: Wanted, version: string): Promise<BringBackAnswer> {
    return this.#inTurn(async () => {
      try {
        const { about, places } = await this.#compare(key);
        const chosen = about.films.filter(({ file }) => wanted.films.includes(file));
        const different = chosen.filter((film) => places.get(film)!.now !== 'same');
        const hasSettings = wanted.settings && about.hasSettings;
        const toReplace = different.flatMap((film) => places.get(film)!.here ?? []);
        const isChange = hasSettings || different.length > 0;
        const kept = isChange ? await this.#make({ version, before: null, films: toReplace, settings: hasSettings ? await this.settings.read() : null }) : null;
        const isKept = new Set(kept?.about.films.map(({ path }) => path));

        const settings = hasSettings ? await this.#useSettings(key) : null;
        const missed: string[] = [];
        const added: string[] = [];
        for (const film of different) {
          const { here } = places.get(film)!;
          try {
            const bytes = await readFile(join(this.folder, key, filmsFolder, film.file));
            if (!here) added.push(await this.films.add(film.path, bytes));
            else if (isKept.has(here.path)) await this.films.replace(here.path, bytes);
            // One that couldn't be kept first stays as it is.
            else missed.push(filmName(film.file));
          } catch {
            missed.push(filmName(film.file));
          }
        }
        if (kept && added.length > 0) await this.#note(kept.key, { ...kept.about, added });
        const films = chosen.map(({ file }) => filmName(file)).filter((name) => !missed.includes(name));
        return { kind: 'done', films, settings, missed, undo: kept?.key ?? null };
      } catch (error) {
        return { kind: 'problem', message: explain(error) };
      }
    });
  }

  /** Puts everything back how it was before `bringBack`. */
  undo(key: string): Promise<BringBackAnswer> {
    return this.#inTurn(async () => {
      try {
        const { about } = await this.#about(key);
        const settings = about.hasSettings ? await this.#useSettings(key) : null;
        const films: string[] = [];
        const missed: string[] = [];
        for (const { file, path } of about.films) {
          const isBack = await readFile(join(this.folder, key, filmsFolder, file)).then((bytes) => this.films.replace(path, bytes)).then(() => true, () => false);
          (isBack ? films : missed).push(filmName(file));
        }
        for (const path of about.added ?? []) await this.films.remove(path).catch(() => missed.push(filmName(basename(path))));
        return { kind: 'done', films, settings, missed, undo: null };
      } catch (error) {
        return { kind: 'problem', message: explain(error) };
      }
    });
  }

  async #useSettings(key: string): Promise<Preferences> {
    const settings = await this.settings.write(await readFile(join(this.folder, key, settingsFile), 'utf8'));
    // Days are only ever added, so there's nothing here to go wrong or to undo.
    await readFile(join(this.folder, key, writingFile), 'utf8').then((text) => this.settings.bringBackWriting(text)).catch(() => {});
    return settings;
  }

  remove(key: string): Promise<void> {
    return this.#inTurn(async () => {
      const { key: folder } = await this.#about(key);
      await rm(join(this.folder, folder), { recursive: true, force: true });
    });
  }

  /** Where one is, if it's really one of these. */
  async pathOf(key: string): Promise<string | null> {
    return this.#about(key).then(() => join(this.folder, key), () => null);
  }

  /** Only ever reads folders that are in this one, whatever it's asked for. */
  async #about(key: string): Promise<{ key: string; about: About; madeAt: number }> {
    if (basename(key) !== key || key.startsWith('.')) throw new Error('That backup is no longer there.');
    const about = JSON.parse(await readFile(join(this.folder, key, aboutFile), 'utf8')) as About;
    if (typeof about.madeAt !== 'number' || !Array.isArray(about.films)) throw new Error('That backup is damaged.');
    return { key, about, madeAt: about.madeAt };
  }

  #note(key: string, about: About): Promise<void> {
    return safeWrite(join(this.folder, key, aboutFile), JSON.stringify(about, null, 2));
  }

  /** Finds where each film in a backup is now, and whether it's any different. */
  async #compare(key: string): Promise<{ about: About; places: Map<SavedFilm, Place> }> {
    const { about } = await this.#about(key);
    const films = await this.films.list();
    const places = new Map<SavedFilm, Place>();
    const taken = new Set(about.films.map(({ path }) => path));
    for (const film of about.films) {
      const isThis = ({ id }: FilmFile) => id === null || film.id === null || id === film.id;
      // It could have been renamed or moved since, and it's still the same film.
      const here = films.find((one) => one.path === film.path && isThis(one)) ?? films.find(({ path, id }) => id !== null && id === film.id && !taken.has(path));
      if (!here) {
        places.set(film, { here: null, now: 'gone' });
        continue;
      }
      places.set(film, { here, now: await compare(here.path, join(this.folder, key, filmsFolder, film.file)) });
    }
    return { about, places };
  }

  async #make({ version, before, films, settings }: Making): Promise<{ key: string; about: About }> {
    // Two made in the same moment are still one after the other.
    const madeAt = Math.max(Date.now(), this.#lastMade + 1);
    this.#lastMade = madeAt;
    await mkdir(this.folder, { recursive: true });
    await this.#clearUnfinished();
    const sizes = await Promise.all(films.map(({ path }) => stat(path).then(({ size }) => size, () => 0)));
    await this.#checkRoom(sizes.reduce((total, size) => total + size, 0));

    const key = await this.#freeName(madeAt, before ? `before ${before}` : 'before bringing back');
    const making = join(this.folder, `${key}${unfinished}`);
    const about: About = { version, before, madeAt, films: [], hasSettings: settings !== null, missed: [], size: 0 };
    try {
      await mkdir(join(making, filmsFolder), { recursive: true });
      const names = differentNames(films.map(({ path }) => filmName(basename(path))));
      for (const [index, { path, id, editedAt }] of films.entries()) {
        const file = `${names[index]}.${extension}`;
        try {
          await this.films.copy(path, join(making, filmsFolder, file));
          about.films.push({ file, path, id, editedAt });
          about.size += sizes[index]!;
        } catch (error) {
          if (codeOf(error) === 'ENOSPC') throw error;
          about.missed.push(filmName(basename(path)));
        }
      }
      if (settings !== null) await writeFile(join(making, settingsFile), settings);
      const writing = settings === null ? null : this.settings.readWriting();
      if (writing !== null) await writeFile(join(making, writingFile), writing);
      await writeFile(join(making, aboutFile), JSON.stringify(about, null, 2));
      await renameWhenFree(making, join(this.folder, key));
    } catch (error) {
      await rm(making, { recursive: true, force: true }).catch(() => {});
      throw error;
    }
    for (const { key } of setsToRemove(await this.list(), mostBytes)) await rm(join(this.folder, key), { recursive: true, force: true }).catch(() => {});
    return { key, about };
  }

  /** Says so before starting, instead of filling up the disk. */
  async #checkRoom(needed: number): Promise<void> {
    const disk = await statfs(this.folder).catch(() => null);
    if (disk && disk.bavail * disk.bsize < needed + spare) throw Object.assign(new Error('No room'), { code: 'ENOSPC' });
  }

  /** If the computer stopped partway through making one, it's no use to anyone. */
  async #clearUnfinished(): Promise<void> {
    for (const name of await readdir(this.folder)) {
      if (name.endsWith(unfinished)) await rm(join(this.folder, name), { recursive: true, force: true }).catch(() => {});
    }
  }

  /** Named by when it was made, so they're in order in Finder or File Explorer too. */
  async #freeName(madeAt: number, why: string): Promise<string> {
    const date = new Date(madeAt);
    const two = (number: number) => String(number).padStart(2, '0');
    const day = [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join('-');
    const name = `${day} ${[date.getHours(), date.getMinutes(), date.getSeconds()].map(two).join('.')} ${why}`;
    for (let number = 1; ; number++) {
      const key = number === 1 ? name : `${name} ${number}`;
      if (!(await stat(join(this.folder, key)).catch(() => null))) return key;
    }
  }

  #inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = this.#queue.then(work);
    this.#queue = result.catch(() => {});
    return result;
  }
}

const describe = (key: string, { version, before, madeAt, films, hasSettings, missed, size }: About): BackupSet => ({
  key, version, before, madeAt, films: films.length, hasSettings, missed, size,
});

const revisionOf = (bytes: Uint8Array): string | null => {
  try {
    return lookInside(bytes).revision;
  } catch {
    return null;
  }
};

/** How the film you have now compares with the one in a backup. Where you'd got to in it doesn't count. */
async function compare(here: string, there: string): Promise<BackedUpFilm['now']> {
  if (await areSame(here, there).catch(() => false)) return 'same';
  try {
    const now = await readFile(here);
    checkFilm(now);
    return revisionOf(now) === revisionOf(await readFile(there)) ? 'same' : 'changed';
  } catch {
    return 'damaged';
  }
}
