import { type Fetch, GoogleDrive } from '../shared/drive/google-drive';
import { type DriveMemory, type MemoryStore, noMemory } from '../shared/drive/memory';
import { ChangedMind, DriveError } from '../shared/drive/problems';
import type { DriveBridge, DriveState, LookResult, Settled } from '../shared/drive/state';
import { DriveSync } from '../shared/drive/sync';
import { filmsHere, type Tab } from './films-here';
import { type GoogleSignIn, SharedPass } from './google';
import type { Library } from './library';
import { readSettings } from './settings';

/** How often it looks for changes from your other devices, while you're using the website. */
const often = 60_000;

interface Needs extends Tab {
  /** Waits for anything that's being saved. */
  saving: () => Promise<void>;
}

const askGoogle: Fetch = (address, init) => fetch(address, { ...init, credentials: 'omit', cache: 'no-store' });
const isInFront = () => document.visibilityState === 'visible';

/** Google Drive on the website. Your films go straight from this browser to Google, and nowhere else. */
export class BrowserDrive implements DriveBridge {
  readonly syncing: DriveSync;
  readonly #memory = new BrowserMemory();
  readonly #pass: SharedPass;
  #listener: ((state: DriveState) => void) | null = null;

  constructor(
    private readonly google: GoogleSignIn,
    library: Library,
    private readonly need: Needs,
  ) {
    this.#pass = new SharedPass({
      account: () => this.#memory.read().account?.id ?? null,
      onNew: () => this.#follow(true),
    });
    this.syncing = new DriveSync({
      drive: new GoogleDrive(this.#pass, askGoogle),
      films: filmsHere(library, need),
      memory: this.#memory,
      device: 'website',
      keepsNew: () => readSettings().keepInDrive,
      onState: (state) => {
        this.#listener?.(state);
        // It's only a click to put right, and Google's window opens faster with this ready.
        if (state.problem?.kind === 'sign-in') void this.google.prepare().catch(() => {});
      },
      // Tabs take turns, so two never do the same work at once.
      alone: (work) => (navigator.locks ? navigator.locks.request('google drive', work) : work()),
    });
    this.syncing.start();
  }

  /** When you've just come back from Google's page, the window carries on signing in from there. */
  get state(): DriveState {
    const { state } = this.syncing;
    return { ...state, isSigningIn: state.isSigningIn || this.google.hasAnswer };
  }

  onState(listener: (state: DriveState) => void): void {
    this.#listener = listener;
    listener(this.state);
    if (!this.google.hasAnswer) void this.syncing.sync();
    setInterval(() => isInFront() && this.syncing.wake(), often);
    window.addEventListener('focus', () => this.syncing.wake());
    document.addEventListener('visibilitychange', () => {
      if (isInFront()) this.syncing.wake();
      else this.#sendNow();
    });
    window.addEventListener('storage', ({ key }) => key === memoryPlace && this.#follow(false));
  }

  /** Another tab has signed in or out, or has a new pass. */
  #follow(hasPass: boolean): void {
    const before = this.syncing.state.account?.id;
    this.syncing.start();
    if (hasPass || this.syncing.state.account?.id !== before) void this.syncing.sync();
  }

  async signIn(): Promise<string | null> {
    if (this.syncing.state.isSigningIn) {
      this.openSignIn();
      return null;
    }
    this.syncing.setSigningIn(true);
    try {
      const { token, until } = await this.google.signIn(this.#memory.read().account?.email ?? null, this.need.saving);
      const account = await new GoogleDrive({ token: async () => token }, askGoogle).account();
      await this.syncing.signedIn(account, () => this.#pass.use({ token, until, account: account.id }));
      this.#pass.share();
      return null;
    } catch (error) {
      // Nothing's looked yet if you've just come back from Google's page.
      void this.syncing.sync();
      if (error instanceof ChangedMind) return null;
      return error instanceof DriveError ? error.message : new DriveError('failed').message;
    } finally {
      this.syncing.setSigningIn(false);
    }
  }

  cancelSignIn(): void {
    this.google.cancel();
  }

  openSignIn(): void {
    this.google.askAgain();
  }

  async signOut(): Promise<void> {
    this.syncing.signOut();
    this.#pass.forget();
  }

  sync(): Promise<void> {
    return this.syncing.sync();
  }

  wake(): void {
    this.syncing.wake();
  }

  /** A film that's open has been saved. */
  saved(film: Parameters<DriveSync['saved']>[0], isInFile: boolean): void {
    this.syncing.saved(film, isInFile);
    if (!isInFront()) this.#sendNow();
  }

  /** Sends what's waiting, because there might not be another chance once you've gone somewhere else. */
  #sendNow(): void {
    void this.syncing.finish(0);
  }

  keep(film: string, isOn: boolean): Promise<void> {
    return this.syncing.keep(film, isOn);
  }

  look(film: string): Promise<LookResult> {
    return this.syncing.look(film);
  }

  settle(film: string, answer: Settled, version?: string): Promise<string | null> {
    return this.syncing.settle(film, answer, version);
  }

  showFolder(): void {
    const page = this.syncing.folder ? `/drive/folders/${this.syncing.folder}` : '';
    window.open(`https://drive.google.com${page}`, '_blank', 'noopener');
  }
}

const memoryPlace = 'google drive';

/** What's known about Google Drive, where every tab can see it. There's nothing in it to sign in with. */
class BrowserMemory implements MemoryStore {
  /** Only for when the browser won't keep any more. */
  #unkept: DriveMemory | null = null;

  read(): DriveMemory {
    if (this.#unkept) return structuredClone(this.#unkept);
    try {
      return { ...noMemory(), ...(JSON.parse(localStorage.getItem(memoryPlace) ?? 'null') as Partial<DriveMemory> | null) };
    } catch {
      // Both places are only compared again from the start.
      return noMemory();
    }
  }

  change(change: (memory: DriveMemory) => void): void {
    const memory = this.read();
    change(memory);
    try {
      localStorage.setItem(memoryPlace, JSON.stringify(memory));
      this.#unkept = null;
    } catch {
      this.#unkept = memory;
    }
  }
}
