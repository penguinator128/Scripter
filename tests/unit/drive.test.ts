import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { type FilmNote, nextStep, type Sides, type Step } from '../../src/shared/drive/decide';
import { GoogleDrive } from '../../src/shared/drive/google-drive';
import { DriveError } from '../../src/shared/drive/problems';
import { lookInside, packFilm, unpackFilm } from '../../src/shared/film/file';
import { readIndex } from '../../src/shared/film/film';
import { scriptPart } from '../../src/shared/film/parts';
import { Computer, filmFile, fromTheFuture, wordsIn } from '../helpers/computer';
import { type Asked, PretendGoogle, refusal } from '../helpers/google';

describe('deciding what to do about a film', () => {
  const note: FilmNote = { file: 'F', revision: 'one', nameHere: 'Boat', nameThere: 'Boat', key: 'k' };
  const here = (revision: string) => ({ revision });
  const there = (revision: string, file = 'F') => ({ file, revision });
  const rows: [string, Omit<Sides, 'isKept'>, Step][] = [
    // Before it's ever been in both places
    ['only here', { here: here('one'), there: null, note: null }, 'upload'],
    ['only there', { here: null, there: there('one'), note: null }, 'download'],
    ['the same in both', { here: here('one'), there: there('one'), note: null }, 'note'],
    ['different in each', { here: here('one'), there: there('two'), note: null }, 'conflict'],
    // Once it has
    ['changed in neither', { here: here('one'), there: there('one'), note }, 'same'],
    ['changed only here', { here: here('two'), there: there('one'), note }, 'upload'],
    ['changed only there', { here: here('one'), there: there('two'), note }, 'replace'],
    ['changed in both, to the same version', { here: here('two'), there: there('two'), note }, 'note'],
    ['changed in both', { here: here('two'), there: there('three'), note }, 'conflict'],
    ['gone from there', { here: here('one'), there: null, note }, 'deleted'],
    ['changed here and gone from there', { here: here('two'), there: null, note }, 'deleted'],
    ['gone from here', { here: null, there: there('one'), note }, 'download'],
    ['gone from both', { here: null, there: null, note }, 'forget'],
    // Someone's put it back in Google Drive as another file
    ['the same, in another file', { here: here('one'), there: there('one', 'G'), note }, 'note'],
    ['changed only here, with the last version in another file', { here: here('two'), there: there('one', 'G'), note }, 'upload'],
    ['the same here, with something else in another file', { here: here('one'), there: there('zero', 'G'), note }, 'conflict'],
  ];
  test.each(rows)('%s', (_name, sides, step) => {
    expect(nextStep({ ...sides, isKept: true })).toBe(step);
  });

  test('a film you’ve said to keep in one place is left alone', () => {
    const left = rows.filter(([, { here, there }]) => here || there);
    expect(left.map(([, sides]) => nextStep({ ...sides, isKept: false }))).toEqual(left.map(() => 'leave'));
  });
});

describe('talking to Google Drive', () => {
  let google: PretendGoogle;
  let drive: GoogleDrive;
  let token: string;
  const isUpload = ({ url }: Asked) => url.includes('/upload/');
  const isPiece = ({ url }: Asked) => url.includes('pretend-upload');
  const label = { film: 'boat', revision: 'one', editedAt: 5, from: 'Mac' };

  beforeEach(() => {
    google = new PretendGoogle();
    token = google.token();
    drive = new GoogleDrive({ token: async (isNew) => (isNew ? (token = google.token()) : token) }, google.fetch, undefined, 1);
  });

  const problemOf = (work: Promise<unknown>) => work.then(() => null, (error) => (error instanceof DriveError ? error.kind : String(error)));
  const save = async (bytes: Uint8Array) => drive.save({ folder: await drive.makeFolder() }, { name: 'Boat', bytes, label });

  test('a film goes into a file of its own, and says what it is', async () => {
    const bytes = filmFile('boat', 'Rain.', 'one', 5);
    const saved = await save(bytes);
    expect(saved).toMatchObject({ name: 'Boat', label, size: bytes.length });
    const [file] = google.films;
    expect(file).toMatchObject({ name: 'Boat.scripter', mimeType: 'application/x-scripter', parents: [google.folders[0]!.id] });
    expect(await drive.read(saved)).toEqual(bytes);
    expect(await drive.list()).toEqual({ folder: google.folders[0]!.id, films: [saved] });
  });

  test('a big film goes up in pieces, and carries on when the connection drops', async () => {
    const big = randomBytes(20 * 1024 * 1024);
    // The second piece only partly arrives, and the app never hears back.
    let count = 0;
    google.instead((asked) => {
      if (!isPiece(asked) || ++count !== 2) return false;
      google.keepPart(asked, 1_000_000);
      return true;
    }, null);
    const saved = await save(big);
    expect(saved.size).toBe(big.length);
    expect(big.equals(google.latest(google.films[0]!))).toBe(true);
    expect(big.equals(await drive.read(saved))).toBe(true);
    expect(google.asked.filter((asked) => asked === 'PUT /pretend-upload')).toHaveLength(5);
  });

  test('a list of any length is read to the end, with the oldest first', async () => {
    for (const name of ['a', 'b', 'c', 'd', 'e']) await drive.save({ folder: 'x' }, { name, bytes: filmFile(name, name, 'one'), label: { ...label, film: name } });
    expect((await drive.list()).films.map(({ name }) => name)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  test('a file that’s been replaced by hand doesn’t count as what it says it is', async () => {
    const saved = await save(filmFile('boat', 'Rain.', 'one'));
    google.replaceByHand(google.films[0]!, filmFile('boat', 'Snow.', 'two'));
    expect(await drive.look(saved.id)).toMatchObject({ label: null });
    // What was seen isn't what's there now, so it isn't taken for it.
    expect(await problemOf(drive.read(saved))).toBe('damaged');
  });

  test('an older version can be read again', async () => {
    const first = filmFile('boat', 'Rain.', 'one');
    const saved = await save(first);
    await drive.save({ file: saved.id }, { bytes: filmFile('boat', 'Snow.', 'two'), label: { ...label, revision: 'two' } });
    const versions = await drive.versions(saved.id);
    expect(versions).toHaveLength(2);
    expect(await drive.readVersion(saved.id, versions[0]!)).toEqual(first);
  });

  test('a file in the bin, or one that’s gone, is the same as none', async () => {
    const saved = await save(filmFile('boat', 'Rain.', 'one'));
    await drive.trash(saved.id);
    expect(await drive.look(saved.id)).toBe(null);
    expect((await drive.list()).films).toEqual([]);
    google.files.clear();
    expect(await drive.look(saved.id)).toBe(null);
    await drive.trash(saved.id);
  });

  test('when Google’s busy it tries again, and gives up for now after a few times', async () => {
    google.instead(isUpload, refusal(503, 'backendError'), 2);
    await save(filmFile('boat', 'Rain.', 'one'));
    google.instead(/files\?/, refusal(403, 'userRateLimitExceeded'), 10);
    expect(await problemOf(drive.list())).toBe('busy');
  });

  test('signing in lasts about an hour, so it asks for another when it’s refused', async () => {
    google.endAll();
    expect(await drive.account()).toEqual({ id: '1001', name: 'Robin Sample', email: 'robin@example.com' });
    // Only once, so it can't go round and round.
    google.instead(/about/, refusal(401, 'authError'), 2);
    expect(await problemOf(drive.account())).toBe('sign-in');
  });

  const refusals: [string, ReturnType<typeof refusal> | null, string][] = [
    ['no internet', null, 'offline'],
    ['a full Google Drive', refusal(403, 'storageQuotaExceeded'), 'full'],
    ['an app that isn’t set up', refusal(403, 'accessNotConfigured'), 'not-set-up'],
    ['a school that doesn’t allow it', refusal(403, 'domainPolicy'), 'not-allowed'],
    ['a box that wasn’t ticked', refusal(403, 'insufficientPermissions'), 'no-permission'],
    ['anything else', refusal(400, 'whatever', 'Something odd'), 'failed'],
  ];
  test.each(refusals)('says what’s wrong: %s', async (_name, answer, kind) => {
    google.instead(/./, answer, 10);
    expect(await problemOf(save(filmFile('boat', 'Rain.', 'one')))).toBe(kind);
  });

  test('something that arrives damaged isn’t used', async () => {
    const saved = await save(filmFile('boat', 'Rain.', 'one'));
    google.instead(/alt=media/, { status: 200, headers: {}, body: Buffer.from('half a fi') });
    expect(await problemOf(drive.read(saved))).toBe('damaged');
  });
});

describe('keeping films the same in both places', () => {
  let google: PretendGoogle;
  let mac: Computer;
  let pc: Computer;

  beforeEach(async () => {
    google = new PretendGoogle();
    mac = await new Computer(google, 'Mac').signIn();
    pc = await new Computer(google, 'Windows PC').signIn();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    for (const computer of [mac, pc]) computer.sync.signOut();
  });

  /** The words in each film in Google Drive. */
  const inDrive = () => Object.fromEntries(google.films.map((file) => [file.name, wordsIn(google.latest(file))]));

  /** A film that's the same on both computers. */
  const shared = async (name = 'Boat', words = 'Rain.') => {
    mac.write(name, words);
    await mac.sync.sync();
    await pc.sync.sync();
    expect(pc.films).toMatchObject({ [name]: words });
  };

  /** The two versions a computer shows you when you're choosing. */
  const seenBy = async (computer: Computer) => {
    const seen = await computer.sync.look('Boat');
    if (seen.kind === 'problem') throw new Error(seen.message);
    return { here: wordsIn(packFilm(seen.here)), words: wordsIn(packFilm(seen.there)), version: seen.version };
  };

  /** The same film changed on both, without either seeing the other's first. The PC finds out. */
  const changedOnBoth = async () => {
    await shared();
    mac.write('Boat', 'Snow.', { editedAt: 5000 });
    pc.write('Boat', 'Hail.', { editedAt: 6000 });
    await mac.sync.sync();
    await pc.sync.sync();
    const trouble = pc.film('Boat')?.trouble;
    if (trouble?.kind !== 'conflict') throw new Error(`It doesn’t ask: ${JSON.stringify(pc.sync.state)}`);
    return trouble;
  };

  test('a film made on one computer opens on the other, and changes go both ways', async () => {
    await shared();
    expect(mac.sync.state).toMatchObject({ status: 'synced', account: { name: 'Robin Sample' }, problem: null });
    expect(mac.film('Boat')).toMatchObject({ status: 'synced' });

    pc.write('Boat', 'Rain. Then snow.');
    await pc.sync.sync();
    await mac.sync.sync();
    expect(mac.films).toEqual({ Boat: 'Rain. Then snow.' });
    // What was there before is in Backups.
    expect(mac.backups).toEqual([{ id: 'Boat', name: 'Boat', words: 'Rain.' }]);
    expect(google.films).toHaveLength(1);
    expect(google.folders).toMatchObject([{ name: 'Scripter' }]);
  });

  test('nothing’s sent when nothing’s changed', async () => {
    await shared();
    google.asked.length = 0;
    await mac.sync.sync();
    expect(google.asked).toEqual(['GET /drive/v3/files']);
    expect(mac.sync.state.changes).toBe(0);
  });

  test('a film that was changed in both places is backed up twice, then waits for you', async () => {
    const trouble = await changedOnBoth();
    expect(trouble).toMatchObject({ here: { at: 6000, on: 'Windows PC' }, there: { at: 5000, on: 'Mac' } });
    expect(pc.sync.state.status).toBe('attention');
    const both = [{ id: 'Boat', name: 'Boat', words: 'Hail.' }, { id: 'Boat', name: 'Boat (from Google Drive)', words: 'Snow.' }];
    expect(pc.backups).toEqual(both);
    // Neither has gone anywhere, and it doesn't fill up Backups while it waits.
    pc.write('Boat', 'Hail. And wind.');
    await pc.sync.sync();
    expect(pc.films).toEqual({ Boat: 'Hail. And wind.' });
    expect(inDrive()).toEqual({ 'Boat.scripter': 'Snow.' });
    expect(pc.backups).toEqual(both);
    expect(await seenBy(pc)).toEqual({ here: 'Hail. And wind.', words: 'Snow.', version: trouble.version });
  });

  test('choosing the one here sends it', async () => {
    const { version } = await changedOnBoth();
    expect(await pc.sync.settle('Boat', 'here', version)).toBe(null);
    await pc.sync.sync();
    await mac.sync.sync();
    expect([pc.films, mac.films, inDrive()]).toEqual([{ Boat: 'Hail.' }, { Boat: 'Hail.' }, { 'Boat.scripter': 'Hail.' }]);
    expect([pc.sync.state.status, mac.sync.state.status]).toEqual(['synced', 'synced']);
  });

  test('choosing the one in Google Drive brings it in, and keeps the other in Backups', async () => {
    const { version } = await changedOnBoth();
    pc.write('Boat', 'Hail. And wind.');
    expect(await pc.sync.settle('Boat', 'there', version)).toBe(null);
    await pc.sync.sync();
    expect([pc.films, inDrive()]).toEqual([{ Boat: 'Snow.' }, { 'Boat.scripter': 'Snow.' }]);
    expect(pc.backups.at(-1)).toMatchObject({ words: 'Hail. And wind.' });
    expect(pc.sync.state.status).toBe('synced');
  });

  test('keeping both makes a separate film from the other one', async () => {
    const { version } = await changedOnBoth();
    expect(await pc.sync.settle('Boat', 'both', version)).toBe(null);
    await pc.sync.sync();
    await mac.sync.sync();
    const both = { Boat: 'Hail.', 'Boat (from Google Drive)': 'Snow.' };
    expect(pc.films).toEqual(both);
    expect(mac.films).toEqual(both);
    expect(new Set(pc.sync.state.films.map(({ id }) => id)).size).toBe(2);
    const separate = unpackFilm([...pc.files.values()].find(({ name }) => name.includes('from'))!.bytes);
    expect(readIndex(separate).title).toBe('Boat (from Google Drive)');
  });

  test('you only choose about the version you’ve seen', async () => {
    const { version } = await changedOnBoth();
    mac.write('Boat', 'Snow. Then sun.');
    await mac.sync.sync();
    await pc.sync.sync();
    expect(await pc.sync.settle('Boat', 'here', version)).toMatch(/changed again/);
    expect(inDrive()).toEqual({ 'Boat.scripter': 'Snow. Then sun.' });
    // Looking again, then choosing, works. The one that's about to go is backed up, because it wasn't before.
    expect(await pc.sync.settle('Boat', 'here', (await seenBy(pc)).version)).toBe(null);
    await pc.sync.sync();
    expect(inDrive()).toEqual({ 'Boat.scripter': 'Hail.' });
    expect(pc.backups.at(-1)).toMatchObject({ words: 'Snow. Then sun.' });
  });

  test('choosing works without the internet, and is sent later', async () => {
    const { version } = await changedOnBoth();
    pc.isOnline = false;
    expect(await pc.sync.settle('Boat', 'here', version)).toBe(null);
    await pc.sync.sync();
    expect(pc.sync.state).toMatchObject({ status: 'offline', problem: { kind: 'offline' } });
    pc.isOnline = true;
    await pc.sync.sync();
    expect(inDrive()).toEqual({ 'Boat.scripter': 'Hail.' });
    expect(pc.sync.state.status).toBe('synced');
  });

  test('a film with no history in common is asked about too', async () => {
    mac.write('Boat', 'From a USB stick.', { id: 'boat' });
    pc.write('Boat', 'From a USB stick, then changed.', { id: 'boat' });
    await mac.sync.sync();
    await pc.sync.sync();
    expect(pc.film('Boat')?.trouble?.kind).toBe('conflict');
  });

  test('without the internet it says so, and nothing’s lost', async () => {
    await shared();
    mac.isOnline = false;
    mac.write('Boat', 'Written on the train.');
    await mac.sync.sync();
    expect(mac.sync.state.status).toBe('offline');
    expect(mac.films).toEqual({ Boat: 'Written on the train.' });
    mac.isOnline = true;
    await mac.sync.sync();
    await pc.sync.sync();
    expect(pc.films).toEqual({ Boat: 'Written on the train.' });
    expect(mac.sync.state).toMatchObject({ status: 'synced', problem: null });
  });

  test('deleting a film only here leaves it in Google Drive, and it can come back', async () => {
    await shared();
    mac.delete('Boat', false);
    await mac.sync.sync();
    expect(mac.films).toEqual({});
    expect(mac.sync.state.elsewhere).toMatchObject([{ id: 'Boat', name: 'Boat', problem: null }]);
    expect(inDrive()).toEqual({ 'Boat.scripter': 'Rain.' });
    // The other computer still has it, and its changes don't bring it back here.
    pc.write('Boat', 'Rain. Then snow.');
    await pc.sync.sync();
    await mac.sync.sync();
    expect(mac.films).toEqual({});

    await mac.sync.keep('Boat', true);
    expect(mac.films).toEqual({ Boat: 'Rain. Then snow.' });
    expect(mac.sync.state.elsewhere).toEqual([]);
  });

  test('deleting it everywhere puts it in Google Drive’s bin, and the other computer asks first', async () => {
    await shared();
    mac.isOnline = false;
    mac.delete('Boat', true);
    await mac.sync.sync();
    mac.isOnline = true;
    await mac.sync.sync();
    expect([mac.films, inDrive()]).toEqual([{}, {}]);
    expect([...google.files.values()].filter(({ trashed }) => trashed)).toHaveLength(1);
    expect(mac.sync.state).toMatchObject({ status: 'synced', films: [], elsewhere: [] });

    await pc.sync.sync();
    expect(pc.films).toEqual({ Boat: 'Rain.' });
    expect(pc.film('Boat')).toMatchObject({ status: 'attention', trouble: { kind: 'deleted' } });
  });

  test('a film that’s gone from Google Drive can go back, stay only here, or go from here too', async () => {
    for (const name of ['Boat', 'Car', 'Train']) await shared(name);
    for (const file of google.films) file.trashed = true;
    await pc.sync.sync();
    expect(pc.sync.state.films.map(({ trouble }) => trouble?.kind)).toEqual(['deleted', 'deleted', 'deleted']);

    // Each question goes as soon as it's answered, even without the internet.
    pc.isOnline = false;
    await pc.sync.settle('Boat', 'put-back');
    await pc.sync.settle('Car', 'keep-here');
    await pc.sync.settle('Train', 'remove-here');
    expect([pc.film('Boat')?.status, pc.film('Car')?.status, pc.film('Train')]).toEqual(['syncing', 'off', undefined]);
    pc.isOnline = true;
    await pc.sync.sync();
    expect(inDrive()).toEqual({ 'Boat.scripter': 'Rain.' });
    expect(pc.films).toEqual({ Boat: 'Rain.', Car: 'Rain.' });
    expect(pc.bin).toEqual([{ name: 'Train', words: 'Rain.' }]);
    expect([pc.film('Boat')?.status, pc.film('Car')?.status]).toEqual(['synced', 'off']);
    // The first computer finds the one that was put back, and carries on with it.
    await mac.sync.sync();
    expect(mac.film('Boat')?.status).toBe('synced');
  });

  test('a list that’s a few seconds behind doesn’t undo anything, or ask for no reason', async () => {
    await shared();
    const before = structuredClone([...google.files.values()]);
    const settled = async () => {
      google.oldList = null;
      await mac.sync.sync();
      expect(mac.sync.state).toMatchObject({ status: 'synced', problem: null });
    };
    // Straight after sending a change, the list still has the version from before.
    mac.write('Boat', 'Snow.');
    await mac.sync.sync();
    google.oldList = before;
    await mac.sync.sync();
    expect([mac.films, mac.film('Boat')?.status, mac.backups]).toEqual([{ Boat: 'Snow.' }, 'synced', []]);
    mac.write('Boat', 'Snow. Then sun.');
    await mac.sync.sync();
    expect(inDrive()).toEqual({ 'Boat.scripter': 'Snow. Then sun.' });
    await settled();
    // Straight after renaming one, it still has the old name.
    mac.rename('Boat', 'Ship');
    await mac.sync.sync();
    google.oldList = before;
    await mac.sync.sync();
    expect(mac.films).toEqual({ Ship: 'Snow. Then sun.' });
    await settled();
    // Straight after sending a new film, it isn't there yet.
    google.oldList = structuredClone([...google.files.values()]);
    mac.write('Car', 'Fog.');
    await mac.sync.sync();
    await mac.sync.sync();
    expect(mac.film('Car')).toMatchObject({ status: 'synced', trouble: null });
    expect(google.films).toHaveLength(2);
    await settled();
  });

  test('two computers sending at the same moment are noticed, and nothing’s lost', async () => {
    await shared();
    mac.write('Boat', 'Snow.');
    pc.write('Boat', 'Hail.');
    // The Mac's arrives after the PC has looked, and just before the PC's does.
    google.before(({ method, url }) => method === 'PATCH' && url.includes('/upload/'), () => mac.sync.sync());
    await pc.sync.sync();
    expect(pc.film('Boat')?.trouble).toMatchObject({ kind: 'conflict' });
    expect(pc.backups.map(({ words }) => words)).toEqual(['Hail.', 'Snow.']);
    const { words, version } = await seenBy(pc);
    expect(words).toBe('Snow.');
    expect(await pc.sync.settle('Boat', 'there', version)).toBe(null);
    await pc.sync.sync();
    await mac.sync.sync();
    expect([pc.films, mac.films, inDrive()]).toEqual([{ Boat: 'Snow.' }, { Boat: 'Snow.' }, { 'Boat.scripter': 'Snow.' }]);
    expect(pc.sync.state.status).toBe('synced');
  });

  test('two computers sending the same new film end up with one', async () => {
    mac.write('Boat', 'Rain.', { id: 'boat' });
    const [key] = [...mac.files.keys()];
    pc.files.set(key!, { ...mac.files.get(key!)! });
    google.before(({ method, url }) => method === 'POST' && url.includes('/upload/'), () => mac.sync.sync());
    await pc.sync.sync();
    expect(google.films).toHaveLength(2);
    for (const computer of [mac, pc, mac, pc]) await computer.sync.sync();
    expect(google.films).toHaveLength(1);
    pc.write('Boat', 'Snow.');
    await pc.sync.sync();
    await mac.sync.sync();
    expect(mac.films).toEqual({ Boat: 'Snow.' });
  });

  test('a new name goes to the other computer', async () => {
    await shared();
    mac.rename('Boat', 'Ship');
    await mac.sync.sync();
    await pc.sync.sync();
    expect(inDrive()).toEqual({ 'Ship.scripter': 'Rain.' });
    expect(pc.films).toEqual({ Ship: 'Rain.' });
    expect(pc.film('Ship')?.status).toBe('synced');
    // Even with changes at the same time, and when another film has the name already.
    pc.write('Car', 'Fog.', { isInFolder: true });
    pc.keepsNew = false;
    mac.rename('Ship', 'Car');
    mac.write('Car', 'Rain on the car.');
    await mac.sync.sync();
    await pc.sync.sync();
    expect(pc.films).toEqual({ Car: 'Fog.', 'Car 2': 'Rain on the car.' });
    await pc.sync.sync();
    expect(inDrive()).toEqual({ 'Car.scripter': 'Rain on the car.' });
  });

  test('the film that’s open is only swapped at a good moment', async () => {
    await shared();
    pc.open = [...pc.files.keys()][0]!;
    mac.write('Boat', 'Snow.');
    await mac.sync.sync();
    await pc.sync.sync();
    expect(pc.film('Boat')?.status).toBe('newer');
    expect(pc.films).toEqual({ Boat: 'Rain.' });
    expect(await pc.takeNewer()).toBe(true);
    expect(pc.films).toEqual({ Boat: 'Snow.' });
    expect(pc.backups).toMatchObject([{ words: 'Rain.' }]);
    await pc.sync.sync();
    expect([pc.film('Boat')?.status, google.films.length]).toEqual(['synced', 1]);

    // If you've written something since, it isn't swapped. You choose.
    mac.write('Boat', 'Snow. Then sun.');
    await mac.sync.sync();
    await pc.sync.sync();
    pc.type('Snow. Then fog.');
    expect(await pc.takeNewer()).toBe(false);
    await pc.sync.sync();
    const trouble = pc.film('Boat')?.trouble;
    expect(trouble).toMatchObject({ kind: 'conflict' });
    // Choosing the other one is a good moment.
    expect(await pc.sync.settle('Boat', 'there', trouble?.kind === 'conflict' ? trouble.version : '')).toBe(null);
    expect(pc.film('Boat')?.status).toBe('newer');
    expect(await pc.takeNewer()).toBe(true);
    await pc.sync.sync();
    expect([pc.films, pc.sync.state.status]).toEqual([{ Boat: 'Snow. Then sun.' }, 'synced']);
    expect(pc.backups.at(-1)).toMatchObject({ words: 'Snow. Then fog.' });
  });

  test('a film renamed on another computer gets its new name when it’s swapped', async () => {
    await shared();
    pc.open = [...pc.files.keys()][0]!;
    mac.rename('Boat', 'Ship');
    mac.write('Ship', 'Snow.');
    await mac.sync.sync();
    await pc.sync.sync();
    expect(await pc.takeNewer()).toBe(true);
    await pc.sync.sync();
    expect([pc.films, pc.film('Ship')?.status]).toEqual([{ Ship: 'Snow.' }, 'synced']);
    expect(inDrive()).toEqual({ 'Ship.scripter': 'Snow.' });
  });

  test('while you write, it waits for you to pause, but not for ever', async () => {
    await shared();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(Date.now() + 60_000);
    // Working out what a file comes to doesn't go by the pretend clock, so time stands still until that's done.
    const { subtle } = crypto;
    const digest = subtle.digest.bind(subtle);
    let working = 0;
    vi.spyOn(subtle, 'digest').mockImplementation((...given) => {
      working += 1;
      return digest(...given).finally(() => (working -= 1));
    });
    const pass = async (seconds: number) => {
      for (let left = seconds; left > 0; left -= 0.5) {
        await vi.advanceTimersByTimeAsync(Math.min(left, 0.5) * 1000);
        for (let quiet = 0; quiet < 20; quiet = working > 0 ? 0 : quiet + 1) await new Promise((resolve) => setImmediate(resolve));
      }
    };
    mac.open = [...mac.files.keys()][0]!;
    mac.type('S');
    expect(mac.film('Boat')?.status).toBe('syncing');
    await pass(5);
    // Coming back to the window has a look, but doesn't send half a sentence.
    google.asked.length = 0;
    mac.sync.wake();
    await pass(1);
    expect(google.asked).toContain('GET /drive/v3/files');
    expect(inDrive()).toEqual({ 'Boat.scripter': 'Rain.' });
    await pass(4.5);
    expect(inDrive()).toEqual({ 'Boat.scripter': 'S' });
    expect(mac.film('Boat')?.status).toBe('synced');
    // Two minutes without stopping.
    const sent: string[] = [];
    for (let words = 'Sn', second = 0; second < 120; second += 5, words += 'n') {
      mac.type(words);
      await pass(5);
      if (inDrive()['Boat.scripter'] !== (sent.at(-1) ?? 'S')) sent.push(inDrive()['Boat.scripter']!);
    }
    expect(sent.map((words) => words.length)).toEqual([19]);
    // A new film says it's on its way at once, and waits in the same way.
    mac.close();
    await pass(1);
    mac.open = mac.write('Harbour', 'F');
    mac.type('Fog.');
    await pass(1);
    expect([mac.film('Harbour')?.status, google.films.length]).toEqual(['syncing', 1]);
    await pass(9.5);
    expect([mac.film('Harbour')?.status, google.films.length]).toEqual(['synced', 2]);
  });

  test('until Google Drive’s been reached, each film says how it was doing last time', async () => {
    await shared();
    mac.write('Attic', 'Dust.');
    mac.write('Drone', 'Up high.', { isInFolder: false });
    await mac.sync.sync();
    mac.isOnline = false;
    mac.write('Boat', 'Written on the train.');
    mac.write('Harbour', 'New on the train.');
    await mac.restart();
    expect(mac.sync.state.status).toBe('offline');
    const known = ['Attic', 'Boat', 'Harbour', 'Drone'].map((name) => [name, mac.film(name)?.status, mac.film(name)?.isThere]);
    expect(known).toEqual([['Attic', 'synced', true], ['Boat', 'syncing', true], ['Harbour', 'syncing', false], ['Drone', 'off', false]]);
    mac.isOnline = true;
    await mac.sync.sync();
    expect(inDrive()).toEqual({ 'Boat.scripter': 'Written on the train.', 'Attic.scripter': 'Dust.', 'Harbour.scripter': 'New on the train.' });
    expect(mac.film('Harbour')).toMatchObject({ status: 'synced', isThere: true });
  });

  test('a save that only reached the safety copy isn’t called synced', async () => {
    await shared();
    const boat = { id: 'Boat', key: 'Films/Boat', size: 100 };
    mac.sync.saved({ ...boat, revision: 'newer' }, false);
    expect(mac.film('Boat')?.status).toBe('syncing');
    await mac.sync.sync();
    expect(mac.film('Boat')?.status).toBe('syncing');
    // Moving the cursor saves the film too, without a new version.
    const { revision } = lookInside([...mac.files.values()][0]!.bytes);
    mac.sync.saved({ ...boat, revision }, true);
    await mac.sync.sync();
    expect(mac.film('Boat')?.status).toBe('synced');
  });

  test('a film outside your folder is only sent if you ask, and an unplugged drive isn’t a deleted film', async () => {
    mac.write('Drone', 'Up high.', { isInFolder: false });
    await mac.sync.sync();
    expect([mac.film('Drone')?.status, inDrive()]).toEqual(['off', {}]);
    await mac.sync.keep('Drone', true);
    expect([mac.film('Drone')?.status, inDrive()]).toEqual(['synced', { 'Drone.scripter': 'Up high.' }]);

    mac.isPluggedIn = false;
    await pc.sync.sync();
    pc.write('Drone', 'Up higher.');
    await pc.sync.sync();
    await mac.sync.sync();
    expect([mac.film('Drone')?.status, mac.sync.state.status]).toEqual(['away', 'synced']);
    mac.isPluggedIn = true;
    await mac.sync.sync();
    expect(mac.films).toEqual({ Drone: 'Up higher.' });

    await mac.sync.keep('Drone', false);
    mac.write('Drone', 'Only here.');
    await mac.sync.sync();
    expect([mac.film('Drone')?.status, inDrive()]).toEqual(['off', { 'Drone.scripter': 'Up higher.' }]);
  });

  test('new films can stay on this computer until you say', async () => {
    mac.keepsNew = false;
    mac.write('Boat', 'Rain.');
    await mac.sync.sync();
    expect([mac.film('Boat')?.status, inDrive()]).toEqual(['off', {}]);
    await mac.sync.keep('Boat', true);
    expect(inDrive()).toEqual({ 'Boat.scripter': 'Rain.' });
  });

  test('another copy of a film’s file isn’t mixed up with it', async () => {
    await shared();
    const copy = () => mac.files.set('Films/Boat copy', { name: 'Boat copy', isInFolder: true, bytes: mac.files.get('Films/Boat')!.bytes });
    copy();
    mac.write('Boat copy', 'Changed in the copy.');
    await mac.sync.sync();
    expect([mac.film('Boat')?.status, mac.film('Boat copy')?.status]).toEqual(['synced', 'copy']);
    expect(inDrive()).toEqual({ 'Boat.scripter': 'Rain.' });

    // Writing in the copy doesn't make the film itself look busy.
    mac.open = 'Films/Boat copy';
    mac.type('Still only in the copy.');
    expect([mac.film('Boat')?.status, mac.film('Boat copy')?.status]).toEqual(['synced', 'copy']);
    await mac.sync.sync();
    mac.close();
    await mac.sync.sync();
    expect([mac.film('Boat')?.status, mac.film('Boat copy')?.status]).toEqual(['synced', 'copy']);
    expect(inDrive()).toEqual({ 'Boat.scripter': 'Rain.' });

    // Deleting the copy has nothing to do with the film itself, which carries on in the same file.
    const [file] = google.films;
    mac.delete('Boat copy', false);
    mac.write('Boat', 'Rain, then sun.');
    await mac.sync.sync();
    expect([mac.film('Boat')?.status, inDrive()]).toEqual(['synced', { 'Boat.scripter': 'Rain, then sun.' }]);
    copy();
    await mac.sync.sync();
    mac.delete('Boat copy', true);
    await mac.sync.sync();
    expect(google.films).toEqual([file]);
    expect(mac.film('Boat')?.status).toBe('synced');
  });

  test('a version with something wrong inside it never takes the place of a good one', async () => {
    await shared();
    const parts = unpackFilm(filmFile('Boat', 'Hail.', 'broken'));
    const broken = packFilm({ ...parts, [scriptPart(readIndex(parts).open)]: new TextEncoder().encode('{"type":"doc","content":[{"type":"nonsense"}]}') });
    const drive = new GoogleDrive({ token: async () => google.token() }, google.fetch);
    await drive.save({ file: google.films[0]!.id }, { bytes: broken, label: { film: 'Boat', revision: 'broken', editedAt: 9, from: 'Mac' } });
    await pc.sync.sync();
    expect(pc.films).toEqual({ Boat: 'Rain.' });
    expect(pc.film('Boat')).toMatchObject({ status: 'attention', trouble: { kind: 'problem', message: expect.stringMatching(/damaged/) } });
    // It isn't open here either, so there's nothing to swap in.
    pc.open = [...pc.files.keys()][0]!;
    await pc.sync.sync();
    expect(pc.film('Boat')?.status).toBe('attention');
  });

  test('a film from a newer version of the app is left alone, wherever it is', async () => {
    await shared();
    const newer = fromTheFuture(filmFile('Boat', 'Hovercraft.', 'future'));
    google.replaceByHand(google.films[0]!, newer);
    google.films[0]!.properties = {};
    // There's no label, so it can't even tell what it is. It isn't written over.
    mac.write('Boat', 'Snow.');
    await mac.sync.sync();
    expect(google.latest(google.films[0]!)).toEqual(Buffer.from(newer));

    // With one, it says to update.
    const { drive } = { drive: new GoogleDrive({ token: async () => google.token() }, google.fetch) };
    await drive.save({ file: google.films[0]!.id }, { bytes: newer, label: { film: 'Boat', revision: 'future', editedAt: 9, from: 'Mac' } });
    await pc.sync.sync();
    expect(pc.film('Boat')).toMatchObject({ status: 'attention', trouble: { kind: 'problem', message: expect.stringMatching(/Update the app/) } });
    expect(pc.films).toEqual({ Boat: 'Rain.' });
    google.asked.length = 0;
    await pc.sync.sync();
    expect(google.asked.filter((asked) => !asked.endsWith('/files'))).toEqual([]);

    const other = await new Computer(google, 'Website').signIn();
    expect(other.films).toEqual({});
    expect(other.sync.state).toMatchObject({ status: 'attention', elsewhere: [{ name: 'Boat', problem: expect.stringMatching(/Update the app/) }] });
  });

  test('a full Google Drive still brings changes here, and says what’s wrong', async () => {
    await shared();
    await shared('Car', 'Fog.');
    google.room = 10;
    mac.write('Boat', 'Snow.');
    google.room = Infinity;
    pc.write('Car', 'Fog. Then sun.');
    await pc.sync.sync();
    google.room = 10;
    await mac.sync.sync();
    expect(mac.films).toEqual({ Boat: 'Snow.', Car: 'Fog. Then sun.' });
    expect(mac.sync.state).toMatchObject({ status: 'attention', problem: { kind: 'full' } });
    google.room = Infinity;
    await mac.sync.sync();
    expect(mac.sync.state).toMatchObject({ status: 'synced', problem: null });
  });

  test('signing out deletes nothing, and signing in again carries on', async () => {
    await shared();
    mac.sync.signOut();
    expect(mac.sync.state).toMatchObject({ account: null, films: [], status: 'synced' });
    expect([mac.films, inDrive()]).toEqual([{ Boat: 'Rain.' }, { 'Boat.scripter': 'Rain.' }]);
    mac.write('Boat', 'Written while signed out.');
    await mac.sync.sync();
    expect(inDrive()).toEqual({ 'Boat.scripter': 'Rain.' });
    await mac.signIn();
    expect(inDrive()).toEqual({ 'Boat.scripter': 'Written while signed out.' });
  });

  test('another account has its own copies, and doesn’t forget the first', async () => {
    await shared();
    const files = google.files;
    google.files = new Map();
    google.person = { ...google.person, permissionId: '2002', displayName: 'Someone Else' };
    await mac.signIn();
    expect(mac.sync.state.account?.name).toBe('Someone Else');
    expect(inDrive()).toEqual({ 'Boat.scripter': 'Rain.' });
    google.files = files;
    google.person = { ...google.person, permissionId: '1001' };
    await mac.signIn();
    expect(mac.film('Boat')?.status).toBe('synced');
  });

  test('when signing in has run out, it says so and waits', async () => {
    await shared();
    google.endAll();
    await mac.sync.sync();
    expect(mac.sync.state).toMatchObject({ status: 'attention', problem: { kind: 'sign-in' } });
    google.asked.length = 0;
    mac.sync.wake();
    expect(google.asked).toEqual([]);
    mac.token = google.token();
    await mac.signIn();
    expect(mac.sync.state).toMatchObject({ status: 'synced', problem: null });
  });

  test('a film that’s changed by hand in Google Drive comes here', async () => {
    await shared();
    google.replaceByHand(google.films[0]!, filmFile('Boat', 'Changed by hand.', 'by-hand'));
    await mac.sync.sync();
    expect(mac.films).toEqual({ Boat: 'Changed by hand.' });
    // Something that isn't a film is left where it is.
    google.replaceByHand(google.films[0]!, Buffer.from('not a film'));
    await mac.sync.sync();
    await mac.sync.sync();
    expect(mac.films).toEqual({ Boat: 'Changed by hand.' });
    expect(google.latest(google.films[0]!).toString()).toBe('not a film');
  });

  test('an older copy put back here by hand doesn’t lose the newer one', async () => {
    mac.write('Boat', 'Rain.', { editedAt: 100 });
    await mac.sync.sync();
    const older = [...mac.files.values()][0]!;
    mac.write('Boat', 'Rain. Then snow.', { editedAt: 200 });
    await mac.sync.sync();
    mac.files.set([...mac.files.keys()][0]!, older);
    await mac.sync.sync();
    expect(inDrive()).toEqual({ 'Boat.scripter': 'Rain.' });
    expect(mac.backups).toMatchObject([{ words: 'Rain. Then snow.' }]);
  });
});
