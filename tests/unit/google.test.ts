import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ChangedMind, GoogleSignIn, type SignIn } from '../../src/main/google';
import { DriveError } from '../../src/shared/drive/problems';
import { appIds, driveScope, type PretendGoogle, PretendGoogle as Google, refusal } from '../helpers/google';

let google: PretendGoogle;
let address: string;
/** What's kept in the computer's secure storage. */
let kept: string | null;
let person: GoogleSignIn;
/** What your web browser does with a page. This one goes wherever Google sends it. */
let browser: (page: string) => Promise<unknown>;
/** What the last page in the browser says. */
let shown: string;

const visit = async (page: string) => {
  const answer = await fetch(page);
  shown = (await answer.text()).replace(/<style>.*<\/style>/s, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return answer;
};
const start = (id = appIds.desktop) =>
  new GoogleSignIn({
    google: { id, secret: appIds.secret, signInPage: `${address}/o/oauth2/v2/auth`, tokens: `${address}/token` },
    fetch: (address, init) => fetch(address, init),
    openPage: async (page) => void browser(page).catch(() => {}),
    secret: {
      read: async () => kept,
      keep: async (text) => ((kept = text), true),
      forget: async () => void (kept = null),
    },
  });
const whyNot = (work: Promise<unknown>) =>
  work.then(() => 'worked', (error) => (error instanceof DriveError ? error.kind : error instanceof ChangedMind ? 'changed mind' : String(error)));

beforeEach(async () => {
  google = new Google();
  address = await google.listen();
  kept = null;
  shown = '';
  browser = visit;
  person = start();
});
afterEach(async () => {
  vi.useRealTimers();
  await google.stop();
});

const signIn = async (): Promise<SignIn> => (person.current = await person.signIn());

describe('signing in with Google', () => {
  test('goes through your web browser, and stays for next time', async () => {
    await signIn();
    await expect.poll(() => shown).toMatch(/You’re signed in You can close this tab/);
    const token = await person.token();
    expect(await (await fetch(`${address}/drive/v3/about`, { headers: { authorization: `Bearer ${token}` } })).json()).toHaveProperty('user');
    expect([await person.keep(), kept]).toEqual([true, person.current!.refresher]);

    // The next time it starts, only that's needed.
    person = start();
    expect(await person.token()).toMatch(/^pretend-/);
    await person.forget();
    expect([kept, await whyNot(person.token())]).toEqual([null, 'sign-in']);
  });

  test('asks only for the files it makes, in the way Google wants', async () => {
    let page = new URL('http://nowhere');
    browser = (address) => visit(String((page = new URL(address))));
    await signIn();
    expect(Object.fromEntries(page.searchParams)).toMatchObject({
      client_id: appIds.desktop, scope: driveScope, response_type: 'code', code_challenge_method: 'S256',
    });
    expect(page.searchParams.get('code_challenge')).toMatch(/^[\w-]{43}$/);
    // Nothing secret goes through the browser.
    expect(String(page)).not.toContain(appIds.secret);
    expect(google.asked).toEqual(['GET /o/oauth2/v2/auth', 'POST /token']);
  });

  test('takes no notice of an answer it didn’t ask for', async () => {
    browser = async (page) => {
      const redirect = new URL(page).searchParams.get('redirect_uri')!;
      const wrong = await Promise.all(['?code=mine&state=guess', '?code=mine', 'other'].map((one) => fetch(redirect + one)));
      expect(wrong.map(({ status }) => status)).toEqual([400, 400, 400]);
      return visit(page);
    };
    await signIn();
    expect(await person.token()).toMatch(/^pretend-/);
  });

  test('stops quietly when you say no, or press Cancel', async () => {
    google.isDenied = true;
    expect(await whyNot(person.signIn())).toBe('changed mind');
    await expect.poll(() => shown).toMatch(/You haven’t signed in/);
    let page = '';
    browser = async (address) => void (page = address);
    const waiting = whyNot(person.signIn());
    await vi.waitFor(() => expect(page).not.toBe(''));
    person.cancel();
    expect(await waiting).toBe('changed mind');
    // And nothing's still listening.
    await vi.waitFor(async () => expect(await whyNot(fetch(new URL(page).searchParams.get('redirect_uri')!))).toMatch(/fetch failed/));
  });

  test('opens the page again if you closed it, and only one sign-in counts', async () => {
    const pages: string[] = [];
    browser = async (address) => void pages.push(address);
    const first = whyNot(person.signIn());
    await vi.waitFor(() => expect(pages).toHaveLength(1));
    person.openAgain();
    expect(pages[1]).toBe(pages[0]);
    const second = person.signIn();
    expect(await first).toBe('changed mind');
    await vi.waitFor(() => expect(pages).toHaveLength(3));
    await visit(pages[2]!);
    expect(await second).toHaveProperty('refresher');
  });

  test('says so when Google Drive wasn’t ticked, or this copy of the app isn’t set up for it', async () => {
    google.scope = 'openid';
    expect(await whyNot(person.signIn())).toBe('no-permission');
    await expect.poll(() => shown).toMatch(/That didn’t work/);
    google.scope = driveScope;
    google.instead(/token/, { status: 401, headers: {}, body: Buffer.from('{"error":"invalid_client"}') });
    expect(await whyNot(person.signIn())).toBe('not-set-up');
    google.instead(/token/, null);
    expect(await whyNot(person.signIn())).toBe('offline');
    google.instead(/token/, refusal(503, 'backendError'));
    expect(await whyNot(person.signIn())).toBe('busy');
  });

  test('gives up after a while', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    let isOpen = false;
    browser = async () => void (isOpen = true);
    const waiting = person.signIn().catch((error: Error) => error.message);
    while (!isOpen) await new Promise(setImmediate);
    vi.advanceTimersByTime(10 * 60_000);
    expect(await waiting).toMatch(/run out of time/);
  });
});

describe('staying signed in', () => {
  const refreshes = () => google.asked.filter((one) => one === 'POST /token').length - 1;

  test('gets something new to show Google when it’s about to run out, once for everyone who asks', async () => {
    google.lasts = 90;
    await signIn();
    const first = await person.token();
    expect([await person.token(), refreshes()]).toEqual([first, 0]);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 40_000 });
    const tokens = await Promise.all([person.token(), person.token(), person.token()]);
    expect([new Set(tokens).size, tokens[0] === first, refreshes()]).toEqual([1, false, 1]);
    expect([await person.token(true) === tokens[0], refreshes()]).toEqual([false, 2]);
  });

  test('says when you need to sign in again, and when it’s only the internet', async () => {
    await signIn();
    google.instead(/token/, null);
    expect(await whyNot(person.token(true))).toBe('offline');
    expect(await whyNot(person.token(true))).toBe('worked');
    // You've taken its permission away on Google's own page.
    google.endAll(true);
    expect(await whyNot(person.token(true))).toBe('sign-in');
  });

  test('keeps you signed in while someone else tries to', async () => {
    await signIn();
    const token = await person.token();
    google.isDenied = true;
    expect(await whyNot(person.signIn())).toBe('changed mind');
    expect(await person.token()).toBe(token);
  });
});
