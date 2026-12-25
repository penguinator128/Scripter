import { checkFilm, FilmFileError, lookInside, packFilm, unpackFilm } from '../film/file';
import { readIndex, separateFilm } from '../film/film';
import { nextStep, type Step } from './decide';
import type { DriveAccount, DriveFile, FilmLabel, GoogleDrive } from './google-drive';
import type { LocalFilm, LocalFilms } from './local-films';
import { type AccountNotes, forgetFilm, type MemoryStore, noNotes, noteFilm } from './memory';
import { DriveError, type DriveProblem } from './problems';
import { type DriveState, type DriveStatus, type FilmElsewhere, type FilmInDrive, type LookResult, type Settled, signedOut } from './state';

export interface SyncNeeds {
  drive: GoogleDrive;
  films: LocalFilms;
  memory: MemoryStore;
  /** What this is, such as "Mac", to say where a version came from. */
  device: string;
  /** Whether new films go to Google Drive by themselves. */
  keepsNew: () => boolean;
  onState: (state: DriveState) => void;
  /** Keeps other tabs from doing the same work at the same time. */
  alone?: <T>(work: () => Promise<T>) => Promise<T>;
}

/** One film, and what's to be done about it. */
interface Entry {
  id: string;
  here: LocalFilm | null;
  there: DriveFile | null;
  /** Other files here with the same film in them, made outside the app. */
  copies: LocalFilm[];
  step: Step;
  /** Why the one in Google Drive can't be opened here, if it can't. */
  problem: string | null;
}

/** A version in Google Drive that isn't the one here. `now` is its file, unless it's been written over since. */
interface Other {
  file: string;
  head: string;
  label: FilmLabel;
  now: DriveFile | null;
}

/** These stop everything until they're put right. Anything else is only about one film. */
const forAll = new Set<DriveProblem>(['offline', 'sign-in', 'no-permission', 'busy', 'not-set-up', 'not-allowed']);
const needsSignIn = new Set<DriveProblem>(['sign-in', 'no-permission']);
const isForAll = (error: unknown) => error instanceof DriveError && forAll.has(error.kind);

const seconds = 1000;
const minutes = 60 * seconds;
/** How long after you stop writing a film goes up, and the longest it waits while you carry on. Big ones wait longer. */
const pauses: [size: number, pause: number, longest: number][] = [
  [2e6, 10 * seconds, 1.5 * minutes],
  [2e7, 1 * minutes, 5 * minutes],
  [Infinity, 5 * minutes, 15 * minutes],
];
/** Coming back to the window doesn't look again if it has only just looked. */
const justNow = 15 * seconds;

/** Something changed while this was working, so it has to look again. */
class MovedOn extends Error {}

const labelFor = ({ id, revision, editedAt }: ReturnType<typeof lookInside>, from: string): FilmLabel => ({ film: id, revision, editedAt, from });
export const nameFromDrive = (name: string) => `${name} (from Google Drive)`;

/**
 * Keeps your films the same here and in Google Drive. There's always a whole copy here. Nothing's
 * written over in either place unless it's the version that was expected, and whatever was here goes
 * to Backups first. When it can't tell which version you'd want, it asks.
 */
export class DriveSync {
  #state: DriveState = signedOut;
  #queue: Promise<unknown> = Promise.resolve();
  /** The next look at everything, if it hasn't started. */
  #next: Promise<void> | null = null;
  /** Whether both places have been compared since signing in, or since the app started. */
  #hasLooked = false;
  #lookedAt = 0;
  /** How many times in a row it hasn't worked. */
  #slips = 0;
  #afterChange: ReturnType<typeof setTimeout> | undefined;
  #afterSlip: ReturnType<typeof setTimeout> | undefined;
  /** When the oldest change that hasn't gone up yet was made, and when it should. */
  #changedAt = 0;
  #dueAt = 0;

  /** What was in Google Drive the last time it was looked at. */
  #there: DriveFile[] = [];
  #folder: string | null = null;
  /** What was really in files that don't match what they say about themselves. */
  readonly #looked = new Map<string, { head: string; label: FilmLabel | null }>();
  /** Versions in Google Drive that this version of the app can't open. */
  readonly #unreadable = new Map<string, { head: string; message: string }>();
  /** The newest version of each film that's open, by its key. It might not have reached its file. */
  readonly #newest = new Map<string, string>();
  /** New films, by their keys, that have been looked for once already. */
  readonly #sought = new Set<string>();
  /** Films deleted from both places since the last look began. */
  readonly #deleted = new Set<string>();
  /** A newer version of the film that's open, ready to swap in. */
  #ready: { here: LocalFilm; other: Other; bytes: Uint8Array } | null = null;
  /** The last version that was read for you to choose about, so choosing it doesn't download it again. */
  #other: { head: string; bytes: Uint8Array } | null = null;

  constructor(private readonly need: SyncNeeds) {}

  get state(): DriveState {
    return this.#state;
  }

  /** The folder your films are in, in Google Drive. */
  get folder(): string | null {
    return this.#folder;
  }

  // Signing in and out

  /** Carries on for whoever was signed in last time, or has just signed in or out in another tab. */
  start(): void {
    const { account, lastSynced } = this.need.memory.read();
    if (account?.id === this.#state.account?.id) return;
    this.#forgetAll();
    this.#set({ ...signedOut, account, lastSynced });
  }

  setSigningIn(isSigningIn: boolean): void {
    this.#set({ isSigningIn });
  }

  /** Someone's just signed in. `change` makes theirs the sign-in that's used, once nothing's using the one before. */
  async signedIn(account: DriveAccount, change: () => void): Promise<void> {
    await this.#inTurn(async () => {
      change();
      this.need.memory.change((memory) => {
        if (memory.account?.id !== account.id) memory.lastSynced = null;
        memory.account = account;
      });
      this.start();
      this.#set({ account, problem: null });
    });
    void this.sync();
  }

  /** Every film stays where it is, and what's known about them is kept for next time. */
  signOut(): void {
    this.need.memory.change((memory) => Object.assign(memory, { account: null, lastSynced: null }));
    this.start();
  }

  #forgetAll(): void {
    clearTimeout(this.#afterChange);
    clearTimeout(this.#afterSlip);
    this.#ready = this.#other = this.#folder = null;
    this.#there = [];
    this.#hasLooked = false;
    this.#lookedAt = this.#slips = this.#changedAt = this.#dueAt = 0;
  }

  // When to sync

  /** Looks at both places now, and brings them into step. */
  sync(): Promise<void> {
    this.#dueAt = 0;
    return this.#lookSoon();
  }

  /** Looks if it hasn't for a little while. A film you're in the middle of writing isn't sent any sooner. */
  wake(): void {
    const { problem } = this.#state;
    if (problem && needsSignIn.has(problem.kind)) return;
    if (problem?.kind === 'offline' || Date.now() - this.#lookedAt > justNow) void this.#lookSoon();
  }

  /** A film that's open has been saved. `isInFile` is false when only its safety copy has the newest words. */
  saved({ id, key, revision, size }: { id: string; key: string; revision: string; size: number }, isInFile: boolean): void {
    if (!this.#state.account) return;
    this.#newest.set(key, revision);
    const status = this.#state.films.find((film) => film.key === key)?.status;
    if (status === 'off' || status === 'copy' || this.#notes.films[id]?.revision === revision) return;
    if (status === 'synced') this.#setFilm(id, { status: 'syncing' });
    if (!isInFile) return;
    const [, pause, longest] = pauses.find(([most]) => size < most)!;
    const now = Date.now();
    this.#changedAt ||= now;
    this.#dueAt = Math.min(now + pause, this.#changedAt + longest);
    this.#syncIn(this.#dueAt - now);
    // A new film's shown as on its way at once, though it still waits for you to pause before it goes up.
    if (status || this.#sought.has(key)) return;
    this.#sought.add(key);
    void this.#lookSoon();
  }

  /** The film with that key has been closed, or something's changed on the first screen, so there's nothing to wait for. */
  hurry(closed?: string): void {
    if (closed) this.#newest.delete(closed);
    if (closed && this.#ready?.here.key === closed) this.#ready = null;
    if (this.#state.account) this.#syncIn(300);
  }

  /** Sends anything that's still waiting, such as when the app's about to close. */
  async finish(limit: number): Promise<void> {
    const { problem, films } = this.#state;
    if (problem || !films.some(({ status }) => status === 'syncing')) return;
    await Promise.race([this.sync(), new Promise((resolve) => setTimeout(resolve, limit))]);
  }

  #syncIn(time: number): void {
    clearTimeout(this.#afterChange);
    this.#afterChange = setTimeout(() => void this.sync(), Math.max(0, time));
  }

  #lookSoon(): Promise<void> {
    if (!this.#state.account) return Promise.resolve();
    this.#next ??= this.#inTurn(() => {
      this.#next = null;
      return this.#lookAtAll();
    });
    return this.#next;
  }

  // What you've chosen

  /** Keeps a film in both places from now on, or leaves it as it is in each. */
  keep(film: string, isOn: boolean): Promise<void> {
    this.#change((notes) => {
      notes.choices[film] = isOn;
    });
    this.#setFilm(film, { status: isOn ? 'syncing' : 'off', trouble: null });
    return this.sync();
  }

  /** You've deleted a film here, and maybe from Google Drive as well. */
  removed({ id: film, key }: { id: string; key: string }, isEverywhere: boolean): void {
    if (!this.#state.account) return;
    // Another copy of a film that's still here has nothing to do with the one in Google Drive.
    if (this.#state.films.some((one) => one.key === key && one.status === 'copy')) return this.hurry();
    if (isEverywhere) this.#deleted.add(film);
    this.#change((notes) => {
      const file = notes.films[film]?.file;
      if (isEverywhere && file) notes.toBin.push(file);
      if (isEverywhere) delete notes.choices[film];
      else notes.choices[film] = false;
      forgetFilm(notes, film);
    });
    this.hurry();
  }

  /** Reads both versions of a film that was changed in both places. */
  async look(film: string): Promise<LookResult> {
    try {
      return await this.#inTurn(async () => {
        const { here, other } = await this.#choosing(film);
        const mine = await this.need.films.read(here);
        if (!mine) throw new MovedOn();
        return { kind: 'read', here: unpackFilm(mine), there: unpackFilm(await this.#readOther(other)), version: other.head };
      });
    } catch (error) {
      return { kind: 'problem', message: error instanceof MovedOn ? 'It isn’t different any more.' : this.#explain(error) };
    }
  }

  /** Does what you've chosen about a film. `version` is the one in Google Drive that you saw. Gives back a message if it couldn't be done. */
  async settle(film: string, answer: Settled, version?: string): Promise<string | null> {
    try {
      await this.#inTurn(() => this.#settle(film, answer, version));
      return null;
    } catch (error) {
      if (error instanceof MovedOn) return 'It’s been changed again since then, so have another look before you choose.';
      return this.#explain(error);
    } finally {
      // The one you chose is about to be swapped into the window, and then it syncs.
      if (this.#ready?.here.id !== film) void this.sync();
    }
  }

  async #settle(film: string, answer: Settled, version?: string): Promise<void> {
    const { films } = this.need;
    if (answer === 'remove-here' || answer === 'keep-here' || answer === 'put-back') {
      const here = answer === 'remove-here' && (await this.#pairUp()).find(({ id }) => id === film)?.here;
      if (here) await this.#changing(films.remove(here));
      this.#change((notes) => {
        forgetFilm(notes, film);
        if (answer === 'remove-here') delete notes.choices[film];
        else notes.choices[film] = answer === 'put-back';
      });
      if (answer !== 'remove-here') return this.#setFilm(film, { status: answer === 'put-back' ? 'syncing' : 'off', trouble: null });
      const gone = this.#find(film);
      return this.#set({ films: this.#state.films.filter((one) => one !== gone) });
    }

    const { here, other } = await this.#choosing(film);
    if (other.head !== version) throw new MovedOn();
    const bytes = await this.#readOther(other);
    if (answer === 'there') {
      if ((await this.#replace(here, other, bytes)) === 'busy') throw new Error('it’s open in another tab, so close it there first');
      return;
    }
    let separate: string | null = null;
    if (answer === 'both') {
      const name = nameFromDrive(here.name);
      const parts = separateFilm(unpackFilm(bytes), name);
      await this.#changing(films.add(name, packFilm(parts)));
      separate = readIndex(parts).id;
    } else if (this.#notes.backedUp[film] !== other.head) {
      await films.backUp({ id: film, name: nameFromDrive(here.name) }, bytes);
    }
    this.#change((notes) => {
      if (separate) notes.choices[separate] = true;
      // From here on, it's as if the one here was made from the other, so it's the one that goes up.
      markSame(notes, here, other);
    });
    this.#setFilm(film, { status: 'syncing', trouble: null });
  }

  /** The two versions you're choosing between. */
  async #choosing(film: string): Promise<{ here: LocalFilm; other: Other }> {
    const entry = (await this.#pairUp()).find(({ id }) => id === film);
    if (!entry?.here || entry.step !== 'conflict') throw new MovedOn();
    return { here: entry.here, other: this.#otherOf(entry) };
  }

  #otherOf({ id, there }: Pick<Entry, 'id' | 'there'>): Other {
    const lost = this.#notes.lost[id];
    return lost ? { ...lost, now: null } : { file: there!.id, head: there!.head, label: there!.label!, now: there };
  }

  async #readOther({ file, head, now }: Omit<Other, 'label'>): Promise<Uint8Array> {
    if (this.#other?.head !== head) {
      this.#other = { head, bytes: await (now ? this.#fetch(now) : this.need.drive.readVersion(file, head)) };
    }
    return this.#other.bytes;
  }

  /** Reads a film from Google Drive, as long as all of it can be opened here. */
  async #fetch(file: DriveFile): Promise<Uint8Array> {
    const bytes = await this.need.drive.read(file);
    try {
      checkFilm(bytes);
    } catch (error) {
      this.#unreadable.set(file.id, { head: file.head, message: this.#explain(error) });
      throw error;
    }
    return bytes;
  }

  /**
   * Swaps in the newer version of the film that's open, now that the window says it's a good moment.
   * `from` is what it was changed on. `swap` gives back null if the film's changed since.
   */
  async take(
    key: string,
    swap: (newer: { bytes: Uint8Array; version: string; name: string; from: string }) => Promise<{ key: string; name: string } | null>,
  ): Promise<boolean> {
    const ready = this.#ready;
    if (ready?.here.key !== key) return false;
    this.#ready = null;
    const { here, other, bytes } = ready;
    const note = this.#notes.films[here.id];
    // If it's been renamed there too, it gets its new name at the same time.
    const isRenamed = note && other.now && other.now.name !== note.nameThere && here.name === note.nameHere;
    const name = isRenamed ? other.now!.name : here.name;
    const now = await swap({ bytes, version: here.revision, name, from: other.label.from });
    if (now) {
      this.#newest.delete(here.key);
      this.#change((notes) => {
        markSame(notes, { ...here, ...now }, other);
        if (isRenamed) Object.assign(notes.films[here.id]!, { nameHere: now.name, nameThere: name });
      });
      this.#setFilm(here.id, { ...now, status: 'synced', trouble: null });
    }
    void this.sync();
    return now !== null;
  }

  // Looking at both places

  async #lookAtAll(): Promise<void> {
    const person = this.#state.account;
    if (!person) return;
    const hasLeft = () => this.#state.account?.id !== person.id;
    clearTimeout(this.#afterSlip);
    if (this.#dueAt === 0) {
      clearTimeout(this.#afterChange);
      this.#changedAt = 0;
    }
    this.#lookedAt = Date.now();
    this.#deleted.clear();
    this.start();
    // Someone else has signed in, or out, in another tab.
    if (hasLeft()) return void this.sync();
    let isFull = false;
    let isUnfinished = false;
    try {
      if (this.#state.films.length === 0) await this.#showKnown();
      const entries = await this.#findAll();
      if (hasLeft()) return;
      this.#hasLooked = true;
      this.#show(entries);
      for (const entry of entries) {
        try {
          await this.#bring(entry, isFull);
        } catch (error) {
          if (isForAll(error)) throw error;
          const kind = error instanceof DriveError ? error.kind : null;
          if (kind === 'full') isFull = true;
          if (error instanceof MovedOn || kind === 'gone' || kind === 'damaged') isUnfinished = true;
          else this.#showProblem(entry, this.#explain(error));
        }
        if (hasLeft()) return;
      }
      const lastSynced = Date.now();
      this.need.memory.change((memory) => {
        memory.lastSynced = lastSynced;
      });
      this.#set({ lastSynced, problem: isFull ? { kind: 'full', message: new DriveError('full').message } : null });
    } catch (error) {
      if (hasLeft()) return;
      const kind = error instanceof DriveError ? error.kind : 'failed';
      isUnfinished = kind === 'busy' || !isForAll(error);
      this.#set({ problem: { kind, message: this.#explain(error) } });
    }
    this.#slips = isUnfinished ? this.#slips + 1 : 0;
    if (!isUnfinished) return;
    const time = Math.min(15 * minutes, 2 ** Math.min(this.#slips, 10) * 2.5 * seconds);
    this.#afterSlip = setTimeout(() => void this.#lookSoon(), time);
  }

  async #findAll(): Promise<Entry[]> {
    const { drive } = this.need;
    for (const file of this.#notes.toBin) {
      await drive.trash(file);
      this.#change((notes) => {
        notes.toBin = notes.toBin.filter((one) => one !== file);
      });
    }
    const { folder, films } = await drive.list();
    for (const file of films) file.label ??= await this.#lookInside(file);
    this.#folder = folder;
    this.#there = films;
    return this.#pairUp();
  }

  /** Finds out what's in a file that doesn't say, or that's been replaced by hand. */
  async #lookInside(file: DriveFile): Promise<FilmLabel | null> {
    const known = this.#looked.get(file.id);
    if (known?.head === file.head) return known.label;
    let label: FilmLabel | null = null;
    try {
      label = labelFor(lookInside(await this.need.drive.read(file)), '');
    } catch (error) {
      // If it isn't a film, it's left alone.
      if (isForAll(error)) throw error;
      if (!(error instanceof FilmFileError)) return null;
    }
    this.#looked.set(file.id, { head: file.head, label });
    return label;
  }

  async #pairUp(): Promise<Entry[]> {
    const here = await this.need.films.list();
    const { films: notes, toBin } = this.#notes;
    const files = this.#there.filter(({ id }) => !toBin.includes(id));
    const ids = new Set([...here.map(({ id }) => id), ...files.flatMap(({ label }) => label?.film ?? []), ...Object.keys(notes)]);
    const entries = [...ids].map((id): Entry => {
      const note = notes[id];
      const mine = here.filter((film) => film.id === id);
      const isRight = [
        (film: LocalFilm) => film.key === note?.key,
        (film: LocalFilm) => film.revision === note?.revision,
        (film: LocalFilm) => film.isInFolder,
        () => true,
      ].find((is) => mine.some(is));
      const film = (isRight && mine.find(isRight)) ?? null;
      // They're in order with the oldest first, so every computer chooses the same one.
      const there = files.find(({ label }) => label?.film === id) ?? null;
      return { id, here: film, there, copies: mine.filter((one) => one !== film), ...this.#nextFor(id, film, there) };
    });
    const editedAt = ({ here, there }: Entry) => here?.editedAt ?? there?.label?.editedAt ?? 0;
    return entries.sort((a, b) => editedAt(b) - editedAt(a));
  }

  #nextFor(id: string, here: LocalFilm | null, there: DriveFile | null): Pick<Entry, 'step' | 'problem'> {
    const { films, choices, lost } = this.#notes;
    const note = films[id] ?? null;
    const isKept = choices[id] ?? (note !== null || !here || (here.isInFolder && this.need.keepsNew()));
    if (here?.isAway) return { step: 'leave', problem: null };
    const unreadable = there && this.#unreadable.get(there.id);
    if (isKept && unreadable && unreadable.head === there.head) return { step: 'leave', problem: unreadable.message };
    if (isKept && here && lost[id]) return { step: 'conflict', problem: null };
    return { step: nextStep({ here, there: there && { file: there.id, revision: there.label!.revision }, note, isKept }), problem: null };
  }

  /** Until Google Drive can be reached, shows how each film was doing last time. */
  async #showKnown(): Promise<void> {
    const { films: notes } = this.#notes;
    const films = (await this.#pairUp()).flatMap((entry) => {
      const { id, here, step } = entry;
      const note = notes[id];
      const isSame = here !== null && note?.revision === here.revision && this.#isNewest(here);
      return this.#describe(entry, Boolean(note), step === 'leave' ? 'off' : isSame ? 'synced' : 'syncing');
    });
    this.#set({ films });
  }

  /** Shows how each film's going, before any of them move. */
  #show(entries: Entry[]): void {
    const films = entries.flatMap((entry) => {
      const { id, here, there, step, problem } = entry;
      const isThere = there !== null;
      if (problem) return this.#describe(entry, isThere, 'attention', { kind: 'problem', message: problem });
      if (step === 'leave') return this.#describe(entry, isThere, 'off');
      if (step === 'same' || step === 'note') return this.#describe(entry, isThere, here && this.#isNewest(here) ? 'synced' : 'syncing');
      // Something that needed you still does, until it's been looked at again.
      const before = this.#find(id);
      const isWaiting = before?.status === 'attention' || before?.status === 'newer';
      return isWaiting ? this.#describe(entry, isThere, before.status, before.trouble) : this.#describe(entry, isThere, 'syncing');
    });
    const elsewhere = entries.flatMap(({ id, here, there, step, problem }): FilmElsewhere[] =>
      !here && there && step === 'leave' ? [{ id, name: there.name, editedAt: there.label!.editedAt, problem }] : [],
    );
    const coming = entries.filter(({ step }) => step === 'download').length;
    // It's been reached, so whatever was wrong isn't now. Only sending something shows whether it's still full.
    const { problem } = this.#state;
    this.#set({ films, elsewhere, coming, problem: problem?.kind === 'full' ? problem : null });
  }

  /** A film that's here, and any copies of it, ready to show. */
  #describe({ id, here, copies }: Entry, isThere: boolean, status: FilmInDrive['status'], trouble: FilmInDrive['trouble'] = null): FilmInDrive[] {
    if (!here) return [];
    const film: FilmInDrive = { id, key: here.key, name: here.name, isThere, status, trouble };
    return [
      here.isAway ? { ...film, status: 'away', trouble: null } : film,
      ...copies.map(({ key, name }): FilmInDrive => ({ id, key, name, isThere, status: 'copy', trouble: null })),
    ];
  }

  #showProblem({ id, here, there }: Entry, message: string): void {
    if (here) return this.#setFilm(id, { status: 'attention', trouble: { kind: 'problem', message } });
    if (!there) return;
    const { elsewhere, coming } = this.#state;
    const others = elsewhere.filter((film) => film.id !== id);
    this.#set({
      elsewhere: [...others, { id, name: there.name, editedAt: there.label!.editedAt, problem: message }], coming: Math.max(0, coming - 1),
    });
  }

  /** Whether nothing newer is on its way to a film's file. */
  #isNewest({ key, revision }: Pick<LocalFilm, 'key' | 'revision'>): boolean {
    return (this.#newest.get(key) ?? revision) === revision;
  }

  /** Does whatever's needed to bring one film into step. */
  async #bring(listed: Entry, isFull: boolean): Promise<void> {
    if (listed.step === 'leave') return;
    const isSame = listed.step === 'same' || listed.step === 'note';
    const { id, here, there, step } = isSame ? listed : await this.#lookAgain(listed);
    if (this.#ready?.here.id === id && step !== 'replace') this.#ready = null;
    switch (step) {
      case 'leave':
        return;
      case 'forget':
        return this.#change((notes) => {
          forgetFilm(notes, id);
          delete notes.choices[id];
        });
      case 'note':
      case 'same':
        if (step === 'note') this.#noteSame(here!, there!);
        this.#setFilm(id, { status: this.#isNewest(here!) ? 'synced' : 'syncing', trouble: null });
        await this.#checkUpload(here!);
        return this.#matchNames(here!, there!);
      case 'upload':
        if (isFull) throw new DriveError('full');
        // You're still writing in it, so it waits for you to pause.
        if (this.#newest.has(here!.key) && Date.now() < this.#dueAt) return;
        return this.#upload(here!, there);
      case 'download': {
        const made = await this.#changing(this.need.films.add(there!.name, await this.#fetch(there!)));
        this.#change((notes) => noteFilm(notes, id, made, there!, there!.label!.revision));
        const { films, coming } = this.#state;
        return this.#set({ films: [...films, { id, ...made, isThere: true, status: 'synced', trouble: null }], coming: Math.max(0, coming - 1) });
      }
      case 'replace': {
        const isReady = this.#ready?.here.id === id && this.#ready.other.head === there!.head;
        const bytes = isReady ? this.#ready!.bytes : await this.#fetch(there!);
        // If it's open in another tab, that one brings it in.
        if ((await this.#replace(here!, this.#otherOf({ id, there }), bytes)) === 'done') await this.#matchNames(here!, there!);
        return;
      }
      case 'conflict':
        return this.#askAbout(here!, this.#otherOf({ id, there }));
      case 'deleted':
        return this.#setFilm(id, { isThere: false, status: 'attention', trouble: { kind: 'deleted' } });
    }
  }

  /** Google's list can be a few seconds behind, so a film that's about to change is looked at again by itself. */
  async #lookAgain(entry: Entry): Promise<Entry> {
    const { id, here } = entry;
    const { films, toBin } = this.#notes;
    const file = entry.there?.id ?? films[id]?.file;
    if (!file || toBin.includes(file)) return entry;
    const now = await this.need.drive.look(file);
    if (now) now.label ??= await this.#lookInside(now);
    const there = now?.label?.film === id ? now : null;
    return { ...entry, there, ...this.#nextFor(id, here, there) };
  }

  async #upload(here: LocalFilm, there: DriveFile | null): Promise<void> {
    const { drive, films, device } = this.need;
    const { id, name } = here;
    const bytes = await films.read(here);
    if (!bytes) throw new MovedOn();
    const label = labelFor(lookInside(bytes), device);
    if (label.film !== id) throw new MovedOn();
    // If an older copy's been put back here by hand, the newer one is worth keeping too.
    if (there && label.editedAt < there.label!.editedAt) await films.backUp({ id, name: nameFromDrive(name) }, await drive.read(there));

    const isNamed = there === null || this.#notes.films[id]?.nameHere !== name;
    const place = there ? { file: there.id } : { folder: (this.#folder ??= await drive.makeFolder()) };
    const saved = await drive.save(place, { bytes, label, ...(isNamed && { name }) });
    this.#change((notes) => {
      if (this.#deleted.has(id)) return notes.toBin.push(saved.id);
      noteFilm(notes, id, here, saved, label.revision);
      if (isNamed) Object.assign(notes.films[id]!, { nameHere: name, nameThere: saved.name });
      if (there) notes.unchecked[id] = { file: saved.id, before: there.head, mine: saved.head };
    });
    this.#setFilm(id, { isThere: true, status: this.#isNewest({ key: here.key, revision: label.revision }) ? 'synced' : 'syncing', trouble: null });
    await this.#checkUpload(here);
    await this.#matchNames(here, saved);
  }

  /**
   * Google Drive keeps whatever comes last. So if another computer's version landed in the moment
   * between looking and sending, this finds it, brings it back, and asks.
   */
  async #checkUpload(here: LocalFilm): Promise<void> {
    const { id } = here;
    const check = this.#notes.unchecked[id];
    if (!check) return;
    const versions = await this.need.drive.versions(check.file);
    const [before, mine] = [versions.indexOf(check.before), versions.indexOf(check.mine)];
    const head = before >= 0 && mine > before + 1 ? versions[mine - 1]! : null;
    let lost: AccountNotes['lost'][string] | null = null;
    try {
      const { file } = check;
      if (head) lost = { file, head, label: labelFor(lookInside(await this.#readOther({ file, head, now: null })), '') };
    } catch (error) {
      if (isForAll(error)) throw error;
      // It can't be brought back, but the other computer has it, and puts it in its Backups.
    }
    this.#change((notes) => {
      delete notes.unchecked[id];
      if (lost) notes.lost[id] = lost;
    });
    if (lost) await this.#askAbout(here, { ...lost, now: null });
  }

  #noteSame(here: LocalFilm, there: DriveFile): void {
    const { id, revision } = here;
    this.#change((notes) => {
      const before = notes.films[id]?.file;
      noteFilm(notes, id, here, there, revision);
      // Two computers can each send a new film at the same moment. They both go on with the older file, so the other isn't needed.
      const isExtra = (file: DriveFile) => file.id === before && file.id !== there.id && file.label?.film === id && file.label.revision === revision;
      if (this.#there.some(isExtra)) notes.toBin.push(before!);
    });
  }

  /** A new name in one place goes to the other as well. */
  async #matchNames(here: LocalFilm, there: DriveFile): Promise<void> {
    const { id, key, name } = here;
    const { drive, films } = this.need;
    const note = this.#notes.films[id];
    if (!note) return;
    const change = (now: Partial<typeof note>) => this.#change((notes) => Object.assign(notes.films[id] ?? {}, now));
    if (key !== note.key) change({ key });
    if (name !== note.nameHere) {
      if (name !== there.name) await drive.rename(there.id, name);
      return change({ nameHere: name, nameThere: name });
    }
    if (there.name === note.nameThere) return;
    // The list can be a few seconds behind, so it might only be the name from before.
    const now = (await drive.look(there.id))?.name ?? note.nameThere;
    if (now === note.nameThere) return;
    const renamed = await films.rename(here, now);
    if (!renamed) return;
    change({ key: renamed.key, nameHere: renamed.name, nameThere: now });
    this.#set({ changes: this.#state.changes + 1 });
    this.#setFilm(id, renamed);
  }

  /** Puts a version from Google Drive in place of the one here, which goes to Backups first. */
  async #replace(here: LocalFilm, other: Other, bytes: Uint8Array): Promise<'done' | 'open' | 'busy'> {
    const result = await this.need.films.replace(here, bytes);
    if (result === 'changed') throw new MovedOn();
    if (result === 'open') {
      this.#ready = { here, other, bytes };
      this.#setFilm(here.id, { status: 'newer', trouble: null });
    }
    if (result === 'done') {
      this.#newest.delete(here.key);
      this.#change((notes) => markSame(notes, here, other));
      this.#set({ changes: this.#state.changes + 1 });
      this.#setFilm(here.id, { status: 'synced', trouble: null });
    }
    return result;
  }

  /** Backs up both versions, once, then waits for you to choose. */
  async #askAbout(here: LocalFilm, other: Other): Promise<void> {
    const { films, device } = this.need;
    const { id, name, editedAt } = here;
    if (this.#notes.backedUp[id] === undefined) {
      const theirs = await this.#readOther(other);
      const mine = await films.read(here);
      if (!mine) throw new MovedOn();
      await films.backUp({ id, name }, mine);
      await films.backUp({ id, name: nameFromDrive(name) }, theirs);
      this.#change((notes) => {
        notes.backedUp[id] = other.head;
      });
    }
    const there = { at: other.label.editedAt, on: other.label.from };
    this.#setFilm(id, { status: 'attention', trouble: { kind: 'conflict', version: other.head, here: { at: editedAt, on: device }, there } });
  }

  // Keeping track

  get #notes(): AccountNotes {
    const { account, accounts } = this.need.memory.read();
    return (account && accounts[account.id]) || noNotes();
  }

  #change(change: (notes: AccountNotes) => unknown): void {
    this.need.memory.change(({ account, accounts }) => {
      if (account) change((accounts[account.id] ??= noNotes()));
    });
  }

  /** Waits for something that changes the films here, so the first screen knows to look again. */
  async #changing<Result>(work: Promise<Result>): Promise<Result> {
    const result = await work;
    this.#set({ changes: this.#state.changes + 1 });
    return result;
  }

  #find(id: string): FilmInDrive | undefined {
    return this.#state.films.find((film) => film.id === id && film.status !== 'copy');
  }

  #setFilm(id: string, change: Partial<FilmInDrive>): void {
    const film = this.#find(id);
    const now = { ...film, ...change } as FilmInDrive;
    if (!film || JSON.stringify(now) === JSON.stringify(film)) return;
    this.#set({ films: this.#state.films.map((one) => (one === film ? now : one)) });
  }

  #set(change: Partial<DriveState>): void {
    this.#state = { ...this.#state, ...change };
    this.#state.status = this.#statusNow();
    this.need.onState(this.#state);
  }

  #statusNow(): DriveStatus {
    const { account, problem, films, elsewhere, coming } = this.#state;
    const has = (...statuses: FilmInDrive['status'][]) => films.some(({ status }) => statuses.includes(status));
    if (problem) return problem.kind === 'offline' ? 'offline' : problem.kind === 'busy' ? 'syncing' : 'attention';
    if (has('attention') || elsewhere.some((film) => film.problem)) return 'attention';
    return (account && !this.#hasLooked) || coming > 0 || has('syncing', 'newer') ? 'syncing' : 'synced';
  }

  #explain(error: unknown): string {
    if (error instanceof DriveError || error instanceof FilmFileError) return error.message;
    return this.need.films.explain(error);
  }

  /** One thing at a time, so two looks can never get in each other's way. */
  #inTurn<Result>(work: () => Promise<Result>): Promise<Result> {
    const { alone = (work) => work() } = this.need;
    const result = this.#queue.then(() => alone(work));
    this.#queue = result.catch(() => {});
    return result;
  }
}

/** Notes that the one here is the same as a version in Google Drive, or was made from it. */
function markSame(notes: AccountNotes, here: LocalFilm, { now, label }: Other): void {
  if (now) return noteFilm(notes, here.id, here, now, label.revision);
  // It had been written over in Google Drive, so what's here now goes back up.
  delete notes.lost[here.id];
  delete notes.backedUp[here.id];
}
