import { mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import * as files from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { FilmStore } from '../../src/main/storage/film-store';
import { PreferenceFile } from '../../src/main/storage/preferences';
import { safeWrite } from '../../src/main/storage/safe-write';
import { seenAs } from '../../src/main/storage/shelf';
import type { CopyInfo } from '../../src/shared/bridge';
import { backupLimits, copiesToRemove } from '../../src/shared/film/backups';
import { packFilm, unpackFilm } from '../../src/shared/film/file';
import { filmWith, newFilm, newScriptEntry, readIndex, scriptIn } from '../../src/shared/film/film';
import type { FilmChange, Parts } from '../../src/shared/film/parts';
import { defaultPreferences } from '../../src/shared/preferences';
import { script } from '../helpers/script';

vi.mock('node:fs/promises', { spy: true });

let folder: string;
let projects: string;
let store: FilmStore;

const film = (text: string, id = 'film1'): Parts => {
  const entry = newScriptEntry('Script 1', 'script1');
  return filmWith(script([['action', text]]), { ...newFilm(entry), id, revision: text });
};
const words = (parts: Parts) => scriptIn(parts, readIndex(parts).open).textContent;
const wordsIn = async (path: string) => words(unpackFilm(await readFile(path)));
/** What the window sends when everything's changed. */
const all = (parts: Parts): FilmChange => ({ parts, keep: Object.keys(parts) });
const limits = backupLimits(defaultPreferences);
const newStore = () => new FilmStore(join(folder, 'app'), () => limits);
const nowhere = () => null;
const recovered = async (from: FilmStore) => {
  const copies = await from.recovery.list();
  return Promise.all(copies.map(async ({ key }) => words((await from.recovery.read(key)).parts)));
};

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'scripter-'));
  projects = join(folder, 'Projects');
  store = newStore();
});
afterEach(async () => {
  vi.resetAllMocks();
  await rm(folder, { recursive: true, force: true });
});

/** Makes a film and gives back its number and where its file is. */
async function make(text: string, name = 'My Film') {
  const { film: number } = await store.create(projects, name, film(text), true);
  return { number, path: store.pathOf(number)! };
}

describe('the project file', () => {
  test('comes back exactly as it was saved, pictures and all', () => {
    const original = { ...film('Rain — “finally”. 🎬'), 'pictures/one.png': new Uint8Array([1, 2, 3]) };
    const opened = unpackFilm(packFilm(original));
    expect(Object.keys(opened)).toEqual(Object.keys(original));
    expect(words(opened)).toBe('Rain — “finally”. 🎬');
    expect([...opened['pictures/one.png']!]).toEqual([1, 2, 3]);
  });

  const zip = (data: unknown) => zipSync({ 'project.json': strToU8(JSON.stringify(data)) });
  test.each([
    ['cut short', packFilm(film('Rain.')).slice(0, 60), 'damaged'],
    ['not a project', new Uint8Array([1, 2, 3]), 'damaged'],
    ['from another app', zip({ format: 'something-else', version: 1, id: 'a' }), "isn't a"],
    ['from a newer version', zip({ format: 'scripter-project', version: 99, id: 'a', scripts: [] }), 'newer version'],
  ])('is refused with a clear message when it is %s', (_name, bytes, message) => {
    expect(() => unpackFilm(bytes)).toThrow(message);
  });
});

describe('a new film', () => {
  test('has its own file straight away, and never writes over another one', async () => {
    const first = await make('', 'Untitled');
    const second = await make('', 'Untitled');
    expect(await readdir(projects)).toEqual(['Untitled 2.scripter', 'Untitled.scripter']);
    expect([first.path, second.path]).toEqual([join(projects, 'Untitled.scripter'), join(projects, 'Untitled 2.scripter')]);
  });

  test('goes again if nothing was ever written in it', async () => {
    const { number } = await make('');
    await store.close(number, true);
    expect(await readdir(projects)).toEqual([]);
  });

  test('stays if something was written in it, even if that was deleted again', async () => {
    const { number } = await make('');
    await store.save(number, all(film('Hello.')));
    await store.save(number, all(film('')));
    await store.close(number, true);
    expect(await readdir(projects)).toEqual(['My Film.scripter']);
  });

  test('is kept safe, and says so, when its folder can’t be used', async () => {
    await writeFile(projects, 'a file, not a folder');
    const { film: number, outcome } = await store.create(projects, 'My Film', film('Rain.'), true);
    expect(outcome).toMatchObject({ kind: 'problem', isSafe: true });
    expect(await recovered(store)).toEqual(['Rain.']);
    expect(await store.save(number, all(film('Rain. Wind.')))).toMatchObject({ kind: 'problem', reason: 'no-file', isSafe: true });
    // Once you choose a place that works, it has a file like any other.
    const path = join(folder, 'Somewhere else.scripter');
    expect(await store.saveAs(number, all(film('Rain. Wind.')), path)).toMatchObject({ kind: 'saved' });
    expect(await wordsIn(path)).toBe('Rain. Wind.');
    expect(await store.recovery.list()).toEqual([]);
  });
});

describe('renaming', () => {
  test('renames the file, and everything carries on in it', async () => {
    const { number } = await make('Rain.');
    expect(await store.rename(number, 'The Storm: part 2')).toEqual({ kind: 'renamed', name: 'The Storm part 2' });
    await store.save(number, all(film('Rain. Wind.')));
    expect(await readdir(projects)).toEqual(['The Storm part 2.scripter']);
    expect(await wordsIn(store.pathOf(number)!)).toBe('Rain. Wind.');
  });

  test('never replaces another project', async () => {
    const { number } = await make('Mine.', 'One');
    const other = await make('Theirs.', 'Two');
    expect(await store.rename(number, 'Two')).toMatchObject({ kind: 'problem' });
    expect(await wordsIn(other.path)).toBe('Theirs.');
    expect(store.pathOf(number)).toBe(join(projects, 'One.scripter'));
  });
});

describe('saving', () => {
  test('a crash at any point leaves the last good version', async () => {
    const path = join(folder, 'My Film.scripter');
    await safeWrite(path, packFilm(film('Safe.')));
    const next = packFilm(film('New.'));

    // Partway through writing the new file.
    vi.mocked(files.open).mockImplementationOnce(async (path) => {
      await writeFile(path as string, next.slice(0, 50));
      throw new Error('power cut');
    });
    await expect(safeWrite(path, next)).rejects.toThrow('power cut');
    expect(await wordsIn(path)).toBe('Safe.');

    // After writing it, but before it replaces the old one.
    vi.mocked(files.rename).mockRejectedValueOnce(new Error('power cut'));
    await expect(safeWrite(path, next)).rejects.toThrow('power cut');
    expect(await wordsIn(path)).toBe('Safe.');

    await safeWrite(path, next);
    expect(await wordsIn(path)).toBe('New.');
    expect(await readdir(folder)).toEqual(['My Film.scripter']);
  });

  test('waits when Windows says the file is busy', async () => {
    const path = join(folder, 'note.txt');
    const busy = Object.assign(new Error('busy'), { code: 'EBUSY' });
    vi.mocked(files.rename).mockRejectedValueOnce(busy).mockRejectedValueOnce(busy);
    await safeWrite(path, 'done');
    expect(await readFile(path, 'utf8')).toBe('done');
  });

  test('saves that overlap finish in order', async () => {
    const { number, path } = await make('0');
    await Promise.all(Array.from({ length: 20 }, (_, i) => store.save(number, all(film(`${i + 1}`)))));
    expect(await wordsIn(path)).toBe('20');
  });

  test('only needs the parts that changed, and drops what isn’t used any more', async () => {
    const picture = new Uint8Array([9, 9, 9]);
    const start = { ...film('One.'), 'pictures/one.png': picture, 'pictures/two.png': picture };
    const { film: number } = await store.create(projects, 'Pictures', start, false);
    const next = film('Two.');
    await store.save(number, { parts: next, keep: [...Object.keys(next), 'pictures/one.png'] });
    const saved = unpackFilm(await readFile(store.pathOf(number)!));
    expect(Object.keys(saved)).toEqual(['project.json', 'film.json', 'scripts/script1.json', 'pictures/one.png']);
    expect(words(saved)).toBe('Two.');
  });

  test('refuses to save half a film', async () => {
    const { number, path } = await make('Whole.');
    const change = { parts: {}, keep: ['project.json', 'scripts/script1.json', 'pictures/never-sent.png'] };
    expect(await store.save(number, change)).toMatchObject({ kind: 'problem', reason: 'failed' });
    expect(await wordsIn(path)).toBe('Whole.');
  });

  test('keeps the version from before you started, as a backup', async () => {
    const { path, number } = await make('Yesterday.');
    await store.close(number);
    const { film: again } = await store.open(path);
    await store.save(again, all(film('Today.')));
    await store.save(again, all(film('Today, a moment later.')));
    const backups = await store.backups.list();
    expect(backups).toMatchObject([{ projectName: 'My Film', projectId: 'film1' }]);
    expect(words((await store.backups.read(backups[0]!.key)).parts)).toBe('Yesterday.');
  });

  test('backups share their pictures and PDFs, and each goes once no backup needs it', async () => {
    const pictures = { 'pictures/one.png': new Uint8Array(9000).fill(7), 'references/two.pdf': new Uint8Array(9000).fill(8) };
    const inside = join(folder, 'app', 'Backups', 'Pictures');
    for (const text of ['One.', 'Two.']) await store.backups.add('film1', 'My Film', { ...film(text), ...pictures });
    expect((await readdir(inside)).sort()).toEqual(['one.png', 'two.pdf']);
    const [newest] = await store.backups.list();
    expect(newest!.size).toBeLessThan(9000);
    const { parts } = await store.backups.read(newest!.key);
    expect(Object.keys(pictures).map((name) => [...parts[name]!.slice(0, 2)])).toEqual([[7, 7], [8, 8]]);
    await store.backups.remove(await store.backups.list());
    await store.backups.clearPictures();
    expect(await readdir(inside)).toEqual([]);
  });

  test('keeps the other version when something else changed the file', async () => {
    const { number, path } = await make('Mine.');
    await store.save(number, all(film('Mine, edited.')));
    await writeFile(path, packFilm(film('From another computer.')));
    expect(await store.save(number, all(film('Mine again.')))).toMatchObject({ kind: 'saved', changedElsewhere: true });
    const [newest] = await store.backups.list();
    expect(words((await store.backups.read(newest!.key)).parts)).toBe('From another computer.');
  });

  test('when the file has been moved, keeps the words safe and says so', async () => {
    const { number, path } = await make('One.');
    await rename(path, join(projects, 'Moved.scripter'));
    expect(await store.save(number, all(film('Two.')))).toMatchObject({ kind: 'problem', reason: 'missing', isSafe: true });
    expect(await readdir(projects)).toEqual(['Moved.scripter']);
    expect(await recovered(store)).toEqual(['Two.']);
  });

  test('when the disk is full, says so and leaves the old version alone', async () => {
    const { number, path } = await make('One.');
    await store.save(number, all(film('Two.')));
    const full = Object.assign(new Error('full'), { code: 'ENOSPC' });
    vi.mocked(files.open).mockRejectedValue(full);
    expect(await store.save(number, all(film('Three.')))).toEqual({
      kind: 'problem',
      reason: 'failed',
      message: "There's no storage space left on this disk.",
      isSafe: false,
    });
    expect(await wordsIn(path)).toBe('Two.');
  });
});

describe('saving a film as another one', () => {
  test('makes it a film of its own, and leaves the first as it was', async () => {
    const { number, path } = await make('First.');
    const other = join(projects, 'Another.scripter');
    const result = await store.saveAs(number, all(film('Second.')), other);
    const id = readIndex(unpackFilm(await readFile(other))).id;
    expect(result).toMatchObject({ kind: 'saved', newId: id });
    expect(id).not.toBe('film1');
    expect(store.describe(number)).toMatchObject({ id });
    expect([await wordsIn(path), await wordsIn(other)]).toEqual(['First.', 'Second.']);
  });

  test('keeps it the same film over its own file, or once the first is gone', async () => {
    const { number, path } = await make('First.');
    expect(await store.saveAs(number, all(film('Second.')), path)).not.toHaveProperty('newId');
    await rm(path);
    const other = join(projects, 'Another.scripter');
    expect(await store.saveAs(number, all(film('Third.')), other)).not.toHaveProperty('newId');
    expect(readIndex(unpackFilm(await readFile(other))).id).toBe('film1');
  });
});

describe('a newer version of a film, from another computer', () => {
  const file = (text: string) => packFilm(film(text));
  const backedUp = async () => {
    const copies = await store.backups.list();
    return Promise.all(copies.map(async ({ key }) => words((await store.backups.read(key)).parts)));
  };

  test('goes in its file, and the one that was there goes to Backups', async () => {
    const path = await store.add(projects, 'My Film', file('Old.'));
    expect(await store.replace(path, 'Old.', file('New.'))).toBe('done');
    expect(await wordsIn(path)).toBe('New.');
    expect(await backedUp()).toEqual(['Old.']);
  });

  test('never replaces a version it doesn’t know about', async () => {
    const path = await store.add(projects, 'My Film', file('Changed since.'));
    expect(await store.replace(path, 'Old.', file('New.'))).toBe('changed');
    const { film: number } = await store.open(path);
    expect(await store.replace(path, 'Old.', file('New.'))).toBe('changed');
    expect(await store.replace(path, 'Changed since.', file('New.'))).toBe('open');
    await store.close(number);
    expect(await wordsIn(path)).toBe('Changed since.');
    await rm(path);
    expect(await store.replace(path, 'Changed since.', file('New.'))).toBe('changed');
    expect(await readdir(projects)).toEqual([]);
  });

  test('gets a name like the one it has there, if that’s taken here', async () => {
    const paths = [await store.add(projects, 'Boat', file('One.')), await store.add(projects, 'Boat', file('Two.'))];
    expect(paths.map((path) => path.slice(projects.length + 1))).toEqual(['Boat.scripter', 'Boat 2.scripter']);
    const renamed = await store.renameLike(paths[1]!, 'Boat');
    expect(renamed).toBe(join(projects, 'Boat 3.scripter'));
    await store.open(paths[0]!);
    expect(await store.renameLike(paths[0]!, 'Ship')).toBeNull();
    expect(await wordsIn(paths[0]!)).toBe('One.');
  });

  test('swaps into the film that’s open, and nothing saved to the old one can reach it', async () => {
    const { number, path } = await make('Old.', 'Boat');
    await store.save(number, all(film('Old, and a bit more.')), false);
    const swapped = await store.swap(number, 'Old, and a bit more.', file('New.'), 'Ship');
    const now = join(projects, 'Ship.scripter');
    expect(swapped).toMatchObject({ name: 'Ship' });
    expect(words(swapped!.parts)).toBe('New.');
    expect(store.pathOf(swapped!.film)).toBe(now);
    expect(await readdir(projects)).toEqual(['Ship.scripter']);
    expect(await backedUp()).toEqual(['Old, and a bit more.']);
    expect(await recovered(store)).toEqual([]);

    // A few last words from before it was swapped are kept, but not there.
    expect(await store.save(number, all(film('Too late.')))).toMatchObject({ kind: 'problem', isSafe: true });
    expect(await recovered(store)).toEqual(['Too late.']);
    await store.close(number, true);
    expect(await store.save(swapped!.film, all(film('New, edited.')))).toMatchObject({ kind: 'saved', changedElsewhere: false });
    expect([path === now, await wordsIn(now)]).toEqual([false, 'New, edited.']);
  });

  test('waits when the film that’s open has changed, or its file has gone', async () => {
    const { number, path } = await make('Old.');
    await store.save(number, all(film('Newer than you think.')));
    expect(await store.swap(number, 'Old.', file('New.'), 'My Film')).toBeNull();
    await rm(path);
    expect(await store.swap(number, 'Newer than you think.', file('New.'), 'My Film')).toBeNull();
  });

  test('keeps what something else put in the file, as well as what’s open', async () => {
    const { number, path } = await make('Old.');
    await writeFile(path, file('By hand.'));
    expect(await store.swap(number, 'Old.', file('New.'), 'My Film')).not.toBeNull();
    expect((await backedUp()).sort()).toEqual(['By hand.', 'Old.']);
  });

  test('a film that’s open is known without reading its file, until something else changes it', async () => {
    const { number, path } = await make('Rain.');
    const seen = async () => seenAs(await stat(path));
    expect(words(store.known(path, await seen())!)).toBe('Rain.');
    expect(store.isBlank(path)).toBe(true);
    await store.save(number, all(film('More rain.')), false);
    // Only the safety copy has that so far.
    expect(words(store.known(path, await seen())!)).toBe('Rain.');
    expect(store.describe(number)).toMatchObject({ id: 'film1', revision: 'More rain.', size: (await stat(path)).size });
    expect(store.isBlank(path)).toBe(false);
    await writeFile(path, file('By hand, and longer.'));
    expect(store.known(path, await seen())).toBeNull();
  });

  test('can go to Backups while old ones are being cleared, and keeps its pictures', async () => {
    const pictures = (name: string) => ({ [`pictures/${name}.png`]: new Uint8Array(5000).fill(7) });
    const added = ['One.', 'Two.', 'Three.'].map((text) => store.keep(text.slice(0, -1), text, packFilm({ ...film(text), ...pictures(text) })));
    await Promise.all([...added, store.backups.clearPictures(), store.backups.clearPictures()]);
    for (const { key, projectName } of await store.backups.list()) {
      expect((await store.backups.read(key)).parts).toHaveProperty([`pictures/${projectName}.png`]);
    }
  });
});

describe('after a crash', () => {
  test('the quick safety copy has the latest words, and goes back into the film’s own file', async () => {
    const { number, path } = await make('First.');
    // Between full saves, only the safety copy is written.
    expect(await store.save(number, all(film('Second.')), false)).toMatchObject({ kind: 'kept' });
    expect(await store.save(number, all(film('Third.')), false)).toMatchObject({ kind: 'kept' });
    expect(await wordsIn(path)).toBe('First.');

    const afterCrash = newStore();
    const copies = await afterCrash.recovery.list();
    expect(copies).toHaveLength(1);
    const opened = await afterCrash.recover(copies[0]!.key, projects, nowhere);
    expect(words(opened.parts)).toBe('Third.');
    expect(afterCrash.pathOf(opened.film)).toBe(path);
    expect(await afterCrash.save(opened.film, all(film('Third.')))).toMatchObject({ kind: 'saved', changedElsewhere: false });
    expect(await wordsIn(path)).toBe('Third.');
    expect(await afterCrash.recovery.list()).toEqual([]);
  });

  test('a newer version of the file is backed up before the safety copy replaces it', async () => {
    const { number, path } = await make('First.');
    await store.save(number, all(film('Mine.')), false);
    await writeFile(path, packFilm(film('From another computer.')));
    const afterCrash = newStore();
    const [copy] = await afterCrash.recovery.list();
    const opened = await afterCrash.recover(copy!.key, projects, nowhere);
    expect(await afterCrash.save(opened.film, all(film('Mine.')))).toMatchObject({ kind: 'saved', changedElsewhere: true });
    const [newest] = await afterCrash.backups.list();
    expect(words((await afterCrash.backups.read(newest!.key)).parts)).toBe('From another computer.');
  });

  /** What 0.2 left behind when it stopped: a plain copy, with nothing to say which file it came from. */
  const leftBy02 = async (name: string) => {
    await store.recovery.addFile('film00000002', name, await readFile('tests/files/made-in-0.2.scripter'));
    return (await store.recovery.list())[0]!.key;
  };

  test('a film that never had a file gets one, and its safety copy stays until it’s been saved', async () => {
    await make('Another film.', 'Untitled');
    const opened = await store.recover(await leftBy02('Untitled'), projects, nowhere);
    const path = join(projects, 'Untitled 2.scripter');
    expect(opened.name).toBe('Untitled 2');
    expect(store.pathOf(opened.film)).toBe(path);
    expect(await wordsIn(path)).toBe(words(opened.parts));
    expect(await store.recovery.list()).toHaveLength(1);
    expect(await store.save(opened.film, all(opened.parts))).toMatchObject({ kind: 'saved', changedElsewhere: false });
    expect(await store.recovery.list()).toEqual([]);
  });

  test('a film whose file is somewhere else goes back into that one, with what was in it backed up', async () => {
    const path = join(folder, 'Desktop.scripter');
    await writeFile(path, packFilm(film('Older.')));
    const opened = await store.recover(await leftBy02('Desktop'), projects, (id) => (id === 'film00000002' ? path : null));
    expect(store.pathOf(opened.film)).toBe(path);
    expect(await store.save(opened.film, all(opened.parts))).toMatchObject({ kind: 'saved' });
    expect(await wordsIn(path)).toBe(words(opened.parts));
    const [newest] = await store.backups.list();
    expect(words((await store.backups.read(newest!.key)).parts)).toBe('Older.');
    // If that file's gone since, it's as if it never had one.
    await rm(path);
    const again = await store.recover(await leftBy02('Desktop'), projects, () => path);
    expect(store.pathOf(again.film)).toBe(join(projects, 'Desktop.scripter'));
  });

  test('a film that can’t have a file yet is still kept safe', async () => {
    const key = await leftBy02('Untitled');
    await writeFile(projects, 'a file, not a folder');
    const opened = await store.recover(key, projects, nowhere);
    expect(store.pathOf(opened.film)).toBeNull();
    expect(await recovered(store)).toEqual([words(opened.parts)]);
  });
});

describe('tidying backups', () => {
  const hour = 3600e3;
  const copy = (projectId: string, hoursAgo: number): CopyInfo => ({
    key: `${projectId} ${hoursAgo}`, projectId, projectName: '', savedAt: 1e12 - hoursAgo * hour, size: 10,
  });
  test('keeps recent copies, then one a day', () => {
    const copies = Array.from({ length: 24 * 10 }, (_, i) => copy('a', i));
    const kept = copies.length - copiesToRemove(copies, { ...limits, bytes: 1e9 }).length;
    expect(kept).toBeGreaterThanOrEqual(30 + 8);
    expect(kept).toBeLessThanOrEqual(30 + 10);
  });
  test('stays under the limit, but never removes the only copy of a project', () => {
    const copies = [copy('a', 1), copy('a', 2), copy('a', 3), copy('b', 500)];
    expect(copiesToRemove(copies, { ...limits, bytes: 25 }).map(({ key }) => key)).toEqual(['a 3', 'a 2']);
    expect(copiesToRemove(copies, { ...limits, bytes: 0 })).not.toContainEqual(copies[3]);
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

test('settings changed in a row are written together, and nothing’s missed', async () => {
  const path = join(folder, 'settings.json');
  const preferences = new PreferenceFile(path);
  const first = preferences.change({ zoom: 1.1 });
  expect(preferences.change({ zoom: 1.25 })).toBe(first);
  expect(preferences.change({ darkPage: true })).toBe(first);
  // By now it's being written, so this one's written after it.
  await new Promise(setImmediate);
  expect(preferences.change({ theme: 'light' })).not.toBe(first);
  await preferences.finish();
  expect(new PreferenceFile(path).current).toEqual({ ...defaultPreferences, zoom: 1.25, darkPage: true, theme: 'light' });
});
