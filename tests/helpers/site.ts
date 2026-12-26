import { cpSync, mkdtempSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import type { AboutWebsite } from '../../src/website/updates';
import vercel from '../../vercel.json' with { type: 'json' };

const types: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8',
};

/** What Vercel sends with a file, going by vercel.json. */
export function headersFor(path: string): Record<string, string> {
  const usual = { 'cache-control': 'public, max-age=0, must-revalidate' };
  const own = vercel.headers.filter(({ source }) => new RegExp(`^${source}$`).test(path)).flatMap(({ headers }) => headers);
  return { ...usual, ...Object.fromEntries(own.map(({ key, value }) => [key.toLowerCase(), value])) };
}

/** The finished website on a server of its own, which can go away, or get a newer version. */
export class Site {
  readonly #folder = join(mkdtempSync(join(tmpdir(), 'site-')), 'site');
  #server: Server | null = null;
  #port = 0;
  #version = 1;
  /** Everything it's been asked for, and anything it's been sent. */
  readonly asked: { method: string; path: string; sent: number }[] = [];

  constructor() {
    cpSync('out/website', this.#folder, { recursive: true });
  }

  get address(): string {
    return `http://127.0.0.1:${this.#port}`;
  }

  async start(): Promise<this> {
    const server = createServer((request, response) => {
      const path = (request.url ?? '/').split('?')[0]!;
      let sent = 0;
      request.on('data', (bytes: Buffer) => (sent += bytes.length));
      request.on('end', () => {
        this.asked.push({ method: request.method!, path: request.url!, sent });
        try {
          const file = path === '/' ? 'index.html' : path.slice(1);
          const contents = readFileSync(join(this.#folder, file));
          response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', ...headersFor(path) });
          response.end(contents);
        } catch {
          response.writeHead(404).end();
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(this.#port, '127.0.0.1', resolve));
    this.#port = (server.address() as AddressInfo).port;
    this.#server = server;
    return this;
  }

  /** From now on it's as if there's no internet. */
  async stop(): Promise<void> {
    const server = this.#server;
    this.#server = null;
    if (!server) return;
    const closed = new Promise((resolve) => server.close(resolve));
    server.closeAllConnections();
    await closed;
  }

  /**
   * Puts a new version online. As with a real one, any file that's changed gets a new name: main-v2.js,
   * for the second. It keeps its version number unless there's a new one.
   */
  update(number?: string, notes = ''): void {
    const version = ++this.#version;
    const build = `later-build-${version}`;
    const newName = (name: string) => name.replace(/(-v\d+)?\.js$/, `-v${version}.js`);
    const versionPath = join(this.#folder, 'version.json');
    const about = JSON.parse(readFileSync(versionPath, 'utf8')) as AboutWebsite;
    const { build: before } = about;
    const read = (name: string) => readFileSync(join(this.#folder, name), 'utf8');
    const assets = readdirSync(join(this.#folder, 'assets')).filter((name) => name.endsWith('.js'));
    const words = new Map(assets.map((name) => [name, read(`assets/${name}`)]));
    const isNew = (text: string) => text.includes(before) || (number !== undefined && text.includes(about.version));
    const changed = new Set(assets.filter((name) => isNew(words.get(name)!)));
    // Anything that mentions a file with a new name is different too.
    for (let size = -1; size !== changed.size; ) {
      size = changed.size;
      for (const name of assets) if ([...changed].some((other) => words.get(name)!.includes(other))) changed.add(name);
    }
    const renamed = (text: string) =>
      [...changed].reduce((text, name) => text.replaceAll(name, newName(name)), text.replaceAll(before, build).replaceAll(about.version, number ?? about.version));
    for (const name of [...assets.map((name) => `assets/${name}`), 'index.html', 'service-worker.js', 'version.json']) {
      writeFileSync(join(this.#folder, name), renamed(read(name)));
    }
    if (number) writeFileSync(versionPath, JSON.stringify({ version: number, build, notes: [{ version: number, text: notes }, ...about.notes] }));
    for (const name of changed) renameSync(join(this.#folder, 'assets', name), join(this.#folder, 'assets', newName(name)));
  }
}
