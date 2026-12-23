import { mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import * as files from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { type Copy, copiesToRemove } from '../../src/main/storage/copies';
import { PreferenceFile } from '../../src/main/storage/preferences';
import { decodeProject, encodeProject } from '../../src/main/storage/project-file';
import { ProjectStore } from '../../src/main/storage/project-store';
import { safeWrite } from '../../src/main/storage/safe-write';
import { defaultPreferences } from '../../src/shared/preferences';
import type { Project } from '../../src/shared/project';
import { script } from '../helpers/script';

vi.mock('node:fs/promises', { spy: true });

let folder: string;
let store: ProjectStore;
let film: string;

const project = (text: string, id = 'film1'): Project => ({
  id,
  script: script([['action', text]]).toJSON(),
});
const words = (saved: Project) => JSON.stringify(saved.script).match(/"text":"(.*?)"/)?.[1];
const wordsIn = async (path: string) => words(decodeProject(await readFile(path)));

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'scripter-'));
  store = new ProjectStore(join(folder, 'app'), () => 100e6);
  film = join(folder, 'My Film.scripter');
});
afterEach(async () => {
  vi.resetAllMocks();
  await rm(folder, { recursive: true, force: true });
});

describe('the project file', () => {
  test('comes back exactly as it was saved', () => {
    const original = project('Rain — “finally”. 🎬');
    expect(decodeProject(encodeProject(original))).toEqual(original);
  });

  const zip = (data: unknown) => zipSync({ 'project.json': strToU8(JSON.stringify(data)) });
  test.each([
    ['cut short', encodeProject(project('Rain.')).slice(0, 60), 'damaged'],
    ['not a project', new Uint8Array([1, 2, 3]), 'damaged'],
    ['from a newer version', zip({ format: 'scripter-project', version: 99, id: 'a', script: {} }), 'newer version'],
    ['with a broken script', zip({ format: 'scripter-project', version: 1, id: 'a', script: { type: 'doc' } }), 'damaged'],
  ])('is refused with a clear message when it is %s', (_name, bytes, message) => {
    expect(() => decodeProject(bytes)).toThrow(message);
  });
});

describe('saving', () => {
  test('a crash at any point leaves the last good version', async () => {
    await safeWrite(film, encodeProject(project('Safe.')));
    const next = encodeProject(project('New.'));

    // Partway through writing the new file.
    vi.mocked(files.open).mockImplementationOnce(async (path) => {
      await writeFile(path as string, next.slice(0, 50));
      throw new Error('power cut');
    });
    await expect(safeWrite(film, next)).rejects.toThrow('power cut');
    expect(await wordsIn(film)).toBe('Safe.');

    // After writing it, but before it replaces the old one.
    vi.mocked(files.rename).mockRejectedValueOnce(new Error('power cut'));
    await expect(safeWrite(film, next)).rejects.toThrow('power cut');
    expect(await wordsIn(film)).toBe('Safe.');

    await safeWrite(film, next);
    expect(await wordsIn(film)).toBe('New.');
    expect(await readdir(folder)).toEqual(['My Film.scripter']);
  });

  test('waits when Windows says the file is busy', async () => {
    const busy = Object.assign(new Error('busy'), { code: 'EBUSY' });
    vi.mocked(files.rename).mockRejectedValueOnce(busy).mockRejectedValueOnce(busy);
    await safeWrite(film, 'done');
    expect(await readFile(film, 'utf8')).toBe('done');
  });

  test('saves that overlap finish in order', async () => {
    await store.saveAs(project('0'), film);
    await Promise.all(Array.from({ length: 20 }, (_, i) => store.save(project(`${i + 1}`))));
    expect(await wordsIn(film)).toBe('20');
  });

  test('keeps the version from before you started, as a backup', async () => {
    await store.saveAs(project('Yesterday.'), film);
    await store.open(film);
    await store.save(project('Today.'));
    await store.save(project('Today, a moment later.'));
    const backups = await store.backups.list();
    expect(backups).toMatchObject([{ projectName: 'My Film', projectId: 'film1' }]);
    expect(words((await store.readCopy(store.backups, backups[0]!.key)).project)).toBe('Yesterday.');
  });

  test('keeps the other version when something else changed the file', async () => {
    await store.saveAs(project('Mine.'), film);
    await store.save(project('Mine, edited.'));
    await writeFile(film, encodeProject(project('From another computer.')));
    expect(await store.save(project('Mine again.'))).toMatchObject({ kind: 'saved', changedElsewhere: true });
    const [newest] = await store.backups.list();
    expect(words((await store.readCopy(store.backups, newest!.key)).project)).toBe('From another computer.');
  });

  test('when the file has been moved, keeps the words safe and says so', async () => {
    await store.saveAs(project('One.'), film);
    await rename(film, join(folder, 'Moved.scripter'));
    expect(await store.save(project('Two.'))).toMatchObject({ kind: 'problem', reason: 'missing', isSafe: true });
    expect(await readdir(folder)).not.toContain('My Film.scripter');
    const [copy] = await store.recovery.list();
    expect(words((await store.readCopy(store.recovery, copy!.key)).project)).toBe('Two.');
  });

  test('when the disk is full, says so and leaves the old version alone', async () => {
    await store.saveAs(project('One.'), film);
    await store.save(project('Two.'));
    const full = Object.assign(new Error('full'), { code: 'ENOSPC' });
    vi.mocked(files.open).mockRejectedValue(full);
    expect(await store.save(project('Three.'))).toEqual({
      kind: 'problem',
      reason: 'failed',
      message: "There's no storage space left on this disk.",
      isSafe: false,
    });
    expect(await wordsIn(film)).toBe('Two.');
  });
});

describe('work without a file yet', () => {
  test('is there after a crash, with only the latest copy kept', async () => {
    store.startDraft();
    await store.save(project('First.'));
    await store.save(project('Second.'));
    const afterCrash = new ProjectStore(join(folder, 'app'), () => 100e6);
    const copies = await afterCrash.recovery.list();
    expect(copies).toHaveLength(1);
    expect(words((await afterCrash.readCopy(afterCrash.recovery, copies[0]!.key)).project)).toBe('Second.');
  });

  test('moves out of recovery once it has a file', async () => {
    await store.save(project('Draft.'));
    await store.saveAs(project('Draft.'), film);
    expect(await store.recovery.list()).toEqual([]);
  });

  test("can still be found in the backups after choosing Don't Save", async () => {
    await store.save(project('Not sure about this.'));
    await store.discardDraft('film1');
    expect(await store.recovery.list()).toEqual([]);
    const [copy] = await store.backups.list();
    expect(words((await store.readCopy(store.backups, copy!.key)).project)).toBe('Not sure about this.');
  });
});

describe('tidying backups', () => {
  const hour = 3600e3;
  const copy = (projectId: string, hoursAgo: number): Copy => ({
    key: `${projectId} ${hoursAgo}`, projectId, projectName: '', savedAt: 1e12 - hoursAgo * hour, size: 10,
  });
  test('keeps recent copies, then one a day', () => {
    const copies = Array.from({ length: 24 * 10 }, (_, i) => copy('a', i));
    const kept = copies.length - copiesToRemove(copies, 1e9).length;
    expect(kept).toBeGreaterThanOrEqual(30 + 8);
    expect(kept).toBeLessThanOrEqual(30 + 10);
  });
  test('stays under the limit, but never removes the only copy of a project', () => {
    const copies = [copy('a', 1), copy('a', 2), copy('a', 3), copy('b', 500)];
    expect(copiesToRemove(copies, 25).map(({ key }) => key)).toEqual(['a 3', 'a 2']);
    expect(copiesToRemove(copies, 0)).not.toContainEqual(copies[3]);
  });
});

test('damaged settings go back to normal instead of stopping the app', async () => {
  const path = join(folder, 'settings.json');
  await writeFile(path, '{"zoom": "big", "darkPage": true, "recent": {}}');
  expect(new PreferenceFile(path).current).toEqual({ ...defaultPreferences, darkPage: true });
  await writeFile(path, '{oops');
  const preferences = new PreferenceFile(path);
  await preferences.change({ zoom: 1.25 });
  expect(new PreferenceFile(path).current.zoom).toBe(1.25);
});
