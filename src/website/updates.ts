import type { UpdateAnswer } from '../shared/bridge';

const minute = 60_000;
const isOffline: UpdateAnswer = { kind: 'problem', message: 'You seem to be offline. Try again once you’re connected.' };

const within = <Result>(time: number, work: Promise<Result>, otherwise: Result): Promise<Result> =>
  Promise.race([work, new Promise<Result>((resolve) => setTimeout(() => resolve(otherwise), time))]);

/** Waits until a new version's all here. False if some of it didn't arrive. */
const arrived = (worker: ServiceWorker) =>
  new Promise<boolean>((resolve) => {
    const look = () => worker.state !== 'installing' && resolve(worker.state !== 'redundant');
    worker.addEventListener('statechange', look);
    look();
  });

/**
 * Swaps in a newer version that's all here, and opens the page again as that. False when another tab
 * still has this one open.
 */
async function takeOver(worker: ServiceWorker): Promise<boolean> {
  const swapped = new Promise<boolean>((resolve) => {
    navigator.serviceWorker.addEventListener('controllerchange', () => resolve(true), { once: true });
  });
  const { port1, port2 } = new MessageChannel();
  const isFree = new Promise<boolean>((resolve) => (port1.onmessage = ({ data }) => resolve(data)));
  worker.postMessage('take over', [port2]);
  if (!(await within(3000, isFree, false)) || !(await within(5000, swapped, false))) return false;
  location.reload();
  return true;
}

/**
 * Starts with the newest version, if one's arrived since. Nothing's open yet, so there's nothing to
 * lose. True means the page is on its way to opening again.
 */
export async function startNewest(): Promise<boolean> {
  try {
    const { waiting } = (await navigator.serviceWorker?.getRegistration()) ?? {};
    return waiting ? await takeOver(waiting) : false;
  } catch {
    return false;
  }
}

/**
 * Keeps the website in the browser so it works without the internet, and looks for newer versions.
 * They're fetched in the background, and only ever used when you say so or when nothing's open.
 */
export class Updates {
  /** Null where the browser doesn't allow it, such as in some private windows. Reloading the page still gets the newest version. */
  #registration: ServiceWorkerRegistration | null = null;
  #lastLook = Date.now();
  #onReady = () => {};
  /** Whether the website opens without the internet yet. */
  offline: 'ready' | 'coming' | 'never' = 'coming';

  constructor() {
    // There's nothing to keep while it's being worked on, because it changes all the time.
    if (import.meta.env.DEV) this.offline = 'never';
    // The page comes first, so it isn't slowed down.
    else if (document.readyState === 'complete') void this.#start();
    else window.addEventListener('load', () => void this.#start(), { once: true });
  }

  /** What to do when a newer version is all here and ready to use. */
  onReady(listener: () => void): void {
    this.#onReady = listener;
    if (this.#registration?.waiting) listener();
  }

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
    if (registration.waiting) this.#onReady();
    registration.active?.postMessage('tidy');
    setInterval(() => void this.#lookAgain(), 60 * minute);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - this.#lastLook > 10 * minute) void this.#lookAgain();
    });
    if (await navigator.serviceWorker.ready) this.offline = 'ready';
  }

  /** Waits for a new version to arrive, and says so once it has. */
  async #follow(): Promise<void> {
    const coming = this.#registration?.installing;
    if (coming && (await arrived(coming)) && this.#registration?.waiting) this.#onReady();
  }

  async #lookAgain(): Promise<void> {
    this.#lastLook = Date.now();
    // Without the internet, it's left for next time.
    await this.#registration?.update().catch(() => {});
  }

  /** Looks right now, and fetches a newer version if there is one. */
  async look(): Promise<UpdateAnswer> {
    if (this.#registration?.waiting) return { kind: 'ready' };
    try {
      const { build } = (await (await fetch('version.json', { cache: 'no-store' })).json()) as { build: string };
      if (build === __BUILD__) return { kind: 'newest' };
    } catch {
      return isOffline;
    }
    if (!this.#registration) return { kind: 'ready' };
    await this.#lookAgain();
    const { installing, waiting } = this.#registration;
    const isHere = waiting ? true : installing ? await within(minute, arrived(installing), false) : false;
    return isHere ? { kind: 'ready' } : { kind: 'problem', message: 'There’s a newer version, but it hasn’t all arrived yet. Try again in a few minutes.' };
  }

  /** Changes to the newest version, once everything's saved. Gives back a message if it can't yet. */
  async use(): Promise<string | null> {
    const { waiting } = this.#registration ?? {};
    if (!waiting) location.reload();
    else if (!(await takeOver(waiting))) return 'It’s open in another tab or window as well. Close that one first, then try again.';
    return null;
  }
}
