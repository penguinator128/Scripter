import { productName } from '../../../package.json';
import { extension, filmName } from '../film/names';
import { newId } from '../id';
import { DriveError, problemFrom } from './problems';

// Google Drive, as far as this app uses it. It only ever sees files it made itself, because that's
// all it asks permission for (drive.file).

/** What the app asks for when you sign in: only the files it makes, or that you choose. */
export const driveScope = 'https://www.googleapis.com/auth/drive.file';
const googleApis = 'https://www.googleapis.com';

const filmType = 'application/x-scripter';
const folderType = 'application/vnd.google-apps.folder';

/** Bigger files go up in pieces, so losing the connection doesn't mean starting again. */
const mostAtOnce = 5e6;
/** Google needs these to be a multiple of 256 KB. */
const pieceSize = 8 * 1024 * 1024;

/** What each film's file says about itself, so it hardly ever has to be downloaded to find out. */
export interface FilmLabel {
  /** The film's own ID. */
  film: string;
  /** The version of the film that's in it. */
  revision: string;
  editedAt: number;
  /** What it was last changed on, such as "Mac". */
  from: string;
}

export interface DriveFile {
  id: string;
  /** The film's name. */
  name: string;
  /** Null when the file isn't the one it was written for, such as after replacing it by hand. */
  label: FilmLabel | null;
  /** Google's name for what's in it now. It's new each time that changes. */
  head: string;
  /** What `sumOf` says about what's in it. */
  sum: string;
  size: number;
}

export interface DriveAccount {
  id: string;
  name: string;
  email: string;
}

/** Someone who's signed in. */
export interface SignedIn {
  /** Something to show Google. `isNew` asks for another, because the last one was refused. */
  token(isNew?: boolean): Promise<string>;
}

export type Fetch = (address: string, init: RequestInit) => Promise<Response>;

/** A file, the way Google describes it. */
interface GoogleFile {
  id: string;
  name: string;
  mimeType: string;
  trashed?: boolean;
  createdTime: string;
  properties?: Record<string, string>;
  headRevisionId?: string;
  sha256Checksum?: string;
  size?: string;
}

const fields = 'id,name,mimeType,trashed,createdTime,properties,headRevisionId,sha256Checksum,size';
/** How many times something's tried before giving up for now. */
const mostTries = 4;

const inJson = { 'Content-Type': 'application/json; charset=UTF-8' };
const encode = (text: string) => new TextEncoder().encode(text);
const wait = (time: number) => new Promise((resolve) => setTimeout(resolve, time));

/** A number for what's in a file, the same way Google works it out. */
export async function sumOf(bytes: Uint8Array): Promise<string> {
  const sum = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(sum), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fileFrom({ id, name, properties, headRevisionId, sha256Checksum = '', size }: GoogleFile): DriveFile {
  const { film, revision, editedAt, from, sum } = properties ?? {};
  const isRight = film && revision && sum === sha256Checksum;
  return {
    id,
    name: filmName(name),
    label: isRight ? { film, revision, editedAt: Number(editedAt) || 0, from: from ?? '' } : null,
    head: headRevisionId ?? '',
    sum: sha256Checksum,
    size: Number(size) || 0,
  };
}

/** When a request can't be made at all, or stops partway, it's the connection. */
const orOffline = <Answer>(request: Promise<Answer>): Promise<Answer> =>
  request.catch(() => {
    throw new DriveError('offline');
  });

function ifGone<Instead>(error: unknown, instead: Instead): Instead {
  if (error instanceof DriveError && error.kind === 'gone') return instead;
  throw error;
}

export class GoogleDrive {
  constructor(
    private readonly person: SignedIn,
    private readonly fetch: Fetch,
    /** Tests use a pretend Google. */
    private readonly root: string = googleApis,
    /** How long to wait before asking again when Google's busy. */
    private readonly patience: number = 1000,
  ) {}

  async account(): Promise<DriveAccount> {
    const { user } = await this.#read<{ user: { permissionId: string; displayName?: string; emailAddress?: string } }>(
      '/drive/v3/about?fields=user(permissionId,displayName,emailAddress)',
    );
    return { id: user.permissionId, name: user.displayName ?? '', email: user.emailAddress ?? '' };
  }

  /** Every film in Google Drive that isn't in its bin, with the oldest first, and the folder they go in if there is one. */
  async list(): Promise<{ folder: string | null; films: DriveFile[] }> {
    const files: GoogleFile[] = [];
    let page = '';
    do {
      const wanted = new URLSearchParams({
        q: 'trashed = false', pageSize: '1000', fields: `nextPageToken,files(${fields})`, ...(page && { pageToken: page }),
      });
      const found = await this.#read<{ files: GoogleFile[]; nextPageToken?: string }>(`/drive/v3/files?${wanted}`);
      files.push(...found.files);
      page = found.nextPageToken ?? '';
    } while (page);
    files.sort((a, b) => a.createdTime.localeCompare(b.createdTime) || a.id.localeCompare(b.id));
    const isFilm = ({ name, properties }: GoogleFile) => Boolean(properties?.film) || name.toLowerCase().endsWith(`.${extension}`);
    return {
      // If two computers each made one at the same moment, they both use the older.
      folder: files.find(({ mimeType }) => mimeType === folderType)?.id ?? null,
      films: files.filter((file) => file.mimeType !== folderType && isFilm(file)).map(fileFrom),
    };
  }

  async makeFolder(): Promise<string> {
    const about = { name: productName, mimeType: folderType };
    return (await this.#send('POST', '/drive/v3/files?fields=id', about)).id;
  }

  /** One file as it is right now. Null if it's been deleted, or it's in the bin. */
  async look(id: string): Promise<DriveFile | null> {
    try {
      const file = await this.#read<GoogleFile>(`/drive/v3/files/${id}?fields=${fields}`);
      return file.trashed ? null : fileFrom(file);
    } catch (error) {
      return ifGone(error, null);
    }
  }

  /** Puts a film in Google Drive: in a file that's there already, or a new one in a folder. */
  async save(place: { file: string } | { folder: string }, film: { name?: string; bytes: Uint8Array; label: FilmLabel }): Promise<DriveFile> {
    const { bytes, label, name } = film;
    const sum = await sumOf(bytes);
    const isNew = 'folder' in place;
    const about = {
      ...(name !== undefined && { name: `${name}.${extension}` }),
      ...(isNew && { parents: [place.folder], mimeType: filmType }),
      properties: { ...label, editedAt: String(label.editedAt), sum },
    };
    const address = `/upload/drive/v3/files${isNew ? '' : `/${place.file}`}?fields=${fields}&uploadType=`;
    const method = isNew ? 'POST' : 'PATCH';
    const saved = await (bytes.length > mostAtOnce
      ? this.#sendInPieces(method, `${address}resumable`, about, bytes)
      : this.#sendAtOnce(method, `${address}multipart`, about, bytes));
    if ((saved.sha256Checksum ?? sum) !== sum) throw new DriveError('damaged');
    return fileFrom(saved);
  }

  /** What's in a file. It has to be just what was there when the file was looked at. */
  async read({ id, sum, size }: Pick<DriveFile, 'id' | 'sum' | 'size'>): Promise<Uint8Array> {
    const bytes = await this.#download(`/drive/v3/files/${id}?alt=media`, size);
    if (sum && (await sumOf(bytes)) !== sum) throw new DriveError('damaged');
    return bytes;
  }

  /** The names of a file's versions, with the oldest first. */
  async versions(id: string): Promise<string[]> {
    const { revisions } = await this.#read<{ revisions?: { id: string; modifiedTime: string }[] }>(
      `/drive/v3/files/${id}/revisions?pageSize=1000&fields=revisions(id,modifiedTime)`,
    );
    return (revisions ?? []).toSorted((a, b) => a.modifiedTime.localeCompare(b.modifiedTime)).map((one) => one.id);
  }

  /** What was in a file before. Google only gives back older versions that it's been asked to keep. */
  async readVersion(id: string, version: string): Promise<Uint8Array> {
    const place = `/drive/v3/files/${id}/revisions/${version}`;
    await this.#send('PATCH', `${place}?fields=id`, { keepForever: true });
    return this.#download(`${place}?alt=media`);
  }

  async rename(id: string, name: string): Promise<void> {
    await this.#send('PATCH', `/drive/v3/files/${id}?fields=id`, { name: `${name}.${extension}` });
  }

  /** Moves a file to Google Drive's bin, where it stays for 30 days. */
  async trash(id: string): Promise<void> {
    await this.#send('PATCH', `/drive/v3/files/${id}?fields=id`, { trashed: true }).catch((error) => ifGone(error, undefined));
  }

  async #read<Answer>(address: string): Promise<Answer> {
    return (await this.#ask(address)).json() as Promise<Answer>;
  }

  async #send(method: string, address: string, about: object): Promise<GoogleFile> {
    return (await this.#ask(address, { method, headers: inJson, body: JSON.stringify(about) })).json();
  }

  async #download(address: string, size = 0): Promise<Uint8Array> {
    const answer = await this.#ask(address, {}, size);
    return new Uint8Array(await orOffline(answer.arrayBuffer()));
  }

  async #sendAtOnce(method: string, address: string, about: object, bytes: Uint8Array): Promise<GoogleFile> {
    const line = `part-${newId()}`;
    const start = encode(
      `--${line}\r\nContent-Type: ${inJson['Content-Type']}\r\n\r\n${JSON.stringify(about)}\r\n--${line}\r\nContent-Type: ${filmType}\r\n\r\n`,
    );
    const end = encode(`\r\n--${line}--`);
    const body = new Uint8Array(start.length + bytes.length + end.length);
    body.set(start);
    body.set(bytes, start.length);
    body.set(end, start.length + bytes.length);
    const headers = { 'Content-Type': `multipart/related; boundary=${line}` };
    return (await this.#ask(address, { method, headers, body }, body.length)).json();
  }

  async #sendInPieces(method: string, address: string, about: object, bytes: Uint8Array): Promise<GoogleFile> {
    const headers = { ...inJson, 'X-Upload-Content-Type': filmType, 'X-Upload-Content-Length': String(bytes.length) };
    const started = await this.#ask(address, { method, headers, body: JSON.stringify(about) });
    const place = started.headers.get('location');
    if (!place) throw new DriveError('failed');
    const { length } = bytes;
    /** How many bytes Google has so far, or its answer once it has them all. */
    const reach = async (answer: Response): Promise<number | GoogleFile> => {
      if (answer.status !== 308) return answer.json() as Promise<GoogleFile>;
      const last = /-(\d+)$/.exec(answer.headers.get('range') ?? '')?.[1];
      return last === undefined ? 0 : Number(last) + 1;
    };
    let from = 0;
    let slips = 0;
    for (;;) {
      const piece = bytes.subarray(from, from + pieceSize);
      let reached: number | GoogleFile;
      try {
        const range = `bytes ${from}-${from + piece.length - 1}/${length}`;
        reached = await reach(await this.#ask(place, { method: 'PUT', headers: { 'Content-Range': range }, body: piece as Uint8Array<ArrayBuffer> }, piece.length));
      } catch (error) {
        // The connection dropped partway through a piece, so this finds out how much got there.
        if (!(error instanceof DriveError && error.kind === 'offline') || slips + 1 >= mostTries) throw error;
        await wait(this.patience * (slips + 1));
        reached = await reach(await this.#ask(place, { method: 'PUT', headers: { 'Content-Range': `bytes */${length}` } }));
      }
      if (typeof reached !== 'number') return reached;
      slips = reached > from ? 0 : slips + 1;
      if (slips >= mostTries) throw new DriveError('busy');
      from = reached;
    }
  }

  /** Asks Google for something, and tries again in a moment if it's busy. */
  async #ask(address: string, init: RequestInit = {}, size = 0): Promise<Response> {
    const place = address.startsWith('/') ? this.root + address : address;
    let isNewToken = false;
    for (let attempt = 1; ; attempt++) {
      const token = await this.person.token(isNewToken);
      const headers = { ...init.headers, Authorization: `Bearer ${token}` };
      // Long enough for a slow connection, but not for one that's stopped.
      const signal = AbortSignal.timeout(30_000 + Math.round(size / 20));
      const answer = await orOffline(this.fetch(place, { ...init, headers, signal }));
      if (answer.ok || answer.status === 308) return answer;
      if (answer.status === 401 && !isNewToken) {
        isNewToken = true;
        continue;
      }
      const problem = await problemFrom(answer);
      if (problem.kind !== 'busy' || attempt >= mostTries) throw problem;
      await wait(this.patience * (2 ** (attempt - 1) + Math.random() / 2));
    }
  }
}
