import { createHash, randomBytes } from 'node:crypto';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { productName } from '../../package.json';
import { driveScope, type Fetch, type SignedIn } from '../shared/drive/google-drive';
import { DriveError, type DriveProblem } from '../shared/drive/problems';
import type { Secret } from './storage/secret';

/** What Google knows this app by, and where Google is. Tests use a pretend one. */
export interface GoogleDetails {
  id: string;
  /** Google gives desktop apps one of these too, though it says it isn't really a secret. */
  secret: string;
  signInPage: string;
  tokens: string;
}

/** Someone's sign-in. Only `refresher` is ever kept, because it can get another token whenever it's needed. */
export interface SignIn {
  refresher: string;
  token: string;
  until: number;
}

interface Needs {
  google: GoogleDetails;
  fetch: Fetch;
  /** Opens a page in your normal web browser. */
  openPage: (address: string) => Promise<void>;
  secret: Secret;
}

/** You closed the page, pressed Cancel, or said no. That isn't a problem, so nothing's said about it. */
export class ChangedMind extends Error {}

const minutes = 60_000;
const longest = 10 * minutes;
/** Letters nobody could guess. */
const random = () => randomBytes(32).toString('base64url');

/** What Google says when it won't give out a token, and what each one means here. */
const refusals: Record<string, DriveProblem> = {
  invalid_grant: 'sign-in',
  invalid_client: 'not-set-up',
  unauthorized_client: 'not-set-up',
  deleted_client: 'not-set-up',
  admin_policy_enforced: 'not-allowed',
  org_internal: 'not-allowed',
};

/**
 * Signs you in to Google the way it asks desktop apps to: in your own web browser, so the app never
 * sees your password. The browser comes back to an address on this computer that's only there while
 * you're signing in, and what it brings only works for the copy of the app that asked (that's PKCE).
 */
export class GoogleSignIn implements SignedIn {
  #current: SignIn | null = null;
  #start: Promise<void> | null = null;
  #refreshing: Promise<string> | null = null;
  #waiting: { page: string; stop: (error: Error) => void } | null = null;

  constructor(private readonly need: Needs) {}

  /** The sign-in that's being used. Another one only takes over once nothing's using this one. */
  get current(): SignIn | null {
    return this.#current;
  }

  set current(signIn: SignIn | null) {
    // From here on, there's no need to look for the one from last time.
    this.#start = Promise.resolve();
    this.#current = signIn;
  }

  /** Keeps you signed in for next time. False if this computer has nowhere safe for it. */
  async keep(): Promise<boolean> {
    return this.#current ? this.need.secret.keep(this.#current.refresher) : false;
  }

  /** Signs out on this computer. Nothing changes in your Google account. */
  async forget(): Promise<void> {
    this.current = null;
    await this.need.secret.forget();
  }

  async token(isNew = false): Promise<string> {
    await (this.#start ??= this.#readLast());
    const signIn = this.#current;
    if (!signIn) throw new DriveError('sign-in');
    if (!isNew && signIn.until > Date.now() + minutes) return signIn.token;
    this.#refreshing ??= this.#refresh(signIn).finally(() => {
      this.#refreshing = null;
    });
    return this.#refreshing;
  }

  async #readLast(): Promise<void> {
    const refresher = await this.need.secret.read();
    if (refresher) this.#current = { refresher, token: '', until: 0 };
  }

  async #refresh(signIn: SignIn): Promise<string> {
    const { token, until } = await this.#ask({ grant_type: 'refresh_token', refresh_token: signIn.refresher });
    Object.assign(signIn, { token, until });
    return token;
  }

  /** Opens Google's page again, in case you closed it. */
  openAgain(): void {
    if (this.#waiting) void this.need.openPage(this.#waiting.page).catch(() => {});
  }

  cancel(): void {
    this.#waiting?.stop(new ChangedMind());
  }

  /** Opens Google's page, and waits for you to come back from it. */
  async signIn(): Promise<SignIn> {
    this.cancel();
    await (this.#start ??= this.#readLast());
    const { id, signInPage } = this.need.google;
    const [state, verifier] = [random(), random()];
    const { promise, resolve, reject } = Promise.withResolvers<SignIn>();

    const server = createServer(async (request, response) => {
      const { pathname, searchParams: given } = new URL(request.url ?? '/', 'http://127.0.0.1');
      // Another program could knock too, so only the answer to this sign-in counts.
      if (pathname !== '/' || given.get('state') !== state) return void response.writeHead(400).end();
      const code = given.get('code');
      if (!code) {
        show(response, 'You haven’t signed in', `You can close this tab and go back to ${productName}.`);
        return reject(given.get('error') === 'access_denied' ? new ChangedMind() : new DriveError('failed', signInFailed));
      }
      try {
        const signIn = await this.#exchange(code, verifier, redirect);
        show(response, 'You’re signed in', `You can close this tab and go back to ${productName}.`);
        resolve(signIn);
      } catch (error) {
        show(response, 'That didn’t work', `Go back to ${productName} to see why. You can close this tab.`);
        reject(error);
      }
    });
    await new Promise<void>((ready, fail) => server.once('error', fail).listen(0, '127.0.0.1', ready));
    const redirect = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    const wanted = new URLSearchParams({
      client_id: id,
      redirect_uri: redirect,
      response_type: 'code',
      scope: driveScope,
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      access_type: 'offline',
      prompt: 'select_account',
    });

    const waiting = { page: `${signInPage}?${wanted}`, stop: reject };
    this.#waiting = waiting;
    const tooLong = setTimeout(() => reject(new DriveError('failed', 'That sign-in has run out of time. Start again whenever you’re ready.')), longest);
    this.need.openPage(waiting.page).catch(() => reject(new DriveError('failed', 'Your web browser didn’t open, so you can’t sign in yet.')));
    try {
      return await promise;
    } finally {
      clearTimeout(tooLong);
      if (this.#waiting === waiting) this.#waiting = null;
      server.close();
      // A browser likes to keep its connection open, but there's nothing more to say.
      setTimeout(() => server.closeAllConnections(), 1000).unref();
    }
  }

  async #exchange(code: string, verifier: string, redirect: string): Promise<SignIn> {
    const { token, until, refresher, scope } = await this.#ask({
      grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirect,
    });
    // Google lets you leave a permission out, but there's nothing to do without this one.
    if (!scope.includes(driveScope)) throw new DriveError('no-permission');
    if (!refresher) throw new DriveError('failed', signInFailed);
    return { token, until, refresher };
  }

  async #ask(wanted: Record<string, string>): Promise<SignIn & { scope: string[] }> {
    const { id, secret, tokens } = this.need.google;
    const body = new URLSearchParams({ client_id: id, ...(secret && { client_secret: secret }), ...wanted });
    let answer: Response;
    let given: Record<string, unknown>;
    try {
      const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
      answer = await this.need.fetch(tokens, { method: 'POST', headers, body: String(body), signal: AbortSignal.timeout(30_000) });
      given = (await answer.json().catch(() => ({}))) as Record<string, unknown>;
    } catch {
      throw new DriveError('offline');
    }
    if (answer.ok && typeof given.access_token === 'string') {
      return {
        token: given.access_token,
        until: Date.now() + (Number(given.expires_in) || 0) * 1000,
        refresher: String(given.refresh_token ?? ''),
        scope: String(given.scope ?? '').split(' '),
      };
    }
    if (answer.status === 429 || answer.status >= 500) throw new DriveError('busy');
    const known = refusals[String(given.error)];
    throw known ? new DriveError(known) : new DriveError('failed', signInFailed);
  }
}

const signInFailed = 'Google couldn’t finish signing you in. Try once more, and if it happens again, wait a little while.';

/** The page you see in your browser at the end. It has nothing in it but these words. */
function show(response: ServerResponse, title: string, text: string): void {
  const page = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${productName}</title>
<style>
  :root { color-scheme: light dark; font: 16px/1.5 system-ui, sans-serif; }
  body { min-height: 90vh; display: grid; place-content: center; text-align: center; }
  h1 { margin: 0; font-size: 1.5rem; }
</style>
<h1>${title}</h1>
<p>${text}</p>
</html>`;
  response.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
    'Referrer-Policy': 'no-referrer',
  });
  response.end(page);
}
