import { homepage, version } from '../../package.json';
import type { VersionNotes } from '../shared/updates/notes';
import {
  type BackedUpFilm, type BackupSet, type BringBackAnswer, type InstallAnswer, type NewVersion, noUpdate, type UpdateBridge, type Updated,
  type UpdateState, type Wanted,
} from '../shared/updates/state';
import { isNewer } from '../shared/updates/versions';
import { explain } from './explain';
import type { UpdateBackups } from './update-backups';

const minute = 60_000;
/** How long a page has to be open before the rest of its version is put in charge. */
const settling = 3000;
const place = 'updates';

/** What's in version.json: which copy of the website it is, and what's new in the last few versions. */
export interface AboutWebsite {
  version: string;
  build: string;
  notes: VersionNotes[];
}

/** What a version that's here says about itself. */
interface Here extends AboutWebsite {
  /** Whether a page can open as that one. It can't while another tab has an older one open. */
  isFree: boolean;
}

/** Which copy of the website this browser had last. */
interface Memory {
  version: string;
  build: string;
  /** The newer one it's changing over to, once there's a backup from before it. */
  next?: string;
  /** Whether you were looking at the time. It can change over by itself when nobody is. */
  isSeen?: boolean;
}

const within = <Result, Otherwise>(time: number, work: Promise<Result>, otherwise: Otherwise): Promise<Result | Otherwise> =>
  Promise.race([work, new Promise<Otherwise>((resolve) => setTimeout(() => resolve(otherwise), time))]);

/** Waits until a new version's all here. False if some of it didn't arrive. */
const arrived = (worker: ServiceWorker) =>
  new Promise<boolean>((resolve) => {
    const look = () => worker.state !== 'installing' && resolve(worker.state !== 'redundant');
    worker.addEventListener('statechange', look);
    look();
  });

/** Asks a version that's here what it is. Null if it doesn't answer, or its files have gone. */
function lookAt(worker: ServiceWorker): Promise<Here | null> {
  const { port1, port2 } = new MessageChannel();
  const answer = new Promise<Here | null>((resolve) => (port1.onmessage = ({ data }) => resolve(data)));
  worker.postMessage('about', [port2]);
  return within(3000, answer, null);
}

/** Opens this page again as another version that's all here. */
const openAs = ({ build }: AboutWebsite) => location.replace(`${location.pathname}?build=${encodeURIComponent(build)}${location.hash}`);

/**
 * Starts with the newest version, if one's arrived since. Nothing's open yet, so there's nothing to
 * lose. True means the page is on its way to opening again.
 */
export async function startNewest(): Promise<boolean> {
  try {
    // Only this once, so a bookmark or another tab is never for one version in particular.
    if (new URLSearchParams(location.search).has('build')) {
      history.replaceState(history.state, '', location.pathname + location.hash);
      return false;
    }
    const { waiting, active } = (await navigator.serviceWorker?.getRegistration()) ?? {};
    // If you had another one last time, the browser could have changed over just after it gave this page.
    const before = readMemory();
    const newest = waiting ?? (before && before.build !== __BUILD__ ? active : null);
    const about = newest ? await lookAt(newest) : null;
    if (!about?.isFree || about.build === __BUILD__) return false;
    openAs(about);
    return true;
  } catch {
    return false;
  }
}

function readMemory(): Memory | null {
  try {
    return JSON.parse(localStorage.getItem(place) ?? 'null') as Memory | null;
  } catch {
    return null;
  }
}

function remember(memory: Memory): void {
  try {
    localStorage.setItem(place, JSON.stringify(memory));
  } catch {
    // It only means there might be one more backup than there needs to be.
  }
}

const describe = ({ version: its, build, notes }: AboutWebsite): NewVersion => ({
  id: build,
  version: its,
  at: null,
  notes: notes.filter((one) => isNewer(one.version, version)),
  how: 'reload',
  size: null,
});

interface Needs {
  /** Null when this browser won't keep anything. */
  backups: () => UpdateBackups | null;
  /** Films have been put back, so Google Drive should hear about it. */
  onChange: () => void;
}

/**
 * Keeps the website in the browser so it works without the internet, and looks for newer versions.
 * They're fetched in the background, and only ever used when you say so or when nothing's open.
 */
export class Updates implements UpdateBridge {
  /** Null where the browser doesn't allow it, such as in some private windows. Reloading the page still gets the newest version. */
  #registration: ServiceWorkerRegistration | null = null;
  #lastLook = Date.now();
  #state: UpdateState = noUpdate;
  #listener: (state: UpdateState) => void = () => {};
  readonly #before = readMemory();
  /** Whether the website opens without the internet yet. */
  offline: 'ready' | 'coming' | 'never' = 'coming';

  constructor(private readonly need: Needs) {
    // There's nothing to keep while it's being worked on, because it changes all the time.
    if (import.meta.env.DEV) this.offline = 'never';
    // The page comes first, so it isn't slowed down.
    else if (document.readyState === 'complete') void this.#start();
    else window.addEventListener('load', () => void this.#start(), { once: true });
  }

  /** Whether this browser had another copy of the website last time. */
  get isNewVersion(): boolean {
    return !import.meta.env.DEV && this.#before !== null && this.#before.build !== __BUILD__;
  }

  async begin(): Promise<Updated | null> {
    const { isNewVersion } = this;
    const { version: from = null, next, isSeen = false } = this.#before ?? {};
    const isBackedUp = next === __BUILD__;
    let problem: string | null = null;
    // It might have started with a newer version by itself, and then this is the first chance there's been.
    if (isNewVersion && !isBackedUp) await this.need.backups()?.make(from, version).catch((error) => (problem = explain(error)));
    remember({ version, build: __BUILD__ });
    // Small fixes happen without any fuss, unless you asked for one.
    const isWorthSaying = isNewVersion && (from !== version || (isBackedUp && isSeen) || problem !== null);
    return isWorthSaying ? { from, isDone: true, film: null, problem } : null;
  }

  onState(listener: (state: UpdateState) => void): void {
    this.#listener = listener;
    listener(this.#state);
  }

  #change(change: Partial<UpdateState>): void {
    this.#state = { ...this.#state, ...change };
    this.#listener(this.#state);
  }

  // Finding a newer version

  async #start(): Promise<void> {
    try {
      // Playwright's tests can switch this off, and then there isn't one.
      const registration = (await navigator.serviceWorker.register('service-worker.js', { updateViaCache: 'none' })) as ServiceWorkerRegistration | undefined;
      this.#registration = registration ?? null;
    } catch {
      this.#registration = null;
    }
    const registration = this.#registration;
    if (!registration) return void (this.offline = 'never');
    registration.addEventListener('updatefound', () => void this.#follow());
    void this.#follow();
    void this.#isHere();
    const tidy = () => navigator.serviceWorker.controller?.postMessage({ tidy: __BUILD__ });
    navigator.serviceWorker.addEventListener('controllerchange', tidy);
    tidy();
    setInterval(() => void this.#lookAgain(), 60 * minute);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - this.#lastLook > 10 * minute) void this.#lookAgain();
    });
    if (await navigator.serviceWorker.ready) this.offline = 'ready';
    void this.#lookAgain();
  }

  /** Whether there's a newer version that's all here. */
  get #isReady(): boolean {
    return this.#state.step === 'ready';
  }

  /** Waits for a new version to arrive, and says so once it has. */
  async #follow(): Promise<void> {
    const coming = this.#registration?.installing;
    if (coming && (await arrived(coming))) await this.#isHere();
  }

  /** Says what the version that's waiting is, if there is one. */
  async #isHere(): Promise<void> {
    const { active, waiting } = this.#registration ?? {};
    // On the very first visit there's one waiting for a moment too, but it isn't newer than anything.
    if (!active || !waiting) return;
    const about = await lookAt(waiting);
    // This page can be that one already. Then it only has to be put in charge, once there's a quiet moment.
    if (about?.build === __BUILD__) return void setTimeout(() => waiting.postMessage('take over'), settling);
    const newer = about ? describe(about) : (this.#state.newer ?? describe({ version, build: 'newer', notes: [] }));
    if (this.#state.step !== 'installing') this.#change({ newer, step: 'ready', progress: 1, problem: null });
  }

  async #lookAgain(): Promise<void> {
    this.#lastLook = Date.now();
    // Without the internet, it's left for next time.
    await this.#registration?.update().then(() => this.#change({ lastLooked: Date.now() }), () => {});
  }

  /** Looks right now, and fetches a newer version if there is one. */
  async look(): Promise<void> {
    if (this.#state.isLooking) return;
    this.#change({ isLooking: true, problem: null });
    try {
      const about = (await (await fetch('version.json', { cache: 'no-store' })).json()) as AboutWebsite;
      this.#change({ lastLooked: Date.now() });
      if (about.build !== __BUILD__ && this.#state.step === 'idle') {
        this.#change({ newer: describe(about), step: this.#registration ? 'idle' : 'ready' });
        void this.download();
      }
    } catch {
      // It might have been offline when it looked, but one that's here already can still be used.
      if (!this.#isReady) this.#change({ problem: 'You seem to be offline. Try again once you’re connected.' });
    } finally {
      this.#change({ isLooking: false });
    }
  }

  async download(): Promise<void> {
    if (this.#state.step !== 'idle') return;
    this.#change({ step: 'downloading', problem: null });
    await this.#lookAgain();
    const coming = this.#registration?.installing;
    if (coming) await within(minute, arrived(coming), false);
    await this.#isHere();
    if (!this.#isReady) this.#change({ step: 'idle', problem: 'There’s a newer version, but it hasn’t all arrived yet. Try again in a few minutes.' });
  }

  /** The browser does this by itself, so there's nothing to stop. */
  stopDownload(): void {}

  openPage(): void {
    window.open(`${homepage}/releases`, '_blank', 'noopener');
  }

  // Changing over to it

  /** Everything's saved by now. It's all backed up first, and then the page opens again as the newer version. */
  async install(): Promise<InstallAnswer> {
    const { newer, step } = this.#state;
    if (!newer || step !== 'ready') return { kind: 'problem', message: 'It isn’t all here yet.' };
    const stay = (message: string): InstallAnswer => {
      this.#change({ step: 'ready', problem: message });
      return { kind: 'problem', message };
    };
    this.#change({ step: 'installing', problem: null });
    const backups = this.need.backups();
    let set: BackupSet | undefined;
    try {
      set = await backups?.make(version, newer.version);
    } catch (error) {
      return stay(`Your films couldn’t be backed up, so nothing’s changed. ${explain(error)}`);
    }
    remember({ version, build: __BUILD__, next: newer.id, isSeen: document.visibilityState === 'visible' });
    const problem = await this.#use();
    if (problem === null) return { kind: 'leaving' };
    remember({ version, build: __BUILD__ });
    if (set) await backups!.remove(set.key).catch(() => {});
    return stay(problem);
  }

  /** Opens the page again as the newer version. Gives back a message if it can't yet. */
  async #use(): Promise<string | null> {
    const waiting = this.#registration?.waiting;
    const about = waiting ? await lookAt(waiting) : null;
    if (waiting && !about) return 'It’s taking longer than it should. Try again in a minute.';
    if (about && !about.isFree) return 'It’s open in another tab or window as well. Close that one first, then try again.';
    if (about) openAs(about);
    else location.reload();
    return null;
  }

  // The backups from before each one

  async listSets(): Promise<BackupSet[]> {
    return (await this.need.backups()?.list()) ?? [];
  }

  async lookInSet(key: string): Promise<BackedUpFilm[]> {
    return (await this.need.backups()?.lookIn(key)) ?? [];
  }

  async bringBack(key: string, wanted: Wanted): Promise<BringBackAnswer> {
    return this.#told(await this.need.backups()!.bringBack(key, wanted, version));
  }

  async undoBringBack(undo: string): Promise<BringBackAnswer> {
    return this.#told(await this.need.backups()!.undo(undo));
  }

  #told(answer: BringBackAnswer): BringBackAnswer {
    this.need.onChange();
    return answer;
  }

  /** There isn't a folder to show. */
  showSet(): void {}
}
