import { copyFile, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { FilmStore } from '../../src/main/storage/film-store';
import { filmFiles } from '../../src/main/storage/films-here';
import { PreferenceFile } from '../../src/main/storage/preferences';
import { Shelf } from '../../src/main/storage/shelf';
import { type FilmFiles, UpdateBackups } from '../../src/main/storage/update-backups';
import { WritingFile } from '../../src/main/storage/writing';
import { backupLimits } from '../../src/shared/film/backups';
import type { BringBackAnswer } from '../../src/shared/updates/state';
import { filmFile, wordsIn } from '../helpers/computer';

let folder: string;
let projects: string;
let bin: string[];
let recent: string[];
let preferences: PreferenceFile;
let writing: WritingFile;
let store: FilmStore;
let films: FilmFiles;
let backups: UpdateBackups;
const noSettings = {
  read: async () => null, write: async () => preferences.current, readWriting: () => null, bringBackWriting: async () => {},
};

const placeOf = (name: string) => join(projects, `${name}.scripter`);
const words = async (name: string) => wordsIn(await readFile(placeOf(name)));
const put = (name: string, id: string, words: string, revision: string) => writeFile(placeOf(name), filmFile(id, words, revision));
const names = async () => (await readdir(projects)).filter((name) => name.endsWith('.scripter')).map((name) => name.slice(0, -9)).sort();
const done = (answer: BringBackAnswer) => {
  if (answer.kind !== 'done') throw new Error(answer.message);
  return { ...answer, films: answer.films.sort() };
};
const nowOf = async (key: string) => Object.fromEntries((await backups.lookIn(key)).map(({ name, now }) => [name, now]));
const everyFilm = async (key: string) => (await backups.lookIn(key)).map(({ file }) => file);

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'scripter-'));
  projects = join(folder, 'Projects');
  const data = join(folder, 'app');
  await mkdir(projects);
  await mkdir(data);
  bin = [];
  recent = [];
  await writeFile(join(data, 'settings.json'), JSON.stringify({ theme: 'light', recent: [] }));
  preferences = new PreferenceFile(join(data, 'settings.json'));
  writing = new WritingFile(join(data, 'writing.json'));
  store = new FilmStore(data, () => backupLimits(preferences.current));
  films = filmFiles({
    store,
    shelf: new Shelf(join(data, 'films.json')),
    places: () => ({ folder: projects, others: recent }),
    bin: async (path) => {
      bin.push(wordsIn(await readFile(path)));
      await rm(path);
    },
    onMove: async () => {},
  });
  backups = new UpdateBackups(join(data, 'Before Updates'), films, {
    read: () => readFile(preferences.path, 'utf8'),
    write: (text) => preferences.restore(text),
    readWriting: () => writing.text,
    bringBackWriting: (text) => writing.bringBack(text),
  });
  await put('Boat', 'boat', 'A paper boat.', 'b1');
  await put('Kettle', 'kettle', 'It boils.', 'k1');
});
afterEach(() => rm(folder, { recursive: true, force: true }));

test('copies every film and your settings into an ordinary folder', async () => {
  await mkdir(join(folder, 'Desktop'));
  const elsewhere = join(folder, 'Desktop', 'Boat.scripter');
  await writeFile(elsewhere, filmFile('other', 'Another boat.', 'o1'));
  recent = [elsewhere];
  const before = await readFile(placeOf('Boat'));
  const set = await backups.make('0.3.0', '0.3.1');
  expect(set).toMatchObject({ version: '0.3.0', before: '0.3.1', films: 3, hasSettings: true, missed: [] });
  expect(await backups.list()).toEqual([set]);

  const place = (await backups.pathOf(set.key))!;
  expect(set.key).toMatch(/^\d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d before 0\.3\.1$/);
  expect((await readdir(join(place, 'Films'))).sort()).toEqual(['Boat 2.scripter', 'Boat.scripter', 'Kettle.scripter']);
  expect(JSON.parse(await readFile(join(place, 'settings.json'), 'utf8'))).toMatchObject({ theme: 'light' });
  // Not a letter of the films themselves has changed, and each copy is the whole file.
  expect(await readFile(placeOf('Boat'))).toEqual(before);
  const copies = await Promise.all(['Boat', 'Boat 2'].map((name) => readFile(join(place, 'Films', `${name}.scripter`))));
  expect(copies.map(wordsIn).sort()).toEqual(['A paper boat.', 'Another boat.']);
  expect(await nowOf(set.key)).toEqual({ Boat: 'same', 'Boat 2': 'same', Kettle: 'same' });
});

test('copies films from older versions just as they are', async () => {
  for (const version of ['0.1', '0.2']) await copyFile(`tests/files/made-in-${version}.scripter`, placeOf(`Made in ${version}`));
  const { key, films, missed } = await backups.make('0.2.1', '0.3.0');
  expect({ films, missed }).toEqual({ films: 4, missed: [] });
  for (const version of ['0.1', '0.2']) {
    const copy = await readFile(join(backups.folder, key, 'Films', `Made in ${version}.scripter`));
    expect(copy).toEqual(await readFile(`tests/files/made-in-${version}.scripter`));
  }
  expect(await nowOf(key)).toMatchObject({ 'Made in 0.1': 'same', 'Made in 0.2': 'same' });
});

test('brings back only what you choose, and undoes it', async () => {
  await put('Lamp', 'lamp', 'It hums.', 'l1');
  const { key } = await backups.make('0.3.0', '0.3.1');
  await put('Boat', 'boat', 'Oh no.', 'b2');
  await writeFile(placeOf('Kettle'), 'This was a film.');
  await rm(placeOf('Lamp'));
  await put('New', 'new', 'Made since.', 'n1');
  await preferences.change({ theme: 'dark' });
  expect(await nowOf(key)).toEqual({ Boat: 'changed', Kettle: 'damaged', Lamp: 'gone' });

  const answer = done(await backups.bringBack(key, { films: ['Kettle.scripter', 'Lamp.scripter'], settings: false }, '0.3.1'));
  expect(answer).toMatchObject({ films: ['Kettle', 'Lamp'], missed: [], settings: null });
  expect(await words('Kettle')).toBe('It boils.');
  expect(await words('Lamp')).toBe('It hums.');
  // What you didn't choose stays, and so does anything you've made since.
  expect(await words('Boat')).toBe('Oh no.');
  expect(await words('New')).toBe('Made since.');
  expect(preferences.current.theme).toBe('dark');

  const undone = done(await backups.undo(answer.undo!));
  expect(undone.missed).toEqual([]);
  expect(await readFile(placeOf('Kettle'), 'utf8')).toBe('This was a film.');
  expect(await names()).toEqual(['Boat', 'Kettle', 'New']);
  // The one it had added goes to the Bin, so even that isn't lost.
  expect(bin).toEqual(['It hums.']);
});

test('brings back your settings, and undoes that too', async () => {
  const { key } = await backups.make('0.3.0', '0.3.1');
  await preferences.change({ theme: 'dark', textSize: 1.2 });
  const answer = done(await backups.bringBack(key, { films: [], settings: true }, '0.3.1'));
  expect(answer.settings).toMatchObject({ theme: 'light', textSize: 1 });
  expect(preferences.current.theme).toBe('light');
  expect(JSON.parse(await readFile(preferences.path, 'utf8'))).toMatchObject({ theme: 'light' });
  const undone = done(await backups.undo(answer.undo!));
  expect(undone.settings).toMatchObject({ theme: 'dark', textSize: 1.2 });
  expect(preferences.current.theme).toBe('dark');
});

test('what you’d written each day goes with your settings, and never takes anything away', async () => {
  const wrote = (words: number) => ({ boat: { words, pages: 0, minutes: 0 } });
  const nothingYet = await backups.make('0.2.0', '0.3.0');
  expect(await readdir(join(backups.folder, nothingYet.key))).not.toContain('writing.json');
  await writing.add({ '2026-12-24': wrote(300), '2026-12-25': wrote(40) });
  const { key } = await backups.make('0.3.0', '0.3.1');
  await writing.forget();
  await writing.add({ '2026-12-25': wrote(60) });
  // Only bringing back films leaves it alone.
  await rm(placeOf('Boat'));
  done(await backups.bringBack(key, { films: await everyFilm(key), settings: false }, '0.3.1'));
  expect(writing.days).toEqual({ '2026-12-25': wrote(60) });
  const { undo } = done(await backups.bringBack(key, { films: [], settings: true }, '0.3.1'));
  expect(writing.days).toEqual({ '2026-12-24': wrote(300), '2026-12-25': wrote(60) });
  done(await backups.undo(undo!));
  expect(writing.days).toEqual({ '2026-12-24': wrote(300), '2026-12-25': wrote(60) });
});

test('finds a film you’ve renamed or moved since', async () => {
  const { key } = await backups.make('0.3.0', '0.3.1');
  await rename(placeOf('Boat'), placeOf('Ship'));
  expect(await nowOf(key)).toEqual({ Boat: 'same', Kettle: 'same' });
  await put('Ship', 'boat', 'A tin ship.', 'b2');
  expect(await nowOf(key)).toEqual({ Boat: 'changed', Kettle: 'same' });
  // It keeps the name it has now, rather than there being two of them.
  done(await backups.bringBack(key, { films: ['Boat.scripter'], settings: false }, '0.3.1'));
  expect(await names()).toEqual(['Kettle', 'Ship']);
  expect(await words('Ship')).toBe('A paper boat.');
});

test('never puts a film over a different one that has its name now', async () => {
  const { key } = await backups.make('0.3.0', '0.3.1');
  await rm(placeOf('Boat'));
  await put('Boat', 'raft', 'A raft.', 'r1');
  expect((await nowOf(key)).Boat).toBe('gone');
  done(await backups.bringBack(key, { films: ['Boat.scripter'], settings: false }, '0.3.1'));
  expect(await words('Boat')).toBe('A raft.');
  expect(await words('Boat 2')).toBe('A paper boat.');
});

test('where you’d got to in a film doesn’t count as a change', async () => {
  const { key } = await backups.make('0.3.0', '0.3.1');
  await writeFile(placeOf('Boat'), filmFile('boat', 'A paper boat.', 'b1', 99));
  expect(await nowOf(key)).toEqual({ Boat: 'same', Kettle: 'same' });
  const answer = done(await backups.bringBack(key, { films: await everyFilm(key), settings: false }, '0.3.1'));
  // There was nothing to change, so there's nothing to undo.
  expect(answer).toMatchObject({ films: ['Boat', 'Kettle'], undo: null });
});

test('copies what it can, and says what it couldn’t', async () => {
  const stubborn: FilmFiles = {
    ...films,
    copy: async (path, to) => {
      if (path === placeOf('Kettle')) throw Object.assign(new Error('Busy'), { code: 'EBUSY' });
      await films.copy(path, to);
    },
  };
  const careful = new UpdateBackups(backups.folder, stubborn, noSettings);
  const set = await careful.make('0.3.0', '0.3.1');
  expect(set).toMatchObject({ films: 1, missed: ['Kettle'], hasSettings: false });

  // One that can't be kept first is left alone.
  await put('Kettle', 'kettle', 'It’s cold.', 'k2');
  const whole = await backups.make('0.3.0', '0.3.1');
  await put('Kettle', 'kettle', 'It’s colder.', 'k3');
  const answer = done(await careful.bringBack(whole.key, { films: ['Kettle.scripter'], settings: false }, '0.3.1'));
  expect(answer).toMatchObject({ films: [], missed: ['Kettle'] });
  expect(await words('Kettle')).toBe('It’s colder.');
});

test('is all there or not there at all when the disk is full', async () => {
  const full: FilmFiles = { ...films, copy: () => Promise.reject(Object.assign(new Error('Full'), { code: 'ENOSPC' })) };
  const unlucky = new UpdateBackups(backups.folder, full, noSettings);
  await expect(unlucky.make('0.3.0', '0.3.1')).rejects.toThrow('Full');
  expect(await readdir(backups.folder)).toEqual([]);
  // One that stopped partway, such as in a power cut, is cleared away before the next.
  await mkdir(join(backups.folder, '2026-01-01 09.00.00 before 0.3.1.part', 'Films'), { recursive: true });
  expect(await backups.list()).toEqual([]);
  const { key } = await backups.make('0.3.0', '0.3.1');
  expect(await readdir(backups.folder)).toEqual([key]);
});

test('only ever looks in its own folder', async () => {
  await backups.make('0.3.0', '0.3.1');
  for (const odd of ['../..', '..', '.', '', '../app', 'nothing here']) {
    expect(await backups.pathOf(odd)).toBeNull();
    await expect(backups.lookIn(odd)).rejects.toThrow();
    expect(await backups.bringBack(odd, { films: [], settings: true }, '0.3.1')).toMatchObject({ kind: 'problem' });
    await expect(backups.remove(odd)).rejects.toThrow();
  }
  // Something else in there is left alone.
  await writeFile(join(backups.folder, 'notes.txt'), 'Mine');
  expect(await backups.list()).toHaveLength(1);
});

test('keeps the last few', async () => {
  const keys: string[] = [];
  for (const version of ['0.3.1', '0.3.2', '0.3.3', '0.3.4']) keys.push((await backups.make('0.3.0', version)).key);
  expect((await backups.list()).map(({ key }) => key).sort()).toEqual(keys.slice(1).sort());
});
