import { formatCount } from '../shared/count';
import type { DriveProblem } from '../shared/drive/problems';
import type { DriveBridge, DriveState, DriveStatus, FilmInDrive, Settled } from '../shared/drive/state';
import { placeWords } from '../shared/drive/words';
import { isWebsite } from '../shared/platform';
import { joinWithAnd } from '../shared/script/credits';
import type { App } from './app';
import { formatWhen } from './components/format';
import { isTextField } from './field-history';
import type { Session } from './session';
import { Store } from './store';

/** What a badge says about one film or all of them, and what it means. */
export interface Badge {
  /** "here" is a film that's only on this device. */
  status: DriveStatus | 'here';
  /** What's going on, and when it last synced. */
  text: string;
  /** What puts it right, if something needs you. */
  fix: { name: string; run: () => void } | null;
}

export const statusNames: Record<DriveStatus, string> = {
  synced: 'Synced', syncing: 'Syncing', offline: 'Offline', attention: 'Needs attention',
};

export const thisDevice = isWebsite ? 'this browser' : 'this computer';

const second = 1000;
/** How long everything has to be still before another version's swapped in. It's longer if you're in the middle of a box. */
const stillFor = { script: 1.5 * second, box: 15 * second };

const signInProblems = new Set<DriveProblem>(['sign-in', 'no-permission']);

/** Google Drive, as the window shows it. */
export class DriveView {
  readonly state: Store<DriveState>;
  /** The last time anything was pressed, typed or scrolled. */
  #touchedAt = -Infinity;
  #waiting: ReturnType<typeof setTimeout> | undefined;
  /** What you've been told about the film that's open, so it's only said once. */
  #told = '';

  constructor(
    private readonly app: App,
    readonly bridge: DriveBridge,
    start: DriveState,
  ) {
    this.state = new Store(start);
    bridge.onState((state) => this.#follow(state));
    window.addEventListener('online', () => bridge.wake());
    const touched = () => {
      this.#touchedAt = performance.now();
    };
    for (const kind of ['keydown', 'input', 'pointerdown', 'pointerup', 'wheel', 'touchmove', 'dragover']) {
      document.addEventListener(kind, touched, { capture: true, passive: true });
    }
    // The website's just been opened again by Google's page, so this finishes signing in.
    if (isWebsite && start.isSigningIn) void this.signIn();
  }

  // How it's going

  filmAt(key: string): FilmInDrive | null {
    return this.state.value.films.find((film) => film.key === key) ?? null;
  }

  /** Whether a film's kept the same here and in Google Drive. */
  isKept(key: string): boolean {
    const film = this.filmAt(key);
    return film !== null && !['off', 'copy', 'away'].includes(film.status) && film.trouble?.kind !== 'deleted';
  }

  /** Whether there's a version of a film in Google Drive, even if it isn't the newest. */
  isThere(key: string): boolean {
    const film = this.filmAt(key);
    return film !== null && film.isThere && film.status !== 'copy';
  }

  /** Whether Google has to be asked again who you are, before anything can sync. */
  get needsSignIn(): boolean {
    const { problem } = this.state.value;
    return problem !== null && signInProblems.has(problem.kind);
  }

  /** How all your films are going. Null when nobody's signed in. */
  get badge(): Badge | null {
    const { account, status, problem, films, elsewhere, coming } = this.state.value;
    if (!account) return null;
    if (problem) return this.#badgeForAll();
    const troubled = films.filter(({ trouble }) => trouble);
    if (troubled.length === 1) return this.#badgeForFilm(troubled[0]!);
    const count = troubled.length + elsewhere.filter((film) => film.problem).length;
    const text =
      count > 0
        ? `${formatCount(count, 'film')} ${count === 1 ? 'needs' : 'need'} you to have a look. The first screen lists them.`
        : status === 'synced'
          ? 'Your films are the same here and in your Google Drive.'
          : coming > 0
            ? `Bringing ${formatCount(coming, 'film')} here from your Google Drive.`
            : 'Checking that your films are the same here and in your Google Drive.';
    return this.#badge(status, text);
  }

  /** The same for one film, by its key. Null when there's nothing to say about it. */
  badgeFor(key: string): Badge | null {
    const { account, status, problem } = this.state.value;
    if (!account) return null;
    const film = this.filmAt(key);
    if (!film) return status === 'synced' ? null : this.badge;
    switch (film.status) {
      case 'copy':
        return { status: 'here', text: 'This is another copy of a film that’s already kept in Google Drive, so it only stays where it is.', fix: null };
      case 'off':
      case 'away':
        return { status: 'here', text: `This film is only on ${thisDevice}. It isn’t kept in Google Drive.`, fix: null };
      case 'synced':
        if (problem && problem.kind !== 'full') return this.#badgeForAll();
        return this.#badge('synced', 'The newest version is in your Google Drive.');
      case 'attention':
        return this.#badgeForFilm(film);
    }
    if (problem) return this.#badgeForAll();
    const text =
      film.status === 'newer'
        ? 'There’s a newer version in your Google Drive. It’s swapped in as soon as you pause for a moment.'
        : 'Your latest changes are on their way to your Google Drive.';
    return this.#badge('syncing', text);
  }

  #badgeForAll(): Badge {
    const { status, problem } = this.state.value;
    return this.#badge(status, problem!.message, this.needsSignIn ? { name: 'Sign In Again', run: () => void this.signIn() } : null);
  }

  #badgeForFilm(film: FilmInDrive): Badge {
    const fix = film.trouble?.kind === 'problem' ? null : { name: 'Choose What to Do…', run: () => void this.choose([film]) };
    return this.#badge('attention', troubleWords(film), fix);
  }

  #badge(status: DriveStatus, text: string, fix: Badge['fix'] = null): Badge {
    const { lastSynced } = this.state.value;
    return { status, text: lastSynced === null ? text : `${text} Last synced ${whenWords(lastSynced)}.`, fix };
  }

  #follow(state: DriveState): void {
    const { changes } = this.state.value;
    this.state.set(state);
    if (state.changes !== changes) void this.app.refreshHome();
    const session = this.app.session.value;
    const film = session && this.filmAt(session.key.value);
    if (film?.status === 'newer') this.#waitToSwap();
    if (!film?.trouble || film.trouble.kind === 'problem') return;
    const about = `${film.id} ${JSON.stringify(film.trouble)}`;
    if (about === this.#told) return;
    this.#told = about;
    this.app.say(troubleWords(film), { name: 'Choose What to Do…', run: () => void this.choose([film]) });
  }

  // A newer version of the film that's open

  /** Swaps it in once you've stopped for a moment, so nothing moves while you're in the middle of something. */
  #waitToSwap(): void {
    if (this.#waiting !== undefined) return;
    const look = async () => {
      const session = this.app.session.value;
      if (!session || this.filmAt(session.key.value)?.status !== 'newer') return void (this.#waiting = undefined);
      if (!this.#isBusy(session)) await this.app.takeNewer();
      this.#waiting = setTimeout(look, 0.5 * second);
    };
    this.#waiting = setTimeout(look);
  }

  #isBusy(session: Session): boolean {
    const field = document.activeElement;
    const isInBox = isTextField(field) && field.value !== '';
    const isStill = performance.now() - this.#touchedAt > stillFor[isInBox ? 'box' : 'script'];
    return !isStill || this.app.dialog.value !== null || session.unsavedChange() !== null;
  }

  // What you can do

  async signIn(): Promise<void> {
    // The website sometimes has to leave this page for Google's. There's no waiting for this first,
    // because browsers only let a window open straight after a click.
    void this.app.session.value?.save();
    const message = await this.bridge.signIn();
    const { account } = this.state.value;
    const isIn = account !== null && !this.needsSignIn;
    if (message) {
      const isFromSettings = this.app.dialog.value?.kind === 'settings';
      this.app.dialog.set({ kind: 'message', title: isIn ? 'You’re signed in' : 'That didn’t work', text: message, isFromSettings });
    } else if (isIn) this.app.say(`Signed in as ${account.email}.`);
  }

  async signOut(): Promise<void> {
    await this.bridge.signOut();
    this.app.say(`Signed out. Your films are all still on ${thisDevice}, and in your Google Drive.`);
  }

  /** What you've just written goes too. */
  async syncNow(): Promise<void> {
    if (this.needsSignIn) return this.signIn();
    await this.app.session.value?.save();
    await this.bridge.sync();
  }

  /** Keeps a film in Google Drive, or only on this device. */
  async keep({ id, name }: { id: string; name: string }, isOn: boolean): Promise<void> {
    this.app.say(isOn ? `“${name}” is kept in Google Drive now.` : `“${name}” is only kept on ${thisDevice} now. The one in Google Drive stays as it is.`);
    await this.bridge.keep(id, isOn);
  }

  /** Asks what you'd like to do about a film that needs you, or a few that have all gone from Google Drive. */
  async choose(films: FilmInDrive[]): Promise<void> {
    const { app } = this;
    const [film] = films;
    if (!film) return;
    if (film.trouble?.kind === 'problem') return this.syncNow();
    if (film.trouble?.kind === 'conflict') {
      await app.session.value?.save();
      return app.dialog.set({ kind: 'versions', film: film.id, isFromSettings: app.dialog.value?.kind === 'settings' });
    }
    const isFromSettings = app.dialog.value?.kind === 'settings';
    const isOne = films.length === 1;
    const names = joinWithAnd(films.map(({ name }) => `“${name}”`));
    const answer = await app.ask({
      title: `${isOne ? names : formatCount(films.length, 'film')} ${isOne ? 'isn’t' : 'aren’t'} in Google Drive any more`,
      text: `${isOne ? 'It was' : `${names} were`} deleted there. ${isOne ? 'It’s' : 'They’re'} still on ${thisDevice}, just as you left ${isOne ? 'it' : 'them'}.`,
      choices: [
        ['later', 'Decide Later'],
        ['remove-here', 'Delete Here Too'],
        ['keep-here', 'Keep Only Here'],
        ['put-back', 'Put Back in Google Drive'],
      ],
      onCancel: 'later',
    });
    if (isFromSettings) app.dialog.set({ kind: 'settings' });
    if (answer === 'later') return;
    // Its file can't go while you're in it.
    const isOpen = films.some(({ key }) => key === app.session.value?.key.value);
    if (answer === 'remove-here' && isOpen) await app.goHome();
    if (answer === 'remove-here' && isOpen && app.session.value) return;
    for (const { id } of films) {
      const problem = await this.bridge.settle(id, answer as Settled);
      if (problem) return app.dialog.set({ kind: 'message', title: 'That didn’t work', text: problem, isFromSettings });
    }
  }

  /**
   * Carries on with one of two versions, or keeps both. `version` is the one in Google Drive that you
   * saw. Gives back a message if it couldn't be done.
   */
  async settle(film: FilmInDrive, answer: 'here' | 'there' | 'both', version: string): Promise<string | null> {
    const { app } = this;
    const problem = await this.bridge.settle(film.id, answer, version);
    if (problem) return problem;
    app.dialog.set(null);
    const said = {
      here: `Carrying on with the one from ${thisDevice}. The other one is in Backups.`,
      there: `Carrying on with the one from Google Drive. The one from ${thisDevice} is in Backups.`,
      both: 'Kept both. The one from Google Drive is a film of its own now.',
    }[answer];
    const isOpen = film.key === app.session.value?.key.value;
    // It's just what you asked for, so there's no need to wait.
    if (!(answer === 'there' && isOpen && (await app.takeNewer(said)))) app.say(said);
    return null;
  }
}

/** "today at 9:30 am", for the middle of a sentence. */
export const whenWords = (at: number) => formatWhen(at).replace(/^(Today|Yesterday)/, (day) => day.toLowerCase());

/** What's happened to a film that needs you. */
export function troubleWords({ name, trouble }: FilmInDrive): string {
  if (trouble?.kind === 'conflict') return `“${name}” was changed here and ${placeWords(trouble.there)}. Both versions are safe, so choose which one to carry on with.`;
  if (trouble?.kind === 'deleted') return `“${name}” was deleted from Google Drive. It’s still on ${thisDevice}.`;
  return trouble?.message ?? '';
}
