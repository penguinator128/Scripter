import type { Node } from 'prosemirror-model';
import { newId } from '../id';
import { readScript } from '../script/schema';
import { indexPart, type Parts, readJson, scriptPart, writeJson } from './parts';

export const fileFormat = 'scripter-project';

/**
 * When the format changes, add 1 to this number and a step in file.ts, so older projects always open.
 *   1: Scripter 0.1    2: credits on the title page (0.2)    3: a film with several scripts (0.3)
 */
export const fileVersion = 3;

/** One script in a film. The words are kept separately, so a list of scripts is quick to read. */
export interface ScriptEntry {
  /** Never changes, even when it's renamed. */
  id: string;
  name: string;
  /** Counted the last time it was saved, so they can be shown without opening it. 0 means not yet. */
  pages: number;
  scenes: number;
  words: number;
  createdAt: number;
  editedAt: number;
  /** Where you were writing, to carry on from there. */
  place: { line: string; offset: number } | null;
}

/** Everything about a film apart from the words in its scripts. */
export interface FilmIndex {
  /** Never changes, even when the file is renamed or moved. Backups are filed under it. */
  id: string;
  scripts: ScriptEntry[];
  /** The script that was open last. */
  open: string;
  /** New each time something in the film changes, so two copies can be compared without reading them. */
  revision: string;
}

export function newScriptEntry(name: string, id = newId()): ScriptEntry {
  const now = Date.now();
  return { id, name, pages: 0, scenes: 0, words: 0, createdAt: now, editedAt: now, place: null };
}

export function newFilm(): FilmIndex {
  const script = newScriptEntry('Script 1');
  return { id: newId(), scripts: [script], open: script.id, revision: newId() };
}

export const writeIndex = (index: FilmIndex): Uint8Array =>
  writeJson({ format: fileFormat, version: fileVersion, ...index });

/** Reads the list of what's in a film. Anything that isn't there gets its usual value. */
export function readIndex(parts: Parts): FilmIndex {
  const saved = readJson(parts[indexPart]!) as Partial<FilmIndex>;
  const scripts = (saved.scripts ?? []).map((entry) => ({ ...newScriptEntry('', ''), ...entry }));
  const open = scripts.some(({ id }) => id === saved.open) ? saved.open! : scripts[0]!.id;
  return { id: saved.id!, scripts, open, revision: saved.revision ?? '' };
}

/** A new film with one script in it. Its pictures are added separately. */
export function filmWith(doc: Node, index = newFilm()): Parts {
  const { text } = writeScript(doc);
  return { [indexPart]: writeIndex(index), [scriptPart(index.open)]: new TextEncoder().encode(text) };
}

export function scriptIn(parts: Parts, id: string): Node {
  return readScript(readJson(parts[scriptPart(id)]!));
}

const written = new WeakMap<object, string>();

function writeOnce(value: unknown, write = JSON.stringify as (value: unknown) => string): string {
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  let text = written.get(value);
  if (text === undefined) written.set(value, (text = write(value)));
  return text;
}

/**
 * A script as text to save. Each line and setting is turned into text once and remembered until it
 * changes, so saving a long script while you type stays quick.
 */
export function writeScript(doc: Node): { text: string; settings: string } {
  const settings = Object.entries(doc.attrs)
    .map(([name, value]) => `${JSON.stringify(name)}:${writeOnce(value)}`)
    .join(',');
  const lines = doc.content.content.map((line) => writeOnce(line, () => JSON.stringify(line.toJSON())));
  return { text: `{"type":"doc","attrs":{${settings}},"content":[${lines.join(',')}]}`, settings };
}
