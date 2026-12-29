import { createHash, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { websiteWithGoogle } from './addresses';

// A pretend Google, so signing in and Google Drive can be tried without an account, the internet, or
// anyone's real files. It only knows the parts the app uses, and it's as fussy about them as Google is.

interface Version {
  id: string;
  bytes: Buffer;
  modifiedTime: string;
  keepForever: boolean;
}

export interface PretendFile {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  properties: Record<string, string>;
  trashed: boolean;
  createdTime: string;
  versions: Version[];
}

export interface Asked {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: Buffer;
}

export interface Answered {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
}

interface Upload {
  file: string | null;
  about: Partial<PretendFile>;
  length: number;
  bytes: Buffer;
}

/** Something that happens instead of a request, or just before it's answered. */
interface Surprise {
  when: (asked: Asked) => boolean;
  times: number;
  /** Null loses the connection. */
  instead?: Answered | null;
  before?: () => unknown;
}

export const driveScope = 'https://www.googleapis.com/auth/drive.file';
const folderType = 'application/vnd.google-apps.folder';
const inJson = { 'content-type': 'application/json; charset=UTF-8' };
const json = (value: unknown, status = 200): Answered => ({ status, headers: inJson, body: Buffer.from(JSON.stringify(value)) });
export const refusal = (status: number, reason: string, message = reason): Answered =>
  json({ error: { code: status, message, errors: [{ reason, message, domain: 'usageLimits' }] } }, status);
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const newKey = () => randomBytes(12).toString('hex');

/** The pretend IDs for the app itself. */
export const appIds = { desktop: 'pretend-desktop.apps.example', secret: 'pretend-secret', website: 'pretend-website.apps.example' };

export class PretendGoogle {
  files = new Map<string, PretendFile>();
  person = { permissionId: '1001', displayName: 'Robin Sample', emailAddress: 'robin@example.com' };
  /** What's been asked for so far, such as "GET /drive/v3/files". */
  asked: string[] = [];
  /** What the list says while it's behind, which Google's can be. */
  oldList: PretendFile[] | null = null;
  /** The most it holds, in bytes. */
  room = Infinity;
  /** What's agreed to on Google's page. */
  scope = `openid ${driveScope}`;
  isDenied = false;
  /** How long something to show Google lasts, in seconds. */
  lasts = 3600;

  readonly #surprises: Surprise[] = [];
  readonly #uploads = new Map<string, Upload>();
  readonly #codes = new Map<string, { challenge: string; redirect: string; client: string }>();
  readonly #tokens = new Set<string>();
  readonly #refreshers = new Set<string>();
  #clock = Date.UTC(2026, 2, 1);
  #address = '';
  #server: Server | null = null;

  // For tests

  /** Whoever signs in, the way the app keeps them. */
  get account(): { id: string; name: string; email: string } {
    const { permissionId: id, displayName: name, emailAddress: email } = this.person;
    return { id, name, email };
  }

  /** What's in Google Drive, apart from the bin. */
  get films(): PretendFile[] {
    return [...this.files.values()].filter(({ trashed, mimeType }) => !trashed && mimeType !== folderType);
  }

  get folders(): PretendFile[] {
    return [...this.files.values()].filter(({ trashed, mimeType }) => !trashed && mimeType === folderType);
  }

  latest(file: PretendFile): Buffer {
    return file.versions.at(-1)!.bytes;
  }

  /** Answers the next matching requests like this instead. Null loses the connection. */
  instead(when: RegExp | ((asked: Asked) => boolean), instead: Answered | null, times = 1): void {
    this.#surprises.push({ when: matcher(when), instead, times });
  }

  /** Does something just before the next matching request is answered. */
  before(when: RegExp | ((asked: Asked) => boolean), before: () => unknown): void {
    this.#surprises.push({ when: matcher(when), before, times: 1 });
  }

  calm(): void {
    this.#surprises.length = 0;
  }

  /** Something to show Google, as if someone had signed in. */
  token(): string {
    const token = `pretend-${newKey()}`;
    this.#tokens.add(token);
    return token;
  }

  /** Makes everything handed out so far stop working. */
  endAll(andRefreshers = false): void {
    this.#tokens.clear();
    if (andRefreshers) this.#refreshers.clear();
  }

  /** Puts something in a file by hand, the way you can on Google Drive's own page. */
  replaceByHand(file: PretendFile, bytes: Uint8Array): void {
    file.versions.push(this.#version(Buffer.from(bytes)));
  }

  // Being Google

  /** For anything that asks with `fetch`. */
  readonly fetch = async (address: string, init: RequestInit = {}): Promise<Response> => {
    const request = new Request(address, init as RequestInit);
    const answer = await this.answer({
      method: request.method, url: address, headers: Object.fromEntries(request.headers), body: Buffer.from(await request.arrayBuffer()),
    });
    if (!answer) throw new TypeError('fetch failed');
    const { status, headers, body } = answer;
    return new Response(status === 204 ? null : new Uint8Array(body), { status, headers });
  };

  /** Answers over the network, on this computer only. Gives back its address. */
  async listen(): Promise<string> {
    if (this.#server) return this.#address;
    this.#server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', async () => {
        const headers = Object.fromEntries(Object.entries(request.headers).map(([name, value]) => [name, String(value)]));
        const answer = await this.answer({ method: request.method!, url: request.url!, headers, body: Buffer.concat(chunks) });
        if (!answer) return request.socket.destroy();
        response.writeHead(answer.status, answer.headers).end(answer.body);
      });
    });
    await new Promise<void>((resolve) => this.#server!.listen(0, '127.0.0.1', resolve));
    this.#address = `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
    return this.#address;
  }

  async stop(): Promise<void> {
    this.#server?.closeAllConnections();
    await new Promise((resolve) => (this.#server ? this.#server.close(resolve) : resolve(null)));
  }

  /** Null means the connection was lost. */
  async answer(asked: Asked): Promise<Answered | null> {
    const url = new URL(asked.url, 'https://www.googleapis.com');
    this.asked.push(`${asked.method} ${url.pathname}`);
    const surprise = this.#surprises.find(({ when, times }) => times > 0 && when(asked));
    if (surprise) {
      surprise.times--;
      await surprise.before?.();
      if (surprise.instead !== undefined) return surprise.instead;
    }
    if (url.pathname === '/o/oauth2/v2/auth') return this.#signInPage(url);
    if (url.pathname === '/token') return this.#exchange(new URLSearchParams(asked.body.toString()));
    if (!this.#tokens.has(asked.headers.authorization?.replace(/^Bearer /, '') ?? '')) return refusal(401, 'authError');
    if (!this.scope.includes(driveScope)) return refusal(403, 'insufficientPermissions');
    return this.#drive(asked, url);
  }

  /** Google's page says who you are and what the app wants, then sends you back. For the desktop app, this one doesn't wait for you. */
  #signInPage(url: URL): Answered {
    const wanted = Object.fromEntries(url.searchParams);
    if (!wanted.scope?.split(' ').includes(driveScope)) return refusal(400, 'invalid_scope');
    if (wanted.client_id === appIds.website) return this.#websitePage(wanted);
    const back = new URL(wanted.redirect_uri ?? '');
    const isRight = wanted.client_id === appIds.desktop && wanted.response_type === 'code' && wanted.state && back.hostname === '127.0.0.1';
    if (!isRight || wanted.code_challenge_method !== 'S256' || !wanted.code_challenge) return refusal(400, 'invalid_request');
    const code = newKey();
    this.#codes.set(code, { challenge: wanted.code_challenge, redirect: wanted.redirect_uri!, client: wanted.client_id! });
    back.search = String(new URLSearchParams(this.isDenied ? { error: 'access_denied', state: wanted.state! } : { code, state: wanted.state!, scope: this.scope }));
    return { status: 302, headers: { location: String(back) }, body: Buffer.from('') };
  }

  /**
   * For the website there's a real page, to press Continue or Cancel on. It's in a window of its own,
   * which passes the answer to the page that opened it, or it's come instead of that page and goes back.
   */
  #websitePage({ response_type = '', redirect_uri = '', client_id, state, login_hint }: Record<string, string | undefined>): Answered {
    const window = /^storagerelay:\/\/http\/localhost:4174\?id=(auth\d+)$/.exec(redirect_uri)?.[1];
    const isRight = response_type.split(' ').includes('token') && (window || (redirect_uri === `${websiteWithGoogle.address}/` && state));
    if (!isRight) return refusal(400, 'redirect_uri_mismatch');
    const given = { access_token: this.token(), token_type: 'Bearer', expires_in: String(this.lasts), scope: this.scope };
    const answer = (authResult: object) =>
      window
        ? `opener.postMessage(${JSON.stringify(JSON.stringify({ params: { id: window, clientId: client_id, type: 'authResult', authResult } }))}, '*'); window.close()`
        : `location.replace(${JSON.stringify(`${redirect_uri}#${new URLSearchParams({ ...authResult, state: state! })}`)})`;
    const button = (name: string, act: string) => `<button onclick="${act.replaceAll('"', '&quot;')}">${name}</button>`;
    const page = `<!doctype html><title>Pretend Google</title><p>${login_hint ?? 'Choose an account'}</p>
      ${button('Continue', answer(given))} ${button('Cancel', answer({ error: 'access_denied' }))}`;
    return { status: 200, headers: { 'content-type': 'text/html' }, body: Buffer.from(page) };
  }

  #exchange(wanted: URLSearchParams): Answered {
    const given = Object.fromEntries(wanted);
    if (given.client_id !== appIds.desktop || given.client_secret !== appIds.secret) return json({ error: 'invalid_client' }, 401);
    const access = { access_token: this.token(), expires_in: this.lasts, token_type: 'Bearer', scope: this.scope };
    if (given.grant_type === 'refresh_token') {
      return this.#refreshers.has(given.refresh_token ?? '') ? json(access) : json({ error: 'invalid_grant' }, 400);
    }
    const code = this.#codes.get(given.code ?? '');
    this.#codes.delete(given.code ?? '');
    const challenge = createHash('sha256').update(given.code_verifier ?? '').digest('base64url');
    const isRight = given.grant_type === 'authorization_code' && code && code.redirect === given.redirect_uri && code.challenge === challenge;
    if (!isRight) return json({ error: 'invalid_grant' }, 400);
    const refresh_token = `refresh-${newKey()}`;
    this.#refreshers.add(refresh_token);
    return json({ ...access, refresh_token });
  }

  #drive({ method, headers, body }: Asked, url: URL): Answered {
    const [, isUpload, id, version] = /^(\/upload)?\/drive\/v3\/files(?:\/([^/]+))?(?:\/revisions(?:\/([^/]+))?)?$/.exec(url.pathname) ?? [];
    const isVersions = url.pathname.includes('/revisions');
    if (url.pathname === '/drive/v3/about') return json({ user: this.person });
    if (url.pathname === '/pretend-upload') return this.#takePiece(url.searchParams.get('id')!, headers, body);
    if (method === 'GET' && !id) return this.#list(url);
    const file = id ? this.files.get(id) : undefined;
    if (id && !file) return refusal(404, 'notFound', `File not found: ${id}.`);
    if (isUpload) return this.#startUpload(method, url, headers, body, file ?? null);

    if (isVersions) {
      if (!version) return json({ revisions: file!.versions.map(({ id, modifiedTime }) => ({ id, modifiedTime })) });
      const kept = file!.versions.find((one) => one.id === version);
      if (!kept) return refusal(404, 'notFound');
      if (method === 'PATCH') Object.assign(kept, JSON.parse(body.toString()));
      if (url.searchParams.get('alt') !== 'media') return json({ id: version });
      // Google only gives back an older one that it's been asked to keep.
      const isLatest = kept === file!.versions.at(-1);
      return kept.keepForever || isLatest ? { status: 200, headers: {}, body: kept.bytes } : refusal(403, 'revisionNotDownloadable');
    }
    if (method === 'GET') {
      return url.searchParams.get('alt') === 'media' ? { status: 200, headers: {}, body: this.latest(file!) } : json(this.#describe(file!));
    }
    const about = JSON.parse(body.toString()) as Partial<PretendFile>;
    if (method === 'POST') return json(this.#describe(this.#make(about, null)));
    return json(this.#describe(this.#change(file!, about)));
  }

  #list(url: URL): Answered {
    const wanted = url.searchParams;
    if (wanted.get('q') !== 'trashed = false') return refusal(400, 'invalid');
    const files = (this.oldList ?? [...this.files.values()]).filter(({ trashed }) => !trashed);
    // In pages of two, so there's always more than one page to follow.
    const from = Number(wanted.get('pageToken') ?? 0);
    const more = from + 2 < files.length ? { nextPageToken: String(from + 2) } : {};
    return json({ files: files.toReversed().slice(from, from + 2).map((file) => this.#describe(file)), ...more });
  }

  #startUpload(method: string, url: URL, headers: Record<string, string>, body: Buffer, file: PretendFile | null): Answered {
    if ((method === 'POST') !== (file === null)) return refusal(400, 'invalid');
    if (url.searchParams.get('uploadType') === 'resumable') {
      const id = newKey();
      const length = Number(headers['x-upload-content-length']);
      if (length > this.room) return refusal(403, 'storageQuotaExceeded');
      this.#uploads.set(id, { file: file?.id ?? null, about: JSON.parse(body.toString()) as Partial<PretendFile>, length, bytes: Buffer.alloc(0) });
      const place = `${this.#address || 'https://www.googleapis.com'}/pretend-upload?id=${id}`;
      return { status: 200, headers: { location: place, 'access-control-expose-headers': 'location' }, body: Buffer.from('') };
    }
    const line = /boundary=(\S+)$/.exec(headers['content-type'] ?? '')?.[1];
    const [, about, contents] = split(body, `--${line}`).map((part) => part.subarray(part.indexOf('\r\n\r\n') + 4, -2));
    if (!line || !about || !contents) return refusal(400, 'badRequest');
    if (contents.length > this.room) return refusal(403, 'storageQuotaExceeded');
    return this.#finish(file, JSON.parse(about.toString()) as Partial<PretendFile>, contents);
  }

  #takePiece(id: string, headers: Record<string, string>, body: Buffer): Answered {
    const upload = this.#uploads.get(id);
    if (!upload) return refusal(404, 'notFound');
    const [, from] = /^bytes (\d+)-\d+\/\d+$/.exec(headers['content-range'] ?? '') ?? [];
    if (from !== undefined) {
      if (Number(from) !== upload.bytes.length) return refusal(400, 'badRequest');
      const isLast = Number(from) + body.length === upload.length;
      // Every piece but the last has to be a multiple of 256 KB.
      if (!isLast && body.length % (256 * 1024) !== 0) return refusal(400, 'badRequest');
      upload.bytes = Buffer.concat([upload.bytes, body]);
    }
    if (upload.bytes.length < upload.length) {
      const range: Record<string, string> = upload.bytes.length > 0 ? { range: `bytes=0-${upload.bytes.length - 1}` } : {};
      return { status: 308, headers: { ...range, 'access-control-expose-headers': 'range' }, body: Buffer.from('') };
    }
    this.#uploads.delete(id);
    return this.#finish(upload.file ? this.files.get(upload.file)! : null, upload.about, upload.bytes);
  }

  /** For tests of a connection that drops partway: keeps some of a piece, though the app never hears back. */
  keepPart(piece: Asked, length: number): void {
    const upload = this.#uploads.get(new URL(piece.url, 'https://www.googleapis.com').searchParams.get('id')!)!;
    upload.bytes = Buffer.concat([upload.bytes, piece.body.subarray(0, length)]);
  }

  #finish(file: PretendFile | null, about: Partial<PretendFile>, contents: Buffer): Answered {
    const now = file ? this.#change(file, about) : this.#make(about, contents);
    if (file) file.versions.push(this.#version(contents));
    return json(this.#describe(now));
  }

  #make({ name = 'Untitled', mimeType = '', parents = [], properties = {} }: Partial<PretendFile>, contents: Buffer | null): PretendFile {
    const file: PretendFile = {
      id: newKey(), name, mimeType, parents, properties, trashed: false, createdTime: this.#now(),
      versions: contents ? [this.#version(contents)] : [],
    };
    this.files.set(file.id, file);
    return file;
  }

  #change(file: PretendFile, { name, trashed, properties }: Partial<PretendFile>): PretendFile {
    if (name !== undefined) file.name = name;
    if (properties) file.properties = { ...file.properties, ...properties };
    if (trashed !== undefined) {
      file.trashed = trashed;
      // What's in a folder goes with it.
      for (const inside of this.files.values()) if (inside.parents.includes(file.id)) inside.trashed = trashed;
    }
    return file;
  }

  #describe({ id, name, mimeType, parents, trashed, createdTime, properties, versions }: PretendFile): object {
    const latest = versions.at(-1);
    const contents = latest && { headRevisionId: latest.id, sha256Checksum: sha256(latest.bytes), size: String(latest.bytes.length) };
    // Google leaves out properties when there aren't any.
    return { id, name, mimeType, parents, trashed, createdTime, ...(Object.keys(properties).length > 0 && { properties }), ...contents };
  }

  #version = (bytes: Buffer): Version => ({ id: newKey(), bytes, modifiedTime: this.#now(), keepForever: false });
  #now = (): string => new Date((this.#clock += 1000)).toISOString();
}

const matcher = (when: RegExp | ((asked: Asked) => boolean)) =>
  typeof when === 'function' ? when : ({ method, url }: Asked) => when.test(`${method} ${url}`);

function split(body: Buffer, line: string): Buffer[] {
  const parts: Buffer[] = [];
  for (let from = 0; from <= body.length; ) {
    const next = body.indexOf(line, from);
    if (next < 0) return [...parts, body.subarray(from)];
    parts.push(body.subarray(from, next));
    from = next + line.length;
  }
  return parts;
}
