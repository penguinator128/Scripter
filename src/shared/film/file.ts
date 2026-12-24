import { unzipSync, type Zippable, zipSync } from 'fflate';
import { productName } from '../../../package.json';
import { newId } from '../id';
import type { Revision } from '../script/schema';
import { upgradeTitlePage } from '../script/title-page';
import { fileFormat, fileVersion, newFilm, newScriptEntry, writeIndex } from './film';
import { indexPart, isBig, type Parts, pictureName, readDataAddress, readJson, scriptPart, writeJson } from './parts';

/** A problem worth showing, in plain English. */
export class FilmFileError extends Error {}

/** A .scripter file is an ordinary zip. Pictures and PDFs are already squeezed, so they're put in as they are. */
export function packFilm(parts: Parts): Uint8Array {
  const files: Zippable = {};
  for (const [name, bytes] of Object.entries(parts)) files[name] = [bytes, { level: isBig(name) ? 0 : 4 }];
  return zipSync(files);
}

/** Opens a .scripter file from any version. The file itself isn't changed. */
export function unpackFilm(bytes: Uint8Array): Parts {
  let parts: Parts;
  let data: Record<string, unknown>;
  try {
    parts = unzipSync(bytes);
    data = readJson(parts[indexPart]!) as Record<string, unknown>;
  } catch {
    throw new FilmFileError(`This file is damaged, or it isn't a ${productName} project.`);
  }
  if (data.format !== fileFormat || typeof data.version !== 'number' || typeof data.id !== 'string') {
    throw new FilmFileError(`This isn't a ${productName} project.`);
  }
  if (data.version > fileVersion) {
    throw new FilmFileError(
      'This project was saved by a newer version of the app. Update the app, then open it again.',
    );
  }
  return data.version < 3 ? fromOneScript(data, `old${summaryOf(parts[indexPart]!)}`) : parts;
}

/** A short number that's different for different files, and the same each time for the same one. */
function summaryOf(bytes: Uint8Array): string {
  let sum = 0x811c9dc5;
  for (const byte of bytes) sum = Math.imul(sum ^ byte, 0x01000193) >>> 0;
  return `${sum.toString(36)}${bytes.length.toString(36)}`;
}

/** Before 0.3, a project was one script, with its pictures written inside it as text. */
function fromOneScript(data: Record<string, unknown>, revision: string): Parts {
  const parts: Parts = {};
  const pictures = new Map<string, string>();
  const takeOut = (address: string): string => {
    const picture = readDataAddress(address);
    if (!picture) return address;
    // The same picture used twice is kept once.
    let name = pictures.get(address);
    if (!name) {
      name = pictureName(newId(), picture.type);
      pictures.set(address, name);
      parts[name] = picture.bytes;
    }
    return name;
  };
  const withoutPictures = (value: unknown): unknown => {
    if (typeof value === 'string') return value.startsWith('data:image/') ? takeOut(value) : value;
    if (Array.isArray(value)) return value.map(withoutPictures);
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, withoutPictures(inner)]));
  };

  const script = (data.script ?? {}) as { attrs?: Record<string, unknown> };
  const attrs = { ...script.attrs };
  if ((data.version as number) < 2 && attrs.titlePage) {
    attrs.titlePage = upgradeTitlePage(attrs.titlePage as Record<string, string>, newId);
  }
  // The same ID every time, so its older backups are known to be this script.
  const revisions = (attrs.revisions ?? []) as Revision[];
  const entry = { ...newScriptEntry('Script 1', `${data.id}1`), revisions, createdAt: 0, editedAt: 0 };
  parts[indexPart] = writeIndex({ ...newFilm(entry), id: data.id as string, editedAt: 0, revision });
  parts[scriptPart(entry.id)] = writeJson({ ...script, attrs: withoutPictures(attrs) });
  return parts;
}
