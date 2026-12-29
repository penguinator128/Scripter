import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

// A pretend GitHub, with a Releases page of its own, so new versions can be tried without publishing any.

interface NewRelease {
  notes?: string;
  at?: string;
  /** What's in its downloads. */
  file?: Buffer;
  isTest?: boolean;
  /** Which computers there's a download for so far. */
  downloads?: ('Mac-Apple-silicon.dmg' | 'Windows-Setup.exe')[];
}

export class PretendGitHub {
  /** Every address it's been asked for, and what came with each question. */
  readonly asked: { path: string; headers: Record<string, unknown> }[] = [];
  /** Answers with this instead of the list, such as 403 when there have been too many questions. */
  status = 200;
  /** What's really sent, when it isn't what the list says it should be. */
  sent: Buffer | null = null;
  /** Waits for this partway through a download. */
  pause: Promise<void> | null = null;
  readonly #releases: object[] = [];
  readonly #files = new Map<string, Buffer>();
  #server: Server | null = null;
  #address = '';

  async listen(): Promise<string> {
    if (this.#server) return this.#address;
    this.#server = createServer((request, response) => void this.#answer(request.url!, request.headers, response));
    await new Promise<void>((resolve) => this.#server!.listen(0, '127.0.0.1', resolve));
    this.#address = `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
    return this.#address;
  }

  async stop(): Promise<void> {
    this.#server?.closeAllConnections();
    this.#server?.close();
    this.#server = null;
  }

  /** Puts out a new version. Call `listen` first. */
  publish(version: string, { notes = '', at = '2026-12-01T09:30:00Z', file = Buffer.from(`Scripter ${version}`), isTest = false, downloads = ['Mac-Apple-silicon.dmg', 'Windows-Setup.exe'] }: NewRelease = {}): void {
    const assets = downloads.map((ending) => {
      const name = `Scripter-${version}-${ending}`;
      const path = `/project/releases/download/v${version}/${name}`;
      this.#files.set(path, file);
      const digest = `sha256:${createHash('sha256').update(file).digest('hex')}`;
      return { name, size: file.length, digest, browser_download_url: `${this.#address}${path}` };
    });
    this.#releases.unshift({ tag_name: `v${version}`, draft: false, prerelease: isTest, published_at: at, body: notes, assets });
  }

  async #answer(path: string, headers: Record<string, unknown>, response: import('node:http').ServerResponse): Promise<void> {
    this.asked.push({ path, headers });
    if (path.startsWith('/releases')) {
      response.writeHead(this.status, { 'content-type': 'application/json' });
      return void response.end(JSON.stringify(this.#releases));
    }
    const file = this.#files.get(path);
    if (!file) return void response.writeHead(404).end();
    const sent = this.sent ?? file;
    response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': sent.length });
    const half = Math.floor(sent.length / 2);
    response.write(sent.subarray(0, half));
    await this.pause;
    response.end(sent.subarray(half));
  }
}
