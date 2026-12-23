import { newId } from '../shared/id';
import { isPicture, type Parts, pictureName, pictureType, readDataAddress } from '../shared/film/parts';

// Every picture in the film that's open. The script and its settings only ever hold a picture's
// name, so a picture is kept once, and undoing or saving never has to copy it.

const known = new Map<string, { bytes: Uint8Array; url: string }>();

/** Keeps a new picture, and gives back the name to remember it by. */
export function keepPicture(bytes: Uint8Array, type: string): string {
  const name = pictureName(newId(), type);
  add(name, bytes);
  return name;
}

export function addPictures(parts: Parts): void {
  for (const [name, bytes] of Object.entries(parts)) if (isPicture(name) && !known.has(name)) add(name, bytes);
}

function add(name: string, bytes: Uint8Array): void {
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: pictureType(name) }));
  known.set(name, { bytes, url });
}

/** Where a picture can be shown from. */
export const pictureUrl = (name: string): string =>
  name.startsWith('data:') ? name : (known.get(name)?.url ?? '');

export const pictureBytes = (name: string): Uint8Array | null =>
  name.startsWith('data:') ? (readDataAddress(name)?.bytes ?? null) : (known.get(name)?.bytes ?? null);

/** Frees the memory once a film has been closed. */
export function forgetPictures(): void {
  for (const { url } of known.values()) URL.revokeObjectURL(url);
  known.clear();
}
