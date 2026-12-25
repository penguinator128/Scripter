import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { DriveMemoryFile } from '../../src/main/storage/drive-memory';
import { FilmStore } from '../../src/main/storage/film-store';
import { filmsHere } from '../../src/main/storage/films-here';
import { Shelf } from '../../src/main/storage/shelf';
import { GoogleDrive } from '../../src/shared/drive/google-drive';
import { DriveSync } from '../../src/shared/drive/sync';
import { backupLimits } from '../../src/shared/film/backups';
import { unpackFilm } from '../../src/shared/film/file';
import type { FilmChange } from '../../src/shared/film/parts';
import { defaultPreferences } from '../../src/shared/preferences';
import { filmFile, wordsIn } from '../helpers/computer';
import { PretendGoogle } from '../helpers/google';

let folder: string;
let google: PretendGoogle;
const computers: Mac[] = [];

/** A computer with real files, the way the desktop app keeps them. */
class Mac {
  readonly projects: string;
  readonly bin: string[] = [];
  recent: string[] = [];
  store!: FilmStore;
  sync!: DriveSync;
  memory!: DriveMemoryFile;

  constructor(readonly name: string) {
    this.projects = join(folder, name, 'Projects');
    this.restart();
    computers.push(this);
  }

  /** Closes the app and opens it again. */
  restart(): void {
    const data = join(folder, this.name, 'app');
    this.store = new FilmStore(data, () => backupLimits(defaultPreferences));
    this.memory = new DriveMemoryFile(join(data, 'drive.json'));
    const token = google.token();
    this.sync = new DriveSync({
      drive: new GoogleDrive({ token: async () => token }, google.fetch, undefined, 1),
      films: filmsHere({
        store: this.store,
        shelf: new Shelf(join(data, 'films.json')),
        places: () => ({ folder: this.projects, others: this.recent }),
        bin: async (path) => {
          this.bin.push(wordsIn(await readFile(path)));
          await rm(path);
        },
        onMove: async (from, to) => {
          this.recent = this.recent.flatMap((one) => (one === from ? (to ?? []) : one));
        },
      }),
      memory: this.memory,
      device: this.name,
      keepsNew: () => true,
      onState: () => {},
    });
    this.sync.start();
  }

  async signIn(): Promise<this> {
    await mkdir(this.projects, { recursive: true });
    await this.sync.signedIn(google.account, () => {});
    await this.sync.sync();
    return this;
  }

  /** What's in each file in the projects folder. */
  async films(): Promise<Record<string, string>> {
    const names = (await readdir(this.projects)).filter((name) => name.endsWith('.scripter')).sort();
    return Object.fromEntries(await Promise.all(names.map(async (name) => [name.slice(0, -9), wordsIn(await readFile(join(this.projects, name)))])));
  }

  async backups(): Promise<string[]> {
    const copies = await this.store.backups.list();
    return copies.map(({ projectName }) => projectName);
  }

  status(name: string): string | undefined {
    return this.sync.state.films.find((film) => film.name === name)?.status;
  }

  path = (name: string) => join(this.projects, `${name}.scripter`);
  /** Its ID is its name in small letters. */
  write = (name: string, words: string, revision: string, id = name.toLowerCase()) =>
    writeFile(this.path(name), filmFile(id, words, revision, Date.now()));
}

const edit = (words: string, revision: string, id: string): FilmChange => {
  const parts = unpackFilm(filmFile(id, words, revision, Date.now()));
  return { parts, keep: Object.keys(parts) };
};

const sent = () => google.films.map(({ name }) => name);

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'scripter-'));
  google = new PretendGoogle();
});
afterEach(async () => {
  for (const { sync, memory } of computers.splice(0)) {
    // Waits for anything it's still doing, so its folder isn't taken away while it's writing in it.
    await sync.sync();
    sync.signOut();
    await memory.finish();
  }
  await rm(folder, { recursive: true, force: true });
});

describe('films in real folders', () => {
  test('go to another computer, and changes go both ways', async () => {
    const mac = new Mac('Mac');
    const pc = new Mac('PC');
    await mkdir(mac.projects, { recursive: true });
    await mac.write('Boat', 'Rain.', 'one');
    await mac.signIn();
    await pc.signIn();
    expect(await pc.films()).toEqual({ Boat: 'Rain.' });
    expect(pc.status('Boat')).toBe('synced');

    // Changed, then renamed, on the other one.
    await pc.write('Boat', 'More rain.', 'two');
    await pc.sync.sync();
    await rename(pc.path('Boat'), pc.path('Ship'));
    await pc.sync.sync();
    await mac.sync.sync();
    expect(await mac.films()).toEqual({ Ship: 'More rain.' });
    expect(await mac.backups()).toEqual(['Boat']);
  });

  test('carry on from the same place after the app’s been closed', async () => {
    const mac = new Mac('Mac');
    await mkdir(mac.projects, { recursive: true });
    await mac.write('Boat', 'Rain.', 'one');
    await mac.signIn();
    await mac.memory.finish();
    mac.restart();
    expect(mac.sync.state.account?.name).toBe('Robin Sample');
    google.asked = [];
    await mac.sync.sync();
    expect(mac.status('Boat')).toBe('synced');
    // There was nothing to send, or to read again.
    expect(new Set(google.asked)).toEqual(new Set(['GET /drive/v3/files']));
  });

  test('a film that’s open waits for you, then swaps in', async () => {
    const [mac, pc] = [new Mac('Mac'), new Mac('PC')];
    await mkdir(mac.projects, { recursive: true });
    await mac.write('Boat', 'Rain.', 'one');
    await mac.signIn();
    await pc.signIn();
    const { film } = await mac.store.open(mac.path('Boat'));
    await pc.write('Boat', 'More rain.', 'two');
    await pc.sync.sync();
    await mac.sync.sync();
    expect([mac.status('Boat'), await mac.films()]).toEqual(['newer', { Boat: 'Rain.' }]);

    const { key } = mac.sync.state.films[0]!;
    let now = 0;
    const isTaken = await mac.sync.take(key, async ({ bytes, version, name }) => {
      const opened = await mac.store.swap(film, version, bytes, name);
      now = opened?.film ?? 0;
      return opened && { key, name: opened.name };
    });
    expect([isTaken, await mac.films(), await mac.backups()]).toEqual([true, { Boat: 'More rain.' }, ['Boat']]);
    // And what's written next goes back up.
    await mac.store.save(now, edit('Even more rain.', 'three', 'boat'));
    await mac.sync.sync();
    await pc.sync.sync();
    expect(await pc.films()).toEqual({ Boat: 'Even more rain.' });
  });

  test('a new film with nothing written in it doesn’t go anywhere yet', async () => {
    const mac = await new Mac('Mac').signIn();
    const { film } = await mac.store.create(mac.projects, 'Untitled', unpackFilm(filmFile('new', '', 'one')), true);
    await mac.sync.sync();
    expect(google.films).toEqual([]);
    await mac.store.save(film, edit('Rain.', 'two', 'new'));
    await mac.sync.sync();
    expect(sent()).toEqual(['Untitled.scripter']);
  });

  test('films on an SSD stay just there, until you say so, and nothing happens to them while it’s unplugged', async () => {
    const drive = join(folder, 'SSD');
    const path = join(drive, 'Attic.scripter');
    await mkdir(drive);
    await writeFile(path, filmFile('attic', 'Dust.', 'one'));
    const mac = new Mac('Mac');
    mac.recent = [path];
    await mac.signIn();
    expect([mac.status('Attic'), google.films]).toEqual(['off', []]);
    await mac.sync.keep('attic', true);
    expect([mac.status('Attic'), sent()]).toEqual(['synced', ['Attic.scripter']]);

    await rename(drive, join(folder, 'Unplugged'));
    await mac.sync.sync();
    expect([mac.status('Attic'), google.films.length, await mac.films()]).toEqual(['away', 1, {}]);
  });

  test('nothing’s taken for deleted when the whole projects folder can’t be found', async () => {
    const mac = new Mac('Mac');
    await mkdir(mac.projects, { recursive: true });
    await mac.write('Boat', 'Rain.', 'one');
    await mac.signIn();
    await rename(join(folder, 'Mac'), join(folder, 'Unplugged'));
    await mac.sync.sync();
    expect(mac.sync.state).toMatchObject({ status: 'attention', problem: { message: expect.stringContaining('projects folder can’t be found') } });
    await rm(join(folder, 'Mac'), { recursive: true, force: true });
    await rename(join(folder, 'Unplugged'), join(folder, 'Mac'));
    await mac.sync.sync();
    expect([mac.sync.state.status, google.films.length, await mac.films()]).toEqual(['synced', 1, { Boat: 'Rain.' }]);
  });

  test('one that’s gone from Google Drive can go to the Bin here too', async () => {
    const mac = new Mac('Mac');
    await mkdir(mac.projects, { recursive: true });
    await mac.write('Boat', 'Rain.', 'one');
    mac.recent = [mac.path('Boat')];
    await mac.signIn();
    google.films[0]!.trashed = true;
    await mac.sync.sync();
    expect(mac.status('Boat')).toBe('attention');
    expect(await mac.sync.settle('boat', 'remove-here')).toBeNull();
    expect([await mac.films(), mac.bin, mac.recent]).toEqual([{}, ['Rain.'], []]);
  });

  test('says so when a file can’t be written, and carries on with the rest', async () => {
    const [mac, pc] = [new Mac('Mac'), new Mac('PC')];
    await mkdir(mac.projects, { recursive: true });
    for (const name of ['Attic', 'Boat']) await mac.write(name, 'Rain.', 'one');
    await mac.signIn();
    await mkdir(pc.projects, { recursive: true });
    google.instead(({ url, method }) => method === 'GET' && url.includes(`${google.films[0]!.id}?alt=media`), {
      status: 200, headers: {}, body: Buffer.from('half a film'),
    }, 5);
    await pc.signIn();
    expect(Object.keys(await pc.films())).toHaveLength(1);
  });
});
