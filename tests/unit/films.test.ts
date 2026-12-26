import { cp, mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { FilmStore } from '../../src/main/storage/film-store';
import { folderText, seenAs, Shelf } from '../../src/main/storage/shelf';
import { formatDeadline, formatWhen } from '../../src/renderer/components/format';
import { emptyDetails, type FilmDetails } from '../../src/shared/film/details';
import { packFilm, unpackFilm } from '../../src/shared/film/file';
import { type FilmIndex, filmWith, hasAnything, newFilm, newScriptEntry, readIndex, type ScriptEntry } from '../../src/shared/film/film';
import { newItem } from '../../src/shared/film/items';
import { titleFor } from '../../src/shared/film/names';
import type { Parts } from '../../src/shared/film/parts';
import { blankPerson, blankPlace } from '../../src/shared/film/people';
import { byAge, draftsOf, lastDraft, sightGroups, sightName, sightOf } from '../../src/shared/film/sights';
import { type FilmSummary, pinnedFirst, sortFilms, summaryOf } from '../../src/shared/film/summary';
import { emptySceneInfo, newLine, newScript, type Revision, schema, type ScriptSettings, settingsOf } from '../../src/shared/script/schema';
import { script } from '../helpers/script';

const revision = (id: string, name: string): Revision => ({ id, name, date: '1 March 2026', colour: 'blue' });
const entry = (name: string, change: Partial<ScriptEntry> = {}): ScriptEntry => ({ ...newScriptEntry(name, name), ...change });
const index = (change: Partial<FilmIndex>): FilmIndex => ({ ...newFilm(), ...change });

describe('a film that’s only just been made', () => {
  test('has nothing in it, however it’s set up', () => {
    expect(hasAnything(newScript())).toBe(false);
    expect(hasAnything(newScript({ paper: 'letter', header: 'Uni', itemCategories: [], frameShape: '4:3' }))).toBe(false);
  });

  // It's thrown away if it's closed like that, so anything at all has to count.
  const { shotList, boards, details, titlePage } = settingsOf(newScript());
  const board = boards[0]!;
  const things: [string, Partial<ScriptSettings>][] = [
    ['a prop', { items: [newItem('umbrella', 'props')] }],
    ['a character', { people: [{ ...blankPerson('EDIE'), isAdded: true }] }],
    ['a box for characters', { personFields: [{ id: 'song', name: 'Song' }] }],
    ['a relationship', { relationships: [{ id: 'a', from: 'EDIE', to: 'TOM', label: '' }] }],
    ['a location', { places: [{ ...blankPlace('HARBOUR'), notes: 'Windy' }] }],
    ['a shot', { shotList: { ...shotList, rows: [{ id: 'a', isOwn: true, edits: {}, seen: '', isDone: false, number: '' }] } }],
    ['an idea on a board', { boards: [{ ...board, nodes: [{ id: 'a', kind: 'idea', x: 0, y: 0, text: '', link: null, colour: null, image: '' }] }] }],
    ['another board', { boards: [board, { ...board, id: 'b' }] }],
    ['a logline', { details: { ...details, logline: 'A boat goes missing.' } }],
    ['a title', { titlePage: { ...titlePage, title: 'The Boat' } }],
    ['a revision', { revisions: [revision('a', 'Blue')] }],
  ];
  test.each(things)('has something in it with just %s', (_name, settings) => {
    expect(hasAnything(newScript(settings))).toBe(true);
  });

  test('has something in it with just a word, or a synopsis for a scene that isn’t named yet', () => {
    expect(hasAnything(script([['action', 'Rain.']]))).toBe(true);
    expect(hasAnything(schema.nodes.doc.create(null, [newLine('scene', '', { scene: { ...emptySceneInfo, synopsis: 'It rains.' } })]))).toBe(true);
  });
});

describe('the films on the first screen', () => {
  const film = (name: string, change: Partial<FilmSummary> = {}) => ({
    name, id: name, title: name, scripts: [{ id: 'a', name: 'Script 1', pages: 1, editedAt: 0, isPinned: false }], open: 'a',
    createdAt: 0, editedAt: 0, logline: '', genre: '', status: '', deadline: '', picture: null, ...change,
  });
  const pages = (count: number) => [{ id: 'a', name: 'Script 1', pages: count, editedAt: 0, isPinned: false }];
  const films = [
    film('Ten', { editedAt: 3, createdAt: 1, scripts: pages(2), deadline: '2027-01-02' }),
    film('apple 10', { editedAt: 1, createdAt: 3, scripts: pages(9), genre: 'Horror' }),
    film('Apple 9', { editedAt: 2, createdAt: 2, scripts: pages(4), deadline: '2026-12-30', logline: 'A horror of a holiday.' }),
  ];
  const names = (list: { name: string }[]) => list.map(({ name }) => name);

  test('can be sorted', () => {
    expect(names(sortFilms(films, '', 'edited'))).toEqual(['Ten', 'Apple 9', 'apple 10']);
    expect(names(sortFilms(films, '', 'name'))).toEqual(['Apple 9', 'apple 10', 'Ten']);
    expect(names(sortFilms(films, '', 'pages'))).toEqual(['apple 10', 'Apple 9', 'Ten']);
    expect(names(sortFilms(films, '', 'created'))).toEqual(['apple 10', 'Apple 9', 'Ten']);
    // The soonest is first, and one without a deadline is last.
    expect(names(sortFilms(films, '', 'deadline'))).toEqual(['Apple 9', 'Ten', 'apple 10']);
  });

  test('can be searched by name, genre, logline, status or a script’s name', () => {
    expect(names(sortFilms(films, ' HORROR ', 'name'))).toEqual(['Apple 9', 'apple 10']);
    expect(names(sortFilms(films, 'apple holiday', 'name'))).toEqual(['Apple 9']);
    expect(names(sortFilms(films, 'script 1', 'name'))).toHaveLength(3);
    expect(sortFilms(films, 'banana', 'name')).toEqual([]);
  });

  test('say how long they are, even one from before pages were kept', () => {
    const long = script([['action', 'Rain. '.repeat(900)]]);
    expect(summaryOf(filmWith(long)).scripts[0]!.pages).toBeGreaterThan(1);
    const kept = entry('Script 1', { pages: 42 });
    expect(summaryOf(filmWith(long, { ...newFilm(kept) })).scripts[0]!.pages).toBe(42);
  });

  test('keep a title a file couldn’t have, until the file is renamed by hand', () => {
    expect(titleFor('Who’s There?', 'Who’s There')).toBe('Who’s There?');
    expect(titleFor('Who’s There?', 'Knock Knock')).toBe('Knock Knock');
    expect(titleFor('', 'Attic')).toBe('Attic');
  });

  test('say when they were edited and when they’re due in plain words', () => {
    const now = new Date(2026, 2, 3, 15, 0);
    expect(formatWhen(new Date(2026, 2, 3, 9, 30).getTime(), now)).toBe('Today at 9:30 am');
    expect(formatWhen(new Date(2026, 2, 2, 23, 59).getTime(), now)).toBe('Yesterday');
    expect(formatWhen(new Date(2026, 1, 1).getTime(), now)).toBe('1 Feb');
    expect(formatWhen(new Date(2025, 11, 31).getTime(), now)).toBe('31 Dec 2025');
    expect(formatDeadline('2026-03-03', now)).toBe('Due 3 Mar');
    expect(formatDeadline('2026-03-02', now)).toBe('Was due 2 Mar');
    expect(formatDeadline('2027-01-05', now)).toBe('Due 5 Jan 2027');
    expect(formatDeadline('', now)).toBeNull();
  });
});

describe('a film with several scripts', () => {
  test('has its pinned ones first, and keeps the rest in order', () => {
    const scripts = [entry('One'), entry('Two', { isPinned: true }), entry('Three'), entry('Four', { isPinned: true })];
    expect(pinnedFirst(scripts).map(({ name }) => name)).toEqual(['Two', 'Four', 'One', 'Three']);
  });

  test('lists every draft, newest first, and which ones have a copy to read', () => {
    const plain = entry('Pilot');
    expect(draftsOf({ versions: [] }, plain)).toEqual([]);

    const revised = entry('Pilot', { revisions: [revision('r1', 'Blue Revision'), revision('r2', 'Pink Revision')] });
    const versions = [
      { id: 'v0', script: 'Pilot', revision: null, savedAt: 1 },
      { id: 'other', script: 'Another', revision: 'r1', savedAt: 2 },
    ];
    const drafts = draftsOf({ versions }, revised);
    expect(drafts.map((draft) => [draft.revision?.name ?? null, sightOf(draft)])).toEqual([
      ['Pink Revision', { kind: 'script', id: 'Pilot' }],
      // Started before Scripter kept a copy.
      ['Blue Revision', null],
      [null, { kind: 'version', id: 'v0' }],
    ]);
  });

  test('knows which of two drafts came first', () => {
    const film = index({
      open: 'Pilot',
      scripts: [entry('Pilot', { revisions: [revision('r1', 'Blue Revision'), revision('r2', 'Pink Revision')] }), entry('Short')],
      versions: [{ id: 'v0', script: 'Pilot', revision: null, savedAt: 1 }, { id: 'v1', script: 'Pilot', revision: 'r1', savedAt: 5 }],
      references: ['Kettle GOLD', 'kettle-blue-2', 'Kettle notes'].map((name) => ({ kind: 'pdf', id: name, name, addedAt: 1 })),
    });
    const now = { kind: 'script', id: 'Pilot' } as const;
    const version = (id: string) => ({ kind: 'version', id }) as const;
    const reference = (id: string) => ({ kind: 'reference', id }) as const;
    expect(byAge(film, now, version('v1'))).toEqual([version('v1'), now]);
    expect(byAge(film, version('v0'), version('v1'))).toEqual([version('v0'), version('v1')]);
    expect(byAge(film, now, { kind: 'script', id: 'Short' })).toEqual([{ kind: 'script', id: 'Short' }, now]);
    // The usual order of paper colours is blue first, and gold a good while later.
    expect(byAge(film, reference('Kettle GOLD'), reference('kettle-blue-2'))).toEqual([reference('kettle-blue-2'), reference('Kettle GOLD')]);
    expect(byAge(film, now, reference('Kettle GOLD'))).toEqual([reference('Kettle GOLD'), now]);
    // Nothing to go by, so they stay as you put them.
    const elsewhere = { kind: 'other', film: 'a', id: 'b' } as const;
    expect(byAge(film, reference('Kettle notes'), elsewhere)).toEqual([reference('Kettle notes'), elsewhere]);
    expect(byAge(film, elsewhere, reference('Kettle notes'))).toEqual([elsewhere, reference('Kettle notes')]);

    // It's compared with the last draft that was kept, unless there isn't one.
    expect(lastDraft(film, 'Pilot')).toEqual(version('v1'));
    expect(lastDraft({ ...film, versions: film.versions.slice(0, 1) }, 'Pilot')).toEqual(version('v0'));
    expect(lastDraft(film, 'Short')).toBeNull();
    expect(sightName(sightGroups(film, []), version('v1'))).toBe('Pilot: Blue Revision');
    expect(sightName(sightGroups(film, []), version('gone'))).toBe('');
  });

  test('offers everything there is to read beside it, sorted into groups', () => {
    const film = index({
      id: 'mine',
      scripts: [entry('Pilot', { revisions: [revision('r1', 'Blue Revision')] }), entry('Short', { isPinned: true })],
      versions: [{ id: 'v0', script: 'Pilot', revision: null, savedAt: 1 }],
      references: [{ kind: 'script', id: 'ref', name: 'A Classic', addedAt: 1 }],
    });
    const others = [
      { id: 'mine', name: 'Mine', scripts: [{ id: 'x', name: 'Not this one' }] },
      { id: 'boat', name: 'Boat', scripts: [{ id: 'b', name: 'Script 1' }] },
      { id: 'car', name: 'Car', scripts: [{ id: 'c', name: 'Long' }, { id: 'd', name: 'Short' }] },
    ];
    expect(sightGroups(film, others).map(({ name, choices }) => [name, choices.map((choice) => choice.name)])).toEqual([
      ['Scripts', ['Short', 'Pilot (Blue Revision, now)']],
      ['Older drafts', ['Pilot: First Draft']],
      ['Reference scripts', ['A Classic']],
      ['Other films', ['Boat', 'Car: Long', 'Car: Short']],
    ]);
    expect(sightGroups(index({ scripts: [entry('Pilot')] }), []).map(({ name }) => name)).toEqual(['Scripts']);
  });
});

describe('finding films on the disk', () => {
  let folder: string;
  let projects: string;
  let shelf: Shelf;
  let store: FilmStore;
  const cache = () => join(folder, 'app', 'films.json');
  const film = (title: string, details: Partial<FilmDetails> = {}, pictures: Parts = {}): Uint8Array =>
    packFilm({
      ...filmWith(script([['action', 'Rain.']], { details: { ...emptyDetails, ...details } }), { ...newFilm(), title }),
      ...pictures,
    });
  const list = async (opened: string[] = []) => {
    const { films, problems } = await shelf.list(projects, opened);
    return { names: films.map(({ path }) => path.slice(folder.length + 1).replaceAll('\\', '/')).sort(), films, problems };
  };

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'scripter-'));
    projects = join(folder, 'Projects');
    await mkdir(join(projects, 'Uni', 'First year'), { recursive: true });
    await mkdir(join(folder, 'app'), { recursive: true });
    shelf = new Shelf(cache());
    store = new FilmStore(join(folder, 'app'), () => ({ total: 1e9, newest: 5, days: 30 }) as never);
  });
  afterEach(() => rm(folder, { recursive: true, force: true }));

  test('looks in the folder, the folders inside it, and wherever else you’ve opened one', async () => {
    await writeFile(join(projects, 'Boat.scripter'), film('Boat'));
    await writeFile(join(projects, 'Uni', 'First year', 'Kettle.scripter'), film('Kettle'));
    await writeFile(join(projects, 'notes.txt'), 'Not a film');
    await mkdir(join(folder, 'Desktop'));
    const elsewhere = join(folder, 'Desktop', 'Attic.scripter');
    await writeFile(elsewhere, film('Attic'));
    expect((await list([elsewhere])).names).toEqual([
      'Desktop/Attic.scripter', 'Projects/Boat.scripter', 'Projects/Uni/First year/Kettle.scripter',
    ]);
    // It's still there next time, without being told about it again.
    shelf = new Shelf(cache());
    expect((await list()).names).toHaveLength(3);
    expect(folderText(join(projects, 'Boat.scripter'), projects)).toBeNull();
    expect(folderText(join(projects, 'Uni', 'Kettle.scripter'), projects)).toBe('Uni');
    expect(folderText(elsewhere, projects)).toBe('Desktop');
  });

  test('shows a film’s picture and details, and notices when it changes, moves or goes', async () => {
    const path = join(projects, 'Boat.scripter');
    const picture = new Uint8Array([1, 2, 3]);
    await writeFile(path, film('Boat', { genre: 'Drama', smallPicture: 'pictures/a.png' }, { 'pictures/a.png': picture }));
    const [first] = (await list()).films;
    expect(first!.summary).toMatchObject({ title: 'Boat', genre: 'Drama' });
    expect([...first!.picture!]).toEqual([1, 2, 3]);
    expect(shelf.pathFor(first!.key)).toBe(path);
    expect(shelf.pathOfFilm(first!.summary.id)).toBe(path);

    await writeFile(path, film('Boat', { genre: 'Comedy' }));
    expect((await list()).films[0]!.summary.genre).toBe('Comedy');
    await rename(path, join(projects, 'Ship.scripter'));
    expect((await list()).names).toEqual(['Projects/Ship.scripter']);
    await rm(join(projects, 'Ship.scripter'));
    expect((await list()).names).toEqual([]);
  });

  test('remembers the films on a drive that’s been unplugged, and forgets ones that are gone', async () => {
    const drive = join(folder, 'SSD');
    await mkdir(drive);
    const paths = ['Attic', 'Kettle'].map((name) => join(drive, `${name}.scripter`));
    for (const path of paths) await writeFile(path, film('Film'));
    await list(paths);
    await rename(drive, join(folder, 'Unplugged'));
    const { films, away } = await shelf.list(projects, []);
    expect([films, away.map(({ path }) => path).sort()]).toEqual([[], paths]);
    await rename(join(folder, 'Unplugged'), drive);
    await rm(paths[0]!);
    expect(await shelf.list(projects, [])).toMatchObject({ films: [{ path: paths[1] }], away: [] });
  });

  test('doesn’t read a file again when what’s in it is known', async () => {
    const path = join(projects, 'Boat.scripter');
    await writeFile(path, film('Boat'));
    const now = seenAs(await stat(path));
    const parts = unpackFilm(film('Ship'));
    const { films } = await shelf.list(projects, [], (one, seen) => (one === path && seen === now ? parts : null));
    expect(films[0]!.summary).toMatchObject({ title: 'Ship', revision: readIndex(parts).revision });
  });

  test('says which files it couldn’t read, and lists the rest', async () => {
    await writeFile(join(projects, 'Broken.scripter'), 'half a file');
    await writeFile(join(projects, 'Boat.scripter'), film('Boat'));
    const { names, problems } = await list();
    expect(names).toEqual(['Projects/Boat.scripter']);
    expect(problems).toMatchObject([{ path: join(projects, 'Broken.scripter') }]);
    expect(problems[0]!.message).not.toBe('');
  });

  test('lists films from 0.1 and 0.2, and never changes their files', async () => {
    for (const version of ['0.1', '0.2']) {
      await cp(`tests/files/made-in-${version}.scripter`, join(projects, `Boat ${version}.scripter`));
    }
    const { films } = await list();
    expect(films.map(({ summary }) => summary.scripts.map(({ name, pages }) => [name, pages > 0]))).toEqual([
      [['Script 1', true]], [['Script 1', true]],
    ]);
    for (const version of ['0.1', '0.2']) {
      const [before, now] = await Promise.all([
        readFile(`tests/files/made-in-${version}.scripter`), readFile(join(projects, `Boat ${version}.scripter`)),
      ]);
      expect(now.equals(before)).toBe(true);
    }
  });

  test('renames one that isn’t open, with its title just as you typed it', async () => {
    const path = join(projects, 'Boat.scripter');
    await writeFile(path, film('Boat'));
    const renamed = await store.renameClosed(path, 'Who’s There?');
    expect(renamed).toBe(join(projects, 'Who’s There.scripter'));
    expect(readIndex(unpackFilm(await readFile(renamed))).title).toBe('Who’s There?');
    // Nothing is ever replaced by a rename.
    await writeFile(path, film('Another'));
    await expect(store.renameClosed(path, 'Who’s There')).rejects.toThrow('already');
    expect(await readdir(projects)).toEqual(expect.arrayContaining(['Boat.scripter', 'Who’s There.scripter']));
  });

  test('makes a copy that’s a film of its own', async () => {
    const path = join(projects, 'Boat.scripter');
    await writeFile(path, film('Boat'));
    const { mtimeMs } = await stat(path);
    const copies = [await store.duplicate(path), await store.duplicate(path)];
    expect(copies.map((copy) => copy.slice(projects.length + 1))).toEqual(['Boat copy.scripter', 'Boat copy 2.scripter']);
    const ids = await Promise.all([path, ...copies].map(async (one) => readIndex(unpackFilm(await readFile(one))).id));
    expect(new Set(ids).size).toBe(3);
    expect((await stat(path)).mtimeMs).toBe(mtimeMs);
  });
});
