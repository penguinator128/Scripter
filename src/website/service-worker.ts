// Keeps a copy of the whole website in the browser, so it opens without the internet. A newer version
// waits beside it until nothing's using the old one, so a page never changes while it's open. Only
// the website's own files are here. Your films never go through this.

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
  data: 'take over' | { tidy: string };
  ports: readonly MessagePort[];
}
declare const self: {
  skipWaiting: () => Promise<void>;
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
  await cache.put(page, start);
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

/** Clears out older versions, except the one the page is, unless there's a second page that might still be using another. */
async function tidy(pageBuild: string): Promise<void> {
  if ((await openPages()).length > 1) return;
  const used = [thisBuild, `${prefix}${pageBuild}`];
  for (const name of await caches.keys()) {
    if (name.startsWith(prefix) && !used.includes(name)) await caches.delete(name);
  }
}

async function answer(name: string, request: Request): Promise<Response> {
  const cache = await caches.open(thisBuild);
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
  if (data !== 'take over') return event.waitUntil(tidy(data.tidy));
  const takeOver = async () => {
    // Somebody could be writing in another tab.
    const isFree = (await openPages()).length < 2;
    ports[0]?.postMessage(isFree);
    if (isFree) await self.skipWaiting();
  };
  event.waitUntil(takeOver());
});

export {};
