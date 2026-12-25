import { driveScope, type SignedIn } from '../shared/drive/google-drive';
import { ChangedMind, DriveError, signInFailed } from '../shared/drive/problems';

// Signing in on the website. A website without a server has nowhere safe to keep a sign-in that lasts,
// so Google has another way for those: its own window asks who you are, then gives this page a pass
// for about an hour. The pass is only ever in memory, so it's gone once you close the website.

/** Lets the website use someone's Google Drive for a while. */
export interface Pass {
  token: string;
  until: number;
  /** Whose it is, by the ID of their account. */
  account: string;
}

/** What Google's page gives back. */
interface Given {
  access_token?: string;
  expires_in?: string | number;
  scope?: string;
  error?: string;
}

/** The part of Google's own script that opens its window, and passes on the answer. */
interface GoogleScript {
  accounts: {
    oauth2: {
      initTokenClient(options: {
        client_id: string;
        scope: string;
        prompt: string;
        login_hint?: string;
        callback: (given: Given) => void;
        error_callback: (error: { type: string }) => void;
      }): { requestAccessToken(): void };
    };
  };
}

const minute = 60_000;
const script = 'https://accounts.google.com/gsi/client';
const page = 'https://accounts.google.com/o/oauth2/v2/auth';
/** Where it's noted that you've gone to Google's page, so only the answer to that counts. */
const place = 'google sign-in';
const longest = 10 * minute;
const unreachable =
  'Google’s sign-in page can’t be reached. Check you’re connected, and that nothing in your browser or on your network is blocking accounts.google.com.';

/** Asks Google who you are. Nothing of Google's is loaded until you've chosen to sign in. */
export class GoogleSignIn {
  #script: Promise<void> | null = null;
  #waiting: { ask: () => void; stop: (reason: Error) => void } | null = null;
  /** What Google's page has just come back with, if this page was opened by it. */
  #answer = takeAnswer();

  /** `id` is what Google knows the website by. */
  constructor(private readonly id: string) {}

  /** Whether you've just come back from Google's page, so there's nothing more to ask. */
  get hasAnswer(): boolean {
    return this.#answer !== null;
  }

  /** Gets Google's script ready. Browsers only let a window open straight after a click, so it helps to have it already. */
  prepare(): Promise<void> {
    this.#script ??= new Promise<void>((resolve, reject) => {
      const element = document.createElement('script');
      element.src = script;
      element.onload = () => resolve();
      element.onerror = () => {
        element.remove();
        this.#script = null;
        reject(new DriveError('offline', unreachable));
      };
      document.head.append(element);
    });
    return this.#script;
  }

  /**
   * Opens Google's window, and waits for you to finish there. `email` is who signed in last time, so
   * that's usually only a moment. `ready` is waited for before this page is left, if it has to be.
   */
  async signIn(email: string | null, ready: () => Promise<unknown>): Promise<Omit<Pass, 'account'>> {
    this.cancel();
    const answer = this.#answer;
    this.#answer = null;
    const { access_token, expires_in, scope, error } = answer ?? (await this.#ask(email, ready));
    if (error === 'access_denied') throw new ChangedMind();
    if (!access_token) throw new DriveError('failed', signInFailed);
    // Google lets you leave a permission out, but there's nothing to do without this one.
    if (!scope?.split(' ').includes(driveScope)) throw new DriveError('no-permission');
    return { token: access_token, until: Date.now() + (Number(expires_in) || 0) * 1000 };
  }

  /** Brings Google's window back, in case it's behind this one or you've closed it. */
  askAgain(): void {
    this.#waiting?.ask();
  }

  cancel(): void {
    this.#waiting?.stop(new ChangedMind());
  }

  async #ask(email: string | null, ready: () => Promise<unknown>): Promise<Given> {
    // Without a connection this stops here, so you never end up on a page that can't be reached.
    await this.prepare();
    // An app on an iPad's or iPhone's Home Screen can't get an answer back from another window.
    if ((navigator as { standalone?: boolean }).standalone) return this.#leaveFor(email, ready);
    try {
      return await new Promise<Given>((resolve, reject) => {
        const { oauth2 } = (window as unknown as { google: GoogleScript }).google.accounts;
        const client = oauth2.initTokenClient({
          client_id: this.id,
          scope: driveScope,
          // Someone it knows only has to choose who they are the first time.
          ...(email ? { prompt: '', login_hint: email } : { prompt: 'select_account' }),
          callback: resolve,
          error_callback: ({ type }) =>
            reject(type === 'popup_failed_to_open' ? new Blocked() : type === 'popup_closed' ? new ChangedMind() : new DriveError('failed', signInFailed)),
        });
        this.#waiting = { ask: () => client.requestAccessToken(), stop: reject };
        client.requestAccessToken();
      });
    } catch (error) {
      if (error instanceof Blocked) return await this.#leaveFor(email, ready);
      throw error;
    } finally {
      this.#waiting = null;
    }
  }

  /** Goes to Google's page in this window instead. It brings you straight back, and `takeAnswer` carries on from there. */
  async #leaveFor(email: string | null, ready: () => Promise<unknown>): Promise<never> {
    const state = crypto.randomUUID();
    try {
      localStorage.setItem(place, JSON.stringify({ state, at: Date.now() }));
    } catch {
      throw new DriveError('failed', 'Your browser stopped Google’s window from opening. Let this website open pop-ups, then try again.');
    }
    await ready();
    const wanted = new URLSearchParams({
      client_id: this.id,
      redirect_uri: homeAddress(),
      response_type: 'token',
      scope: driveScope,
      state,
      ...(email ? { login_hint: email } : { prompt: 'select_account' }),
    });
    location.assign(`${page}?${wanted}`);
    // This page only carries on if you press Back.
    return new Promise((_answer, reject) => window.addEventListener('pageshow', () => reject(new ChangedMind()), { once: true }));
  }
}

/** The browser didn't let Google's window open. */
class Blocked extends Error {}

/** The website's own address, just as it's written in Google's settings. */
const homeAddress = () => new URL('.', location.href).href;

/** Reads what Google's page has brought back, and takes it out of the address at once. */
function takeAnswer(): Given | null {
  const given: Given & { state?: string } = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
  if (!given.state || !(given.access_token || given.error)) return null;
  history.replaceState(history.state, '', location.pathname + location.search);
  try {
    const asked = JSON.parse(localStorage.getItem(place) ?? 'null') as { state: string; at: number } | null;
    localStorage.removeItem(place);
    // Anyone could make a link that looks like an answer, so it has to be to what this browser asked.
    return asked?.state === given.state && Date.now() - asked.at < longest ? given : null;
  } catch {
    return null;
  }
}

type Message =
  /** Another tab needs a pass, and not the one that Google has just turned down. */
  | { kind: 'ask'; refused: string | null }
  | { kind: 'pass'; pass: Pass }
  | { kind: 'signed-out' };

/** How long another tab has to answer. */
const answerTime = 300;
const signInAgain =
  'Google asks you to sign in again each time you come back to the website, or after about an hour. It only takes a click. Everything’s saved in this browser meanwhile.';

/** The pass that's being used, which every open tab shares. */
export class SharedPass implements SignedIn {
  #pass: Pass | null = null;
  readonly #tabs = new BroadcastChannel('google');
  #hear: (() => void) | null = null;

  constructor(
    private readonly need: {
      /** The ID of whoever's signed in. */
      account: () => string | null;
      /** Another tab has signed in. */
      onNew: () => void;
    },
  ) {
    this.#tabs.onmessage = ({ data }: MessageEvent<Message>) => this.#receive(data);
  }

  /** The pass, if it's for whoever's signed in and there's still some time left on it. */
  get #current(): Pass | null {
    const pass = this.#pass;
    return pass && pass.account === this.need.account() && pass.until > Date.now() + minute ? pass : null;
  }

  /** Changes to a new pass. */
  use(pass: Pass): void {
    this.#pass = pass;
  }

  /** Lets the other tabs use it too. */
  share(): void {
    if (this.#current) this.#say({ kind: 'pass', pass: this.#current });
  }

  forget(): void {
    this.#pass = null;
    this.#say({ kind: 'signed-out' });
  }

  async token(isNew = false): Promise<string> {
    const refused = isNew ? (this.#pass?.token ?? null) : null;
    if (isNew) this.#pass = null;
    if (!this.#current && this.need.account()) await this.#askOtherTabs(refused);
    if (!this.#current) throw new DriveError('sign-in', signInAgain);
    return this.#current.token;
  }

  #askOtherTabs(refused: string | null): Promise<void> {
    return new Promise((resolve) => {
      const answered = () => {
        clearTimeout(tooLong);
        this.#hear = null;
        resolve();
      };
      const tooLong = setTimeout(answered, answerTime);
      this.#hear = answered;
      this.#say({ kind: 'ask', refused });
    });
  }

  #receive(message: Message): void {
    if (message.kind === 'signed-out') this.#pass = null;
    if (message.kind === 'ask') {
      if (message.refused !== null && this.#pass?.token === message.refused) this.#pass = null;
      this.share();
    }
    if (message.kind === 'pass') {
      if (message.pass.token === this.#pass?.token) return;
      this.#pass = message.pass;
      if (this.#hear) this.#hear();
      else this.need.onNew();
    }
  }

  #say(message: Message): void {
    this.#tabs.postMessage(message);
  }
}
