// Keeps a copy of the whole website in the browser, so it opens without the internet. A newer version
// waits beside it, and a page never changes while it's open. Only the website's own files are here.
// Your films never go through this.
//
// Browsers take their time to change over from one version to another, and Chrome can get stuck
// partway. So nothing waits for that: `./?build=…` gives the page of any version that's all here,
// whichever one is in charge, and every file it needs is kept with it.

/** Every file of the website, and which build it is. vite.website.config.mts fills them in. */
const files = '%FILES%' as unknown as string[];
const prefix = 'website ';
const thisBuild = `${prefix}${__BUILD__}`;

// The little that's used of a service worker's own world. TypeScript's types for it don't go with a page's.
interface Working extends Event {
  waitUntil: (work: Promise<unknown>) => void;
}
interface Asking extends Working {
  request: Request;
  respondWith: (answer: Promise<Response>) => void;
}
interface Message extends Working {
  data: 'about' | 'take over' | { tidy: string };
  ports: readonly MessagePort[];
}
declare const self: {
  skipWaiting: () => Promise<void>;
  registration: { installing: object | null; waiting: object | null };
  clients: {
    claim: () => Promise<void>;
    matchAll: (which: { type: 'window'; includeUncontrolled: true }) => Promise<{ url: string }[]>;
  };
  addEventListener: {
    (kind: 'install' | 'activate', act: (event: Working) => void): void;
    (kind: 'fetch', act: (event: Asking) => void): void;
    (kind: 'message', act: (event: Message) => void): void;
  };
};

const page = './';
/** Which version it is, and what's new in it. It's kept to say so, but looking for a newer one always asks the website. */
const about = 'version.json';
const home = new URL(page, location.href).href;

/** What a file of this website is called, or null when an address is for something else. */
function nameOf(address: string): string | null {
  const [path] = address.split(/[?#]/) as [string];
  if (!path.startsWith(home)) return null;
  const name = path.slice(home.length);
  return name === '' || name === 'index.html' ? page : name;
}

/** Its name has a code made from what's inside, so it's the same in every build that has it. */
const neverChanges = (name: string) => name.startsWith('assets/');

async function read(name: string): Promise<Response> {
  const answer = await fetch(name, { cache: neverChanges(name) ? 'default' : 'reload' });
  if (!answer.ok || answer.redirected) throw new Error(`${name} didn’t arrive`);
  return answer;
}

/** Keeps everything, or nothing: if any of it doesn't arrive, the browser tries again another time. */
async function install(): Promise<void> {
  const cache = await caches.open(thisBuild);
  const start = await read(page);
  const needs = (await start.clone().text()).match(/assets\/[\w.-]+/g) ?? [];
  // While a new version's being put online, the page can be from one and this from the other.
  if (needs.some((name) => !files.includes(name))) throw new Error('The page is from another version');
  const itsAbout = await read(about);
  if (((await itsAbout.clone().json()) as { build: string }).build !== __BUILD__) throw new Error('What it says is from another version');
  await cache.put(page, start);
  await cache.put(about, itsAbout);
  await Promise.all(
    files.map(async (name) => {
      if (await cache.match(name)) return;
      const before = neverChanges(name) ? await caches.match(name) : undefined;
      await cache.put(name, before ?? (await read(name)));
    }),
  );
}

const openPages = async () =>
  (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(({ url }) => nameOf(url) === page);

/** Which version a page was asked to be, if it was one in particular. */
const buildIn = (address: string) => new URL(address).searchParams.get('build');
/** Pages that could be any version but this one. */
const otherPages = async () => (await openPages()).filter(({ url }) => buildIn(url) !== __BUILD__);

/**
 * Clears out older versions, except the one the page is. It's left for another time while there's a
 * newer one here or on its way, or a second page that might still be using another.
 */
async function tidy(pageBuild: string): Promise<void> {
  const { installing, waiting } = self.registration;
  if (installing || waiting || (await openPages()).length > 1) return;
  const used = [thisBuild, `${prefix}${pageBuild}`];
  for (const name of await caches.keys()) {
    if (name.startsWith(prefix) && !used.includes(name)) await caches.delete(name);
  }
}

async function answer(name: string, request: Request): Promise<Response> {
  const wanted = name === page ? `${prefix}${buildIn(request.url)}` : thisBuild;
  const cache = await caches.open((await caches.has(wanted)) ? wanted : thisBuild);
  return (await cache.match(name)) ?? (await caches.match(name)) ?? fetch(request);
}

self.addEventListener('install', (event) => event.waitUntil(install()));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const { method, url } = event.request;
  const name = method === 'GET' ? nameOf(url) : null;
  // Anything else goes to the internet as usual, such as Google Drive, or checking for a new version.
  if (name === page || (name && (files.includes(name) || neverChanges(name)))) event.respondWith(answer(name, event.request));
});
self.addEventListener('message', (event) => {
  const { data, ports } = event;
  const sayWhatItIs = async () => {
    const kept = await (await caches.open(thisBuild)).match(about);
    // Somebody could be writing in another tab, and that one can't be another version.
    ports[0]?.postMessage(kept ? { ...((await kept.json()) as object), isFree: (await otherPages()).length < 2 } : null);
  };
  const takeOver = async () => {
    if ((await otherPages()).length === 0) await self.skipWaiting();
  };
  event.waitUntil(data === 'about' ? sayWhatItIs() : data === 'take over' ? takeOver() : tidy(data.tidy));
});

export {};
