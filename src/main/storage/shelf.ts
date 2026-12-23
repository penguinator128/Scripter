import { createHash } from 'node:crypto';
import { type Dirent, readFileSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, dirname, extname, join, relative } from 'node:path';
import { unpackFilm } from '../../shared/film/file';
import { extension, filmName } from '../../shared/film/names';
import { type FilmSummary, summaryOf } from '../../shared/film/summary';
import { safeWrite } from './safe-write';

/** Add 1 when a summary changes, so the ones already kept are made again. */
const cacheVersion = 1;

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
  problems: { name: string; message: string }[];
}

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

  constructor(private readonly file: string) {
    this.#entries = this.#read();
  }

  /** The file a key stands for. */
  pathFor(key: string): string | null {
    return this.#paths.get(key) ?? null;
  }

  /** Where a film is, by its own ID. */
  pathOfFilm(id: string): string | null {
    return [...this.#entries].find(([, { summary }]) => summary?.id === id)?.[0] ?? null;
  }

  async list(folder: string, opened: string[]): Promise<ShelfList> {
    const inFolder = await filmsIn(folder);
    const paths = [...new Set([...inFolder, ...opened, ...this.#entries.keys()])];
    const before = this.#entries;
    this.#entries = new Map();
    let isNew = before.size === 0;
    const missing = new Map<string, Entry>();

    const look = async (path: string) => {
      const known = before.get(path);
      const file = await stat(path).catch(() => null);
      if (!file?.isFile()) {
        // Its drive might only be unplugged. If its folder's there and it isn't, it's really gone.
        if (known && !(await stat(dirname(path)).catch(() => null))) missing.set(path, known);
        else if (known) isNew = true;
        return;
      }
      const { size, mtimeMs: changedAt } = file;
      if (known && known.size === size && known.changedAt === changedAt) return void this.#entries.set(path, known);
      isNew = true;
      this.#entries.set(path, { size, changedAt, ...(await describe(path)) });
    };
    // A few at a time, so the first look at a big folder is quick without using all the memory.
    const queue = paths.values();
    await Promise.all(Array.from({ length: 4 }, async () => { for (const path of queue) await look(path); }));

    const list: ShelfList = { films: [], problems: [] };
    for (const [path, { summary, picture, problem, changedAt }] of this.#entries) {
      if (!summary) {
        list.problems.push({ name: filmName(basename(path)), message: problem ?? '' });
        continue;
      }
      const key = keyFor(path);
      this.#paths.set(key, path);
      list.films.push({ key, path, changedAt, summary, picture: picture ? Buffer.from(picture, 'base64') : null });
    }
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

async function describe(path: string): Promise<Omit<Entry, 'size' | 'changedAt'>> {
  try {
    const parts = unpackFilm(await readFile(path));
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

/** The folder a film is in, said only when it isn't simply your projects folder. */
export function folderText(path: string, projects: string): string | null {
  const from = relative(projects, dirname(path));
  if (from === '') return null;
  return from.startsWith('..') ? basename(dirname(path)) : from;
}
