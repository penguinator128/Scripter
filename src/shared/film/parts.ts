/**
 * A film as the small files inside its .scripter file. Keeping them apart means a save only has to
 * pass on the ones that changed, however many pictures there are.
 */
export type Parts = Record<string, Uint8Array>;

/** What the window sends each time it saves. */
export interface FilmChange {
  /** Parts that are new or different since the last time. */
  parts: Parts;
  /** The names of every part there should be now. */
  keep: string[];
}

/** The list of what's in the film. */
export const indexPart = 'project.json';
/** What belongs to the whole film, such as its synopsis. */
export const filmPart = 'film.json';
export const scriptPart = (id: string) => `scripts/${id}.json`;
export const versionPart = (id: string) => `versions/${id}.json`;
export const referencePart = (id: string, kind: 'script' | 'pdf') => `references/${id}.${kind === 'pdf' ? 'pdf' : 'json'}`;
const pictureFolder = 'pictures/';
export const isPicture = (name: string) => name.startsWith(pictureFolder);
/** Pictures and PDFs are big and never change, so backups share them, and they're saved just as they are. */
export const isBig = (name: string) => isPicture(name) || name.endsWith('.pdf');

const pictureTypes: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
};

export function pictureName(id: string, type: string): string {
  const ending = Object.keys(pictureTypes).find((one) => pictureTypes[one] === type) ?? 'png';
  return `${pictureFolder}${id}.${ending}`;
}
export const pictureType = (name: string) => pictureTypes[name.slice(name.lastIndexOf('.') + 1)] ?? 'image/png';

/** How much room some parts take up. */
export const sizeOf = (parts: Parts): number => Object.values(parts).reduce((sum, bytes) => sum + bytes.length, 0);

/** Every picture mentioned in some saved text. */
export const picturesIn = (text: string): string[] => [...new Set(text.match(/pictures\/[a-z0-9]+\.[a-z]+/g) ?? [])];

export const readJson = (bytes: Uint8Array): unknown => JSON.parse(new TextDecoder().decode(bytes));
export const writeJson = (value: unknown): Uint8Array => new TextEncoder().encode(JSON.stringify(value));

/** Reads a picture written as a data: address, the way versions before 0.3 kept them. */
export function readDataAddress(address: string): { type: string; bytes: Uint8Array } | null {
  const match = /^data:([^;,]+);base64,(.*)$/s.exec(address);
  if (!match) return null;
  return { type: match[1]!, bytes: Uint8Array.from(atob(match[2]!), (letter) => letter.charCodeAt(0)) };
}

/** Puts a change together with what was there before. Null means something it needs is missing. */
export function applyChange(before: Parts, { parts, keep }: FilmChange): Parts | null {
  const now: Parts = {};
  for (const name of keep) {
    const bytes = parts[name] ?? before[name];
    if (!bytes) return null;
    now[name] = bytes;
  }
  return now;
}
