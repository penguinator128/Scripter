import { readdir, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import type { CopyInfo } from '../../shared/bridge';
import { type BackupLimits, copiesToRemove } from '../../shared/film/backups';
import { packFilm, unpackFilm } from '../../shared/film/file';
import { isBig, type Parts, readJson, writeJson } from '../../shared/film/parts';
import { safeWrite } from './safe-write';

/** Where the film itself was when this copy was made, and what its file looked like. */
export interface CameFrom {
  path: string;
  seen: string | null;
}

interface CopyDetails {
  pictures: string[];
  from: CameFrom | null;
}

const fileName = /^(\d+) ([a-z0-9]+) (.*)\.scripter$/;
const detailsPart = 'copy.json';

/**
 * A folder of copies named by time, project and name, such as "1766478000000 k3j9 My Film.scripter".
 * Pictures and PDFs are kept beside them in `Pictures`, once each, so many copies of a film stay small.
 */
export class CopyFolder {
  readonly #pictures: string;
  readonly #havePictures = new Set<string>();
  #queue: Promise<unknown> = Promise.resolve();

  constructor(readonly folder: string) {
    this.#pictures = join(folder, 'Pictures');
  }

  async list(): Promise<CopyInfo[]> {
    const names = await readdir(this.folder).catch(() => []);
    const copies: CopyInfo[] = [];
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

  add(projectId: string, projectName: string, parts: Parts, from: CameFrom | null = null): Promise<CopyInfo> {
    return this.#inTurn(async () => {
      const pictures = Object.keys(parts).filter(isBig);
      for (const name of pictures) {
        const file = this.#pictureFile(name);
        if (this.#havePictures.has(name)) continue;
        if (!(await stat(file).catch(() => null))) await safeWrite(file, parts[name]!);
        this.#havePictures.add(name);
      }
      const words = Object.fromEntries(Object.entries(parts).filter(([name]) => !isBig(name)));
      const details: CopyDetails = { pictures, from };
      return this.addFile(projectId, projectName, packFilm({ ...words, [detailsPart]: writeJson(details) }));
    });
  }

  /** Keeps a file just as it is, whatever's in it. */
  async addFile(projectId: string, projectName: string, contents: Uint8Array): Promise<CopyInfo> {
    const safeName = projectName.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().slice(0, 80) || 'Untitled';
    let savedAt = Date.now();
    const keyAt = () => `${savedAt} ${projectId} ${safeName}.scripter`;
    // Two copies made at the same moment both stay.
    while (await stat(join(this.folder, keyAt())).catch(() => null)) savedAt++;
    await safeWrite(join(this.folder, keyAt()), contents);
    return { key: keyAt(), projectId, projectName: safeName, savedAt, size: contents.length };
  }

  /** Only reads files that are really in this folder, whatever it's asked for. */
  async read(key: string): Promise<{ copy: CopyInfo; parts: Parts; from: CameFrom | null }> {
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

  async remove(copies: CopyInfo[]): Promise<void> {
    for (const { key } of copies) await rm(join(this.folder, key), { force: true });
  }

  /**
   * Keeps each project's newest copies, then one a day before that. If that's still over the limit,
   * the oldest go first, but every project always keeps its newest copy.
   */
  tidy(limits: BackupLimits): Promise<void> {
    return this.#inTurn(async () => {
      const unwanted = copiesToRemove(await this.list(), limits);
      if (unwanted.length === 0) return;
      await this.remove(unwanted);
      await this.#clearPictures();
    });
  }

  /** Removes pictures that no copy uses any more. */
  clearPictures(): Promise<void> {
    return this.#inTurn(() => this.#clearPictures());
  }

  /** A copy's pictures are written before the copy itself, so they'd look unwanted if these weren't in turn. */
  #inTurn<Result>(work: () => Promise<Result>): Promise<Result> {
    const result = this.#queue.then(work);
    this.#queue = result.catch(() => {});
    return result;
  }

  async #clearPictures(): Promise<void> {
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
