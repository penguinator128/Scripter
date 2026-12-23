import { readdir, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { packFilm, unpackFilm } from '../../shared/film/file';
import { isPicture, type Parts, readJson, writeJson } from '../../shared/film/parts';
import { safeWrite } from './safe-write';

/** A saved copy of a project, kept in the app's own folder. */
export interface Copy {
  /** The file's name inside its folder. The window uses it to say which copy it wants. */
  key: string;
  projectId: string;
  projectName: string;
  savedAt: number;
  size: number;
}

/** Where the film itself was when this copy was made, and what its file looked like. */
export interface CameFrom {
  path: string;
  seen: string | null;
}

interface CopyDetails {
  pictures: string[];
  from: CameFrom | null;
}

const newestToKeep = 30;
const day = 24 * 60 * 60 * 1000;
const fileName = /^(\d+) ([a-z0-9]+) (.*)\.scripter$/;
const detailsPart = 'copy.json';

/**
 * A folder of copies named by time, project and name, such as "1766478000000 k3j9 My Film.scripter".
 * Pictures are kept beside them in `Pictures`, once each, so many copies of a film stay small.
 */
export class CopyFolder {
  readonly #pictures: string;
  readonly #havePictures = new Set<string>();

  constructor(readonly folder: string) {
    this.#pictures = join(folder, 'Pictures');
  }

  async list(): Promise<Copy[]> {
    const names = await readdir(this.folder).catch(() => []);
    const copies: Copy[] = [];
    for (const key of names) {
      const match = fileName.exec(key);
      if (!match) continue;
      const file = await stat(join(this.folder, key)).catch(() => null);
      if (!file) continue;
      const [, savedAt, projectId, projectName] = match;
      copies.push({
        key,
        projectId: projectId!,
        projectName: projectName!,
        savedAt: Number(savedAt),
        size: file.size,
      });
    }
    return copies.sort((a, b) => b.savedAt - a.savedAt);
  }

  async add(projectId: string, projectName: string, parts: Parts, from: CameFrom | null = null): Promise<Copy> {
    const pictures = Object.keys(parts).filter(isPicture);
    for (const name of pictures) {
      const file = this.#pictureFile(name);
      if (this.#havePictures.has(name)) continue;
      if (!(await stat(file).catch(() => null))) await safeWrite(file, parts[name]!);
      this.#havePictures.add(name);
    }
    const words = Object.fromEntries(Object.entries(parts).filter(([name]) => !isPicture(name)));
    const details: CopyDetails = { pictures, from };
    return this.addFile(projectId, projectName, packFilm({ ...words, [detailsPart]: writeJson(details) }));
  }

  /** Keeps a file just as it is, whatever's in it. */
  async addFile(projectId: string, projectName: string, contents: Uint8Array): Promise<Copy> {
    const safeName = projectName.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().slice(0, 80) || 'Untitled';
    let savedAt = Date.now();
    const keyAt = () => `${savedAt} ${projectId} ${safeName}.scripter`;
    // Two copies made at the same moment both stay.
    while (await stat(join(this.folder, keyAt())).catch(() => null)) savedAt++;
    await safeWrite(join(this.folder, keyAt()), contents);
    return { key: keyAt(), projectId, projectName: safeName, savedAt, size: contents.length };
  }

  /** Only reads files that are really in this folder, whatever it's asked for. */
  async read(key: string): Promise<{ copy: Copy; parts: Parts; from: CameFrom | null }> {
    const copy = (await this.list()).find((copy) => copy.key === key);
    if (!copy) throw new Error('That copy is no longer there.');
    const { [detailsPart]: saved, ...parts } = unpackFilm(await readFile(join(this.folder, copy.key)));
    const { pictures = [], from = null } = saved ? (readJson(saved) as CopyDetails) : {};
    for (const name of pictures) {
      const picture = await readFile(this.#pictureFile(name)).catch(() => null);
      if (picture) parts[name] = picture;
    }
    return { copy, parts, from };
  }

  async remove(copies: Copy[]): Promise<void> {
    for (const { key } of copies) await rm(join(this.folder, key), { force: true });
  }

  /**
   * Keeps each project's newest copies, then one a day before that. If that's still over the limit,
   * the oldest go first, but every project always keeps its newest copy.
   */
  async tidy(limitInBytes: number): Promise<void> {
    const unwanted = copiesToRemove(await this.list(), limitInBytes);
    if (unwanted.length === 0) return;
    await this.remove(unwanted);
    await this.clearPictures();
  }

  /** Removes pictures that no copy uses any more. */
  async clearPictures(): Promise<void> {
    const files = await readdir(this.#pictures).catch(() => []);
    if (files.length === 0) return;
    const wanted = new Set<string>();
    for (const { key } of await this.list()) {
      const file = await readFile(join(this.folder, key));
      try {
        const saved = unzipSync(file, { filter: ({ name }) => name === detailsPart })[detailsPart];
        if (saved) for (const name of (readJson(saved) as CopyDetails).pictures) wanted.add(this.#pictureFile(name));
      } catch {
        // A damaged copy has no pictures to look after.
      }
    }
    this.#havePictures.clear();
    for (const name of files) {
      const file = join(this.#pictures, name);
      if (!wanted.has(file)) await rm(file, { force: true });
    }
  }

  #pictureFile(name: string): string {
    return join(this.#pictures, name.slice(name.lastIndexOf('/') + 1));
  }
}

export function copiesToRemove(newestFirst: Copy[], limitInBytes: number): Copy[] {
  const remove = new Set<Copy>();
  const kept = new Map<string, number>();
  const daysKept = new Set<string>();
  for (const copy of newestFirst) {
    const count = kept.get(copy.projectId) ?? 0;
    const dayKey = `${copy.projectId} ${Math.floor(copy.savedAt / day)}`;
    if (count >= newestToKeep && daysKept.has(dayKey)) {
      remove.add(copy);
      continue;
    }
    kept.set(copy.projectId, count + 1);
    daysKept.add(dayKey);
  }

  const remaining = newestFirst.filter((copy) => !remove.has(copy));
  let total = remaining.reduce((sum, { size }) => sum + size, 0);
  const newest = new Set<Copy>();
  const seen = new Set<string>();
  for (const copy of remaining) {
    if (!seen.has(copy.projectId)) newest.add(copy);
    seen.add(copy.projectId);
  }
  for (const copy of remaining.toReversed()) {
    if (total <= limitInBytes) break;
    if (newest.has(copy)) continue;
    remove.add(copy);
    total -= copy.size;
  }
  return [...remove];
}
