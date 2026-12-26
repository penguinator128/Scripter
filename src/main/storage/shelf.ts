import { createHash } from 'node:crypto';
import { type Dirent, readFileSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, sep } from 'node:path';
import { unpackFilm } from '../../shared/film/file';
import { extension } from '../../shared/film/names';
import type { Parts } from '../../shared/film/parts';
import { type FilmSummary, summaryOf } from '../../shared/film/summary';
import { safeWrite } from './safe-write';

/** Add 1 when a summary changes, so the ones already kept are made again. */
const cacheVersion = 2;

interface Entry {
  size: number;
  changedAt: number;
  summary: FilmSummary | null;
  /** Its small picture, as text. */
  picture: string | null;
  /** Why it can't be listed, if it can't. */
  problem: string | null;
}

export interface ShelfFilm {
  /** Stands for its path, so the window never has to know one. */
  key: string;
  path: string;
  /** When its file last changed. */
  changedAt: number;
  summary: FilmSummary;
  picture: Uint8Array | null;
}

export interface ShelfList {
  films: ShelfFilm[];
  /** Films on a drive that isn't plugged in, the way they were last time. */
  away: ShelfFilm[];
  /** Files that should be films, but can't be read. */
  problems: { path: string; changedAt: number; message: string }[];
}

/** What's in a file, if it's known already and the file hasn't changed since. It saves reading a big one again. */
export type Known = (path: string, seen: string) => Parts | null;

/** Changes whenever something writes the file. */
export const seenAs = ({ mtimeMs, size }: { mtimeMs: number; size: number }) => `${mtimeMs} ${size}`;

/** How far into your projects folder it looks, so choosing a huge folder can't slow the app down. */
const deepest = 3;
const mostFolders = 400;

const keyFor = (path: string) => createHash('sha1').update(path).digest('hex').slice(0, 16);

/**
 * Finds the films for the first screen: everything in your projects folder, and any you've opened from
 * somewhere else. What it learns is kept, so a film is only read again once its file has changed.
 */
export class Shelf {
  #entries: Map<string, Entry>;
  #paths = new Map<string, string>();
  #queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly file: string) {
    this.#entries = this.#read();
  }

  /** The file a key stands for. */
  pathFor(key: string): string | null {
    return this.#paths.get(key) ?? null;
  }

  /** The film in a file, by its own ID. */
  idAt(path: string): string | null {
    return this.#entries.get(path)?.summary?.id ?? null;
  }

  /** Where a film is, by its own ID. */
  pathOfFilm(id: string): string | null {
    return [...this.#entries].find(([, { summary }]) => summary?.id === id)?.[0] ?? null;
  }

  /** The key for a file, which `pathFor` knows from then on. */
  keyOf(path: string): string {
    const key = keyFor(path);
    this.#paths.set(key, path);
    return key;
  }

  /** One look at a time, because each one starts from what the last one found. */
  list(folder: string, opened: string[], known: Known = () => null): Promise<ShelfList> {
    const list = this.#queue.then(() => this.#list(folder, opened, known));
    this.#queue = list.catch(() => {});
    return list;
  }

  async #list(folder: string, opened: string[], known: Known): Promise<ShelfList> {
    const inFolder = await filmsIn(folder);
    const paths = [...new Set([...inFolder, ...opened, ...this.#entries.keys()])];
    const before = this.#entries;
    this.#entries = new Map();
    let isNew = before.size === 0;
    const missing = new Map<string, Entry>();

    const look = async (path: string) => {
      const last = before.get(path);
      const file = await stat(path).catch(() => null);
      if (!file?.isFile()) {
        // Its drive might only be unplugged. If its folder's there and it isn't, it's really gone.
        if (last && !(await stat(dirname(path)).catch(() => null))) missing.set(path, last);
        else if (last) isNew = true;
        return;
      }
      const { size, mtimeMs: changedAt } = file;
      if (last && last.size === size && last.changedAt === changedAt) return void this.#entries.set(path, last);
      isNew = true;
      this.#entries.set(path, { size, changedAt, ...(await describe(path, known(path, seenAs(file)))) });
    };
    // A few at a time, so the first look at a big folder is quick without using all the memory.
    const queue = paths.values();
    await Promise.all(Array.from({ length: 4 }, async () => { for (const path of queue) await look(path); }));

    const list: ShelfList = { films: [], away: [], problems: [] };
    const show = (films: ShelfFilm[], entries: Map<string, Entry>) => {
      for (const [path, { summary, picture, problem, changedAt }] of entries) {
        if (summary) films.push({ key: this.keyOf(path), path, changedAt, summary, picture: picture ? Buffer.from(picture, 'base64') : null });
        else if (films === list.films) list.problems.push({ path, changedAt, message: problem ?? '' });
      }
    };
    show(list.films, this.#entries);
    show(list.away, missing);
    for (const [path, entry] of missing) this.#entries.set(path, entry);
    if (isNew) await this.#keep();
    return list;
  }

  /** Forgets a film that's been renamed or deleted here. */
  forget(path: string): void {
    this.#entries.delete(path);
  }

  #keep(): Promise<void> {
    const saved = { version: cacheVersion, films: Object.fromEntries(this.#entries) };
    // Only a shortcut, so if it can't be kept, the films are read again next time.
    return safeWrite(this.file, JSON.stringify(saved)).catch(() => {});
  }

  #read(): Map<string, Entry> {
    try {
      const saved = JSON.parse(readFileSync(this.file, 'utf8')) as { version: number; films: Record<string, Entry> };
      return new Map(saved.version === cacheVersion ? Object.entries(saved.films) : []);
    } catch {
      return new Map();
    }
  }
}

async function describe(path: string, known: Parts | null): Promise<Omit<Entry, 'size' | 'changedAt'>> {
  try {
    const parts = known ?? unpackFilm(await readFile(path));
    const summary = summaryOf(parts);
    const picture = summary.picture ? parts[summary.picture] : undefined;
    return { summary, picture: picture ? Buffer.from(picture).toString('base64') : null, problem: null };
  } catch (error) {
    return { summary: null, picture: null, problem: error instanceof Error ? error.message : String(error) };
  }
}

/** Every project in a folder, and in the folders inside it. */
async function filmsIn(folder: string): Promise<string[]> {
  const found: string[] = [];
  let folders = [folder];
  let looked = 0;
  for (let depth = 0; depth <= deepest && folders.length > 0; depth++) {
    const next: string[] = [];
    for (const one of folders) {
      if (++looked > mostFolders) return found;
      const inside: Dirent[] = await readdir(one, { withFileTypes: true }).catch(() => []);
      for (const item of inside) {
        const path = join(one, item.name);
        if (item.name.startsWith('.')) continue;
        if (item.isDirectory()) next.push(path);
        else if (extname(item.name).toLowerCase() === `.${extension}`) found.push(path);
      }
    }
    folders = next;
  }
  return found;
}

/** Whether something's in a folder, however deep. On Windows, another drive has no way there from here. */
export function isInside(folder: string, path: string): boolean {
  const from = relative(folder, path);
  return from !== '..' && !from.startsWith(`..${sep}`) && !isAbsolute(from);
}

/** The folder a film is in, said only when it isn't simply your projects folder. */
export function folderText(path: string, projects: string): string | null {
  const folder = dirname(path);
  if (!isInside(projects, folder)) return basename(folder) || folder;
  return relative(projects, folder) || null;
}
